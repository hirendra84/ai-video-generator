# ToonKit (bundled engine)

This folder bundles the **Toon Shorts** character-animation engine, created
by **TechCM** (TechCM Creative) and released under the **MIT licence** — see
[`LICENSE.txt`](LICENSE.txt). It is vendored here, unmodified, so the studio
can render animated character reels server-side (Docker / local) without a
browser, GPU, or any downloads.

Layout (kept identical to the original skill so the engine finds its assets
relative to its own files):

```
toonkit/
  scripts/toonkit/*.py   the engine (cast, sets, props, film, timing, ...)
  scripts/align.py       voiceover sentence-timing helper
  assets/fonts.json      bundled fonts (base64), ~1.9 MB
  assets/sfx.json        bundled sound effects (base64), ~1.4 MB
  LICENSE.txt            MIT licence, Copyright (c) 2026 TechCM
  licenses/              OFL-1.1 and Apache-2.0 texts for bundled material
  references/credits.md  full credits for bundled fonts / SFX
```

Bundled third-party material keeps its own licence: Kenney sound effects
(CC0) and the Poppins / Anton / Barlow Condensed / IM Fell English / Kalam /
Special Elite fonts (SIL OFL 1.1, Apache 2.0) — see
[`references/credits.md`](references/credits.md).

## Requirements

Python 3 + `numpy` + `pycairo` (python3-cairo) + `ffmpeg`. The repo
`Dockerfile` installs these. On hosts without them (e.g. Vercel serverless)
the studio reports the toon engine as unavailable and falls back to the
browser character renderer / FFmpeg scene cards.

The studio drives the engine from `lib/toon-render.js`: it generates a
`film.py` per project from the scenes' `direction` fields and runs
`python3 film.py all --out <file>.mp4` (1080x1920). Set `TOON_PYTHON` to
point at a specific Python interpreter (e.g. a venv with pycairo).
