# Fully Automated AI Video Production Studio
# Node 20 + FFmpeg (rendering) + DejaVu fonts (scene cards / subtitles)
# + Python 3 / pycairo / numpy for the bundled ToonKit character-animation
# engine (toonkit/, MIT by TechCM) so Docker renders animated characters
# server-side. Hosts without these (e.g. Vercel) fall back to the browser
# character renderer automatically.
FROM node:20-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ffmpeg fonts-dejavu-core ca-certificates \
      python3 python3-cairo python3-numpy libcairo2 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY server.js ./
COPY lib ./lib
COPY public ./public
COPY toonkit ./toonkit

# Runtime data (projects JSON) and rendered videos live here.
# Mount a volume over /app/data and /app/output to persist them.
RUN mkdir -p data output

ENV PORT=3000
EXPOSE 3000

CMD ["npm", "start"]
