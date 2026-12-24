#pragma once

#include <cmath>

// Deterministic C++ artifact corresponding to faust/softclip.dsp
// (`process = tanh`). It is kept header-only so the audio callback has no
// allocation or dependency on a Faust interpreter.
namespace nour::audio::faust {
inline float process(float sample) noexcept { return std::tanh(sample); }
}
