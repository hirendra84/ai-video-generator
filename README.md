# Fully Automated AI Video Production Studio

A complete AI-powered video production and automation platform that takes a
short-form video from idea to a publish-ready package:

**Topic research → Script → Scene planning → AI video generation queue →
Voiceover → Editing → Subtitles → MP4 export → Publishing preparation**
for YouTube Shorts, Instagram Reels and Facebook Reels — with Hindi and
English support and a specialist exercise/fitness video mode.

Manual approval is required before expensive generation and before
publishing, exactly as a real production pipeline should work.

![Stack](https://img.shields.io/badge/Node.js-20-green) ![Express](https://img.shields.io/badge/Express-4-lightgrey) ![FFmpeg](https://img.shields.io/badge/FFmpeg-render-blue) ![Docker](https://img.shields.io/badge/Docker-ready-blue)

## Features — the 10 studio sections

1. **Dashboard** — project stats, pipeline status, recent projects.
2. **Discover Topics** — built-in idea generator across 7 themes (UPI &
   Payments, Phone Secrets, Internet & Apps, Bank & Security, Daily Science,
   How Things Work, Fitness & Exercise). With a Gemini key configured, AI
   generates fresh hook-style ideas per niche; without one it falls back to
   templates gracefully.
3. **Script Generator** — story-first scripts (hook mid-action →
   escalation → twist → analogy explanation → reflective closing, no CTA
   outro) with emotion tags (`[dramatic]`, `[tense]`, `[intrigue]`,
   `[realization]`, `[confident]`) as voice-delivery directions. Hindi and
   English; template-based offline, Gemini-enhanced when a key is present.
4. **Scene Planner** — splits the script into scenes, each with a visual
   keyframe prompt, on-screen text and duration.
5. **Video Generation** — scene keyframe prompts + generation queue behind a
   **manual approval gate** (nothing expensive runs without approval).
6. **Voiceover Studio** — Hindi/English narration via Gemini TTS
   (`gemini-2.5-flash-preview-tts`), voice **Orus** by default, chunked into
   ~3 requests per video to respect free-tier quotas, with an explicit
   single-male-narrator direction for voice consistency.
7. **Video Editor** — scene timeline, subtitle editor, render settings
   (9:16 1080×1920 default, also 16:9 and 1:1).
8. **Completed Videos** — rendered MP4 list with in-browser preview and
   download. Rendering is real: FFmpeg builds animated scene cards with
   burned-in subtitles and mixes the voiceover (H.264 + AAC, faststart).
9. **Publishing** — ready-to-post packages for YouTube Shorts, Instagram
   Reels and Facebook Reels (title, caption, hashtags) behind an approval
   gate, with manual-posting instructions. No fake auto-posting.
10. **Settings** — API key status (configured or not — the key itself is
    never displayed), defaults for language/format/voice, approval toggles.

**Fitness mode:** topics containing workout/exercise keywords (or created in
fitness mode) get exercise-plan scripts — chest, full-body and belly-fat
routines with per-exercise cues and timings — rendered the same way.

## Architecture

```
fully-automated-ai-video-studio/
├── server.js          Express API + JSON-file storage + approval gates
├── lib/
│   ├── templates.js   Offline topics/scripts/scenes/publishing (+ fitness)
│   ├── gemini.js      Gemini ideas/scripts + chunked TTS voiceover
│   └── render.js      FFmpeg scene-card renderer (MP4, H.264+AAC)
├── public/            Vanilla JS frontend (no build step)
│   ├── index.html     10-section studio UI
│   ├── app.js
│   └── style.css
├── data/              Runtime: projects.json (created automatically)
├── output/            Runtime: voiceovers + rendered MP4s
├── Dockerfile
└── package.json       One runtime dependency: express
```

## Quick start

### Docker (recommended)

```bash
docker build -t ai-video-studio .
docker run -p 3000:3000 -e GEMINI_API_KEY=your_key_here ai-video-studio
```

Open http://localhost:3000

### Local

Requirements: Node.js 20+ and FFmpeg on your PATH.

```bash
npm install
npm start
```

Open http://localhost:3000 — the studio runs fully offline in template
mode; add a Gemini key (below) to enable AI ideas/scripts and voiceover.

## Environment variables

Set these in your shell or your hosting provider's environment settings.
**This repository intentionally contains no env file of any kind — never
commit a real key to git.**

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | No | Google AI Studio key enabling Gemini topic ideas, script enhancement and TTS voiceover. Get one at https://aistudio.google.com. Without it, the studio runs in offline template mode (voiceover generation disabled). |
| `PORT` | No | Port to listen on (default `3000`). |
| `GEMINI_TEXT_MODEL` | No | Override the text model (default `gemini-2.5-flash`). |
| `GEMINI_TTS_MODEL` | No | Override the TTS model (default `gemini-2.5-flash-preview-tts`). |
| `FONT_FILE` | No | Path to a TTF font for scene cards/subtitles (defaults to DejaVu Sans Bold when present). |

The key is read from the environment only: it is never stored in the
database, never logged, and never sent to the browser (Settings shows
configured/not-configured status only).

## API overview

| Endpoint | Purpose |
|---|---|
| `GET /api/dashboard` | Stats + recent projects |
| `GET /api/topics?theme=&ai=1` | Topic ideas (templates or Gemini) |
| `POST /api/projects` | Create project `{topic, mode, language}` |
| `POST /api/projects/:id/script` | Generate script |
| `POST /api/projects/:id/scenes` | Plan scenes |
| `POST /api/projects/:id/generation/approve` | Approve expensive generation |
| `POST /api/projects/:id/generation` | Build keyframe prompt queue (403 until approved) |
| `POST /api/projects/:id/voiceover` | Generate Gemini TTS voiceover |
| `PUT /api/projects/:id/subtitles` | Edit subtitles |
| `POST /api/projects/:id/render` | Render MP4 `{format}` |
| `GET /api/videos` | Completed videos |
| `POST /api/projects/:id/publishing` | Prepare platform packages |
| `POST /api/projects/:id/publishing/approve` | Approve a platform package |
| `GET/PUT /api/settings` | Defaults + approval toggles + key status |

## Honest limitations

- **No Muse video-generation API:** there is no public API for the hosted
  studio's video model, so this standalone version generates scene
  **keyframe prompts** for your AI image/video tool of choice, and its
  built-in export is a narrated, subtitled FFmpeg scene-card render — a real
  playable MP4, not AI-generated motion footage.
- **Publishing is package-prep + manual post:** the studio prepares and
  approval-gates title/caption/hashtags; you download the MP4 and post from
  each platform's app. It does not fake auto-posting.
- **TTS quota:** Gemini TTS free tier allows roughly 10 requests/day.
  Voiceover is chunked to ~3 requests per video (≈3 videos/day) and quota
  errors are reported clearly instead of retried blindly.
- **Storage** is a JSON file — perfect for a personal studio, not a
  multi-user SaaS. Mount volumes over `data/` and `output/` in Docker to
  persist projects and renders.

## Credits

Built by [Hirendra Kumar Chaurasiya](https://hirendra.dev) for the
[@indieexplainer](https://www.instagram.com/indieexplainer) Hindi explainer
channel. Script format inspired by story-first short-form patterns
popularised by Ricks Clips. Powered by Node.js, Express, FFmpeg and Google
Gemini.

## Licence

MIT
