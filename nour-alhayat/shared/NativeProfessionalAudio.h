#pragma once

#include <AppSpecsJSI.h>
#include <memory>
#include <mutex>
#include <unordered_map>

#include "../native/audio-core/include/MixerEngine.h"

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
  void disposeSession(jsi::Runtime& rt, double sessionId);

 private:
  nour::audio::MixerEngine* findSession(double sessionId);

  std::mutex mutex_;
  int nextSessionId_ = 1;
  std::unordered_map<int, std::unique_ptr<nour::audio::MixerEngine>> sessions_;
};

}  // namespace facebook::react
