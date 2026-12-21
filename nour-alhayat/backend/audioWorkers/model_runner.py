import argparse
import wave
import numpy as np
import shutil
import subprocess
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--provider', required=True, choices=['rnnoise', 'deepfilternet', 'demucs'])
parser.add_argument('--input', required=True)
parser.add_argument('--output', required=True)
parser.add_argument('--model', default='')
args = parser.parse_args()
input_path = Path(args.input)
output_path = Path(args.output)
output_path.parent.mkdir(parents=True, exist_ok=True)

with tempfile.TemporaryDirectory(prefix=f'{args.provider}-') as temp:
    if args.provider == 'rnnoise':
        from rnnoisepy import RNNoise
        with wave.open(str(input_path), 'rb') as source:
            if source.getframerate() != 48000 or source.getsampwidth() != 2:
                raise RuntimeError('RNNoise worker requires 48kHz 16-bit WAV input')
            channels = source.getnchannels()
            frames = source.readframes(source.getnframes())
        pcm = np.frombuffer(frames, dtype=np.int16).reshape(-1, channels)
        engine = RNNoise()
        result = np.zeros_like(pcm)
        for channel in range(channels):
            values = pcm[:, channel]
            for start in range(0, len(values), 480):
                chunk = values[start:start + 480]
                if len(chunk) < 480:
                    padded = np.pad(chunk, (0, 480 - len(chunk)))
                    denoised, _ = engine.process_frame(padded)
                    result[start:, channel] = denoised[:len(chunk)]
                else:
                    denoised, _ = engine.process_frame(chunk)
                    result[start:start + 480, channel] = denoised
        with wave.open(str(output_path), 'wb') as target:
            target.setnchannels(channels); target.setsampwidth(2); target.setframerate(48000)
            target.writeframes(result.astype(np.int16).tobytes())
    elif args.provider == 'deepfilternet':
        command = ['deepFilter', str(input_path), '--output-dir', temp, '--compensate-delay']
        if args.model:
            command += ['--model-base-dir', args.model]
        subprocess.run(command, check=True)
        outputs = sorted(Path(temp).glob('*'))
        if not outputs:
            raise RuntimeError('DeepFilterNet produced no output')
        shutil.copyfile(outputs[0], output_path)
    else:
        command = ['python3', '-m', 'demucs', '-d', 'cpu', '--out', temp]
        if args.model:
            command += ['-n', args.model]
        command.append(str(input_path))
        subprocess.run(command, check=True)
        outputs = sorted(Path(temp).rglob('*'))
        if not outputs:
            raise RuntimeError('Demucs produced no output')
        shutil.copyfile(next((p for p in outputs if p.is_file()), outputs[0]), output_path)
