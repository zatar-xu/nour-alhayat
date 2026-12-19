#include "OfflineRenderer.h"

#include <algorithm>
#include <memory>

#include <juce_audio_formats/juce_audio_formats.h>

namespace nour::audio {

bool renderFile(const std::string& inputPath, const std::string& outputPath,
                double sampleRate, const MixerParameters& parameters, std::string& error) {
  juce::AudioFormatManager formats;
  formats.registerBasicFormats();
  auto reader = std::unique_ptr<juce::AudioFormatReader>(formats.createReaderFor(juce::File(juce::String(inputPath))));
  if (!reader) { error = "Input audio format is not readable"; return false; }
  const auto outputFile = juce::File(juce::String(outputPath));
  outputFile.deleteFile();
  juce::WavAudioFormat wav;
  std::unique_ptr<juce::AudioFormatWriter> writer(wav.createWriterFor(new juce::FileOutputStream(outputFile), sampleRate, 2, 24, {}, 0));
  if (!writer) { error = "Output path is not writable"; return false; }
  MixerEngine engine;
  engine.prepare(sampleRate, 2048, 2);
  engine.setParameters(parameters);
  juce::AudioBuffer<float> buffer(2, 2048);
  int64_t position = 0;
  while (position < reader->lengthInSamples) {
    const auto count = static_cast<int>(std::min<int64_t>(2048, reader->lengthInSamples - position));
    buffer.clear();
    if (!reader->read(&buffer, 0, count, position, true, reader->numChannels > 1)) { error = "Audio decoder failed while reading"; return false; }
    engine.process(buffer);
    writer->writeFromAudioSampleBuffer(buffer, 0, count);
    position += count;
  }
  return true;
}

}  // namespace nour::audio
