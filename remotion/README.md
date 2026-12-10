# IndieExplainer — Code-Based Reel Pipeline (Remotion + Three.js + Google Voice)

No AI video models. Everything is code: Remotion (React/TS) scenes, real 3D via
@remotion/three (Three.js phone / storage blocks / trash folder), narration by
Google Gemini TTS (voice "Orus", Hindi hi-IN) via the custom.google-ai-studio
connector, subtitles chunk-synced to the narration.

## Layout
- `src/theme.ts` — one theme object (colours, springs) + scene timing derived from real audio durations
- `src/DeleteReel.tsx` — composition: layered navy background, top English pill label, bottom Hindi subtitle pill, per-scene `<Audio>`
- `src/scenes/ThreeScenes.tsx` — 3D scenes 1, 3, 4, 5 (phone, trash folder, storage blocks, overwrite blocks)
- `src/scenes/TwoDScenes.tsx` — 2D scenes 2, 6 + flat vector characters
- `public/audio/scene1..6.mp3` — Gemini TTS (Orus) Hindi narration. Regenerate each line with `python3 ~/workspace/custom-connectors/custom.google-ai-studio/bin/gemini_tts.py --text "<line>" --out <scene.wav>`, convert to MP3 with ffmpeg, measure with ffprobe and update `SCENE_FRAMES` in `theme.ts` (frames = ceil((duration + 0.35) * 30))
- `public/audio-gtts-backup/scene1..6.mp3` — previous gTTS narration, kept as backup
- `out/delete-reel.mp4` — first rendered reel with gTTS voice (720x1280, 30fps)
- `out/delete-reel-orus.mp4` — rendered reel with the Orus voice (720x1280, 30fps)

## Re-render
```bash
cd ~/workspace/indieexplainer/remotion
npx remotion render src/index.ts DeleteReel out/delete-reel-orus.mp4 --codec h264 --crf 20 --concurrency 2 --overwrite
```

## QA stills (do this before every full render)
```bash
for f in 100 360 610 860 1130 1450; do
  npx remotion still src/index.ts DeleteReel out/check_$f.png --frame $f --overwrite
done
```
Inspect each still for clipped text, empty frames, low contrast; fix, re-render stills, then render the MP4.

## Machine notes
- This VM has no GPU: `remotion.config.ts` sets the Chromium OpenGL renderer to
  `swangle` (SwiftShader). Without it, ThreeCanvas stills time out.
- Keep renders at 720x1280 / 30fps and `--concurrency 2` on this small machine.
- Voice: Gemini TTS via the custom.google-ai-studio connector helper (see the connector doc at `~/workspace/custom-connectors/custom.google-ai-studio/CONNECTOR.md`). Verified model `gemini-2.5-flash-preview-tts`, voice `Orus`, language `hi-IN`, 24 kHz mono WAV out. The old gTTS route needed `PYTHONPATH=/home/hatch/.local/lib/python3.12/site-packages` in this environment.
