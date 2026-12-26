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
clone_ref chowdsp-utils https://github.com/Chowdhury-DSP/chowdsp_utils.git master
clone_ref miniaudio https://github.com/mackron/miniaudio.git master
clone_ref rnnoise https://github.com/xiph/rnnoise.git main
clone_ref soundtouch https://github.com/RPCS3/soundtouch.git master
# Pin a released KFR tree; moving main has compiler-dependent SIMD changes.
clone_ref kfr https://github.com/kfrlib/kfr.git 7.3.0
clone_ref faust https://github.com/grame-cncm/faust.git master-dev
clone_ref lsp-dsp-units https://github.com/lsp-plugins/lsp-dsp-units.git master
clone_ref lsp-common-lib https://github.com/lsp-plugins/lsp-common-lib.git master
clone_ref lsp-dsp-lib https://github.com/lsp-plugins/lsp-dsp-lib.git master

# GCC 11 rejects KFR's dependent alignas expression even when the portable
# backend is selected. The adapter only needs the scalar/generic vector API;
# keep KFR enabled and normalize its portable storage alignment to the valid
# minimum required by that backend.
KFR_VEC="$DEST/kfr/include/kfr/simd/vec.hpp"
if [[ -f "$KFR_VEC" ]]; then
  # KFR 7.3 spells this with whitespace that has changed between source
  # snapshots. Match the declaration rather than one exact formatting.
  sed -E -i 's/struct alignas\(next_poweroftwo\(sizeof\(T\)\)[[:space:]]*\*[[:space:]]*next_poweroftwo\(N\)\)[[:space:]]+portable_vec/struct alignas(16) portable_vec/' "$KFR_VEC"
  grep -Eq 'struct alignas\(16\)[[:space:]]+portable_vec' "$KFR_VEC" || {
    echo "KFR portable_vec alignment patch did not apply" >&2
    exit 1
  }
fi

printf 'NOUR_REALTIME_DSP_ROOT=%s\n' "$DEST"
printf 'NOUR_SIGNALSMITH_HEADER=%s\n' "$DEST/signalsmith-stretch/signalsmith-stretch.h"
printf 'NOUR_FFTCONVOLVER_HEADER=%s\n' "$DEST/fftconvolver/FFTConvolver.h"
