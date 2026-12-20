/** Web boundary for the optional native A/B effects engine. */
export type DeckId = 'A' | 'B';
export type EffectType = 'parametricEq' | 'compressor' | 'delay' | 'reverb' | 'limiter' | 'chorus' | 'flanger' | 'phaser' | 'distortion' | 'pitchShift' | 'noiseGate';

type DeckInfo = { uri: string; title: string };
const decks: Partial<Record<DeckId, DeckInfo>> = {};

export async function loadDeck(id: DeckId, uri: string, title: string): Promise<void> { decks[id] = { uri, title }; }
export async function playRemix(): Promise<void> { if (!decks.A && !decks.B) throw new Error('اختر ترنيمة واحدة على الأقل أولاً'); }
export async function pauseRemix(): Promise<void> {}
export async function seekRemix(_position: number): Promise<void> {}
export async function stopRemix(): Promise<void> {}
export function setCrossfader(_value: number): void {}
export function setDeckVolume(_id: DeckId, _value: number): void {}
export function setDeckFx(_id: DeckId, _patch: Partial<{ reverb: number; delay: number; compressor: number }>): void {}
export async function setDeckEffect(_id: DeckId, _type: EffectType, _values: Record<string, number>, _enabled = true): Promise<void> {}
export function getDeckEffects(_id: DeckId): Array<{ type: EffectType; enabled: boolean; values: Record<string, number> }> { return []; }
export function getDeckInfo(id: DeckId): { title: string; duration: number; uri: string } | null {
  const deck = decks[id];
  return deck ? { ...deck, duration: 0 } : null;
}
export function getRemixProgress(): { position: number; duration: number; playing: boolean } { return { position: 0, duration: 0, playing: false }; }
