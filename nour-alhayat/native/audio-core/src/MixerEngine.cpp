#include "MixerEngine.h"

#include <algorithm>
#include <cmath>

namespace nour::audio {

namespace {
constexpr float kMinFrequency = 20.0f;
constexpr float kMinQ = 0.1f;
constexpr float kMaxQ = 20.0f;
constexpr float kMinGainDb = -24.0f;
constexpr float kMaxGainDb = 24.0f;
constexpr float kMinDynamicsRangeDb = -80.0f;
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
  compressor_.prepare(spec);
  delayLine_.prepare(spec);
  delayLine_.setMaximumDelayInSamples(static_cast<int>(sampleRate_ * 2.0));
  for (auto& tap : delayTaps_) {
    tap.prepare(spec);
    tap.setMaximumDelayInSamples(static_cast<int>(sampleRate_ * 2.0));
  }
  modulationDelay_.prepare(spec);
  modulationDelay_.setMaximumDelayInSamples(static_cast<int>(sampleRate_ * 2.0));
  reverb_.prepare(spec);
  externalDspReverb_.prepare(sampleRate_, maximumBlockSize, channels_);
  chorus_.prepare(spec);
  phaseVocoder_.prepare(sampleRate_, channels_);
  daisyLimiter_.prepare();
  chowSoftClip_.prepare(spec);
  kfrRms_.prepare(maximumBlockSize);
  lspDepopper_.prepare(sampleRate_, maximumBlockSize);
  truePeakOversampler_.initProcessing(static_cast<size_t>(std::max(1, maximumBlockSize)));
  truePeakOversampler_.reset();
  auxBuffer_.setSize(channels_, std::max(1, maximumBlockSize), false, true, true);
  subgroupBuffer_.setSize(channels_, std::max(1, maximumBlockSize), false, true, true);
  loudnessBuffer_.setSize(channels_, std::max(1, maximumBlockSize), false, true, true);
  for (auto& band : multibandBuffers_)
    band.setSize(channels_, std::max(1, maximumBlockSize), false, true, true);
  for (auto& band : multibandCompressors_) band.prepare(spec);
  for (auto& channelFilters : multibandFilters_)
    for (auto& filter : channelFilters) filter.prepare(spec);
  for (auto& filter : deEsserFilter_) filter.prepare(spec);
  for (auto& filter : dynamicEqFilter_) filter.prepare(spec);
  for (auto& filter : humFilter_) filter.prepare(spec);
  for (auto& channelFilters : humHarmonicFilters_)
    for (auto& filter : channelFilters) filter.prepare(spec);
  for (auto& filter : voiceFilters_) filter.prepare(spec);
  loudnessHighPass_.prepare(spec);
  loudnessShelf_.prepare(spec);
  loudnessHighPass_.coefficients = Coefficients::makeHighPass(sampleRate_, 60.0, 0.707);
  loudnessShelf_.coefficients = Coefficients::makeHighShelf(sampleRate_, 1500.0, 0.707,
                                                            juce::Decibels::decibelsToGain(4.0f));
  fftData_.assign(4096, 0.0f);
  spectrum_.assign(1024, 0.0f);
  spectrogram_.assign(64 * 128, 0.0f);
  limiter_.setThreshold(parameters_.limiterCeilingDb);
  limiter_.setRelease(parameters_.limiterReleaseMs);
  // Apply the default parameter object during preparation as well as during
  // later UI updates. Without this, a newly created session can enter the
  // callback with JUCE's processor defaults instead of MixerParameters,
  // producing an invalid silent first signal for analyzer-only sessions.
  compressor_.setThreshold(parameters_.compressorThresholdDb);
  compressor_.setRatio(parameters_.compressorRatio);
  compressor_.setAttack(parameters_.compressorAttackMs);
  compressor_.setRelease(parameters_.compressorReleaseMs);
  for (auto& filter : filters_) filter.prepare(spec);
  updateFilters();
  reset();
}

void MixerEngine::reset() noexcept {
  inputGain_.reset();
  outputGain_.reset();
  limiter_.reset();
  compressor_.reset();
  dynamicsEnvelope_ = 0.0f;
  gateGain_ = 1.0f;
  gateHoldSamples_ = 0;
  delayLine_.reset();
  for (auto& tap : delayTaps_) tap.reset();
  modulationDelay_.reset();
  modulationPhase_ = 0.0f;
  reverb_.reset();
  externalDspReverb_.reset();
  chorus_.reset();
  phaseVocoder_.reset();
  lspDepopper_.reset();
  truePeakOversampler_.reset();
  for (auto& band : multibandCompressors_) band.reset();
  for (auto& channelFilters : multibandFilters_)
    for (auto& filter : channelFilters) filter.reset();
  for (auto& filter : deEsserFilter_) filter.reset();
  deEsserEnvelope_ = 0.0f;
  for (auto& filter : dynamicEqFilter_) filter.reset();
  for (auto& filter : humFilter_) filter.reset();
  for (auto& channelFilters : humHarmonicFilters_)
    for (auto& filter : channelFilters) filter.reset();
  for (auto& filter : voiceFilters_) filter.reset();
  dereverbEnvelope_ = 0.0f;
  dynamicEqEnvelope_ = 0.0f;
  transientFastEnvelope_ = 0.0f;
  transientSlowEnvelope_ = 0.0f;
  restorationNoiseFloor_ = 0.0f;
  restorationPrevious_.fill(0.0f);
  agcGain_ = 1.0f;
  automationSamplePosition_ = 0.0;
  auxBuffer_.clear();
  subgroupBuffer_.clear();
  sidechainGain_ = 1.0f;
  loudnessBuffer_.clear();
  loudnessHighPass_.reset();
  loudnessShelf_.reset();
  lastPeak_ = 0.0f;
  lastRms_ = 0.0f;
  std::fill(fftData_.begin(), fftData_.end(), 0.0f);
  std::fill(spectrum_.begin(), spectrum_.end(), 0.0f);
  fftWritePos_ = 0;
  stereoCorrelation_ = 1.0f;
  clipping_ = false;
  momentaryLufs_ = -120.0f;
  integratedLufs_ = -120.0f;
  loudnessBlockEnergy_ = 0.0;
  loudnessBlockSamples_ = 0;
  loudnessBlockCount_ = 0;
  loudnessBlocks_.fill(0.0f);
  truePeakApprox_ = 0.0f;
  previousSamples_.fill(0.0f);
  std::fill(spectrogram_.begin(), spectrogram_.end(), 0.0f);
  spectrogramFrame_ = 0;
  waveform_.fill(0.0f);
  for (auto& point : vectorscope_) point = {0.0f, 0.0f};
  shortTermLufs_ = -120.0f;
  loudnessRange_ = 0.0f;
  midRms_ = 0.0f;
  sideRms_ = 0.0f;
  lastProcessMs_ = 0.0f;
  maxProcessMs_ = 0.0f;
  bufferUnderruns_.store(0, std::memory_order_relaxed);
  for (auto& filter : filters_) filter.reset();
}

void MixerEngine::beginParameterBatch() noexcept {
  std::lock_guard<std::mutex> lock(parameterMutex_);
  ++parameterBatchDepth_;
}

void MixerEngine::endParameterBatch() noexcept {
  std::lock_guard<std::mutex> lock(parameterMutex_);
  if (parameterBatchDepth_ == 0) return;
  --parameterBatchDepth_;
  if (parameterBatchDepth_ == 0) {
    updateDynamicsFilters();
    updateFilters();
  }
}

void MixerEngine::setParameters(const MixerParameters& incoming) {
  std::lock_guard<std::mutex> lock(parameterMutex_);
  parameters_ = incoming;
  parameters_.inputGainDb = clampFinite(parameters_.inputGainDb, -60.0f, 24.0f, 0.0f);
  parameters_.outputGainDb = clampFinite(parameters_.outputGainDb, -60.0f, 24.0f, 0.0f);
  parameters_.pan = clampFinite(parameters_.pan, -1.0f, 1.0f, 0.0f);
  parameters_.limiterCeilingDb = clampFinite(parameters_.limiterCeilingDb, -20.0f, 0.0f, -1.0f);
  parameters_.limiterReleaseMs = clampFinite(parameters_.limiterReleaseMs, 1.0f, 1000.0f, 100.0f);
  parameters_.compressorThresholdDb = clampFinite(parameters_.compressorThresholdDb, -60.0f, 0.0f, 0.0f);
  parameters_.compressorRatio = clampFinite(parameters_.compressorRatio, 1.0f, 20.0f, 1.0f);
  parameters_.compressorAttackMs = clampFinite(parameters_.compressorAttackMs, 0.1f, 200.0f, 10.0f);
  parameters_.compressorReleaseMs = clampFinite(parameters_.compressorReleaseMs, 1.0f, 2000.0f, 100.0f);
  parameters_.delayTimeMs = clampFinite(parameters_.delayTimeMs, 0.0f, 2000.0f, 0.0f);
  parameters_.delayFeedback = clampFinite(parameters_.delayFeedback, 0.0f, 0.95f, 0.0f);
  parameters_.delayMix = clampFinite(parameters_.delayMix, 0.0f, 1.0f, 0.0f);
  parameters_.delayMode = std::clamp(parameters_.delayMode, 0, 2);
  for (auto& time : parameters_.delayTapTimesMs) time = clampFinite(time, 1.0f, 2000.0f, 120.0f);
  for (auto& gain : parameters_.delayTapGains) gain = clampFinite(gain, -1.0f, 1.0f, 0.0f);
  parameters_.stereoWidth = clampFinite(parameters_.stereoWidth, 0.0f, 2.0f, 1.0f);
  parameters_.reverbRoomSize = clampFinite(parameters_.reverbRoomSize, 0.0f, 1.0f, 0.5f);
  parameters_.reverbDamping = clampFinite(parameters_.reverbDamping, 0.0f, 1.0f, 0.5f);
  parameters_.reverbWet = clampFinite(parameters_.reverbWet, 0.0f, 1.0f, 0.0f);
  parameters_.reverbDry = clampFinite(parameters_.reverbDry, 0.0f, 1.0f, 1.0f);
  parameters_.reverbWidth = clampFinite(parameters_.reverbWidth, 0.0f, 1.0f, 1.0f);
  parameters_.chorusRateHz = clampFinite(parameters_.chorusRateHz, 0.1f, 20.0f, 1.5f);
  parameters_.chorusDepth = clampFinite(parameters_.chorusDepth, 0.0f, 1.0f, 0.0f);
  parameters_.chorusMix = clampFinite(parameters_.chorusMix, 0.0f, 1.0f, 0.0f);
  parameters_.reverbMode = std::clamp(parameters_.reverbMode, 0, 4);
  parameters_.modulationMode = std::clamp(parameters_.modulationMode, 0, 3);
  parameters_.modulationRateHz = clampFinite(parameters_.modulationRateHz, 0.05f, 20.0f, 1.5f);
  parameters_.modulationDepth = clampFinite(parameters_.modulationDepth, 0.0f, 1.0f, 0.0f);
  parameters_.auxSendDb = clampFinite(parameters_.auxSendDb, -60.0f, 12.0f, -60.0f);
  parameters_.auxReturnDb = clampFinite(parameters_.auxReturnDb, -60.0f, 12.0f, 0.0f);
  parameters_.subgroupGainDb = clampFinite(parameters_.subgroupGainDb, -60.0f, 12.0f, 0.0f);
  parameters_.fxSendDb = clampFinite(parameters_.fxSendDb, -60.0f, 12.0f, -60.0f);
  parameters_.fxReturnDb = clampFinite(parameters_.fxReturnDb, -60.0f, 12.0f, 0.0f);
  parameters_.parallelMix = clampFinite(parameters_.parallelMix, 0.0f, 1.0f, 0.0f);
  parameters_.sidechain.thresholdDb = clampFinite(parameters_.sidechain.thresholdDb, -80.0f, 0.0f, -24.0f);
  parameters_.sidechain.ratio = clampFinite(parameters_.sidechain.ratio, 1.0f, 20.0f, 4.0f);
  parameters_.sidechain.attackMs = clampFinite(parameters_.sidechain.attackMs, 0.1f, 500.0f, 5.0f);
  parameters_.sidechain.releaseMs = clampFinite(parameters_.sidechain.releaseMs, 1.0f, 2000.0f, 120.0f);
  parameters_.sidechain.rangeDb = clampFinite(parameters_.sidechain.rangeDb, -80.0f, 0.0f, -24.0f);
  for (auto& route : parameters_.routingRoutes) {
    route.from = std::clamp(route.from, 0, 3);
    route.to = std::clamp(route.to, 0, 3);
    route.gain = clampFinite(route.gain, 0.0f, 4.0f, 1.0f);
    if (route.from == route.to) route.enabled = false;
  }
  parameters_.noiseGate.thresholdDb = clampFinite(parameters_.noiseGate.thresholdDb, -100.0f, 0.0f, -60.0f);
  parameters_.noiseGate.attackMs = clampFinite(parameters_.noiseGate.attackMs, 0.01f, 2000.0f, 1.0f);
  parameters_.noiseGate.holdMs = clampFinite(parameters_.noiseGate.holdMs, 0.0f, 5000.0f, 0.0f);
  parameters_.noiseGate.releaseMs = clampFinite(parameters_.noiseGate.releaseMs, 0.01f, 5000.0f, 80.0f);
  parameters_.noiseGate.rangeDb = clampFinite(parameters_.noiseGate.rangeDb, kMinDynamicsRangeDb, 0.0f, -80.0f);
  parameters_.expander.thresholdDb = clampFinite(parameters_.expander.thresholdDb, -100.0f, 0.0f, -50.0f);
  parameters_.expander.ratio = clampFinite(parameters_.expander.ratio, 1.0f, 20.0f, 2.0f);
  parameters_.expander.attackMs = clampFinite(parameters_.expander.attackMs, 0.01f, 2000.0f, 1.0f);
  parameters_.expander.releaseMs = clampFinite(parameters_.expander.releaseMs, 0.01f, 5000.0f, 100.0f);
  parameters_.expander.rangeDb = clampFinite(parameters_.expander.rangeDb, kMinDynamicsRangeDb, 0.0f, -80.0f);
  parameters_.multibandCompressor.lowCrossoverHz = clampFinite(parameters_.multibandCompressor.lowCrossoverHz, 40.0f, 1000.0f, 160.0f);
  parameters_.multibandCompressor.highCrossoverHz = clampFinite(parameters_.multibandCompressor.highCrossoverHz, 1000.0f, 18000.0f, 4000.0f);
  if (parameters_.multibandCompressor.highCrossoverHz <= parameters_.multibandCompressor.lowCrossoverHz + 100.0f)
    parameters_.multibandCompressor.highCrossoverHz = std::min(18000.0f, parameters_.multibandCompressor.lowCrossoverHz + 100.0f);
  for (auto& threshold : parameters_.multibandCompressor.thresholdDb)
    threshold = clampFinite(threshold, -60.0f, 0.0f, -18.0f);
  for (auto& ratio : parameters_.multibandCompressor.ratio)
    ratio = clampFinite(ratio, 1.0f, 20.0f, 2.0f);
  parameters_.multibandCompressor.attackMs = clampFinite(parameters_.multibandCompressor.attackMs, 0.1f, 200.0f, 10.0f);
  parameters_.multibandCompressor.releaseMs = clampFinite(parameters_.multibandCompressor.releaseMs, 1.0f, 2000.0f, 120.0f);
  parameters_.multibandCompressor.makeupGainDb = clampFinite(parameters_.multibandCompressor.makeupGainDb, -12.0f, 12.0f, 0.0f);
  parameters_.deEsser.frequencyHz = clampFinite(parameters_.deEsser.frequencyHz, 2000.0f, 16000.0f, 6500.0f);
  parameters_.deEsser.q = clampFinite(parameters_.deEsser.q, 0.3f, 12.0f, 2.0f);
  parameters_.deEsser.thresholdDb = clampFinite(parameters_.deEsser.thresholdDb, -60.0f, 0.0f, -24.0f);
  parameters_.deEsser.reductionDb = clampFinite(parameters_.deEsser.reductionDb, 0.0f, 24.0f, 12.0f);
  parameters_.deEsser.attackMs = clampFinite(parameters_.deEsser.attackMs, 0.1f, 100.0f, 1.0f);
  parameters_.deEsser.releaseMs = clampFinite(parameters_.deEsser.releaseMs, 1.0f, 1000.0f, 80.0f);
  parameters_.dynamicEq.frequencyHz = clampFinite(parameters_.dynamicEq.frequencyHz, 80.0f,
                                                   static_cast<float>(sampleRate_ * 0.45), 3000.0f);
  parameters_.dynamicEq.q = clampFinite(parameters_.dynamicEq.q, 0.2f, 12.0f, 1.0f);
  parameters_.dynamicEq.thresholdDb = clampFinite(parameters_.dynamicEq.thresholdDb, -80.0f, 0.0f, -24.0f);
  parameters_.dynamicEq.maxReductionDb = clampFinite(parameters_.dynamicEq.maxReductionDb, 0.0f, 24.0f, 12.0f);
  parameters_.dynamicEq.attackMs = clampFinite(parameters_.dynamicEq.attackMs, 0.1f, 1000.0f, 5.0f);
  parameters_.dynamicEq.releaseMs = clampFinite(parameters_.dynamicEq.releaseMs, 1.0f, 3000.0f, 120.0f);
  parameters_.transientShaper.attack = clampFinite(parameters_.transientShaper.attack, -1.0f, 1.0f, 0.0f);
  parameters_.transientShaper.sustain = clampFinite(parameters_.transientShaper.sustain, -1.0f, 1.0f, 0.0f);
  parameters_.transientShaper.attackMs = clampFinite(parameters_.transientShaper.attackMs, 0.1f, 100.0f, 1.0f);
  parameters_.transientShaper.releaseMs = clampFinite(parameters_.transientShaper.releaseMs, 1.0f, 3000.0f, 80.0f);
  parameters_.restoration.noiseThresholdDb = clampFinite(parameters_.restoration.noiseThresholdDb, -100.0f, -1.0f, -48.0f);
  parameters_.restoration.reductionDb = clampFinite(parameters_.restoration.reductionDb, 0.0f, 48.0f, 18.0f);
  parameters_.restoration.clickThreshold = clampFinite(parameters_.restoration.clickThreshold, 0.1f, 1.0f, 0.92f);
  parameters_.restoration.clipCeiling = clampFinite(parameters_.restoration.clipCeiling, 0.1f, 1.0f, 0.98f);
  parameters_.restoration.humFrequencyHz = clampFinite(parameters_.restoration.humFrequencyHz, 45.0f, 400.0f, 50.0f);
  parameters_.restoration.humQ = clampFinite(parameters_.restoration.humQ, 1.0f, 30.0f, 8.0f);
  parameters_.advanced.agcTargetDb = clampFinite(parameters_.advanced.agcTargetDb, -36.0f, -3.0f, -18.0f);
  parameters_.advanced.agcMaxGainDb = clampFinite(parameters_.advanced.agcMaxGainDb, 0.0f, 24.0f, 12.0f);
  parameters_.advanced.agcAttackMs = clampFinite(parameters_.advanced.agcAttackMs, 1.0f, 2000.0f, 20.0f);
  parameters_.advanced.agcReleaseMs = clampFinite(parameters_.advanced.agcReleaseMs, 5.0f, 5000.0f, 250.0f);
  parameters_.advanced.upwardThresholdDb = clampFinite(parameters_.advanced.upwardThresholdDb, -80.0f, -1.0f, -36.0f);
  parameters_.advanced.upwardRatio = clampFinite(parameters_.advanced.upwardRatio, 1.0f, 20.0f, 2.0f);
  parameters_.advanced.upwardMaxGainDb = clampFinite(parameters_.advanced.upwardMaxGainDb, 0.0f, 24.0f, 12.0f);
  parameters_.advanced.saturationMode = std::clamp(parameters_.advanced.saturationMode, 0, 2);
  parameters_.advanced.saturationDrive = clampFinite(parameters_.advanced.saturationDrive, 0.1f, 8.0f, 1.0f);
  parameters_.advanced.saturationMix = clampFinite(parameters_.advanced.saturationMix, 0.0f, 1.0f, 0.0f);
  parameters_.voice.formantShiftSemitones = clampFinite(parameters_.voice.formantShiftSemitones, -12.0f, 12.0f, 0.0f);
  parameters_.voice.presence = clampFinite(parameters_.voice.presence, -12.0f, 12.0f, 0.0f);
  parameters_.voice.deReverbAmount = clampFinite(parameters_.voice.deReverbAmount, 0.0f, 1.0f, 0.0f);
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
  compressor_.setThreshold(parameters_.compressorThresholdDb);
  compressor_.setRatio(parameters_.compressorRatio);
  compressor_.setAttack(parameters_.compressorAttackMs);
  compressor_.setRelease(parameters_.compressorReleaseMs);
  delayLine_.setDelay(static_cast<float>(sampleRate_ * parameters_.delayTimeMs / 1000.0f));
  for (std::size_t i = 0; i < delayTaps_.size(); ++i)
    delayTaps_[i].setDelay(static_cast<float>(sampleRate_ * parameters_.delayTapTimesMs[i] / 1000.0f));
  const std::array<float, 5> roomByMode{parameters_.reverbRoomSize, 0.92f, 0.72f, 0.58f, 0.36f};
  const std::array<float, 5> dampingByMode{parameters_.reverbDamping, 0.28f, 0.72f, 0.48f, 0.18f};
  const auto reverbMode = static_cast<std::size_t>(parameters_.reverbMode);
  reverb_.setParameters({roomByMode[reverbMode], dampingByMode[reverbMode],
                         parameters_.reverbWet, parameters_.reverbDry, parameters_.reverbWidth});
  chorus_.setRate(parameters_.modulationMode == 0 ? parameters_.chorusRateHz : parameters_.modulationRateHz);
  chorus_.setDepth(parameters_.modulationMode == 0 ? parameters_.chorusDepth : parameters_.modulationDepth);
  chorus_.setMix(parameters_.chorusMix);
  for (std::size_t band = 0; band < multibandCompressors_.size(); ++band) {
    multibandCompressors_[band].setThreshold(parameters_.multibandCompressor.thresholdDb[band]);
    multibandCompressors_[band].setRatio(parameters_.multibandCompressor.ratio[band]);
    multibandCompressors_[band].setAttack(parameters_.multibandCompressor.attackMs);
    multibandCompressors_[band].setRelease(parameters_.multibandCompressor.releaseMs);
  }
  if (parameterBatchDepth_ == 0) {
    updateDynamicsFilters();
    updateFilters();
  }
}

void MixerEngine::updateDynamicsFilters() {
  const auto low = parameters_.multibandCompressor.lowCrossoverHz;
  const auto high = parameters_.multibandCompressor.highCrossoverHz;
  const auto nyquist = static_cast<float>(sampleRate_ * 0.49);
  const auto safeLow = std::clamp(low, 40.0f, nyquist - 200.0f);
  const auto safeHigh = std::clamp(high, safeLow + 100.0f, nyquist);
  for (int channel = 0; channel < 2; ++channel) {
    multibandFilters_[0][channel].coefficients = Coefficients::makeLowPass(sampleRate_, safeLow);
    multibandFilters_[1][channel].coefficients = Coefficients::makeHighPass(sampleRate_, safeLow);
    multibandFilters_[2][channel].coefficients = Coefficients::makeLowPass(sampleRate_, safeHigh);
    multibandFilters_[3][channel].coefficients = Coefficients::makeHighPass(sampleRate_, safeHigh);
    deEsserFilter_[channel].coefficients = Coefficients::makeBandPass(sampleRate_, parameters_.deEsser.frequencyHz, parameters_.deEsser.q);
    dynamicEqFilter_[channel].coefficients = Coefficients::makeBandPass(
        sampleRate_, parameters_.dynamicEq.frequencyHz, parameters_.dynamicEq.q);
    humFilter_[channel].coefficients = Coefficients::makeNotch(
        sampleRate_, parameters_.restoration.humFrequencyHz, parameters_.restoration.humQ);
    for (int harmonic = 0; harmonic < 3; ++harmonic) {
      const auto frequency = std::min(parameters_.restoration.humFrequencyHz * static_cast<float>(harmonic + 2), nyquist);
      humHarmonicFilters_[static_cast<std::size_t>(channel)][static_cast<std::size_t>(harmonic)].coefficients =
          Coefficients::makeNotch(sampleRate_, frequency, parameters_.restoration.humQ);
    }
  const auto formantRatio = std::pow(2.0f, parameters_.voice.formantShiftSemitones / 12.0f);
  const std::array<float, 3> formants{700.0f, 1400.0f, 2500.0f};
  for (std::size_t index = 0; index < voiceFilters_.size(); ++index) {
    const auto frequency = std::clamp(formants[index] * formantRatio, 120.0f, static_cast<float>(sampleRate_ * 0.42));
    const auto gainDb = parameters_.voice.presence * (index == 1 ? 1.0f : 0.65f);
    voiceFilters_[index].coefficients = Coefficients::makePeakFilter(sampleRate_, frequency, 1.1f, gainDb);
  }
  }
}

void MixerEngine::updateFilters() {
  for (std::size_t i = 0; i < filters_.size(); ++i) {
    const auto& band = parameters_.eq[i];
    const auto gain = band.enabled ? juce::Decibels::decibelsToGain(band.gainDb) : 1.0f;
    Coefficients::Ptr coefficients;
    switch (band.filterType) {
      case 1: coefficients = Coefficients::makeLowShelf(sampleRate_, band.frequencyHz, band.q, gain); break;
      case 2: coefficients = Coefficients::makeHighShelf(sampleRate_, band.frequencyHz, band.q, gain); break;
      case 3: coefficients = Coefficients::makeHighPass(sampleRate_, band.frequencyHz, band.q); break;
      case 4: coefficients = Coefficients::makeLowPass(sampleRate_, band.frequencyHz, band.q); break;
      case 5: coefficients = Coefficients::makeNotch(sampleRate_, band.frequencyHz, band.q); break;
      case 6: coefficients = Coefficients::makeBandPass(sampleRate_, band.frequencyHz, band.q); break;
      default: coefficients = Coefficients::makePeakFilter(sampleRate_, band.frequencyHz, band.q, gain); break;
    }
    filters_[i].coefficients = coefficients;
  }
}

void MixerEngine::process(juce::AudioBuffer<float>& buffer) noexcept {
  std::unique_lock<std::mutex> lock(parameterMutex_, std::try_to_lock);
  // Never block the realtime callback behind a UI parameter update. Keeping
  // the last valid block is preferable to a priority inversion/ANR/crash.
  if (!lock.owns_lock()) {
    bufferUnderruns_.fetch_add(1, std::memory_order_relaxed);
    return;
  }
  if (parameters_.bypass || buffer.getNumSamples() == 0) return;
  const auto processStart = juce::Time::getHighResolutionTicks();
  const auto numChannels = std::min(buffer.getNumChannels(), channels_);
  if (numChannels == 0) return;

  juce::dsp::AudioBlock<float> block(buffer.getArrayOfWritePointers(),
                                     static_cast<size_t>(numChannels),
                                     static_cast<size_t>(buffer.getNumSamples()));
  juce::dsp::ProcessContextReplacing<float> context(block);
  context.isBypassed = false;
  inputGain_.process(context);

  if (parameters_.advanced.agcEnabled || parameters_.advanced.upwardCompressionEnabled) {
    const auto attack = std::exp(-1.0f / (parameters_.advanced.agcAttackMs * 0.001f * static_cast<float>(sampleRate_)));
    const auto release = std::exp(-1.0f / (parameters_.advanced.agcReleaseMs * 0.001f * static_cast<float>(sampleRate_)));
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      float peak = 0.0f;
      for (int channel = 0; channel < numChannels; ++channel)
        peak = std::max(peak, std::abs(buffer.getSample(channel, sample)));
      const auto levelDb = juce::Decibels::gainToDecibels(std::max(peak, 1.0e-8f));
      float desiredDb = 0.0f;
      if (parameters_.advanced.agcEnabled)
        desiredDb = std::clamp(parameters_.advanced.agcTargetDb - levelDb,
                               -12.0f, parameters_.advanced.agcMaxGainDb);
      if (parameters_.advanced.upwardCompressionEnabled && levelDb < parameters_.advanced.upwardThresholdDb) {
        desiredDb += std::min(parameters_.advanced.upwardMaxGainDb,
                              (parameters_.advanced.upwardThresholdDb - levelDb) *
                                  (parameters_.advanced.upwardRatio - 1.0f) / parameters_.advanced.upwardRatio);
      }
      const auto target = juce::Decibels::decibelsToGain(desiredDb);
      const auto coefficient = target < agcGain_ ? attack : release;
      agcGain_ = coefficient * agcGain_ + (1.0f - coefficient) * target;
      for (int channel = 0; channel < numChannels; ++channel)
        buffer.setSample(channel, sample, buffer.getSample(channel, sample) * agcGain_);
    }
  }

  // A linked envelope keeps stereo channels from shifting independently. The
  // detector and gain smoothing are sample based and allocation free, making
  // this safe to run from the audio callback.
  if (parameters_.noiseGate.enabled || parameters_.expander.enabled) {
    const auto gateAttack = std::exp(-1.0f / (parameters_.noiseGate.attackMs * 0.001f *
                                               static_cast<float>(sampleRate_)));
    const auto gateRelease = std::exp(-1.0f / (parameters_.noiseGate.releaseMs * 0.001f *
                                                static_cast<float>(sampleRate_)));
    const auto expanderAttack = std::exp(-1.0f / (parameters_.expander.attackMs * 0.001f *
                                                   static_cast<float>(sampleRate_)));
    const auto expanderRelease = std::exp(-1.0f / (parameters_.expander.releaseMs * 0.001f *
                                                    static_cast<float>(sampleRate_)));
    const auto holdSamples = static_cast<int>(parameters_.noiseGate.holdMs * 0.001f * sampleRate_);
    const auto gateRange = juce::Decibels::decibelsToGain(parameters_.noiseGate.rangeDb);

    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      float level = 0.0f;
      for (int channel = 0; channel < numChannels; ++channel)
        level = std::max(level, std::abs(buffer.getSample(channel, sample)));
      const auto detector = std::min(level, 1.0f);
      const auto detectorCoefficient = detector > dynamicsEnvelope_ ?
          (parameters_.noiseGate.enabled ? gateAttack : expanderAttack) :
          (parameters_.noiseGate.enabled ? gateRelease : expanderRelease);
      dynamicsEnvelope_ = detectorCoefficient * dynamicsEnvelope_ +
                          (1.0f - detectorCoefficient) * detector;
      const auto levelDb = juce::Decibels::gainToDecibels(std::max(dynamicsEnvelope_, 1.0e-8f));

      float targetGain = 1.0f;
      if (parameters_.expander.enabled && levelDb < parameters_.expander.thresholdDb) {
        const auto expansionDb = std::max(parameters_.expander.rangeDb,
                                          (levelDb - parameters_.expander.thresholdDb) *
                                              (parameters_.expander.ratio - 1.0f));
        targetGain *= juce::Decibels::decibelsToGain(expansionDb);
      }
      if (parameters_.noiseGate.enabled) {
        if (levelDb >= parameters_.noiseGate.thresholdDb) {
          gateHoldSamples_ = holdSamples;
          targetGain *= 1.0f;
        } else if (gateHoldSamples_ > 0) {
          --gateHoldSamples_;
          targetGain *= 1.0f;
        } else {
          targetGain *= gateRange;
        }
      }
      // Use the expander's own time constants when the gate is disabled. The
      // previous implementation always used the noise-gate release here,
      // making an expander respond far too slowly and leaving quiet material
      // above its intended attenuation during short buffers.
      const auto gainCoefficient = targetGain > gateGain_
          ? (parameters_.noiseGate.enabled ? gateAttack : expanderAttack)
          : (parameters_.noiseGate.enabled ? gateRelease : expanderRelease);
      gateGain_ = gainCoefficient * gateGain_ + (1.0f - gainCoefficient) * targetGain;
      for (int channel = 0; channel < numChannels; ++channel)
        buffer.setSample(channel, sample, buffer.getSample(channel, sample) * gateGain_);
    }
  }

  // Capture a post-input-gain copy for the auxiliary bus before inserts.
  buffer.applyGain(juce::Decibels::decibelsToGain(parameters_.subgroupGainDb));
  const auto auxChannels = std::min(auxBuffer_.getNumChannels(), numChannels);
  for (int channel = 0; channel < auxChannels; ++channel)
    auxBuffer_.copyFrom(channel, 0, buffer, channel, 0, buffer.getNumSamples());
  auxBuffer_.applyGain(juce::Decibels::decibelsToGain(parameters_.fxSendDb));
  subgroupBuffer_.copyFrom(0, 0, buffer, 0, 0, buffer.getNumSamples());
  if (numChannels > 1) subgroupBuffer_.copyFrom(1, 0, buffer, 1, 0, buffer.getNumSamples());
  for (std::size_t i = 0; i < filters_.size(); ++i) {
    if (parameters_.eq[i].enabled) filters_[i].process(context);
  }
  compressor_.process(context);
  if (parameters_.sidechain.enabled) {
    const auto attack = std::exp(-1.0f / (parameters_.sidechain.attackMs * 0.001f * static_cast<float>(sampleRate_)));
    const auto release = std::exp(-1.0f / (parameters_.sidechain.releaseMs * 0.001f * static_cast<float>(sampleRate_)));
    const auto threshold = parameters_.sidechain.thresholdDb;
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      float detector = 0.0f;
      for (int channel = 0; channel < numChannels; ++channel)
        detector = std::max(detector, std::abs(auxBuffer_.getSample(channel, sample)));
      const auto levelDb = juce::Decibels::gainToDecibels(std::max(detector, 1.0e-8f));
      const auto over = std::max(0.0f, levelDb - threshold);
      const auto reductionDb = std::clamp(over * (1.0f - 1.0f / parameters_.sidechain.ratio),
                                          0.0f, -parameters_.sidechain.rangeDb);
      const auto target = juce::Decibels::decibelsToGain(-reductionDb);
      const auto coefficient = target < sidechainGain_ ? attack : release;
      sidechainGain_ = coefficient * sidechainGain_ + (1.0f - coefficient) * target;
      for (int channel = 0; channel < numChannels; ++channel)
        buffer.setSample(channel, sample, buffer.getSample(channel, sample) * sidechainGain_);
    }
  }
  if (parameters_.multibandCompressor.enabled) {
    const auto samples = buffer.getNumSamples();
    for (int sample = 0; sample < samples; ++sample) {
      for (int channel = 0; channel < numChannels; ++channel) {
        const auto input = buffer.getSample(channel, sample);
        const auto low = multibandFilters_[0][channel].processSample(input);
        const auto high = multibandFilters_[3][channel].processSample(input);
        const auto mid = multibandFilters_[2][channel].processSample(
            multibandFilters_[1][channel].processSample(input));
        multibandBuffers_[0].setSample(channel, sample, low);
        multibandBuffers_[1].setSample(channel, sample, mid);
        multibandBuffers_[2].setSample(channel, sample, high);
      }
    }
    for (auto& band : multibandBuffers_) {
      juce::dsp::AudioBlock<float> bandBlock(band.getArrayOfWritePointers(), static_cast<size_t>(numChannels), static_cast<size_t>(samples));
      juce::dsp::ProcessContextReplacing<float> bandContext(bandBlock);
      multibandCompressors_[&band - multibandBuffers_.data()].process(bandContext);
    }
    const auto makeup = juce::Decibels::decibelsToGain(parameters_.multibandCompressor.makeupGainDb);
    for (int channel = 0; channel < numChannels; ++channel)
      for (int sample = 0; sample < samples; ++sample)
        buffer.setSample(channel, sample, makeup * (multibandBuffers_[0].getSample(channel, sample) +
            multibandBuffers_[1].getSample(channel, sample) + multibandBuffers_[2].getSample(channel, sample)));
  }
  if (parameters_.deEsser.enabled) {
    const auto attack = std::exp(-1.0f / (parameters_.deEsser.attackMs * 0.001f * static_cast<float>(sampleRate_)));
    const auto release = std::exp(-1.0f / (parameters_.deEsser.releaseMs * 0.001f * static_cast<float>(sampleRate_)));
    const auto maxReduction = juce::Decibels::decibelsToGain(-parameters_.deEsser.reductionDb);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      float sibilant = 0.0f;
      for (int channel = 0; channel < numChannels; ++channel)
        sibilant = std::max(sibilant, std::abs(deEsserFilter_[channel].processSample(buffer.getSample(channel, sample))));
      const auto coefficient = sibilant > deEsserEnvelope_ ? attack : release;
      deEsserEnvelope_ = coefficient * deEsserEnvelope_ + (1.0f - coefficient) * sibilant;
      const auto levelDb = juce::Decibels::gainToDecibels(std::max(deEsserEnvelope_, 1.0e-8f));
      const auto reduction = levelDb > parameters_.deEsser.thresholdDb
          ? std::clamp(juce::Decibels::decibelsToGain(-(levelDb - parameters_.deEsser.thresholdDb)), maxReduction, 1.0f)
          : 1.0f;
      for (int channel = 0; channel < numChannels; ++channel)
        buffer.setSample(channel, sample, buffer.getSample(channel, sample) * reduction);
    }
  }
  if (parameters_.dynamicEq.enabled && parameters_.dynamicEq.maxReductionDb > 0.0f) {
    const auto attack = std::exp(-1.0f / (parameters_.dynamicEq.attackMs * 0.001f * static_cast<float>(sampleRate_)));
    const auto release = std::exp(-1.0f / (parameters_.dynamicEq.releaseMs * 0.001f * static_cast<float>(sampleRate_)));
    const auto maxReduction = parameters_.dynamicEq.maxReductionDb;
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      std::array<float, 2> bandSamples{};
      float bandLevel = 0.0f;
      for (int channel = 0; channel < numChannels; ++channel) {
        bandSamples[static_cast<std::size_t>(channel)] =
            dynamicEqFilter_[channel].processSample(buffer.getSample(channel, sample));
        bandLevel = std::max(bandLevel, std::abs(bandSamples[static_cast<std::size_t>(channel)]));
      }
      const auto coefficient = bandLevel > dynamicEqEnvelope_ ? attack : release;
      dynamicEqEnvelope_ = coefficient * dynamicEqEnvelope_ + (1.0f - coefficient) * bandLevel;
      const auto levelDb = juce::Decibels::gainToDecibels(std::max(dynamicEqEnvelope_, 1.0e-8f));
      const auto reductionDb = std::clamp(levelDb - parameters_.dynamicEq.thresholdDb, 0.0f, maxReduction);
      const auto bandGain = juce::Decibels::decibelsToGain(-reductionDb);
      for (int channel = 0; channel < numChannels; ++channel) {
        const auto dry = buffer.getSample(channel, sample);
        const auto band = bandSamples[static_cast<std::size_t>(channel)];
        buffer.setSample(channel, sample, dry + band * (bandGain - 1.0f));
      }
    }
  }
  if (parameters_.transientShaper.enabled &&
      (parameters_.transientShaper.attack != 0.0f || parameters_.transientShaper.sustain != 0.0f)) {
    const auto attackCoefficient = std::exp(-1.0f / (parameters_.transientShaper.attackMs * 0.001f * static_cast<float>(sampleRate_)));
    const auto releaseCoefficient = std::exp(-1.0f / (parameters_.transientShaper.releaseMs * 0.001f * static_cast<float>(sampleRate_)));
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      float level = 0.0f;
      for (int channel = 0; channel < numChannels; ++channel)
        level = std::max(level, std::abs(buffer.getSample(channel, sample)));
      const auto fastCoefficient = level > transientFastEnvelope_ ? attackCoefficient : releaseCoefficient;
      const auto slowCoefficient = level > transientSlowEnvelope_ ? releaseCoefficient : attackCoefficient;
      transientFastEnvelope_ = fastCoefficient * transientFastEnvelope_ + (1.0f - fastCoefficient) * level;
      transientSlowEnvelope_ = slowCoefficient * transientSlowEnvelope_ + (1.0f - slowCoefficient) * level;
      const auto transient = std::clamp(transientFastEnvelope_ - transientSlowEnvelope_, -1.0f, 1.0f);
      const auto gainDb = parameters_.transientShaper.attack * transient * 12.0f +
                          parameters_.transientShaper.sustain * (transientSlowEnvelope_ - transientFastEnvelope_) * 6.0f;
      const auto gain = juce::Decibels::decibelsToGain(std::clamp(gainDb, -12.0f, 12.0f));
      for (int channel = 0; channel < numChannels; ++channel)
        buffer.setSample(channel, sample, buffer.getSample(channel, sample) * gain);
    }
  }
  if (parameters_.restoration.noiseReduction || parameters_.restoration.deClick || parameters_.restoration.deClip) {
    lspDepopper_.process(buffer);
    const auto noiseThreshold = juce::Decibels::decibelsToGain(parameters_.restoration.noiseThresholdDb);
    const auto noiseGain = juce::Decibels::decibelsToGain(-parameters_.restoration.reductionDb);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      for (int channel = 0; channel < numChannels; ++channel) {
        const auto current = buffer.getSample(channel, sample);
        const auto previous = restorationPrevious_[static_cast<std::size_t>(channel)];
        auto value = current;
        if (parameters_.restoration.deClick && std::abs(current - previous) > parameters_.restoration.clickThreshold)
          value = previous * 0.5f + current * 0.5f;
        if (parameters_.restoration.noiseReduction) {
          restorationNoiseFloor_ = 0.9995f * restorationNoiseFloor_ + 0.0005f * std::abs(value);
          if (restorationNoiseFloor_ < noiseThreshold && std::abs(value) < noiseThreshold)
            value *= noiseGain;
        }
        if (parameters_.restoration.deClip)
          value = std::tanh(value / parameters_.restoration.clipCeiling) * parameters_.restoration.clipCeiling;
        buffer.setSample(channel, sample, value);
        restorationPrevious_[static_cast<std::size_t>(channel)] = value;
      }
    }
  }
  if (parameters_.restoration.humRemoval) {
    for (int channel = 0; channel < numChannels; ++channel) {
      auto channelBlock = juce::dsp::AudioBlock<float>(buffer).getSingleChannelBlock(static_cast<size_t>(channel));
      juce::dsp::ProcessContextReplacing<float> humContext(channelBlock);
      humFilter_[static_cast<std::size_t>(channel)].process(humContext);
      for (auto& filter : humHarmonicFilters_[static_cast<std::size_t>(channel)]) filter.process(humContext);
    }
  }
  if (parameters_.voice.enabled) {
    juce::dsp::ProcessContextReplacing<float> voiceContext(block);
    for (auto& filter : voiceFilters_) filter.process(voiceContext);
    const auto useSpectralRestoration = parameters_.voice.deReverb || parameters_.restoration.noiseReduction;
    if (std::abs(parameters_.voice.formantShiftSemitones) > 0.01f || useSpectralRestoration)
      phaseVocoder_.process(buffer,
                            std::pow(2.0f, parameters_.voice.formantShiftSemitones / 12.0f),
                            parameters_.voice.deReverb ? parameters_.voice.deReverbAmount : 0.0f,
                            parameters_.restoration.noiseReduction
                                ? std::clamp(parameters_.restoration.reductionDb / 30.0f, 0.0f, 1.0f)
                                : 0.0f);
  }
  if (parameters_.voice.deReverb && parameters_.voice.deReverbAmount > 0.0f) {
    const auto attack = std::exp(-1.0f / (0.008f * static_cast<float>(sampleRate_)));
    const auto release = std::exp(-1.0f / (0.65f * static_cast<float>(sampleRate_)));
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      float level = 0.0f;
      for (int channel = 0; channel < numChannels; ++channel) level = std::max(level, std::abs(buffer.getSample(channel, sample)));
      const auto coefficient = level > dereverbEnvelope_ ? attack : release;
      dereverbEnvelope_ = coefficient * dereverbEnvelope_ + (1.0f - coefficient) * level;
      const auto tailRatio = dereverbEnvelope_ > 1.0e-5f ? std::clamp((dereverbEnvelope_ - level) / dereverbEnvelope_, 0.0f, 1.0f) : 0.0f;
      const auto gain = 1.0f - parameters_.voice.deReverbAmount * tailRatio;
      for (int channel = 0; channel < numChannels; ++channel) buffer.setSample(channel, sample, buffer.getSample(channel, sample) * gain);
    }
  }

  if (parameters_.advanced.saturationEnabled && parameters_.advanced.saturationMix > 0.0f) {
    const auto drive = parameters_.advanced.saturationDrive;
    const auto mix = parameters_.advanced.saturationMix;
    const auto providerHandled = chowSoftClip_.process(buffer, drive, mix) ||
                                 faustSoftClip_.process(buffer, drive, mix);
    for (int channel = 0; channel < numChannels && !providerHandled; ++channel) {
      auto* data = buffer.getWritePointer(channel);
      for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
        const auto dry = data[sample];
        const auto driven = dry * drive;
        float wet = 0.0f;
        if (parameters_.advanced.saturationMode == 1) {
          // Tape-like asymmetric soft saturation with bounded output.
          wet = std::tanh(driven) + 0.08f * std::sin(driven * 2.0f);
        } else if (parameters_.advanced.saturationMode == 2) {
          // Tube-like even-harmonic contribution, kept below unity.
          wet = std::tanh(driven) + 0.12f * driven * driven * (driven >= 0.0f ? 1.0f : -1.0f);
        } else {
          wet = std::tanh(driven);
        }
        data[sample] = dry * (1.0f - mix) + wet * mix;
      }
    }
  }
  daisyLimiter_.process(buffer);
  if (parameters_.modulationMode == 0) {
    chorus_.process(context);
  } else {
    const auto depth = parameters_.modulationDepth;
    const auto rate = parameters_.modulationRateHz;
    const auto twoPi = juce::MathConstants<float>::twoPi;
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      const auto lfo = 0.5f + 0.5f * std::sin(modulationPhase_);
      modulationPhase_ += twoPi * rate / static_cast<float>(sampleRate_);
      if (modulationPhase_ >= twoPi) modulationPhase_ -= twoPi;
      for (int channel = 0; channel < numChannels; ++channel) {
        const auto input = buffer.getSample(channel, sample);
        if (parameters_.modulationMode == 2) {
          const auto gain = 1.0f - depth * 0.75f + depth * 0.75f * lfo;
          buffer.setSample(channel, sample, input * gain);
          continue;
        }
        const auto channelLfo = channel == 1 ? 1.0f - lfo : lfo;
        const auto baseMs = parameters_.modulationMode == 1 ? 2.0f : 12.0f;
        const auto delayMs = baseMs + depth * (parameters_.modulationMode == 1 ? 8.0f : 18.0f) * channelLfo;
        const auto delayed = modulationDelay_.popSample(channel, static_cast<float>(sampleRate_ * delayMs / 1000.0f), false);
        modulationDelay_.pushSample(channel, input);
        const auto wet = parameters_.chorusMix > 0.0f ? parameters_.chorusMix : depth;
        buffer.setSample(channel, sample, input * (1.0f - wet) + delayed * wet);
      }
    }
  }

  if (parameters_.auxSendDb > -59.9f) {
    juce::dsp::AudioBlock<float> auxBlock(auxBuffer_.getArrayOfWritePointers(),
                                          static_cast<size_t>(auxChannels),
                                          static_cast<size_t>(buffer.getNumSamples()));
    juce::dsp::ProcessContextReplacing<float> auxContext(auxBlock);
    reverb_.process(auxContext);
    if (parameters_.reverbMode == 4)
      externalDspReverb_.process(auxBuffer_, parameters_.reverbWet);
    const auto returnGain = juce::Decibels::decibelsToGain(parameters_.fxReturnDb);
    const auto parallel = parameters_.parallelMix;
    for (int channel = 0; channel < auxChannels; ++channel) {
      for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
        const auto dry = buffer.getSample(channel, sample);
        const auto wet = auxBuffer_.getSample(channel, sample) * returnGain;
        buffer.setSample(channel, sample, dry * (1.0f - parallel) + (dry + wet) * parallel);
      }
    }
  }

  // Evaluate the native route graph after inserts. Disabled routes fall back
  // to the legacy input→master path for backwards-compatible presets.
  bool hasGraphRoute = false;
  float inputToMaster = 1.0f;
  float subgroupToMaster = 0.0f;
  float fxToMaster = 0.0f;
  for (const auto& route : parameters_.routingRoutes) {
    if (!route.enabled) continue;
    hasGraphRoute = true;
    if (route.from == 0 && route.to == 3) inputToMaster += route.gain - 1.0f;
    if (route.from == 1 && route.to == 3) subgroupToMaster += route.gain;
    if (route.from == 2 && route.to == 3) fxToMaster += route.gain;
  }
  if (hasGraphRoute) {
    const auto subgroup = juce::Decibels::decibelsToGain(parameters_.subgroupGainDb) * subgroupToMaster;
    const auto input = std::max(0.0f, inputToMaster);
    const auto fx = juce::Decibels::decibelsToGain(parameters_.fxReturnDb) * fxToMaster;
    for (int channel = 0; channel < numChannels; ++channel)
      for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
        const auto dry = buffer.getSample(channel, sample);
        const auto subgroupSignal = subgroupBuffer_.getSample(channel, sample) * subgroup;
        const auto fxSignal = auxBuffer_.getSample(channel, sample) * fx;
        buffer.setSample(channel, sample, dry * input + subgroupSignal + fxSignal);
      }
  }

  if (parameters_.delayMix > 0.0f && parameters_.delayTimeMs > 0.0f) {
    const auto delayMix = parameters_.delayMix;
    const auto dryMix = 1.0f - delayMix;
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      if (parameters_.delayMode == 2) {
        for (int channel = 0; channel < numChannels; ++channel) {
          const auto input = buffer.getSample(channel, sample);
          float delayed = 0.0f;
          for (std::size_t tap = 0; tap < delayTaps_.size(); ++tap)
            delayed += delayTaps_[tap].popSample(channel, static_cast<float>(sampleRate_ * parameters_.delayTapTimesMs[tap] / 1000.0f), false) * parameters_.delayTapGains[tap];
          for (auto& tap : delayTaps_) tap.pushSample(channel, input + delayed * parameters_.delayFeedback);
          buffer.setSample(channel, sample, input * dryMix + delayed * delayMix);
        }
      } else if (parameters_.delayMode == 1 && numChannels >= 2) {
        const auto left = buffer.getSample(0, sample);
        const auto right = buffer.getSample(1, sample);
        const auto delayedLeft = delayLine_.popSample(0, static_cast<float>(sampleRate_ * parameters_.delayTimeMs / 1000.0f), false);
        const auto delayedRight = delayLine_.popSample(1, static_cast<float>(sampleRate_ * parameters_.delayTimeMs / 1000.0f), false);
        delayLine_.pushSample(0, left + delayedRight * parameters_.delayFeedback);
        delayLine_.pushSample(1, right + delayedLeft * parameters_.delayFeedback);
        buffer.setSample(0, sample, left * dryMix + delayedRight * delayMix);
        buffer.setSample(1, sample, right * dryMix + delayedLeft * delayMix);
      } else {
        for (int channel = 0; channel < numChannels; ++channel) {
          const auto input = buffer.getSample(channel, sample);
          const auto delayed = delayLine_.popSample(channel, static_cast<float>(sampleRate_ * parameters_.delayTimeMs / 1000.0f), false);
          delayLine_.pushSample(channel, input + delayed * parameters_.delayFeedback);
          buffer.setSample(channel, sample, input * dryMix + delayed * delayMix);
        }
      }
    }
  }
  // Apply user output gain before the safety limiter.  The previous order
  // allowed a positive output gain to undo the limiter's ceiling.
  outputGain_.process(context);

  if (parameters_.masterAutomation.enabled && parameters_.masterAutomation.count > 0) {
    const auto& lane = parameters_.masterAutomation;
    const auto sampleRate = static_cast<float>(sampleRate_);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      auto timeMs = static_cast<float>(automationSamplePosition_ * 1000.0 / sampleRate);
      if (lane.loopMs > 0.0f) timeMs = std::fmod(timeMs, lane.loopMs);
      float value = lane.points[0].value;
      if (timeMs >= lane.points[lane.count - 1].timeMs) value = lane.points[lane.count - 1].value;
      for (int point = 1; point < lane.count; ++point) {
        const auto& right = lane.points[static_cast<std::size_t>(point)];
        const auto& left = lane.points[static_cast<std::size_t>(point - 1)];
        if (timeMs <= right.timeMs) {
          const auto span = std::max(0.001f, right.timeMs - left.timeMs);
          const auto ratio = std::clamp((timeMs - left.timeMs) / span, 0.0f, 1.0f);
          value = left.value + (right.value - left.value) * ratio;
          break;
        }
      }
      const auto gain = std::clamp(value, 0.0f, 1.0f);
      for (int channel = 0; channel < numChannels; ++channel)
        buffer.setSample(channel, sample, buffer.getSample(channel, sample) * gain);
      automationSamplePosition_ += 1.0;
    }
  } else {
    automationSamplePosition_ += buffer.getNumSamples();
  }

  const auto evaluateLane = [&](const MasterAutomation& lane, float timeMs, float fallback) {
    if (!lane.enabled || lane.count <= 0) return fallback;
    auto localTime = lane.loopMs > 0.0f ? std::fmod(timeMs, lane.loopMs) : timeMs;
    float value = lane.points[0].value;
    if (localTime >= lane.points[lane.count - 1].timeMs) return lane.points[lane.count - 1].value;
    for (int point = 1; point < lane.count; ++point) {
      const auto& right = lane.points[static_cast<std::size_t>(point)];
      const auto& left = lane.points[static_cast<std::size_t>(point - 1)];
      if (localTime <= right.timeMs) {
        const auto ratio = std::clamp((localTime - left.timeMs) / std::max(0.001f, right.timeMs - left.timeMs), 0.0f, 1.0f);
        return left.value + (right.value - left.value) * ratio;
      }
    }
    return value;
  };
  if (parameters_.panAutomation.enabled || parameters_.outputGainAutomation.enabled || parameters_.stereoWidthAutomation.enabled) {
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      const auto timeMs = static_cast<float>((automationSamplePosition_ - buffer.getNumSamples() + sample) * 1000.0 / sampleRate_);
      if (parameters_.outputGainAutomation.enabled) {
        const auto gainDb = -60.0f + evaluateLane(parameters_.outputGainAutomation, timeMs, 60.0f) * 72.0f;
        const auto gain = juce::Decibels::decibelsToGain(gainDb);
        for (int channel = 0; channel < numChannels; ++channel) buffer.setSample(channel, sample, buffer.getSample(channel, sample) * gain);
      }
      if (numChannels >= 2 && parameters_.panAutomation.enabled) {
        const auto pan = evaluateLane(parameters_.panAutomation, timeMs, 0.5f) * 2.0f - 1.0f;
        const auto angle = (pan + 1.0f) * juce::MathConstants<float>::halfPi * 0.5f;
        buffer.setSample(0, sample, buffer.getSample(0, sample) * std::cos(angle));
        buffer.setSample(1, sample, buffer.getSample(1, sample) * std::sin(angle));
      }
      if (numChannels >= 2 && parameters_.stereoWidthAutomation.enabled) {
        const auto width = evaluateLane(parameters_.stereoWidthAutomation, timeMs, 0.5f) * 2.0f;
        const auto mid = (buffer.getSample(0, sample) + buffer.getSample(1, sample)) * 0.5f;
        const auto side = (buffer.getSample(0, sample) - buffer.getSample(1, sample)) * 0.5f * width;
        buffer.setSample(0, sample, mid + side);
        buffer.setSample(1, sample, mid - side);
      }
    }
  }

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

  if (numChannels >= 2 && parameters_.stereoWidth != 1.0f) {
    const auto width = parameters_.stereoWidth;
    auto* left = buffer.getWritePointer(0);
    auto* right = buffer.getWritePointer(1);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      const auto mid = (left[sample] + right[sample]) * 0.5f;
      const auto side = (left[sample] - right[sample]) * 0.5f * width;
      left[sample] = mid + side;
      right[sample] = mid - side;
    }
  }

  // Pan/width can increase a channel after the insert chain, so the limiter
  // must be the final gain stage before metering and analysis.
  limiter_.process(context);

  // Native callers can supply malformed samples after an upstream decoder or
  // effect failure.  Keep the real-time callback deterministic and finite,
  // while enforcing the configured output ceiling as a final hard safety
  // boundary.  This branch is not the normal limiting path; it is a last
  // resort for corrupted input/state.
  const auto safetyCeiling = juce::Decibels::decibelsToGain(parameters_.limiterCeilingDb);
  for (int channel = 0; channel < numChannels; ++channel) {
    auto* data = buffer.getWritePointer(channel);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      if (!std::isfinite(data[sample])) data[sample] = 0.0f;
      else data[sample] = std::clamp(data[sample], -safetyCeiling, safetyCeiling);
    }
  }

  for (int channel = 0; channel < numChannels; ++channel)
    loudnessBuffer_.copyFrom(channel, 0, buffer, channel, 0, buffer.getNumSamples());
  juce::dsp::AudioBlock<float> loudnessBlock(loudnessBuffer_.getArrayOfWritePointers(),
                                             static_cast<size_t>(numChannels),
                                             static_cast<size_t>(buffer.getNumSamples()));
  juce::dsp::ProcessContextReplacing<float> loudnessContext(loudnessBlock);
  loudnessHighPass_.process(loudnessContext);
  loudnessShelf_.process(loudnessContext);
  double loudnessEnergy = 0.0;
  for (int channel = 0; channel < numChannels; ++channel) {
    const auto* data = loudnessBuffer_.getReadPointer(channel);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample)
      loudnessEnergy += static_cast<double>(data[sample]) * data[sample];
  }
  const auto loudnessMean = loudnessEnergy / static_cast<double>(numChannels * buffer.getNumSamples());
  momentaryLufs_ = loudnessMean > 0.0 ? -0.691f + 10.0f * std::log10(static_cast<float>(loudnessMean)) : -120.0f;
  loudnessBlockEnergy_ += loudnessEnergy;
  loudnessBlockSamples_ += buffer.getNumSamples() * numChannels;
  const auto blockTarget = static_cast<int>(sampleRate_ * 0.4 * numChannels);
  if (loudnessBlockSamples_ >= blockTarget) {
    const auto blockMean = loudnessBlockEnergy_ / static_cast<double>(loudnessBlockSamples_);
    if (loudnessBlockCount_ < static_cast<int>(loudnessBlocks_.size()))
      loudnessBlocks_[static_cast<std::size_t>(loudnessBlockCount_++)] = static_cast<float>(blockMean);
    loudnessBlockEnergy_ = 0.0;
    loudnessBlockSamples_ = 0;
    double ungatedEnergy = 0.0;
    int ungatedCount = 0;
    for (int i = 0; i < loudnessBlockCount_; ++i) {
      const auto lufs = -0.691f + 10.0f * std::log10(std::max(loudnessBlocks_[static_cast<std::size_t>(i)], 1.0e-12f));
      if (lufs > -70.0f) { ungatedEnergy += loudnessBlocks_[static_cast<std::size_t>(i)]; ++ungatedCount; }
    }
    if (ungatedCount > 0) {
      const auto ungatedMean = static_cast<float>(ungatedEnergy / ungatedCount);
      const auto relativeGate = -0.691f + 10.0f * std::log10(std::max(ungatedMean, 1.0e-12f)) - 10.0f;
      double gatedEnergy = 0.0;
      int gatedCount = 0;
      for (int i = 0; i < loudnessBlockCount_; ++i) {
        const auto lufs = -0.691f + 10.0f * std::log10(std::max(loudnessBlocks_[static_cast<std::size_t>(i)], 1.0e-12f));
        if (lufs > relativeGate) { gatedEnergy += loudnessBlocks_[static_cast<std::size_t>(i)]; ++gatedCount; }
      }
      if (gatedCount > 0) integratedLufs_ = -0.691f + 10.0f * std::log10(static_cast<float>(gatedEnergy / gatedCount));
    }

    // Three-second short-term loudness from the latest eight 400 ms blocks.
    const auto recentCount = std::min(loudnessBlockCount_, 8);
    if (recentCount > 0) {
      double recentEnergy = 0.0;
      for (int i = loudnessBlockCount_ - recentCount; i < loudnessBlockCount_; ++i)
        recentEnergy += loudnessBlocks_[static_cast<std::size_t>(i)];
      shortTermLufs_ = -0.691f + 10.0f * std::log10(static_cast<float>(recentEnergy / recentCount));

      std::array<float, 256> gatedLufs{};
      int count = 0;
      for (int i = 0; i < loudnessBlockCount_; ++i) {
        const auto lufs = -0.691f + 10.0f * std::log10(std::max(loudnessBlocks_[static_cast<std::size_t>(i)], 1.0e-12f));
        if (lufs > -70.0f && count < static_cast<int>(gatedLufs.size())) gatedLufs[static_cast<std::size_t>(count++)] = lufs;
      }
      if (count > 1) {
        std::sort(gatedLufs.begin(), gatedLufs.begin() + count);
        const auto lowIndex = static_cast<int>(0.10f * static_cast<float>(count - 1));
        const auto highIndex = static_cast<int>(0.95f * static_cast<float>(count - 1));
        loudnessRange_ = gatedLufs[static_cast<std::size_t>(highIndex)] - gatedLufs[static_cast<std::size_t>(lowIndex)];
      }
    }
  }

  float peak = 0.0f;
  double squareSum = 0.0;
  const auto meterSamples = static_cast<double>(buffer.getNumSamples() * numChannels);
  for (int channel = 0; channel < numChannels; ++channel) {
    const auto* data = buffer.getReadPointer(channel);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      peak = std::max(peak, std::abs(data[sample]));
      squareSum += static_cast<double>(data[sample]) * data[sample];
    }
  }
  lastPeak_ = peak;
  lastRms_ = meterSamples > 0.0 ? static_cast<float>(std::sqrt(squareSum / meterSamples)) : 0.0f;
#if defined(NOUR_HAS_KFR)
  lastRms_ = kfrRms_.process(buffer);
#endif
  clipping_ = peak >= 0.999f;
  // ITU-style true-peak measurement: 8x polyphase FIR oversampling.
  // Oversampling is preallocated in prepare(), so the audio callback does not allocate.
  truePeakApprox_ = 0.0f;
  const auto upsampled = truePeakOversampler_.processSamplesUp(juce::dsp::AudioBlock<float>(buffer));
  for (size_t channel = 0; channel < upsampled.getNumChannels(); ++channel)
    for (size_t sample = 0; sample < upsampled.getNumSamples(); ++sample)
      truePeakApprox_ = std::max(truePeakApprox_, std::abs(upsampled.getSample(channel, sample)));
  if (numChannels >= 2) {
    double ll = 0.0, rr = 0.0, lr = 0.0;
    const auto* left = buffer.getReadPointer(0);
    const auto* right = buffer.getReadPointer(1);
    for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
      ll += static_cast<double>(left[sample]) * left[sample];
      rr += static_cast<double>(right[sample]) * right[sample];
      lr += static_cast<double>(left[sample]) * right[sample];
    }
    stereoCorrelation_ = (ll > 0.0 && rr > 0.0) ? static_cast<float>(lr / std::sqrt(ll * rr)) : 1.0f;
    midRms_ = static_cast<float>(std::sqrt(std::max(0.0, (ll + rr + 2.0 * lr) / (4.0 * buffer.getNumSamples()))));
    sideRms_ = static_cast<float>(std::sqrt(std::max(0.0, (ll + rr - 2.0 * lr) / (4.0 * buffer.getNumSamples()))));
    const auto scopeCount = std::min(buffer.getNumSamples(), static_cast<int>(vectorscope_.size()));
    for (int point = 0; point < scopeCount; ++point) {
      const auto sample = point * buffer.getNumSamples() / scopeCount;
      vectorscope_[static_cast<std::size_t>(point)] = {
          (left[sample] + right[sample]) * 0.5f,
          (left[sample] - right[sample]) * 0.5f};
    }
  }

  // Actual latest-block waveform envelope, downsampled into fixed bins.
  for (int bin = 0; bin < static_cast<int>(waveform_.size()); ++bin) {
    const auto start = bin * buffer.getNumSamples() / static_cast<int>(waveform_.size());
    const auto end = std::max(start + 1, (bin + 1) * buffer.getNumSamples() / static_cast<int>(waveform_.size()));
    float maximum = 0.0f;
    for (int sample = start; sample < std::min(end, buffer.getNumSamples()); ++sample) {
      float mono = 0.0f;
      for (int channel = 0; channel < numChannels; ++channel) mono += buffer.getSample(channel, sample);
      maximum = std::max(maximum, std::abs(mono / static_cast<float>(numChannels)));
    }
    waveform_[static_cast<std::size_t>(bin)] = maximum;
  }

  // The FFT buffer is allocated during prepare; this callback only writes fixed-size data.
  for (int sample = 0; sample < buffer.getNumSamples(); ++sample) {
    float mono = 0.0f;
    for (int channel = 0; channel < numChannels; ++channel) mono += buffer.getSample(channel, sample);
    fftData_[static_cast<std::size_t>(fftWritePos_++)] = mono / static_cast<float>(numChannels);
    if (fftWritePos_ == 2048) {
      fftWindow_.multiplyWithWindowingTable(fftData_.data(), 2048);
      fft_.performFrequencyOnlyForwardTransform(fftData_.data());
      for (std::size_t bin = 0; bin < spectrum_.size(); ++bin)
        spectrum_[bin] = fftData_[bin] / 2048.0f;
      const auto frameOffset = static_cast<std::size_t>(spectrogramFrame_) * 128;
      std::copy_n(spectrum_.begin(), 128, spectrogram_.begin() + frameOffset);
      spectrogramFrame_ = (spectrogramFrame_ + 1) % 64;
      fftWritePos_ = 0;
      std::fill(fftData_.begin() + 2048, fftData_.end(), 0.0f);
    }
  }
  const auto elapsedTicks = juce::Time::getHighResolutionTicks() - processStart;
  const auto elapsedMs = static_cast<float>(1000.0 * static_cast<double>(elapsedTicks) /
                                            juce::Time::getHighResolutionTicksPerSecond());
  lastProcessMs_ = elapsedMs;
  maxProcessMs_ = std::max(maxProcessMs_, elapsedMs);
  const auto budgetMs = 1000.0 * static_cast<double>(buffer.getNumSamples()) / sampleRate_;
  if (elapsedMs > budgetMs) bufferUnderruns_.fetch_add(1, std::memory_order_relaxed);
}

}  // namespace nour::audio
