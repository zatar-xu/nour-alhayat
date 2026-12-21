import argparse
import shutil
import subprocess
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--provider', required=True, choices=['deepfilternet', 'demucs'])
parser.add_argument('--input', required=True)
parser.add_argument('--output', required=True)
parser.add_argument('--model', default='')
args = parser.parse_args()
input_path = Path(args.input)
output_path = Path(args.output)
output_path.parent.mkdir(parents=True, exist_ok=True)

with tempfile.TemporaryDirectory(prefix=f'{args.provider}-') as temp:
    if args.provider == 'deepfilternet':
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
