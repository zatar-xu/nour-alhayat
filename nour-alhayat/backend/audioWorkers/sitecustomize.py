"""Compatibility bridge for DeepFilterNet 0.5 with newer torchaudio.

DeepFilterNet imports the pre-2.5 ``torchaudio.backend.common`` module.  The
current torchaudio dispatcher keeps the same metadata type under
``torchaudio._backend.common``.  Installing this tiny bridge preserves the
upstream DSP code without forking the package or changing the playback API.
"""
import sys
import types

try:
    from torchaudio._backend.common import AudioMetaData
except Exception:
    AudioMetaData = None

if AudioMetaData is not None:
    backend = sys.modules.setdefault('torchaudio.backend', types.ModuleType('torchaudio.backend'))
    common = types.ModuleType('torchaudio.backend.common')
    common.AudioMetaData = AudioMetaData
    backend.common = common
    sys.modules['torchaudio.backend.common'] = common
