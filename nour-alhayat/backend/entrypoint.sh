#!/bin/sh
set -eu

if [ -n "${YTDLP_COOKIES_B64:-}" ]; then
  printf '%s' "$YTDLP_COOKIES_B64" | base64 -d > /tmp/youtube-cookies.txt
  export YTDLP_COOKIES_FILE=/tmp/youtube-cookies.txt
fi

node /opt/bgutil-ytdlp-pot-provider/server/build/main.js --host 127.0.0.1 --port 4416 &
java -jar /opt/innertube-fallback.jar &
exec node index.js
