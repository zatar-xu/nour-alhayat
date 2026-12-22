#!/bin/sh
set -eu

if [ -n "${YTDLP_COOKIES_B64:-}" ]; then
  # A malformed/line-wrapped secret must not prevent the HTTP API from booting.
  if printf '%s' "$YTDLP_COOKIES_B64" | base64 -d > /tmp/youtube-cookies.txt 2>/tmp/cookies-decode.error; then
    export YTDLP_COOKIES_FILE=/tmp/youtube-cookies.txt
  else
    rm -f /tmp/youtube-cookies.txt
    echo 'warning: YTDLP_COOKIES_B64 could not be decoded; starting without cookies' >&2
  fi
fi

export AUDIO_MODEL_STATUS_FILE="${AUDIO_MODEL_STATUS_FILE:-${MEDIA_CACHE_DIR:-${RAILWAY_VOLUME_MOUNT_PATH:-/app/cache}}/models-status.json}"

if [ "${START_AUXILIARY_SERVICES:-false}" = "true" ]; then
  node /opt/bgutil-ytdlp-pot-provider/server/build/main.js --host 127.0.0.1 --port 4416 &
  java -jar /opt/innertube-fallback.jar &
fi
if [ "${AUDIO_MODEL_WARMUP:-false}" = "true" ]; then
  # Opt-in so model downloads never starve the API during a cold deployment.
  python3 audioWorkers/model_warmup.py >/tmp/audio-model-warmup.log 2>&1 &
fi
exec node index.js
