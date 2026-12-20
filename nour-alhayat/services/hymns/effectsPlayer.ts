import TrackPlayer from '@nour/rntp-player';

// Hymn transport is intentionally independent from optional DSP initialization.
// The mixer owns native effects; normal hymn playback always has a stable fallback.
export type HymnEffectsState = {
  volume: number;
  eq: [number, number, number, number];
  compressor: number;
  reverb: number;
  delay: number;
  limiter: number;
};

const DEFAULT_STATE: HymnEffectsState = { volume: 0.85, eq: [0, 0, 0, 0], compressor: 0.35, reverb: 0.18, delay: 0.12, limiter: 0.8 };
let state: HymnEffectsState = { ...DEFAULT_STATE, eq: [...DEFAULT_STATE.eq] as HymnEffectsState['eq'] };
let activeUri: string | null = null;

export function getHymnEffectsState(): HymnEffectsState { return { ...state, eq: [...state.eq] as HymnEffectsState['eq'] }; }

export async function playLocalHymn(uri: string, position = 0): Promise<void> {
  TrackPlayer.setupPlayer({});
  if (activeUri !== uri) {
    TrackPlayer.clear();
    TrackPlayer.setMediaItem({ mediaId: uri, url: uri, title: 'ترنيمة', artist: 'MyBible', albumTitle: 'الترانيم' });
    activeUri = uri;
  }
  TrackPlayer.setVolume(state.volume);
  if (position > 0) TrackPlayer.seekTo(position);
  TrackPlayer.play();
}

export async function pauseLocalHymn(): Promise<void> { TrackPlayer.pause(); }
export async function resumeLocalHymn(): Promise<void> { TrackPlayer.play(); }
export async function seekLocalHymn(position: number): Promise<void> { TrackPlayer.seekTo(Math.max(0, position)); }
export async function stopLocalHymn(): Promise<void> { TrackPlayer.pause(); }
export function getLocalHymnProgress(): { position: number; duration: number; playing: boolean } { const progress = TrackPlayer.getProgress(); return { ...progress, playing: TrackPlayer.isPlaying() }; }

export function setHymnEffectsState(patch: Partial<HymnEffectsState>): HymnEffectsState {
  state = { ...state, ...patch, eq: patch.eq ? [...patch.eq] as HymnEffectsState['eq'] : state.eq };
  TrackPlayer.setVolume(state.volume);
  return getHymnEffectsState();
}

/** Android native fork entry point: Media3 applies pitch independently from speed. */
export function setHymnPitch(multiplier: number): void {
  TrackPlayer.setPlaybackPitch(Math.max(0.5, Math.min(2, Number.isFinite(multiplier) ? multiplier : 1)));
}
