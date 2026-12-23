"""Streaming GTCRN ONNX speech enhancement adapter (16 kHz mono model)."""
import argparse
import wave
from pathlib import Path
import numpy as np
import onnxruntime as ort
SR = 16000; HOP = 256; WIN = 512; BINS = 257
class GTCRN:
    def __init__(self, path):
        self.session = ort.InferenceSession(str(path), providers=['CPUExecutionProvider'])
        self.conv = np.zeros((2, 1, 16, 16, 33), np.float32)
        self.tra = np.zeros((2, 3, 1, 1, 16), np.float32)
        self.inter = np.zeros((2, 1, 33, 16), np.float32)
        n = np.arange(WIN, dtype=np.float32)
        self.window = np.sqrt(0.5 - 0.5 * np.cos(2 * np.pi * n / WIN)).astype(np.float32)
        self.input = np.zeros(WIN, np.float32); self.output = np.zeros(WIN, np.float32)
    def process(self, audio):
        n = int(np.ceil(len(audio) / HOP)) * HOP
        padded = np.pad(audio, (0, n-len(audio))).astype(np.float32); result = np.zeros(n, np.float32)
        for pos in range(0, n, HOP):
            self.input[:-HOP] = self.input[HOP:]; self.input[-HOP:] = padded[pos:pos+HOP]
            spectrum = np.fft.rfft(self.input * self.window, n=WIN).astype(np.complex64)
            spec = np.stack((spectrum.real, spectrum.imag), axis=-1).reshape(1, BINS, 1, 2).astype(np.float32)
            out = self.session.run(None, {'spec': spec, 'conv_cache': self.conv, 'tra_cache': self.tra, 'inter_cache': self.inter})
            enhanced = out[0][0, :, 0, 0] + 1j * out[0][0, :, 0, 1]
            self.conv, self.tra, self.inter = out[1], out[2], out[3]
            self.output += np.fft.irfft(enhanced, n=WIN).astype(np.float32) * self.window
            result[pos:pos+HOP] = self.output[:HOP]; self.output[:-HOP] = self.output[HOP:]; self.output[-HOP:] = 0
        return result[:len(audio)]
def resample(values, source_rate, target_rate):
    if source_rate == target_rate: return values.astype(np.float32)
    target_len = max(1, round(len(values) * target_rate / source_rate))
    return np.interp(np.linspace(0, len(values)-1, target_len), np.arange(len(values)), values).astype(np.float32)
p = argparse.ArgumentParser(); p.add_argument('--input', required=True); p.add_argument('--output', required=True); p.add_argument('--model', required=True); args = p.parse_args()
with wave.open(args.input, 'rb') as source:
    channels, rate = source.getnchannels(), source.getframerate(); pcm = np.frombuffer(source.readframes(source.getnframes()), dtype=np.int16).reshape(-1, channels)
mono = pcm.astype(np.float32).mean(axis=1) / 32768.0
clean = resample(GTCRN(args.model).process(resample(mono, rate, SR)), SR, rate); clean = np.clip(clean, -1, 1)
out = np.repeat((clean * 32767).astype(np.int16)[:, None], channels, axis=1)
with wave.open(args.output, 'wb') as target:
    target.setnchannels(channels); target.setsampwidth(2); target.setframerate(rate); target.writeframes(out.tobytes())
