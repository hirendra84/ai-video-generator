'use strict';
/**
 * ToonKit character-animation renderer (server-side).
 *
 * Generates a film.py from the project's scenes + direction fields and
 * runs the bundled ToonKit engine (toonkit/, MIT by TechCM) with Python:
 *   python3 film.py all --out <project>.mp4   (1080x1920)
 *
 * Needs Python 3 + pycairo + numpy + ffmpeg (the Docker image installs
 * them; Vercel serverless has none, so toonAvailable() is false there and
 * the caller falls back to FFmpeg cards / the browser renderer).
 * Set TOON_PYTHON to a specific interpreter (e.g. a venv with pycairo),
 * TOON_FAST=1 to draw at 720x1280 (output is still upscaled to 1080x1920),
 * TOON_TIMEOUT_MS to change the render timeout (default 10 minutes).
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ensureScenesDirection } = require('./direction');

const ROOT = path.join(__dirname, '..');
const TOONKIT_DIR = path.join(ROOT, 'toonkit');
const SCRIPTS_DIR = path.join(TOONKIT_DIR, 'scripts');
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

function toonPython() {
  return process.env.TOON_PYTHON || 'python3';
}

let availabilityCache = { at: 0, value: null, python: null };
/** Cached probe: python runs, imports cairo+numpy, engine + ffmpeg exist. */
function toonAvailable() {
  const python = toonPython();
  const now = Date.now();
  if (availabilityCache.value !== null && availabilityCache.python === python
    && now - availabilityCache.at < 30000) {
    return availabilityCache.value;
  }
  let available = false;
  try {
    if (fs.existsSync(path.join(SCRIPTS_DIR, 'toonkit', '__init__.py'))) {
      const probe = spawnSync(python, ['-c', 'import cairo, numpy'], { timeout: 15000 });
      const ff = spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version'], { timeout: 5000 });
      available = !probe.error && probe.status === 0 && !ff.error && ff.status === 0;
    }
  } catch { available = false; }
  availabilityCache = { at: now, value: available, python };
  return available;
}

function toonUnavailableError() {
  const err = new Error(
    'Character animation (ToonKit) is unavailable on this host: it needs Python 3 with '
    + 'pycairo + numpy and FFmpeg (the Docker image includes them; serverless hosts like '
    + 'Vercel do not). The video can be rendered with animated characters in your browser instead.');
  err.code = 'TOON_UNAVAILABLE';
  err.status = 503;
  return err;
}

/** Duration of an audio file in seconds (ffprobe, then ffmpeg -i), or null. */
function probeDurationSec(file) {
  try {
    const out = spawnSync('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
    ], { timeout: 15000, encoding: 'utf8' });
    const n = parseFloat(String(out.stdout || '').trim());
    if (Number.isFinite(n) && n > 0) return n;
  } catch { /* fall through */ }
  try {
    const out = spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-i', file], { timeout: 15000, encoding: 'utf8' });
    const m = String(out.stderr || '').match(/Duration: (\d+):(\d+):([\d.]+)/);
    if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  } catch { /* no probe */ }
  return null;
}

/**
 * Caption text the engine can draw (Roman letters only). Mostly-ASCII
 * narration is kept (emotion tags stripped); Devanagari-heavy narration
 * falls back to the on-screen text, then to a neutral label.
 */
function romanCaption(scene, index) {
  const clean = (s) => String(s || '')
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const narration = String(scene.narration || scene.text || '');
  const letters = narration.replace(/[^A-Za-z\u0900-\u097F]/g, '');
  const asciiLetters = (narration.match(/[A-Za-z]/g) || []).length;
  const mostlyAscii = letters.length > 0 && asciiLetters / letters.length >= 0.7;
  if (mostlyAscii) {
    const text = clean(narration);
    if (text) return text.slice(0, 400);
  }
  const onScreen = clean(scene.onScreenText);
  if (onScreen) return onScreen.slice(0, 120);
  const stripped = clean(narration);
  return stripped ? stripped.slice(0, 120) : `Scene ${index + 1}`;
}

/** Python literal for a JSON-able value (strings stay safely quoted). */
function py(value) {
  return JSON.stringify(value);
}

/**
 * Build the film.py source. Scene timing is baked in as a timing table
 * (one sentence per scene) so shots, captions and the voiceover all share
 * the same clock; durations are pre-scaled by the caller.
 */
function buildFilmPy({ scenes, durations, voicePath }) {
  const starts = [];
  let t = 0;
  durations.forEach((d) => { starts.push(t); t += d; });
  const total = t;
  const timing = {
    duration: Math.round(total * 100) / 100,
    sentences: scenes.map((scene, i) => ({
      i,
      text: romanCaption(scene, i),
      start: Math.round(starts[i] * 100) / 100,
      end: Math.round((starts[i] + durations[i]) * 100) / 100,
      pause_after: 0.15,
    })),
    silences: [],
    estimated: !voicePath,
  };
  const shots = scenes.map((scene, i) => ({
    t0: Math.round(starts[i] * 100) / 100,
    t1: Math.round((starts[i] + durations[i]) * 100) / 100,
    direction: scene.direction,
    name: `scene-${i + 1}`,
  }));

  return `# Generated by lib/toon-render.js - do not edit (regenerated per render).
# Engine: ToonKit / Toon Shorts by TechCM (MIT), bundled in ../toonkit.
import json, math, sys
from pathlib import Path

sys.path.insert(0, ${py(SCRIPTS_DIR)})
from toonkit import *

TIMING = json.loads(${py(JSON.stringify(timing))})
T = Timing(TIMING)
VOICE = ${voicePath ? py(voicePath) : 'None'}
film = Toon(timing=T, voice=VOICE)

cast = Cast()
cast.add("hero", "villager", color="#3E86D9")
cast.add("friend", "student", color="#58B368")
cast.add("officer", "police")
cast.add("woman", "woman")
cast.add("kid", "kid")
cast.add("elder", "old")
cast.add("merchant", "merchant")
cast.add("scientist", "scientist")

MOODS = {"happy": "happy", "shocked": "shock", "thinking": "think", "angry": "angry",
         "sad": "sad", "confident": "proud", "neutral": "neutral", "scared": "scared",
         "excited": "joy"}
HOLD = {"phone": "phone", "money": "money", "coin": "coin", "bag": "bag", "book": "book",
        "chart": "paper", "laptop": "box"}

# Places, built once and reused. Interiors keep the camera close (below).
STAGES = {
    "city": sets.town(seed=3),
    "station": sets.station(seed=2, name="STATION"),
    "office": sets.room("office", seed=2),
    "home": sets.room("home", seed=4),
    "market": sets.market(seed=3, signs=("CHAI", "BANK", "MART", "BOOKS")),
    "village": sets.village(seed=2),
    "studio": sets.studio("#FFD98A"),
    "nature": sets.field(seed=5),
    "night": sets.town(seed=7, light="night"),
}
LIGHTS = {"office": "indoor", "home": "indoor_warm", "studio": "indoor", "night": "night"}
INTERIORS = {"office", "home", "studio"}

# Standing props, built once (per-frame rebuilds would slow the render).
PROPS = {
    "train": at(P.train(cars=2), 2.0, -3.4),
    "laptop": at(P.desk(computer=True), 1.0, -0.9, -20),
    "chart": at(P.board("DATA"), 1.1, -1.5, -15),
    "money": at(P.chest(open_=0.9), 1.0, -0.9, -25),
    "coin": at(P.coins(n=8), 0.9, -0.6),
    "bag": at(P.sack(), 0.95, -0.7),
    "book": at(P.shelf(), 1.3, -1.7, -10),
    "chair": at(P.chair(), -0.15, -0.1, 90),
}

def cobra(x, z, t, seed=0):
    """A simple cobra sprite rising from its coil, swaying."""
    def fn(ctx, s, k):
        ink = k.ink; lw = max(1.5, .03 * s); body = k.c("#7A8F3A"); belly = k.c("#E8DFA8")
        for i in range(2):
            ell(ctx, 0, -(.07 + i * .1) * s, (.3 - i * .07) * s, (.1 - i * .015) * s)
            ctx.set_source_rgb(*body); ctx.fill_preserve(); ctx.set_source_rgb(*ink); ctx.set_line_width(lw); ctx.stroke()
        sw = math.sin(t * 2.2 + seed) * .08; hx, hy = (sw + .05) * s, -1.15 * s
        ctx.move_to(0, -.22 * s); ctx.curve_to(-.22 * s, -.55 * s, (.25 + sw) * s, -.8 * s, hx, hy)
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.set_source_rgb(*ink); ctx.set_line_width(.14 * s + 2 * lw); ctx.stroke_preserve()
        ctx.set_source_rgb(*body); ctx.set_line_width(.14 * s); ctx.stroke()
        ell(ctx, hx, hy + .06 * s, .22 * s, .27 * s)
        ctx.set_source_rgb(*body); ctx.fill_preserve(); ctx.set_source_rgb(*ink); ctx.set_line_width(lw); ctx.stroke()
        ell(ctx, hx, hy + .1 * s, .1 * s, .17 * s); ctx.set_source_rgb(*belly); ctx.fill()
        ell(ctx, hx + .03 * s, hy - .1 * s, .12 * s, .1 * s)
        ctx.set_source_rgb(*body); ctx.fill_preserve(); ctx.set_source_rgb(*ink); ctx.set_line_width(lw); ctx.stroke()
        for dx in (-.03, .07):
            ell(ctx, hx + dx * s, hy - .12 * s, .022 * s, .026 * s); ctx.set_source_rgb(*ink); ctx.fill()
        if (t * 1.3 + seed) % 1 < .3:
            ctx.move_to(hx + .14 * s, hy - .08 * s); ctx.line_to(hx + .26 * s, hy - .07 * s)
            ctx.set_source_rgb(.85, .15, .2); ctx.set_line_width(lw); ctx.stroke()
    return Sprite((x, 0, z), fn, r=1.4, shadow=.26)

def camera_keys(camera, background, i):
    interior = background in INTERIORS
    far = 5.4 if interior else 6.2
    near = 3.6
    yaw = 14 if i % 2 == 0 else -14
    if camera == "zoom-in":
        return [dict(u=0, look=(0, 1.0, 0), dist=far, yaw=yaw, pitch=8),
                dict(u=1, look=(0, 1.05, 0), dist=near, yaw=yaw // 2, pitch=6)]
    if camera == "zoom-out":
        return [dict(u=0, look=(0, 1.05, 0), dist=near, yaw=yaw // 2, pitch=6),
                dict(u=1, look=(0, 0.9, -0.5), dist=far + 0.6, yaw=-yaw, pitch=14)]
    if camera == "pan-left":
        return [dict(u=0, look=(0.5, 1.0, 0), dist=5.2, yaw=26, pitch=8),
                dict(u=1, look=(-0.5, 1.0, 0), dist=5.2, yaw=-20, pitch=8)]
    if camera == "pan-right":
        return [dict(u=0, look=(-0.5, 1.0, 0), dist=5.2, yaw=-26, pitch=8),
                dict(u=1, look=(0.5, 1.0, 0), dist=5.2, yaw=20, pitch=8)]
    if camera == "orbit":
        return [dict(u=0, look=(0, 1.0, 0), dist=5.0, yaw=-32, pitch=10),
                dict(u=0.5, dist=4.4, yaw=0, pitch=7),
                dict(u=1, dist=5.0, yaw=32, pitch=10)]
    return [dict(u=0, look=(0, 1.0, 0), dist=5.2, yaw=yaw, pitch=8),
            dict(u=1, dist=5.0, yaw=yaw - 4, pitch=8)]

SHOTS = json.loads(${py(JSON.stringify(shots))})

for i, shot in enumerate(SHOTS):
    d = shot["direction"]; t0, t1 = shot["t0"], shot["t1"]
    stage = STAGES.get(d["background"], STAGES["studio"])
    cam = camera_keys(d["camera"], d["background"], i)
    light = LIGHTS.get(d["background"], "golden" if i % 3 == 2 else "day")

    def make_fn(i=i, d=d, t0=t0, t1=t1):
        def fn(t):
            mood = MOODS.get(d["expression"], "neutral")
            action, prop = d["action"], d["prop"]
            hold = HOLD.get(prop)
            arms, talk, sit, jump, run = "hang", 0.0, False, 0.0, False
            pos = (0, 0)
            if action == "walk":
                pos = walk(t, t0 + 0.1, max(t0 + 0.4, t1 - 0.2), (-1.3, 0.5), (0.9, -0.4))
            elif action == "run":
                pos = walk(t, t0 + 0.1, max(t0 + 0.4, t1 - 0.2), (-1.6, 0.7), (1.2, -0.6))
                run, arms = True, "fists"
            elif action == "point": arms = "point"
            elif action == "jump":
                arms = "cheer"; jump = hop(t, t0 + 0.35) + hop(t, t0 + (t1 - t0) * 0.55)
            elif action == "shrug": arms = "shrug"
            elif action == "celebrate": arms = "cheer"; jump = hop(t, t0 + 0.4)
            elif action == "think": arms = "think"
            elif action == "sit": sit, arms = True, "hang"
            elif action == "wave": arms = "wave"
            elif action == "talk": arms, talk = "give", 0.9
            elif action == "phone": arms, hold, talk = "phone", "phone", 0.5
            elif action == "hold": arms = "hold"; hold = hold or "bag"
            if prop == "phone" and action not in ("phone", "walk", "run"):
                hold = "phone"
            out = []
            if sit: out.append(PROPS["chair"])
            if prop in PROPS and prop != "chair": out.append(PROPS[prop])
            if prop == "cobra": out.append(cobra(0.85, -0.5, t, seed=i))
            out.append(cast(d["character"], pos, t, mood=mood, arms=arms, hold=hold,
                            talk=talk, sit=sit, jump=jump, run=run))
            # A reacting companion on alternate scenes keeps frames alive.
            if i % 2 == 1 and action not in ("walk", "run", "sit"):
                buddy = "friend" if d["character"] != "friend" else "hero"
                out.append(cast(buddy, (-1.15, 0.55), t, face=1,
                                mood="happy" if mood in ("happy", "joy", "proud") else "neutral",
                                arms="wave" if action == "celebrate" else "hang"))
            if action == "celebrate":
                out.append(fx.confetti((0, 1.4, 0), t - t0 - 0.4, n=16, dur=1.6, spread=1.6))
            if prop in ("money", "coin"):
                out.append(fx.sparkle((0.9, 1.1, -0.7), t - t0 - 0.3, 0.5, dur=max(0.6, t1 - t0 - 0.4)))
            if d["expression"] == "thinking" or action == "think":
                out.append(fx.word((0.3, 2.1, 0), t - t0 - 0.5, "?"))
            return out
        return fn

    film.shot(t0, t1, stage, cam, light=light, blur=1 if d["background"] in INTERIORS else 0,
              name=shot["name"], trans="cut" if i == 0 else "fade")(make_fn())
    if i > 0:
        film.cue(t0 - 0.05, "whoosh", gain=0.6)

film.music("bounce", 0, None, 0.7)
if __name__ == "__main__":
    film.run()
`;
}

/**
 * Render a project with ToonKit.
 * @param {object} project {id, topic, scenes, voiceover?}
 * @param {object} opts {outDir, voiceoverPath?, timeoutMs?, fast?}
 * @returns {Promise<{file,durationSec,width,height,engine:'toon'}>}
 */
async function renderToonProject(project, opts = {}) {
  if (!toonAvailable()) throw toonUnavailableError();
  const scenes = ensureScenesDirection(
    (project.scenes && project.scenes.length)
      ? project.scenes.map((s) => ({ ...s }))
      : [{ narration: project.topic || 'Untitled', onScreenText: project.topic || '', durationSec: 6 }],
    project.topic || '',
  );

  const voicePath = opts.voiceoverPath && fs.existsSync(opts.voiceoverPath)
    ? path.resolve(opts.voiceoverPath) : null;
  let durations = scenes.map((s) => Math.max(1.2, Number(s.durationSec) || 6));
  if (voicePath) {
    // The voice is the clock: scale scene durations to its real length.
    const voiceSec = probeDurationSec(voicePath);
    if (voiceSec) {
      const sum = durations.reduce((a, b) => a + b, 0);
      durations = durations.map((d) => Math.max(0.8, (d / sum) * voiceSec));
      const scaled = durations.reduce((a, b) => a + b, 0);
      durations[durations.length - 1] += voiceSec - scaled;
    }
  }
  const durationSec = Math.round(durations.reduce((a, b) => a + b, 0) * 10) / 10;

  const outDir = opts.outDir || ROOT;
  fs.mkdirSync(outDir, { recursive: true });
  const workDir = path.join(outDir, `.toon-${project.id}`);
  fs.mkdirSync(workDir, { recursive: true });
  const outFile = path.join(outDir, `${project.id}.mp4`);
  const filmFile = path.join(workDir, 'film.py');
  fs.writeFileSync(filmFile, buildFilmPy({ scenes, durations, voicePath }));

  const fast = opts.fast ?? (process.env.TOON_FAST === '1');
  const args = [filmFile, 'all', '--out', outFile, ...(fast ? ['--fast'] : [])];
  const timeoutMs = Number(opts.timeoutMs || process.env.TOON_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;

  try {
    await new Promise((resolve, reject) => {
      const proc = spawn(toonPython(), args, { cwd: workDir, env: process.env });
      let tail = '';
      const keep = (d) => { tail = (tail + d).slice(-4000); };
      proc.stdout.on('data', keep);
      proc.stderr.on('data', keep);
      const timer = setTimeout(() => {
        proc.kill('SIGKILL');
        const err = new Error(
          `Character animation render timed out after ${Math.round(timeoutMs / 60000)} minutes. `
          + 'Try fewer/shorter scenes, or render in the browser instead.');
        err.code = 'TOON_TIMEOUT';
        err.status = 504;
        reject(err);
      }, timeoutMs);
      proc.on('error', (err) => {
        clearTimeout(timer);
        reject(err && err.code === 'ENOENT' ? toonUnavailableError()
          : new Error(`ToonKit renderer could not start: ${err.message}`));
      });
      proc.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0 && fs.existsSync(outFile)) resolve();
        else {
          const err = new Error(
            `Character animation render failed (exit ${code}). ${tail.trim().slice(-600)}`);
          err.code = 'TOON_RENDER_FAILED';
          err.status = 502;
          reject(err);
        }
      });
    });
  } finally {
    if (process.env.TOON_KEEP_WORK !== '1') {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
  return { file: outFile, durationSec, width: 1080, height: 1920, engine: 'toon' };
}

module.exports = {
  toonAvailable, toonUnavailableError, renderToonProject,
  buildFilmPy, romanCaption, probeDurationSec, TOONKIT_DIR,
};
