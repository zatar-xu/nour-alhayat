#include "MixerEngine.h"

#include <algorithm>
#include <cmath>

namespace nour::audio {

namespace {
constexpr float kMinFrequency = 20.0f;
constexpr float kMaxFrequency = 20000.0f;
constexpr float kMinQ = 0.1f;
constexpr float kMaxQ = 20.0f;
constexpr float kMinGainDb = -24.0f;
constexpr float kMaxGainDb = 24.0f;
}

float MixerEngine::clampFinite(float value, float low, float high, float fallback) noexcept {
  if (!std::isfinite(value)) return fallback;
  return std::clamp(value, low, high);
}

void MixerEngine::prepare(double sampleRate, int maximumBlockSize, int channels) {
  sampleRate_ = std::max(8000.0, sampleRate);
  channels_ = std::clamp(channels, 1, 2);
  juce::dsp::ProcessSpec spec{sampleRate_, static_cast<juce::uint32>(std::max(1, maximumBlockSize)),
                              static_cast<juce::uint32>(channels_)};
  inputGain_.prepare(spec);
  outputGain_.prepare(spec);
  limiter_.prepare(spec);
  limiter_.setThreshold(parameters_.limiterCeilingDb);
  limiter_.setRelease(parameters_.limiterReleaseMs);
  for (auto& filter : filters_) filter.prepare(spec);
  updateFilters();
  reset();
}

void MixerEngine::reset() noexcept {
  inputGain_.reset();
  outputGain_.reset();
  limiter_.reset();
  for (auto& filter : filters_) filter.reset();
}

void MixerEngine::setParameters(const MixerParameters& incoming) {
  parameters_ = incoming;
  parameters_.inputGainDb = clampFinite(parameters_.inputGainDb, -60.0f, 24.0f, 0.0f);
  parameters_.outputGainDb = clampFinite(parameters_.outputGainDb, -60.0f, 24.0f, 0.0f);
  parameters_.pan = clampFinite(parameters_.pan, -1.0f, 1.0f, 0.0f);
  parameters_.limiterCeilingDb = clampFinite(parameters_.limiterCeilingDb, -20.0f, 0.0f, -1.0f);
  parameters_.limiterReleaseMs = clampFinite(parameters_.limiterReleaseMs, 1.0f, 1000.0f, 100.0f);
  for (auto& band : parameters_.eq) {
    band.frequencyHz = clampFinite(band.frequencyHz, kMinFrequency,
                                   static_cast<float>(sampleRate_ * 0.49), 1000.0f);
    band.gainDb = clampFinite(band.gainDb, kMinGainDb, kMaxGainDb, 0.0f);
    band.q = clampFinite(band.q, kMinQ, kMaxQ, 0.707f);
  }
  inputGain_.setGainDecibels(parameters_.inputGainDb);
  outputGain_.setGainDecibels(parameters_.outputGainDb);
  limiter_.setThreshold(parameters_.limiterCeilingDb);
  limiter_.setRelease(parameters_.limiterReleaseMs);
  updateFilters();
}

void MixerEngine::updateFilters() {
  for (std::size_t i = 0; i < filters_.size(); ++i) {
    const auto& band = parameters_.eq[i];
    const auto gain = band.enabled ? juce::Decibels::decibelsToGain(band.gainDb) : 1.0f;
    auto coefficients = Coefficients::makePeakFilter(sampleRate_, band.frequencyHz, band.q, gain);
    filters_[i].coefficients = coefficients;
  }
}

void MixerEngine::process(juce::AudioBuffer<float>& buffer) noexcept {
  if (parameters_.bypass || buffer.getNumSamples() == 0) return;
  const auto numChannels = std::min(buffer.getNumChannels(), channels_);
  if (numChannels == 0) return;

  juce::dsp::AudioBlock<float> block(buffer.getArrayOfWritePointers(),
                                     static_cast<size_t>(numChannels),
                                     static_cast<size_t>(buffer.getNumSamples()));
  juce::dsp::ProcessContextReplacing<float> context(block);
  context.isBypassed = false;
  inputGain_.process(context);
  for (std::size_t i = 0; i < filters_.size(); ++i) {
    if (parameters_.eq[i].enabled) filters_[i].process(context);
  }
  limiter_.process(context);
  outputGain_.process(context);

  if (numChannels >= 2 && parameters_.pan != 0.0f) {
    const auto pan = std::clamp(parameters_.pan, -1.0f, 1.0f);
    const auto angle = (pan + 1.0f) * juce::MathConstants<float>::halfPi * 0.5f;
    const auto leftGain = std::cos(angle);
    const auto rightGain = std::sin(angle);
    auto* left = buffer.getWritePointer(0);
    auto* right = buffer.getWritePointer(1);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      left[sample] *= leftGain;
      right[sample] *= rightGain;
    }
  }
}

}  // namespace nour::audio
