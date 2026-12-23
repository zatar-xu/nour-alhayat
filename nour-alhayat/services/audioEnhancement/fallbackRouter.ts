import {Platform} from 'react-native';

export type EnhancementProvider = 'mossformer2' | 'dpdfnet' | 'gtcrn' | 'remote';
export type EnhancementQuality = 'max' | 'balanced' | 'fast';

export type EnhancementPlan = {
  provider: EnhancementProvider;
  location: 'device' | 'remote';
  modelUrl?: string;
  remoteProvider?: Exclude<EnhancementProvider, 'remote'>;
  reason: string;
};

// URLs are deliberately resolved on demand; model files are never bundled into
// the APK. This keeps install size small and lets the device own the heavy work.
const MODELS = {
  mossformer2: 'https://huggingface.co/mhavo/mossformer2-se-48k-onnx/resolve/main/mossformer2_se_48k.onnx',
  dpdfnet: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speech-enhancement-models/dpdfnet2_48khz_hr.onnx',
  gtcrn: 'https://huggingface.co/Vasubuha/gtcrn-speech-enhancement/resolve/main/gtcrn_stream.onnx',
} as const;

function deviceClass(): 'weak' | 'normal' | 'strong' {
  const androidApi = Number((Platform as any).constants?.Release || 0);
  const model = String((Platform as any).constants?.Model || '').toLowerCase();
  if (/go|a03|a04|redmi 9a|vivo y1/.test(model)) return 'weak';
  if (Platform.OS === 'ios' && /iphone (1[0-2]|13)/.test(model)) return 'normal';
  if (Platform.OS === 'android' && androidApi && androidApi < 29) return 'weak';
  return 'strong';
}

export function createEnhancementFallbackPlan(quality: EnhancementQuality = 'balanced'): EnhancementPlan[] {
  const tier = deviceClass();
  const local: EnhancementPlan[] = quality === 'max'
    ? [
        {provider: 'mossformer2', location: 'device', modelUrl: MODELS.mossformer2, reason: 'maximum local quality'},
        {provider: 'dpdfnet', location: 'device', modelUrl: MODELS.dpdfnet, reason: 'streaming local fallback'},
        {provider: 'gtcrn', location: 'device', modelUrl: MODELS.gtcrn, reason: 'low-memory local fallback'},
      ]
    : quality === 'fast'
      ? [
          {provider: 'gtcrn', location: 'device', modelUrl: MODELS.gtcrn, reason: 'lowest local latency'},
          {provider: 'dpdfnet', location: 'device', modelUrl: MODELS.dpdfnet, reason: 'quality fallback'},
        ]
      : [
          {provider: 'dpdfnet', location: 'device', modelUrl: MODELS.dpdfnet, reason: 'balanced local quality'},
          {provider: 'gtcrn', location: 'device', modelUrl: MODELS.gtcrn, reason: 'device memory fallback'},
          ...(tier === 'strong' ? [{provider: 'mossformer2', location: 'device', modelUrl: MODELS.mossformer2, reason: 'strong-device quality fallback'} as EnhancementPlan] : []),
        ];
  const remoteProvider: Exclude<EnhancementProvider, 'remote'> = quality === 'max' ? 'mossformer2' : quality === 'fast' ? 'gtcrn' : 'dpdfnet';
  return [...local, {provider: 'remote', location: 'remote', remoteProvider, reason: `last-resort remote ${remoteProvider} worker` }];
}

export function getEnhancementModelUrl(provider: Exclude<EnhancementProvider, 'remote'>): string {
  return MODELS[provider];
}
