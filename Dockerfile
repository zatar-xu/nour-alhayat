# Railway deploys the monorepo from its repository root. Keep the backend's
# original Dockerfile unchanged for local/backend-context builds, while this
# root context copies the same runtime inputs from nour-alhayat/backend.
FROM gradle:8.14.3-jdk21 AS innertube-build
WORKDIR /build
COPY nour-alhayat/backend/innertube-fallback ./innertube-fallback
RUN cd innertube-fallback && gradle shadowJar --no-daemon

FROM eclipse-temurin:21-jre AS java-runtime
FROM node:22-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-pip git wget ca-certificates ffmpeg chromium \
     build-essential pkg-config autoconf automake libtool \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV HF_HOME=/opt/hf-cache
COPY nour-alhayat/backend/package.json ./
RUN npm install --omit=dev --no-audit --no-fund
RUN git clone --depth 1 https://github.com/xiph/rnnoise.git /tmp/rnnoise \
  && cd /tmp/rnnoise \
  && ./autogen.sh \
  && ./configure --disable-examples \
  && make -j2 \
  && make install \
  && ldconfig \
  && rm -rf /tmp/rnnoise \
  && apt-get purge -y --auto-remove build-essential autoconf automake libtool pkg-config \
  && rm -rf /var/lib/apt/lists/*
RUN python3 -m pip install --break-system-packages --no-cache-dir \
  "yt-dlp[default]==2026.12.12" "curl-cffi==0.17.1" "bgutil-ytdlp-pot-provider==2.0.2" "pytubefix==11.3.0" "faster-whisper==1.2.0" \
  "deepfilternet==0.5.4" "demucs==4.0.1" "onnxruntime==1.23.2" "numpy==1.26.4"
# Warm the small Arabic model into the image so the first word-sync request
# does not download a model through the Railway request path.
RUN python3 -c "from faster_whisper import WhisperModel; WhisperModel('tiny', device='cpu', compute_type='int8')"
RUN git clone --depth 1 --branch 2.0.2 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /opt/bgutil-ytdlp-pot-provider \
  && cd /opt/bgutil-ytdlp-pot-provider/server \
  && npm ci --ignore-scripts --no-audit --no-fund \
  && npm exec --package=typescript -- tsc
COPY nour-alhayat/backend/index.js .
COPY nour-alhayat/backend/last-fallback.js .
COPY nour-alhayat/backend/lyricsRuntime.js .
COPY nour-alhayat/backend/pytubefix_fallback.py .
COPY nour-alhayat/backend/yt_dlp_runner.py .
COPY nour-alhayat/backend/transcribe_whisper.py .
COPY nour-alhayat/backend/audioWorkers ./audioWorkers
COPY nour-alhayat/backend/hymnsearch ./hymnsearch
COPY nour-alhayat/backend/entrypoint.sh .
RUN chmod +x entrypoint.sh
COPY nour-alhayat/backend/.env.example .
COPY --from=java-runtime /opt/java/openjdk /opt/java/openjdk
COPY --from=innertube-build /build/innertube-fallback/build/libs/innertube-fallback-all.jar /opt/innertube-fallback.jar
ENV PORT=3000 JAVA_HOME=/opt/java/openjdk PATH="/opt/java/openjdk/bin:${PATH}" \
    HF_HOME=/opt/hf-cache \
    YTDLP_BROWSER_PROFILE=Default YTDLP_COOKIES_FROM_BROWSER=off YTDLP_COOKIES_FALLBACK=on \
    WHISPER_MODEL_SIZE=tiny WHISPER_BEAM_SIZE=1
CMD ["./entrypoint.sh"]
