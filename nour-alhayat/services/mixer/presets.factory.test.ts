import {ensureFactoryPresets, getFactoryPresets, validateMixerRecord} from './presets';

const factory = getFactoryPresets();
if (factory.length < 4) throw new Error('factory preset catalog is incomplete');
for (const preset of factory) {
  if (!validateMixerRecord(preset, 'preset').valid) throw new Error(`invalid factory preset: ${preset.id}`);
  if (preset.state.channelVolumes.length !== 6) throw new Error(`factory preset has invalid channel count: ${preset.id}`);
}
if (typeof ensureFactoryPresets !== 'function') throw new Error('factory persistence API missing');
