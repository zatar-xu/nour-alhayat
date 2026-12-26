#include "NourPcmBridge.h"

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <mutex>
#include <utility>

#include <juce_audio_basics/juce_audio_basics.h>

namespace nour::audio::pcm_bridge {
namespace {
std::mutex mutex;
// Parameter writes originate on the JS/UI thread while Media3 calls the
// processor on its realtime thread. Bypass one PCM block during a write rather
// than allowing the callback to touch JUCE state while filters are rebuilt.
std::atomic<bool> updating{false};
MixerEngine engine;
juce::AudioBuffer<float> buffer;
bool prepared = false;
int preparedRate = 0;
int preparedChannels = 0;
MixerParameters currentParameters{};
bool hasParameters = false;
int parameterBatchDepth = 0;
MixerParameters pendingParameters{};
bool hasPendingParameters = false;
}

void setParameters(const MixerParameters& parameters) {
  updating.store(true, std::memory_order_release);
  std::lock_guard lock(mutex);
  currentParameters = parameters;
  hasParameters = true;
  if (parameterBatchDepth > 0) {
    pendingParameters = parameters;
    hasPendingParameters = true;
    return;
  }
  if (!prepared) {
    engine.prepare(48000.0, 8192, 2);
    buffer.setSize(2, 8192, false, false, true);
    prepared = true;
    preparedRate = 48000;
    preparedChannels = 2;
  }
  engine.setParameters(parameters);
  updating.store(false, std::memory_order_release);
}

void beginParameterBatch() noexcept {
  std::lock_guard lock(mutex);
  ++parameterBatchDepth;
  updating.store(true, std::memory_order_release);
}

void endParameterBatch() noexcept {
  std::lock_guard lock(mutex);
  if (parameterBatchDepth == 0) return;
  --parameterBatchDepth;
  if (parameterBatchDepth != 0) return;
  if (hasPendingParameters) {
    if (!prepared) {
      engine.prepare(48000.0, 8192, 2);
      buffer.setSize(2, 8192, false, false, true);
      prepared = true;
      preparedRate = 48000;
      preparedChannels = 2;
    }
    engine.setParameters(pendingParameters);
    currentParameters = pendingParameters;
    hasParameters = true;
    hasPendingParameters = false;
  }
  updating.store(false, std::memory_order_release);
}

void configurePcm(int channels, int sampleRate) noexcept {
  if ((channels != 1 && channels != 2) || sampleRate < 8000) return;
  updating.store(true, std::memory_order_release);
  std::lock_guard lock(mutex);
  engine.prepare(static_cast<double>(sampleRate), 8192, channels);
  buffer.setSize(channels, 8192, false, false, true);
  if (hasParameters) engine.setParameters(currentParameters);
  prepared = true;
  preparedRate = sampleRate;
  preparedChannels = channels;
  updating.store(false, std::memory_order_release);
}

bool processPcm16(void* data, int bytes, int channels, int sampleRate) noexcept {
  if (data == nullptr || bytes <= 0 || (channels != 1 && channels != 2) || sampleRate < 8000) return false;
  if (updating.load(std::memory_order_acquire)) return false;
  const auto frameBytes = channels * static_cast<int>(sizeof(std::int16_t));
  if (bytes % frameBytes != 0) return false;
  const auto samples = bytes / frameBytes;
  if (samples > 8192) return false;
  // Never let Media3's realtime audio callback wait behind a UI parameter
  // transaction. Returning pass-through for one block is preferable to an
  // Android audio-thread stall/ANR while the mixer is being edited.
  std::unique_lock lock(mutex, std::try_to_lock);
  if (!lock.owns_lock()) return false;
  // Media3 format negotiation must prepare the graph before callbacks. Never
  // rebuild JUCE state or allocate on the realtime callback.
  if (!prepared || preparedRate != sampleRate || preparedChannels != channels) return false;
  if (buffer.getNumSamples() < samples) return false;
  auto* pcm = static_cast<std::int16_t*>(data);
  for (int channel = 0; channel < channels; ++channel) {
    auto* dst = buffer.getWritePointer(channel);
    for (int sample = 0; sample < samples; ++sample)
      dst[sample] = static_cast<float>(pcm[sample * channels + channel]) / 32768.0f;
  }
  // The buffer was allocated during configurePcm. Resize only its active
  // region; never clear/reallocate from the Media3 audio callback.
  buffer.setSize(channels, samples, false, false, false);
  engine.process(buffer);
  for (int sample = 0; sample < samples; ++sample) {
    for (int channel = 0; channel < channels; ++channel) {
      const auto value = std::clamp(buffer.getSample(channel, sample), -1.0f, 1.0f);
      pcm[sample * channels + channel] = static_cast<std::int16_t>(value * 32767.0f);
    }
  }
  return true;
}

bool processPcmFloat(void* data, int bytes, int channels, int sampleRate) noexcept {
  if (data == nullptr || bytes <= 0 || (channels != 1 && channels != 2) || sampleRate < 8000) return false;
  if (updating.load(std::memory_order_acquire)) return false;
  const auto frameBytes = channels * static_cast<int>(sizeof(float));
  if (bytes % frameBytes != 0) return false;
  const auto samples = bytes / frameBytes;
  if (samples > 8192) return false;
  std::unique_lock lock(mutex, std::try_to_lock);
  if (!lock.owns_lock()) return false;
  if (!prepared || preparedRate != sampleRate || preparedChannels != channels) return false;
  if (buffer.getNumSamples() < samples) return false;
  const auto* pcm = static_cast<const float*>(data);
  for (int channel = 0; channel < channels; ++channel) {
    auto* dst = buffer.getWritePointer(channel);
    for (int sample = 0; sample < samples; ++sample)
      dst[sample] = std::clamp(pcm[sample * channels + channel], -1.0f, 1.0f);
  }
  buffer.setSize(channels, samples, false, false, false);
  engine.process(buffer);
  auto* output = static_cast<float*>(data);
  for (int sample = 0; sample < samples; ++sample)
    for (int channel = 0; channel < channels; ++channel)
      output[sample * channels + channel] = std::clamp(buffer.getSample(channel, sample), -1.0f, 1.0f);
  return true;
}
}  // namespace nour::audio::pcm_bridge
