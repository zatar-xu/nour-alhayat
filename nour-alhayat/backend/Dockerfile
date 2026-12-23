FROM gradle:8.14.3-jdk21 AS innertube-build

WORKDIR /build
COPY innertube-fallback ./innertube-fallback
RUN cd innertube-fallback && gradle shadowJar --no-daemon

FROM eclipse-temurin:21-jre AS java-runtime

FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-pip git ca-certificates ffmpeg chromium \
     build-essential pkg-config \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

RUN python3 -m pip install --break-system-packages --no-cache-dir "yt-dlp[default]" curl-cffi bgutil-ytdlp-pot-provider pytubefix "faster-whisper>=1.1,<2" deepfilternet demucs onnxruntime sherpa-onnx clearvoice numpy "git+https://github.com/Sincromisor/RNNoisePy.git@7fc5756635946f6a337c6ebaf24aaf0e8fd79772"
RUN mkdir -p /app/audioWorkers/models && python3 - <<'PY'
import urllib.request
urllib.request.urlretrieve(
    'https://github.com/k2-fsa/sherpa-onnx/releases/download/speech-enhancement-models/dpdfnet2_48khz_hr.onnx',
    '/app/audioWorkers/models/dpdfnet2_48khz_hr.onnx',
)
PY
RUN git clone --depth 1 --branch 2.0.2 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /opt/bgutil-ytdlp-pot-provider \
  && cd /opt/bgutil-ytdlp-pot-provider/server \
  && npm ci --ignore-scripts --no-audit --no-fund \
  && npm exec --package=typescript -- tsc

COPY index.js .
COPY last-fallback.js .
COPY lyricsRuntime.js .
COPY pytubefix_fallback.py .
COPY yt_dlp_runner.py .
COPY transcribe_whisper.py .
COPY audioWorkers ./audioWorkers
COPY hymnsearch ./hymnsearch
COPY entrypoint.sh .
RUN chmod +x entrypoint.sh
COPY .env.example .
COPY --from=java-runtime /opt/java/openjdk /opt/java/openjdk
COPY --from=innertube-build /build/innertube-fallback/build/libs/innertube-fallback-all.jar /opt/innertube-fallback.jar

ENV PORT=3000
ENV JAVA_HOME=/opt/java/openjdk
ENV PATH="/opt/java/openjdk/bin:${PATH}"
ENV YTDLP_BROWSER_PROFILE=Default
ENV YTDLP_COOKIES_FROM_BROWSER=off
ENV YTDLP_COOKIES_FALLBACK=on
CMD ["./entrypoint.sh"]
