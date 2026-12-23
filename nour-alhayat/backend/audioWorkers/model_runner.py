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
parser.add_argument('--provider', required=True, choices=['rnnoise', 'deepfilternet', 'demucs', 'onnx', 'dpdfnet', 'mossformer2'])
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
        model_path = args.model or os.environ.get('ONNX_MODEL_PATH', '')
        if not model_path or not Path(model_path).is_file():
            raise RuntimeError('ONNX worker requires --model or ONNX_MODEL_PATH pointing to an .onnx file')
        subprocess.run(['python3', '/app/audioWorkers/gtcrn_infer.py', '--input', str(input_path), '--output', str(output_path), '--model', model_path], check=True)
    elif args.provider == 'dpdfnet':
        import sherpa_onnx
        with wave.open(str(input_path), 'rb') as source:
            channels = source.getnchannels(); rate = source.getframerate()
            frames = source.readframes(source.getnframes())
        pcm = np.frombuffer(frames, dtype=np.int16).reshape(-1, channels).astype(np.float32) / 32768.0
        samples = np.ascontiguousarray(pcm.mean(axis=1), dtype=np.float32)
        model_path = model or os.environ.get('DPDFNET_MODEL_PATH', '/app/audioWorkers/models/dpdfnet2_48khz_hr.onnx')
        config = sherpa_onnx.OfflineSpeechDenoiserConfig(
            model=sherpa_onnx.OfflineSpeechDenoiserModelConfig(
                dpdfnet=sherpa_onnx.OfflineSpeechDenoiserDpdfNetModelConfig(model=model_path),
                num_threads=int(os.environ.get('DPDFNET_NUM_THREADS', '1')),
                debug=False, provider='cpu'))
        if not config.validate(): raise RuntimeError('invalid DPDFNet sherpa-onnx configuration')
        result = sherpa_onnx.OfflineSpeechDenoiser(config).run(samples, rate)
        with wave.open(str(output_path), 'wb') as target:
            target.setnchannels(1); target.setsampwidth(2); target.setframerate(result.sample_rate)
            target.writeframes(np.clip(np.asarray(result.samples) * 32768.0, -32768, 32767).astype(np.int16).tobytes())
    elif args.provider == 'mossformer2':
        # ClearerVoice owns the official MossFormer2_SE_48K frontend,
        # segmentation, model acquisition and reconstruction. Keeping this
        # adapter behind the worker prevents the RN client from pretending the
        # mask-only ONNX export is a waveform model.
        from clearvoice import ClearVoice
        enhancer = ClearVoice(task='speech_enhancement', model_names=['MossFormer2_SE_48K'])
        output_wav = enhancer(input_path=str(input_path), online_write=False)
        enhancer.write(output_wav, output_path=str(output_path))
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
