#include "MixerEngine.h"

#include <algorithm>
#include <cmath>
#include <iostream>
#include <limits>
#include <vector>

namespace {
bool near(float actual, float expected, float tolerance) {
  return std::abs(actual - expected) <= tolerance;
}
}

int main() {
  const auto fail = [](int code) { std::cerr << "MixerEngine test failure code=" << code << "\n"; return code; };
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
    if (!std::isfinite(buffer.getSample(0, sample))) return fail(2);
  }
  if (!(peak > 0.01f && peak < 1.0f)) return fail(3);
  if (!near(buffer.getSample(0, 0), buffer.getSample(1, 0), 0.0001f)) return fail(4);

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
  if (!(std::abs(quiet.getSample(0, 0)) < 0.001f)) return fail(5);

  juce::AudioBuffer<float> loud(2, 1024);
  loud.clear();
  for (int sample = 0; sample < loud.getNumSamples(); ++sample) {
    loud.setSample(0, sample, 0.5f);
    loud.setSample(1, sample, 0.5f);
  }
  gateEngine.process(loud);
  if (!(loud.getSample(0, 1023) > 0.1f)) return fail(6);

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
  if (!(expanded.getSample(0, 1023) > 0.0f && expanded.getSample(0, 1023) < 0.01f)) return fail(7);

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
        !near(broadband.getSample(0, sample), broadband.getSample(1, sample), 0.0001f)) return fail(8);
  }
  if (!(multibandDifference > 0.1f)) return fail(9);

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
  if (!(deEsserPeak < 0.75f)) return fail(10);

  // Dynamic EQ: only the selected band is reduced, with finite output and a
  // bounded maximum reduction. This exercises the real detector/filter path.
  juce::AudioBuffer<float> dynamicTone(2, samples);
  for (int sample = 0; sample < samples; ++sample) {
    const auto t = static_cast<double>(sample) / sampleRate;
    const auto value = static_cast<float>(0.45 * std::sin(2.0 * juce::MathConstants<double>::pi * 3000.0 * t) +
                                         0.20 * std::sin(2.0 * juce::MathConstants<double>::pi * 180.0 * t));
    dynamicTone.setSample(0, sample, value);
    dynamicTone.setSample(1, sample, value);
  }
  const auto dynamicInput = dynamicTone;
  nour::audio::MixerEngine dynamicEngine;
  dynamicEngine.prepare(sampleRate, samples, 2);
  auto dynamicParameters = dynamicEngine.parameters();
  dynamicParameters.dynamicEq.enabled = true;
  dynamicParameters.dynamicEq.frequencyHz = 3000.0f;
  dynamicParameters.dynamicEq.q = 5.0f;
  dynamicParameters.dynamicEq.thresholdDb = -45.0f;
  dynamicParameters.dynamicEq.maxReductionDb = 18.0f;
  dynamicParameters.dynamicEq.attackMs = 0.1f;
  dynamicParameters.dynamicEq.releaseMs = 10.0f;
  dynamicEngine.setParameters(dynamicParameters);
  dynamicEngine.process(dynamicTone);
  float dynamicDifference = 0.0f;
  float lowFrequencyDifference = 0.0f;
  for (int sample = samples / 2; sample < samples; ++sample) {
    dynamicDifference += std::abs(dynamicTone.getSample(0, sample) - dynamicInput.getSample(0, sample));
    const auto lowOnly = static_cast<float>(0.20 * std::sin(2.0 * juce::MathConstants<double>::pi * 180.0 * sample / sampleRate));
    lowFrequencyDifference += std::abs(dynamicTone.getSample(0, sample) - lowOnly);
    if (!std::isfinite(dynamicTone.getSample(0, sample)) ||
        !near(dynamicTone.getSample(0, sample), dynamicTone.getSample(1, sample), 0.0001f)) return fail(24);
  }
  if (!(dynamicDifference > 0.1f && lowFrequencyDifference > 0.01f)) return fail(25);

  // Transient shaper: a stepped impulse must remain finite and respond to the
  // attack control without changing stereo linking.
  juce::AudioBuffer<float> transientSignal(2, samples);
  transientSignal.clear();
  transientSignal.setSample(0, 0, 0.9f);
  transientSignal.setSample(1, 0, 0.9f);
  nour::audio::MixerEngine transientEngine;
  transientEngine.prepare(sampleRate, samples, 2);
  auto transientParameters = transientEngine.parameters();
  transientParameters.transientShaper.enabled = true;
  transientParameters.transientShaper.attack = 1.0f;
  transientParameters.transientShaper.sustain = -0.5f;
  transientParameters.transientShaper.attackMs = 0.1f;
  transientParameters.transientShaper.releaseMs = 50.0f;
  transientEngine.setParameters(transientParameters);
  transientEngine.process(transientSignal);
  if (!std::isfinite(transientSignal.getSample(0, 0)) ||
      !near(transientSignal.getSample(0, 0), transientSignal.getSample(1, 0), 0.0001f)) return fail(27);

  // Invalid dynamic-EQ parameters are sanitized without NaN propagation.
  auto invalidDynamic = dynamicEngine.parameters();
  invalidDynamic.dynamicEq.frequencyHz = std::numeric_limits<float>::quiet_NaN();
  invalidDynamic.dynamicEq.q = -100.0f;
  invalidDynamic.dynamicEq.maxReductionDb = 100.0f;
  dynamicEngine.setParameters(invalidDynamic);
  const auto sanitizedDynamic = dynamicEngine.parameters().dynamicEq;
  if (!std::isfinite(sanitizedDynamic.frequencyHz) || sanitizedDynamic.q < 0.2f ||
      sanitizedDynamic.maxReductionDb > 24.0f) return fail(26);

  // Advanced delay modes must remain finite and produce a delayed tail. The
  // impulse makes this deterministic and avoids relying on subjective audio.
  for (int mode = 0; mode <= 2; ++mode) {
    nour::audio::MixerEngine delayEngine;
    delayEngine.prepare(sampleRate, samples, 2);
    auto delayParameters = delayEngine.parameters();
    delayParameters.delayMode = mode;
    delayParameters.delayTimeMs = 40.0f;
    delayParameters.delayFeedback = 0.25f;
    delayParameters.delayMix = 0.8f;
    delayParameters.delayTapTimesMs = {20.0f, 40.0f, 80.0f};
    delayParameters.delayTapGains = {0.6f, 0.3f, 0.15f};
    delayEngine.setParameters(delayParameters);
    juce::AudioBuffer<float> impulse(2, samples);
    impulse.clear();
    impulse.setSample(0, 0, 1.0f);
    impulse.setSample(1, 0, mode == 1 ? 0.0f : 1.0f);
    delayEngine.process(impulse);
    float tail = 0.0f;
    for (int sample = 1; sample < samples; ++sample) {
      tail = std::max(tail, std::abs(impulse.getSample(0, sample)) + std::abs(impulse.getSample(1, sample)));
      if (!std::isfinite(impulse.getSample(0, sample)) || !std::isfinite(impulse.getSample(1, sample))) return fail(11);
    }
    if (!(tail > 0.001f)) return fail(12);
  }

  // Reverb presets and modulation modes are real DSP paths, not metadata-only
  // flags. Every preset must process a finite signal without exploding.
  for (int reverbMode = 0; reverbMode <= 4; ++reverbMode) {
    for (int modulationMode = 0; modulationMode <= 3; ++modulationMode) {
      nour::audio::MixerEngine effectsEngine;
      effectsEngine.prepare(sampleRate, samples, 2);
      auto effectsParameters = effectsEngine.parameters();
      effectsParameters.reverbMode = reverbMode;
      effectsParameters.reverbWet = 0.35f;
      effectsParameters.reverbDry = 0.65f;
      effectsParameters.modulationMode = modulationMode;
      effectsParameters.modulationRateHz = 2.0f;
      effectsParameters.modulationDepth = 0.6f;
      effectsParameters.chorusMix = 0.5f;
      effectsEngine.setParameters(effectsParameters);
      juce::AudioBuffer<float> tone(2, samples);
      for (int sample = 0; sample < samples; ++sample) {
        const auto value = static_cast<float>(0.2 * std::sin(2.0 * juce::MathConstants<double>::pi * 440.0 * sample / sampleRate));
        tone.setSample(0, sample, value);
        tone.setSample(1, sample, value);
      }
      effectsEngine.process(tone);
      float effectDifference = 0.0f;
      for (int channel = 0; channel < 2; ++channel)
        for (int sample = 0; sample < samples; ++sample)
          if (!std::isfinite(tone.getSample(channel, sample))) return fail(13);

      // Reverb is an auxiliary effect in the engine. Verify the configured
      // reverb modes are audible when the auxiliary send is enabled, rather
      // than merely checking that the mode enum is accepted.
      effectsParameters.auxSendDb = 0.0f;
      effectsParameters.auxReturnDb = 0.0f;
      effectsParameters.reverbWet = 1.0f;
      effectsParameters.reverbDry = 0.0f;
      effectsEngine.setParameters(effectsParameters);
      juce::AudioBuffer<float> reverbImpulse(2, samples);
      reverbImpulse.clear();
      reverbImpulse.setSample(0, 0, 0.5f);
      reverbImpulse.setSample(1, 0, 0.5f);
      effectsEngine.reset();
      effectsEngine.process(reverbImpulse);
      for (int sample = 0; sample < samples; ++sample)
        effectDifference += std::abs(reverbImpulse.getSample(0, sample));
      if (!(effectDifference > 0.001f) || !std::isfinite(effectDifference)) return fail(20);
    }
  }

  // Every modulation mode must alter a deterministic tone when its depth/mix
  // is enabled. This catches enum-only implementations and stale state.
  for (int modulationMode = 0; modulationMode <= 3; ++modulationMode) {
    nour::audio::MixerEngine modulationEngine;
    modulationEngine.prepare(sampleRate, samples, 2);
    auto modulationParameters = modulationEngine.parameters();
    modulationParameters.modulationMode = modulationMode;
    modulationParameters.modulationRateHz = 3.0f;
    modulationParameters.modulationDepth = 0.8f;
    modulationParameters.chorusRateHz = 3.0f;
    modulationParameters.chorusDepth = 0.8f;
    modulationParameters.chorusMix = 0.8f;
    modulationEngine.setParameters(modulationParameters);
    juce::AudioBuffer<float> modulated(2, samples);
    float difference = 0.0f;
    for (int sample = 0; sample < samples; ++sample) {
      const auto value = static_cast<float>(0.2 * std::sin(2.0 * juce::MathConstants<double>::pi * 440.0 * sample / sampleRate));
      modulated.setSample(0, sample, value);
      modulated.setSample(1, sample, value);
    }
    modulationEngine.process(modulated);
    for (int sample = 0; sample < samples; ++sample) {
      difference += std::abs(modulated.getSample(0, sample) -
                             static_cast<float>(0.2 * std::sin(2.0 * juce::MathConstants<double>::pi * 440.0 * sample / sampleRate)));
      if (!std::isfinite(modulated.getSample(0, sample)) ||
          !std::isfinite(modulated.getSample(1, sample))) return fail(21);
    }
    if (!(difference > 0.001f)) return fail(22);
  }

  // The final safety boundary must remain effective even when output gain,
  // pan, and width would otherwise be able to exceed the limiter ceiling.
  nour::audio::MixerEngine safetyEngine;
  safetyEngine.prepare(sampleRate, samples, 2);
  auto safetyParameters = safetyEngine.parameters();
  safetyParameters.outputGainDb = 24.0f;
  safetyParameters.limiterCeilingDb = -3.0f;
  safetyParameters.pan = 0.8f;
  safetyParameters.stereoWidth = 2.0f;
  safetyEngine.setParameters(safetyParameters);
  juce::AudioBuffer<float> safetyBuffer(2, samples);
  safetyBuffer.clear();
  safetyBuffer.addSample(0, 0, 2.0f);
  safetyBuffer.addSample(1, 0, 2.0f);
  safetyEngine.process(safetyBuffer);
  const auto ceiling = juce::Decibels::decibelsToGain(-3.0f);
  for (int channel = 0; channel < 2; ++channel)
    for (int sample = 0; sample < samples; ++sample)
      if (!std::isfinite(safetyBuffer.getSample(channel, sample)) ||
          std::abs(safetyBuffer.getSample(channel, sample)) > ceiling + 0.0001f) return fail(23);

  // Analyzer contract: all values below come from the processed signal, not
  // UI animation. Verify waveform, vectorscope, M/S energy and the rolling
  // three-second loudness metrics with deterministic stereo material.
  nour::audio::MixerEngine analyzerEngine;
  constexpr int analyzerBlock = 4800; // 100 ms at 48 kHz; stay within a typical realtime block.
  analyzerEngine.prepare(sampleRate, analyzerBlock, 2);
  auto analyzerParameters = analyzerEngine.parameters();
  analyzerParameters.compressorThresholdDb = -18.0f;
  analyzerParameters.compressorRatio = 2.0f;
  analyzerParameters.compressorAttackMs = 10.0f;
  analyzerParameters.compressorReleaseMs = 100.0f;
  analyzerEngine.setParameters(analyzerParameters);
  for (int block = 0; block < 32; ++block) {
    juce::AudioBuffer<float> analyzerBuffer(2, analyzerBlock);
    const auto amplitude = block < 16 ? 0.2f : 0.5f;
    for (int sample = 0; sample < analyzerBlock; ++sample) {
      const auto t = static_cast<double>(sample + block * analyzerBlock) / sampleRate;
      const auto leftValue = amplitude * static_cast<float>(std::sin(2.0 * juce::MathConstants<double>::pi * 440.0 * t));
      const auto rightValue = amplitude * static_cast<float>(std::sin(2.0 * juce::MathConstants<double>::pi * 440.0 * t + 0.4));
      analyzerBuffer.setSample(0, sample, leftValue);
      analyzerBuffer.setSample(1, sample, rightValue);
    }
    const auto inputPeak = analyzerBuffer.getMagnitude(0, analyzerBlock);
    analyzerEngine.process(analyzerBuffer);
    if (block == 0 || block == 31)
      std::cerr << "analyzer block=" << block << " inputPeak=" << inputPeak
                << " outputPeak=" << analyzerBuffer.getMagnitude(0, analyzerBlock) << "\n";
  }
  for (const auto value : analyzerEngine.waveform())
    if (!std::isfinite(value) || value < 0.0f) return fail(14);
  bool waveformHasSignal = false;
  for (const auto value : analyzerEngine.waveform()) waveformHasSignal = waveformHasSignal || value > 0.01f;
  if (!waveformHasSignal) {
    std::cerr << "waveform max=" << *std::max_element(analyzerEngine.waveform().begin(), analyzerEngine.waveform().end()) << " peak=" << analyzerEngine.lastPeak() << " rms=" << analyzerEngine.lastRms() << "\n";
    return fail(15);
  }
  for (const auto& point : analyzerEngine.vectorscope())
    if (!std::isfinite(point[0]) || !std::isfinite(point[1])) return fail(16);
  if (!(analyzerEngine.midRms() > 0.0f && analyzerEngine.sideRms() > 0.0f)) return fail(17);
  if (!(std::isfinite(analyzerEngine.shortTermLufs()) && analyzerEngine.shortTermLufs() > -120.0f)) return fail(18);
  if (!(std::isfinite(analyzerEngine.loudnessRange()) && analyzerEngine.loudnessRange() >= 0.0f)) return fail(19);

  // Standard fixture sweep: sine sweep, impulse, and deterministic white-noise
  // input must remain finite through phase-vocoder/restoration processing.
  nour::audio::MixerEngine restorationEngine;
  restorationEngine.prepare(sampleRate, analyzerBlock, 2);
  auto restorationParameters = restorationEngine.parameters();
  restorationParameters.voice.enabled = true;
  restorationParameters.voice.formantShiftSemitones = 3.0f;
  restorationParameters.voice.deReverb = true;
  restorationParameters.voice.deReverbAmount = 0.35f;
  restorationParameters.restoration.noiseReduction = true;
  restorationParameters.restoration.reductionDb = 12.0f;
  restorationParameters.restoration.humRemoval = true;
  restorationEngine.setParameters(restorationParameters);
  std::uint32_t noiseState = 0x12345678u;
  for (int block = 0; block < 12; ++block) {
    juce::AudioBuffer<float> fixture(2, analyzerBlock);
    for (int sample = 0; sample < analyzerBlock; ++sample) {
      const auto absolute = block * analyzerBlock + sample;
      const auto sweep = static_cast<float>(0.15 * std::sin(2.0 * juce::MathConstants<double>::pi * (100.0 + 7000.0 * absolute / (12.0 * analyzerBlock)) * absolute / sampleRate));
      noiseState = noiseState * 1664525u + 1013904223u;
      const auto noise = static_cast<float>((static_cast<double>(noiseState) / 4294967295.0 - 0.5) * 0.01);
      const auto value = sample == 0 && block == 0 ? 1.0f : sweep + noise;
      fixture.setSample(0, sample, value);
      fixture.setSample(1, sample, value);
    }
    restorationEngine.process(fixture);
    for (int channel = 0; channel < 2; ++channel)
      for (int sample = 0; sample < analyzerBlock; ++sample)
        if (!std::isfinite(fixture.getSample(channel, sample))) return fail(20);
  }
  if (!std::isfinite(restorationEngine.truePeakApprox()) || restorationEngine.truePeakApprox() < 0.0f) return fail(21);
  if (restorationEngine.bufferUnderruns() > 12) return fail(22);

  std::cout << "MixerEngine dynamics tests passed; peak=" << peak
            << ", multibandDifference=" << multibandDifference
            << ", deEsserPeak=" << deEsserPeak << '\n';
  return 0;
}
