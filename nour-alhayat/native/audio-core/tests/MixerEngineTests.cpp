#include "MixerEngine.h"

#include <cmath>
#include <iostream>
#include <vector>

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

  // Multiband compressor: processing must alter a deterministic broadband
  // signal, while keeping all samples finite and the stereo channels linked.
  juce::AudioBuffer<float> broadband(2, samples);
  for (int sample = 0; sample < samples; ++sample) {
    const auto t = static_cast<double>(sample) / sampleRate;
    const auto value = static_cast<float>(0.5 * std::sin(2.0 * juce::MathConstants<double>::pi * 120.0 * t) +
                                         0.35 * std::sin(2.0 * juce::MathConstants<double>::pi * 1200.0 * t) +
                                         0.25 * std::sin(2.0 * juce::MathConstants<double>::pi * 7000.0 * t));
    broadband.setSample(0, sample, value);
    broadband.setSample(1, sample, value);
  }
  const auto broadbandInput = broadband;
  nour::audio::MixerEngine multibandEngine;
  multibandEngine.prepare(sampleRate, samples, 2);
  auto multibandParameters = multibandEngine.parameters();
  multibandParameters.multibandCompressor.enabled = true;
  multibandParameters.multibandCompressor.lowCrossoverHz = 180.0f;
  multibandParameters.multibandCompressor.highCrossoverHz = 3500.0f;
  multibandParameters.multibandCompressor.thresholdDb = {-30.0f, -30.0f, -30.0f};
  multibandParameters.multibandCompressor.ratio = {8.0f, 6.0f, 4.0f};
  multibandParameters.multibandCompressor.attackMs = 0.1f;
  multibandParameters.multibandCompressor.releaseMs = 20.0f;
  multibandEngine.setParameters(multibandParameters);
  multibandEngine.process(broadband);
  float multibandDifference = 0.0f;
  for (int sample = 0; sample < samples; ++sample) {
    multibandDifference += std::abs(broadband.getSample(0, sample) - broadbandInput.getSample(0, sample));
    if (!std::isfinite(broadband.getSample(0, sample)) ||
        !near(broadband.getSample(0, sample), broadband.getSample(1, sample), 0.0001f)) return 8;
  }
  if (!(multibandDifference > 0.1f)) return 9;

  // De-esser: a strong sibilant-band tone is attenuated by the real band-pass
  // detector and gain stage, not by a UI-only flag.
  juce::AudioBuffer<float> sibilant(2, samples);
  for (int sample = 0; sample < samples; ++sample) {
    const auto value = static_cast<float>(0.8 * std::sin(2.0 * juce::MathConstants<double>::pi * 7000.0 * sample / sampleRate));
    sibilant.setSample(0, sample, value);
    sibilant.setSample(1, sample, value);
  }
  nour::audio::MixerEngine deEsserEngine;
  deEsserEngine.prepare(sampleRate, samples, 2);
  auto deEsserParameters = deEsserEngine.parameters();
  deEsserParameters.deEsser.enabled = true;
  deEsserParameters.deEsser.frequencyHz = 7000.0f;
  deEsserParameters.deEsser.q = 3.0f;
  deEsserParameters.deEsser.thresholdDb = -45.0f;
  deEsserParameters.deEsser.reductionDb = 18.0f;
  deEsserParameters.deEsser.attackMs = 0.1f;
  deEsserParameters.deEsser.releaseMs = 10.0f;
  deEsserEngine.setParameters(deEsserParameters);
  deEsserEngine.process(sibilant);
  float deEsserPeak = 0.0f;
  for (int sample = samples / 2; sample < samples; ++sample)
    deEsserPeak = std::max(deEsserPeak, std::abs(sibilant.getSample(0, sample)));
  if (!(deEsserPeak < 0.75f)) return 10;

  std::cout << "MixerEngine dynamics tests passed; peak=" << peak
            << ", multibandDifference=" << multibandDifference
            << ", deEsserPeak=" << deEsserPeak << '\n';
  return 0;
}
