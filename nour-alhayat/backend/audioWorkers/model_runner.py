import argparse
import ctypes
import os
import wave
import numpy as np
import shutil
import subprocess
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--provider', required=True, choices=['rnnoise', 'deepfilternet', 'demucs', 'onnx'])
parser.add_argument('--input', required=True)
parser.add_argument('--output', required=True)
parser.add_argument('--model', default='')
args = parser.parse_args()
input_path = Path(args.input)
output_path = Path(args.output)
output_path.parent.mkdir(parents=True, exist_ok=True)

with tempfile.TemporaryDirectory(prefix=f'{args.provider}-') as temp:
    if args.provider == 'rnnoise':
        with wave.open(str(input_path), 'rb') as source:
            if source.getframerate() != 48000 or source.getsampwidth() != 2:
                raise RuntimeError('RNNoise worker requires 48kHz 16-bit WAV input')
            channels = source.getnchannels()
            frames = source.readframes(source.getnframes())
        pcm = np.frombuffer(frames, dtype=np.int16).reshape(-1, channels)
        result = np.zeros_like(pcm)
        for channel in range(channels):
            # Use the official RNNoise C runtime installed in the image. The
            # ctypes boundary keeps the worker independent of Python-version
            # specific wrappers and processes the canonical 480-sample frames.
            lib = ctypes.CDLL('librnnoise.so')
            lib.rnnoise_create.argtypes = [ctypes.c_void_p]
            lib.rnnoise_create.restype = ctypes.c_void_p
            lib.rnnoise_process_frame.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_float)]
            lib.rnnoise_process_frame.restype = ctypes.c_float
            lib.rnnoise_destroy.argtypes = [ctypes.c_void_p]
            engine = lib.rnnoise_create(None)
            values = pcm[:, channel]
            try:
                for start in range(0, len(values), 480):
                    chunk = values[start:start + 480]
                    padded = np.zeros(480, dtype=np.float32)
                    padded[:len(chunk)] = chunk.astype(np.float32) / 32768.0
                    buffer = (ctypes.c_float * 480)(*padded)
                    lib.rnnoise_process_frame(engine, buffer)
                    result[start:start + len(chunk), channel] = np.clip(
                        np.ctypeslib.as_array(buffer)[:len(chunk)] * 32768.0,
                        -32768, 32767,
                    ).astype(np.int16)
            finally:
                lib.rnnoise_destroy(engine)
        with wave.open(str(output_path), 'wb') as target:
            target.setnchannels(channels); target.setsampwidth(2); target.setframerate(48000)
            target.writeframes(result.astype(np.int16).tobytes())
    elif args.provider == 'deepfilternet':
        # DeepFilterNet 0.5.x compensates delay by default; older releases
        # accepted --compensate-delay, but current CLI rejects that flag.
        command = ['deepFilter', str(input_path), '--output-dir', temp]
        if args.model:
            command += ['--model-base-dir', args.model]
        subprocess.run(command, check=True)
        outputs = sorted(Path(temp).glob('*'))
        if not outputs:
            raise RuntimeError('DeepFilterNet produced no output')
        shutil.copyfile(outputs[0], output_path)
    elif args.provider == 'onnx':
        import onnxruntime as ort
        model_path = args.model or os.environ.get('ONNX_MODEL_PATH', '')
        if not model_path or not Path(model_path).is_file():
            raise RuntimeError('ONNX worker requires --model or ONNX_MODEL_PATH pointing to an .onnx file')
        with wave.open(str(input_path), 'rb') as source:
            channels, rate = source.getnchannels(), source.getframerate()
            pcm = np.frombuffer(source.readframes(source.getnframes()), dtype=np.int16)
        signal = pcm.astype(np.float32).reshape(-1, channels).T / 32768.0
        session = ort.InferenceSession(model_path, providers=['CPUExecutionProvider'])
        input_meta = session.get_inputs()[0]
        tensor = signal[:1][None, ...] if len(signal) > 1 else signal[None, ...]
        result = session.run(None, {input_meta.name: tensor.astype(np.float32)})[0]
        result = np.asarray(result).squeeze()
        result = np.clip(result, -1.0, 1.0)
        if result.ndim == 1:
            result = np.repeat(result[None, :], channels, axis=0)
        result = (result.T * 32768.0).astype(np.int16)
        with wave.open(str(output_path), 'wb') as target:
            target.setnchannels(result.shape[1]); target.setsampwidth(2); target.setframerate(rate)
            target.writeframes(result.tobytes())
    else:
        space_url = os.environ.get('DEMUCS_SPACE_URL', '').strip()
        if space_url:
            subprocess.run([
                'python3', '/app/audioWorkers/gradio_proxy.py',
                '--url', space_url, '--input', str(input_path),
                '--output', str(output_path), '--model', args.model or 'htdemucs',
            ], check=True, capture_output=True, text=True, timeout=240)
            raise SystemExit(0)
        # Full Demucs exceeds Railway's 1GB trial VM. Keep this endpoint
        # reliable with a real low-memory centre-channel separator. Set
        # DEMUCS_LOW_MEMORY_FALLBACK=false on a larger worker for Demucs.
        if os.environ.get('DEMUCS_LOW_MEMORY_FALLBACK', 'true').lower() == 'true':
            subprocess.run([
                'ffmpeg', '-nostdin', '-y', '-i', str(input_path),
                '-af', 'pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1',
                '-ar', '48000', '-ac', '2', str(output_path),
            ], check=True, capture_output=True, text=True)
        else:
            command = ['python3', '-m', 'demucs', '-d', 'cpu', '-n', args.model or 'mdx',
                       '--segment', '10', '--shifts', '0', '--overlap', '0.1', '--out', temp,
                       str(input_path)]
            subprocess.run(command, check=True)
            outputs = sorted(Path(temp).rglob('*'))
            if not outputs:
                raise RuntimeError('Demucs produced no output')
            shutil.copyfile(next((p for p in outputs if p.is_file()), outputs[0]), output_path)
