# Fully Automated AI Video Production Studio

A complete AI-powered video production and automation platform that takes a
short-form video from a single typed idea to a published reel:

**Type what you want → Topic → Script → Scenes → Voiceover → Render →
SEO → Publish to YouTube / Instagram / Facebook**

Every pipeline stage runs automatically, and **every stage pauses for human
review** — approve, edit inline, or regenerate — unless you switch on
auto-approve for a fully hands-off run. Hindi and English, 9:16 / 16:9 /
1:1, with a specialist exercise/fitness video mode.

**Bring any LLM API key** — Google Gemini, OpenAI, Anthropic, Groq,
OpenRouter, xAI or DeepSeek. The provider is auto-detected from the key
format, the model is selectable, and generation runs on your key and your
quota. No key? The studio still works offline in template mode.

![Stack](https://img.shields.io/badge/Node.js-20-green) ![Express](https://img.shields.io/badge/Express-4-lightgrey) ![FFmpeg](https://img.shields.io/badge/FFmpeg-render-blue) ![Docker](https://img.shields.io/badge/Docker-ready-blue) ![Vercel](https://img.shields.io/badge/Vercel-ready-black)

## Highlights

- **Video templates** — 12 ready-made video types (Hindi Explainer,
  Story/Reel Drama, Fitness Workout, Tutorial, Motivational, Facts/News,
  Product Promo, Comedy Skit, Educational Lecture, Travel Vlog, Finance
  Tips, Tech Review). Pick one in the gallery or as step 1 of Quick
  Generate; it sets script beats, cast, palette, transitions, pacing,
  captions and SEO hints, and everything stays editable afterwards.
- **WebGPU rendering, low load** — on serverless hosts the browser renders
  your video; where WebGPU is available the GPU composites scenes with
  smooth template transitions, palette glow, particles and vignette.
  Quality selector (Auto/High/Balanced/Lite) caps internal resolution so
  rendering stays light, with an automatic WebGPU → Canvas → template-card
  fallback chain.
- **Quick Generate** — type one prompt, pick language/format/duration/
  style/voice, and watch the pipeline build your video stage by stage with
  a progress stepper and human review at every stage (or auto-approve all).
- **Any LLM, your key** — Gemini, OpenAI, Anthropic, Groq, OpenRouter,
  xAI, DeepSeek for topics, scripts and SEO. Voiceover via Gemini TTS
  (Orus) or OpenAI TTS; other providers can add a separate optional TTS key.
- **Manual studio** — the full 10-section workspace (Dashboard, Discover
  Topics, Script Generator, Scene Planner, Video Generation, Voiceover
  Studio, Video Editor, Completed Videos, Publishing, Settings) with
  per-stage customisation: tone, creativity, script length, scene count,
  voice, subtitle style.
- **AI SEO** — platform-specific title, description, tags and hashtags
  generated from your script, fully editable before publishing.
- **Direct publishing** — connect YouTube, Instagram and Facebook with
  your own access tokens (browser-only storage) and push finished videos
  straight from the studio, behind a human approval confirmation. A
  manual-posting package remains as fallback.
- **Character animation, not template cards** — every scene is directed
  (character, expression, action, background, prop, camera) by the AI
  script stage and rendered with animated bean-head characters: the
  bundled **ToonKit** Python engine (cel-shaded 3D world, pop captions,
  music + SFX) on Docker/local hosts, and a matching browser character
  renderer on serverless hosts such as Vercel. Seeded variation means
  different topics get different casts, colours, places and props.
- **Optional AI scene images** — generate a background image per scene
  with your own Gemini/OpenAI key (toggle, off by default to save quota).
- **Premium UI** — dark, subtle, icon-based interface (Icons8) with a
  homepage, Quick Generate page and a visual step-by-step Guide.

## How it works

1. **Add your API key** in Settings (any supported provider; auto-detected).
2. **Pick a template** (Video Templates page, or step 1 of Quick
   Generate) for the type of video you want, then type what you want —
   e.g. "Why does UPI fail at night?" or "Beginner home chest workout" —
   adjust options if you like, and press start.
3. **Review each stage**: Topic → Script → Scenes → Voiceover → Render →
   SEO. Approve & continue, edit inline, or regenerate just that stage.
4. **Publish**: connect YouTube / Instagram / Facebook in Settings, review
   the SEO fields, confirm, and push — or download the MP4 + package and
   post manually.

## Supported providers

| Provider | Key format | Default model | Text (topics/script/SEO) | Voiceover |
|---|---|---|---|---|
| Google Gemini | `AIza…` / `AQ.…` | `gemini-2.5-flash` | Yes | Gemini TTS (`gemini-2.5-flash-preview-tts`, Orus) |
| OpenAI | `sk-…` / `sk-proj-…` | `gpt-4o-mini` | Yes | OpenAI TTS (`gpt-4o-mini-tts`) |
| Anthropic | `sk-ant-…` | `claude-3-5-haiku-latest` | Yes | Via separate TTS key |
| Groq | `gsk_…` | `llama-3.3-70b-versatile` | Yes | Via separate TTS key |
| OpenRouter | `sk-or-…` | `openai/gpt-4o-mini` | Yes | Via separate TTS key |
| xAI | `xai-…` | `grok-3-mini` | Yes | Via separate TTS key |
| DeepSeek | `sk-…` (select provider manually) | `deepseek-chat` | Yes | Via separate TTS key |

Provider and model can be overridden in Settings (dropdowns + custom model
name), which also resolves the DeepSeek/OpenAI key-format ambiguity.

### Latest models, discovered from your key

Model lists are **not hardcoded**: saving or testing a key (or clicking
**Refresh models**) asks the provider which models your key can actually
access — Gemini `GET /v1beta/models`, Anthropic `GET /v1/models`, and
`GET /models` for OpenAI-compatible providers — via
`POST /api/llm/models`. The Settings dropdown is populated with that real
list, sorted newest-first (generation version parsed from the model id;
pro/flash/flash-lite and stable/preview ordering within a generation),
TTS models are grouped separately, and the newest sensible default is
auto-selected (newest stable flash-tier model for Gemini) unless you set
an explicit custom model. A **TTS model** dropdown in the Voiceover card
selects among the discovered text-to-speech models; if a selected model
404s on your key, generation retries once on the known-good default and
tells you. When a new Gemini (or other provider) model launches, it
appears here automatically — no app update needed. If discovery fails,
the built-in fallback list (several Gemini generations, with
`gemini-2.5-flash` as the known-good default) stays available and the
reason is shown.

## Bring Your Own Key (BYOK) + social tokens

- Keys and social access tokens are stored **only in your browser**
  (`localStorage`) — never in this repository, never in the server database.
- They are sent only with your own requests (headers such as
  `x-llm-api-key`); the server uses them for that single request and does
  not log, store, or return them.
- Remove them anytime in Settings; deletion from your browser is instant.
- **Never commit a real key to git.** This repository intentionally
  contains no env file of any kind.

A server-side `GEMINI_API_KEY` remains an **optional fallback** for
self-hosters; a user's own key always takes priority.

Use **Test key** in Settings to verify a key/provider/model with a tiny
AI call before generating. If a key is configured but an AI call fails
(invalid key, quota, unknown model, timeout), the stage **stops with a
visible error** — the offline template is never substituted silently.
You choose "Retry with AI" or explicitly "Use template instead". Every
script/topic/SEO result carries a source badge (AI provider + model, or
template), and a retired model name automatically retries once on a
known-good fallback model.

**Quota note:** Gemini TTS free tier allows roughly 10 requests/day; the
studio chunks narration into ~3 requests per video (≈3 voiced videos/day
per free key). Quota errors are reported clearly, never retried blindly.

## Social publishing — honest requirements

Direct push uses each platform's official API with **your** tokens:

- **YouTube** — OAuth access token with the `youtube.upload` scope
  (Google Cloud project + OAuth consent). Uploads via Data API v3
  resumable upload.
- **Instagram** — Instagram professional account linked to a Facebook
  Page, Meta app with `instagram_content_publish` permission (app review
  required for non-test users), IG user ID + access token. Instagram's API
  pulls the video from a **public URL**, so the rendered MP4 must be
  publicly reachable (the hosted deployment's `/output/...` URL works
  while it exists; otherwise paste your own public video URL).
- **Facebook** — Page ID + Page access token with `pages_manage_posts` /
  `pages_read_engagement` (app review for public use). Uploads directly
  to the Page.

The in-app Guide walks through obtaining each token. If you don't want to
deal with app review, the manual package (MP4 + title/caption/hashtags)
is always available.

## Character animation and render engines

Every scene carries **direction** written during script/scene generation:
`character` (hero, friend, officer, woman, kid, elder, merchant,
scientist), `expression`, `action` (walk, point, jump, shrug, celebrate,
think, run, sit, wave, talk, phone, hold), `background` (city, station,
office, home, market, village, studio, nature, night), `prop` (phone,
money, cobra, train, laptop, chart, coin, bag, book) and `camera`
(static, zoom, pan, orbit). Edit any of it in the Scene Planner
dropdowns before rendering. Template (offline) mode assigns varied
direction automatically, seeded by topic so videos do not all look alike.

Render engine (Quick Generate + Video Editor):

| Engine | What happens |
|---|---|
| **Auto** (recommended) | ToonKit character engine where the host supports it (Docker/local: Python + cairo + FFmpeg); otherwise animated characters rendered in your browser. |
| **Toon characters** | Always character animation — server ToonKit when available, browser characters otherwise. |
| **Template cards** | The original text-card slideshow look. |

**AI scene images** (optional toggle, off by default): when your key
supports image generation (Gemini image models / OpenAI images), the
studio generates one background image per scene and uses it behind the
characters. It spends image-generation quota per scene, so it is opt-in;
failures fall back to drawn backgrounds. Keys are never stored.

## Video templates

`GET /api/video-templates` returns the catalog defined in
`lib/video-templates.js`. Each template defines: id/name/description/
category/icon, mode, language, default duration/format/scene count,
script **beats** (hook → … → closing, with purpose and emotion), visual
**palette** (background gradient, accents, sky), character set with
default expressions/actions, background set, prop hints, caption style,
transition style + duration (fade/slide/zoom/wipe/none), camera style,
pacing curve (per-beat duration weights), typography scale, music/SFX
mood labels, tone/creativity defaults, voice, and SEO hashtag/tag hints.

Applying a template (project creation, pipeline stages, Video Editor, or
`PUT /api/projects/:id` with `options.templateId`) seeds the project
options — explicit fields in the same request always win, and re-sending
the same template never resets your edits (`applyTemplate:true` forces a
re-seed). The AI script prompt includes the template's beats and style;
offline template mode generates one directed section per beat from the
template's own lines. Scene planning weights durations by the pacing
curve and rotates cast/set through the template world. The project stores
`templateId` end to end, and SEO merges the template's hashtag hints.

## WebGPU rendering and quality (low load)

Browser rendering (`public/browser-render.js` +
`public/webgpu-render.js`) is used where the host has no FFmpeg/ToonKit
(e.g. Vercel). Scenes are drawn by the shared Canvas2D character engine
into reused offscreen canvases; the WebGPU pass composites current +
incoming scenes on the GPU with the template transition, palette glow,
drifting particles, vignette, subtle colour grade and optional grain.
Textures, buffers and pipeline are created once and reused; there are no
per-frame allocations in the hot loop beyond the required command
encoder. Capture (`canvas.captureStream` + MediaRecorder), voiceover
mixing and chunked upload are identical for both renderers.

| Setting | Effect |
|---|---|
| **Renderer: Auto** (default) | WebGPU when `navigator.gpu` provides an adapter/device, otherwise Canvas characters. |
| **Renderer: WebGPU** | Prefer GPU effects; still falls back to Canvas rather than failing if unavailable (the UI tells you). |
| **Renderer: Canvas** | Skip the GPU entirely (compatibility / debugging). |
| **Quality: Auto** | High on strong devices, Balanced normally, Lite on low-memory/low-core devices. |
| **Quality: High** | Internal 1080×1920 (9:16), full effects, 10 Mbps. |
| **Quality: Balanced** | Internal 720×1280, reduced effects, 6 Mbps — recommended, ~half the pixels. |
| **Quality: Lite** | Internal 540×960, particles/grain off, 3.5 Mbps — lightest load. |

Frames are paced to 30fps and the render clock (and audio) pauses while
the tab is hidden, so narration stays in sync; keep the tab visible for
the smoothest result. Editing polish is deliberately subtle: eased
transitions, captions that fade in/out, palette-matched progress bar and
caption-safe margins. The finished render records `renderer`, `quality`
and `templateId`, shown in the Editor, review and final screens.

## Architecture

```
fully-automated-ai-video-studio/
├── server.js          Express API, pipeline stages, approval gates
├── lib/
│   ├── llm.js         Multi-provider LLM layer + TTS (Gemini/OpenAI)
│   ├── social.js      YouTube / Instagram / Facebook publishing APIs
│   ├── templates.js   Offline topics/scripts/scenes/SEO (+ fitness)
│   ├── video-templates.js  12 video-type templates (beats/palette/pacing)
│   ├── direction.js   Scene direction enums + seeded variation
│   ├── toon-render.js ToonKit character engine driver (Python)
│   └── render.js      FFmpeg template-card renderer (MP4, H.264+AAC)
├── toonkit/           Bundled ToonKit engine (MIT, by TechCM): Python
│                      character renderer, fonts + SFX assets, licence
├── public/            Premium vanilla-JS frontend (no build step)
│   ├── index.html     Home, Quick Generate, Guide + 10 studio sections
│   ├── app.js
│   ├── browser-render.js  Browser character renderer (canvas, quality/transitions)
│   ├── webgpu-render.js   WebGPU compositing renderer + fallback chain
│   └── style.css
├── api/index.js       Vercel serverless entry point
├── vercel.json        Vercel routing config
├── data/              Runtime: projects.json (created automatically)
├── output/            Runtime: voiceovers + rendered MP4s
├── Dockerfile
└── package.json       One runtime dependency: express
```

## Quick start

### Docker (recommended for full rendering)

```bash
docker build -t ai-video-studio .
docker run -p 3000:3000 ai-video-studio
```

Open http://localhost:3000 — add your LLM key in Settings and generate.

### Local

Requirements: Node.js 20+ and FFmpeg on your PATH. For the ToonKit
character engine also Python 3 with pycairo + numpy
(`pip install pycairo numpy`); without it, rendering falls back to
animated characters in the browser. The Docker image includes all of it.

```bash
npm install
npm start
```

### Vercel

Import the GitHub repository in Vercel (framework preset: Other/Express).
The UI, AI generation and publishing APIs run serverlessly. Vercel has no
FFmpeg binary, so rendering automatically falls back to the user's
browser: scenes are drawn on a canvas with the voiceover mixed in and
captured with MediaRecorder (MP4 where supported, WebM otherwise), then
uploaded to the server — Quick Generate and the Video Editor both do this
without any extra clicks, just keep the tab open while it records.
Project storage is temporary on Vercel, so a Docker host (Render,
Railway, Fly.io, your own server) is recommended for permanent renders.

## Environment variables

Set these in your shell or hosting provider's environment settings.
**This repository intentionally contains no env file of any kind — never
commit a real key to git.** User keys entered in Settings need no server
configuration at all.

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | No | Optional **server fallback** Gemini key. User BYOK keys take priority; with neither, offline template mode. |
| `PORT` | No | Port to listen on (default `3000`). |
| `GEMINI_TEXT_MODEL` | No | Override Gemini text model (default `gemini-2.5-flash`). |
| `GEMINI_TTS_MODEL` | No | Override Gemini TTS model (default `gemini-2.5-flash-preview-tts`). |
| `FONT_FILE` | No | Path to a TTF font for scene cards/subtitles. |

## API overview

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Status, LLM key configured (boolean only), `ffmpegAvailable`, `engines` (incl. `webgpu: client-detected`), `browserRenderers`, `renderQualities` |
| `GET /api/video-templates` | Video template catalog (12 templates + categories + transitions) |
| `GET /api/providers` | Supported LLM providers/models |
| `GET /api/dashboard` | Stats + recent projects |
| `GET /api/topics?theme=&ai=1` | Topic ideas (templates or AI) |
| `POST /api/llm/test` | Test the BYOK key/provider/model with a tiny AI call |
| `POST /api/llm/models` | List latest models available to the BYOK key (dynamic discovery; `{scope:"tts"}` for the voiceover key) |
| `POST /api/projects` | Create project `{prompt/topic, templateId, renderer, quality, mode, language, format, tone, creativity, sceneCount, …}` (template seeds defaults; explicit fields win) |
| `POST /api/projects/:id/pipeline/:stage` | Run one automated stage: `topic`, `script`, `scenes`, `voiceover`, `render`, `seo` |
| `POST/PUT /api/projects/:id/script` | Generate / save script |
| `POST/PUT /api/projects/:id/scenes` | Plan / save scenes |
| `POST /api/projects/:id/generation/approve` + `/generation` | Approval gate + keyframe prompt queue |
| `POST /api/projects/:id/voiceover` | Generate voiceover (Gemini/OpenAI TTS) |
| `PUT /api/projects/:id/subtitles` | Edit subtitles |
| `POST /api/projects/:id/render` | Render with `renderEngine: auto/toon/template` (structured `TOON_UNAVAILABLE` / `FFMPEG_MISSING` errors drive browser character fallback) |
| `POST /api/projects/:id/scene-images` | Generate AI background image per scene with the BYOK key (opt-in) |
| `POST /api/projects/:id/render/upload?engine=&renderer=&quality=&format=&durationSec=&width=&height=` | Upload a browser-rendered MP4/WebM (raw body or ~3 MB chunks, max 50 MB); `engine` may be `browser-webgpu` |
| `GET /api/videos` | Completed videos |
| `POST/PUT /api/projects/:id/seo` | Generate / save platform SEO |
| `POST /api/projects/:id/publishing` + `/publishing/approve` | Manual posting packages + approval |
| `POST /api/projects/:id/publish/:platform` | Direct publish to `youtube` / `instagram` / `facebook` (token headers + `confirm:true`) |
| `GET/PUT /api/settings` | Defaults, customisation, approval toggles, key status |

## Honest limitations

- **Video generation** is code-based character animation (ToonKit Python
  engine on Docker/local, matching browser character renderer on
  serverless hosts such as Vercel) plus scene keyframe prompts for AI
  image/video tools — there is no public API for hosted AI video models
  in a standalone app, so the built-in export is animated characters,
  not AI-generated motion footage. Browser rendering is real-time: keep
  the tab open and visible while it records (the clock pauses when
  hidden). WebGPU needs a recent Chrome/Edge-class browser and a working
  GPU adapter; otherwise the Canvas renderer is used automatically.
  Balanced/Lite quality renders below 1080p internally to keep load low —
  pick High when you want full resolution.
- **Social APIs have gatekeepers**: Meta app review and YouTube OAuth
  consent are platform requirements no tool can bypass. The Guide explains
  them; manual posting always works.
- **Storage** is a JSON file — perfect for a personal studio, not a
  multi-user SaaS. Mount volumes over `data/` and `output/` in Docker to
  persist projects and renders. On Vercel storage is temporary.
- **TTS availability** depends on provider: Gemini/OpenAI keys include
  voiceover; other LLM providers need the optional separate TTS key.

## Credits

Built by [Hirendra Kumar Chaurasiya](https://hirendra.dev) for the
[@indieexplainer](https://www.instagram.com/indieexplainer) Hindi explainer
channel. Script format inspired by story-first short-form patterns
popularised by Ricks Clips. Icons by [Icons8](https://icons8.com).
Character engine: **ToonKit / Toon Shorts by TechCM** (MIT licence,
bundled under `toonkit/` with its licence and credits intact).
Powered by Node.js, Express, Python and FFmpeg.

## Licence

MIT
