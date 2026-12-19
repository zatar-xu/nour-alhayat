export type LyricWord = {
  text: string;
  startMs: number;
  endMs: number;
};

export type LyricLine = {
  text: string;
  startMs: number;
  endMs: number;
  words?: LyricWord[];
};

export type HymnLyrics = {
  source: 'cache' | 'lrclib' | 'lyrics.ovh' | 'youtube' | 'whisper' | 'ai';
  synced: boolean;
  wordSynced: boolean;
  instrumental: boolean;
  lines: LyricLine[];
  plainLyrics?: string;
};
