'use strict';
/**
 * FFmpeg renderer.
 *
 * Turns planned scenes into a real, playable MP4 (H.264 + AAC):
 * one animated scene card per scene (gradient-style solid background,
 * big on-screen text, subtitle pill with the narration line), concatenated
 * in order, with the generated voiceover mixed in when present
 * (otherwise a silent AAC track so players/editors stay happy).
 *
 * This is the honest standalone equivalent of the hosted studio's export:
 * scene keyframe prompts are generated for AI image/video tools, and the
 * built-in render is a narrated, subtitled motion slideshow.
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const FORMATS = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
};

const PALETTE = ['0x0B1D3A', '0x123B6D', '0x0E4D64', '0x3A1D5E', '0x5E1D3A', '0x1D5E3A', '0x6D3B12'];

function fontFile() {
  const candidates = [
    process.env.FONT_FILE,
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  ].filter(Boolean);
  return candidates.find((f) => fs.existsSync(f)) || null;
}

/**
 * FFmpeg availability. Serverless hosts (e.g. Vercel) have no ffmpeg
 * binary, so the API reports this and the frontend falls back to
 * rendering the video in the user's browser instead.
 * Set FFMPEG_PATH to point at a specific binary.
 */
function ffmpegPath() {
  return process.env.FFMPEG_PATH || 'ffmpeg';
}
let ffmpegCheckCache = { at: 0, available: null };
function ffmpegAvailable() {
  const now = Date.now();
  if (ffmpegCheckCache.available !== null && now - ffmpegCheckCache.at < 10000) {
    return ffmpegCheckCache.available;
  }
  let available = false;
  try {
    const probe = spawnSync(ffmpegPath(), ['-version'], { timeout: 5000 });
    available = !probe.error && probe.status === 0;
  } catch { available = false; }
  ffmpegCheckCache = { at: now, available };
  return available;
}
function ffmpegMissingError() {
  const err = new Error(
    'Server rendering is unavailable on this host (no FFmpeg binary, e.g. Vercel serverless). '
    + 'The video will be rendered in your browser instead.');
  err.code = 'FFMPEG_MISSING';
  err.status = 503;
  return err;
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath(), ['-y', '-v', 'error', ...args]);
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d; });
    proc.on('error', (err) => reject(
      err && err.code === 'ENOENT' ? ffmpegMissingError() : new Error(`ffmpeg not available: ${err.message}`)));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg failed (exit ${code}): ${stderr.slice(-500)}`));
    });
  });
}

function wrapText(text, maxChars) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars && line) { lines.push(line); line = w; }
    else line = (line + ' ' + w).trim();
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

/** Subtitle styles: pill (default), minimal, bold, top-pill, none. */
const SUBTITLE_STYLES = {
  pill: { box: 'black@0.55', boxBorder: 18, color: 'white', sizeDiv: 26, top: false, shadow: false },
  classic: { box: 'black@0.55', boxBorder: 18, color: 'white', sizeDiv: 26, top: false, shadow: false },
  'top-pill': { box: 'black@0.55', boxBorder: 18, color: 'white', sizeDiv: 26, top: true, shadow: false },
  minimal: { box: null, boxBorder: 0, color: 'white', sizeDiv: 30, top: false, shadow: true },
  bold: { box: 'black@0.75', boxBorder: 22, color: 'yellow', sizeDiv: 21, top: false, shadow: false },
  none: null,
  off: null,
};

function subtitleStyleFor(name) {
  const key = String(name || 'pill').toLowerCase();
  return key in SUBTITLE_STYLES ? SUBTITLE_STYLES[key] : SUBTITLE_STYLES.pill;
}

/**
 * Render a project to MP4.
 * @param {object} project - { id, topic, scenes: [{onScreenText, narration, durationSec}] }
 * @param {object} opts - { format: '9:16'|'16:9'|'1:1', voiceoverPath?: string, outDir: string, subtitleStyle?: string }
 * @returns {Promise<{file: string, durationSec: number, width: number, height: number}>}
 */
async function renderProject(project, opts) {
  if (!ffmpegAvailable()) throw ffmpegMissingError();
  const fmt = FORMATS[opts.format] || FORMATS['9:16'];
  const scenes = (project.scenes && project.scenes.length)
    ? project.scenes
    : [{ onScreenText: project.topic || 'Untitled', narration: '', durationSec: 10 }];
  const workDir = path.join(opts.outDir, `.render-${project.id}`);
  fs.mkdirSync(workDir, { recursive: true });
  const font = fontFile();
  const segmentFiles = [];
  let totalDuration = 0;

  try {
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const dur = Math.max(3, Number(scene.durationSec) || 8);
      totalDuration += dur;
      const titleFile = path.join(workDir, `title-${i}.txt`);
      const subFile = path.join(workDir, `sub-${i}.txt`);
      fs.writeFileSync(titleFile, wrapText(scene.onScreenText || project.topic || '', 18));
      fs.writeFileSync(subFile, wrapText(scene.narration || '', 34));
      const seg = path.join(workDir, `seg-${i}.mp4`);
      const bg = PALETTE[i % PALETTE.length];
      const titleSize = Math.round(fmt.width / 11);
      const subStyle = subtitleStyleFor(opts.subtitleStyle || project.options?.subtitleStyle);
      const filters = [
        `drawbox=x=0:y=0:w=iw:h=${Math.round(fmt.height * 0.12)}:color=black@0.35:t=fill`,
      ];
      if (font) {
        filters.push(
          `drawtext=fontfile=${font}:textfile=${titleFile}:fontsize=${titleSize}:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2-${Math.round(fmt.height * 0.08)}:line_spacing=14`,
        );
        if (subStyle && scene.narration) {
          const subSize = Math.round(fmt.width / subStyle.sizeDiv);
          const subY = subStyle.top
            ? Math.round(fmt.height * 0.14)
            : `h-text_h-${Math.round(fmt.height * 0.09)}`;
          const box = subStyle.box ? `:box=1:boxcolor=${subStyle.box}:boxborderw=${subStyle.boxBorder}` : '';
          const shadow = subStyle.shadow ? ':shadowcolor=black@0.8:shadowx=3:shadowy=3' : '';
          filters.push(
            `drawtext=fontfile=${font}:textfile=${subFile}:fontsize=${subSize}:fontcolor=${subStyle.color}${box}${shadow}:x=(w-text_w)/2:y=${subY}:line_spacing=10`,
          );
        }
      }
      await runFfmpeg([
        '-f', 'lavfi', '-i', `color=c=${bg}:s=${fmt.width}x${fmt.height}:r=30:d=${dur}`,
        '-vf', filters.join(','),
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20',
        '-t', String(dur), seg,
      ]);
      segmentFiles.push(seg);
    }

    const listFile = path.join(workDir, 'concat.txt');
    fs.writeFileSync(listFile, segmentFiles.map((f) => `file '${f}'`).join('\n'));
    const silentVideo = path.join(workDir, 'video.mp4');
    await runFfmpeg(['-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', silentVideo]);

    const outFile = path.join(opts.outDir, `${project.id}.mp4`);
    if (opts.voiceoverPath && fs.existsSync(opts.voiceoverPath)) {
      await runFfmpeg([
        '-i', silentVideo, '-i', opts.voiceoverPath,
        '-map', '0:v', '-map', '1:a',
        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k',
        '-shortest', '-movflags', '+faststart', outFile,
      ]);
    } else {
      await runFfmpeg([
        '-i', silentVideo,
        '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
        '-map', '0:v', '-map', '1:a',
        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
        '-shortest', '-movflags', '+faststart', outFile,
      ]);
    }
    return { file: outFile, durationSec: totalDuration, width: fmt.width, height: fmt.height };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

module.exports = { renderProject, FORMATS, SUBTITLE_STYLES, ffmpegAvailable, ffmpegMissingError };
