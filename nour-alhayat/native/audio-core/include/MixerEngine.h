#pragma once

#include <array>
#include <cstddef>

#include <juce_dsp/juce_dsp.h>

namespace nour::audio {

struct EqBand {
  float frequencyHz = 1000.0f;
  float gainDb = 0.0f;
  float q = 0.707f;
  bool enabled = false;
};

struct MixerParameters {
  float inputGainDb = 0.0f;
  float outputGainDb = 0.0f;
  float pan = 0.0f;
  float limiterCeilingDb = -1.0f;
  float limiterReleaseMs = 100.0f;
  bool bypass = false;
  std::array<EqBand, 4> eq{};
};

class MixerEngine final {
 public:
  MixerEngine() = default;
  ~MixerEngine() = default;

  MixerEngine(const MixerEngine&) = delete;
  MixerEngine& operator=(const MixerEngine&) = delete;

  void prepare(double sampleRate, int maximumBlockSize, int channels);
  void reset() noexcept;
  void setParameters(const MixerParameters& parameters);
  [[nodiscard]] MixerParameters parameters() const noexcept { return parameters_; }
  void process(juce::AudioBuffer<float>& buffer) noexcept;

 private:
  using Filter = juce::dsp::IIR::Filter<float>;
  using Coefficients = juce::dsp::IIR::Coefficients<float>;

  void updateFilters();
  static float clampFinite(float value, float low, float high, float fallback) noexcept;

  double sampleRate_ = 44100.0;
  int channels_ = 2;
  MixerParameters parameters_{};
  juce::dsp::Gain<float> inputGain_;
  juce::dsp::Gain<float> outputGain_;
  std::array<Filter, 4> filters_{};
  juce::dsp::Limiter<float> limiter_;
};

}  // namespace nour::audio
