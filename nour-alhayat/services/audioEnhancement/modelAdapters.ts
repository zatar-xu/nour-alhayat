import {Platform} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import {InferenceSession, Tensor} from 'onnxruntime-react-native';
import type {EnhancementPlan, EnhancementProvider} from './fallbackRouter';

/**
 * A model adapter is deliberately small: it owns model acquisition and the
 * model-specific execution contract, while fallback orchestration remains in
 * deviceEnhancer.ts.  Adapters must either return a real output file or throw;
 * they must never return the input file as a fake enhancement.
 */
export interface EnhancementAdapter {
  readonly provider: Exclude<EnhancementProvider, 'remote'>;
  readonly location: 'device' | 'remote';
  run(inputUri: string, outputUri: string): Promise<string>;
}

const CACHE_DIR = `${FileSystem.documentDirectory ?? ''}audio-models/`;

function bytesToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63]
      + (i + 1 < bytes.length ? chars[(n >> 6) & 63] : '=')
      + (i + 2 < bytes.length ? chars[n & 63] : '=');
  }
  return out;
}

export function decodeBase64(value: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, ''); let buffer = 0; let bits = 0; const out: number[] = [];
  for (const char of clean) { if (char === '=') break; buffer = (buffer << 6) | chars.indexOf(char); bits += 6; if (bits >= 8) { bits -= 8; out.push((buffer >> bits) & 255); } }
  return Uint8Array.from(out);
}

function write16(bytes: Uint8Array, offset: number, value: number) {
  bytes[offset] = value & 255;
  bytes[offset + 1] = (value >> 8) & 255;
}

function write32(bytes: Uint8Array, offset: number, value: number) {
  bytes[offset] = value & 255;
  bytes[offset + 1] = (value >> 8) & 255;
  bytes[offset + 2] = (value >> 16) & 255;
  bytes[offset + 3] = (value >> 24) & 255;
}

function wavFromMono(samples: Float32Array, sampleRate: number): Uint8Array {
  const pcm = new Uint8Array(samples.length * 2);
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    write16(pcm, i * 2, value < 0 ? value * 32768 + 65536 : value * 32767);
  }
  const out = new Uint8Array(44 + pcm.length);
  out.set(new TextEncoder().encode('RIFF'), 0);
  write32(out, 4, 36 + pcm.length);
  out.set(new TextEncoder().encode('WAVEfmt '), 8);
  write32(out, 16, 16); write16(out, 20, 1); write16(out, 22, 1);
  write32(out, 24, sampleRate); write32(out, 28, sampleRate * 2);
  write16(out, 32, 2); write16(out, 34, 16);
  out.set(new TextEncoder().encode('data'), 36); write32(out, 40, pcm.length); out.set(pcm, 44);
  return out;
}

async function ensureDownloaded(url: string, filename: string): Promise<string> {
  await FileSystem.makeDirectoryAsync(CACHE_DIR, {intermediates: true});
  const target = `${CACHE_DIR}${filename}`;
  const info = await FileSystem.getInfoAsync(target);
  if (!info.exists) await FileSystem.downloadAsync(url, target);
  return target;
}

type Wav = {samples: Float32Array; sampleRate: number};

function readWav(bytes: Uint8Array): Wav {
  if (new TextDecoder().decode(bytes.slice(0, 4)) !== 'RIFF' || new TextDecoder().decode(bytes.slice(8, 12)) !== 'WAVE') {
    throw new Error('enhancement adapter accepts PCM WAV input only');
  }
  const channels = bytes[22] | (bytes[23] << 8);
  const rate = (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16) | (bytes[27] << 24)) >>> 0;
  const bits = bytes[34] | (bytes[35] << 8);
  if (bits !== 16 || (channels !== 1 && channels !== 2)) throw new Error('enhancement adapter requires 16-bit mono/stereo WAV');
  let data = 44;
  while (data + 8 <= bytes.length && new TextDecoder().decode(bytes.slice(data, data + 4)) !== 'data') data += 8 + ((bytes[data + 4] ?? 0) | ((bytes[data + 5] ?? 0) << 8) | ((bytes[data + 6] ?? 0) << 16) | ((bytes[data + 7] ?? 0) << 24));
  if (data + 8 > bytes.length) throw new Error('WAV data chunk missing');
  const length = Math.min((bytes[data + 4] | (bytes[data + 5] << 8) | (bytes[data + 6] << 16) | (bytes[data + 7] << 24)) >>> 0, bytes.length - data - 8);
  const frames = Math.floor(length / (channels * 2));
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    let sum = 0;
    for (let c = 0; c < channels; c += 1) {
      const p = data + 8 + (i * channels + c) * 2;
      const value = bytes[p] | (bytes[p + 1] << 8);
      sum += (value > 32767 ? value - 65536 : value) / 32768;
    }
    samples[i] = sum / channels;
  }
  return {samples, sampleRate: rate};
}

/**
 * Generic waveform ONNX adapter. It intentionally accepts only the simple
 * one-input/one-output waveform graph. DPDFNet and MossFormer2 exports that
 * require recurrent state or an STFT frontend are rejected explicitly and are
 * then handled by the next fallback adapter, rather than being misprocessed.
 */
class WaveformOnnxAdapter implements EnhancementAdapter {
  readonly location = 'device' as const;
  constructor(
    readonly provider: 'dpdfnet' | 'mossformer2',
    private readonly url: string,
    private readonly filename: string,
  ) {}

  async run(inputUri: string, outputUri: string): Promise<string> {
    if (Platform.OS === 'web') throw new Error(`${this.provider} device adapter requires native ONNX Runtime`);
    const model = await ensureDownloaded(this.url, this.filename);
    const source = FileSystem.readAsStringAsync(inputUri, {encoding: FileSystem.EncodingType.Base64});
    const [session, encoded] = await Promise.all([InferenceSession.create(model), source]);
    const wav = readWav(decodeBase64(encoded));
    if (session.inputNames.length !== 1 || session.outputNames.length !== 1) {
      throw new Error(`${this.provider} ONNX graph needs a streaming/STFT adapter (${session.inputNames.length} inputs, ${session.outputNames.length} outputs)`);
    }
    const inputName = session.inputNames[0];
    const input = new Tensor('float32', wav.samples, [1, wav.samples.length]);
    const output: any = await session.run({[inputName]: input});
    const value = output[session.outputNames[0]]?.data;
    if (!(value instanceof Float32Array) || value.length === 0) throw new Error(`${this.provider} returned no waveform output`);
    const samples = new Float32Array(value as Float32Array);
    await FileSystem.writeAsStringAsync(outputUri, bytesToBase64(wavFromMono(samples, wav.sampleRate)), {encoding: FileSystem.EncodingType.Base64});
    return outputUri;
  }
}

export function createDeviceAdapter(plan: EnhancementPlan): EnhancementAdapter | null {
  if (plan.location !== 'device' || (plan.provider !== 'dpdfnet' && plan.provider !== 'mossformer2')) return null;
  if (!plan.modelUrl) throw new Error(`${plan.provider} adapter has no model URL`);
  return new WaveformOnnxAdapter(plan.provider, plan.modelUrl, `${plan.provider}.onnx`);
}

