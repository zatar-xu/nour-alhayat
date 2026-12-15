export type AudioStatus = 'idle' | 'downloading' | 'ready' | 'playing' | 'paused' | 'error';

export type BibleAudioMeta = {
  bookId: string;
  chapter: number;
  localUri: string;
  downloadedAt: number;
  durationMs: number;
};
