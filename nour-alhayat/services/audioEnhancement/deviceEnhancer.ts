import {Platform} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import {InferenceSession, Tensor} from 'onnxruntime-react-native';
import {createEnhancementFallbackPlan, type EnhancementQuality} from './fallbackRouter';
import {createDeviceAdapter} from './modelAdapters';

const SR = 16000; const HOP = 256; const WIN = 512; const BINS = 257;
const BASE = `${FileSystem.documentDirectory ?? ''}audio-models/`;
const MODEL = `${BASE}gtcrn_stream.onnx`;
const DATA = `${BASE}gtcrn_stream.onnx.data`;
const MODEL_URL = 'https://huggingface.co/Vasubuha/gtcrn-speech-enhancement/resolve/main/gtcrn_stream.onnx';
const DATA_URL = 'https://huggingface.co/Vasubuha/gtcrn-speech-enhancement/resolve/main/gtcrn_stream.onnx.data';

function b64ToBytes(value: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, ''); let buffer = 0; let bits = 0; const out: number[] = [];
  for (const char of clean) { if (char === '=') break; buffer = (buffer << 6) | chars.indexOf(char); bits += 6; if (bits >= 8) { bits -= 8; out.push((buffer >> bits) & 255); } }
  return Uint8Array.from(out);
}
function bytesToB64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; let out = '';
  for (let i = 0; i < bytes.length; i += 3) { const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0); out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + (i + 1 < bytes.length ? chars[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? chars[n & 63] : '='); }
  return out;
}
function read16(bytes: Uint8Array, offset: number) { return bytes[offset] | (bytes[offset + 1] << 8); }
function read32(bytes: Uint8Array, offset: number) { return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0; }
function write32(bytes: Uint8Array, offset: number, value: number) { bytes[offset] = value & 255; bytes[offset + 1] = (value >> 8) & 255; bytes[offset + 2] = (value >> 16) & 255; bytes[offset + 3] = (value >> 24) & 255; }
function write16(bytes: Uint8Array, offset: number, value: number) { bytes[offset] = value & 255; bytes[offset + 1] = (value >> 8) & 255; }
function resample(input: Float32Array, from: number, to: number) { if (from === to) return input; const n = Math.max(1, Math.round(input.length * to / from)); const out = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * (input.length - 1) / Math.max(1, n - 1); const a = Math.floor(p); const f = p - a; out[i] = input[a] * (1 - f) + (input[Math.min(input.length - 1, a + 1)] ?? 0) * f; } return out; }

async function ensureModel() {
  await FileSystem.makeDirectoryAsync(BASE, {intermediates: true});
  const modelInfo = await FileSystem.getInfoAsync(MODEL); const dataInfo = await FileSystem.getInfoAsync(DATA);
  if (!modelInfo.exists) await FileSystem.downloadAsync(MODEL_URL, MODEL);
  if (!dataInfo.exists) await FileSystem.downloadAsync(DATA_URL, DATA);
}

function makeWav(samples: Float32Array, sampleRate: number, channels: number) {
  const pcm = new Uint8Array(samples.length * 2); for (let i = 0; i < samples.length; i++) { const v = Math.max(-1, Math.min(1, samples[i])); write16(pcm, i * 2, v < 0 ? v * 32768 + 65536 : v * 32767); }
  const bytes = new Uint8Array(44 + pcm.length); bytes.set(new TextEncoder().encode('RIFF'), 0); write32(bytes, 4, 36 + pcm.length); bytes.set(new TextEncoder().encode('WAVE'), 8); bytes.set(new TextEncoder().encode('fmt '), 12); write32(bytes, 16, 16); write16(bytes, 20, 1); write16(bytes, 22, channels); write32(bytes, 24, sampleRate); write32(bytes, 28, sampleRate * channels * 2); write16(bytes, 32, channels * 2); write16(bytes, 34, 16); bytes.set(new TextEncoder().encode('data'), 36); write32(bytes, 40, pcm.length); bytes.set(pcm, 44); return bytes;
}

async function enhanceGtcrn(inputUri: string, outputUri: string) {
  await ensureModel(); const source = b64ToBytes(await FileSystem.readAsStringAsync(inputUri, {encoding: FileSystem.EncodingType.Base64}));
  const channels = read16(source, 22); const rate = read32(source, 24); const dataOffset = 44; const frames = Math.floor((source.length - dataOffset) / (2 * channels)); const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) { let sum = 0; for (let c = 0; c < channels; c++) { const p = dataOffset + (i * channels + c) * 2; const v = read16(source, p); sum += (v > 32767 ? v - 65536 : v) / 32768; } mono[i] = sum / channels; }
  const audio = resample(mono, rate, SR); const session = await InferenceSession.create(MODEL); const n = Math.ceil(audio.length / HOP) * HOP; const padded = new Float32Array(n); padded.set(audio); const result = new Float32Array(n); const input = new Float32Array(WIN); const overlap = new Float32Array(WIN); const window = Float32Array.from({length: WIN}, (_, i) => Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / WIN))); let conv = new Float32Array(2 * 1 * 16 * 16 * 33); let tra = new Float32Array(2 * 3 * 1 * 1 * 16); let inter = new Float32Array(2 * 1 * 33 * 16);
  for (let pos = 0; pos < n; pos += HOP) { input.copyWithin(0, HOP); input.set(padded.slice(pos, pos + HOP), WIN - HOP); const re = new Float32Array(BINS); const im = new Float32Array(BINS); for (let k = 0; k < BINS; k++) { let rr = 0; let ii = 0; for (let t = 0; t < WIN; t++) { const a = input[t] * window[t]; const phase = 2 * Math.PI * k * t / WIN; rr += a * Math.cos(phase); ii -= a * Math.sin(phase); } re[k] = rr; im[k] = ii; } const spec = new Float32Array(BINS * 2); for (let k = 0; k < BINS; k++) { spec[k * 2] = re[k]; spec[k * 2 + 1] = im[k]; }
    const out: any = await session.run({spec: new Tensor('float32', spec, [1, BINS, 1, 2]), conv_cache: new Tensor('float32', conv, [2, 1, 16, 16, 33]), tra_cache: new Tensor('float32', tra, [2, 3, 1, 1, 16]), inter_cache: new Tensor('float32', inter, [2, 1, 33, 16])}); const outputValues: any[] = Object.values(out) as any[]; const enhanced = out.enhanced_spec?.data ?? outputValues[0]?.data; if (!enhanced) throw new Error('GTCRN returned no enhanced spectrum'); conv = out.conv_cache.data; tra = out.tra_cache.data; inter = out.inter_cache.data; for (let t = 0; t < WIN; t++) { let value = 0; for (let k = 0; k < BINS; k++) { const phase = 2 * Math.PI * k * t / WIN; value += enhanced[k * 2] * Math.cos(phase) - enhanced[k * 2 + 1] * Math.sin(phase); } overlap[t] += (value / WIN) * window[t]; } result.set(overlap.slice(0, HOP), pos); overlap.copyWithin(0, HOP); overlap.fill(0, WIN - HOP); }
  const output = resample(result.slice(0, audio.length), SR, rate); const wav = makeWav(output, rate, 1); await FileSystem.writeAsStringAsync(outputUri, bytesToB64(wav), {encoding: FileSystem.EncodingType.Base64}); return outputUri;
}

export async function enhanceAudioWithFallback(inputUri: string, outputUri: string, quality: EnhancementQuality = 'balanced', remoteFallback?: (provider: string) => Promise<string>) {
  const plan = createEnhancementFallbackPlan(quality); let last: unknown;
  for (const item of plan) {
    try {
      if (item.provider === 'gtcrn' && item.location === 'device' && Platform.OS !== 'web') return await enhanceGtcrn(inputUri, outputUri);
      const deviceAdapter = createDeviceAdapter(item);
      if (deviceAdapter && Platform.OS !== 'web') return await deviceAdapter.run(inputUri, outputUri);
      if (item.location === 'remote' && remoteFallback) return await remoteFallback(item.remoteProvider || item.provider);
      throw new Error(`${item.provider} adapter unavailable for this runtime`);
    } catch (error) { last = error; }
  }
  throw last instanceof Error ? last : new Error('audio enhancement fallback exhausted');
}
