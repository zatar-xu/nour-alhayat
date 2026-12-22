FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg git wget build-essential pkg-config autoconf automake libtool ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY nour-alhayat/backend/audioWorkers ./audioWorkers
RUN git clone --depth 1 https://github.com/xiph/rnnoise.git /tmp/rnnoise \
    && cd /tmp/rnnoise && ./autogen.sh && ./configure --disable-examples \
    && make -j2 && make install && ldconfig && rm -rf /tmp/rnnoise
RUN python3 -m pip install --no-cache-dir \
    "torch==2.5.1" "torchaudio==2.5.1" \
    "deepfilternet==0.5.4" "demucs==4.0.1" "onnxruntime==1.23.2" "numpy==1.26.4" soundfile
# Cache the Demucs checkpoint in the image.  A first-request download can
# exceed Railway's HTTP proxy timeout and is not part of request processing.
RUN python3 -c "from demucs.pretrained import get_model; get_model('htdemucs')"
ENV PORT=3001 AUDIO_WORKER_TMP=/tmp/nour-audio-worker PYTHONPATH=/app/audioWorkers
EXPOSE 3001
CMD ["python3", "audioWorkers/worker_server.py"]
