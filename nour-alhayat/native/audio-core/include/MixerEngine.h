#pragma once

#include <array>
#include <atomic>
#include <cstddef>
#include <mutex>
#include <vector>

#include <juce_dsp/juce_dsp.h>

#include "PhaseVocoderProcessor.h"
#include "ExternalDspReverb.h"
#include "ExternalDspRuntimeAdapters.h"

#if defined(NOUR_HAS_DAISYSP)
#include <Dynamics/limiter.h>
#endif

namespace nour::audio {

struct EqBand {
  float frequencyHz = 1000.0f;
  float gainDb = 0.0f;
  float q = 0.707f;
  bool enabled = false;
  int filterType = 0; // 0 peak, 1 low shelf, 2 high shelf, 3 high pass, 4 low pass, 5 notch, 6 band pass
};

// Dynamics controls are intentionally separate from the compressor controls.
// Both modules are disabled by default so existing MixerParameters keep their
// previous signal path and callers can opt in without an API migration.
struct NoiseGateParameters {
  bool enabled = false;
  float thresholdDb = -60.0f;
  float attackMs = 1.0f;
  float holdMs = 0.0f;
  float releaseMs = 80.0f;
  float rangeDb = -80.0f;
};

struct ExpanderParameters {
  bool enabled = false;
  float thresholdDb = -50.0f;
  float ratio = 2.0f;
  float attackMs = 1.0f;
  float releaseMs = 100.0f;
  float rangeDb = -80.0f;
};

struct MultibandCompressorParameters {
  bool enabled = false;
  float lowCrossoverHz = 160.0f;
  float highCrossoverHz = 4000.0f;
  std::array<float, 3> thresholdDb{-18.0f, -18.0f, -18.0f};
  std::array<float, 3> ratio{2.0f, 2.0f, 2.0f};
  float attackMs = 10.0f;
  float releaseMs = 120.0f;
  float makeupGainDb = 0.0f;
};

struct DeEsserParameters {
  bool enabled = false;
  float frequencyHz = 6500.0f;
  float q = 2.0f;
  float thresholdDb = -24.0f;
  float reductionDb = 12.0f;
  float attackMs = 1.0f;
  float releaseMs = 80.0f;
};

// A bounded, single-band dynamic EQ. The detector and the processed band use
// the same band-pass response, so gain reduction is limited to the selected
// frequency region instead of attenuating the whole signal.
struct DynamicEqParameters {
  bool enabled = false;
  float frequencyHz = 3000.0f;
  float q = 1.0f;
  float thresholdDb = -24.0f;
  float maxReductionDb = 12.0f;
  float attackMs = 5.0f;
  float releaseMs = 120.0f;
};

// Bounded transient shaper based on linked fast/slow peak envelopes. It only
// changes the gain around detected attacks and leaves the sustained signal at
// unity, which makes it suitable for realtime use without lookahead buffers.
struct TransientShaperParameters {
  bool enabled = false;
  float attack = 0.0f;
  float sustain = 0.0f;
  float attackMs = 1.0f;
  float releaseMs = 80.0f;
};

struct RestorationParameters {
  bool noiseReduction = false;
  bool deClick = false;
  bool deClip = false;
  float noiseThresholdDb = -48.0f;
  float reductionDb = 18.0f;
  float clickThreshold = 0.92f;
  float clipCeiling = 0.98f;
  bool humRemoval = false;
  float humFrequencyHz = 50.0f;
  float humQ = 8.0f;
};

struct AdvancedProcessingParameters {
  bool agcEnabled = false;
  float agcTargetDb = -18.0f;
  float agcMaxGainDb = 12.0f;
  float agcAttackMs = 20.0f;
  float agcReleaseMs = 250.0f;
  bool upwardCompressionEnabled = false;
  float upwardThresholdDb = -36.0f;
  float upwardRatio = 2.0f;
  float upwardMaxGainDb = 12.0f;
  bool saturationEnabled = false;
  int saturationMode = 0; // 0 soft clip, 1 tape, 2 tube
  float saturationDrive = 1.0f;
  float saturationMix = 0.0f;
};

struct VoiceProcessingParameters {
  bool enabled = false;
  float formantShiftSemitones = 0.0f;
  float presence = 0.0f;
  bool deReverb = false;
  float deReverbAmount = 0.0f;
};

struct SidechainParameters {
  bool enabled = false;
  float thresholdDb = -24.0f;
  float ratio = 4.0f;
  float attackMs = 5.0f;
  float releaseMs = 120.0f;
  float rangeDb = -24.0f;
};

struct RoutingRouteParameters {
  int from = 0; // 0=input, 1=subgroup, 2=fx, 3=master
  int to = 3;
  float gain = 1.0f;
  bool preFader = false;
  bool enabled = false;
};

struct AutomationPoint {
  float timeMs = 0.0f;
  float value = 1.0f;
};

struct MasterAutomation {
  bool enabled = false;
  float loopMs = 0.0f;
  int count = 0;
  std::array<AutomationPoint, 32> points{};
};

struct MixerParameters {
  float inputGainDb = 0.0f;
  float outputGainDb = 0.0f;
  float pan = 0.0f;
  float limiterCeilingDb = -1.0f;
  float limiterReleaseMs = 100.0f;
  float compressorThresholdDb = 0.0f;
  float compressorRatio = 1.0f;
  float compressorAttackMs = 10.0f;
  float compressorReleaseMs = 100.0f;
  float delayTimeMs = 0.0f;
  float delayFeedback = 0.0f;
  float delayMix = 0.0f;
  float stereoWidth = 1.0f;
  float reverbRoomSize = 0.5f;
  float reverbDamping = 0.5f;
  float reverbWet = 0.0f;
  float reverbDry = 1.0f;
  float reverbWidth = 1.0f;
  float chorusRateHz = 1.5f;
  float chorusDepth = 0.0f;
  float chorusMix = 0.0f;
  // 0=normal delay, 1=ping-pong, 2=multi-tap.
  int delayMode = 0;
  std::array<float, 3> delayTapTimesMs{120.0f, 240.0f, 360.0f};
  std::array<float, 3> delayTapGains{0.5f, 0.25f, 0.125f};
  // 0=room, 1=hall, 2=plate, 3=chamber, 4=spring.
  int reverbMode = 0;
  // 0=chorus, 1=flanger, 2=tremolo, 3=vibrato.
  int modulationMode = 0;
  float modulationRateHz = 1.5f;
  float modulationDepth = 0.0f;
  float auxSendDb = -60.0f;
  float auxReturnDb = 0.0f;
  float subgroupGainDb = 0.0f;
  float fxSendDb = -60.0f;
  float fxReturnDb = 0.0f;
  float parallelMix = 0.0f;
  bool bypass = false;
  NoiseGateParameters noiseGate{};
  ExpanderParameters expander{};
  MultibandCompressorParameters multibandCompressor{};
  DeEsserParameters deEsser{};
  DynamicEqParameters dynamicEq{};
  TransientShaperParameters transientShaper{};
  RestorationParameters restoration{};
  AdvancedProcessingParameters advanced{};
  VoiceProcessingParameters voice{};
  SidechainParameters sidechain{};
  std::array<RoutingRouteParameters, 16> routingRoutes{};
  MasterAutomation masterAutomation{};
  MasterAutomation panAutomation{};
  MasterAutomation outputGainAutomation{};
  MasterAutomation stereoWidthAutomation{};
  std::array<EqBand, 31> eq{};
};

class MixerEngine final {
 public:
  MixerEngine() = default;
  ~MixerEngine() = default;

  MixerEngine(const MixerEngine&) = delete;
  MixerEngine& operator=(const MixerEngine&) = delete;

  void prepare(double sampleRate, int maximumBlockSize, int channels);
  void reset() noexcept;
  void beginParameterBatch() noexcept;
  void endParameterBatch() noexcept;
  void setParameters(const MixerParameters& parameters);
  [[nodiscard]] MixerParameters parameters() const noexcept {
    std::lock_guard<std::mutex> lock(parameterMutex_);
    return parameters_;
  }
  [[nodiscard]] float lastPeak() const noexcept { return lastPeak_; }
  [[nodiscard]] float lastRms() const noexcept { return lastRms_; }
  [[nodiscard]] const std::vector<float>& spectrum() const noexcept { return spectrum_; }
  [[nodiscard]] float stereoCorrelation() const noexcept { return stereoCorrelation_; }
  [[nodiscard]] bool clipping() const noexcept { return clipping_; }
  [[nodiscard]] float momentaryLufs() const noexcept { return momentaryLufs_; }
  [[nodiscard]] float integratedLufs() const noexcept { return integratedLufs_; }
  [[nodiscard]] float shortTermLufs() const noexcept { return shortTermLufs_; }
  [[nodiscard]] float loudnessRange() const noexcept { return loudnessRange_; }
  [[nodiscard]] float truePeakApprox() const noexcept { return truePeakApprox_; }
  [[nodiscard]] float midRms() const noexcept { return midRms_; }
  [[nodiscard]] float sideRms() const noexcept { return sideRms_; }
  [[nodiscard]] float lastProcessMs() const noexcept { return lastProcessMs_; }
  [[nodiscard]] float maxProcessMs() const noexcept { return maxProcessMs_; }
  [[nodiscard]] std::uint64_t bufferUnderruns() const noexcept { return bufferUnderruns_.load(std::memory_order_relaxed); }
  [[nodiscard]] const std::vector<float>& spectrogram() const noexcept { return spectrogram_; }
  [[nodiscard]] const std::array<float, 256>& waveform() const noexcept { return waveform_; }
  [[nodiscard]] const std::array<std::array<float, 2>, 128>& vectorscope() const noexcept { return vectorscope_; }
  void process(juce::AudioBuffer<float>& buffer) noexcept;

 private:
  using Filter = juce::dsp::IIR::Filter<float>;
  using Coefficients = juce::dsp::IIR::Coefficients<float>;

  void updateFilters();
  static float clampFinite(float value, float low, float high, float fallback) noexcept;
  void updateDynamicsFilters();

  double sampleRate_ = 44100.0;
  int channels_ = 2;
  int parameterBatchDepth_ = 0;
  MixerParameters parameters_{};
  juce::dsp::Gain<float> inputGain_;
  juce::dsp::Gain<float> outputGain_;
  std::array<Filter, 31> filters_{};
  juce::dsp::Limiter<float> limiter_;
  juce::dsp::Compressor<float> compressor_;
  float dynamicsEnvelope_ = 0.0f;
  float gateGain_ = 1.0f;
  float sidechainGain_ = 1.0f;
  int gateHoldSamples_ = 0;
  std::array<std::array<Filter, 2>, 4> multibandFilters_{};
  std::array<juce::dsp::Compressor<float>, 3> multibandCompressors_{};
  std::array<juce::AudioBuffer<float>, 3> multibandBuffers_{};
  Filter deEsserFilter_[2];
  float deEsserEnvelope_ = 0.0f;
  std::array<Filter, 2> dynamicEqFilter_{};
  std::array<Filter, 2> humFilter_{};
  std::array<std::array<Filter, 3>, 2> humHarmonicFilters_{};
  std::array<Filter, 3> voiceFilters_{};
  PhaseVocoderProcessor phaseVocoder_{};
  juce::dsp::Oversampling<float> truePeakOversampler_{
      2, 3, juce::dsp::Oversampling<float>::filterHalfBandFIREquiripple, true, false};
  float dereverbEnvelope_ = 0.0f;
  float dynamicEqEnvelope_ = 0.0f;
  float transientFastEnvelope_ = 0.0f;
  float transientSlowEnvelope_ = 0.0f;
  float restorationNoiseFloor_ = 0.0f;
  std::array<float, 2> restorationPrevious_{};
  float agcGain_ = 1.0f;
  double automationSamplePosition_ = 0.0;
  juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear> delayLine_{48000};
  std::array<juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear>, 3> delayTaps_{{
      juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear>(48000),
      juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear>(48000),
      juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear>(48000)}};
  juce::dsp::DelayLine<float, juce::dsp::DelayLineInterpolationTypes::Linear> modulationDelay_{48000};
  float modulationPhase_ = 0.0f;
  juce::dsp::Reverb reverb_;
  ExternalDspReverb externalDspReverb_;
  juce::dsp::Chorus<float> chorus_;
  juce::AudioBuffer<float> auxBuffer_;
  juce::AudioBuffer<float> subgroupBuffer_;
  float lastPeak_ = 0.0f;
  float lastRms_ = 0.0f;
  juce::dsp::FFT fft_{11};
  juce::dsp::WindowingFunction<float> fftWindow_{2048, juce::dsp::WindowingFunction<float>::hann};
  std::vector<float> fftData_;
  std::vector<float> spectrum_;
  int fftWritePos_ = 0;
  float stereoCorrelation_ = 1.0f;
  bool clipping_ = false;
  float momentaryLufs_ = -120.0f;
  float integratedLufs_ = -120.0f;
  float shortTermLufs_ = -120.0f;
  float loudnessRange_ = 0.0f;
  double loudnessBlockEnergy_ = 0.0;
  int loudnessBlockSamples_ = 0;
  std::array<float, 256> loudnessBlocks_{};
  int loudnessBlockCount_ = 0;
  float truePeakApprox_ = 0.0f;
  float midRms_ = 0.0f;
  float sideRms_ = 0.0f;
  float lastProcessMs_ = 0.0f;
  float maxProcessMs_ = 0.0f;
  std::atomic<std::uint64_t> bufferUnderruns_{0};
  DaisyLimiterAdapter daisyLimiter_{};
  ChowSoftClipAdapter chowSoftClip_{};
  KfrRmsAdapter kfrRms_{};
  LspDepopperAdapter lspDepopper_{};
  FaustSoftClipAdapter faustSoftClip_{};
  std::array<float, 2> previousSamples_{};
  juce::dsp::IIR::Filter<float> loudnessHighPass_;
  juce::dsp::IIR::Filter<float> loudnessShelf_;
  juce::AudioBuffer<float> loudnessBuffer_;
  std::vector<float> spectrogram_;
  int spectrogramFrame_ = 0;
  std::array<float, 256> waveform_{};
  std::array<std::array<float, 2>, 128> vectorscope_{};
  // UI/TurboModule parameter writes and the realtime callback can run on
  // different threads. Writers take this lock while rebuilding the graph.
  // The realtime callback uses try_lock and never waits on the UI thread.
  mutable std::mutex parameterMutex_;
};

}  // namespace nour::audio
