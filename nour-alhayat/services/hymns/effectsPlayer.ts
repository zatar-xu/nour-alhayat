import { AudioEngine, type Effect, type Source } from 'react-native-audio-effects';

export type HymnEffectsState = {
  volume: number;
  eq: [number, number, number, number];
  compressor: number;
  reverb: number;
  delay: number;
  limiter: number;
};

const DEFAULT_STATE: HymnEffectsState = { volume: 0.85, eq: [0, 0, 0, 0], compressor: 0.35, reverb: 0.18, delay: 0.12, limiter: 0.8 };
let source: Source | null = null;
let sourceUri: string | null = null;
let effectMap: Partial<Record<'eq' | 'compressor' | 'reverb' | 'delay' | 'limiter', Effect>> = {};
let started = false;
let progress = { position: 0, duration: 0, playing: false };
let state: HymnEffectsState = { ...DEFAULT_STATE, eq: [...DEFAULT_STATE.eq] as HymnEffectsState['eq'] };

export function getHymnEffectsState(): HymnEffectsState { return { ...state, eq: [...state.eq] as HymnEffectsState['eq'] }; }

async function ensureEngine(): Promise<void> {
  if (started) return;
  await AudioEngine.configure({ category: 'playback' });
  await AudioEngine.start();
  AudioEngine.setMetering(true, 50);
  AudioEngine.onProgress((event) => { if (source && event.sourceId === source.id) progress = { position: event.positionSec, duration: event.durationSec, playing: event.isPlaying }; });
  started = true;
}

async function buildChain(): Promise<void> {
  if (!source) return;
  effectMap.eq = await source.addEffect('parametricEq');
  effectMap.compressor = await source.addEffect('compressor');
  effectMap.delay = await source.addEffect('delay');
  effectMap.reverb = await source.addEffect('reverb');
  effectMap.limiter = await source.addEffect('limiter');
  applyEffects();
}

function applyEffects(): void {
  if (!source) return;
  source.setVolume(state.volume);
  effectMap.eq?.setMany({ band0Frequency: 100, band0Gain: state.eq[0], band0Q: 1, band1Frequency: 500, band1Gain: state.eq[1], band1Q: 1, band2Frequency: 2000, band2Gain: state.eq[2], band2Q: 1, band3Frequency: 8000, band3Gain: state.eq[3], band3Q: 1 });
  effectMap.compressor?.setMany({ threshold: -28 + state.compressor * 20, ratio: 2 + state.compressor * 8, attack: 8, release: 140, makeupGain: state.compressor * 3 });
  effectMap.delay?.setMany({ time: 260, feedback: state.delay * 0.55, mix: state.delay });
  effectMap.reverb?.setMany({ roomSize: 0.35 + state.reverb * 0.6, damping: 0.45, mix: state.reverb });
  effectMap.limiter?.setMany({ threshold: -1 - state.limiter * 5, release: 80 });
}

export async function playLocalHymn(uri: string, position = 0): Promise<void> {
  await ensureEngine();
  if (sourceUri !== uri) {
    if (source) { await source.stop().catch(() => undefined); await source.release().catch(() => undefined); }
    source = await AudioEngine.loadFile(uri);
    sourceUri = uri;
    effectMap = {};
    await buildChain();
  }
  const current = source;
  if (!current) throw new Error('تعذر تجهيز محرك التأثيرات');
  if (position > 0) await current.seek(position);
  await current.play();
}

export async function pauseLocalHymn(): Promise<void> { await source?.pause(); }
export async function resumeLocalHymn(): Promise<void> { await source?.play(); }
export async function seekLocalHymn(position: number): Promise<void> { if (source) await source.seek(Math.max(0, position)); }
export async function stopLocalHymn(): Promise<void> { await source?.stop().catch(() => undefined); }
export function getLocalHymnProgress(): { position: number; duration: number; playing: boolean } { return source ? { ...progress, duration: progress.duration || source.info.durationSec } : { position: 0, duration: 0, playing: false }; }

export function setHymnEffectsState(patch: Partial<HymnEffectsState>): HymnEffectsState {
  state = { ...state, ...patch, eq: patch.eq ? [...patch.eq] as HymnEffectsState['eq'] : state.eq };
  applyEffects();
  return getHymnEffectsState();
}
