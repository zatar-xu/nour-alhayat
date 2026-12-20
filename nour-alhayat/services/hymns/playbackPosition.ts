export type HymnPlaybackPosition = {
  videoId: string;
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: number;
};

const finiteNonNegative = (value: number): number => Number.isFinite(value) && value >= 0 ? value : 0;

export function normalizePlaybackPosition(positionSeconds: number, durationSeconds = 0): number {
  const position = finiteNonNegative(positionSeconds);
  const duration = finiteNonNegative(durationSeconds);
  return duration > 0 ? Math.min(position, duration) : position;
}

export function shouldPersistPlaybackPosition(previous: number, next: number, minimumDeltaSeconds = 2): boolean {
  if (!Number.isFinite(next) || next < 0) return false;
  if (!Number.isFinite(previous) || previous < 0) return true;
  return Math.abs(next - previous) >= Math.max(0, minimumDeltaSeconds);
}

export function createPlaybackPosition(videoId: string, positionSeconds: number, durationSeconds = 0, updatedAt = Date.now()): HymnPlaybackPosition | null {
  if (!videoId.trim() || !Number.isFinite(updatedAt) || updatedAt < 0) return null;
  return { videoId, positionSeconds: normalizePlaybackPosition(positionSeconds, durationSeconds), durationSeconds: finiteNonNegative(durationSeconds), updatedAt };
}

export function parsePlaybackPosition(videoId: string, raw: string | null): HymnPlaybackPosition | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<HymnPlaybackPosition>;
    if (value.videoId !== videoId || typeof value.positionSeconds !== 'number' || typeof value.durationSeconds !== 'number' || typeof value.updatedAt !== 'number') return null;
    return createPlaybackPosition(videoId, value.positionSeconds, value.durationSeconds, value.updatedAt);
  } catch {
    return null;
  }
}

export function playbackPositionKey(videoId: string): string {
  return `@nour/hymns/playback-position-v1:${videoId}`;
}
