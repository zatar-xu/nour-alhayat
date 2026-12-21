#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="${1:-${RUNNER_TEMP:-/tmp}/nour-realtime-dsp}"
mkdir -p "$DEST"

clone_ref() {
  local name="$1" url="$2" ref="$3"
  if [[ ! -d "$DEST/$name/.git" ]]; then
    git clone --depth 1 --filter=blob:none --branch "$ref" "$url" "$DEST/$name"
  fi
}

clone_ref signalsmith-stretch https://github.com/Signalsmith-Audio/signalsmith-stretch.git main
clone_ref signalsmith-linear https://github.com/Signalsmith-Audio/linear.git main
clone_ref fftconvolver https://github.com/HiFi-LoFi/FFTConvolver.git non-uniform
clone_ref daisysp https://github.com/daisyaudio/DaisySP.git master

printf 'NOUR_REALTIME_DSP_ROOT=%s\n' "$DEST"
printf 'NOUR_SIGNALSMITH_HEADER=%s\n' "$DEST/signalsmith-stretch/signalsmith-stretch.h"
printf 'NOUR_FFTCONVOLVER_HEADER=%s\n' "$DEST/fftconvolver/FFTConvolver.h"
