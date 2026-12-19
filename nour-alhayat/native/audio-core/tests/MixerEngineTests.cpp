#include "MixerEngine.h"

#include <cmath>
#include <iostream>

namespace {
bool near(float actual, float expected, float tolerance) {
  return std::abs(actual - expected) <= tolerance;
}
}

int main() {
  constexpr double sampleRate = 48000.0;
  constexpr int samples = 4800;
  juce::AudioBuffer<float> buffer(2, samples);
  for (int sample = 0; sample < samples; ++sample) {
    const auto value = 0.25f * std::sin(2.0 * juce::MathConstants<double>::pi * 1000.0 * sample / sampleRate);
    buffer.setSample(0, sample, static_cast<float>(value));
    buffer.setSample(1, sample, static_cast<float>(value));
  }

  nour::audio::MixerEngine engine;
  engine.prepare(sampleRate, samples, 2);
  auto parameters = engine.parameters();
  parameters.inputGainDb = -6.0f;
  parameters.compressorThresholdDb = -18.0f;
  parameters.compressorRatio = 4.0f;
  parameters.delayTimeMs = 20.0f;
  parameters.delayMix = 0.15f;
  parameters.eq[0] = {.frequencyHz = 1000.0f, .gainDb = 6.0f, .q = 1.0f, .enabled = true};
  engine.setParameters(parameters);
  engine.process(buffer);

  float peak = 0.0f;
  for (int sample = 0; sample < samples; ++sample) {
    peak = std::max(peak, std::abs(buffer.getSample(0, sample)));
    if (!std::isfinite(buffer.getSample(0, sample))) return 2;
  }
  if (!(peak > 0.01f && peak < 1.0f)) return 3;
  if (!near(buffer.getSample(0, 0), buffer.getSample(1, 0), 0.0001f)) return 4;
  std::cout << "MixerEngine vertical slice passed; peak=" << peak << '\n';
  return 0;
}
