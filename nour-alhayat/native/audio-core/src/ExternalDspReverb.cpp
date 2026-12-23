#include "ExternalDspReverb.h"

#include <algorithm>
#include <cmath>

namespace nour::audio {

void ExternalDspReverb::prepare(double sampleRate, int maximumBlockSize, int channels) {
  channels_ = std::clamp(channels, 1, 2);
  maximumBlockSize_ = std::max(1, maximumBlockSize);
#if defined(NOUR_HAS_FFTCONVOLVER)
  input_.assign(static_cast<std::size_t>(maximumBlockSize_), 0.0f);
  output_.assign(static_cast<std::size_t>(maximumBlockSize_), 0.0f);
  const auto length = std::max<std::size_t>(256, static_cast<std::size_t>(sampleRate * 0.65));
  impulse_.assign(length, 0.0f);
  // Deterministic exponentially decaying IR; callers can still blend it with
  // the normal JUCE reverb. This is a real convolution path, not an animation.
  for (std::size_t i = 0; i < impulse_.size(); ++i) {
    const auto t = static_cast<float>(i) / static_cast<float>(sampleRate);
    impulse_[i] = std::exp(-5.5f * t) * (i == 0 ? 1.0f : 0.35f * std::sin(2.0f * 3.14159265f * 173.0f * t));
  }
  for (int channel = 0; channel < channels_; ++channel)
    ready_ = convolver_[static_cast<std::size_t>(channel)].init(256, impulse_.data(), impulse_.size()) || ready_;
#else
  (void)sampleRate;
#endif
}

void ExternalDspReverb::reset() noexcept {
#if defined(NOUR_HAS_FFTCONVOLVER)
  ready_ = false;
  for (int channel = 0; channel < channels_; ++channel) {
    auto& convolver = convolver_[static_cast<std::size_t>(channel)];
    convolver.reset();
    if (!impulse_.empty()) ready_ = convolver.init(256, impulse_.data(), impulse_.size()) || ready_;
  }
#endif
}

void ExternalDspReverb::process(juce::AudioBuffer<float>& buffer, float mix) noexcept {
#if defined(NOUR_HAS_FFTCONVOLVER)
  if (!ready_ || mix <= 0.0f) return;
  const auto samples = std::min(buffer.getNumSamples(), maximumBlockSize_);
  const auto wet = std::clamp(mix, 0.0f, 1.0f);
  for (int channel = 0; channel < std::min(channels_, buffer.getNumChannels()); ++channel) {
    std::copy_n(buffer.getReadPointer(channel), samples, input_.data());
    std::fill_n(output_.data(), samples, 0.0f);
    convolver_[static_cast<std::size_t>(channel)].process(input_.data(), output_.data(), static_cast<std::size_t>(samples));
    auto* destination = buffer.getWritePointer(channel);
    for (int sample = 0; sample < samples; ++sample)
      destination[sample] = destination[sample] * (1.0f - wet) + output_[static_cast<std::size_t>(sample)] * wet;
  }
#else
  (void)buffer; (void)mix;
#endif
}

}  // namespace nour::audio
