#include "OfflineRenderer.h"

#include <cassert>
#include <cmath>
#include <memory>

#include <juce_audio_formats/juce_audio_formats.h>

int main() {
  const auto input = juce::File::getSpecialLocation(juce::File::tempDirectory).getChildFile("nour-input.wav");
  const auto output = juce::File::getSpecialLocation(juce::File::tempDirectory).getChildFile("nour-output.wav");
  input.deleteFile(); output.deleteFile();
  juce::WavAudioFormat wav;
  std::unique_ptr<juce::AudioFormatWriter> writer(wav.createWriterFor(new juce::FileOutputStream(input), 48000.0, 2, 16, {}, 0));
  assert(writer);
  juce::AudioBuffer<float> source(2, 4800);
  for (int i = 0; i < source.getNumSamples(); ++i) {
    const auto value = 0.2f * std::sin(2.0 * juce::MathConstants<double>::pi * 440.0 * i / 48000.0);
    source.setSample(0, i, value); source.setSample(1, i, value);
  }
  writer->writeFromAudioSampleBuffer(source, 0, source.getNumSamples()); writer.reset();
  nour::audio::MixerParameters parameters;
  parameters.compressorThresholdDb = -18.0f; parameters.compressorRatio = 4.0f;
  parameters.eq[0] = {440.0f, 3.0f, 0.707f, true};
  std::string error;
  assert(nour::audio::renderFile(input.getFullPathName().toStdString(), output.getFullPathName().toStdString(), 48000.0, parameters, error));
  assert(output.existsAsFile() && output.getSize() > 44);
  input.deleteFile(); output.deleteFile(); return 0;
}
