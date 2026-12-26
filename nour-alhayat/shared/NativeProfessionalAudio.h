#pragma once

#include <AppSpecsJSI.h>
#include <memory>
#include <mutex>
#include <unordered_map>

#include "../native/audio-core/include/MixerEngine.h"
#include "../native/audio-core/include/OfflineRenderer.h"
#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_audio_formats/juce_audio_formats.h>

namespace facebook::react {

class NativeProfessionalAudio final
    : public NativeProfessionalAudioCxxSpec<NativeProfessionalAudio> {
 public:
  explicit NativeProfessionalAudio(std::shared_ptr<CallInvoker> jsInvoker);

  std::string getEngineVersion(jsi::Runtime& rt);
  double createSession(jsi::Runtime& rt, double sampleRate, double blockSize, double channels);
  void setCoreParameters(jsi::Runtime& rt, double sessionId, double inputGainDb,
                         double outputGainDb, double pan, double limiterCeilingDb,
                         double limiterReleaseMs, bool bypass);
  void beginParameterBatch(jsi::Runtime& rt, double sessionId);
  void endParameterBatch(jsi::Runtime& rt, double sessionId);
  void setEqBand(jsi::Runtime& rt, double sessionId, double bandIndex, double frequencyHz,
                 double gainDb, double q, bool enabled);
  void setEqBandAdvanced(jsi::Runtime& rt, double sessionId, double bandIndex, double frequencyHz,
                         double gainDb, double q, bool enabled, double filterType);
  void setEqBandsAdvanced(jsi::Runtime& rt, double sessionId, std::string bands);
  void setDynamics(jsi::Runtime& rt, double sessionId, double thresholdDb, double ratio,
                   double attackMs, double releaseMs);
  void setNoiseGate(jsi::Runtime& rt, double sessionId, bool enabled, double thresholdDb, double attackMs, double holdMs, double releaseMs, double rangeDb);
  void setExpander(jsi::Runtime& rt, double sessionId, bool enabled, double thresholdDb, double ratio, double attackMs, double releaseMs, double rangeDb);
  void setMultibandCompressor(jsi::Runtime& rt, double sessionId, bool enabled,
                              double lowCrossoverHz, double highCrossoverHz,
                              double lowThresholdDb, double midThresholdDb, double highThresholdDb,
                              double lowRatio, double midRatio, double highRatio,
                              double attackMs, double releaseMs, double makeupGainDb);
  void setDeEsser(jsi::Runtime& rt, double sessionId, bool enabled, double frequencyHz,
                 double q, double thresholdDb, double reductionDb, double attackMs,
                 double releaseMs);
  void setDynamicEq(jsi::Runtime& rt, double sessionId, bool enabled, double frequencyHz,
                    double q, double thresholdDb, double maxReductionDb, double attackMs,
                    double releaseMs);
  void setTransientShaper(jsi::Runtime& rt, double sessionId, bool enabled, double attack,
                          double sustain, double attackMs, double releaseMs);
  void setRestoration(jsi::Runtime& rt, double sessionId, bool noiseReduction, bool deClick,
                      bool deClip, double noiseThresholdDb, double reductionDb,
                      double clickThreshold, double clipCeiling);
  void setAdvancedProcessing(jsi::Runtime& rt, double sessionId, bool agcEnabled, double agcTargetDb,
                             double agcMaxGainDb, double agcAttackMs, double agcReleaseMs,
                             bool upwardEnabled, double upwardThresholdDb, double upwardRatio,
                             double upwardMaxGainDb, bool saturationEnabled, double saturationMode,
                             double saturationDrive, double saturationMix);
  void setMasterAutomation(jsi::Runtime& rt, double sessionId, std::string points,
                           bool enabled, double loopMs);
  void setHumRemoval(jsi::Runtime& rt, double sessionId, bool enabled, double frequencyHz, double q);
  void setRoutingAdvanced(jsi::Runtime& rt, double sessionId, double subgroupGainDb,
                          double fxSendDb, double fxReturnDb, double parallelMix);
  void setSidechain(jsi::Runtime& rt, double sessionId, bool enabled, double thresholdDb,
                    double ratio, double attackMs, double releaseMs, double rangeDb);
  void setRoutingGraph(jsi::Runtime& rt, double sessionId, std::string routes);
  void setAutomationLane(jsi::Runtime& rt, double sessionId, std::string parameter,
                         std::string points, bool enabled, double loopMs);
  void setVoiceProcessing(jsi::Runtime& rt, double sessionId, bool enabled,
                          double formantShiftSemitones, double presence,
                          bool deReverb, double deReverbAmount);
  void setDelay(jsi::Runtime& rt, double sessionId, double timeMs, double feedback, double mix);
  void setStereoWidth(jsi::Runtime& rt, double sessionId, double width);
  void setReverb(jsi::Runtime& rt, double sessionId, double roomSize, double damping,
                 double wet, double dry, double width);
  void setChorus(jsi::Runtime& rt, double sessionId, double rateHz, double depth, double mix);
  void setEffectsRack(jsi::Runtime& rt, double sessionId, double delayMode, double timeMs,
                      double feedback, double mix, double tap1Ms, double tap2Ms, double tap3Ms,
                      double tap1Gain, double tap2Gain, double tap3Gain, double reverbMode,
                      double modulationMode, double modulationRateHz, double modulationDepth);
  void setBusRouting(jsi::Runtime& rt, double sessionId, double auxSendDb, double auxReturnDb);
  std::string getMeters(jsi::Runtime& rt, double sessionId);
  std::string getPerformanceMetrics(jsi::Runtime& rt, double sessionId);
  std::string getSpectrum(jsi::Runtime& rt, double sessionId, double bins);
  std::string getMasteringMetrics(jsi::Runtime& rt, double sessionId);
  std::string getSpectrogram(jsi::Runtime& rt, double sessionId, double frames);
  std::string getWaveform(jsi::Runtime& rt, double sessionId, double bins);
  std::string getVectorscope(jsi::Runtime& rt, double sessionId, double points);
  std::string renderFile(jsi::Runtime& rt, double sessionId, std::string inputPath, std::string outputPath);
  void startRealtimeFile(jsi::Runtime& rt, double sessionId, std::string inputPath);
  void stopRealtime(jsi::Runtime& rt, double sessionId);
  void disposeSession(jsi::Runtime& rt, double sessionId);

 private:
  nour::audio::MixerEngine* findSession(double sessionId);
  void stopRealtimeLocked() noexcept;

  std::mutex mutex_;
  int nextSessionId_ = 1;
  std::unordered_map<int, std::unique_ptr<nour::audio::MixerEngine>> sessions_;
  juce::AudioFormatManager formats_;
  juce::AudioDeviceManager deviceManager_;
  juce::AudioSourcePlayer player_;
  std::unique_ptr<juce::AudioSource> realtimeSource_;
  bool realtimeRunning_ = false;
  int realtimeSessionId_ = 0;
};

}  // namespace facebook::react
