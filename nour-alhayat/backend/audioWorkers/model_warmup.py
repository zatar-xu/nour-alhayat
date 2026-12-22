"""Best-effort model/runtime warmup for the Railway worker container.

The API starts immediately; this process downloads model weights into the
configured cache and writes machine-readable status for observability.
"""
import ctypes
import json
import os
import time
from pathlib import Path

status_path = Path(os.environ.get('AUDIO_MODEL_STATUS_FILE', '/app/cache/models-status.json'))
status_path.parent.mkdir(parents=True, exist_ok=True)
status = {'startedAt': time.time(), 'providers': {}}

def record(name, fn):
    try:
        result = fn()
        status['providers'][name] = {'verified': True, 'detail': result or 'ready'}
    except Exception as exc:  # noqa: BLE001 - status must survive provider failure
        status['providers'][name] = {'verified': False, 'error': str(exc)}
    status['updatedAt'] = time.time()
    status_path.write_text(json.dumps(status, ensure_ascii=False), encoding='utf-8')

record('rnnoise', lambda: (ctypes.CDLL('librnnoise.so'), 'official C runtime')[1])
record('onnxruntime', lambda: (__import__('onnxruntime').__version__))

def warm_deepfilter():
    from df.enhance import init_df
    init_df()
    return 'DeepFilterNet weights loaded'

def warm_demucs():
    from demucs import pretrained
    model = pretrained.get_model(os.environ.get('DEMUCS_MODEL', 'htdemucs'))
    return f'Demucs weights loaded: {getattr(model, "name", "htdemucs")}'

record('deepfilternet', warm_deepfilter)
record('demucs', warm_demucs)
status['finishedAt'] = time.time()
status['complete'] = all(item.get('verified') for item in status['providers'].values())
status_path.write_text(json.dumps(status, ensure_ascii=False), encoding='utf-8')
