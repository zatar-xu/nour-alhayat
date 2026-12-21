#!/usr/bin/env bash
set -euo pipefail

JUCE_VERSION="${JUCE_VERSION:-8.0.8}"
JUCE_SHA256="${JUCE_SHA256:-08abd711eb0345972974d589648f5c8829cb478bc513ddb34836664b0b36d152}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$ROOT/third_party/JUCE"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

patch_android_jni_loader() {
  python3 - "$DEST/modules/juce_core/native/juce_Threads_android.cpp" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
text = path.read_text()
unused_marker = 'static void JNICALL juce_JavainitialiseJUCE'
unused_start = text.find(unused_marker)
if unused_start >= 0:
    unused_end = text.find('//==============================================================================', unused_start)
    if unused_end < 0:
        raise SystemExit(f'JUCE initialise helper terminator not found in {path}')
    text = text[:unused_start] + text[unused_end:]

start_marker = 'extern "C" jint JNIEXPORT JNI_OnLoad (JavaVM* vm, void*)'
start = text.find(start_marker)
if start < 0:
    path.write_text(text)
    print(f'JUCE Android JNI loader already patched: {path}')
    raise SystemExit(0)

end = text.find('//==============================================================================', start)
if end < 0:
    raise SystemExit(f'JUCE JNI loader terminator not found in {path}')

path.write_text(text[:start] + text[end:])
print(f'Patched duplicate JUCE Android JNI loader: {path}')
PY
}

if [[ -f "$DEST/modules/juce_core/juce_core.h" ]]; then
  echo "JUCE already present: $DEST"
  patch_android_jni_loader
  exit 0
fi

ARCHIVE="$TMP/JUCE-${JUCE_VERSION}.tar.gz"
URL="https://github.com/juce-framework/JUCE/archive/refs/tags/${JUCE_VERSION}.tar.gz"
echo "Downloading pinned JUCE ${JUCE_VERSION}"
curl --fail --location --retry 3 --silent --show-error "$URL" --output "$ARCHIVE"
if [[ -n "$JUCE_SHA256" ]]; then
  if command -v sha256sum >/dev/null 2>&1; then
    printf '%s  %s\n' "$JUCE_SHA256" "$ARCHIVE" | sha256sum --check --status
  elif command -v shasum >/dev/null 2>&1; then
    ACTUAL_SHA256="$(shasum -a 256 "$ARCHIVE" | awk '{print $1}')"
    [[ "$ACTUAL_SHA256" == "$JUCE_SHA256" ]] || {
      echo "JUCE SHA256 mismatch: expected $JUCE_SHA256, got $ACTUAL_SHA256" >&2
      exit 1
    }
  else
    echo 'Neither sha256sum nor shasum is available for JUCE verification' >&2
    exit 1
  fi
fi
mkdir -p "$TMP/unpack"
tar -xzf "$ARCHIVE" -C "$TMP/unpack"
EXTRACTED="$TMP/unpack/JUCE-${JUCE_VERSION}"
[[ -f "$EXTRACTED/modules/juce_core/juce_core.h" ]]
python3 - "$DEST" "$EXTRACTED" <<'PY'
import shutil, sys
from pathlib import Path
dest, source = map(Path, sys.argv[1:])
if dest.exists():
    shutil.rmtree(dest)
shutil.copytree(source, dest)
PY
patch_android_jni_loader
printf 'JUCE %s installed at %s\n' "$JUCE_VERSION" "$DEST"
