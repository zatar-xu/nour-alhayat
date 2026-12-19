#!/usr/bin/env python3
"""Local, keyless Arabic transcription using faster-whisper."""
import json
import os
import sys

from faster_whisper import WhisperModel


def main() -> int:
    if len(sys.argv) != 2:
        return 2
    model_size = os.getenv('WHISPER_MODEL_SIZE', 'base')
    compute_type = os.getenv('WHISPER_COMPUTE_TYPE', 'int8')
    model = WhisperModel(model_size, device='cpu', compute_type=compute_type)
    segments, _ = model.transcribe(sys.argv[1], language='ar', beam_size=3, vad_filter=True, condition_on_previous_text=False)
    lines = []
    for segment in segments:
        text = segment.text.strip()
        if text:
            lines.append({'text': text, 'startMs': round(segment.start * 1000), 'endMs': round(segment.end * 1000)})
    print(json.dumps({'source': 'whisper-local', 'synced': True, 'wordSynced': False, 'instrumental': False, 'lines': lines, 'plainLyrics': '\n'.join(item['text'] for item in lines)}, ensure_ascii=False))
    return 0


raise SystemExit(main())
