# TechCM Creative - Toon Shorts (a skill for Gemini)

**Created by TechCM.**

Makes vertical toon story shorts from code: flat bean-head characters acting in a cel-shaded 3D world, with pop captions, music and sound effects, timed to your voiceover. 1080x1920, 30 fps.

## Download

### [⬇️ Download ZIP (toon-shorts.zip)](https://github.com/krishnagoswami52/toon-shorts/raw/main/toon-shorts.zip)

Click the link above and `toon-shorts.zip` saves straight to your computer, ready to upload.

> Used the green **Code → Download ZIP** button instead? That works too, with one extra step: unzip the file you got (`toon-shorts-main.zip`) once, and inside the folder you will find `toon-shorts.zip`. Upload that one. Do not upload `toon-shorts-main.zip` itself, because Gemini will not find `SKILL.md` inside the extra folder.

## Install

1. In Gemini open **Skills -> Create -> Upload**.
2. Choose `toon-shorts.zip` (do not unzip it; `SKILL.md` must stay at the top level of the zip).
3. Save. The skill is named `toon-shorts`.

## Use

In a chat type `@toon-shorts` (or `/toon-shorts`) and send. It will:

1. ask the topic and suggest 10 that are working now (or take your own),
2. ask the language (Hinglish, English, Hindi or another),
3. ask the length (1, 2 or 3 minutes),
4. write the script and give the voiceover text, with a storyboard if you ask,
5. wait for your voiceover file - your own recorded voice is best; ElevenLabs or any text-to-speech tool also works,
6. render the full video and give the MP4, three titles, a description and a thumbnail.

## What it needs

A chat mode where Gemini can run code with Python 3, numpy, pycairo and ffmpeg. The skill checks this first (`scripts/doctor.py`) and says plainly if something is missing. No internet is used while rendering: fonts and sound effects are packed inside `assets/` as text.

## What is inside

| Path | What |
|---|---|
| `toon-shorts.zip` | The ready-to-upload skill (everything below, zipped) |
| `SKILL.md` | The pipeline Gemini follows |
| `references/` | Style bible, topic and script playbooks, directing guide, engine reference, voice and sound guide |
| `scripts/toonkit/` | The engine: 3D toon world, cast, sets, props, effects, inserts, captions, sound, film renderer |
| `scripts/` | `doctor.py`, `new_film.py`, `align.py` |
| `examples/` | A complete 1-minute example film (`demo_film.py`), its script and its storyboard |
| `assets/` | Fonts and sound effects packed as base64 text |

## Limits to know

- Captions and signs are drawn in Roman letters only (English, Hinglish). For Devanagari voiceovers the captions are turned off or written in Roman letters.
- The look is a clean cel-shaded toon world built from simple shapes. It is in the same family as the famous channels in this genre, not a copy of any of them, and it is simpler than hand-built 3D scenes.
- Render time grows with length: roughly 3-8 minutes of rendering per minute of video on a small machine; `--fast` is quicker.

Created by TechCM. MIT licence (c) 2026 TechCM. Credits: `references/credits.md`.
