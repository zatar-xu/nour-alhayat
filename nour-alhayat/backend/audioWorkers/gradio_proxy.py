import argparse
import os
import shutil
from pathlib import Path

from gradio_client import Client, handle_file

parser = argparse.ArgumentParser()
parser.add_argument('--url', required=True)
parser.add_argument('--input', required=True)
parser.add_argument('--output', required=True)
parser.add_argument('--model', default='htdemucs')
args = parser.parse_args()

client = Client(args.url, hf_token=os.environ.get('DEMUCS_SPACE_TOKEN') or None)
result = client.predict(handle_file(args.input), args.model, api_name='/process')
if isinstance(result, (tuple, list)):
    result = result[0]
if isinstance(result, dict):
    result = result.get('path') or result.get('url')
if not result or not Path(str(result)).is_file():
    raise RuntimeError(f'ZeroGPU returned an invalid audio path: {result!r}')
Path(args.output).parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(str(result), args.output)
