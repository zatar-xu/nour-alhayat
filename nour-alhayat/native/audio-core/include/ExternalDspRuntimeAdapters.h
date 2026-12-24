#pragma once

#include <array>
#include <vector>

#include <juce_audio_basics/juce_audio_basics.h>
#include <juce_dsp/juce_dsp.h>
#include "FaustSoftClipGenerated.h"

#if defined(NOUR_HAS_SIGNALSMITH)
#include "signalsmith-stretch.h"
#endif
#if defined(NOUR_HAS_DAISYSP)
#include <Dynamics/limiter.h>
#endif
#if defined(NOUR_HAS_SOUNDTOUCH)
#include "SoundTouch.h"
#endif
#if defined(NOUR_HAS_CHOWDSP)
#include "chowdsp_waveshapers/Waveshapers/chowdsp_SoftClipper.h"
#endif
#if defined(NOUR_HAS_KFR)
#include <kfr/all.hpp>
#endif
#if defined(NOUR_HAS_LSP_DSP_UNITS)
#include <lsp-plug.in/dsp-units/util/Depopper.h>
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

// ChowDSP's normalized polynomial waveshaper is used by the saturation insert.
// It is a real provider-backed path; the JUCE path remains the fallback when
// the optional provider is not present in a platform build.
class ChowSoftClipAdapter final {
 public:
  void prepare(const juce::dsp::ProcessSpec& spec) noexcept;
  bool process(juce::AudioBuffer<float>& buffer, float drive, float mix) noexcept;

 private:
#if defined(NOUR_HAS_CHOWDSP)
  chowdsp::SoftClipper<5, float> clipper_{};
#endif
  bool ready_ = false;
};

// KFR is used for the realtime RMS reduction. The vector is reserved during
// prepare(), so the audio callback does not allocate.
class KfrRmsAdapter final {
 public:
  void prepare(int maximumBlockSize) noexcept;
  float process(const juce::AudioBuffer<float>& buffer) noexcept;

 private:
#if defined(NOUR_HAS_KFR)
  kfr::univector<float> samples_{};
#endif
  int maximumBlockSize_ = 0;
};

class LspDepopperAdapter final {
 public:
  void prepare(double sampleRate, int maximumBlockSize) noexcept;
  void reset() noexcept;
  bool process(juce::AudioBuffer<float>& buffer) noexcept;
 private:
#if defined(NOUR_HAS_LSP_DSP_UNITS)
  lsp::dspu::Depopper depopper_{};
  std::vector<float> envelope_{};
  std::vector<float> gain_{};
#endif
  int maximumBlockSize_ = 0;
  bool ready_ = false;
};

class FaustSoftClipAdapter final {
 public:
  bool process(juce::AudioBuffer<float>& buffer, float drive, float mix) noexcept;
};

}  // namespace nour::audio
