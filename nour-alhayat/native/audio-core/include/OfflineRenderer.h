#pragma once

#include <string>

#include "MixerEngine.h"

namespace nour::audio {

bool renderFile(const std::string& inputPath, const std::string& outputPath,
                double sampleRate, const MixerParameters& parameters, std::string& error);

}  // namespace nour::audio
