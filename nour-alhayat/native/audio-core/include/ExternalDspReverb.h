#pragma once

#include <array>
#include <vector>

#include <juce_audio_basics/juce_audio_basics.h>

#if defined(NOUR_HAS_FFTCONVOLVER)
#include "FFTConvolver.h"
#endif

namespace nour::audio {

// Optional partitioned convolution insert. It is prepared before the realtime
// callback and performs no allocation while processing. The JUCE reverb remains
// the default path; this insert is enabled only by the native DSP build flag.
class ExternalDspReverb final {
 public:
  void prepare(double sampleRate, int maximumBlockSize, int channels);
  void reset() noexcept;
  void process(juce::AudioBuffer<float>& buffer, float mix) noexcept;

 private:
#if defined(NOUR_HAS_FFTCONVOLVER)
  std::vector<float> input_;
  std::vector<float> output_;
  std::vector<float> impulse_;
  std::array<fftconvolver::FFTConvolver, 2> convolver_{};
#endif
  int channels_ = 2;
  int maximumBlockSize_ = 0;
  // The flag is used only by the optional FFTConvolver implementation. Keep
  // it present in the always-built type so the ABI stays stable on Android.
  [[maybe_unused]] bool ready_ = false;
};

}  // namespace nour::audio
