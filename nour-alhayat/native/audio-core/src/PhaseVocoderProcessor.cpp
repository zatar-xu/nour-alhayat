#include "PhaseVocoderProcessor.h"

#include <algorithm>
#include <cmath>

namespace nour::audio {

namespace {
constexpr float kPi = 3.14159265358979323846f;
constexpr float kTwoPi = 2.0f * kPi;
}

void PhaseVocoderProcessor::prepare(double sampleRate, int channels) noexcept {
  sampleRate_ = std::max(8000.0, sampleRate);
  channels_ = std::clamp(channels, 1, 2);
  for (int index = 0; index < kSize; ++index)
    windowValues_[static_cast<std::size_t>(index)] = 0.5f - 0.5f * std::cos(kTwoPi * static_cast<float>(index) / static_cast<float>(kSize - 1));
  reset();
#if defined(NOUR_HAS_SIGNALSMITH)
  signalsmithStretch_.configure(channels_, kSize, kHop, true);
#endif
}

void PhaseVocoderProcessor::reset() noexcept {
  for (auto& channel : inputRing_) channel.fill(0.0f);
  for (auto& channel : outputRing_) channel.fill(0.0f);
  for (auto& channel : normalizer_) channel.fill(0.0f);
  for (auto& channel : previousPhase_) channel.fill(0.0f);
  for (auto& channel : synthesisPhase_) channel.fill(0.0f);
  for (auto& channel : reverbPower_) channel.fill(0.0f);
  for (auto& channel : noisePower_) channel.fill(0.0f);
  fftData_.fill(0.0f);
  inputWrite_ = 0;
  samplesSinceFrame_ = 0;
  inputAbsolute_ = 0;
  nextFrameStart_ = 0;
  outputAbsolute_ = 0;
#if defined(NOUR_HAS_SIGNALSMITH)
  signalsmithStretch_.reset();
#endif
}

float PhaseVocoderProcessor::wrapPhase(float phase) const noexcept {
  while (phase > kPi) phase -= kTwoPi;
  while (phase < -kPi) phase += kTwoPi;
  return phase;
}

void PhaseVocoderProcessor::processFrame(int channel, float spectralRatio, float dereverbAmount,
                                         float denoiseAmount,
                                         std::array<float, kSize * 2>& fftData) noexcept {
  const auto frameStart = nextFrameStart_;
  for (int n = 0; n < kSize; ++n) {
    const auto absolute = frameStart + n;
    const auto ringIndex = static_cast<int>((absolute % kSize + kSize) % kSize);
    fftData[static_cast<std::size_t>(n)] = inputRing_[static_cast<std::size_t>(channel)][static_cast<std::size_t>(ringIndex)];
  }
  window_.multiplyWithWindowingTable(fftData.data(), kSize);
  fft_.performRealOnlyForwardTransform(fftData.data());

  std::array<float, kSize * 2> output{};
  const auto safeRatio = std::clamp(spectralRatio, 0.5f, 2.0f);
  for (int bin = 0; bin <= kSize / 2; ++bin) {
    const auto source = std::clamp(static_cast<float>(bin) / safeRatio, 0.0f, static_cast<float>(kSize / 2));
    const auto sourceBin = static_cast<int>(source);
    const auto nextBin = std::min(kSize / 2, sourceBin + 1);
    const auto fraction = source - static_cast<float>(sourceBin);
    auto sourceComplex = [&](int index) {
      if (index == 0) return std::complex<float>(fftData[0], 0.0f);
      if (index == kSize / 2) return std::complex<float>(fftData[1], 0.0f);
      return std::complex<float>(fftData[2 * index], fftData[2 * index + 1]);
    };
    const auto a = sourceComplex(sourceBin);
    const auto b = sourceComplex(nextBin);
    const auto magnitude = std::abs(a) + (std::abs(b) - std::abs(a)) * fraction;
    auto& reverb = reverbPower_[static_cast<std::size_t>(channel)][static_cast<std::size_t>(bin)];
    auto& noise = noisePower_[static_cast<std::size_t>(channel)][static_cast<std::size_t>(bin)];
    const auto power = magnitude * magnitude;
    // Wiener-style spectral suppression: slow PSD tracking models the late
    // reverberant/noise floor, while the fast component preserves transients.
    reverb = std::max(power * 0.08f, 0.985f * reverb + 0.015f * power);
    noise = std::min(power, 0.995f * noise + 0.005f * power);
    const auto dereverbGain = dereverbAmount > 0.0f
        ? std::clamp((power - dereverbAmount * reverb) / std::max(power, 1.0e-9f), 0.08f, 1.0f)
        : 1.0f;
    const auto denoiseGain = denoiseAmount > 0.0f
        ? std::clamp((power - denoiseAmount * noise) / std::max(power, 1.0e-9f), 0.12f, 1.0f)
        : 1.0f;
    const auto phase = std::arg(a) + wrapPhase(std::arg(b) - std::arg(a)) * fraction;
    const auto previous = previousPhase_[static_cast<std::size_t>(channel)][static_cast<std::size_t>(bin)];
    const auto expected = kTwoPi * static_cast<float>(bin * kHop) / static_cast<float>(kSize);
    const auto delta = wrapPhase(phase - previous - expected);
    auto& synth = synthesisPhase_[static_cast<std::size_t>(channel)][static_cast<std::size_t>(bin)];
    synth += expected + delta;
    previousPhase_[static_cast<std::size_t>(channel)][static_cast<std::size_t>(bin)] = phase;
    const auto value = std::polar(magnitude * std::sqrt(dereverbGain * denoiseGain), synth);
    if (bin == 0) output[0] = value.real();
    else if (bin == kSize / 2) output[1] = value.real();
    else {
      output[static_cast<std::size_t>(2 * bin)] = value.real();
      output[static_cast<std::size_t>(2 * bin + 1)] = value.imag();
      output[static_cast<std::size_t>(2 * (kSize - bin))] = value.real();
      output[static_cast<std::size_t>(2 * (kSize - bin) + 1)] = -value.imag();
    }
  }
  fft_.performRealOnlyInverseTransform(output.data());
  window_.multiplyWithWindowingTable(output.data(), kSize);
  const auto outputStart = frameStart + kSize;
  for (int n = 0; n < kSize; ++n) {
    const auto index = static_cast<std::size_t>((outputStart + n) % kRing);
    const auto windowValue = windowValues_[static_cast<std::size_t>(n)];
    outputRing_[static_cast<std::size_t>(channel)][index] += output[static_cast<std::size_t>(n)] / static_cast<float>(kSize);
    normalizer_[static_cast<std::size_t>(channel)][index] += windowValue * windowValue;
  }
}

void PhaseVocoderProcessor::process(juce::AudioBuffer<float>& buffer, float spectralRatio,
                                    float dereverbAmount, float denoiseAmount) noexcept {
  const auto samples = buffer.getNumSamples();
#if defined(NOUR_HAS_SIGNALSMITH)
  // Signalsmith is used for the real pitch/formant path when restoration is
  // not requested. The existing phase-vocoder path remains the restoration
  // path because it owns the Wiener-style suppression state.
  if (std::abs(spectralRatio - 1.0f) > 0.0001f && dereverbAmount <= 0.0f && denoiseAmount <= 0.0f) {
    std::array<const float*, 2> inputs{nullptr, nullptr};
    std::array<float*, 2> outputs{nullptr, nullptr};
    for (int channel = 0; channel < channels_; ++channel) {
      inputs[static_cast<std::size_t>(channel)] = buffer.getReadPointer(channel);
      outputs[static_cast<std::size_t>(channel)] = buffer.getWritePointer(channel);
    }
    signalsmithStretch_.setTransposeFactor(spectralRatio);
    signalsmithStretch_.process(inputs, samples, outputs, samples);
    return;
  }
#endif
  for (int sample = 0; sample < samples; ++sample) {
    for (int channel = 0; channel < channels_; ++channel)
      inputRing_[static_cast<std::size_t>(channel)][static_cast<std::size_t>(inputWrite_)] = buffer.getSample(channel, sample);
    ++inputAbsolute_;
    inputWrite_ = (inputWrite_ + 1) % kSize;
    ++samplesSinceFrame_;
    if (inputAbsolute_ >= kSize && samplesSinceFrame_ >= kHop) {
      for (int channel = 0; channel < channels_; ++channel)
        processFrame(channel, spectralRatio, dereverbAmount, denoiseAmount, fftData_);
      nextFrameStart_ += kHop;
      samplesSinceFrame_ = 0;
    }
    const auto index = static_cast<std::size_t>(outputAbsolute_ % kRing);
    for (int channel = 0; channel < channels_; ++channel) {
      const auto norm = normalizer_[static_cast<std::size_t>(channel)][index];
      const auto value = norm > 1.0e-6f ? outputRing_[static_cast<std::size_t>(channel)][index] / norm : 0.0f;
      buffer.setSample(channel, sample, value);
      outputRing_[static_cast<std::size_t>(channel)][index] = 0.0f;
      normalizer_[static_cast<std::size_t>(channel)][index] = 0.0f;
    }
    ++outputAbsolute_;
  }
}

}  // namespace nour::audio
