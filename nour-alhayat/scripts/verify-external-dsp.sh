#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MANIFEST="$ROOT/native/audio-core/external-dsp-manifest.json"
python3 - "$MANIFEST" <<'PY'
import json, pathlib, subprocess, sys
manifest = json.load(open(sys.argv[1]))
for item in manifest['providers']:
    name, url, ref = item['id'], item['url'], item['ref']
    output = subprocess.check_output(['git', 'ls-remote', url, ref], text=True).strip()
    if not output:
        raise SystemExit(f'{name}: remote ref {ref} was not found')
    actual = output.split()[0]
    if len(ref) == 40 and actual != ref:
        raise SystemExit(f'{name}: expected {ref}, got {actual}')
    print(f'verified {name} ({ref} -> {actual})')
PY
