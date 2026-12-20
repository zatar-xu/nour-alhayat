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

  // Noise gate: a signal below threshold is attenuated, while a signal above
  // threshold opens the gate after the configured attack time.
  nour::audio::MixerEngine gateEngine;
  gateEngine.prepare(sampleRate, 1024, 2);
  auto gateParameters = gateEngine.parameters();
  gateParameters.noiseGate.enabled = true;
  gateParameters.noiseGate.thresholdDb = -20.0f;
  gateParameters.noiseGate.attackMs = 0.1f;
  gateParameters.noiseGate.holdMs = 0.0f;
  gateParameters.noiseGate.releaseMs = 1.0f;
  gateParameters.noiseGate.rangeDb = -80.0f;
  gateEngine.setParameters(gateParameters);
  juce::AudioBuffer<float> quiet(2, 1024);
  quiet.clear();
  quiet.addSample(0, 0, 0.001f);
  quiet.addSample(1, 0, 0.001f);
  gateEngine.process(quiet);
  if (!(std::abs(quiet.getSample(0, 0)) < 0.001f)) return 5;

  juce::AudioBuffer<float> loud(2, 1024);
  loud.clear();
  for (int sample = 0; sample < loud.getNumSamples(); ++sample) {
    loud.setSample(0, sample, 0.5f);
    loud.setSample(1, sample, 0.5f);
  }
  gateEngine.process(loud);
  if (!(loud.getSample(0, 1023) > 0.1f)) return 6;

  // Expander: below-threshold material is reduced by the configured ratio,
  // without requiring the gate to be enabled.
  nour::audio::MixerEngine expanderEngine;
  expanderEngine.prepare(sampleRate, 1024, 2);
  auto expanderParameters = expanderEngine.parameters();
  expanderParameters.expander.enabled = true;
  expanderParameters.expander.thresholdDb = -20.0f;
  expanderParameters.expander.ratio = 2.0f;
  expanderParameters.expander.attackMs = 0.1f;
  expanderParameters.expander.releaseMs = 1.0f;
  expanderParameters.expander.rangeDb = -60.0f;
  expanderEngine.setParameters(expanderParameters);
  juce::AudioBuffer<float> expanded(2, 1024);
  expanded.clear();
  for (int sample = 0; sample < expanded.getNumSamples(); ++sample) {
    expanded.setSample(0, sample, 0.01f);
    expanded.setSample(1, sample, 0.01f);
  }
  expanderEngine.process(expanded);
  if (!(expanded.getSample(0, 1023) > 0.0f && expanded.getSample(0, 1023) < 0.01f)) return 7;

  std::cout << "MixerEngine vertical slice passed; peak=" << peak << '\n';
  return 0;
}
