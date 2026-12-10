'use strict';
/**
 * Browser-side video renderer.
 *
 * Serverless hosts (Vercel) have no FFmpeg binary, so when the server
 * reports ffmpegAvailable:false the studio renders the video right in
 * the user's browser: animated scene cards drawn on a canvas, the
 * generated voiceover mixed in through WebAudio, captured with
 * canvas.captureStream + MediaRecorder (MP4 where the browser supports
 * it, WebM otherwise), then uploaded to the server so Completed Videos
 * and publishing work exactly like a server render.
 */
(function () {
  const FORMATS = {
    '9:16': { width: 1080, height: 1920 },
    '16:9': { width: 1920, height: 1080 },
    '1:1': { width: 1080, height: 1080 },
  };
  // Dark premium gradients, one per scene (matches the app theme and the
  // server renderer's palette).
  const GRADIENTS = [
    ['#0b1d3a', '#123b6d', '#7c5cff'],
    ['#101a3d', '#3a1d5e', '#22d3ee'],
    ['#062a33', '#0e4d64', '#34d399'],
    ['#1d1038', '#5e1d3a', '#f472b6'],
    ['#0a2e22', '#1d5e3a', '#a3e635'],
    ['#2e1a06', '#6d3b12', '#fbbf24'],
    ['#0b1d3a', '#1d3a5e', '#4f7cff'],
  ];
  const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans Devanagari", "Noto Sans", Arial, sans-serif';
  const MAX_DURATION_SEC = 240;

  function isSupported() {
    return typeof MediaRecorder !== 'undefined'
      && typeof HTMLCanvasElement !== 'undefined'
      && typeof HTMLCanvasElement.prototype.captureStream === 'function';
  }

  function pickMimeType() {
    const candidates = [
      'video/mp4;codecs=avc1.640028,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    for (const mime of candidates) {
      try { if (MediaRecorder.isTypeSupported(mime)) return mime; } catch { /* keep looking */ }
    }
    return '';
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let line = '';
    for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (ctx.measureText(trial).width > maxWidth && line) {
        lines.push(line);
        line = word;
        if (lines.length === maxLines) break;
      } else {
        line = trial;
      }
    }
    if (lines.length < maxLines && line) lines.push(line);
    // Ellipsis when text was truncated.
    const joined = lines.join(' ');
    if (joined.length < words.join(' ').length && lines.length) {
      let last = lines[lines.length - 1];
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1).trimEnd();
      }
      lines[lines.length - 1] = `${last}…`;
    }
    return lines;
  }

  const easeOut = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

  function drawScene(ctx, W, H, scene, index, sceneCount, localT, duration, topic, subtitleStyle, globalProgress) {
    const [c1, c2, accent] = GRADIENTS[index % GRADIENTS.length];
    const progress = duration > 0 ? Math.min(1, localT / duration) : 0;

    // Background gradient with a slow pan.
    const pan = (progress - 0.5) * W * 0.12;
    const bg = ctx.createLinearGradient(pan, 0, W + pan, H);
    bg.addColorStop(0, c1);
    bg.addColorStop(0.55, c2);
    bg.addColorStop(1, '#05070f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Decorative glowing orbs drifting/zooming so the frame is never static.
    const zoom = 1 + progress * 0.10;
    const orbs = [
      { x: 0.82, y: 0.14, r: 0.34, color: accent, a: 0.30 },
      { x: 0.10, y: 0.78, r: 0.40, color: '#4f7cff', a: 0.22 },
      { x: 0.65, y: 0.92, r: 0.26, color: accent, a: 0.16 },
    ];
    for (const orb of orbs) {
      const ox = (orb.x + Math.sin(progress * Math.PI * 2 + index) * 0.02) * W;
      const oy = (orb.y - progress * 0.03) * H;
      const orad = orb.r * Math.min(W, H) * zoom;
      const glow = ctx.createRadialGradient(ox, oy, 0, ox, oy, orad);
      glow.addColorStop(0, orb.color);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.globalAlpha = orb.a;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ox, oy, orad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle dot grid.
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    const step = Math.round(W / 18);
    const drift = Math.round(progress * step);
    for (let x = step / 2; x < W; x += step) {
      for (let y = step / 2 - drift; y < H; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, Math.max(2, W / 540), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    const margin = Math.round(W * 0.07);
    const enter = easeOut(localT / 0.45);

    // Top pill: topic (left) + scene counter (right).
    const pillH = Math.round(H * 0.038);
    const pillY = Math.round(H * 0.045);
    ctx.save();
    ctx.globalAlpha = enter;
    ctx.font = `600 ${Math.round(W / 34)}px ${FONT}`;
    const topicText = wrapLines(ctx, topic || 'AI Video Studio', W * 0.62, 1)[0] || '';
    const topicW = ctx.measureText(topicText).width + W * 0.07;
    ctx.fillStyle = 'rgba(5,7,15,0.55)';
    roundRectPath(ctx, margin, pillY, topicW, pillH, pillH / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#eef1fb';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(topicText, margin + W * 0.035, pillY + pillH / 2 + 1);

    const counter = `${index + 1} / ${sceneCount}`;
    const counterW = ctx.measureText(counter).width + W * 0.06;
    ctx.fillStyle = 'rgba(5,7,15,0.55)';
    roundRectPath(ctx, W - margin - counterW, pillY, counterW, pillH, pillH / 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9aa7c7';
    ctx.textAlign = 'center';
    ctx.fillText(counter, W - margin - counterW / 2, pillY + pillH / 2 + 1);
    ctx.restore();

    // Accent rule + big on-screen text, sliding/fading in.
    const slide = (1 - enter) * H * 0.025;
    ctx.save();
    ctx.globalAlpha = enter;
    ctx.translate(0, slide);
    const titleSize = Math.round(W / 10.5);
    ctx.font = `800 ${titleSize}px ${FONT}`;
    const titleLines = wrapLines(ctx, scene.onScreenText || topic || '', W - margin * 2, 4);
    const titleLineH = titleSize * 1.16;
    const titleBlockH = titleLines.length * titleLineH;
    const titleY = H * 0.40 - titleBlockH / 2;

    ctx.fillStyle = accent;
    roundRectPath(ctx, W / 2 - W * 0.055, titleY - H * 0.035, W * 0.11, Math.max(6, H * 0.006), 4);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#ffffff';
    titleLines.forEach((line, i) => {
      ctx.fillText(line, W / 2, titleY + i * titleLineH);
    });
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Visual prompt card under the title.
    const visual = String(scene.visualPrompt || scene.visual || '').trim();
    if (visual) {
      const vSize = Math.round(W / 36);
      ctx.font = `500 ${vSize}px ${FONT}`;
      const vLines = wrapLines(ctx, visual, W - margin * 2 - W * 0.08, 3);
      const vLineH = vSize * 1.35;
      const cardH = vLines.length * vLineH + H * 0.035;
      const cardY = titleY + titleBlockH + H * 0.035;
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      roundRectPath(ctx, margin, cardY, W - margin * 2, cardH, 28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#c6d0ec';
      vLines.forEach((line, i) => {
        ctx.fillText(line, W / 2, cardY + H * 0.0175 + i * vLineH);
      });
    }
    ctx.restore();

    // Subtitle per chosen style.
    const style = String(subtitleStyle || 'pill').toLowerCase();
    const narration = String(scene.narration || '').trim();
    if (narration && style !== 'none' && style !== 'off') {
      const bold = style === 'bold';
      const minimal = style === 'minimal';
      const top = style === 'top-pill';
      const subSize = Math.round(W / (bold ? 21 : minimal ? 30 : 26));
      ctx.save();
      ctx.globalAlpha = Math.min(1, enter + 0.2);
      ctx.font = `${bold ? 800 : 700} ${subSize}px ${FONT}`;
      const subLines = wrapLines(ctx, narration, W - margin * 2 - W * 0.07, 3);
      const subLineH = subSize * 1.28;
      const blockH = subLines.length * subLineH;
      const padY = H * 0.016;
      const boxY = top ? H * 0.115 : H - H * 0.075 - blockH - padY * 2;
      if (!minimal) {
        ctx.fillStyle = bold ? 'rgba(0,0,0,0.78)' : 'rgba(5,7,15,0.62)';
        roundRectPath(ctx, margin * 0.8, boxY, W - margin * 1.6, blockH + padY * 2, 26);
        ctx.fill();
        if (!bold) {
          ctx.strokeStyle = 'rgba(255,255,255,0.14)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      if (minimal) {
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 3;
      }
      if (style === 'karaoke') {
        // Highlight words as the scene progresses.
        const allWords = subLines.join(' ').split(' ').filter(Boolean);
        const active = Math.floor(progress * allWords.length);
        let wordIndex = 0;
        subLines.forEach((line, li) => {
          const words = line.split(' ');
          const widths = words.map((w) => ctx.measureText(w).width);
          const spaceW = ctx.measureText(' ').width;
          const totalW = widths.reduce((a, b) => a + b, 0) + spaceW * (words.length - 1);
          let x = W / 2 - totalW / 2;
          ctx.textAlign = 'left';
          words.forEach((word, wi) => {
            ctx.fillStyle = wordIndex <= active ? '#22d3ee' : '#ffffff';
            ctx.fillText(word, x, boxY + padY + li * subLineH);
            x += widths[wi] + spaceW;
            wordIndex += 1;
          });
        });
      } else {
        ctx.fillStyle = bold ? '#fde047' : '#ffffff';
        subLines.forEach((line, i) => {
          ctx.fillText(line, W / 2, boxY + padY + i * subLineH);
        });
      }
      ctx.restore();
    }

    // Overall progress bar.
    const barH = Math.max(6, Math.round(H * 0.005));
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, H - barH, W, barH);
    const barGrad = ctx.createLinearGradient(0, 0, W, 0);
    barGrad.addColorStop(0, '#7c5cff');
    barGrad.addColorStop(0.52, '#4f7cff');
    barGrad.addColorStop(1, '#22d3ee');
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, H - barH, W * Math.min(1, Math.max(0, globalProgress)), barH);
  }

  /**
   * Render a project in the browser.
   * @param {object} project full project (scenes, voiceover, topic, options)
   * @param {object} opts { format, subtitleStyle, container, onProgress }
   * @returns {Promise<{blob, mimeType, ext, durationSec, width, height, format}>}
   */
  async function renderProjectVideo(project, opts = {}) {
    if (!isSupported()) {
      throw new Error('This browser cannot record video (MediaRecorder unavailable). '
        + 'Try Chrome or Edge, or run the studio with Docker for server rendering.');
    }
    const format = FORMATS[opts.format] ? opts.format : (project.options?.format || '9:16');
    const { width: W, height: H } = FORMATS[format];
    const subtitleStyle = opts.subtitleStyle || project.options?.subtitleStyle || 'pill';
    const scenes = (project.scenes && project.scenes.length)
      ? project.scenes
      : [{ onScreenText: project.topic || 'Untitled', narration: '', durationSec: 10 }];
    let durations = scenes.map((s) => Math.min(30, Math.max(2.5, Number(s.durationSec) || 8)));
    let total = durations.reduce((a, b) => a + b, 0);

    // Voiceover audio (optional): decode first so timing can match it.
    let audioCtx = null;
    let audioBuffer = null;
    const voiceoverUrl = project.voiceover && project.voiceover.url;
    if (voiceoverUrl) {
      try {
        const res = await fetch(voiceoverUrl);
        if (res.ok) {
          const data = await res.arrayBuffer();
          audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          audioBuffer = await audioCtx.decodeAudioData(data);
        }
      } catch { audioBuffer = null; }
    }
    if (audioBuffer && audioBuffer.duration > total) {
      const target = Math.min(audioBuffer.duration, MAX_DURATION_SEC);
      const scale = target / total;
      durations = durations.map((d) => d * scale);
      total = target;
    }
    if (total > MAX_DURATION_SEC) {
      const scale = MAX_DURATION_SEC / total;
      durations = durations.map((d) => d * scale);
      total = MAX_DURATION_SEC;
    }
    const starts = [];
    durations.reduce((acc, d, i) => { starts[i] = acc; return acc + d; }, 0);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.className = 'browser-render-canvas';
    if (opts.container) {
      opts.container.innerHTML = '';
      opts.container.appendChild(canvas);
    }
    const ctx = canvas.getContext('2d');

    const stream = canvas.captureStream(30);
    // Audio track: real voiceover, or a silent track for player compatibility.
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { audioCtx = null; }
    }
    let audioSource = null;
    if (audioCtx) {
      try {
        await audioCtx.resume();
        const destination = audioCtx.createMediaStreamDestination();
        if (audioBuffer) {
          audioSource = audioCtx.createBufferSource();
          audioSource.buffer = audioBuffer;
          const gain = audioCtx.createGain();
          gain.gain.value = 1;
          audioSource.connect(gain);
          gain.connect(destination);
        } else {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          gain.gain.value = 0;
          osc.connect(gain);
          gain.connect(destination);
          audioSource = osc;
        }
        destination.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
      } catch { audioSource = null; }
    }

    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: 10_000_000,
      audioBitsPerSecond: 160_000,
    });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });

    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
    // Paint the first frame before recording starts.
    drawScene(ctx, W, H, scenes[0], 0, scenes.length, 0, durations[0], project.topic, subtitleStyle, 0);

    recorder.start(250);
    const startedAt = performance.now();
    if (audioSource) {
      try { audioSource.start(); } catch { /* already started */ }
    }

    await new Promise((resolve) => {
      const frame = () => {
        const elapsed = (performance.now() - startedAt) / 1000;
        if (elapsed >= total) { resolve(); return; }
        let index = starts.findIndex((start, i) => elapsed < start + durations[i]);
        if (index === -1) index = scenes.length - 1;
        const localT = elapsed - starts[index];
        drawScene(ctx, W, H, scenes[index], index, scenes.length,
          localT, durations[index], project.topic, subtitleStyle, elapsed / total);
        // Crossfade into the next scene in the last 0.4s.
        const remaining = durations[index] - localT;
        if (remaining < 0.4 && index + 1 < scenes.length) {
          ctx.save();
          ctx.globalAlpha = 1 - remaining / 0.4;
          drawScene(ctx, W, H, scenes[index + 1], index + 1, scenes.length,
            0, durations[index + 1], project.topic, subtitleStyle, elapsed / total);
          ctx.restore();
        }
        onProgress({
          percent: Math.min(100, Math.round((elapsed / total) * 100)),
          sceneIndex: index,
          sceneCount: scenes.length,
          elapsedSec: elapsed,
          totalSec: total,
        });
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });

    // Final frame at 100%.
    const last = scenes.length - 1;
    drawScene(ctx, W, H, scenes[last], last, scenes.length,
      durations[last], durations[last], project.topic, subtitleStyle, 1);
    onProgress({ percent: 100, sceneIndex: last, sceneCount: scenes.length, elapsedSec: total, totalSec: total });
    await new Promise((r) => setTimeout(r, 200));
    recorder.stop();
    await stopped;
    if (audioCtx) { try { await audioCtx.close(); } catch { /* ignore */ } }

    const type = recorder.mimeType || mimeType || 'video/webm';
    const blob = new Blob(chunks, { type });
    if (!blob.size) throw new Error('Browser recording produced an empty file. Keep this tab visible and try again.');
    return {
      blob,
      mimeType: type,
      ext: type.includes('mp4') ? 'mp4' : 'webm',
      durationSec: Math.round(total * 10) / 10,
      width: W,
      height: H,
      format,
    };
  }

  window.BrowserRender = { renderProjectVideo, isSupported, FORMATS };
})();
