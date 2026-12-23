"""Deterministic audio fixtures used by CI and worker smoke tests."""
import math
import struct
import wave
from pathlib import Path

RATE = 48_000
DURATION = 1
SAMPLES = RATE * DURATION
OUT = Path('/tmp/nour-audio-fixtures')


def write(name, values):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f'{name}.wav'
    pcm = b''.join(struct.pack('<h', max(-32768, min(32767, int(v * 32767)))) for v in values)
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pcm)
    assert path.stat().st_size == 44 + SAMPLES * 2
    return path

sine = [math.sin(2 * math.pi * 1000 * i / RATE) * 0.25 for i in range(SAMPLES)]
impulse = [1.0] + [0.0] * (SAMPLES - 1)
noise = [(((i * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff * 2 - 1) * 0.1 for i in range(SAMPLES)]
paths = [write('sine-1khz', sine), write('impulse', impulse), write('white-noise', noise)]
print('standard audio fixtures:', ', '.join(str(p) for p in paths))
