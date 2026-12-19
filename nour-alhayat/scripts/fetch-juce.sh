#!/usr/bin/env bash
set -euo pipefail

JUCE_VERSION="${JUCE_VERSION:-8.0.8}"
JUCE_SHA256="${JUCE_SHA256:-08abd711eb0345972974d589648f5c8829cb478bc513ddb34836664b0b36d152}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$ROOT/third_party/JUCE"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [[ -f "$DEST/modules/juce_core/juce_core.h" ]]; then
  echo "JUCE already present: $DEST"
  exit 0
fi

ARCHIVE="$TMP/JUCE-${JUCE_VERSION}.tar.gz"
URL="https://github.com/juce-framework/JUCE/archive/refs/tags/${JUCE_VERSION}.tar.gz"
echo "Downloading pinned JUCE ${JUCE_VERSION}"
curl --fail --location --retry 3 --silent --show-error "$URL" --output "$ARCHIVE"
if [[ -n "$JUCE_SHA256" ]]; then
  printf '%s  %s\n' "$JUCE_SHA256" "$ARCHIVE" | sha256sum --check --status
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
printf 'JUCE %s installed at %s\n' "$JUCE_VERSION" "$DEST"
