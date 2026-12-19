import { AudioEngine, type Effect, type Source } from 'react-native-audio-effects';

type DeckId = 'A' | 'B';
type Deck = { source: Source; uri: string; title: string; effects: Partial<{ eq: Effect; compressor: Effect; delay: Effect; reverb: Effect; limiter: Effect }> };
const decks: Partial<Record<DeckId, Deck>> = {};
let started = false;
let crossfader = 0.5;
const volumes: Record<DeckId, number> = { A: 0.85, B: 0.85 };
const fx: Record<DeckId, { reverb: number; delay: number; compressor: number }> = { A: { reverb: 0.18, delay: 0.12, compressor: 0.35 }, B: { reverb: 0.18, delay: 0.12, compressor: 0.35 } };

async function ensureEngine(): Promise<void> { if (started) return; await AudioEngine.configure({ category: 'playback' }); await AudioEngine.start(); started = true; }
function applyVolume(id: DeckId): void { const deck = decks[id]; if (!deck) return; const position = id === 'A' ? 1 - crossfader : crossfader; const equalPower = Math.sin(position * Math.PI * 0.5); deck.source.setVolume(volumes[id] * Math.max(0.05, equalPower)); }
function applyFx(id: DeckId): void { const deck = decks[id]; if (!deck) return; const values = fx[id]; deck.effects.reverb?.setMany({ roomSize: 0.45, damping: 0.45, mix: values.reverb }); deck.effects.delay?.setMany({ time: 260, feedback: values.delay * 0.55, mix: values.delay }); deck.effects.compressor?.setMany({ threshold: -28 + values.compressor * 20, ratio: 2 + values.compressor * 8, attack: 8, release: 140, makeupGain: values.compressor * 3 }); deck.effects.limiter?.setMany({ threshold: -2, release: 80 }); }

async function optionalEffect(source: Source, name: 'parametricEq' | 'compressor' | 'delay' | 'reverb' | 'limiter'): Promise<Effect | undefined> { try { return await source.addEffect(name); } catch { return undefined; } }
export async function loadDeck(id: DeckId, uri: string, title: string): Promise<void> { await ensureEngine(); const old = decks[id]; if (old) { await old.source.stop().catch(() => undefined); await old.source.release().catch(() => undefined); } const source = await AudioEngine.loadFile(uri); const [eq, compressor, delay, reverb, limiter] = await Promise.all([optionalEffect(source, 'parametricEq'), optionalEffect(source, 'compressor'), optionalEffect(source, 'delay'), optionalEffect(source, 'reverb'), optionalEffect(source, 'limiter')]); decks[id] = { source, uri, title, effects: { eq, compressor, delay, reverb, limiter } }; applyFx(id); applyVolume(id); }
export async function playRemix(): Promise<void> { const active = [decks.A?.source, decks.B?.source].filter(Boolean) as Source[]; if (!active.length) throw new Error('اختر ترنيمة واحدة على الأقل أولاً'); await Promise.all(active.map((source) => source.play())); }
export async function pauseRemix(): Promise<void> { await Promise.all([decks.A?.source.pause(), decks.B?.source.pause()]); }
export async function seekRemix(position: number): Promise<void> { await Promise.all([decks.A?.source.seek(Math.max(0, position)), decks.B?.source.seek(Math.max(0, position))]); }
export async function stopRemix(): Promise<void> { await Promise.all([decks.A?.source.stop().catch(() => undefined), decks.B?.source.stop().catch(() => undefined)]); }
export function setCrossfader(value: number): void { crossfader = Math.max(0, Math.min(1, value)); applyVolume('A'); applyVolume('B'); }
export function setDeckVolume(id: DeckId, value: number): void { volumes[id] = Math.max(0, Math.min(1, value)); applyVolume(id); }
export function setDeckFx(id: DeckId, patch: Partial<{ reverb: number; delay: number; compressor: number }>): void { fx[id] = { ...fx[id], ...patch }; applyFx(id); }
export function getDeckInfo(id: DeckId): { title: string; duration: number; uri: string } | null { const deck = decks[id]; return deck ? { title: deck.title, duration: deck.source.info.durationSec, uri: deck.uri } : null; }
export function getRemixProgress(): { position: number; duration: number; playing: boolean } { const deck = decks.A ?? decks.B; return deck ? { position: 0, duration: deck.source.info.durationSec, playing: false } : { position: 0, duration: 0, playing: false }; }
