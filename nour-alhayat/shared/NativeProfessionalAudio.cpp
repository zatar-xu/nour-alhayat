#include "NativeProfessionalAudio.h"
#include "NourPcmBridge.h"

#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <sstream>

namespace facebook::react {

namespace {
class RealtimeMixerSource final : public juce::AudioSource {
 public:
  RealtimeMixerSource(std::unique_ptr<juce::AudioFormatReaderSource> source,
                      nour::audio::MixerEngine* engine)
      : source_(std::move(source)), engine_(engine) {}
  void prepareToPlay(int samplesPerBlockExpected, double sampleRate) override {
    source_->prepareToPlay(samplesPerBlockExpected, sampleRate);
  }
  void releaseResources() override { source_->releaseResources(); }
  void getNextAudioBlock(const juce::AudioSourceChannelInfo& info) override {
    source_->getNextAudioBlock(info);
    if (info.buffer != nullptr && info.startSample == 0) engine_->process(*info.buffer);
  }
 private:
  std::unique_ptr<juce::AudioFormatReaderSource> source_;
  nour::audio::MixerEngine* engine_;
};
}  // namespace

NativeProfessionalAudio::NativeProfessionalAudio(std::shared_ptr<CallInvoker> jsInvoker)
    : NativeProfessionalAudioCxxSpec(std::move(jsInvoker)) {
  formats_.registerBasicFormats();
}

std::string NativeProfessionalAudio::getEngineVersion(jsi::Runtime&) {
  return "nour-audio-core/0.1.0";
}

double NativeProfessionalAudio::createSession(jsi::Runtime&, double sampleRate,
                                              double blockSize, double channels) {
  const auto safeRate = std::isfinite(sampleRate) ? std::clamp(sampleRate, 8000.0, 192000.0) : 48000.0;
  const auto safeBlock = std::isfinite(blockSize) ? std::clamp(blockSize, 16.0, 8192.0) : 512.0;
  const auto safeChannels = std::isfinite(channels) ? std::clamp(channels, 1.0, 2.0) : 2.0;

  auto engine = std::make_unique<nour::audio::MixerEngine>();
  engine->prepare(safeRate, static_cast<int>(safeBlock), static_cast<int>(safeChannels));

  std::lock_guard lock(mutex_);
  const auto id = nextSessionId_++;
  sessions_.emplace(id, std::move(engine));
  return static_cast<double>(id);
}

nour::audio::MixerEngine* NativeProfessionalAudio::findSession(double sessionId) {
  if (!std::isfinite(sessionId) || sessionId < 1.0 ||
      std::floor(sessionId) != sessionId) return nullptr;
  const auto id = static_cast<int>(sessionId);
  const auto it = sessions_.find(id);
  return it == sessions_.end() ? nullptr : it->second.get();
}

void NativeProfessionalAudio::setCoreParameters(jsi::Runtime&, double sessionId,
                                                double inputGainDb, double outputGainDb,
                                                double pan, double limiterCeilingDb,
                                                double limiterReleaseMs, bool bypass) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.inputGainDb = static_cast<float>(inputGainDb);
  parameters.outputGainDb = static_cast<float>(outputGainDb);
  parameters.pan = static_cast<float>(pan);
  parameters.limiterCeilingDb = static_cast<float>(limiterCeilingDb);
  parameters.limiterReleaseMs = static_cast<float>(limiterReleaseMs);
  parameters.bypass = bypass;
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::beginParameterBatch(jsi::Runtime&, double sessionId) {
  std::lock_guard lock(mutex_);
  auto* session = findSession(sessionId);
  if (session == nullptr) throw std::invalid_argument("Unknown audio session");
  session->beginParameterBatch();
  nour::audio::pcm_bridge::beginParameterBatch();
}

void NativeProfessionalAudio::endParameterBatch(jsi::Runtime&, double sessionId) {
  std::lock_guard lock(mutex_);
  auto* session = findSession(sessionId);
  if (session == nullptr) throw std::invalid_argument("Unknown audio session");
  session->endParameterBatch();
  nour::audio::pcm_bridge::endParameterBatch();
}

void NativeProfessionalAudio::setEqBand(jsi::Runtime&, double sessionId, double bandIndex,
                                        double frequencyHz, double gainDb, double q,
                                        bool enabled) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  if (!std::isfinite(bandIndex) || std::floor(bandIndex) != bandIndex)
    throw std::out_of_range("EQ band must be an integer");
  const auto index = static_cast<int>(bandIndex);
  if (index < 0 || index >= 31) throw std::out_of_range("EQ band must be between 0 and 30");
  auto parameters = engine->parameters();
  parameters.eq[static_cast<std::size_t>(index)] = {
      static_cast<float>(frequencyHz), static_cast<float>(gainDb), static_cast<float>(q), enabled};
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setEqBandAdvanced(jsi::Runtime&, double sessionId, double bandIndex,
                                                 double frequencyHz, double gainDb, double q,
                                                 bool enabled, double filterType) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  if (!std::isfinite(bandIndex) || std::floor(bandIndex) != bandIndex)
    throw std::out_of_range("EQ band must be an integer");
  const auto index = static_cast<int>(bandIndex);
  if (index < 0 || index >= 31) throw std::out_of_range("EQ band must be between 0 and 30");
  auto parameters = engine->parameters();
  parameters.eq[static_cast<std::size_t>(index)] = {
      static_cast<float>(frequencyHz), static_cast<float>(gainDb), static_cast<float>(q), enabled,
      std::clamp(static_cast<int>(filterType), 0, 6)};
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setEqBandsAdvanced(jsi::Runtime&, double sessionId, std::string bands) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  std::stringstream stream(bands);
  std::string encodedBand;
  int index = 0;
  while (std::getline(stream, encodedBand, ';') && index < static_cast<int>(parameters.eq.size())) {
    std::stringstream fields(encodedBand);
    std::string field;
    std::array<float, 3> values{1000.0f, 0.0f, 0.707f};
    int fieldIndex = 0;
    int enabled = 0;
    int filterType = 0;
    while (std::getline(fields, field, ',') && fieldIndex < 5) {
      try {
        const auto value = std::stof(field);
        if (fieldIndex < 3) {
          if (std::isfinite(value)) values[static_cast<std::size_t>(fieldIndex)] = value;
        } else if (fieldIndex == 3) {
          enabled = value != 0.0f;
        } else {
          filterType = static_cast<int>(value);
        }
      } catch (...) {}
      ++fieldIndex;
    }
    parameters.eq[static_cast<std::size_t>(index)] = {
        std::clamp(values[0], 20.0f, 20000.0f),
        std::clamp(values[1], -48.0f, 24.0f),
        std::clamp(values[2], 0.1f, 20.0f),
        enabled != 0,
        std::clamp(filterType, 0, 6)};
    ++index;
  }
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setDynamics(jsi::Runtime&, double sessionId, double thresholdDb,
                                          double ratio, double attackMs, double releaseMs) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.compressorThresholdDb = static_cast<float>(thresholdDb);
  parameters.compressorRatio = static_cast<float>(ratio);
  parameters.compressorAttackMs = static_cast<float>(attackMs);
  parameters.compressorReleaseMs = static_cast<float>(releaseMs);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setNoiseGate(jsi::Runtime&, double sessionId, bool enabled, double thresholdDb, double attackMs, double holdMs, double releaseMs, double rangeDb) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.noiseGate.enabled = enabled;
  parameters.noiseGate.thresholdDb = static_cast<float>(thresholdDb);
  parameters.noiseGate.attackMs = static_cast<float>(attackMs);
  parameters.noiseGate.holdMs = static_cast<float>(holdMs);
  parameters.noiseGate.releaseMs = static_cast<float>(releaseMs);
  parameters.noiseGate.rangeDb = static_cast<float>(rangeDb);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setExpander(jsi::Runtime&, double sessionId, bool enabled, double thresholdDb, double ratio, double attackMs, double releaseMs, double rangeDb) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.expander.enabled = enabled;
  parameters.expander.thresholdDb = static_cast<float>(thresholdDb);
  parameters.expander.ratio = static_cast<float>(ratio);
  parameters.expander.attackMs = static_cast<float>(attackMs);
  parameters.expander.releaseMs = static_cast<float>(releaseMs);
  parameters.expander.rangeDb = static_cast<float>(rangeDb);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setMultibandCompressor(jsi::Runtime&, double sessionId, bool enabled,
                                                     double lowCrossoverHz, double highCrossoverHz,
                                                     double lowThresholdDb, double midThresholdDb, double highThresholdDb,
                                                     double lowRatio, double midRatio, double highRatio,
                                                     double attackMs, double releaseMs, double makeupGainDb) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.multibandCompressor.enabled = enabled;
  parameters.multibandCompressor.lowCrossoverHz = static_cast<float>(lowCrossoverHz);
  parameters.multibandCompressor.highCrossoverHz = static_cast<float>(highCrossoverHz);
  parameters.multibandCompressor.thresholdDb = {static_cast<float>(lowThresholdDb), static_cast<float>(midThresholdDb), static_cast<float>(highThresholdDb)};
  parameters.multibandCompressor.ratio = {static_cast<float>(lowRatio), static_cast<float>(midRatio), static_cast<float>(highRatio)};
  parameters.multibandCompressor.attackMs = static_cast<float>(attackMs);
  parameters.multibandCompressor.releaseMs = static_cast<float>(releaseMs);
  parameters.multibandCompressor.makeupGainDb = static_cast<float>(makeupGainDb);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setDeEsser(jsi::Runtime&, double sessionId, bool enabled, double frequencyHz,
                                         double q, double thresholdDb, double reductionDb, double attackMs,
                                         double releaseMs) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.deEsser.enabled = enabled;
  parameters.deEsser.frequencyHz = static_cast<float>(frequencyHz);
  parameters.deEsser.q = static_cast<float>(q);
  parameters.deEsser.thresholdDb = static_cast<float>(thresholdDb);
  parameters.deEsser.reductionDb = static_cast<float>(reductionDb);
  parameters.deEsser.attackMs = static_cast<float>(attackMs);
  parameters.deEsser.releaseMs = static_cast<float>(releaseMs);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setDynamicEq(jsi::Runtime&, double sessionId, bool enabled,
                                           double frequencyHz, double q, double thresholdDb,
                                           double maxReductionDb, double attackMs,
                                           double releaseMs) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.dynamicEq.enabled = enabled;
  parameters.dynamicEq.frequencyHz = static_cast<float>(frequencyHz);
  parameters.dynamicEq.q = static_cast<float>(q);
  parameters.dynamicEq.thresholdDb = static_cast<float>(thresholdDb);
  parameters.dynamicEq.maxReductionDb = static_cast<float>(maxReductionDb);
  parameters.dynamicEq.attackMs = static_cast<float>(attackMs);
  parameters.dynamicEq.releaseMs = static_cast<float>(releaseMs);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setTransientShaper(jsi::Runtime&, double sessionId, bool enabled,
                                                 double attack, double sustain, double attackMs,
                                                 double releaseMs) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.transientShaper.enabled = enabled;
  parameters.transientShaper.attack = static_cast<float>(attack);
  parameters.transientShaper.sustain = static_cast<float>(sustain);
  parameters.transientShaper.attackMs = static_cast<float>(attackMs);
  parameters.transientShaper.releaseMs = static_cast<float>(releaseMs);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setRestoration(jsi::Runtime&, double sessionId, bool noiseReduction,
                                             bool deClick, bool deClip, double noiseThresholdDb,
                                             double reductionDb, double clickThreshold,
                                             double clipCeiling) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.restoration = {noiseReduction, deClick, deClip, static_cast<float>(noiseThresholdDb),
                            static_cast<float>(reductionDb), static_cast<float>(clickThreshold),
                            static_cast<float>(clipCeiling)};
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setAdvancedProcessing(jsi::Runtime&, double sessionId, bool agcEnabled,
                                                     double agcTargetDb, double agcMaxGainDb,
                                                     double agcAttackMs, double agcReleaseMs,
                                                     bool upwardEnabled, double upwardThresholdDb,
                                                     double upwardRatio, double upwardMaxGainDb,
                                                     bool saturationEnabled, double saturationMode,
                                                     double saturationDrive, double saturationMix) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.advanced.agcEnabled = agcEnabled;
  parameters.advanced.agcTargetDb = static_cast<float>(agcTargetDb);
  parameters.advanced.agcMaxGainDb = static_cast<float>(agcMaxGainDb);
  parameters.advanced.agcAttackMs = static_cast<float>(agcAttackMs);
  parameters.advanced.agcReleaseMs = static_cast<float>(agcReleaseMs);
  parameters.advanced.upwardCompressionEnabled = upwardEnabled;
  parameters.advanced.upwardThresholdDb = static_cast<float>(upwardThresholdDb);
  parameters.advanced.upwardRatio = static_cast<float>(upwardRatio);
  parameters.advanced.upwardMaxGainDb = static_cast<float>(upwardMaxGainDb);
  parameters.advanced.saturationEnabled = saturationEnabled;
  parameters.advanced.saturationMode = static_cast<int>(saturationMode);
  parameters.advanced.saturationDrive = static_cast<float>(saturationDrive);
  parameters.advanced.saturationMix = static_cast<float>(saturationMix);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setMasterAutomation(jsi::Runtime&, double sessionId,
                                                   std::string points, bool enabled, double loopMs) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.masterAutomation = {};
  parameters.masterAutomation.enabled = enabled;
  parameters.masterAutomation.loopMs = std::isfinite(loopMs) ? std::clamp(static_cast<float>(loopMs), 0.0f, 3600000.0f) : 0.0f;
  std::stringstream stream(points);
  std::string token;
  while (std::getline(stream, token, ';') && parameters.masterAutomation.count < 32) {
    const auto separator = token.find(':');
    if (separator == std::string::npos) continue;
    try {
      const auto time = std::stof(token.substr(0, separator));
      const auto value = std::stof(token.substr(separator + 1));
      if (std::isfinite(time) && std::isfinite(value) && time >= 0.0f) {
        parameters.masterAutomation.points[static_cast<std::size_t>(parameters.masterAutomation.count++)] =
            {time, std::clamp(value, 0.0f, 1.0f)};
      }
    } catch (...) { /* Ignore malformed points; the validated points remain active. */ }
  }
  std::sort(parameters.masterAutomation.points.begin(),
            parameters.masterAutomation.points.begin() + parameters.masterAutomation.count,
            [](const auto& left, const auto& right) { return left.timeMs < right.timeMs; });
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setHumRemoval(jsi::Runtime&, double sessionId, bool enabled,
                                            double frequencyHz, double q) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.restoration.humRemoval = enabled;
  parameters.restoration.humFrequencyHz = static_cast<float>(frequencyHz);
  parameters.restoration.humQ = static_cast<float>(q);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setRoutingAdvanced(jsi::Runtime&, double sessionId,
                                                  double subgroupGainDb, double fxSendDb,
                                                  double fxReturnDb, double parallelMix) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.subgroupGainDb = static_cast<float>(subgroupGainDb);
  parameters.fxSendDb = static_cast<float>(fxSendDb);
  parameters.fxReturnDb = static_cast<float>(fxReturnDb);
  parameters.parallelMix = static_cast<float>(parallelMix);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setSidechain(jsi::Runtime&, double sessionId, bool enabled,
                                           double thresholdDb, double ratio, double attackMs,
                                           double releaseMs, double rangeDb) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.sidechain = {enabled, static_cast<float>(thresholdDb), static_cast<float>(ratio),
                          static_cast<float>(attackMs), static_cast<float>(releaseMs), static_cast<float>(rangeDb)};
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setRoutingGraph(jsi::Runtime&, double sessionId, std::string routes) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.routingRoutes = {};
  std::stringstream stream(routes);
  std::string route;
  std::size_t index = 0;
  while (std::getline(stream, route, ';') && index < parameters.routingRoutes.size()) {
    std::stringstream item(route);
    std::string from, to, gain, pre;
    if (!std::getline(item, from, ',') || !std::getline(item, to, ',') || !std::getline(item, gain, ',')) continue;
    auto bus = [](const std::string& value) {
      if (value == "input") return 0; if (value == "subgroup") return 1;
      if (value == "fx" || value == "aux") return 2; if (value == "master") return 3; return -1;
    };
    try {
      const auto source = bus(from); const auto destination = bus(to);
      const auto routeGain = std::stof(gain);
      if (source < 0 || destination < 0 || source == destination || !std::isfinite(routeGain)) continue;
      const auto preFader = std::getline(item, pre, ',') && pre == "1";
      parameters.routingRoutes[index++] = {source, destination, routeGain, preFader, true};
    } catch (...) { continue; }
  }
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setAutomationLane(jsi::Runtime&, double sessionId,
                                                 std::string parameter, std::string points,
                                                 bool enabled, double loopMs) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  auto* lane = parameter == "master" ? &parameters.masterAutomation
      : parameter == "pan" ? &parameters.panAutomation
      : parameter == "outputGain" ? &parameters.outputGainAutomation
      : parameter == "stereoWidth" ? &parameters.stereoWidthAutomation : nullptr;
  if (lane == nullptr) throw std::invalid_argument("Unsupported automation parameter");
  *lane = {};
  lane->enabled = enabled;
  lane->loopMs = std::isfinite(loopMs) ? std::clamp(static_cast<float>(loopMs), 0.0f, 3600000.0f) : 0.0f;
  std::stringstream stream(points);
  std::string token;
  while (std::getline(stream, token, ';') && lane->count < 32) {
    const auto separator = token.find(':');
    if (separator == std::string::npos) continue;
    try {
      const auto time = std::stof(token.substr(0, separator));
      const auto value = std::stof(token.substr(separator + 1));
      if (std::isfinite(time) && std::isfinite(value) && time >= 0.0f)
        lane->points[static_cast<std::size_t>(lane->count++)] = {time, std::clamp(value, 0.0f, 1.0f)};
    } catch (...) {}
  }
  std::sort(lane->points.begin(), lane->points.begin() + lane->count,
            [](const auto& left, const auto& right) { return left.timeMs < right.timeMs; });
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setVoiceProcessing(jsi::Runtime&, double sessionId, bool enabled,
                                                  double formantShiftSemitones, double presence,
                                                  bool deReverb, double deReverbAmount) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.voice.enabled = enabled;
  parameters.voice.formantShiftSemitones = static_cast<float>(formantShiftSemitones);
  parameters.voice.presence = static_cast<float>(presence);
  parameters.voice.deReverb = deReverb;
  parameters.voice.deReverbAmount = static_cast<float>(deReverbAmount);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setDelay(jsi::Runtime&, double sessionId, double timeMs,
                                       double feedback, double mix) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.delayTimeMs = static_cast<float>(timeMs);
  parameters.delayFeedback = static_cast<float>(feedback);
  parameters.delayMix = static_cast<float>(mix);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setStereoWidth(jsi::Runtime&, double sessionId, double width) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.stereoWidth = static_cast<float>(width);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setReverb(jsi::Runtime&, double sessionId, double roomSize,
                                        double damping, double wet, double dry, double width) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.reverbRoomSize = static_cast<float>(roomSize);
  parameters.reverbDamping = static_cast<float>(damping);
  parameters.reverbWet = static_cast<float>(wet);
  parameters.reverbDry = static_cast<float>(dry);
  parameters.reverbWidth = static_cast<float>(width);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setChorus(jsi::Runtime&, double sessionId, double rateHz,
                                        double depth, double mix) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.chorusRateHz = static_cast<float>(rateHz);
  parameters.chorusDepth = static_cast<float>(depth);
  parameters.chorusMix = static_cast<float>(mix);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setEffectsRack(jsi::Runtime&, double sessionId, double delayMode,
                                              double timeMs, double feedback, double mix,
                                              double tap1Ms, double tap2Ms, double tap3Ms,
                                              double tap1Gain, double tap2Gain, double tap3Gain,
                                              double reverbMode, double modulationMode,
                                              double modulationRateHz, double modulationDepth) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.delayMode = static_cast<int>(delayMode);
  parameters.delayTimeMs = static_cast<float>(timeMs);
  parameters.delayFeedback = static_cast<float>(feedback);
  parameters.delayMix = static_cast<float>(mix);
  parameters.delayTapTimesMs = {static_cast<float>(tap1Ms), static_cast<float>(tap2Ms), static_cast<float>(tap3Ms)};
  parameters.delayTapGains = {static_cast<float>(tap1Gain), static_cast<float>(tap2Gain), static_cast<float>(tap3Gain)};
  parameters.reverbMode = static_cast<int>(reverbMode);
  parameters.modulationMode = static_cast<int>(modulationMode);
  parameters.modulationRateHz = static_cast<float>(modulationRateHz);
  parameters.modulationDepth = static_cast<float>(modulationDepth);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

void NativeProfessionalAudio::setBusRouting(jsi::Runtime&, double sessionId, double auxSendDb,
                                            double auxReturnDb) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  auto parameters = engine->parameters();
  parameters.auxSendDb = static_cast<float>(auxSendDb);
  parameters.auxReturnDb = static_cast<float>(auxReturnDb);
  engine->setParameters(parameters);
  nour::audio::pcm_bridge::setParameters(parameters);
}

std::string NativeProfessionalAudio::getMeters(jsi::Runtime&, double sessionId) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  return "{\"peak\":" + std::to_string(engine->lastPeak()) +
      ",\"rms\":" + std::to_string(engine->lastRms()) + "}";
}

std::string NativeProfessionalAudio::getPerformanceMetrics(jsi::Runtime&, double sessionId) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  const auto blockMs = 1000.0 * 512.0 / 48000.0;
  return "{\"lastProcessMs\":" + std::to_string(engine->lastProcessMs()) +
      ",\"maxProcessMs\":" + std::to_string(engine->maxProcessMs()) +
      ",\"blockBudgetMs\":" + std::to_string(blockMs) +
      ",\"bufferUnderruns\":" + std::to_string(engine->bufferUnderruns()) +
      ",\"estimatedMemoryBytes\":" + std::to_string(2 * 8192 * sizeof(float)) +
      ",\"realtimeSafe\":" + std::string(engine->maxProcessMs() < blockMs ? "true" : "false") + "}";
}

std::string NativeProfessionalAudio::getSpectrum(jsi::Runtime&, double sessionId, double bins) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  const auto count = std::clamp(static_cast<int>(bins), 1, 128);
  const auto& spectrum = engine->spectrum();
  std::string result = "[";
  for (int i = 0; i < count; ++i) {
    if (i != 0) result += ',';
    result += std::to_string(spectrum[static_cast<std::size_t>(i)]);
  }
  result += ']';
  return result;
}

std::string NativeProfessionalAudio::getMasteringMetrics(jsi::Runtime&, double sessionId) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  const auto toDb = [](float value) { return value > 0.000001f ? 20.0f * std::log10(value) : -120.0f; };
  return "{\"rmsDb\":" + std::to_string(toDb(engine->lastRms())) +
      ",\"samplePeakDb\":" + std::to_string(toDb(engine->lastPeak())) +
      ",\"truePeakApproxDb\":" + std::to_string(toDb(engine->truePeakApprox())) +
      ",\"momentaryLufs\":" + std::to_string(engine->momentaryLufs()) +
      ",\"integratedLufs\":" + std::to_string(engine->integratedLufs()) +
      ",\"shortTermLufs\":" + std::to_string(engine->shortTermLufs()) +
      ",\"loudnessRange\":" + std::to_string(engine->loudnessRange()) +
      ",\"midRms\":" + std::to_string(engine->midRms()) +
      ",\"sideRms\":" + std::to_string(engine->sideRms()) +
      ",\"clipping\":" + std::string(engine->clipping() ? "true" : "false") +
      ",\"stereoCorrelation\":" + std::to_string(engine->stereoCorrelation()) + "}";
}

std::string NativeProfessionalAudio::getWaveform(jsi::Runtime&, double sessionId, double bins) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  const auto count = std::clamp(static_cast<int>(bins), 1, 256);
  const auto& data = engine->waveform();
  std::string result = "[";
  for (int i = 0; i < count; ++i) {
    if (i != 0) result += ',';
    const auto source = std::min(255, i * 256 / count);
    result += std::to_string(data[static_cast<std::size_t>(source)]);
  }
  return result + ']';
}

std::string NativeProfessionalAudio::getVectorscope(jsi::Runtime&, double sessionId, double points) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  const auto count = std::clamp(static_cast<int>(points), 1, 128);
  const auto& data = engine->vectorscope();
  std::string result = "[";
  for (int i = 0; i < count; ++i) {
    if (i != 0) result += ',';
    const auto source = std::min(127, i * 128 / count);
    result += "[" + std::to_string(data[static_cast<std::size_t>(source)][0]) + "," +
        std::to_string(data[static_cast<std::size_t>(source)][1]) + "]";
  }
  return result + ']';
}

std::string NativeProfessionalAudio::getSpectrogram(jsi::Runtime&, double sessionId, double frames) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  const auto count = std::clamp(static_cast<int>(frames), 1, 64);
  const auto& data = engine->spectrogram();
  std::string result = "[";
  for (int frame = 0; frame < count; ++frame) {
    if (frame != 0) result += ',';
    result += '[';
    const auto offset = static_cast<std::size_t>(frame) * 128;
    for (int bin = 0; bin < 128; ++bin) {
      if (bin != 0) result += ',';
      result += std::to_string(data[offset + static_cast<std::size_t>(bin)]);
    }
    result += ']';
  }
  result += ']';
  return result;
}

std::string NativeProfessionalAudio::renderFile(jsi::Runtime&, double sessionId,
                                                std::string inputPath, std::string outputPath) {
  std::lock_guard lock(mutex_);
  auto* engine = findSession(sessionId);
  if (engine == nullptr) throw std::invalid_argument("Unknown audio session");
  std::string error;
  if (!nour::audio::renderFile(inputPath, outputPath, 48000.0, engine->parameters(), error))
    throw std::runtime_error(error);
  return outputPath;
}

void NativeProfessionalAudio::startRealtimeFile(jsi::Runtime&, double sessionId, std::string inputPath) {
  std::lock_guard lock(mutex_);
  if (findSession(sessionId) == nullptr) throw std::invalid_argument("Unknown audio session");
  if (realtimeRunning_) stopRealtimeLocked();
  auto reader = std::unique_ptr<juce::AudioFormatReader>(formats_.createReaderFor(juce::File(juce::String(inputPath))));
  if (!reader) throw std::runtime_error("Realtime source is not readable");
  const auto error = deviceManager_.initialiseWithDefaultDevices(0, 2);
  if (error.isNotEmpty()) throw std::runtime_error(error.toStdString());
  auto source = std::make_unique<juce::AudioFormatReaderSource>(reader.release(), true);
  auto* engine = findSession(sessionId);
  realtimeSource_ = std::make_unique<RealtimeMixerSource>(std::move(source), engine);
  player_.setSource(realtimeSource_.get());
  deviceManager_.addAudioCallback(&player_);
  realtimeRunning_ = true;
  realtimeSessionId_ = static_cast<int>(sessionId);
}

void NativeProfessionalAudio::stopRealtimeLocked() noexcept {
  if (!realtimeRunning_) return;
  player_.setSource(nullptr);
  deviceManager_.removeAudioCallback(&player_);
  realtimeSource_.reset();
  deviceManager_.closeAudioDevice();
  realtimeRunning_ = false;
  realtimeSessionId_ = 0;
}

void NativeProfessionalAudio::stopRealtime(jsi::Runtime&, double sessionId) {
  std::lock_guard lock(mutex_);
  if (findSession(sessionId) == nullptr) throw std::invalid_argument("Unknown audio session");
  stopRealtimeLocked();
}

void NativeProfessionalAudio::disposeSession(jsi::Runtime&, double sessionId) {
  std::lock_guard lock(mutex_);
  if (!std::isfinite(sessionId)) return;
  if (std::floor(sessionId) != sessionId) return;
  const auto id = static_cast<int>(sessionId);
  if (realtimeSessionId_ == id) stopRealtimeLocked();
  sessions_.erase(id);
}

}  // namespace facebook::react
