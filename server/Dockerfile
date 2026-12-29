FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates \
  && python3 -m venv /opt/speech && /opt/speech/bin/pip install --no-cache-dir faster-whisper \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY dist/server.mjs dist/
COPY assets assets
ENV BB_DATA_DIR=/data BB_HOST=0.0.0.0 BB_WHISPER_PYTHON=/opt/speech/bin/python3 HF_HOME=/data/models
RUN mkdir /data && chown node /data
VOLUME /data
EXPOSE 8787
USER node
CMD ["node", "dist/server.mjs"]
