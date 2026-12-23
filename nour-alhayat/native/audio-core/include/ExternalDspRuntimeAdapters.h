#pragma once

#include <array>
#include <vector>

#include <juce_audio_basics/juce_audio_basics.h>

#if defined(NOUR_HAS_SIGNALSMITH)
#include "signalsmith-stretch.h"
#endif
#if defined(NOUR_HAS_DAISYSP)
#include <Dynamics/limiter.h>
#endif
#if defined(NOUR_HAS_SOUNDTOUCH)
#include "SoundTouch.h"
#endif

namespace nour::audio {

class SignalsmithPitchAdapter final {
 public:
  void prepare(double sampleRate, int channels);
  void reset() noexcept;
  bool process(juce::AudioBuffer<float>& buffer, float transposeFactor) noexcept;

 private:
#if defined(NOUR_HAS_SIGNALSMITH)
  signalsmith::stretch::SignalsmithStretch<float> engine_{7};
#endif
  int channels_ = 2;
  bool ready_ = false;
};

class DaisyLimiterAdapter final {
 public:
  void prepare() noexcept;
  void process(juce::AudioBuffer<float>& buffer) noexcept;

 private:
#if defined(NOUR_HAS_DAISYSP)
  daisysp::Limiter limiter_{};
#endif
  bool ready_ = false;
};

class SoundTouchPitchAdapter final {
 public:
  void prepare(double sampleRate, int channels, int maximumBlockSize);
  void reset() noexcept;
  bool process(juce::AudioBuffer<float>& buffer, float semitones) noexcept;

 private:
#if defined(NOUR_HAS_SOUNDTOUCH)
  soundtouch::SoundTouch engine_{};
  std::vector<float> interleaved_;
#endif
  int channels_ = 2;
  int maximumBlockSize_ = 0;
  bool ready_ = false;
};

}  // namespace nour::audio
