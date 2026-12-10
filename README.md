# AI Video Generator — Code-Based Animated Explainer Reels

Turn a Hindi voiceover script into a finished, vertical animated explainer
reel (1080×1920) entirely from code — no AI video-generation model, no
stock footage, no manual editing timeline.

Built for the [@indieexplainer](https://www.instagram.com/indieexplainer/)
format: story-first Hindi explainers with constant motion, a continuous
camera feel, narration acted out literally on screen, and a twist ending —
65–75 seconds, over a minute, every time.

## What it does

1. **Script** — write (or generate) a dramatic, story-first narration
   script in Devanagari Hindi, with emotion tags such as `[dramatic]`,
   `[tense]`, `[intrigue]`, `[realization]`, `[confident]` as delivery
   directions. See `scripts-examples/` and `docs/`.
2. **Voice** — synthesize narration with Google Gemini TTS (voice
   **Orus**, `hi-IN`) using `tools/gemini_tts.py`. Requests are chunked
   (~3 per reel) so three reels a day fit inside the Gemini free-tier
   daily cap.
3. **Animation** — render with one of two code-based engines (below).
   Every frame is drawn by code, so the look is identical in every video
   and any shot can be refined and re-rendered cheaply.
4. **Sound** — music bed, ambience and sound effects are mixed under the
   voice by the ToonKit engine (122 recorded effects + 58 synthesized
   recipes are bundled).

## Features

- **Two rendering engines**
  - **Remotion** (`remotion/`) — React/TypeScript compositions with
    GSAP-style animation, Three.js 3D scenes (`@remotion/three`),
    dark-navy identity, English top pill labels, Hindi subtitle pill,
    character expressions, moving dissolves and continuous camera moves.
    Includes the phone-listening, train-delay, delete-reel and Day-2
    compositions.
  - **ToonKit** (`toonkit/`) — a Python engine that renders flat
    bean-head characters acting in a cel-shaded 3D world with ink
    outlines, gliding cameras, one-or-two-word pop captions, music and
    sound effects at 1080×1920 / 30 fps. Includes sets, props, cast,
    effects, inserts, a style bible and a worked 1-minute demo film.
- **Story-first script format** — hook shown mid-action in the first
  frame, escalation, a “Wait…?” beat, twist, an everyday-analogy
  explanation, biggest visual in the final seconds, no CTA outro.
  Emotion tags double as TTS delivery directions.
- **Quota-friendly voice pipeline** — narration is requested in ~3
  chunks of 20–25 s instead of per line, so 3 reels/day ≈ 9 requests,
  inside the ~10/day Gemini free-tier cap, with a spare for retakes.
- **A 90-topic, 30-day content system** — `docs/topic-calendar-30days.md`
  (3 reels/day across six rotating themes) and
  `docs/production-system.md`.

## Repository layout

```
.
├── remotion/            # Remotion engine: compositions in src/
│   ├── src/             #   PhoneListeningReel, TrainLateReel, DeleteReel, Day2Reels, scenes/
│   └── package.json
├── toonkit/             # ToonKit engine (Python, by TechCM — see Credits)
│   ├── scripts/         #   toonkit/ engine, doctor.py, new_film.py, align.py
│   ├── references/      #   style bible, shot craft, engine & sound guides
│   ├── examples/        #   demo_film.py ("The Cobra Effect") + script
│   └── assets/          #   fonts.json, sfx.json (bundled as text)
├── tools/
│   └── gemini_tts.py    # Gemini TTS narration CLI (stdlib only)
├── docs/                # production system, style research, topic calendar
├── scripts-examples/    # real narration scripts with emotion tags
├── Dockerfile
└── README.md
```

## Quick start

### With Docker (recommended)

```bash
docker build -t ai-video-generator .
docker run --rm ai-video-generator            # environment check (doctor)

# Render the bundled ToonKit demo (no API key needed):
docker run --rm -v "$PWD/out:/app/out" ai-video-generator \
  sh -c "cd toonkit/examples && python3 demo_film.py all --out /app/out/demo.mp4"

# Generate narration (needs a Gemini API key):
docker run --rm -e GEMINI_API_KEY -v "$PWD/out:/app/out" ai-video-generator \
  python3 tools/gemini_tts.py scripts-examples/script-train-late.md \
  --out /app/out/voice.wav
```

### Locally

Requirements: Python 3.10+, Node.js 20, FFmpeg, Cairo/Pango system
libraries and fonts (for ToonKit), and a Gemini API key for voice.

```bash
# ToonKit engine
pip install numpy pycairo
python3 toonkit/scripts/doctor.py        # verifies the environment
cd toonkit/examples
python3 demo_film.py check               # shot/timing sanity check
python3 demo_film.py all --out demo.mp4  # full 1080×1920 render

# Remotion engine
cd remotion
npm install
npm run studio                           # preview compositions
npx remotion render src/index.ts PhoneListeningReel out/phone-listening.mp4 \
  --codec h264 --crf 20
```

## Usage

### 1. Generate the voiceover

```bash
export GEMINI_API_KEY="your-key-from-google-ai-studio"
python3 tools/gemini_tts.py scripts-examples/script-phone-listening-demo.md \
  --out voice.wav
python3 tools/gemini_tts.py scripts-examples/script-train-late.md --dry-run
```

`--dry-run` prints the planned chunks (style + word count) without
calling the API. Options: `--voice` (default `Orus`), `--language`
(default `hi-IN`), `--model` (default `gemini-2.5-flash-preview-tts`),
`--chunks` (default `3`), `--out voice.mp3` (converted with FFmpeg).

### 2. Render a reel

- **ToonKit:** copy `toonkit/examples/demo_film.py` as the structure for
  your film, put `voice.mp3` + `script.txt` beside it, align timing with
  `python3 toonkit/scripts/align.py voice.mp3 script.txt --out timing.json`,
  then `python3 your_film.py all --out final.mp4`. See
  `toonkit/references/engine.md` and `toonkit/SKILL.md`.
- **Remotion:** add a composition under `remotion/src/`, register it in
  `Root.tsx`, and render with the Remotion CLI as shown above.

## Environment variables

| Variable | Required for | Notes |
|---|---|---|
| `GEMINI_API_KEY` | Voice generation | Create one in [Google AI Studio](https://aistudio.google.com/apikey). Never commit it; pass it via the environment or Docker `-e`. |

No other secrets are needed. Rendering itself runs fully offline:
fonts and sound effects are bundled in `toonkit/assets/`.

## Limitations (honest ones)

- **TTS quota:** the Gemini free tier allows roughly **10 TTS
  requests/day**. The chunked pipeline (~3 requests/reel) is designed
  around this; heavy retakes will hit the cap.
- **Captions:** the ToonKit engine draws captions in **Roman letters
  only**. Devanagari narration therefore uses Roman-Hindi captions (or
  captions off). The Remotion engine renders Devanagari subtitle pills.
- **Render time:** roughly **2–5 minutes of rendering per minute of
  video** at full 1080×1920 on a small machine (`--fast` drafts at
  720×1280). Remotion renders are similar.
- **Look:** a clean cel-shaded toon world built from simple shapes, in
  the same family as the famous channels in this genre — simpler than
  hand-built 3D scenes, and deliberately not a copy of any of them.
- **Timing sync:** shot/caption timing inside a TTS chunk is
  proportional to word count, not Whisper word-timed (a planned upgrade).

## Credits

- **ToonKit engine** (`toonkit/`): the *Toon Shorts* skill created by
  **TechCM**, MIT-licensed — see `toonkit/LICENSE.txt`,
  `toonkit/TOON-SHORTS-README.md` and `toonkit/references/credits.md`.
  Bundled fonts and sounds carry their own licences in
  `toonkit/licenses/`.
- **Format research:** the story structure and motion patterns were
  studied from the Ricks Clips (@RicksClips3000) format — patterns only
  (pace, structure, framing); no creator's stories, characters, shots or
  lines are copied. See `docs/rickclips-style-notes.md`.
- Built with [Remotion](https://www.remotion.dev/),
  [Three.js](https://threejs.org/) and Google Gemini TTS.

## Licence

The ToonKit engine and its bundled assets keep their original licences
(MIT for the engine; see `toonkit/LICENSE.txt` and `toonkit/licenses/`).
The remaining code, scripts and docs in this repository are provided
for the @indieexplainer production workflow — add your own licence here
before redistributing.
