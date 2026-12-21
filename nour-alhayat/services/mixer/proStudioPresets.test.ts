import { PRO_STUDIO_PRESETS, getProStudioPreset } from './proStudioPresets';

if (PRO_STUDIO_PRESETS.length < 6) throw new Error('professional studio preset catalog is incomplete');
for (const preset of PRO_STUDIO_PRESETS) {
  if (preset.reverb < 0 || preset.reverb > 1) throw new Error(`invalid reverb for ${preset.id}`);
  if (preset.stereoWidth < 0 || preset.stereoWidth > 2) throw new Error(`invalid stereo width for ${preset.id}`);
  if (preset.presence < -12 || preset.presence > 12) throw new Error(`invalid presence for ${preset.id}`);
}
if (getProStudioPreset('cathedral').reverb <= getProStudioPreset('clean').reverb) throw new Error('cathedral preset is not wetter than clean');
console.log('professional studio preset tests passed');
