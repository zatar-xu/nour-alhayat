#pragma once

#include "../native/audio-core/include/MixerEngine.h"
#include <string>

namespace nour::audio::pcm_bridge {

#if defined(__ANDROID__)
void setParameters(const MixerParameters& parameters);
void beginParameterBatch() noexcept;
void endParameterBatch() noexcept;
void configurePcm(int channels, int sampleRate) noexcept;
bool processPcm16(void* data, int bytes, int channels, int sampleRate) noexcept;
bool processPcmFloat(void* data, int bytes, int channels, int sampleRate) noexcept;
#else
inline void setParameters(const MixerParameters&) {}
inline void beginParameterBatch() noexcept {}
inline void endParameterBatch() noexcept {}
inline void configurePcm(int, int) noexcept {}
inline bool processPcm16(void*, int, int, int) noexcept { return false; }
inline bool processPcmFloat(void*, int, int, int) noexcept { return false; }
#endif

}  // namespace nour::audio::pcm_bridge
