#include "ExternalDspRuntimeAdapters.h"

#include <algorithm>
#include <cmath>

namespace nour::audio {

void SignalsmithPitchAdapter::prepare(double sampleRate, int channels) {
  channels_ = std::clamp(channels, 1, 2);
#if defined(NOUR_HAS_SIGNALSMITH)
  engine_.configure(channels_, static_cast<int>(sampleRate * 0.12), static_cast<int>(sampleRate * 0.03), true);
  ready_ = true;
#else
  (void)sampleRate;
  ready_ = false;
#endif
}

void SignalsmithPitchAdapter::reset() noexcept {
#if defined(NOUR_HAS_SIGNALSMITH)
  if (ready_) engine_.reset();
#endif
}

bool SignalsmithPitchAdapter::process(juce::AudioBuffer<float>& buffer, float transposeFactor) noexcept {
#if defined(NOUR_HAS_SIGNALSMITH)
  if (!ready_ || std::abs(transposeFactor - 1.0f) <= 0.0001f) return false;
  const auto samples = buffer.getNumSamples();
  std::array<const float*, 2> inputs{nullptr, nullptr};
  std::array<float*, 2> outputs{nullptr, nullptr};
  for (int channel = 0; channel < channels_; ++channel) {
    inputs[static_cast<std::size_t>(channel)] = buffer.getReadPointer(channel);
    outputs[static_cast<std::size_t>(channel)] = buffer.getWritePointer(channel);
  }
  engine_.setTransposeFactor(transposeFactor);
  engine_.process(inputs, samples, outputs, samples);
  return true;
#else
  (void)buffer; (void)transposeFactor;
  return false;
#endif
}

void DaisyLimiterAdapter::prepare() noexcept {
#if defined(NOUR_HAS_DAISYSP)
  limiter_.Init();
  ready_ = true;
#else
  ready_ = false;
#endif
}

void DaisyLimiterAdapter::process(juce::AudioBuffer<float>& buffer) noexcept {
#if defined(NOUR_HAS_DAISYSP)
  if (!ready_) return;
  for (int channel = 0; channel < buffer.getNumChannels(); ++channel)
    limiter_.ProcessBlock(buffer.getWritePointer(channel), static_cast<size_t>(buffer.getNumSamples()), 1.0f);
#else
  (void)buffer;
#endif
}

void SoundTouchPitchAdapter::prepare(double sampleRate, int channels, int maximumBlockSize) {
  channels_ = std::clamp(channels, 1, 2);
  maximumBlockSize_ = std::max(1, maximumBlockSize);
#if defined(NOUR_HAS_SOUNDTOUCH)
  engine_.setSampleRate(static_cast<uint>(sampleRate));
  engine_.setChannels(static_cast<uint>(channels_));
  engine_.setTempo(1.0f);
  interleaved_.assign(static_cast<std::size_t>(maximumBlockSize_) * static_cast<std::size_t>(channels_), 0.0f);
  ready_ = true;
#else
  (void)sampleRate; (void)maximumBlockSize;
  ready_ = false;
#endif
}

void SoundTouchPitchAdapter::reset() noexcept {
#if defined(NOUR_HAS_SOUNDTOUCH)
  if (ready_) engine_.clear();
#endif
}

bool SoundTouchPitchAdapter::process(juce::AudioBuffer<float>& buffer, float semitones) noexcept {
#if defined(NOUR_HAS_SOUNDTOUCH)
  if (!ready_ || std::abs(semitones) <= 0.0001f) return false;
  const auto samples = std::min(buffer.getNumSamples(), maximumBlockSize_);
  engine_.setPitchSemiTones(semitones);
  for (int sample = 0; sample < samples; ++sample)
    for (int channel = 0; channel < channels_; ++channel)
      interleaved_[static_cast<std::size_t>(sample * channels_ + channel)] = buffer.getSample(channel, sample);
  engine_.putSamples(interleaved_.data(), static_cast<uint>(samples));
  std::fill(interleaved_.begin(), interleaved_.begin() + static_cast<std::ptrdiff_t>(samples * channels_), 0.0f);
  const auto available = std::min<uint>(engine_.numSamples(), static_cast<uint>(samples));
  if (available > 0) engine_.receiveSamples(interleaved_.data(), available);
  for (int sample = 0; sample < samples; ++sample)
    for (int channel = 0; channel < channels_; ++channel)
      buffer.setSample(channel, sample, interleaved_[static_cast<std::size_t>(sample * channels_ + channel)]);
  return true;
#else
  (void)buffer; (void)semitones;
  return false;
#endif
}

void ChowSoftClipAdapter::prepare(const juce::dsp::ProcessSpec& spec) noexcept {
#if defined(NOUR_HAS_CHOWDSP)
  clipper_.prepare(spec);
  ready_ = true;
#else
  (void)spec;
  ready_ = false;
#endif
}

bool ChowSoftClipAdapter::process(juce::AudioBuffer<float>& buffer, float drive, float mix) noexcept {
#if defined(NOUR_HAS_CHOWDSP)
  if (!ready_ || mix <= 0.0f) return false;
  const auto wet = std::clamp(mix, 0.0f, 1.0f);
  const auto gain = std::clamp(drive, 0.1f, 8.0f);
  for (int channel = 0; channel < buffer.getNumChannels(); ++channel) {
    auto* data = buffer.getWritePointer(channel);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      const auto dry = data[sample];
      const auto processed = chowdsp::SoftClipper<5, float>::processSample(dry * gain);
      data[sample] = dry * (1.0f - wet) + processed * wet;
    }
  }
  return true;
#else
  (void)buffer; (void)drive; (void)mix;
  return false;
#endif
}

void KfrRmsAdapter::prepare(int maximumBlockSize) noexcept {
  maximumBlockSize_ = std::max(1, maximumBlockSize);
#if defined(NOUR_HAS_KFR)
  samples_.assign(static_cast<std::size_t>(maximumBlockSize_), 0.0f);
#endif
}

float KfrRmsAdapter::process(const juce::AudioBuffer<float>& buffer) noexcept {
#if defined(NOUR_HAS_KFR)
  const auto count = std::min(buffer.getNumSamples(), maximumBlockSize_);
  if (count <= 0 || buffer.getNumChannels() <= 0) return 0.0f;
  for (int i = 0; i < count; ++i) {
    float sum = 0.0f;
    for (int channel = 0; channel < buffer.getNumChannels(); ++channel)
      sum += buffer.getSample(channel, i);
    samples_[static_cast<std::size_t>(i)] = sum / static_cast<float>(buffer.getNumChannels());
  }
  samples_.resize(static_cast<std::size_t>(count));
  const auto energy = kfr::sumsqr(samples_);
  samples_.resize(static_cast<std::size_t>(maximumBlockSize_));
  return std::sqrt(std::max(0.0f, energy / static_cast<float>(count)));
#else
  (void)buffer;
  return 0.0f;
#endif
}

void LspDepopperAdapter::prepare(double sampleRate, int maximumBlockSize) noexcept {
  maximumBlockSize_ = std::max(1, maximumBlockSize);
#if defined(NOUR_HAS_LSP_DSP_UNITS)
  depopper_.construct();
  ready_ = depopper_.init(static_cast<size_t>(sampleRate), 8.0f, 12.0f);
  envelope_.assign(static_cast<std::size_t>(maximumBlockSize_), 0.0f);
  gain_.assign(static_cast<std::size_t>(maximumBlockSize_), 1.0f);
#else
  (void)sampleRate;
  ready_ = false;
#endif
}

void LspDepopperAdapter::reset() noexcept {
#if defined(NOUR_HAS_LSP_DSP_UNITS)
  if (ready_) depopper_.reconfigure();
#endif
}

bool LspDepopperAdapter::process(juce::AudioBuffer<float>& buffer) noexcept {
#if defined(NOUR_HAS_LSP_DSP_UNITS)
  if (!ready_ || buffer.getNumSamples() <= 0) return false;
  const auto count = std::min(buffer.getNumSamples(), maximumBlockSize_);
  for (int channel = 0; channel < buffer.getNumChannels(); ++channel) {
    auto* data = buffer.getWritePointer(channel);
    depopper_.process(envelope_.data(), gain_.data(), data, static_cast<size_t>(count));
    for (int sample = 0; sample < count; ++sample) data[sample] *= gain_[static_cast<std::size_t>(sample)];
  }
  return true;
#else
  (void)buffer;
  return false;
#endif
}

bool FaustSoftClipAdapter::process(juce::AudioBuffer<float>& buffer, float drive, float mix) noexcept {
  if (mix <= 0.0f) return false;
  const auto wet = std::clamp(mix, 0.0f, 1.0f);
  const auto gain = std::clamp(drive, 0.1f, 8.0f);
  for (int channel = 0; channel < buffer.getNumChannels(); ++channel) {
    auto* data = buffer.getWritePointer(channel);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      const auto dry = data[sample];
      data[sample] = dry * (1.0f - wet) + faust::process(dry * gain) * wet;
    }
  }
  return true;
}

}  // namespace nour::audio
