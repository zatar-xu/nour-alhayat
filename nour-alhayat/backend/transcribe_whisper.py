#!/usr/bin/env python3
"""Local, keyless Arabic transcription using faster-whisper."""
import json
import os
import sys

from faster_whisper import WhisperModel


def main() -> int:
    if len(sys.argv) != 2:
        return 2
    # Tiny is the Railway-safe default; operators can opt into base/small via
    # WHISPER_MODEL_SIZE when more CPU/RAM is available.
    model_size = os.getenv('WHISPER_MODEL_SIZE', 'tiny')
    compute_type = os.getenv('WHISPER_COMPUTE_TYPE', 'int8')
    model = WhisperModel(
        model_size, device='cpu', compute_type=compute_type,
        cpu_threads=int(os.getenv('WHISPER_CPU_THREADS', '2')),
        num_workers=1,
    )
    segments, _ = model.transcribe(
        sys.argv[1], language='ar', beam_size=int(os.getenv('WHISPER_BEAM_SIZE', '1')), vad_filter=True,
        condition_on_previous_text=False, word_timestamps=True,
    )
    lines = []
    for segment in segments:
        text = segment.text.strip()
        if text:
            words = []
            for word in (segment.words or []):
                word_text = (word.word or '').strip()
                if word_text and word.start is not None and word.end is not None:
                    words.append({'text': word_text, 'startMs': round(word.start * 1000), 'endMs': round(word.end * 1000)})
            lines.append({
                'text': text, 'startMs': round(segment.start * 1000),
                'endMs': round(segment.end * 1000), 'words': words or None,
            })
    has_words = any(item.get('words') for item in lines)
    print(json.dumps({'source': 'whisper-local', 'synced': True, 'wordSynced': has_words, 'instrumental': False, 'lines': lines, 'plainLyrics': '\n'.join(item['text'] for item in lines)}, ensure_ascii=False))
    return 0


raise SystemExit(main())
