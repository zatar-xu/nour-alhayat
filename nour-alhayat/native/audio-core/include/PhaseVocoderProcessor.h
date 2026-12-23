#pragma once

#include <array>
#include <complex>
#include <cstdint>

#include <juce_dsp/juce_dsp.h>

#if defined(NOUR_HAS_SIGNALSMITH)
#include "signalsmith-stretch.h"
#endif

namespace nour::audio {

// Fixed-size, streaming STFT processor. It keeps all storage preallocated and
// uses phase propagation between frames rather than block-local FFT swapping.
// The spectral envelope is remapped around the source bin to provide a real
// formant-style shift while preserving the input's temporal rate.
class PhaseVocoderProcessor final {
 public:
  void prepare(double sampleRate, int channels) noexcept;
  void reset() noexcept;
  void process(juce::AudioBuffer<float>& buffer, float spectralRatio,
               float dereverbAmount = 0.0f, float denoiseAmount = 0.0f) noexcept;

 private:
  static constexpr int kOrder = 11;
  static constexpr int kSize = 1 << kOrder;
  static constexpr int kHop = kSize / 4;
  static constexpr int kRing = kSize * 8;

  float wrapPhase(float phase) const noexcept;
  void processFrame(int channel, float spectralRatio, float dereverbAmount,
                    float denoiseAmount, std::array<float, kSize * 2>& fftData) noexcept;

  juce::dsp::FFT fft_{kOrder};
  juce::dsp::WindowingFunction<float> window_{kSize, juce::dsp::WindowingFunction<float>::hann};
  double sampleRate_ = 48000.0;
  int channels_ = 2;
  std::array<std::array<float, kSize>, 2> inputRing_{};
  std::array<std::array<float, kRing>, 2> outputRing_{};
  std::array<std::array<float, kRing>, 2> normalizer_{};
  std::array<std::array<float, kSize * 2>, 2> previousPhase_{};
  std::array<std::array<float, kSize * 2>, 2> synthesisPhase_{};
  std::array<std::array<float, kSize / 2 + 1>, 2> reverbPower_{};
  std::array<std::array<float, kSize / 2 + 1>, 2> noisePower_{};
  std::array<float, kSize * 2> fftData_{};
  std::array<float, kSize> windowValues_{};
  int inputWrite_ = 0;
  int samplesSinceFrame_ = 0;
  std::int64_t inputAbsolute_ = 0;
  std::int64_t nextFrameStart_ = 0;
  std::int64_t outputAbsolute_ = 0;
#if defined(NOUR_HAS_SIGNALSMITH)
  signalsmith::stretch::SignalsmithStretch<float> signalsmithStretch_{7};
#endif
};

}  // namespace nour::audio
