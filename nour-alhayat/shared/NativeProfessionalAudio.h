#pragma once

#include <AppSpecsJSI.h>
#include <memory>
#include <mutex>
#include <unordered_map>

#include "../native/audio-core/include/MixerEngine.h"
#include "../native/audio-core/include/OfflineRenderer.h"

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
  void setEqBand(jsi::Runtime& rt, double sessionId, double bandIndex, double frequencyHz,
                 double gainDb, double q, bool enabled);
  void setDynamics(jsi::Runtime& rt, double sessionId, double thresholdDb, double ratio,
                   double attackMs, double releaseMs);
  void setDelay(jsi::Runtime& rt, double sessionId, double timeMs, double feedback, double mix);
  void setStereoWidth(jsi::Runtime& rt, double sessionId, double width);
  void setReverb(jsi::Runtime& rt, double sessionId, double roomSize, double damping,
                 double wet, double dry, double width);
  void setChorus(jsi::Runtime& rt, double sessionId, double rateHz, double depth, double mix);
  void setBusRouting(jsi::Runtime& rt, double sessionId, double auxSendDb, double auxReturnDb);
  std::string getMeters(jsi::Runtime& rt, double sessionId);
  std::string getSpectrum(jsi::Runtime& rt, double sessionId, double bins);
  std::string getMasteringMetrics(jsi::Runtime& rt, double sessionId);
  std::string getSpectrogram(jsi::Runtime& rt, double sessionId, double frames);
  std::string renderFile(jsi::Runtime& rt, double sessionId, std::string inputPath, std::string outputPath);
  void disposeSession(jsi::Runtime& rt, double sessionId);

 private:
  nour::audio::MixerEngine* findSession(double sessionId);

  std::mutex mutex_;
  int nextSessionId_ = 1;
  std::unordered_map<int, std::unique_ptr<nour::audio::MixerEngine>> sessions_;
};

}  // namespace facebook::react
