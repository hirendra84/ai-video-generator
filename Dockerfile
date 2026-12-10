# AI Video Generator — code-based animated explainer reels.
# Contains both engines: ToonKit (Python/Cairo) and Remotion (Node.js).
#
# Build:  docker build -t ai-video-generator .
# Check:  docker run --rm ai-video-generator
# Demo:   docker run --rm -v "$PWD/out:/app/out" ai-video-generator \
#           sh -c "cd toonkit/examples && python3 demo_film.py all --out /app/out/demo.mp4"
# Voice:  docker run --rm -e GEMINI_API_KEY -v "$PWD/out:/app/out" \
#           ai-video-generator python3 tools/gemini_tts.py \
#           scripts-examples/script-train-late.md --out /app/out/voice.wav

FROM python:3.12-slim

# Node.js 20 (for the Remotion engine), copied from the official image.
COPY --from=node:20-slim /usr/local/bin/node /usr/local/bin/node
COPY --from=node:20-slim /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

# System libraries: FFmpeg (encode/mix), Cairo + Pango (ToonKit drawing
# and text), fonts (Latin + Devanagari for subtitle pills).
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg \
      libcairo2 \
      libpango-1.0-0 \
      libpangocairo-1.0-0 \
      fonts-dejavu-core \
      fonts-noto-core \
      fonts-noto-ui-core \
      fontconfig \
    && rm -rf /var/lib/apt/lists/*

# Python dependencies for the ToonKit engine.
RUN pip install --no-cache-dir numpy pycairo

WORKDIR /app
COPY . /app

# Install Remotion dependencies so compositions render out of the box.
# (Remotion downloads its headless Chromium on first render.)
RUN cd remotion && npm ci --no-audit --no-fund

# GEMINI_API_KEY is read from the environment at run time — never bake
# a key into the image. Pass it with: docker run -e GEMINI_API_KEY ...
ENV PYTHONUNBUFFERED=1

# Default: verify the environment and print where to start.
CMD ["sh", "-c", "python3 toonkit/scripts/doctor.py && echo && echo 'Usage:' && echo '  Demo render : cd toonkit/examples && python3 demo_film.py all --out /app/out/demo.mp4' && echo '  Voice (TTS) : GEMINI_API_KEY=... python3 tools/gemini_tts.py scripts-examples/script-train-late.md --out /app/out/voice.wav' && echo '  Remotion    : cd remotion && npx remotion render src/index.ts PhoneListeningReel out/reel.mp4 --codec h264 --crf 20'"]
