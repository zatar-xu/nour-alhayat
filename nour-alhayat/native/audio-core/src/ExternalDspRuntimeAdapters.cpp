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

}  // namespace nour::audio
