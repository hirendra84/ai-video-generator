'use strict';
/**
 * Browser-side video renderer.
 *
 * Serverless hosts (Vercel) have no FFmpeg binary, so when the server
 * reports ffmpegAvailable:false the studio renders the video right in
 * the user's browser: the generated voiceover is mixed in through
 * WebAudio, frames are captured with canvas.captureStream +
 * MediaRecorder (MP4 where the browser supports it, WebM otherwise),
 * then uploaded to the server so Completed Videos and publishing work
 * exactly like a server render.
 *
 * Two drawing engines:
 *  - 'toon' (default): animated bean-head characters acting out each
 *    scene. Scenes may carry scene.direction = { character, expression,
 *    action, background, prop, camera }; missing/invalid fields are
 *    derived deterministically from the topic + scene index (with
 *    keyword hints from the scene text), so the same project always
 *    renders the same way and consecutive scenes never look identical.
 *    A scene.imageUrl, when present, is preloaded and used as the
 *    background (dark overlay) instead of the drawn set.
 *  - 'template': the original animated gradient scene-card look.
 *
 * Video templates (lib/video-templates.js, fetched via
 * GET /api/video-templates) can be passed as opts.template: palette,
 * transition style/duration, caption style, typography scale and
 * progress-bar colours then follow the template. Rendering quality
 * (opts.quality: auto|high|balanced|lite) caps the internal canvas
 * resolution to keep load low; frames are paced to 30fps and the
 * clock pauses while the tab is hidden. The WebGPU renderer
 * (public/webgpu-render.js) reuses prepareRender/recordCanvas and the
 * scene drawing functions through BrowserRender._internals.
 *
 * No external assets or fonts; everything is drawn with canvas shapes.
 */
(function () {
  const FORMATS = {
    '9:16': { width: 1080, height: 1920 },
    '16:9': { width: 1920, height: 1080 },
    '1:1': { width: 1080, height: 1080 },
  };
  // Dark premium gradients, one per scene (template engine; matches the
  // app theme and the server renderer's palette).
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
  const FPS = 30;

  /* ------------------------------------------------------------------ */
  /* Quality / low-load controls                                         */
  /* ------------------------------------------------------------------ */
  // Internal render scale per quality. Balanced (720x1280 for 9:16) is
  // the sweet spot: sharp on phones, roughly half the pixels of High.
  const QUALITY_SCALES = { high: 1, balanced: 2 / 3, lite: 0.5 };
  const QUALITY_BITRATES = { high: 10_000_000, balanced: 6_000_000, lite: 3_500_000 };

  /**
   * Resolve 'auto' quality from device hints (injectable for tests).
   * Unknown devices get Balanced, never High, to keep load low.
   */
  function resolveQuality(quality, env) {
    const q = String(quality || 'auto').toLowerCase();
    if (QUALITY_SCALES[q]) return q;
    const e = env || (typeof navigator !== 'undefined' ? navigator : {});
    const mem = Number(e.deviceMemory) || 0;
    const cores = Number(e.hardwareConcurrency) || 0;
    if ((mem && mem <= 2) || (cores && cores <= 2)) return 'lite';
    if (mem >= 8 && cores >= 8) return 'high';
    return 'balanced';
  }

  /** Internal canvas size for a format at a resolved quality. */
  function internalSize(format, quality) {
    const base = FORMATS[format] || FORMATS['9:16'];
    const scale = QUALITY_SCALES[resolveQuality(quality)] || QUALITY_SCALES.balanced;
    const even = (n) => Math.max(2, Math.round(n / 2) * 2);
    return { width: even(base.width * scale), height: even(base.height * scale), scale };
  }

  /* ------------------------------------------------------------------ */
  /* Template transitions + caption timing                               */
  /* ------------------------------------------------------------------ */
  const TRANSITION_STYLES = ['fade', 'slide', 'zoom', 'wipe', 'none'];

  /** Normalised transition for a template (defaults: 0.45s fade). */
  function templateTransition(template) {
    const t = (template && template.transition) || {};
    const style = TRANSITION_STYLES.includes(String(t.style || '').toLowerCase())
      ? String(t.style).toLowerCase() : 'fade';
    const durationSec = Math.min(1.2, Math.max(0.15, Number(t.durationSec) || 0.45));
    return { style, durationSec };
  }

  /**
   * Eased transition progress (0..1) for the incoming scene, or null
   * when no transition is active at this point in the scene.
   */
  function transitionProgress(localT, duration, template, hasNext) {
    if (!hasNext) return null;
    const { style, durationSec } = templateTransition(template);
    if (style === 'none') return null;
    const remaining = duration - localT;
    if (remaining >= durationSec || remaining < 0) return null;
    return { style, progress: easeInOut(1 - remaining / durationSec) };
  }

  /** Caption entrance/exit alpha: fade+settle in, gentle fade out. */
  function captionAlpha(localT, duration) {
    const enter = easeOut(localT / 0.35);
    const remaining = duration - localT;
    const exit = remaining < 0.3 ? Math.max(0, remaining / 0.3) : 1;
    return Math.min(enter, exit);
  }

  /**
   * Draw the current scene, then the next scene through the template
   * transition (fade/slide/zoom/wipe) when one is active. drawScene
   * is (index, localT, globalProgress) => void and must honour
   * ctx.globalAlpha/transforms, which both scene engines do.
   */
  function drawSceneTransition(ctx, W, H, drawScene, index, localT, duration, template, globalProgress, sceneCount) {
    drawScene(index, localT, globalProgress);
    const tr = transitionProgress(localT, duration, template, index + 1 < sceneCount);
    if (!tr) return;
    const p = tr.progress;
    ctx.save();
    if (tr.style === 'fade') {
      ctx.globalAlpha = p;
    } else if (tr.style === 'slide') {
      // Subtle editorial slide: small offset + fade, never a full swipe.
      ctx.globalAlpha = Math.min(1, p * 1.6);
      ctx.translate((1 - p) * W * 0.16, 0);
    } else if (tr.style === 'zoom') {
      ctx.globalAlpha = p;
      const scale = 1.05 - 0.05 * p;
      ctx.translate(W / 2, H / 2);
      ctx.scale(scale, scale);
      ctx.translate(-W / 2, -H / 2);
    } else if (tr.style === 'wipe') {
      ctx.beginPath();
      ctx.rect(0, 0, W * p, H);
      ctx.clip();
    }
    drawScene(index + 1, 0, globalProgress);
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Toon direction enums                                                */
  /* ------------------------------------------------------------------ */
  const ENUMS = {
    character: ['hero', 'friend', 'officer', 'woman', 'kid', 'elder', 'merchant', 'scientist'],
    expression: ['happy', 'shocked', 'thinking', 'angry', 'sad', 'confident', 'neutral', 'scared', 'excited'],
    action: ['walk', 'point', 'jump', 'shrug', 'celebrate', 'think', 'run', 'sit', 'wave', 'talk', 'phone', 'hold'],
    background: ['city', 'station', 'office', 'home', 'market', 'village', 'studio', 'nature', 'night'],
    prop: ['none', 'phone', 'money', 'cobra', 'train', 'laptop', 'chart', 'coin', 'bag', 'book'],
    camera: ['static', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'orbit'],
  };

  // Character variants: outfit palettes rotate with the scene seed, so
  // the same character does not wear the same colours in every video.
  const CHARACTERS = {
    hero:      { outfits: ['#2563eb', '#0ea5a4', '#7c3aed', '#dc2626'], pants: '#1e293b', hair: '#2b2118', accessory: 'cap', scale: 1 },
    friend:    { outfits: ['#f97316', '#eab308', '#ec4899', '#22c55e'], pants: '#334155', hair: '#171310', accessory: 'hair', scale: 0.98 },
    officer:   { outfits: ['#1e3a8a', '#334155', '#14532d'], pants: '#172554', hair: '#1f2937', accessory: 'officer-cap', moustache: '#1f2937', scale: 1.02 },
    woman:     { outfits: ['#db2777', '#7c3aed', '#0891b2', '#ea580c'], pants: '#831843', hair: '#241611', accessory: 'bun', dress: true, scale: 0.97 },
    kid:       { outfits: ['#facc15', '#22c55e', '#38bdf8', '#fb7185'], pants: '#2563eb', hair: '#2b2118', accessory: 'kid-cap', scale: 0.72 },
    elder:     { outfits: ['#e7e5e4', '#fde68a', '#bae6fd'], pants: '#78716c', hair: '#e5e7eb', accessory: 'glasses', moustache: '#f3f4f6', scale: 0.94, hunched: true },
    merchant:  { outfits: ['#059669', '#b45309', '#be123c', '#0f766e'], pants: '#44403c', hair: '#2b2118', accessory: 'turban', moustache: '#2b2118', scale: 1 },
    scientist: { outfits: ['#f8fafc', '#e0f2fe', '#fef9c3'], pants: '#475569', hair: '#6b7280', accessory: 'scientist', coat: true, scale: 1 },
  };
  const SKIN_TONES = ['#f2c29b', '#e0a878', '#c07f4e', '#8a5a34'];

  /* ------------------------------------------------------------------ */
  /* Seeded variation                                                    */
  /* ------------------------------------------------------------------ */

  /** Deterministic 32-bit hash of a string (FNV-1a + finalizer). */
  function hashSeed(str) {
    const s = String(str == null ? '' : str);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x7feb352d);
    h ^= h >>> 15;
    return h >>> 0;
  }

  /** Small deterministic PRNG (mulberry32) seeded from hashSeed. */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function validEnum(value, list) {
    const v = String(value == null ? '' : value).trim().toLowerCase();
    return list.includes(v) ? v : null;
  }

  // Keyword hints: when the scene text clearly names a place, prop or
  // person, the derived direction follows the story instead of rotating
  // blindly. Hints only fill fields the caller left missing/invalid.
  const KEYWORD_HINTS = {
    character: [
      [/\b(police|officer|cop|inspector|constable)\b/, 'officer'],
      [/\b(scientist|doctor|professor|researcher|lab)\b/, 'scientist'],
      [/\b(shopkeeper|merchant|seller|vendor|dukandaar|dukaan)\b/, 'merchant'],
      [/\b(child|kid|boy|girl|student|bachcha)\b/, 'kid'],
      [/\b(old man|elder|grandfather|grandmother|dada|dadi|buzurg)\b/, 'elder'],
      [/\b(woman|mother|wife|sister|aunty|mahila)\b/, 'woman'],
      [/\b(friend|dost|bhai)\b/, 'friend'],
    ],
    expression: [
      [/\b(shock|shocking|scam|fraud|cheat|dhokha|hairan)\b/, 'shocked'],
      [/\b(scared|fear|danger|dar|khatra)\b/, 'scared'],
      [/\b(angry|anger|gussa)\b/, 'angry'],
      [/\b(sad|loss|lost|fail|dukh|nuksan)\b/, 'sad'],
      [/\b(success|win|won|profit|khushi|jeet)\b/, 'excited'],
      [/\b(happy|smile|good news)\b/, 'happy'],
      [/\b(think|why|how|secret|raaz|socho|kyun|kaise)\b/, 'thinking'],
      [/\b(confident|trust|safe|secure|bharosa)\b/, 'confident'],
    ],
    action: [
      [/\b(run|running|hurry|fast|bhaag|jaldi)\b/, 'run'],
      [/\b(walk|walking|goes|going|chalta|chal)\b/, 'walk'],
      [/\b(jump|jumping|kood)\b/, 'jump'],
      [/\b(celebrate|celebration|party|jeet gaya)\b/, 'celebrate'],
      [/\b(call|phone call|calling|phone par)\b/, 'phone'],
      [/\b(point|points|look at this|dekho|yeh dekho)\b/, 'point'],
      [/\b(sit|sits|sitting|baitha)\b/, 'sit'],
      [/\b(wave|hello|hi everyone|namaste)\b/, 'wave'],
      [/\b(think|thinking|soch)\b/, 'think'],
      [/\b(shrug|don't know|pata nahi|maloom nahi)\b/, 'shrug'],
      [/\b(hold|holds|holding|pakda)\b/, 'hold'],
      [/\b(say|says|talk|talking|bola|kehta)\b/, 'talk'],
    ],
    background: [
      [/\b(train|station|railway|platform|metro)\b/, 'station'],
      [/\b(office|bank|company|desk job)\b/, 'office'],
      [/\b(home|house|ghar|kitchen|room)\b/, 'home'],
      [/\b(market|bazaar|shop|mall|dukaan)\b/, 'market'],
      [/\b(village|gaon|farm|khet)\b/, 'village'],
      [/\b(night|raat|midnight|dark)\b/, 'night'],
      [/\b(forest|park|river|mountain|nature|ped)\b/, 'nature'],
      [/\b(city|traffic|road|sheher|street)\b/, 'city'],
      [/\b(studio|recording|camera)\b/, 'studio'],
    ],
    prop: [
      [/\b(cobra|snake|saanp|naag)\b/, 'cobra'],
      [/\b(train|railway)\b/, 'train'],
      [/\b(phone|mobile|smartphone|call)\b/, 'phone'],
      [/\b(laptop|computer)\b/, 'laptop'],
      [/\b(chart|graph|growth|rising|badhta)\b/, 'chart'],
      [/\b(coin|sikka|coins)\b/, 'coin'],
      [/\b(money|cash|rupee|rupees|paisa|paise|salary|payment|upi)\b/, 'money'],
      [/\b(bag|shopping|jhola)\b/, 'bag'],
      [/\b(book|kitaab|study|padhai)\b/, 'book'],
    ],
  };

  function keywordHint(field, text) {
    const rules = KEYWORD_HINTS[field] || [];
    for (const [pattern, value] of rules) {
      if (pattern.test(text)) return value;
    }
    return null;
  }

  /**
   * Resolve a scene's direction. Valid caller-supplied fields are kept
   * as-is; missing/invalid fields are derived deterministically from
   * hash(topic) + scene index (keyword hints first, then seeded
   * rotations with coprime strides, so consecutive derived scenes
   * always differ). Returns exactly the six direction fields.
   */
  function deriveDirection(scene, index, topic) {
    return deriveDirectionInner(scene, index, topic, true);
  }

  function deriveDirectionInner(scene, index, topic, checkPrevious) {
    const sc = scene && typeof scene === 'object' ? scene : {};
    const i = Math.max(0, Math.floor(Number(index) || 0));
    const topicStr = String(topic != null ? topic : (sc.topic || ''));
    const given = sc.direction && typeof sc.direction === 'object' ? sc.direction : {};
    const text = [topicStr, sc.onScreenText, sc.narration, sc.visualPrompt, sc.visual]
      .filter(Boolean).join(' ').toLowerCase();
    const topicSeed = hashSeed(topicStr || 'untitled');
    const sceneSeed = hashSeed(`${topicStr}|${i}`);

    const specified = {};
    for (const field of Object.keys(ENUMS)) specified[field] = validEnum(given[field], ENUMS[field]);

    // One protagonist per topic for continuity; a supporting character
    // takes the lead every few scenes so the cast still varies.
    const mains = ['hero', 'hero', 'woman', 'friend', 'kid', 'merchant', 'scientist', 'elder'];
    const main = mains[topicSeed % mains.length];
    const supports = ['friend', 'officer', 'woman', 'merchant', 'elder', 'scientist'];
    let support = supports[(topicSeed >>> 3) % supports.length];
    if (support === main) support = main === 'friend' ? 'officer' : 'friend';

    // Rotation orders are story-flavoured; strides are coprime with the
    // list lengths so every step lands on a different value.
    const exprOrder = ['happy', 'shocked', 'excited', 'scared', 'angry', 'thinking', 'neutral', 'sad', 'confident'];
    const actionOrder = ['talk', 'point', 'walk', 'think', 'hold', 'wave', 'jump', 'shrug', 'phone', 'celebrate', 'sit', 'run'];
    const bgOrder = ['studio', 'city', 'home', 'office', 'market', 'station', 'village', 'nature', 'night'];
    const cameraOrder = ['zoom-in', 'static', 'pan-left', 'orbit', 'zoom-out', 'pan-right'];
    const holdProps = ['money', 'chart', 'coin', 'bag', 'book', 'laptop', 'phone'];
    const sideProps = ['chart', 'money', 'laptop', 'coin', 'book', 'bag', 'phone'];

    const action = specified.action
      || keywordHint('action', text)
      || actionOrder[(topicSeed % actionOrder.length + i * 5) % actionOrder.length];

    let prop = specified.prop || keywordHint('prop', text);
    if (!prop) {
      // Cobra/train only appear when the story names them; other props
      // rotate in beside (or in the hands of) the character.
      if (action === 'phone') prop = 'phone';
      else if (action === 'hold') prop = holdProps[(sceneSeed >>> 4) % holdProps.length];
      else if (i % 3 === 1) prop = sideProps[(sceneSeed >>> 5) % sideProps.length];
      else prop = 'none';
    }

    const direction = {
      character: specified.character
        || keywordHint('character', text)
        || (i % 5 === 3 ? support : main),
      expression: specified.expression
        || keywordHint('expression', text)
        || exprOrder[(topicSeed % exprOrder.length + i * 2) % exprOrder.length],
      action,
      background: specified.background
        || keywordHint('background', text)
        || bgOrder[((topicSeed >>> 2) % bgOrder.length + i * 4) % bgOrder.length],
      prop,
      camera: specified.camera
        || cameraOrder[((topicSeed >>> 6) % cameraOrder.length + i * 5) % cameraOrder.length],
    };

    // Guarantee: a derived scene never repeats the previous scene's
    // tuple (can only happen when keyword hints pin several fields).
    // Fully caller-specified directions are respected untouched.
    if (checkPrevious && i > 0) {
      const prev = deriveDirectionInner(sc, i - 1, topic, false);
      const identical = Object.keys(ENUMS).every((f) => direction[f] === prev[f]);
      if (identical) {
        if (!specified.expression) {
          direction.expression = exprOrder[(exprOrder.indexOf(direction.expression) + 1) % exprOrder.length];
        } else if (!specified.camera) {
          direction.camera = cameraOrder[(cameraOrder.indexOf(direction.camera) + 1) % cameraOrder.length];
        } else if (!specified.action) {
          direction.action = actionOrder[(actionOrder.indexOf(direction.action) + 1) % actionOrder.length];
        }
      }
    }
    return direction;
  }

  /* ------------------------------------------------------------------ */
  /* Shared canvas helpers                                               */
  /* ------------------------------------------------------------------ */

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

  const clamp01 = (t) => Math.min(1, Math.max(0, t));
  const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
  const easeInOut = (t) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
  const easeOutBack = (t) => {
    const x = clamp01(t);
    const c = 1.70158;
    return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
  };
  const lerp = (a, b, t) => a + (b - a) * t;

  function circle(ctx, x, y, r, fill) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }

  function ellipse(ctx, x, y, rx, ry, fill) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }

  function thickLine(ctx, x1, y1, x2, y2, width, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  /** Topic pill (left) + scene counter (right), shared by both engines. */
  function drawTopPills(ctx, W, H, topic, index, sceneCount, alpha) {
    const margin = Math.round(W * 0.07);
    const pillH = Math.round(H * 0.038);
    const pillY = Math.round(H * 0.045);
    ctx.save();
    ctx.globalAlpha = alpha;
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
  }

  /** Subtitle pill styles: pill/classic/top-pill/minimal/bold/karaoke/none. */
  function drawSubtitles(ctx, W, H, scene, subtitleStyle, progress, alpha, scale) {
    const style = String(subtitleStyle || 'pill').toLowerCase();
    const narration = String(scene.narration || '').trim();
    if (!narration || style === 'none' || style === 'off') return;
    const margin = Math.round(W * 0.07);
    const bold = style === 'bold';
    const minimal = style === 'minimal';
    const top = style === 'top-pill';
    const subSize = Math.round((W / (bold ? 21 : minimal ? 30 : 26)) * (Number(scale) || 1));
    ctx.save();
    ctx.globalAlpha = alpha;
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

  function drawProgressBar(ctx, W, H, globalProgress, alpha, template) {
    const barH = Math.max(6, Math.round(H * 0.005));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, H - barH, W, barH);
    const pal = (template && template.palette) || {};
    const barGrad = ctx.createLinearGradient(0, 0, W, 0);
    barGrad.addColorStop(0, pal.accent || '#7c5cff');
    barGrad.addColorStop(0.52, pal.accent2 || '#4f7cff');
    barGrad.addColorStop(1, pal.accent2 || '#22d3ee');
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, H - barH, W * clamp01(globalProgress), barH);
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Template engine (original gradient scene cards)                     */
  /* ------------------------------------------------------------------ */

  function drawTemplateScene(ctx, W, H, scene, index, sceneCount, localT, duration, topic, subtitleStyle, globalProgress, template) {
    const baseAlpha = ctx.globalAlpha;
    const tplPal = (template && template.palette) || null;
    const [c1, c2, accent] = tplPal && Array.isArray(tplPal.bg)
      ? [tplPal.bg[0], tplPal.bg[1] || tplPal.bg[0], tplPal.accent || '#7c5cff']
      : GRADIENTS[index % GRADIENTS.length];
    const progress = duration > 0 ? Math.min(1, localT / duration) : 0;

    // Background gradient with a slow pan.
    const pan = (progress - 0.5) * W * 0.12;
    const bg = ctx.createLinearGradient(pan, 0, W + pan, H);
    bg.addColorStop(0, c1);
    bg.addColorStop(0.55, c2);
    bg.addColorStop(1, (tplPal && tplPal.bg && tplPal.bg[2]) || '#05070f');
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
      ctx.globalAlpha = baseAlpha * orb.a;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ox, oy, orad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle dot grid.
    ctx.save();
    ctx.globalAlpha = baseAlpha;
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
    drawTopPills(ctx, W, H, topic, index, sceneCount, baseAlpha * enter);

    // Accent rule + big on-screen text, sliding/fading in.
    const slide = (1 - enter) * H * 0.025;
    ctx.save();
    ctx.globalAlpha = baseAlpha * enter;
    ctx.translate(0, slide);
    const titleScale = (template && template.typography && Number(template.typography.titleScale)) || 1;
    const titleSize = Math.round((W / 10.5) * titleScale);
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

    const typeScale = (template && template.typography && Number(template.typography.scale)) || 1;
    drawSubtitles(ctx, W, H, scene, subtitleStyle, progress,
      baseAlpha * captionAlpha(localT, duration), typeScale);
    drawProgressBar(ctx, W, H, globalProgress, baseAlpha, template);
  }

  /* ------------------------------------------------------------------ */
  /* Toon backgrounds                                                    */
  /* ------------------------------------------------------------------ */

  // Three palette variants per background type; the scene seed picks
  // one, so the same set looks different across topics/scenes.
  function pal(skyA, skyB, far, near, ground, accent) {
    return { sky: [skyA, skyB], far, near, ground, accent };
  }
  const BG_PALETTES = {
    city: [
      pal('#6ec1f5', '#dff3ff', '#8fb8dd', '#3d5a80', '#4b5563', '#fbbf24'),
      pal('#ff9a76', '#ffe3b3', '#c97b63', '#5b3a4e', '#3f3f46', '#fde047'),
      pal('#2b4c7e', '#7fb2d9', '#33506e', '#16283d', '#1f2937', '#22d3ee'),
    ],
    station: [
      pal('#7ec8f7', '#e6f6ff', '#9db8cc', '#546e7a', '#6b7280', '#ef4444'),
      pal('#ffb37c', '#fff1d6', '#c98a5e', '#6b4a3a', '#57534e', '#f59e0b'),
      pal('#33507e', '#93b8dd', '#3d5a78', '#1e344d', '#374151', '#38bdf8'),
    ],
    office: [
      pal('#dbeafe', '#eff6ff', '#b6cbe8', '#7d9cc4', '#94a3b8', '#2563eb'),
      pal('#fef3c7', '#fffbeb', '#e8d5a8', '#c2a878', '#a8a29e', '#d97706'),
      pal('#1e3a5f', '#2b4c7e', '#33506e', '#16283d', '#334155', '#22d3ee'),
    ],
    home: [
      pal('#fde8d7', '#fff7ed', '#f0c9a8', '#d99a63', '#b08968', '#ea580c'),
      pal('#dbeafe', '#eff6ff', '#b6cbe8', '#7d9cc4', '#8a6d4b', '#2563eb'),
      pal('#dcfce7', '#f0fdf4', '#a8d8b9', '#5da85f', '#92600f', '#16a34a'),
    ],
    market: [
      pal('#7ec8f7', '#fef9c3', '#e8b04b', '#b45309', '#a16207', '#dc2626'),
      pal('#fda4af', '#fff1f2', '#e88ca0', '#9d3a54', '#78716c', '#f59e0b'),
      pal('#5eead4', '#f0fdfa', '#5fb8a6', '#166e5f', '#8a6d4b', '#f97316'),
    ],
    village: [
      pal('#7ec8f7', '#e0f7e0', '#8fce7a', '#3e7d3a', '#5da85f', '#f59e0b'),
      pal('#ffb37c', '#fff1d6', '#d99a63', '#7d4a2d', '#6b8f3e', '#dc2626'),
      pal('#93c5fd', '#dbeafe', '#7aa8c9', '#2f5d50', '#4d7c4d', '#facc15'),
    ],
    studio: [
      pal('#0b1d3a', '#123b6d', '#1d3a5e', '#0a1628', '#0e1e38', '#7c5cff'),
      pal('#1d1038', '#3a1d5e', '#2e1a4e', '#120a24', '#180f30', '#f472b6'),
      pal('#062a33', '#0e4d64', '#0b3a4a', '#041a20', '#082630', '#22d3ee'),
    ],
    nature: [
      pal('#7ec8f7', '#e6fff2', '#8fce7a', '#2f7d4f', '#4d9e57', '#facc15'),
      pal('#fda4af', '#fff7ed', '#a8c686', '#386641', '#5da85f', '#fb7185'),
      pal('#38bdf8', '#e0f2fe', '#6abf8a', '#166e5f', '#3e8e4f', '#f59e0b'),
    ],
    night: [
      pal('#0b1026', '#1d2a52', '#16203d', '#0a0f22', '#111827', '#fde047'),
      pal('#1a0b2e', '#33205e', '#241245', '#120826', '#1e1433', '#f0abfc'),
      pal('#04202b', '#0b3a4a', '#07303d', '#03161c', '#0a2530', '#5eead4'),
    ],
  };

  function drawCloud(ctx, x, y, s, color, alpha) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ellipse(ctx, x, y, s * 1.5, s * 0.62, color);
    ellipse(ctx, x - s * 0.9, y + s * 0.18, s * 0.95, s * 0.48, color);
    ellipse(ctx, x + s * 0.95, y + s * 0.16, s * 1.05, s * 0.52, color);
    ellipse(ctx, x + s * 0.1, y - s * 0.42, s * 0.95, s * 0.58, color);
    ctx.restore();
  }

  function drawTree(ctx, x, groundY, h, leaf, trunk) {
    thickLine(ctx, x, groundY, x, groundY - h * 0.45, h * 0.09, trunk);
    circle(ctx, x, groundY - h * 0.72, h * 0.34, leaf);
    circle(ctx, x - h * 0.26, groundY - h * 0.52, h * 0.24, leaf);
    circle(ctx, x + h * 0.26, groundY - h * 0.52, h * 0.24, leaf);
  }

  function drawHouse(ctx, x, groundY, w, h, wall, roof, litWindows, rng) {
    ctx.fillStyle = wall;
    ctx.fillRect(x - w / 2, groundY - h, w, h);
    ctx.fillStyle = roof;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.62, groundY - h);
    ctx.lineTo(x, groundY - h - w * 0.42);
    ctx.lineTo(x + w * 0.62, groundY - h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x - w * 0.11, groundY - h * 0.48, w * 0.22, h * 0.48);
    ctx.fillStyle = litWindows ? '#fde047' : 'rgba(255,255,255,0.75)';
    ctx.fillRect(x - w * 0.38, groundY - h * 0.78, w * 0.2, h * 0.24);
    ctx.fillRect(x + w * 0.18, groundY - h * 0.78, w * 0.2, h * 0.24);
    if (rng && rng() > 0.5) circle(ctx, x + w * 0.3, groundY - h - w * 0.3, w * 0.05, 'rgba(255,255,255,0.5)');
  }

  function drawBuildings(ctx, W, groundY, color, rng, lit, minH, maxH) {
    let x = -W * 0.08;
    while (x < W * 1.08) {
      const bw = W * (0.10 + rng() * 0.10);
      const bh = groundY * (minH + rng() * (maxH - minH));
      ctx.fillStyle = color;
      ctx.fillRect(x, groundY - bh, bw, bh);
      if (rng() > 0.6) ctx.fillRect(x + bw * 0.35, groundY - bh - groundY * 0.03, bw * 0.3, groundY * 0.03);
      const cols = Math.max(2, Math.floor(bw / (W * 0.035)));
      const rows = Math.max(3, Math.floor(bh / (groundY * 0.07)));
      for (let c = 0; c < cols; c += 1) {
        for (let r = 0; r < rows; r += 1) {
          const on = rng() > (lit ? 0.45 : 0.25);
          ctx.fillStyle = on ? (lit ? 'rgba(253,224,71,0.9)' : 'rgba(255,255,255,0.65)') : 'rgba(0,0,0,0.18)';
          ctx.fillRect(
            x + bw * 0.12 + c * (bw * 0.76 / cols),
            groundY - bh + bh * 0.08 + r * (bh * 0.84 / rows),
            bw * 0.76 / cols * 0.55,
            bh * 0.84 / rows * 0.55,
          );
        }
      }
      x += bw + W * 0.015;
    }
  }

  /**
   * Draw a full set. Coordinates are oversized (-8%..108%) so camera
   * pan/orbit moves never reveal an edge. `rng` is re-seeded per call
   * by the caller, keeping silhouettes stable across frames.
   */
  function drawBackground(ctx, W, H, type, palette, t, seed, image) {
    const rng = mulberry32(seed ^ 0x9e3779b9);
    const groundY = H * 0.80;
    const x0 = -W * 0.10;
    const x1 = W * 1.10;

    if (image) {
      // Cover-fit the supplied image, darkened for character contrast.
      const scale = Math.max(W / image.width, H / image.height) * 1.12;
      const iw = image.width * scale;
      const ih = image.height * scale;
      ctx.drawImage(image, (W - iw) / 2, (H - ih) / 2, iw, ih);
      const shade = ctx.createLinearGradient(0, 0, 0, H);
      shade.addColorStop(0, 'rgba(5,7,15,0.42)');
      shade.addColorStop(0.55, 'rgba(5,7,15,0.28)');
      shade.addColorStop(1, 'rgba(5,7,15,0.62)');
      ctx.fillStyle = shade;
      ctx.fillRect(x0, -H * 0.05, x1 - x0, H * 1.10);
      ellipse(ctx, W / 2, groundY + H * 0.012, W * 0.42, H * 0.022, 'rgba(0,0,0,0.35)');
      return groundY;
    }

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, palette.sky[0]);
    sky.addColorStop(1, palette.sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(x0, -H * 0.06, x1 - x0, H * 1.12);

    const interior = type === 'office' || type === 'home' || type === 'studio';
    const sunX = W * (0.16 + rng() * 0.68);
    const sunY = H * (0.13 + rng() * 0.10);

    if (type === 'night') {
      for (let s = 0; s < 90; s += 1) {
        const sx = x0 + rng() * (x1 - x0);
        const sy = rng() * H * 0.55;
        const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * 1.6 + s * 1.7));
        ctx.save();
        ctx.globalAlpha *= tw;
        circle(ctx, sx, sy, Math.max(1.6, W * 0.0022) * (0.6 + rng()), '#ffffff');
        ctx.restore();
      }
      // Crescent moon.
      circle(ctx, sunX, sunY, W * 0.052, '#fef9c3');
      circle(ctx, sunX + W * 0.028, sunY - W * 0.014, W * 0.046, palette.sky[0]);
    } else if (!interior) {
      const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, W * 0.20);
      glow.addColorStop(0, 'rgba(253,224,71,0.55)');
      glow.addColorStop(1, 'rgba(253,224,71,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sunX, sunY, W * 0.20, 0, Math.PI * 2);
      ctx.fill();
      circle(ctx, sunX, sunY, W * 0.045, '#fde047');
      for (let c = 0; c < 4; c += 1) {
        const drift = ((rng() + t * 0.008 * (c + 1)) % 1.3) - 0.15;
        drawCloud(ctx, drift * W, H * (0.10 + rng() * 0.20), W * (0.035 + rng() * 0.03), '#ffffff', 0.85);
      }
    }

    // Ground band (interiors get a floor instead, drawn per-set below).
    if (!interior) {
      ctx.fillStyle = palette.ground;
      ctx.fillRect(x0, groundY, x1 - x0, H - groundY + H * 0.06);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x0, groundY, x1 - x0, Math.max(3, H * 0.004));
    }

    switch (type) {
      case 'city': {
        drawBuildings(ctx, W, groundY, palette.far, rng, false, 0.34, 0.62);
        drawBuildings(ctx, W, groundY, palette.near, rng, palette.sky[0] === '#2b4c7e', 0.20, 0.44);
        // Road markings + street lamps.
        ctx.fillStyle = 'rgba(253,224,71,0.8)';
        for (let x = x0; x < x1; x += W * 0.14) ctx.fillRect(x, groundY + H * 0.075, W * 0.07, H * 0.008);
        for (const lx of [W * 0.08, W * 0.92]) {
          thickLine(ctx, lx, groundY, lx, groundY - H * 0.20, W * 0.008, palette.near);
          circle(ctx, lx, groundY - H * 0.21, W * 0.016, '#fef9c3');
        }
        break;
      }
      case 'station': {
        drawBuildings(ctx, W, groundY - H * 0.10, palette.far, rng, false, 0.22, 0.42);
        // Canopy roof on pillars.
        ctx.fillStyle = palette.near;
        ctx.beginPath();
        ctx.moveTo(x0, H * 0.30);
        ctx.lineTo(x1, H * 0.30);
        ctx.lineTo(x1, H * 0.345);
        ctx.lineTo(x0, H * 0.345);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = palette.accent;
        ctx.fillRect(x0, H * 0.345, x1 - x0, H * 0.012);
        for (const px of [W * 0.06, W * 0.94]) {
          ctx.fillStyle = palette.near;
          ctx.fillRect(px - W * 0.012, H * 0.345, W * 0.024, groundY - H * 0.345);
        }
        // Hanging sign board.
        const signW = W * 0.34;
        ctx.fillStyle = '#123b6d';
        roundRectPath(ctx, W / 2 - signW / 2, H * 0.365, signW, H * 0.045, 14);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        roundRectPath(ctx, W / 2 - signW * 0.38, H * 0.382, signW * 0.76, H * 0.012, 6);
        ctx.fill();
        // Platform edge + tracks in the foreground.
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(x0, groundY + H * 0.018, x1 - x0, H * 0.010);
        ctx.fillStyle = '#292524';
        ctx.fillRect(x0, groundY + H * 0.085, x1 - x0, H * 0.09);
        ctx.fillStyle = '#78716c';
        for (let x = x0; x < x1; x += W * 0.075) ctx.fillRect(x, groundY + H * 0.095, W * 0.045, H * 0.014);
        ctx.fillStyle = '#d6d3d1';
        ctx.fillRect(x0, groundY + H * 0.092, x1 - x0, H * 0.006);
        ctx.fillRect(x0, groundY + H * 0.128, x1 - x0, H * 0.006);
        break;
      }
      case 'office': {
        // Window wall with a city view.
        ctx.fillStyle = palette.far;
        ctx.fillRect(W * 0.06, H * 0.14, W * 0.88, H * 0.42);
        const view = ctx.createLinearGradient(0, H * 0.14, 0, H * 0.56);
        view.addColorStop(0, '#7ec8f7');
        view.addColorStop(1, '#dff3ff');
        ctx.fillStyle = view;
        ctx.fillRect(W * 0.085, H * 0.165, W * 0.83, H * 0.37);
        drawBuildings(ctx, W, H * 0.535, 'rgba(61,90,128,0.55)', rng, false, 0.10, 0.26);
        ctx.fillStyle = palette.far;
        for (let m = 1; m < 4; m += 1) ctx.fillRect(W * 0.06 + m * W * 0.22 - W * 0.008, H * 0.14, W * 0.016, H * 0.42);
        // Floor, desk, chair, plant, clock.
        ctx.fillStyle = palette.ground;
        ctx.fillRect(x0, groundY, x1 - x0, H - groundY + H * 0.06);
        ctx.fillStyle = palette.near;
        roundRectPath(ctx, W * 0.04, groundY - H * 0.085, W * 0.30, H * 0.022, 8);
        ctx.fill();
        ctx.fillRect(W * 0.065, groundY - H * 0.063, W * 0.02, H * 0.063);
        ctx.fillRect(W * 0.29, groundY - H * 0.063, W * 0.02, H * 0.063);
        roundRectPath(ctx, W * 0.10, groundY - H * 0.145, W * 0.13, H * 0.062, 8);
        ctx.fillStyle = '#1e293b';
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(W * 0.108, groundY - H * 0.138, W * 0.114, H * 0.048);
        drawTree(ctx, W * 0.93, groundY, H * 0.20, '#22c55e', '#92600f');
        ctx.fillStyle = '#b45309';
        ctx.fillRect(W * 0.905, groundY - H * 0.035, W * 0.05, H * 0.035);
        circle(ctx, W * 0.88, H * 0.20, W * 0.038, '#ffffff');
        thickLine(ctx, W * 0.88, H * 0.20, W * 0.88, H * 0.20 - W * 0.026, W * 0.006, '#1e293b');
        thickLine(ctx, W * 0.88, H * 0.20, W * 0.88 + W * 0.018, H * 0.20 + W * 0.008, W * 0.006, '#1e293b');
        break;
      }
      case 'home': {
        // Window with curtains, picture frame, sofa, lamp, rug.
        ctx.fillStyle = '#bfe3ff';
        roundRectPath(ctx, W * 0.07, H * 0.16, W * 0.30, H * 0.30, 16);
        ctx.fill();
        drawCloud(ctx, W * 0.20, H * 0.24, W * 0.035, '#ffffff', 0.9);
        circle(ctx, W * 0.31, H * 0.21, W * 0.026, '#fde047');
        ctx.fillStyle = palette.accent;
        ctx.fillRect(W * 0.07, H * 0.16, W * 0.045, H * 0.30);
        ctx.fillRect(W * 0.325, H * 0.16, W * 0.045, H * 0.30);
        ctx.fillStyle = '#ffffff';
        roundRectPath(ctx, W * 0.66, H * 0.18, W * 0.24, H * 0.17, 10);
        ctx.fill();
        ctx.fillStyle = palette.far;
        ctx.fillRect(W * 0.685, H * 0.195, W * 0.19, H * 0.14);
        drawTree(ctx, W * 0.78, H * 0.335, H * 0.09, '#22c55e', '#92600f');
        ctx.fillStyle = palette.ground;
        ctx.fillRect(x0, groundY, x1 - x0, H - groundY + H * 0.06);
        ellipse(ctx, W / 2, groundY + H * 0.055, W * 0.40, H * 0.045, palette.accent);
        ellipse(ctx, W / 2, groundY + H * 0.055, W * 0.32, H * 0.034, 'rgba(255,255,255,0.35)');
        ctx.fillStyle = palette.near;
        roundRectPath(ctx, W * 0.03, groundY - H * 0.115, W * 0.34, H * 0.085, 26);
        ctx.fill();
        roundRectPath(ctx, W * 0.03, groundY - H * 0.165, W * 0.34, H * 0.07, 26);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.30)';
        roundRectPath(ctx, W * 0.07, groundY - H * 0.145, W * 0.11, H * 0.05, 16);
        ctx.fill();
        roundRectPath(ctx, W * 0.21, groundY - H * 0.145, W * 0.11, H * 0.05, 16);
        ctx.fill();
        thickLine(ctx, W * 0.93, groundY, W * 0.93, groundY - H * 0.22, W * 0.008, '#44403c');
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.moveTo(W * 0.93 - W * 0.05, groundY - H * 0.20);
        ctx.lineTo(W * 0.93 + W * 0.05, groundY - H * 0.20);
        ctx.lineTo(W * 0.93 + W * 0.032, groundY - H * 0.265);
        ctx.lineTo(W * 0.93 - W * 0.032, groundY - H * 0.265);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'market': {
        drawBuildings(ctx, W, groundY - H * 0.06, palette.far, rng, false, 0.26, 0.46);
        // Two stalls with striped awnings and crates.
        for (const side of [0.02, 0.66]) {
          const sx = W * side;
          const sw = W * 0.32;
          ctx.fillStyle = '#92600f';
          ctx.fillRect(sx, groundY - H * 0.10, sw, H * 0.10);
          for (let stripe = 0; stripe < 6; stripe += 1) {
            ctx.fillStyle = stripe % 2 ? '#ffffff' : palette.accent;
            ctx.beginPath();
            const ax = sx - W * 0.02 + stripe * (sw + W * 0.04) / 6;
            ctx.moveTo(ax, groundY - H * 0.235);
            ctx.lineTo(ax + (sw + W * 0.04) / 6, groundY - H * 0.235);
            ctx.lineTo(ax + (sw + W * 0.04) / 6 - W * 0.012, groundY - H * 0.175);
            ctx.lineTo(ax - W * 0.012, groundY - H * 0.175);
            ctx.closePath();
            ctx.fill();
          }
          thickLine(ctx, sx + W * 0.015, groundY, sx + W * 0.015, groundY - H * 0.19, W * 0.009, '#6b4a2d');
          thickLine(ctx, sx + sw - W * 0.015, groundY, sx + sw - W * 0.015, groundY - H * 0.19, W * 0.009, '#6b4a2d');
          const goods = ['#ef4444', '#f59e0b', '#22c55e', '#a855f7'];
          for (let g = 0; g < 10; g += 1) {
            circle(ctx, sx + sw * (0.10 + rng() * 0.8), groundY - H * (0.105 + rng() * 0.03), W * 0.018, goods[g % goods.length]);
          }
        }
        // String of bulbs across the top.
        ctx.save();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = Math.max(2, W * 0.003);
        ctx.beginPath();
        ctx.moveTo(x0, H * 0.20);
        ctx.quadraticCurveTo(W / 2, H * 0.27, x1, H * 0.20);
        ctx.stroke();
        ctx.restore();
        for (let b = 0; b <= 10; b += 1) {
          const bx = lerp(x0, x1, b / 10);
          const by = H * 0.20 + Math.sin((b / 10) * Math.PI) * H * 0.035;
          circle(ctx, bx, by + H * 0.012, W * 0.011, b % 2 ? '#fde047' : '#fda4af');
        }
        break;
      }
      case 'village': {
        ellipse(ctx, W * 0.12, groundY + H * 0.02, W * 0.55, H * 0.16, palette.far);
        ellipse(ctx, W * 0.92, groundY + H * 0.02, W * 0.55, H * 0.19, palette.far);
        drawHouse(ctx, W * 0.16, groundY, W * 0.30, H * 0.17, '#fff7ed', '#b45309', false, rng);
        drawHouse(ctx, W * 0.86, groundY, W * 0.26, H * 0.145, '#fef3c7', '#991b1b', false, rng);
        drawTree(ctx, W * 0.42, groundY, H * 0.24, palette.near, '#6b4a2d');
        drawTree(ctx, W * 0.62, groundY, H * 0.19, palette.near, '#6b4a2d');
        // Dirt path + fence.
        ctx.fillStyle = '#d6b98a';
        ctx.beginPath();
        ctx.moveTo(W * 0.44, groundY);
        ctx.lineTo(W * 0.58, groundY);
        ctx.lineTo(W * 0.72, H * 1.02);
        ctx.lineTo(W * 0.30, H * 1.02);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#92600f';
        for (let fx = W * 0.02; fx < W * 0.40; fx += W * 0.055) {
          ctx.fillRect(fx, groundY - H * 0.045, W * 0.012, H * 0.045);
        }
        ctx.fillRect(W * 0.02, groundY - H * 0.036, W * 0.38, H * 0.008);
        break;
      }
      case 'studio': {
        // Backdrop glow, spotlight cone, floor ellipse, light panels.
        const glow = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, W * 0.75);
        glow.addColorStop(0, palette.accent);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalAlpha *= 0.30;
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(W / 2, H * 0.42, W * 0.75, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.globalAlpha *= 0.16;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(W * 0.42, -H * 0.02);
        ctx.lineTo(W * 0.58, -H * 0.02);
        ctx.lineTo(W * 0.88, groundY + H * 0.03);
        ctx.lineTo(W * 0.12, groundY + H * 0.03);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = palette.ground;
        ctx.fillRect(x0, groundY, x1 - x0, H - groundY + H * 0.06);
        ellipse(ctx, W / 2, groundY + H * 0.028, W * 0.38, H * 0.035, palette.accent);
        ellipse(ctx, W / 2, groundY + H * 0.028, W * 0.30, H * 0.026, 'rgba(255,255,255,0.20)');
        for (const px of [W * 0.055, W * 0.945]) {
          ctx.fillStyle = palette.near;
          roundRectPath(ctx, px - W * 0.028, H * 0.34, W * 0.056, H * 0.30, 14);
          ctx.fill();
          ctx.fillStyle = palette.accent;
          roundRectPath(ctx, px - W * 0.018, H * 0.355, W * 0.036, H * 0.27, 10);
          ctx.fill();
        }
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        const step = Math.round(W / 16);
        for (let x = step / 2; x < W; x += step) {
          for (let y = H * 0.12; y < groundY; y += step) {
            ctx.beginPath();
            ctx.arc(x, y, Math.max(2, W / 500), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
        break;
      }
      case 'nature': {
        ellipse(ctx, W * 0.05, groundY + H * 0.03, W * 0.62, H * 0.20, palette.far);
        ellipse(ctx, W * 0.98, groundY + H * 0.03, W * 0.62, H * 0.24, palette.far);
        drawTree(ctx, W * 0.12, groundY, H * 0.30, palette.near, '#6b4a2d');
        drawTree(ctx, W * 0.88, groundY, H * 0.34, palette.near, '#6b4a2d');
        drawTree(ctx, W * 0.30, groundY, H * 0.20, palette.near, '#6b4a2d');
        drawTree(ctx, W * 0.70, groundY, H * 0.18, palette.near, '#6b4a2d');
        // Flowers + grass tufts (seeded, stable).
        const flowerColors = ['#f472b6', '#fde047', '#ffffff', '#fb7185'];
        for (let f = 0; f < 26; f += 1) {
          const fx = x0 + rng() * (x1 - x0);
          const fy = groundY + H * (0.02 + rng() * 0.13);
          circle(ctx, fx, fy, W * 0.007, flowerColors[f % flowerColors.length]);
        }
        ctx.strokeStyle = palette.near;
        ctx.lineWidth = Math.max(2, W * 0.003);
        for (let g = 0; g < 30; g += 1) {
          const gx = x0 + rng() * (x1 - x0);
          const gy = groundY + H * (0.015 + rng() * 0.12);
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx - W * 0.008, gy - H * 0.018);
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + W * 0.008, gy - H * 0.02);
          ctx.stroke();
        }
        break;
      }
      case 'night': {
        drawBuildings(ctx, W, groundY, palette.far, rng, true, 0.26, 0.50);
        drawBuildings(ctx, W, groundY, palette.near, rng, true, 0.14, 0.32);
        for (const lx of [W * 0.10, W * 0.90]) {
          const lampGlow = ctx.createRadialGradient(lx, groundY - H * 0.20, 0, lx, groundY - H * 0.20, W * 0.09);
          lampGlow.addColorStop(0, 'rgba(253,224,71,0.5)');
          lampGlow.addColorStop(1, 'rgba(253,224,71,0)');
          ctx.fillStyle = lampGlow;
          ctx.beginPath();
          ctx.arc(lx, groundY - H * 0.20, W * 0.09, 0, Math.PI * 2);
          ctx.fill();
          thickLine(ctx, lx, groundY, lx, groundY - H * 0.20, W * 0.008, '#0f172a');
          circle(ctx, lx, groundY - H * 0.21, W * 0.015, '#fef9c3');
        }
        break;
      }
      default:
        break;
    }
    return groundY;
  }

  /* ------------------------------------------------------------------ */
  /* Toon props (simple shapes, no external assets)                      */
  /* ------------------------------------------------------------------ */

  function drawSparkles(ctx, x, y, s, t, seed) {
    const rng = mulberry32(seed ^ 0x51ab);
    for (let k = 0; k < 5; k += 1) {
      const a = rng() * Math.PI * 2;
      const d = s * (0.55 + rng() * 0.5);
      const sx = x + Math.cos(a) * d;
      const sy = y + Math.sin(a) * d * 0.7 + Math.sin(t * 3 + k * 2.1) * s * 0.05;
      const r = s * 0.07 * (0.6 + 0.4 * Math.sin(t * 5 + k * 1.9));
      ctx.save();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.quadraticCurveTo(sx, sy, sx + r, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy + r);
      ctx.quadraticCurveTo(sx, sy, sx - r, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy - r);
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * Draw a prop centred at (x, y); `s` is its rough height. Ground
   * props are positioned by the caller with y = groundY - s/2.
   */
  function drawProp(ctx, type, x, y, s, t, seed, progress) {
    const bob = Math.sin(t * 2.4 + (seed % 7)) * s * 0.02;
    switch (type) {
      case 'phone': {
        ctx.save();
        ctx.translate(x, y + bob);
        ctx.rotate(Math.sin(t * 1.8) * 0.05);
        ctx.fillStyle = '#111827';
        roundRectPath(ctx, -s * 0.21, -s * 0.42, s * 0.42, s * 0.84, s * 0.07);
        ctx.fill();
        const screen = ctx.createLinearGradient(0, -s * 0.36, 0, s * 0.36);
        screen.addColorStop(0, '#38bdf8');
        screen.addColorStop(1, '#2563eb');
        ctx.fillStyle = screen;
        roundRectPath(ctx, -s * 0.165, -s * 0.355, s * 0.33, s * 0.65, s * 0.04);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        roundRectPath(ctx, -s * 0.11, -s * 0.28, s * 0.22, s * 0.07, s * 0.03);
        ctx.fill();
        roundRectPath(ctx, -s * 0.11, -s * 0.16, s * 0.15, s * 0.07, s * 0.03);
        ctx.fill();
        circle(ctx, 0, s * 0.35, s * 0.035, '#e5e7eb');
        ctx.restore();
        // Signal arcs.
        ctx.save();
        ctx.strokeStyle = 'rgba(56,189,248,0.9)';
        ctx.lineWidth = Math.max(2, s * 0.025);
        ctx.lineCap = 'round';
        for (let a = 0; a < 3; a += 1) {
          ctx.globalAlpha *= 0.35 + 0.65 * Math.abs(Math.sin(t * 3 - a * 0.7));
          ctx.beginPath();
          ctx.arc(x + s * 0.24, y - s * 0.40, s * (0.10 + a * 0.09), -0.9, 0.5);
          ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'money': {
        // Fanned bills over a stack, with coins.
        for (let b = -1; b <= 1; b += 1) {
          ctx.save();
          ctx.translate(x + b * s * 0.16, y - s * 0.16 + bob);
          ctx.rotate(b * 0.32);
          ctx.fillStyle = b === 0 ? '#22c55e' : '#16a34a';
          roundRectPath(ctx, -s * 0.30, -s * 0.17, s * 0.60, s * 0.34, s * 0.04);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.55)';
          ctx.lineWidth = Math.max(2, s * 0.018);
          roundRectPath(ctx, -s * 0.24, -s * 0.115, s * 0.48, s * 0.23, s * 0.03);
          ctx.stroke();
          circle(ctx, 0, 0, s * 0.085, '#bbf7d0');
          ctx.restore();
        }
        ctx.fillStyle = '#15803d';
        roundRectPath(ctx, x - s * 0.34, y + s * 0.10, s * 0.68, s * 0.20, s * 0.03);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.fillRect(x - s * 0.07, y + s * 0.10, s * 0.14, s * 0.20);
        circle(ctx, x - s * 0.42, y + s * 0.26, s * 0.11, '#fbbf24');
        circle(ctx, x + s * 0.42, y + s * 0.26, s * 0.11, '#fbbf24');
        circle(ctx, x - s * 0.42, y + s * 0.26, s * 0.07, '#fde047');
        circle(ctx, x + s * 0.42, y + s * 0.26, s * 0.07, '#fde047');
        drawSparkles(ctx, x, y - s * 0.2, s * 0.8, t, seed);
        break;
      }
      case 'coin': {
        const spin = Math.abs(Math.cos(t * 2.6)) * 0.75 + 0.25;
        ctx.save();
        ctx.translate(x, y + bob * 1.6);
        ctx.scale(spin, 1);
        circle(ctx, 0, 0, s * 0.42, '#f59e0b');
        circle(ctx, 0, 0, s * 0.35, '#fbbf24');
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = Math.max(2, s * 0.03);
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.27, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#b45309';
        ctx.font = `800 ${Math.round(s * 0.42)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('₹', 0, s * 0.02);
        ctx.restore();
        drawSparkles(ctx, x, y, s * 0.85, t, seed);
        break;
      }
      case 'cobra': {
        const sway = Math.sin(t * 2.2) * s * 0.05;
        const baseY = y + s * 0.48;
        // Coiled base.
        ellipse(ctx, x, baseY - s * 0.05, s * 0.40, s * 0.13, '#15803d');
        ellipse(ctx, x, baseY - s * 0.14, s * 0.31, s * 0.11, '#16a34a');
        ellipse(ctx, x, baseY - s * 0.22, s * 0.22, s * 0.09, '#22c55e');
        // Rising body.
        ctx.save();
        ctx.strokeStyle = '#16a34a';
        ctx.lineWidth = s * 0.17;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, baseY - s * 0.20);
        ctx.quadraticCurveTo(x - s * 0.10, y + s * 0.05, x + sway, y - s * 0.28);
        ctx.stroke();
        ctx.strokeStyle = '#bbf7d0';
        ctx.lineWidth = s * 0.07;
        ctx.beginPath();
        ctx.moveTo(x + s * 0.02, baseY - s * 0.20);
        ctx.quadraticCurveTo(x - s * 0.05, y + s * 0.05, x + sway + s * 0.02, y - s * 0.26);
        ctx.stroke();
        ctx.restore();
        // Hood + head.
        ellipse(ctx, x + sway, y - s * 0.34, s * 0.27, s * 0.30, '#15803d');
        ellipse(ctx, x + sway, y - s * 0.34, s * 0.20, s * 0.23, '#22c55e');
        ellipse(ctx, x + sway, y - s * 0.44, s * 0.15, s * 0.12, '#16a34a');
        circle(ctx, x + sway - s * 0.06, y - s * 0.46, s * 0.028, '#111827');
        circle(ctx, x + sway + s * 0.06, y - s * 0.46, s * 0.028, '#111827');
        // Flicking tongue.
        if (Math.sin(t * 4.5) > 0.25) {
          ctx.save();
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = Math.max(2, s * 0.022);
          ctx.lineCap = 'round';
          const ty = y - s * 0.36;
          ctx.beginPath();
          ctx.moveTo(x + sway, ty);
          ctx.lineTo(x + sway, ty + s * 0.10);
          ctx.moveTo(x + sway, ty + s * 0.10);
          ctx.lineTo(x + sway - s * 0.05, ty + s * 0.16);
          ctx.moveTo(x + sway, ty + s * 0.10);
          ctx.lineTo(x + sway + s * 0.05, ty + s * 0.16);
          ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'train': {
        const w = s * 2.5;
        const h = s * 0.78;
        const ty = y + Math.sin(t * 9) * s * 0.008;
        // Speed lines.
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = Math.max(2, s * 0.03);
        ctx.lineCap = 'round';
        for (let l = 0; l < 4; l += 1) {
          const ly = ty - h * 0.3 + l * h * 0.2;
          const off = ((t * 2.2 + l * 0.37) % 1) * s * 0.5;
          ctx.beginPath();
          ctx.moveTo(x - w / 2 - s * 0.55 + off, ly);
          ctx.lineTo(x - w / 2 - s * 0.15 + off, ly);
          ctx.stroke();
        }
        ctx.restore();
        // Body + nose.
        ctx.fillStyle = '#1d4ed8';
        roundRectPath(ctx, x - w / 2, ty - h / 2, w, h, h * 0.22);
        ctx.fill();
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(x - w / 2, ty + h * 0.08, w, h * 0.16);
        ctx.fillStyle = '#eff6ff';
        roundRectPath(ctx, x + w * 0.30, ty - h * 0.38, w * 0.16, h * 0.42, h * 0.10);
        ctx.fill();
        for (let win = 0; win < 5; win += 1) {
          roundRectPath(ctx, x - w * 0.44 + win * w * 0.145, ty - h * 0.34, w * 0.105, h * 0.34, h * 0.07);
          ctx.fill();
        }
        circle(ctx, x + w * 0.475, ty + h * 0.16, h * 0.09, '#fef9c3');
        // Wheels with rotating spokes.
        for (const wx of [x - w * 0.36, x - w * 0.08, x + w * 0.20, x + w * 0.42]) {
          circle(ctx, wx, ty + h * 0.52, h * 0.17, '#111827');
          circle(ctx, wx, ty + h * 0.52, h * 0.07, '#9ca3af');
          ctx.save();
          ctx.strokeStyle = '#e5e7eb';
          ctx.lineWidth = Math.max(2, s * 0.02);
          for (let sp = 0; sp < 3; sp += 1) {
            const a = t * 7 + sp * Math.PI / 3;
            ctx.beginPath();
            ctx.moveTo(wx - Math.cos(a) * h * 0.14, ty + h * 0.52 - Math.sin(a) * h * 0.14);
            ctx.lineTo(wx + Math.cos(a) * h * 0.14, ty + h * 0.52 + Math.sin(a) * h * 0.14);
            ctx.stroke();
          }
          ctx.restore();
        }
        break;
      }
      case 'laptop': {
        ctx.save();
        ctx.translate(x, y + bob * 0.5);
        ctx.fillStyle = '#1f2937';
        roundRectPath(ctx, -s * 0.46, -s * 0.44, s * 0.92, s * 0.64, s * 0.05);
        ctx.fill();
        const screen = ctx.createLinearGradient(0, -s * 0.4, 0, s * 0.2);
        screen.addColorStop(0, '#0ea5e9');
        screen.addColorStop(1, '#1e3a8a');
        ctx.fillStyle = screen;
        roundRectPath(ctx, -s * 0.41, -s * 0.39, s * 0.82, s * 0.54, s * 0.035);
        ctx.fill();
        // Code/chart lines on screen, one highlighted in sequence.
        const lineColors = ['#a5f3fc', '#fde047', '#86efac', '#fda4af'];
        for (let l = 0; l < 4; l += 1) {
          ctx.save();
          ctx.globalAlpha *= Math.floor(t * 2) % 4 === l ? 1 : 0.55;
          ctx.fillStyle = lineColors[l];
          roundRectPath(ctx, -s * 0.33 + (l % 2) * s * 0.08, -s * 0.30 + l * s * 0.115, s * (0.34 + ((seed >> l) % 3) * 0.09), s * 0.055, s * 0.025);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#374151';
        ctx.beginPath();
        ctx.moveTo(-s * 0.52, s * 0.20);
        ctx.lineTo(s * 0.52, s * 0.20);
        ctx.lineTo(s * 0.60, s * 0.38);
        ctx.lineTo(-s * 0.60, s * 0.38);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#6b7280';
        roundRectPath(ctx, -s * 0.36, s * 0.245, s * 0.72, s * 0.07, s * 0.03);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'chart': {
        const w = s * 1.15;
        const h = s * 0.95;
        // Stand + board.
        thickLine(ctx, x - w * 0.32, y + h * 0.62, x - w * 0.18, y + h * 0.30, s * 0.045, '#6b4a2d');
        thickLine(ctx, x + w * 0.32, y + h * 0.62, x + w * 0.18, y + h * 0.30, s * 0.045, '#6b4a2d');
        ctx.fillStyle = '#ffffff';
        roundRectPath(ctx, x - w / 2, y - h / 2, w, h, s * 0.05);
        ctx.fill();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = Math.max(2, s * 0.02);
        ctx.stroke();
        const baseY = y + h * 0.36;
        const grow = easeOut(Math.min(1, progress * 1.6 + 0.15));
        const bars = [0.28, 0.45, 0.38, 0.66, 0.92];
        const barColors = ['#38bdf8', '#818cf8', '#e879f9', '#fbbf24', '#22c55e'];
        bars.forEach((v, bi) => {
          const bh = h * 0.72 * v * grow;
          ctx.fillStyle = barColors[bi];
          roundRectPath(ctx, x - w * 0.40 + bi * w * 0.175, baseY - bh, w * 0.125, bh, s * 0.02);
          ctx.fill();
        });
        // Rising arrow.
        ctx.save();
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = Math.max(3, s * 0.045);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        const pts = bars.map((v, bi) => [
          x - w * 0.34 + bi * w * 0.175,
          baseY - h * 0.72 * v * grow - h * 0.07,
        ]);
        pts.forEach(([px, py], pi) => { if (pi === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
        ctx.stroke();
        const [tipX, tipY] = pts[pts.length - 1];
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(tipX + s * 0.10, tipY - s * 0.07);
        ctx.lineTo(tipX - s * 0.05, tipY - s * 0.06);
        ctx.lineTo(tipX + s * 0.02, tipY + s * 0.08);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        thickLine(ctx, x - w * 0.44, baseY, x + w * 0.44, baseY, Math.max(2, s * 0.02), '#94a3b8');
        break;
      }
      case 'bag': {
        ctx.save();
        ctx.translate(x, y + bob * 0.6);
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = Math.max(3, s * 0.045);
        ctx.beginPath();
        ctx.arc(-s * 0.16, -s * 0.30, s * 0.13, Math.PI, 0);
        ctx.arc(s * 0.16, -s * 0.30, s * 0.13, Math.PI, 0);
        ctx.stroke();
        const grad = ctx.createLinearGradient(0, -s * 0.3, 0, s * 0.45);
        grad.addColorStop(0, '#f59e0b');
        grad.addColorStop(1, '#d97706');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-s * 0.34, -s * 0.30);
        ctx.lineTo(s * 0.34, -s * 0.30);
        ctx.lineTo(s * 0.42, s * 0.42);
        ctx.quadraticCurveTo(0, s * 0.50, -s * 0.42, s * 0.42);
        ctx.closePath();
        ctx.fill();
        circle(ctx, 0, s * 0.08, s * 0.17, 'rgba(255,255,255,0.9)');
        circle(ctx, 0, s * 0.08, s * 0.12, '#fbbf24');
        ctx.fillStyle = '#92400e';
        ctx.font = `800 ${Math.round(s * 0.20)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('₹', 0, s * 0.09);
        ctx.restore();
        break;
      }
      case 'book': {
        ctx.save();
        ctx.translate(x, y + bob * 0.7);
        const flutter = Math.sin(t * 3) * 0.04;
        ctx.fillStyle = '#7c3aed';
        roundRectPath(ctx, -s * 0.50, -s * 0.34, s * 1.0, s * 0.72, s * 0.05);
        ctx.fill();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.28);
        ctx.quadraticCurveTo(-s * 0.24, -s * (0.36 + flutter), -s * 0.44, -s * 0.28);
        ctx.lineTo(-s * 0.44, s * 0.28);
        ctx.quadraticCurveTo(-s * 0.22, s * 0.20, 0, s * 0.30);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.28);
        ctx.quadraticCurveTo(s * 0.24, -s * (0.36 - flutter), s * 0.44, -s * 0.28);
        ctx.lineTo(s * 0.44, s * 0.28);
        ctx.quadraticCurveTo(s * 0.22, s * 0.20, 0, s * 0.30);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = Math.max(2, s * 0.02);
        for (let l = 0; l < 4; l += 1) {
          const ly = -s * 0.16 + l * s * 0.11;
          ctx.beginPath();
          ctx.moveTo(-s * 0.36, ly);
          ctx.lineTo(-s * 0.10, ly + s * 0.02);
          ctx.moveTo(s * 0.10, ly + s * 0.02);
          ctx.lineTo(s * 0.36, ly);
          ctx.stroke();
        }
        thickLine(ctx, 0, -s * 0.28, 0, s * 0.30, Math.max(2, s * 0.025), '#d6d3d1');
        ctx.restore();
        break;
      }
      default:
        break;
    }
  }

  function drawConfetti(ctx, W, H, t, seed, alpha) {
    const rng = mulberry32(seed ^ 0xc0ffee);
    const colors = ['#f472b6', '#fde047', '#38bdf8', '#4ade80', '#a78bfa', '#fb923c'];
    ctx.save();
    ctx.globalAlpha *= alpha;
    for (let k = 0; k < 70; k += 1) {
      const startX = rng() * W;
      const speed = 0.10 + rng() * 0.14;
      const phase = rng();
      const fall = (phase + t * speed) % 1;
      const cx = startX + Math.sin(t * 2.4 + k * 1.7) * W * 0.02;
      const cy = fall * H * 0.92;
      const size = W * (0.008 + rng() * 0.010);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * (2 + (k % 5)) + k);
      ctx.fillStyle = colors[k % colors.length];
      ctx.fillRect(-size / 2, -size / 4, size, size / 2);
      ctx.restore();
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /* Bean-head characters                                                */
  /* ------------------------------------------------------------------ */

  function drawFace(ctx, cx, cy, r, expression, t, seed, mouthOpen, facing) {
    const fx = cx + facing * r * 0.07;
    const eyeY = cy - r * 0.06;
    const eyeDX = r * 0.34;
    const blink = (Math.sin(t * 0.9 + (seed % 13)) > 0.985)
      && expression !== 'shocked' && expression !== 'scared';
    const wide = expression === 'shocked' || expression === 'scared' || expression === 'excited';
    const eyeR = r * (wide ? 0.105 : 0.082);

    // Cheeks.
    ctx.save();
    ctx.globalAlpha *= 0.35;
    ellipse(ctx, fx - r * 0.52, cy + r * 0.30, r * 0.16, r * 0.10, '#fb7185');
    ellipse(ctx, fx + r * 0.52, cy + r * 0.30, r * 0.16, r * 0.10, '#fb7185');
    ctx.restore();

    // Eyes (happy/excited get upward arcs, confident gets half-lids).
    for (const side of [-1, 1]) {
      const ex = fx + side * eyeDX;
      if (expression === 'happy' && mouthOpen <= 0) {
        ctx.save();
        ctx.strokeStyle = '#1f2937';
        ctx.lineWidth = Math.max(3, r * 0.055);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, eyeY + r * 0.05, r * 0.13, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
        ctx.restore();
      } else if (blink) {
        thickLine(ctx, ex - eyeR, eyeY, ex + eyeR, eyeY, Math.max(3, r * 0.045), '#1f2937');
      } else {
        ellipse(ctx, ex, eyeY, eyeR, eyeR * (expression === 'sad' ? 0.8 : 1.15), '#ffffff');
        circle(ctx, ex + facing * eyeR * 0.25, eyeY + eyeR * 0.1, eyeR * 0.55, '#1f2937');
        circle(ctx, ex + facing * eyeR * 0.42, eyeY - eyeR * 0.18, eyeR * 0.20, '#ffffff');
        if (expression === 'confident') {
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.fillRect(ex - eyeR * 1.15, eyeY - eyeR * 1.3, eyeR * 2.3, eyeR * 0.75);
          ctx.restore();
        }
      }
    }

    // Brows per expression.
    const browY = eyeY - r * 0.30;
    const browW = r * 0.20;
    const browColor = '#2b2118';
    const brow = (side, lift, tilt) => {
      const bx = fx + side * eyeDX;
      thickLine(ctx,
        bx - browW, browY - lift + tilt * side,
        bx + browW, browY - lift - tilt * side,
        Math.max(3, r * 0.06), browColor);
    };
    switch (expression) {
      case 'angry': brow(-1, -r * 0.02, r * 0.13); brow(1, -r * 0.02, r * 0.13); break;
      case 'sad': brow(-1, r * 0.05, -r * 0.11); brow(1, r * 0.05, -r * 0.11); break;
      case 'shocked':
      case 'scared':
      case 'excited': brow(-1, r * 0.13, 0); brow(1, r * 0.13, 0); break;
      case 'thinking': brow(-1, r * 0.12, 0); brow(1, -r * 0.03, r * 0.05); break;
      case 'confident': brow(-1, r * 0.04, r * 0.05); brow(1, r * 0.04, r * 0.05); break;
      default: brow(-1, r * 0.05, 0); brow(1, r * 0.05, 0); break;
    }

    // Nose.
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = Math.max(2, r * 0.035);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(fx + facing * r * 0.05, cy + r * 0.16, r * 0.09, -0.4, 1.5);
    ctx.stroke();
    ctx.restore();

    // Mouth. mouthOpen (0..1) overrides with a talking flap.
    const mouthY = cy + r * 0.40;
    if (mouthOpen > 0.02) {
      const openH = r * (0.10 + mouthOpen * 0.24);
      ellipse(ctx, fx, mouthY, r * 0.17, openH, '#7f1d1d');
      ellipse(ctx, fx, mouthY + openH * 0.45, r * 0.11, openH * 0.45, '#f87171');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(fx - r * 0.14, mouthY - openH, r * 0.28, openH * 0.45);
    } else if (expression === 'shocked' || expression === 'scared') {
      ellipse(ctx, fx, mouthY + r * 0.04, r * 0.13, r * 0.17, '#7f1d1d');
      ellipse(ctx, fx, mouthY + r * 0.12, r * 0.08, r * 0.07, '#f87171');
    } else if (expression === 'excited' || expression === 'happy') {
      ctx.save();
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.arc(fx, mouthY - r * 0.05, r * 0.24, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(fx - r * 0.20, mouthY - r * 0.05, r * 0.40, r * 0.09);
      ellipse(ctx, fx, mouthY + r * 0.13, r * 0.12, r * 0.06, '#f87171');
      ctx.restore();
    } else if (expression === 'angry' || expression === 'sad') {
      ctx.save();
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = Math.max(3, r * 0.055);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(fx, mouthY + r * 0.26, r * 0.20, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
      ctx.restore();
    } else if (expression === 'thinking') {
      thickLine(ctx, fx - r * 0.13, mouthY + r * 0.03, fx + r * 0.15, mouthY - r * 0.02,
        Math.max(3, r * 0.05), '#7f1d1d');
    } else if (expression === 'confident') {
      ctx.save();
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = Math.max(3, r * 0.055);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(fx + r * 0.05, mouthY - r * 0.10, r * 0.20, Math.PI * 0.18, Math.PI * 0.72);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = Math.max(3, r * 0.05);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(fx, mouthY - r * 0.08, r * 0.17, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawAccessory(ctx, cx, cy, r, cfg, seed, facing, eyeY) {
    const variant = seed % 3;
    switch (cfg.accessory) {
      case 'cap':
      case 'kid-cap': {
        if (cfg.accessory === 'cap' && variant === 2) {
          // Bare head with a hair swoop on some seeds.
          ctx.fillStyle = cfg.hair;
          ctx.beginPath();
          ctx.arc(cx, cy - r * 0.18, r * 0.94, Math.PI * 1.02, Math.PI * 1.98);
          ctx.quadraticCurveTo(cx, cy - r * 0.62, cx - r * 0.94, cy - r * 0.18);
          ctx.closePath();
          ctx.fill();
          break;
        }
        const capColors = ['#dc2626', '#2563eb', '#f59e0b'];
        const cap = capColors[variant];
        ctx.fillStyle = cfg.hair;
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.10, r * 0.96, Math.PI * 1.05, Math.PI * 1.95);
        ctx.lineTo(cx + r * 0.96, cy - r * 0.10);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = cap;
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.34, r * 0.92, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ellipse(ctx, cx + facing * r * 0.78, cy - r * 0.34, r * 0.52, r * 0.13, cap);
        circle(ctx, cx, cy - r * 1.24, r * 0.10, '#ffffff');
        break;
      }
      case 'officer-cap': {
        ctx.fillStyle = '#172554';
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.30, r * 0.95, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(cx - r * 0.95, cy - r * 0.42, r * 1.9, r * 0.16);
        ellipse(ctx, cx + facing * r * 0.72, cy - r * 0.26, r * 0.55, r * 0.11, '#0f172a');
        circle(ctx, cx, cy - r * 0.72, r * 0.15, '#fbbf24');
        circle(ctx, cx, cy - r * 0.72, r * 0.09, '#f59e0b');
        break;
      }
      case 'bun': {
        circle(ctx, cx - facing * r * 0.55, cy - r * 0.92, r * 0.34, cfg.hair);
        ctx.fillStyle = cfg.hair;
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.16, r * 0.98, Math.PI * 0.98, Math.PI * 2.02);
        ctx.quadraticCurveTo(cx + facing * r * 0.3, cy - r * 0.78, cx - r * 0.98, cy - r * 0.16);
        ctx.closePath();
        ctx.fill();
        // Side hair + earrings.
        ellipse(ctx, cx - r * 0.88, cy + r * 0.28, r * 0.20, r * 0.52, cfg.hair);
        ellipse(ctx, cx + r * 0.88, cy + r * 0.28, r * 0.20, r * 0.52, cfg.hair);
        circle(ctx, cx - r * 0.94, cy + r * 0.42, r * 0.07, '#fbbf24');
        circle(ctx, cx + r * 0.94, cy + r * 0.42, r * 0.07, '#fbbf24');
        circle(ctx, cx, cy - r * 0.86, r * 0.08, '#f472b6');
        break;
      }
      case 'turban': {
        const turbanColors = ['#f97316', '#dc2626', '#eab308'];
        const tc = turbanColors[variant];
        ellipse(ctx, cx, cy - r * 0.78, r * 1.02, r * 0.55, tc);
        ellipse(ctx, cx - r * 0.25, cy - r * 0.95, r * 0.62, r * 0.40, tc);
        ctx.save();
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = Math.max(2, r * 0.05);
        for (let wrap = 0; wrap < 3; wrap += 1) {
          ctx.beginPath();
          ctx.arc(cx, cy - r * (0.62 + wrap * 0.20), r * (0.98 - wrap * 0.14), Math.PI * 1.12, Math.PI * 1.88);
          ctx.stroke();
        }
        ctx.restore();
        circle(ctx, cx + facing * r * 0.35, cy - r * 1.05, r * 0.10, '#38bdf8');
        break;
      }
      case 'scientist': {
        // Wild grey hair puffs.
        for (let puff = 0; puff < 7; puff += 1) {
          const a = Math.PI * (1.05 + puff * 0.15);
          circle(ctx, cx + Math.cos(a) * r * 0.88, cy + Math.sin(a) * r * 0.88 - r * 0.12,
            r * (0.24 + ((seed >> puff) % 3) * 0.05), cfg.hair);
        }
        break;
      }
      case 'glasses': {
        // Bald elder: grey side puffs (glasses drawn over the face later).
        ellipse(ctx, cx - r * 0.92, cy - r * 0.10, r * 0.20, r * 0.34, cfg.hair);
        ellipse(ctx, cx + r * 0.92, cy - r * 0.10, r * 0.20, r * 0.34, cfg.hair);
        break;
      }
      case 'hair':
      default: {
        ctx.fillStyle = cfg.hair;
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.14, r * 0.97, Math.PI * 1.0, Math.PI * 2.0);
        ctx.quadraticCurveTo(cx + facing * r * 0.45, cy - r * 0.55, cx, cy - r * 0.42);
        ctx.quadraticCurveTo(cx - facing * r * 0.55, cy - r * 0.62, cx - r * 0.97, cy - r * 0.14);
        ctx.closePath();
        ctx.fill();
        // Tuft.
        ellipse(ctx, cx + facing * r * 0.30, cy - r * 1.02, r * 0.28, r * 0.16, cfg.hair);
        break;
      }
    }
    void eyeY;
  }

  function drawGlasses(ctx, cx, cy, r, facing) {
    const fx = cx + facing * r * 0.07;
    const eyeY = cy - r * 0.06;
    ctx.save();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = Math.max(3, r * 0.045);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(fx + side * r * 0.34, eyeY, r * 0.24, 0, Math.PI * 2);
      ctx.stroke();
      thickLine(ctx, fx + side * r * 0.58, eyeY - r * 0.05, cx + side * r * 0.95, eyeY - r * 0.16,
        Math.max(3, r * 0.04), '#1f2937');
    }
    thickLine(ctx, fx - r * 0.10, eyeY - r * 0.04, fx + r * 0.10, eyeY - r * 0.04,
      Math.max(3, r * 0.04), '#1f2937');
    ctx.restore();
  }

  /**
   * Draw one bean-head character. c = { x, groundY, h, type, expression,
   * action, t, seed, facing, squashIn } where h is full height and
   * squashIn (0..1) pops the character in from the ground.
   * Returns head/hold anchor points for bubbles and held props.
   */
  function drawCharacter(ctx, c) {
    const cfg = CHARACTERS[c.type] || CHARACTERS.hero;
    const h = c.h * cfg.scale;
    const t = c.t;
    const facing = c.facing || 1;
    const action = c.action;
    const outfit = cfg.outfits[(c.seed >>> 2) % cfg.outfits.length];
    const skin = SKIN_TONES[(c.seed >>> 5) % SKIN_TONES.length];
    const phase = (c.seed % 10) * 0.7;

    // --- Pose parameters per action ---
    let bob = Math.sin(t * 2.2 + phase) * h * 0.006;
    let jumpY = 0;
    let squash = 1;
    let lean = cfg.hunched ? facing * 0.10 : 0;
    let headTilt = Math.sin(t * 1.6 + phase) * 0.03;
    let shoulderLift = 0;
    let mouthOpen = 0;
    const legSwing = { a: 0, b: 0, liftA: 0, liftB: 0, spread: 0.16 };

    if (action === 'walk') {
      const s = Math.sin(t * 7 + phase);
      legSwing.a = s * 0.20; legSwing.b = -s * 0.20;
      legSwing.liftA = Math.max(0, Math.cos(t * 7 + phase)) * 0.05;
      legSwing.liftB = Math.max(0, -Math.cos(t * 7 + phase)) * 0.05;
      bob = Math.abs(Math.sin(t * 7 + phase)) * h * 0.018;
      lean += facing * 0.05;
    } else if (action === 'run') {
      const s = Math.sin(t * 11 + phase);
      legSwing.a = s * 0.30; legSwing.b = -s * 0.30;
      legSwing.liftA = Math.max(0, Math.cos(t * 11 + phase)) * 0.11;
      legSwing.liftB = Math.max(0, -Math.cos(t * 11 + phase)) * 0.11;
      bob = Math.abs(Math.sin(t * 11 + phase)) * h * 0.030;
      lean += facing * 0.20;
      mouthOpen = 0.35 + 0.3 * Math.sin(t * 11 + phase);
    } else if (action === 'jump' || action === 'celebrate') {
      const cycle = (t * (action === 'jump' ? 0.9 : 1.25) + phase * 0.1) % 1;
      jumpY = Math.sin(cycle * Math.PI) * h * (action === 'jump' ? 0.20 : 0.10);
      squash = cycle < 0.12 || cycle > 0.88 ? 0.88 : 1 + Math.sin(cycle * Math.PI) * 0.05;
      legSwing.spread = 0.22;
      legSwing.liftA = legSwing.liftB = jumpY / h * 0.55;
      if (action === 'celebrate') mouthOpen = 0.75;
    } else if (action === 'talk') {
      mouthOpen = 0.25 + 0.55 * Math.abs(Math.sin(t * 6.5 + phase));
      headTilt += Math.sin(t * 3.2 + phase) * 0.045;
      legSwing.liftB = Math.max(0, Math.sin(t * 6.5 + phase)) * 0.02;
    } else if (action === 'phone') {
      mouthOpen = 0.2 + 0.5 * Math.abs(Math.sin(t * 5.2 + phase)) * (Math.sin(t * 0.9 + phase) > -0.2 ? 1 : 0.15);
      headTilt += facing * 0.08 + Math.sin(t * 2.4 + phase) * 0.03;
    } else if (action === 'think') {
      headTilt += facing * 0.13;
      bob = Math.sin(t * 1.4 + phase) * h * 0.004;
    } else if (action === 'shrug') {
      shoulderLift = h * 0.035 * (0.7 + 0.3 * Math.sin(t * 3.4 + phase));
      headTilt += Math.sin(t * 3.4 + phase) * 0.06;
    } else if (action === 'point') {
      lean += facing * 0.07;
      bob += Math.sin(t * 4.5 + phase) * h * 0.008;
    } else if (action === 'wave') {
      bob += Math.abs(Math.sin(t * 4.2 + phase)) * h * 0.012;
      if (c.expression === 'happy' || c.expression === 'excited') mouthOpen = 0.55;
    } else if (action === 'hold') {
      bob += Math.sin(t * 2.8 + phase) * h * 0.008;
    }

    const pop = c.squashIn == null ? 1 : easeOutBack(c.squashIn);
    const scaleY = Math.max(0.05, pop) * squash;
    const scaleX = Math.max(0.05, pop) * (2 - squash) * 0.5 + Math.max(0.05, pop) * 0.5;

    // Geometry (bean proportions: big round head, short body).
    const legLen = h * (action === 'sit' ? 0.16 : 0.32);
    const torsoH = h * 0.34;
    const headR = h * 0.175;
    const hipY = c.groundY - legLen - bob - jumpY;
    const shoulderY = hipY - torsoH - shoulderLift;
    const headCY = shoulderY - headR * 0.95;
    const torsoW = h * 0.30;

    ctx.save();
    ctx.translate(c.x, c.groundY);
    ctx.scale(scaleX, scaleY);
    ctx.translate(-c.x, -c.groundY);

    // Ground shadow (shrinks while airborne).
    ctx.save();
    ctx.globalAlpha *= 0.28 - Math.min(0.16, jumpY / h * 0.5);
    ellipse(ctx, c.x, c.groundY + h * 0.012, torsoW * (0.95 - jumpY / h * 0.8), h * 0.028, '#000000');
    ctx.restore();

    // Speed lines for run.
    if (action === 'run') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = Math.max(3, h * 0.012);
      ctx.lineCap = 'round';
      for (let l = 0; l < 4; l += 1) {
        const ly = shoulderY + l * h * 0.11;
        const off = ((t * 3 + l * 0.31) % 1) * h * 0.22;
        ctx.beginPath();
        ctx.moveTo(c.x - facing * (torsoW * 0.8 + off), ly);
        ctx.lineTo(c.x - facing * (torsoW * 0.8 + off + h * 0.16), ly);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(c.x, hipY);
    ctx.rotate(lean * 0.55);
    ctx.translate(-c.x, -hipY);

    // --- Legs + shoes ---
    const hipLX = c.x - torsoW * 0.24;
    const hipRX = c.x + torsoW * 0.24;
    let footL; let footR; let kneeL = null; let kneeR = null;
    if (action === 'sit') {
      kneeL = [c.x - torsoW * 0.30 + facing * h * 0.10, hipY + h * 0.045];
      kneeR = [c.x + torsoW * 0.30 + facing * h * 0.10, hipY + h * 0.045];
      footL = [kneeL[0] + facing * h * 0.02, c.groundY - bob * 0.2];
      footR = [kneeR[0] + facing * h * 0.02, c.groundY - bob * 0.2];
      // Stool behind.
      ctx.fillStyle = '#92600f';
      roundRectPath(ctx, c.x - torsoW * 0.62, hipY + h * 0.035, torsoW * 1.24, h * 0.035, h * 0.015);
      ctx.fill();
      ctx.fillRect(c.x - torsoW * 0.52, hipY + h * 0.07, h * 0.035, c.groundY - hipY - h * 0.07);
      ctx.fillRect(c.x + torsoW * 0.52 - h * 0.035, hipY + h * 0.07, h * 0.035, c.groundY - hipY - h * 0.07);
    } else {
      footL = [c.x - torsoW * legSwing.spread * 1.6 + facing * legSwing.a * h,
        c.groundY - legSwing.liftA * h - jumpY * 0.35];
      footR = [c.x + torsoW * legSwing.spread * 1.6 + facing * legSwing.b * h,
        c.groundY - legSwing.liftB * h - jumpY * 0.35];
    }
    const legW = h * 0.082;
    const drawLeg = (hipX, knee, foot) => {
      if (knee) {
        thickLine(ctx, hipX, hipY, knee[0], knee[1], legW, cfg.pants);
        thickLine(ctx, knee[0], knee[1], foot[0], foot[1] - h * 0.02, legW * 0.85, cfg.pants);
      } else {
        thickLine(ctx, hipX, hipY, foot[0], foot[1] - h * 0.02, legW, cfg.pants);
      }
      ellipse(ctx, foot[0] + facing * h * 0.028, foot[1] - h * 0.012, h * 0.062, h * 0.028, '#1f2937');
      ellipse(ctx, foot[0] + facing * h * 0.028, foot[1] - h * 0.026, h * 0.058, h * 0.016, '#f8fafc');
    };
    drawLeg(hipLX, kneeL, footL);
    drawLeg(hipRX, kneeR, footR);

    // --- Arm targets (facing space: +x is where the character looks) ---
    const shLX = c.x - torsoW * 0.52;
    const shRX = c.x + torsoW * 0.52;
    const armLen = h * 0.30;
    let handL = [shLX - h * 0.07, shoulderY + armLen * 0.92];
    let handR = [shRX + h * 0.07, shoulderY + armLen * 0.92];
    let elbowBendL = -0.25;
    let elbowBendR = 0.25;
    const sway = Math.sin(t * 2.2 + phase) * h * 0.015;
    handL[0] += sway; handR[0] -= sway;

    if (action === 'walk' || action === 'run') {
      const speed = action === 'run' ? 11 : 7;
      const amp = action === 'run' ? 0.26 : 0.17;
      handL = [shLX + facing * Math.sin(t * speed + phase + Math.PI) * h * amp,
        shoulderY + armLen * (action === 'run' ? 0.62 : 0.85)];
      handR = [shRX + facing * Math.sin(t * speed + phase) * h * amp,
        shoulderY + armLen * (action === 'run' ? 0.62 : 0.85)];
      elbowBendL = elbowBendR = -facing * 0.7;
    } else if (action === 'point') {
      handR = [c.x + facing * h * 0.42, shoulderY + h * 0.02 + Math.sin(t * 4.5 + phase) * h * 0.012];
      elbowBendR = 0.05;
      handL = [shLX - facing * h * 0.05, shoulderY + armLen * 0.95];
    } else if (action === 'wave') {
      handR = [shRX + facing * h * 0.10 + Math.sin(t * 9 + phase) * h * 0.055, headCY - headR * 0.85];
      elbowBendR = facing * 0.9;
    } else if (action === 'celebrate' || action === 'jump') {
      const up = action === 'celebrate' ? 1 : 0.55 + jumpY / h * 1.6;
      handL = [shLX - h * 0.16, shoulderY - armLen * up];
      handR = [shRX + h * 0.16, shoulderY - armLen * up];
      elbowBendL = -0.3; elbowBendR = 0.3;
    } else if (action === 'shrug') {
      handL = [shLX - h * 0.20, shoulderY + h * 0.10];
      handR = [shRX + h * 0.20, shoulderY + h * 0.10];
      elbowBendL = -1.1; elbowBendR = 1.1;
    } else if (action === 'think') {
      handR = [c.x + facing * headR * 0.42, headCY + headR * 0.78];
      elbowBendR = facing * 1.2;
      handL = [c.x - facing * torsoW * 0.1, shoulderY + torsoH * 0.55];
      elbowBendL = -facing * 1.0;
    } else if (action === 'phone') {
      handR = [c.x + facing * headR * 0.92, headCY + headR * 0.05];
      elbowBendR = facing * 1.25;
      handL = [shLX + facing * h * 0.10, shoulderY + armLen * (0.55 + 0.18 * Math.sin(t * 3.4 + phase))];
      elbowBendL = -facing * 0.6;
    } else if (action === 'hold') {
      handL = [c.x + facing * h * 0.10 - h * 0.09, shoulderY + torsoH * 0.72];
      handR = [c.x + facing * h * 0.10 + h * 0.09, shoulderY + torsoH * 0.72];
      elbowBendL = -0.8; elbowBendR = 0.8;
    } else if (action === 'talk') {
      handR = [shRX + facing * h * 0.14, shoulderY + armLen * (0.45 + 0.22 * Math.sin(t * 6.5 + phase))];
      elbowBendR = facing * 0.7;
      handL = [shLX - h * 0.05, shoulderY + armLen * (0.75 + 0.15 * Math.cos(t * 5.1 + phase))];
      elbowBendL = -0.5;
    } else if (action === 'sit') {
      handL = [kneeL[0], kneeL[1] - h * 0.02];
      handR = [kneeR[0], kneeR[1] - h * 0.02];
      elbowBendL = -0.4; elbowBendR = 0.4;
      if (c.expression === 'thinking') {
        handR = [c.x + facing * headR * 0.42, headCY + headR * 0.78];
        elbowBendR = facing * 1.2;
      }
    }
    // The pointing/waving hand is the one on the facing side.
    if (facing < 0 && (action === 'point' || action === 'wave' || action === 'phone' || action === 'think')) {
      const tmpHand = handL; handL = handR; handR = tmpHand;
      const tmpBend = elbowBendL; elbowBendL = elbowBendR; elbowBendR = tmpBend;
    }

    const drawArm = (shX, hand, bend, shade) => {
      const midX = (shX + hand[0]) / 2;
      const midY = (shoulderY + hand[1]) / 2;
      const dx = hand[0] - shX;
      const dy = hand[1] - shoulderY;
      const len = Math.max(1, Math.hypot(dx, dy));
      const elbowX = midX + (-dy / len) * bend * h * 0.07;
      const elbowY = midY + (dx / len) * bend * h * 0.07 + h * 0.02;
      thickLine(ctx, shX, shoulderY + h * 0.02, elbowX, elbowY, h * 0.085, shade);
      thickLine(ctx, elbowX, elbowY, hand[0], hand[1], h * 0.068, skin);
      circle(ctx, hand[0], hand[1], h * 0.042, skin);
      return [elbowX, elbowY];
    };

    // Far arm first (slightly shaded), then torso, then near arm.
    drawArm(facing > 0 ? shLX : shRX, facing > 0 ? handL : handR,
      facing > 0 ? elbowBendL : elbowBendR, outfit);

    // --- Torso / outfit ---
    const hemY = hipY + (cfg.coat ? h * 0.13 : cfg.dress ? h * 0.10 : h * 0.035);
    const hemHalf = torsoW * (cfg.dress ? 0.78 : 0.56);
    ctx.fillStyle = outfit;
    ctx.beginPath();
    ctx.moveTo(c.x - torsoW * 0.52, shoulderY);
    ctx.quadraticCurveTo(c.x, shoulderY - h * 0.045, c.x + torsoW * 0.52, shoulderY);
    ctx.lineTo(c.x + hemHalf, hemY);
    ctx.quadraticCurveTo(c.x, hemY + h * 0.035, c.x - hemHalf, hemY);
    ctx.closePath();
    ctx.fill();
    // Shirt V / coat opening.
    ctx.fillStyle = cfg.coat ? '#38bdf8' : 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.moveTo(c.x - torsoW * 0.20, shoulderY + h * 0.005);
    ctx.lineTo(c.x + torsoW * 0.20, shoulderY + h * 0.005);
    ctx.lineTo(c.x, shoulderY + torsoH * (cfg.coat ? 0.85 : 0.42));
    ctx.closePath();
    ctx.fill();
    if (cfg.coat) {
      thickLine(ctx, c.x - torsoW * 0.20, shoulderY, c.x - torsoW * 0.10, hemY - h * 0.02, h * 0.018, 'rgba(0,0,0,0.18)');
      thickLine(ctx, c.x + torsoW * 0.20, shoulderY, c.x + torsoW * 0.10, hemY - h * 0.02, h * 0.018, 'rgba(0,0,0,0.18)');
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(c.x - hemHalf * 0.82, hemY - h * 0.11, torsoW * 0.30, h * 0.07);
      ctx.fillRect(c.x + hemHalf * 0.82 - torsoW * 0.30, hemY - h * 0.11, torsoW * 0.30, h * 0.07);
    }
    if (c.type === 'officer') {
      circle(ctx, c.x - torsoW * 0.30, shoulderY + torsoH * 0.34, h * 0.030, '#fbbf24');
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(c.x - torsoW * 0.52, shoulderY - h * 0.012, torsoW * 0.26, h * 0.026);
      ctx.fillRect(c.x + torsoW * 0.26, shoulderY - h * 0.012, torsoW * 0.26, h * 0.026);
    }
    if (!cfg.dress && !cfg.coat) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(c.x - hemHalf, hemY - h * 0.045, hemHalf * 2, h * 0.04);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(c.x - h * 0.028, hemY - h * 0.045, h * 0.056, h * 0.04);
    }
    if (cfg.dress) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = Math.max(2, h * 0.014);
      ctx.beginPath();
      ctx.moveTo(c.x - hemHalf * 0.92, hemY - h * 0.015);
      ctx.quadraticCurveTo(c.x, hemY + h * 0.03, c.x + hemHalf * 0.92, hemY - h * 0.015);
      ctx.stroke();
      ctx.restore();
    }

    drawArm(facing > 0 ? shRX : shLX, facing > 0 ? handR : handL,
      facing > 0 ? elbowBendR : elbowBendL, outfit);

    // Elder's cane.
    if (cfg.hunched && action !== 'celebrate' && action !== 'jump' && action !== 'hold' && action !== 'phone') {
      const caneHand = facing > 0 ? handR : handL;
      thickLine(ctx, caneHand[0], caneHand[1], caneHand[0] + facing * h * 0.05, c.groundY,
        Math.max(3, h * 0.018), '#92600f');
    }

    // --- Head ---
    ctx.save();
    ctx.translate(c.x, shoulderY);
    ctx.rotate(headTilt);
    ctx.translate(-c.x, -shoulderY);
    // Neck + ears.
    ctx.fillStyle = skin;
    ctx.fillRect(c.x - headR * 0.28, shoulderY - headR * 0.42, headR * 0.56, headR * 0.5);
    circle(ctx, c.x - headR * 0.92, headCY + headR * 0.08, headR * 0.20, skin);
    circle(ctx, c.x + headR * 0.92, headCY + headR * 0.08, headR * 0.20, skin);
    ellipse(ctx, c.x, headCY, headR * 0.94, headR, skin);
    drawAccessory(ctx, c.x, headCY, headR, cfg, c.seed, facing, headCY);
    drawFace(ctx, c.x, headCY, headR, c.expression, t, c.seed, mouthOpen, facing);
    if (cfg.moustache) {
      ctx.save();
      ctx.fillStyle = cfg.moustache;
      ellipse(ctx, c.x + facing * headR * 0.07 - headR * 0.16, headCY + headR * 0.34, headR * 0.20, headR * 0.075, cfg.moustache);
      ellipse(ctx, c.x + facing * headR * 0.07 + headR * 0.16, headCY + headR * 0.34, headR * 0.20, headR * 0.075, cfg.moustache);
      ctx.restore();
    }
    const wantsGlasses = cfg.accessory === 'glasses' || cfg.accessory === 'scientist'
      || (c.type === 'friend' && c.seed % 3 === 0);
    if (wantsGlasses) drawGlasses(ctx, c.x, headCY, headR, facing);

    // Phone pressed to the ear.
    if (action === 'phone') {
      const px = c.x + facing * headR * 0.98;
      const py = headCY + headR * 0.02;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(facing * 0.22);
      ctx.fillStyle = '#111827';
      roundRectPath(ctx, -headR * 0.16, -headR * 0.42, headR * 0.32, headR * 0.84, headR * 0.07);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      roundRectPath(ctx, -headR * 0.115, -headR * 0.36, headR * 0.23, headR * 0.62, headR * 0.04);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = 'rgba(56,189,248,0.95)';
      ctx.lineWidth = Math.max(2, headR * 0.05);
      ctx.lineCap = 'round';
      for (let a = 0; a < 3; a += 1) {
        ctx.globalAlpha *= 0.3 + 0.7 * Math.abs(Math.sin(t * 3.2 - a * 0.7));
        ctx.beginPath();
        ctx.arc(px + facing * headR * 0.18, py - headR * 0.42, headR * (0.20 + a * 0.17),
          facing > 0 ? -0.9 : Math.PI - 0.5, facing > 0 ? 0.5 : Math.PI + 0.9);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore(); // head tilt

    // Thought bubble.
    if (action === 'think' || (action === 'sit' && c.expression === 'thinking')) {
      const bx = c.x + facing * headR * 1.55;
      const by = headCY - headR * 1.55 + Math.sin(t * 2 + phase) * headR * 0.06;
      circle(ctx, c.x + facing * headR * 0.85, headCY - headR * 0.95, headR * 0.14, 'rgba(255,255,255,0.95)');
      circle(ctx, c.x + facing * headR * 1.18, headCY - headR * 1.25, headR * 0.22, 'rgba(255,255,255,0.95)');
      ellipse(ctx, bx, by, headR * 0.62, headR * 0.48, '#ffffff');
      circle(ctx, bx - headR * 0.42, by + headR * 0.10, headR * 0.30, '#ffffff');
      circle(ctx, bx + headR * 0.42, by + headR * 0.10, headR * 0.30, '#ffffff');
      ctx.fillStyle = '#7c3aed';
      ctx.font = `800 ${Math.round(headR * 0.72)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', bx, by + headR * 0.04);
    }

    ctx.restore(); // lean
    ctx.restore(); // pop/squash

    return {
      headX: c.x,
      headY: headCY,
      headR,
      holdX: c.x + facing * h * 0.10,
      holdY: shoulderY + torsoH * 0.72,
      height: h,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Toon scene composition                                              */
  /* ------------------------------------------------------------------ */

  /**
   * Precompute everything seeded about a scene (direction, palette,
   * second character, prop placement) so frames are stable and the
   * same project always renders identically.
   */
  function makeScenePlan(scene, index, topic, image, template) {
    const direction = deriveDirection(scene, index, topic);
    const seed = hashSeed(`${topic || ''}|${index}|toon`);
    const rng = mulberry32(seed);
    const paletteVariant = Math.floor(rng() * 3);
    const charSeed = Math.floor(rng() * 0xffffffff);
    const bigProp = direction.prop === 'train' || direction.prop === 'cobra';
    // A second character joins for dialogue feel, less often when a
    // big prop already fills the frame.
    const secondPresent = rng() < (bigProp ? 0.18 : 0.45)
      || direction.character === 'officer';
    const tplCast = template && Array.isArray(template.characters) && template.characters.length
      ? template.characters : null;
    const secondPool = (tplCast || ['friend', 'officer', 'woman', 'merchant', 'elder', 'hero'])
      .filter((name) => name !== direction.character);
    const second = secondPresent ? {
      type: secondPool[Math.floor(rng() * secondPool.length)],
      expression: ['happy', 'thinking', 'shocked', 'neutral', 'confident'][Math.floor(rng() * 5)],
      action: ['talk', 'wave', 'point', 'think', 'shrug', 'hold'][Math.floor(rng() * 6)],
      seed: Math.floor(rng() * 0xffffffff),
    } : null;
    // Template palette: accent always follows the template; the sky
    // follows it on dark sets (studio/night) so daytime scenes keep
    // their natural light while the video still reads as one brand.
    let palette = BG_PALETTES[direction.background][paletteVariant];
    const tplPal = template && template.palette;
    if (tplPal) {
      palette = { ...palette, accent: tplPal.accent || palette.accent };
      if ((direction.background === 'studio' || direction.background === 'night')
        && Array.isArray(tplPal.sky) && tplPal.sky.length >= 2) {
        palette.sky = [tplPal.sky[0], tplPal.sky[1]];
      }
    }
    return {
      scene,
      index,
      direction,
      seed,
      charSeed,
      palette,
      second,
      propSide: rng() < 0.5 ? -1 : 1,
      image: image || null,
      template: template || null,
    };
  }

  function applyCamera(ctx, W, H, camera, progress, t) {
    const cx = W / 2;
    const cy = H * 0.55;
    let scale = 1;
    let tx = 0;
    let ty = 0;
    let rot = 0;
    const p = easeInOut(progress);
    switch (camera) {
      case 'zoom-in': scale = lerp(1.0, 1.14, p); break;
      case 'zoom-out': scale = lerp(1.14, 1.0, p); break;
      case 'pan-left': scale = 1.08; tx = lerp(W * 0.035, -W * 0.035, p); break;
      case 'pan-right': scale = 1.08; tx = lerp(-W * 0.035, W * 0.035, p); break;
      case 'orbit':
        scale = 1.09;
        tx = Math.sin(progress * Math.PI * 2) * W * 0.028;
        ty = Math.cos(progress * Math.PI * 2) * H * 0.012;
        rot = Math.sin(progress * Math.PI * 2) * 0.012;
        break;
      case 'static':
      default:
        scale = 1 + Math.sin(t * 0.5) * 0.004;
        break;
    }
    ctx.translate(cx + tx, cy + ty);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }

  function drawSpeechBubble(ctx, W, H, text, headX, headY, headR, localT, alpha, accent, topOffset) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return;
    const pop = easeOutBack(localT / 0.38);
    if (pop <= 0.02) return;
    const fontSize = Math.round(W / 23);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 ${fontSize}px ${FONT}`;
    const maxTextW = W * 0.72;
    const lines = wrapLines(ctx, trimmed, maxTextW, 3);
    if (!lines.length) { ctx.restore(); return; }
    const lineH = fontSize * 1.22;
    const textW = Math.max(...lines.map((line) => ctx.measureText(line).width));
    const padX = W * 0.045;
    const padY = H * 0.018;
    const bw = textW + padX * 2;
    const bh = lines.length * lineH + padY * 2;
    const bobY = Math.sin(localT * 2.1) * H * 0.0035;
    let bx = W / 2 - bw / 2;
    bx = Math.max(W * 0.04, Math.min(W * 0.96 - bw, bx));
    const by = H * 0.115 + topOffset + bobY;
    const cx = bx + bw / 2;
    const cy = by + bh / 2;

    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    ctx.translate(-cx, -cy);

    // Tail down toward the speaker's head.
    const tailX = Math.max(bx + bw * 0.18, Math.min(bx + bw * 0.82, headX));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(tailX - W * 0.028, by + bh - 2);
    ctx.lineTo(tailX + W * 0.028, by + bh - 2);
    ctx.lineTo(headX, Math.min(headY - headR * 0.75, by + bh + H * 0.075));
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = 'rgba(0,0,0,0.30)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    roundRectPath(ctx, bx, by, bw, bh, Math.min(34, bh / 2.4));
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(3, W * 0.004);
    ctx.stroke();

    ctx.fillStyle = '#172554';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    lines.forEach((line, i) => {
      ctx.fillText(line, cx, by + padY + i * lineH);
    });
    ctx.restore();
  }

  function drawToonScene(ctx, W, H, plan, sceneCount, localT, duration, topic, subtitleStyle, globalProgress) {
    const baseAlpha = ctx.globalAlpha;
    const { scene, direction } = plan;
    const progress = duration > 0 ? clamp01(localT / duration) : 0;
    const t = localT;
    const portrait = H > W;
    const groundY = H * 0.80;
    const charH = Math.min(H * (portrait ? 0.40 : 0.54), W * 0.78);
    const enter = easeOut(localT / 0.65);
    const secondEnter = easeOut((localT - 0.28) / 0.65);

    // --- World layer (camera moves apply here, not to the UI) ---
    ctx.save();
    ctx.globalAlpha = baseAlpha;
    applyCamera(ctx, W, H, direction.camera, progress, t);
    drawBackground(ctx, W, H, direction.background, plan.palette, t, plan.seed, plan.image);

    const hasSecond = Boolean(plan.second);
    const mainTargetX = hasSecond ? W * (portrait ? 0.34 : 0.38) : W * 0.5;
    const secondTargetX = W * (portrait ? 0.70 : 0.65);
    const mainFacing = 1; // lead faces right, toward the second character/prop

    // Entrance: walk/slide in from the left; seated or jumping
    // characters pop up in place instead.
    const popInPlace = direction.action === 'sit' || direction.action === 'jump'
      || direction.action === 'celebrate';
    const mainX = popInPlace ? mainTargetX : lerp(-W * 0.14, mainTargetX, enter);
    const mainAction = (!popInPlace && enter < 1 && direction.action !== 'run')
      ? 'walk' : direction.action;

    // Big props sit behind/beside the cast.
    const prop = direction.prop;
    const holding = direction.action === 'hold' && prop !== 'none'
      && prop !== 'train' && prop !== 'cobra' && prop !== 'chart';
    const propX = hasSecond
      ? W * 0.13
      : mainTargetX + plan.propSide * W * (portrait ? 0.30 : 0.24);
    if (prop === 'train') {
      drawProp(ctx, 'train', W * 0.56, groundY - charH * 0.30, charH * 0.62, t, plan.seed, progress);
    } else if (prop === 'cobra') {
      drawProp(ctx, 'cobra', propX, groundY - charH * 0.34, charH * 0.68, t, plan.seed, progress);
    } else if (prop === 'chart' && !holding) {
      drawProp(ctx, 'chart', propX, groundY - charH * 0.40, charH * 0.62, t, plan.seed, progress);
    }

    // Second character slides in from the right, facing the lead.
    if (hasSecond) {
      const secondX = lerp(W * 1.14, secondTargetX, secondEnter);
      drawCharacter(ctx, {
        x: secondX,
        groundY,
        h: charH * 0.96,
        type: plan.second.type,
        expression: plan.second.expression,
        action: secondEnter < 1 ? 'walk' : plan.second.action,
        t: t + 1.7,
        seed: plan.second.seed,
        facing: -1,
      });
    }

    const anchors = drawCharacter(ctx, {
      x: mainX,
      groundY,
      h: charH,
      type: direction.character,
      expression: direction.expression,
      action: mainAction,
      t,
      seed: plan.charSeed,
      facing: mainFacing,
      squashIn: popInPlace ? clamp01(localT / 0.45) : 1,
    });

    // Small props: held in front, or standing/floating beside the lead.
    if (prop !== 'none' && prop !== 'train' && prop !== 'cobra' && prop !== 'chart') {
      if (holding) {
        const heldSize = prop === 'phone' ? charH * 0.30 : charH * 0.40;
        drawProp(ctx, prop, anchors.holdX, anchors.holdY - heldSize * 0.18,
          heldSize, t, plan.seed, progress);
      } else if (!(prop === 'phone' && direction.action === 'phone')) {
        const floaty = prop === 'coin' || prop === 'money' || prop === 'phone' || prop === 'book';
        const size = charH * (prop === 'laptop' ? 0.42 : 0.46);
        const py = floaty
          ? groundY - charH * 0.42 + Math.sin(t * 2.2) * charH * 0.02
          : groundY - size * 0.42;
        drawProp(ctx, prop, propX, py, size, t, plan.seed, progress);
      }
    } else if (prop === 'chart' && holding) {
      drawProp(ctx, 'chart', anchors.holdX, anchors.holdY - charH * 0.16,
        charH * 0.44, t, plan.seed, progress);
    }

    if (direction.action === 'celebrate') {
      drawConfetti(ctx, W, H, t, plan.seed, 0.95);
    }
    ctx.restore();

    // --- UI layer (never moves with the camera) ---
    const uiEnter = easeOut(localT / 0.45);
    drawTopPills(ctx, W, H, topic, plan.index, sceneCount, baseAlpha * uiEnter);
    const topPillSubtitle = String(subtitleStyle || '').toLowerCase() === 'top-pill';
    drawSpeechBubble(ctx, W, H, scene.onScreenText || topic,
      mainTargetX, groundY - charH * 0.92, charH * 0.175,
      localT, baseAlpha, plan.palette.accent, topPillSubtitle ? H * 0.085 : 0);
    const tpl = plan.template || null;
    const typeScale = (tpl && tpl.typography && Number(tpl.typography.scale)) || 1;
    drawSubtitles(ctx, W, H, scene, subtitleStyle, progress,
      baseAlpha * captionAlpha(localT, duration), typeScale);
    drawProgressBar(ctx, W, H, globalProgress, baseAlpha, tpl);
  }

  /** Preload scene background images; failures resolve to null. */
  function preloadSceneImages(scenes) {
    return Promise.all(scenes.map((scene) => new Promise((resolve) => {
      const url = scene && typeof scene.imageUrl === 'string' ? scene.imageUrl.trim() : '';
      if (!url || typeof Image === 'undefined') { resolve(null); return; }
      const img = new Image();
      let settled = false;
      const done = (value) => { if (!settled) { settled = true; resolve(value); } };
      const timer = setTimeout(() => done(null), 6000);
      img.crossOrigin = 'anonymous';
      img.onload = () => { clearTimeout(timer); done(img.width > 0 ? img : null); };
      img.onerror = () => { clearTimeout(timer); done(null); };
      img.src = url;
    })));
  }

  /**
   * Render a project in the browser.
   * @param {object} project full project (scenes, voiceover, topic, options)
   * @param {object} opts { format, subtitleStyle, container, onProgress,
   *                        engine: 'toon' (default) | 'template' }
   * @returns {Promise<{blob, mimeType, ext, durationSec, width, height, format}>}
   */
  /**
   * Shared render preparation for the Canvas2D and WebGPU renderers:
   * resolves format/template/quality, scene timing (voiceover-matched),
   * toon plans and background images, and decodes the voiceover.
   * opts: { format, subtitleStyle, engine: 'toon'|'template',
   *         template (video template object), quality }
   */
  async function prepareRender(project, opts = {}) {
    if (!isSupported()) {
      throw new Error('This browser cannot record video (MediaRecorder unavailable). '
        + 'Try Chrome or Edge, or run the studio with Docker for server rendering.');
    }
    const format = FORMATS[opts.format] ? opts.format : (project.options?.format || '9:16');
    const template = opts.template || null;
    const quality = resolveQuality(opts.quality || project.options?.quality || 'auto');
    const size = internalSize(format, quality);
    const subtitleStyle = opts.subtitleStyle || project.options?.subtitleStyle
      || (template && template.captionStyle) || 'pill';
    const engine = (opts.engine || project.options?.engine) === 'template' ? 'template' : 'toon';
    const scenes = (project.scenes && project.scenes.length)
      ? project.scenes
      : [{ onScreenText: project.topic || 'Untitled', narration: '', durationSec: 10 }];
    let durations = scenes.map((sc) => Math.min(30, Math.max(2.5, Number(sc.durationSec) || 8)));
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

    // Toon plans + background images are resolved before recording so
    // the first recorded frame is already the finished look.
    const images = engine === 'toon' ? await preloadSceneImages(scenes) : scenes.map(() => null);
    const plans = scenes.map((scene, i) => makeScenePlan(scene, i, project.topic, images[i], template));

    return {
      project, format, template, quality,
      width: size.width, height: size.height,
      outputWidth: FORMATS[format].width, outputHeight: FORMATS[format].height,
      subtitleStyle, engine, scenes, durations, starts, total, plans,
      audioCtx, audioBuffer,
    };
  }

  /** Scene index + local time for an elapsed time (binary-search free, scenes are few). */
  function sceneAt(prepared, elapsed) {
    const { starts, durations, scenes } = prepared;
    let index = starts.findIndex((start, i) => elapsed < start + durations[i]);
    if (index === -1) index = scenes.length - 1;
    return { index, localT: Math.max(0, elapsed - starts[index]) };
  }

  /**
   * Record a canvas to a video blob with voiceover mixing.
   * drawAt(elapsedSec) paints one frame. Low-load behaviour: frames
   * are paced to 30fps (rAF ticks in between are skipped), the clock
   * and audio pause while the tab is hidden, and the bitrate follows
   * the resolved quality. Shared by Canvas2D and WebGPU renderers so
   * capture/upload behaviour is identical.
   */
  async function recordCanvas(canvas, prepared, drawAt, opts = {}) {
    const { total, scenes, quality } = prepared;
    let { audioCtx } = prepared;
    const { audioBuffer } = prepared;

    const stream = canvas.captureStream(FPS);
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
      videoBitsPerSecond: QUALITY_BITRATES[quality] || QUALITY_BITRATES.balanced,
      audioBitsPerSecond: 160_000,
    });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};

    // Paint the first frame before recording starts.
    drawAt(0);

    recorder.start(250);
    if (audioSource) {
      try { audioSource.start(); } catch { /* already started */ }
    }

    // Active-time clock: hidden-tab time does not advance the video
    // (audio suspends with it), so narration stays in sync.
    let elapsed = 0;
    let lastTick = performance.now();
    let lastDraw = 0;
    const frameInterval = 1000 / FPS;
    await new Promise((resolve) => {
      const frame = (now) => {
        const tick = typeof now === 'number' ? now : performance.now();
        const deltaMs = tick - lastTick;
        lastTick = tick;
        if (typeof document !== 'undefined' && document.hidden) {
          if (audioCtx && audioCtx.state === 'running') audioCtx.suspend().catch(() => {});
          requestAnimationFrame(frame);
          return;
        }
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        elapsed += Math.min(deltaMs, 250) / 1000;
        if (elapsed >= total) { resolve(); return; }
        if (tick - lastDraw >= frameInterval - 2) {
          lastDraw = tick;
          drawAt(elapsed);
          const { index } = sceneAt(prepared, elapsed);
          onProgress({
            percent: Math.min(100, Math.round((elapsed / total) * 100)),
            sceneIndex: index,
            sceneCount: scenes.length,
            elapsedSec: elapsed,
            totalSec: total,
            renderer: opts.rendererLabel || 'canvas',
            quality,
          });
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });

    // Final frame at 100%.
    drawAt(total);
    onProgress({
      percent: 100, sceneIndex: scenes.length - 1, sceneCount: scenes.length,
      elapsedSec: total, totalSec: total,
      renderer: opts.rendererLabel || 'canvas', quality,
    });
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
      width: prepared.width,
      height: prepared.height,
      outputWidth: prepared.outputWidth,
      outputHeight: prepared.outputHeight,
      format: prepared.format,
      quality,
      templateId: (prepared.template && prepared.template.id) || '',
    };
  }

  /**
   * Canvas2D renderer. opts adds template + quality (see
   * prepareRender). Result includes renderer:'canvas'.
   */
  async function renderProjectVideo(project, opts = {}) {
    const prepared = await prepareRender(project, opts);
    const { width: W, height: H, scenes, durations, total, plans, engine, template } = prepared;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.className = 'browser-render-canvas';
    if (opts.container) {
      opts.container.innerHTML = '';
      opts.container.appendChild(canvas);
    }
    const ctx = canvas.getContext('2d');

    const drawScene = (index, localT, globalProgress) => {
      if (engine === 'template') {
        drawTemplateScene(ctx, W, H, scenes[index], index, scenes.length,
          localT, durations[index], project.topic, prepared.subtitleStyle, globalProgress, template);
      } else {
        drawToonScene(ctx, W, H, plans[index], scenes.length,
          localT, durations[index], project.topic, prepared.subtitleStyle, globalProgress);
      }
    };
    const drawAt = (elapsed) => {
      const clamped = Math.min(elapsed, total);
      const { index, localT } = sceneAt(prepared, clamped);
      drawSceneTransition(ctx, W, H, drawScene, index, localT, durations[index],
        template, total > 0 ? clamped / total : 1, scenes.length);
    };

    const result = await recordCanvas(canvas, prepared, drawAt, { ...opts, rendererLabel: 'canvas' });
    return { ...result, renderer: 'canvas' };
  }

  window.BrowserRender = {
    renderProjectVideo,
    isSupported,
    FORMATS,
    // Shared internals for the WebGPU renderer (public/webgpu-render.js):
    // same scene drawing, timing, capture and upload behaviour.
    _internals: {
      prepareRender, recordCanvas, sceneAt,
      makeScenePlan, drawToonScene, drawTemplateScene, drawSceneTransition,
      preloadSceneImages, pickMimeType, isSupported,
      resolveQuality, internalSize, templateTransition, transitionProgress,
      captionAlpha, FORMATS, FPS,
    },
    // Pure helpers exposed for tests; harmless in production.
    _test: {
      deriveDirection, hashSeed, resolveQuality, internalSize,
      templateTransition, transitionProgress, captionAlpha,
    },
  };
})();
