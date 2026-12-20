import { createPlaybackPosition, normalizePlaybackPosition, parsePlaybackPosition, playbackPositionKey, shouldPersistPlaybackPosition } from './playbackPosition';

const assert = (condition: boolean): void => { if (!condition) throw new Error('playback position assertion failed'); };

assert(normalizePlaybackPosition(120, 90) === 90);
assert(normalizePlaybackPosition(-2, 90) === 0);
assert(shouldPersistPlaybackPosition(10, 12.1));
assert(!shouldPersistPlaybackPosition(10, 11.9));
assert(shouldPersistPlaybackPosition(Number.NaN, 1));
assert(createPlaybackPosition('hymn-1', 12, 30, 100)?.positionSeconds === 12);
assert(createPlaybackPosition('', 12) === null);
const serialized = JSON.stringify(createPlaybackPosition('hymn-1', 12, 30, 100));
assert(parsePlaybackPosition('hymn-1', serialized)?.durationSeconds === 30);
assert(parsePlaybackPosition('hymn-2', serialized) === null);
assert(playbackPositionKey('hymn-1').includes('hymn-1'));
console.log('playback position pure tests passed');
