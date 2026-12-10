'use strict';
/**
 * Fully Automated AI Video Production Studio — standalone server.
 *
 * Pipeline: Discover Topics -> Script Generator -> Scene Planner ->
 * Video Generation (approval-gated) -> Voiceover Studio -> Video Editor ->
 * Completed Videos (FFmpeg render) -> SEO + Publishing (approval-gated,
 * direct publish to YouTube / Instagram / Facebook with the user's tokens).
 * A one-call pipeline endpoint runs individual stages from project options.
 *
 * Storage: JSON file under data/. Renders + voiceovers under output/.
 * Secrets: Bring Your Own Key/Token — the user's LLM key, TTS key and
 * social tokens arrive per-request in headers (x-llm-api-key,
 * x-llm-provider, x-llm-model, x-tts-api-key, x-tts-provider,
 * x-youtube-token, x-instagram-token, x-instagram-user-id,
 * x-facebook-token, x-facebook-page-id; legacy x-gemini-api-key is an
 * alias for a Gemini LLM key). They are used only for that request and
 * are never logged, never stored on the server, and never returned to
 * the browser (status booleans only). The optional server fallback is
 * process.env.GEMINI_API_KEY.
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const templates = require('./lib/templates');
const llm = require('./lib/llm');
const social = require('./lib/social');
const { renderProject, FORMATS, ffmpegAvailable } = require('./lib/render');
const { toonAvailable, toonUnavailableError, renderToonProject } = require('./lib/toon-render');
const directionLib = require('./lib/direction');
const videoTemplates = require('./lib/video-templates');

const ROOT = __dirname;
// On Vercel (serverless) the app directory is read-only; use /tmp for storage.
const STORAGE_ROOT = process.env.VERCEL ? '/tmp/ai-video-studio' : ROOT;
const DATA_DIR = path.join(STORAGE_ROOT, 'data');
const OUTPUT_DIR = path.join(STORAGE_ROOT, 'output');
const DB_FILE = path.join(DATA_DIR, 'projects.json');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const app = express();
app.use(express.json({ limit: '2mb' }));
// Friendly JSON error for malformed bodies instead of Express's HTML page.
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Upload too large. Browser-rendered videos are capped at 50 MB.', code: 'UPLOAD_TOO_LARGE' });
  }
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    return res.status(400).json({ error: 'Invalid JSON body. Send a valid JSON object.' });
  }
  return next(err);
});
app.use(express.static(path.join(ROOT, 'public')));
app.use('/output', express.static(OUTPUT_DIR));

// ---------- tiny JSON store ----------
function defaultSettings() {
  return {
    language: 'hi',
    format: '9:16',
    voice: 'Orus',
    tone: 'dramatic',
    creativity: 0.7,
    sceneCount: 6,
    subtitleStyle: 'pill',
    renderEngine: 'auto', // auto | toon | template
    templateId: '', // video template id (lib/video-templates.js), '' = none
    renderer: 'auto', // browser renderer: auto | webgpu | canvas
    quality: 'auto', // browser render quality: auto | high | balanced | lite
    aiImages: false,
    requireGenerationApproval: true,
    requirePublishingApproval: true,
  };
}
function loadDb() {
  try {
    const db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (!Array.isArray(db.projects)) db.projects = [];
    db.settings = { ...defaultSettings(), ...(db.settings || {}) };
    return db;
  } catch {
    return { projects: [], settings: defaultSettings() };
  }
}
function saveDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}
/** Fill in fields added after a project was created (old JSON stores). */
function ensureProject(p) {
  p.options = p.options || {};
  p.scenes = p.scenes || [];
  p.subtitles = p.subtitles || [];
  p.publishing = p.publishing || [];
  p.seo = p.seo || [];
  p.published = p.published || {};
  p.pipeline = p.pipeline || {};
  p.generation = p.generation || { status: 'not-started', approved: false };
  if (p.voiceover === undefined) p.voiceover = null;
  if (p.render === undefined) p.render = null;
  if (p.script === undefined) p.script = null;
  if (!p.templateId && p.options.templateId) p.templateId = p.options.templateId;
  if (p.templateId && !p.options.templateId) p.options.templateId = p.templateId;
  return p;
}
function getProject(db, id) {
  const p = db.projects.find((x) => x.id === id);
  if (!p) { const e = new Error('Project not found'); e.status = 404; throw e; }
  return ensureProject(p);
}

// ---------- Bring Your Own Key / Token (headers, per-request only) ----------
const SECRET_HEADERS = [
  'x-llm-api-key', 'x-gemini-api-key', 'x-tts-api-key',
  'x-youtube-token', 'x-instagram-token', 'x-facebook-token',
];
function headerValue(req, name) {
  const raw = req.get(name);
  if (!raw || typeof raw !== 'string') return '';
  const value = raw.trim();
  if (!value || value.length > 2000 || /\s/.test(value)) return '';
  return value;
}
/** Resolved LLM config for this request (legacy Gemini header = alias). */
function llmConfig(req) {
  const legacyKey = headerValue(req, 'x-gemini-api-key');
  const key = headerValue(req, 'x-llm-api-key') || legacyKey;
  const provider = headerValue(req, 'x-llm-provider')
    || (legacyKey && !headerValue(req, 'x-llm-api-key') ? 'gemini' : '');
  return llm.resolveConfig({ key, provider, model: headerValue(req, 'x-llm-model') });
}
function geminiConfigured(req, cfg) {
  const config = cfg || llmConfig(req);
  return Boolean(
    headerValue(req, 'x-gemini-api-key')
    || llm.serverKeyConfigured()
    || (config.configured && config.provider === 'gemini'));
}
function ttsConfig(req, cfg) {
  return llm.resolveTtsConfig({
    ttsKey: headerValue(req, 'x-tts-api-key'),
    ttsProvider: headerValue(req, 'x-tts-provider'),
    ttsModel: headerValue(req, 'x-tts-model'),
    llmConfig: cfg || llmConfig(req),
  });
}
function scrubSecrets(req, message) {
  let out = String(message || 'Something went wrong');
  for (const name of SECRET_HEADERS) {
    const value = req.get(name);
    if (value && value.trim().length >= 8) out = out.split(value.trim()).join('[redacted]');
  }
  // Providers sometimes echo a masked key back — strip key-shaped fragments.
  out = out.replace(/\b(sk-[A-Za-z0-9*_-]{4,}|AIza[A-Za-z0-9*_-]{4,}|AQ\.[A-Za-z0-9*_-]{4,}|gsk_[A-Za-z0-9*_-]{4,}|xai-[A-Za-z0-9*_-]{4,}|EA[A-Za-z0-9*_-]{10,})/g, '[redacted]');
  return out;
}

function wrap(fn) {
  return async (req, res) => {
    try { await fn(req, res); }
    catch (err) {
      res.status(err.status || 400).json({
        error: scrubSecrets(req, err.message),
        ...(err.code ? { code: err.code } : {}),
        ...(err.aiError ? { aiError: scrubSecrets(req, err.aiError) } : {}),
        ...(err.source ? { source: err.source } : {}),
        ...(err.canUseTemplate ? { canUseTemplate: true } : {}),
        ...(err.provider ? { provider: err.provider } : {}),
        ...(err.model ? { model: err.model } : {}),
      });
    }
  };
}
function badRequest(message) {
  const e = new Error(message);
  e.status = 400;
  return e;
}
/**
 * An AI generation failure when a key IS configured. This must surface
 * visibly — never silently substitute the offline template. The UI
 * offers "Retry with AI" or an explicit "Use template instead".
 */
function aiFailure(cfg, err, what) {
  const e = new Error(`AI ${what} failed: ${err.message}`);
  e.status = err.status || 502;
  e.code = err.code || 'AI_GENERATION_FAILED';
  e.aiError = err.message;
  e.source = 'ai-failed';
  e.canUseTemplate = true;
  e.provider = cfg.provider;
  e.model = cfg.model;
  return e;
}

// ---------- small validators / coercers ----------
function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
function cleanString(value, max = 80) {
  if (typeof value !== 'string') return undefined;
  const s = value.trim().slice(0, max);
  return s || undefined;
}
function cleanCreativity(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : undefined;
}
/** Merge recognised option fields from a body into project.options. */
const RENDERERS = ['auto', 'webgpu', 'canvas'];
const QUALITIES = ['auto', 'high', 'balanced', 'lite'];
function applyOptions(project, body, settings) {
  const b = body || {};
  const o = project.options;
  const pick = (key, value) => { if (value !== undefined) o[key] = value; };
  // Video template: when a (new) template is chosen, its defaults seed
  // the options first; explicit fields in the same body then override.
  // Re-sending the same templateId does not reset user edits.
  const tpl = videoTemplates.templateById(b.templateId);
  if (tpl && (o.templateId !== tpl.id || b.applyTemplate === true)) {
    Object.assign(o, videoTemplates.templateOptionDefaults(tpl));
    project.templateId = tpl.id;
  } else if (tpl) {
    o.templateId = tpl.id;
    project.templateId = tpl.id;
  } else if (b.templateId === '' || b.templateId === null) {
    o.templateId = '';
    project.templateId = '';
  }
  pick('renderer', RENDERERS.includes(String(b.renderer || '').toLowerCase())
    ? String(b.renderer).toLowerCase() : undefined);
  pick('quality', QUALITIES.includes(String(b.quality || '').toLowerCase())
    ? String(b.quality).toLowerCase() : undefined);
  pick('mode', cleanString(b.mode, 40));
  pick('language', cleanString(b.language, 10));
  pick('format', FORMATS[b.format] ? b.format : undefined);
  pick('voice', cleanString(b.voice, 40));
  pick('tone', cleanString(b.tone, 60));
  pick('subtitleStyle', cleanString(b.subtitleStyle, 40));
  pick('renderEngine', ['auto', 'toon', 'template'].includes(String(b.renderEngine || '').toLowerCase())
    ? String(b.renderEngine).toLowerCase() : undefined);
  if (b.aiImages !== undefined) pick('aiImages', b.aiImages === true || b.aiImages === 'true');
  if (b.durationSec !== undefined) pick('durationSec', clampInt(b.durationSec, 10, 600, o.durationSec || 60));
  if (b.sceneCount !== undefined) pick('sceneCount', clampInt(b.sceneCount, 1, 30, o.sceneCount || 6));
  if (b.creativity !== undefined) pick('creativity', cleanCreativity(b.creativity));
  // Fill gaps from settings once, so pipeline stages have complete options.
  if (settings) {
    o.language = o.language || settings.language || 'hi';
    o.format = o.format || settings.format || '9:16';
    o.voice = o.voice || settings.voice || 'Orus';
    o.tone = o.tone || settings.tone || 'dramatic';
    if (o.creativity === undefined) o.creativity = settings.creativity ?? 0.7;
    o.subtitleStyle = o.subtitleStyle || settings.subtitleStyle || 'pill';
    o.renderEngine = o.renderEngine || settings.renderEngine || 'auto';
    o.renderer = o.renderer || settings.renderer || 'auto';
    o.quality = o.quality || settings.quality || 'auto';
    if (o.templateId === undefined) o.templateId = settings.templateId || '';
    if (!project.templateId && o.templateId) project.templateId = o.templateId;
    if (o.aiImages === undefined) o.aiImages = Boolean(settings.aiImages);
    o.durationSec = o.durationSec || 60;
    if (!o.sceneCount) o.sceneCount = settings.sceneCount || 6;
  }
  // Keep legacy top-level fields in sync.
  if (o.mode) project.mode = o.mode;
  if (o.language) project.language = o.language;
  if (o.durationSec) project.durationSec = o.durationSec;
  return o;
}

// ---------- project views ----------
function renderView(p) {
  if (!p.render) return null;
  return { ...p.render, url: `/output/${path.basename(p.render.file)}` };
}
function publicProject(p) {
  ensureProject(p);
  return {
    id: p.id, topic: p.topic, prompt: p.prompt || null,
    templateId: p.templateId || p.options.templateId || '',
    mode: p.mode, language: p.language, durationSec: p.durationSec,
    format: p.options.format || null, voice: p.options.voice || null,
    options: p.options,
    status: p.status, createdAt: p.createdAt,
    sceneCount: (p.scenes || []).length,
    hasScript: Boolean(p.script),
    hasVoiceover: Boolean(p.voiceover),
    voiceover: p.voiceover ? { url: p.voiceover.url, voice: p.voiceover.voice, provider: p.voiceover.provider || null } : null,
    seo: p.seo,
    publishing: p.publishing,
    published: p.published,
    pipeline: p.pipeline,
    render: p.render ? { url: `/output/${path.basename(p.render.file)}`, ...p.render, file: undefined } : null,
  };
}
function fullProject(p) {
  ensureProject(p);
  return { ...p, render: renderView(p) };
}

// ---------- dashboard / providers / health ----------
app.get('/api/dashboard', wrap(async (req, res) => {
  const db = loadDb();
  const cfg = llmConfig(req);
  const byStatus = {};
  for (const p of db.projects) byStatus[p.status] = (byStatus[p.status] || 0) + 1;
  res.json({
    totalProjects: db.projects.length,
    byStatus,
    completedVideos: db.projects.filter((p) => p.render).length,
    geminiConfigured: geminiConfigured(req, cfg),
    llmConfigured: cfg.configured,
    provider: cfg.provider,
    serverKeyConfigured: llm.serverKeyConfigured(),
    recent: db.projects.slice(-6).reverse().map(publicProject),
  });
}));

app.get('/api/providers', wrap(async (req, res) => {
  res.json({
    providers: llm.PROVIDERS.map((p) => ({
      id: p.id, name: p.name, keyHint: p.keyHint,
      defaultModel: p.defaultModel, models: p.models,
      ttsModels: p.ttsModels || [], tts: p.tts,
      image: llm.IMAGE_PROVIDERS.includes(p.id),
      imageModel: llm.IMAGE_MODELS[p.id] || null,
    })),
    serverKeyConfigured: llm.serverKeyConfigured(),
  });
}));

app.get('/api/health', (req, res) => {
  const cfg = llmConfig(req);
  const canFfmpeg = ffmpegAvailable();
  const canToon = toonAvailable();
  res.json({
    ok: true,
    llmConfigured: cfg.configured,
    provider: cfg.provider,
    geminiConfigured: geminiConfigured(req, cfg),
    serverKeyConfigured: llm.serverKeyConfigured(),
    // Serverless hosts (Vercel) have neither FFmpeg nor Python/pycairo:
    // the frontend then renders animated characters in the user's browser
    // and uploads the result. Docker/local get the ToonKit engine.
    ffmpegAvailable: canFfmpeg,
    toonAvailable: canToon,
    engines: { toon: canToon, ffmpeg: canFfmpeg, browser: true, webgpu: 'client-detected' },
    browserRenderers: ['auto', 'webgpu', 'canvas'],
    renderQualities: QUALITIES,
    // Default engine 'auto' resolves to:
    renderEngine: canToon ? 'toon' : (canFfmpeg ? 'ffmpeg' : 'browser'),
  });
});

// ---------- video templates ----------
app.get('/api/video-templates', wrap(async (req, res) => {
  res.json({
    templates: videoTemplates.publicTemplates(),
    categories: videoTemplates.CATEGORIES,
    transitions: videoTemplates.TRANSITIONS,
  });
}));

// ---------- projects ----------
app.get('/api/projects', wrap(async (req, res) => {
  res.json(loadDb().projects.map(publicProject).reverse());
}));

app.post('/api/projects', wrap(async (req, res) => {
  const db = loadDb();
  const body = req.body || {};
  const prompt = cleanString(body.prompt, 500);
  const topic = cleanString(body.topic, 500) || cleanString(body.title, 500) || prompt;
  if (!topic) throw badRequest('topic (or prompt) is required');
  const mode = cleanString(body.mode, 40) || 'explainer';
  const project = {
    id: crypto.randomBytes(6).toString('hex'),
    topic,
    prompt: prompt || null,
    templateId: videoTemplates.isValidTemplateId(body.templateId) ? body.templateId : '',
    mode: templates.isFitness(topic, mode) ? 'fitness' : mode,
    language: cleanString(body.language, 10) || db.settings.language,
    durationSec: clampInt(body.durationSec, 10, 600, 60),
    options: {},
    status: 'draft',
    script: null,
    scenes: [],
    generation: { status: 'not-started', approved: false },
    voiceover: null,
    subtitles: [],
    seo: [],
    publishing: [],
    published: {},
    pipeline: {},
    render: null,
    createdAt: new Date().toISOString(),
  };
  // A chosen template seeds mode/options; an explicit non-default mode
  // in the body still wins via applyOptions ordering.
  applyOptions(project, body.mode && body.mode !== 'explainer'
    ? { ...body, mode: project.mode } : body, db.settings);
  if (project.templateId) {
    const tpl = videoTemplates.templateById(project.templateId);
    if (tpl && (!body.mode || body.mode === 'explainer')) project.mode = tpl.mode;
  }
  db.projects.push(project);
  saveDb(db);
  res.status(201).json(fullProject(project));
}));

app.get('/api/projects/:id', wrap(async (req, res) => {
  res.json(fullProject(getProject(loadDb(), req.params.id)));
}));

app.put('/api/projects/:id', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  const body = req.body || {};
  if (typeof body.topic === 'string' && body.topic.trim()) project.topic = body.topic.trim().slice(0, 300);
  if (typeof body.prompt === 'string') project.prompt = body.prompt.slice(0, 2000);
  applyOptions(project, body, db.settings);
  saveDb(db);
  res.json(fullProject(project));
}));

app.delete('/api/projects/:id', wrap(async (req, res) => {
  const db = loadDb();
  db.projects = db.projects.filter((p) => p.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
}));

// ---------- Discover Topics ----------
app.get('/api/topics', wrap(async (req, res) => {
  const theme = req.query.theme || '';
  const cfg = llmConfig(req);
  const base = {
    themes: Object.keys(templates.THEMES),
    llmConfigured: cfg.configured,
    provider: cfg.provider,
    geminiConfigured: geminiConfigured(req, cfg),
  };
  if (req.query.ai === '1') {
    if (!cfg.configured) {
      return res.json({
        ...base, ideas: templates.topicIdeas(theme), source: 'template',
        aiError: 'No LLM API key available for AI topic ideas. Add your own key in Settings (Bring Your Own Key) — showing offline template ideas.',
      });
    }
    try {
      const out = await llm.aiTopicIdeas(theme, cfg);
      return res.json({
        ...base, ideas: out.ideas, source: out.provider,
        provider: out.provider, model: out.model,
        ...(out.modelNote ? { modelNote: out.modelNote } : {}),
      });
    } catch (err) {
      // Key configured but AI failed: do NOT silently show templates.
      return res.json({
        ...base, ideas: [], source: 'ai-failed', canUseTemplate: true,
        provider: cfg.provider, model: cfg.model,
        aiError: scrubSecrets(req, err.message),
      });
    }
  }
  return res.json({ ...base, ideas: templates.topicIdeas(theme) });
}));

// ---------- stage implementations (shared by endpoints + pipeline) ----------
function projectTemplate(project) {
  return videoTemplates.templateById(
    project.templateId || (project.options && project.options.templateId));
}

async function doScript(project, cfg, overrides = {}) {
  const o = project.options;
  const tpl = projectTemplate(project);
  const opts = {
    template: tpl,
    topic: project.topic,
    language: overrides.language || o.language || project.language,
    mode: project.mode,
    durationSec: overrides.durationSec || o.durationSec || project.durationSec || 60,
    tone: overrides.tone || o.tone,
    creativity: overrides.creativity !== undefined ? overrides.creativity : o.creativity,
  };
  let script;
  const wantAi = overrides.ai !== false && !overrides.useTemplate;
  if (wantAi && cfg.configured) {
    try {
      script = await llm.aiScript({ ...opts, config: cfg });
    } catch (err) {
      if (!overrides.useTemplateOnError) throw aiFailure(cfg, err, 'script generation');
      script = { ...templates.generateScript(opts), source: 'template-fallback', aiError: err.message };
    }
  } else {
    script = { ...templates.generateScript(opts), source: overrides.useTemplate ? 'template' : 'template' };
    if (wantAi && !cfg.configured) {
      script.aiError = 'No LLM API key available for an AI script. Add your own key in Settings (Bring Your Own Key) — this is the offline template script.';
    }
  }
  if (tpl && !script.templateId) script.templateId = tpl.id;
  project.script = script;
  project.status = 'scripted';
  return script;
}

function doScenes(project, sceneCount) {
  if (!project.script) throw badRequest('Generate a script first');
  const count = sceneCount !== undefined && sceneCount !== null
    ? clampInt(sceneCount, 1, 30, undefined)
    : (project.options.sceneCount || undefined);
  project.scenes = directionLib.ensureScenesDirection(templates.planScenes(
    project.script, project.options.durationSec || project.durationSec || 60, count,
    projectTemplate(project)), project.topic);
  project.subtitles = project.scenes.map((s, i) => ({
    index: i + 1, text: s.narration, sceneId: s.id,
  }));
  project.status = 'planned';
  return project.scenes;
}

async function doVoiceover(project, req, cfg, voiceOverride) {
  if (!project.script) throw badRequest('Generate a script first');
  const tts = ttsConfig(req, cfg);
  if (tts.error) {
    const err = badRequest(tts.error);
    err.code = 'NO_TTS_KEY';
    throw err;
  }
  const voice = cleanString(voiceOverride, 40) || project.options.voice || 'Orus';
  const result = await llm.generateVoiceover({
    sections: project.script.sections,
    voice,
    language: project.options.language || project.language,
    ttsConfig: tts,
  });
  const file = path.join(OUTPUT_DIR, `${project.id}-voice.${result.ext}`);
  fs.writeFileSync(file, result.audio);
  project.voiceover = {
    file,
    url: `/output/${path.basename(file)}`,
    voice: result.voice,
    provider: result.provider,
    language: result.language,
    requests: result.requests,
    createdAt: new Date().toISOString(),
  };
  project.options.voice = voice;
  project.status = 'voiced';
  return project.voiceover;
}

/**
 * Engine selection: explicit override > project option > 'auto'.
 * auto -> ToonKit character animation when available, else FFmpeg cards
 * (which itself reports FFMPEG_MISSING on serverless hosts so the
 * frontend falls back to browser characters). 'toon' is strict: it
 * errors TOON_UNAVAILABLE instead of silently downgrading. 'template'
 * always uses the FFmpeg scene cards.
 */
function requestedRenderEngine(project, overrides = {}) {
  const valid = (v) => (['auto', 'toon', 'template'].includes(String(v || '').toLowerCase())
    ? String(v).toLowerCase() : null);
  return valid(overrides.renderEngine) || valid(project.options.renderEngine) || 'auto';
}

async function doRender(project, overrides = {}) {
  if (!project.scenes.length) throw badRequest('Plan scenes first');
  directionLib.ensureScenesDirection(project.scenes, project.topic);
  const format = FORMATS[overrides.format] ? overrides.format : (project.options.format || '9:16');
  const subtitleStyle = cleanString(overrides.subtitleStyle, 40) || project.options.subtitleStyle || 'pill';
  const requested = requestedRenderEngine(project, overrides);
  let result;
  if (requested === 'toon' || (requested === 'auto' && toonAvailable())) {
    if (!toonAvailable()) throw toonUnavailableError();
    result = await renderToonProject(project, {
      voiceoverPath: project.voiceover?.file,
      outDir: OUTPUT_DIR,
    });
  } else {
    result = await renderProject(project, {
      format,
      subtitleStyle,
      voiceoverPath: project.voiceover?.file,
      outDir: OUTPUT_DIR,
    });
    result = { ...result, engine: 'ffmpeg' };
  }
  project.render = {
    ...result,
    format: result.engine === 'toon' ? '9:16' : format,
    subtitleStyle,
    requestedEngine: requested,
    renderedAt: new Date().toISOString(),
  };
  project.options.format = format;
  project.options.subtitleStyle = subtitleStyle;
  project.options.renderEngine = requested;
  project.status = 'completed';
  return { ...project.render, url: `/output/${path.basename(result.file)}` };
}

async function doSeo(project, cfg, { ai = true, useTemplate = false } = {}) {
  let seo;
  let meta;
  const wantAi = ai !== false && !useTemplate;
  if (wantAi && cfg.configured) {
    try {
      const out = await llm.aiSeo({ project, config: cfg, template: projectTemplate(project) });
      seo = out.seo;
      meta = { source: out.provider, provider: out.provider, model: out.model, ...(out.modelNote ? { modelNote: out.modelNote } : {}) };
    } catch (err) {
      throw aiFailure(cfg, err, 'SEO generation');
    }
  } else {
    seo = templates.templateSeo(project);
    meta = { source: 'template' };
    if (wantAi && !cfg.configured) {
      meta.aiError = 'No LLM API key available for AI SEO. Add your own key in Settings (Bring Your Own Key) — this is the offline template SEO.';
    }
  }
  project.seo = seo;
  project.seoMeta = { ...meta, generatedAt: new Date().toISOString() };
  project.publishing = templates.publishingFromSeo(seo);
  return seo;
}

async function doTopic(project, cfg, { ai, useTemplate = false } = {}) {
  const prompt = (project.prompt || '').trim();
  const topic = (project.topic || '').trim();
  const needsRefine = !topic || (prompt && topic === prompt) || topic.split(/\s+/).filter(Boolean).length <= 3;
  if (!needsRefine) {
    return { topic: project.topic, source: 'existing', message: 'Topic already set — kept as is.' };
  }
  const sourceText = prompt || topic;
  const wantAi = ai !== false && !useTemplate;
  if (wantAi && cfg.configured && sourceText) {
    try {
      const out = await llm.aiRefineTopic({
        prompt: sourceText,
        language: project.options.language || project.language,
        config: cfg,
      });
      project.topic = out.topic;
      return { topic: out.topic, source: out.provider, provider: out.provider, model: out.model, ...(out.modelNote ? { modelNote: out.modelNote } : {}) };
    } catch (err) {
      throw aiFailure(cfg, err, 'topic generation');
    }
  }
  project.topic = sourceText;
  return {
    topic: project.topic, source: 'template',
    ...(wantAi && !cfg.configured
      ? { aiError: 'No LLM API key available for an AI topic. Add your own key in Settings (Bring Your Own Key) — kept your text as the topic.' }
      : {}),
  };
}

// ---------- Script Generator ----------
app.post('/api/projects/:id/script', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  applyOptions(project, req.body || {}, db.settings);
  const script = await doScript(project, llmConfig(req), {
    ai: req.body?.ai,
    useTemplate: req.body?.useTemplate === true,
    tone: cleanString(req.body?.tone, 60),
    creativity: req.body?.creativity !== undefined ? cleanCreativity(req.body.creativity) : undefined,
    durationSec: req.body?.durationSec !== undefined ? clampInt(req.body.durationSec, 10, 600, undefined) : undefined,
    language: cleanString(req.body?.language, 10),
  });
  if (script.aiError) script.aiError = scrubSecrets(req, script.aiError);
  saveDb(db);
  res.json(script);
}));

app.put('/api/projects/:id/script', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (!Array.isArray(req.body?.sections)) throw badRequest('sections array is required');
  const sections = req.body.sections.map((section, i) => (section && typeof section === 'object'
    ? { ...section, direction: directionLib.normalizeDirection(
        { ...section, narration: section.text || section.narration }, i, project.topic) }
    : section));
  project.script = { ...(project.script || {}), sections, source: 'edited' };
  saveDb(db);
  res.json(project.script);
}));

// ---------- Scene Planner ----------
app.post('/api/projects/:id/scenes', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (req.body?.sceneCount !== undefined) {
    project.options.sceneCount = clampInt(req.body.sceneCount, 1, 30, project.options.sceneCount || 6);
  }
  const scenes = doScenes(project, req.body?.sceneCount);
  saveDb(db);
  res.json(scenes);
}));

app.put('/api/projects/:id/scenes', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (!Array.isArray(req.body?.scenes)) throw badRequest('scenes array is required');
  project.scenes = req.body.scenes.map((scene, i) => {
    if (!scene || typeof scene !== 'object') throw badRequest(`scenes[${i}] must be an object`);
    const out = { ...scene };
    // Direction edits are validated against the shared enums; missing or
    // invalid fields are filled deterministically, never stored raw.
    out.direction = directionLib.normalizeDirection(out, i, project.topic);
    if (out.imageUrl !== undefined) {
      out.imageUrl = typeof out.imageUrl === 'string' && out.imageUrl.trim()
        ? out.imageUrl.trim().slice(0, 500) : undefined;
      if (out.imageUrl === undefined) delete out.imageUrl;
    }
    if (out.imagePrompt !== undefined) {
      out.imagePrompt = typeof out.imagePrompt === 'string'
        ? out.imagePrompt.slice(0, 1000) : undefined;
      if (out.imagePrompt === undefined) delete out.imagePrompt;
    }
    return out;
  });
  saveDb(db);
  res.json(project.scenes);
}));

// ---------- AI scene images (backgrounds) ----------
function sceneImagePrompt(project, scene) {
  const d = scene.direction || {};
  return [
    'Vertical 9:16 animated background plate for a cartoon explainer reel,',
    'flat cel-shaded 3D toon style, bold colours, no text, no watermark,',
    'leave the centre clear for an animated character.',
    d.background ? `Setting: ${d.background}.` : '',
    d.prop && d.prop !== 'none' ? `Include a ${d.prop}.` : '',
    scene.visualPrompt || '',
    `Topic: ${project.topic || ''}`,
  ].filter(Boolean).join(' ').slice(0, 1000);
}

app.post('/api/projects/:id/scene-images', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (!project.scenes.length) throw badRequest('Plan scenes first');
  if (!project.options.aiImages && req.body?.force !== true) {
    const err = badRequest(
      'AI scene images are off for this project. Turn on "AI images" in project options, '
      + 'or send { "force": true } to generate them anyway.');
    err.code = 'AI_IMAGES_DISABLED';
    throw err;
  }
  const cfg = llmConfig(req);
  if (!cfg.configured || !cfg.key) {
    const err = badRequest(
      'No API key available for AI scene images. Add a Gemini or OpenAI key in Settings '
      + '(Bring Your Own Key), or set GEMINI_API_KEY on the server.');
    err.code = 'NO_IMAGE_KEY';
    throw err;
  }
  if (!llm.IMAGE_PROVIDERS.includes(cfg.provider)) {
    const name = llm.providerInfo(cfg.provider)?.name || cfg.provider;
    const err = badRequest(
      `${name} cannot generate scene images here. AI scene images need a Gemini or OpenAI key — `
      + 'add one in Settings (Bring Your Own Key), or turn off AI images.');
    err.code = 'IMAGE_PROVIDER_UNSUPPORTED';
    err.provider = cfg.provider;
    throw err;
  }
  directionLib.ensureScenesDirection(project.scenes, project.topic);
  const imageModel = headerValue(req, 'x-image-model')
    || cleanString(req.body?.imageModel, 120) || undefined;
  const prompts = Array.isArray(req.body?.prompts) ? req.body.prompts : [];
  const only = Array.isArray(req.body?.sceneIndexes)
    ? new Set(req.body.sceneIndexes.map(Number)) : null;
  const results = [];
  const errors = [];
  for (let i = 0; i < project.scenes.length; i++) {
    if (only && !only.has(i)) continue;
    const scene = project.scenes[i];
    const prompt = cleanString(prompts[i], 1000) || cleanString(scene.imagePrompt, 1000)
      || sceneImagePrompt(project, scene);
    scene.imagePrompt = prompt;
    try {
      const image = await llm.generateSceneImage({ prompt, config: cfg, imageModel });
      const file = path.join(OUTPUT_DIR, `${project.id}-scene-${i}.${image.ext}`);
      fs.mkdirSync(OUTPUT_DIR, { recursive: true });
      fs.writeFileSync(file, image.buffer);
      scene.imageUrl = `/output/${path.basename(file)}`;
      results.push({
        index: i, sceneId: scene.id, imageUrl: scene.imageUrl,
        model: image.model, provider: image.provider,
      });
    } catch (err) {
      // Partial success is fine: keep going, report per-scene errors.
      errors.push({
        index: i, sceneId: scene.id,
        error: scrubSecrets(req, err.message),
        ...(err.code ? { code: err.code } : {}),
      });
    }
  }
  saveDb(db);
  const body = {
    scenes: project.scenes,
    results,
    errors,
    generated: results.length,
    failed: errors.length,
    provider: cfg.provider,
  };
  if (!results.length && errors.length) {
    return res.status(502).json({
      ...body,
      error: errors[0].error,
      ...(errors[0].code ? { code: errors[0].code } : {}),
    });
  }
  return res.json(body);
}));

// ---------- Video Generation (approval gate) ----------
app.post('/api/projects/:id/generation/approve', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  project.generation.approved = true;
  project.generation.status = 'approved';
  saveDb(db);
  res.json(project.generation);
}));

app.post('/api/projects/:id/generation', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (!project.scenes.length) throw badRequest('Plan scenes first');
  if (db.settings.requireGenerationApproval && !project.generation.approved) {
    const e = new Error('Manual approval required before expensive generation. Approve generation for this project first.');
    e.status = 403;
    throw e;
  }
  // Keyframe prompts are the generation queue: paste them into any AI
  // image/video tool, or use the built-in FFmpeg render in the Editor.
  project.generation = {
    status: 'queued',
    approved: project.generation.approved,
    queue: project.scenes.map((s) => ({
      sceneId: s.id, prompt: s.visualPrompt, durationSec: s.durationSec, status: 'prompt-ready',
      direction: s.direction || null, imageUrl: s.imageUrl || null,
    })),
    note: 'No public Muse video-generation API exists for standalone apps. Use these keyframe prompts with your AI video tool of choice, or render the narrated slideshow export in the Video Editor.',
  };
  project.status = 'generating';
  saveDb(db);
  res.json(project.generation);
}));

// ---------- Voiceover Studio ----------
app.post('/api/projects/:id/voiceover', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  applyOptions(project, { voice: req.body?.voice }, db.settings);
  const voiceover = await doVoiceover(project, req, llmConfig(req), req.body?.voice);
  saveDb(db);
  res.json(voiceover);
}));

// ---------- Video Editor (subtitles + render) ----------
app.put('/api/projects/:id/subtitles', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (!Array.isArray(req.body?.subtitles)) throw badRequest('subtitles array is required');
  project.subtitles = req.body.subtitles;
  project.scenes = project.scenes.map((s, i) => ({
    ...s, narration: project.subtitles[i]?.text ?? s.narration,
  }));
  saveDb(db);
  res.json(project.subtitles);
}));

app.post('/api/projects/:id/render', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  applyOptions(project, {
    format: req.body?.format, subtitleStyle: req.body?.subtitleStyle,
    renderEngine: req.body?.renderEngine, aiImages: req.body?.aiImages,
    templateId: req.body?.templateId, renderer: req.body?.renderer,
    quality: req.body?.quality,
  }, db.settings);
  const result = await doRender(project, {
    format: req.body?.format || project.options.format || db.settings.format,
    subtitleStyle: req.body?.subtitleStyle || project.options.subtitleStyle || db.settings.subtitleStyle,
    renderEngine: req.body?.renderEngine,
  });
  saveDb(db);
  res.json(result);
}));

/**
 * Browser-rendered video upload. On hosts without FFmpeg (Vercel), the
 * frontend renders scenes on a canvas with MediaRecorder and posts the
 * resulting MP4/WebM here as a raw body. Metadata rides in the query
 * string: ?format=9:16&subtitleStyle=pill&durationSec=42&width=1080&height=1920
 *
 * Vercel caps serverless request bodies at ~4.5 MB, so the frontend
 * uploads in ~3 MB sequential chunks: &chunk=0&chunks=N. Chunks append
 * to a temp file; the final chunk commits it as the project render.
 * A single request without chunk params still works (local/Docker).
 */
const UPLOAD_TYPES = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
};
app.post('/api/projects/:id/render/upload',
  express.raw({ type: () => true, limit: '50mb' }),
  wrap(async (req, res) => {
    const db = loadDb();
    const project = getProject(db, req.params.id);
    const contentType = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const ext = UPLOAD_TYPES[contentType];
    if (!ext) {
      throw badRequest(`Unsupported video type "${contentType || 'none'}". Send video/mp4 or video/webm.`);
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw badRequest('Empty upload — no video data received.');
    }
    // Chunked upload assembly (sequential chunks, append in order).
    const chunkCount = clampInt(req.query.chunks, 1, 64, 1);
    const chunkIndex = clampInt(req.query.chunk, 0, chunkCount - 1, 0);
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    const tempFile = path.join(OUTPUT_DIR, `.upload-${path.basename(project.id)}.part`);
    if (chunkCount > 1 || chunkIndex > 0) {
      if (chunkIndex === 0) fs.writeFileSync(tempFile, req.body);
      else {
        if (!fs.existsSync(tempFile)) throw badRequest('Upload chunk out of order — restart the render upload.');
        fs.appendFileSync(tempFile, req.body);
      }
      const receivedBytes = fs.statSync(tempFile).size;
      if (receivedBytes > 50 * 1024 * 1024) {
        fs.rmSync(tempFile, { force: true });
        const err = badRequest('Upload too large. Browser-rendered videos are capped at 50 MB.');
        err.status = 413; err.code = 'UPLOAD_TOO_LARGE';
        throw err;
      }
      if (chunkIndex < chunkCount - 1) {
        return res.json({ received: true, chunk: chunkIndex, chunks: chunkCount, receivedBytes });
      }
    }
    const format = FORMATS[req.query.format] ? req.query.format : (project.options.format || '9:16');
    const subtitleStyle = cleanString(req.query.subtitleStyle, 40) || project.options.subtitleStyle || 'pill';
    const width = clampInt(req.query.width, 16, 7680, FORMATS[format].width);
    const height = clampInt(req.query.height, 16, 7680, FORMATS[format].height);
    const durationSec = Math.round(Math.min(3600, Math.max(0, Number(req.query.durationSec) || 0)) * 10) / 10;
    const file = path.join(OUTPUT_DIR, `${project.id}.${ext}`);
    let sizeBytes;
    if (chunkCount > 1 || chunkIndex > 0) {
      fs.renameSync(tempFile, file);
      sizeBytes = fs.statSync(file).size;
    } else {
      fs.writeFileSync(file, req.body);
      sizeBytes = req.body.length;
    }
    // Drop a stale render in a different container so Completed Videos
    // and publishing always point at the newest file.
    for (const other of Object.values(UPLOAD_TYPES)) {
      if (other === ext) continue;
      const stale = path.join(OUTPUT_DIR, `${project.id}.${other}`);
      if (fs.existsSync(stale)) fs.rmSync(stale, { force: true });
    }
    const uploadEngine = ['browser-toon', 'browser-template', 'browser-webgpu'].includes(req.query.engine)
      ? req.query.engine : 'browser';
    const renderer = RENDERERS.includes(String(req.query.renderer || '').toLowerCase())
      ? String(req.query.renderer).toLowerCase()
      : (uploadEngine === 'browser-webgpu' ? 'webgpu' : 'canvas');
    const quality = QUALITIES.includes(String(req.query.quality || '').toLowerCase())
      ? String(req.query.quality).toLowerCase() : (project.options.quality || 'auto');
    project.render = {
      file, format, subtitleStyle, width, height, durationSec,
      engine: uploadEngine, renderer, quality,
      templateId: project.templateId || project.options.templateId || '',
      sizeBytes,
      renderedAt: new Date().toISOString(),
    };
    project.options.renderer = renderer;
    project.options.quality = quality;
    project.options.format = format;
    project.options.subtitleStyle = subtitleStyle;
    project.status = 'completed';
    project.pipeline.render = { status: 'done', at: project.render.renderedAt, engine: uploadEngine };
    saveDb(db);
    res.json({ ...project.render, file: undefined, url: `/output/${path.basename(file)}` });
  }));

// ---------- Completed Videos ----------
app.get('/api/videos', wrap(async (req, res) => {
  const db = loadDb();
  res.json(db.projects.filter((p) => p.render).map((p) => ({
    projectId: p.id, topic: p.topic,
    url: `/output/${path.basename(p.render.file)}`,
    durationSec: p.render.durationSec, format: p.render.format,
    width: p.render.width, height: p.render.height,
    engine: p.render.engine || 'ffmpeg',
    renderedAt: p.render.renderedAt,
  })).reverse());
}));

// ---------- SEO ----------
app.post('/api/projects/:id/seo', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  const seo = await doSeo(project, llmConfig(req), {
    ai: req.body?.ai !== false, useTemplate: req.body?.useTemplate === true,
  });
  if (project.seoMeta?.aiError) project.seoMeta.aiError = scrubSecrets(req, project.seoMeta.aiError);
  saveDb(db);
  res.json({ seo, seoMeta: project.seoMeta });
}));

app.put('/api/projects/:id/seo', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  const input = Array.isArray(req.body?.seo) ? req.body.seo : (Array.isArray(req.body) ? req.body : null);
  if (!input) throw badRequest('seo array is required');
  project.seo = templates.normalizeSeo(input, project);
  project.seoMeta = { source: 'edited', generatedAt: new Date().toISOString() };
  project.publishing = templates.publishingFromSeo(project.seo);
  saveDb(db);
  res.json(project.seo);
}));

// ---------- Publishing packages (approval gate) ----------
app.post('/api/projects/:id/publishing', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  project.publishing = project.seo?.length
    ? templates.publishingFromSeo(project.seo)
    : templates.publishingPackages(project);
  saveDb(db);
  res.json(project.publishing);
}));

app.post('/api/projects/:id/publishing/approve', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  const wanted = String(req.body?.platform || '').toLowerCase();
  const matches = (pkg) => !wanted
    || pkg.platform.toLowerCase() === wanted
    || (pkg.platformId || '').toLowerCase() === wanted
    || pkg.platform.toLowerCase().startsWith(wanted);
  project.publishing = (project.publishing.length
    ? project.publishing
    : (project.seo?.length ? templates.publishingFromSeo(project.seo) : templates.publishingPackages(project)))
    .map((pkg) => (matches(pkg) ? { ...pkg, status: 'approved-ready-to-post' } : pkg));
  saveDb(db);
  res.json(project.publishing);
}));

// ---------- Pipeline (run one stage from project options) ----------
const PIPELINE_STAGES = ['topic', 'script', 'scenes', 'voiceover', 'render', 'seo'];
app.post('/api/projects/:id/pipeline/:stage', wrap(async (req, res) => {
  const stage = String(req.params.stage || '').toLowerCase();
  if (!PIPELINE_STAGES.includes(stage)) {
    throw badRequest(`Unknown pipeline stage "${req.params.stage}". Use one of: ${PIPELINE_STAGES.join(', ')}.`);
  }
  const db = loadDb();
  const project = getProject(db, req.params.id);
  applyOptions(project, req.body || {}, db.settings);
  const cfg = llmConfig(req);
  let status = 'done';
  let result = null;
  let error;
  let errorCode;
  try {
    if (stage === 'topic') {
      result = await doTopic(project, cfg, { ai: req.body?.ai, useTemplate: req.body?.useTemplate === true });
    } else if (stage === 'script') {
      result = await doScript(project, cfg, { ai: req.body?.ai, useTemplate: req.body?.useTemplate === true });
    } else if (stage === 'scenes') {
      if (!project.script) await doScript(project, cfg, { ai: req.body?.ai, useTemplate: req.body?.useTemplate === true });
      result = doScenes(project, req.body?.sceneCount ?? project.options.sceneCount ?? db.settings.sceneCount);
    } else if (stage === 'voiceover') {
      if (!project.script) await doScript(project, cfg, { ai: req.body?.ai, useTemplate: req.body?.useTemplate === true });
      try {
        result = await doVoiceover(project, req, cfg, req.body?.voice);
      } catch (err) {
        if (err.code === 'NO_TTS_KEY') {
          status = 'skipped';
          result = { message: err.message };
        } else throw err;
      }
    } else if (stage === 'render') {
      if (!project.scenes.length) {
        if (!project.script) await doScript(project, cfg, { ai: req.body?.ai, useTemplate: req.body?.useTemplate === true });
        doScenes(project, project.options.sceneCount ?? db.settings.sceneCount);
      }
      result = await doRender(project, {
        format: req.body?.format || project.options.format || db.settings.format,
        subtitleStyle: req.body?.subtitleStyle || project.options.subtitleStyle || db.settings.subtitleStyle,
        renderEngine: req.body?.renderEngine,
      });
    } else if (stage === 'seo') {
      result = await doSeo(project, cfg, { ai: req.body?.ai !== false, useTemplate: req.body?.useTemplate === true });
    }
  } catch (err) {
    status = 'error';
    error = scrubSecrets(req, err.message);
    errorCode = err.code || undefined;
    result = err.aiError ? {
      source: err.source || 'ai-failed',
      aiError: scrubSecrets(req, err.aiError),
      canUseTemplate: Boolean(err.canUseTemplate),
      provider: err.provider || cfg.provider,
      model: err.model || cfg.model,
    } : null;
  }
  if (result && typeof result === 'object' && result.aiError) {
    result = { ...result, aiError: scrubSecrets(req, result.aiError) };
  }
  project.pipeline[stage] = {
    status,
    at: new Date().toISOString(),
    ...(error ? { error } : {}),
    ...(errorCode ? { code: errorCode } : {}),
    ...(status === 'skipped' && result?.message ? { message: result.message } : {}),
  };
  saveDb(db);
  res.json({
    stage,
    status,
    project: fullProject(project),
    result,
    ...(error ? { error } : {}),
    ...(errorCode ? { code: errorCode } : {}),
    ...(result && result.aiError ? { aiError: result.aiError, canUseTemplate: result.canUseTemplate } : {}),
  });
}));

// ---------- Direct publish (YouTube / Instagram / Facebook) ----------
app.post('/api/projects/:id/publish/:platform', wrap(async (req, res) => {
  const platform = String(req.params.platform || '').toLowerCase();
  if (!social.PLATFORMS.includes(platform)) {
    throw badRequest(`Unknown platform "${req.params.platform}". Use one of: ${social.PLATFORMS.join(', ')}.`);
  }
  const db = loadDb();
  const project = getProject(db, req.params.id);
  const body = req.body || {};
  if (body.confirm !== true) {
    throw badRequest('Publishing requires explicit confirmation: send { "confirm": true } to publish for real.');
  }
  const seoEntry = (project.seo || []).find((s) => s.platform === platform) || {};
  const title = cleanString(body.title, 255) || seoEntry.title || project.topic || 'Untitled video';
  const description = typeof body.description === 'string' && body.description.trim()
    ? body.description.slice(0, 5000)
    : (seoEntry.description || '');
  const tags = Array.isArray(body.tags) ? body.tags.map(String).slice(0, 30) : (seoEntry.tags || []);
  const hashtags = Array.isArray(body.hashtags) ? body.hashtags.map(String).slice(0, 30) : (seoEntry.hashtags || []);
  const renderFile = project.render?.file && fs.existsSync(project.render.file) ? project.render.file : null;

  let outcome;
  if (platform === 'youtube') {
    const token = headerValue(req, 'x-youtube-token');
    if (!token) {
      throw badRequest('No YouTube token available. Add your YouTube access token in Settings (x-youtube-token) to publish.');
    }
    if (!renderFile) throw badRequest('Render the video first — there is no rendered MP4 to upload to YouTube.');
    outcome = await social.publishYouTube({ token, filePath: renderFile, title, description, tags, hashtags });
  } else if (platform === 'instagram') {
    const token = headerValue(req, 'x-instagram-token');
    const igUserId = headerValue(req, 'x-instagram-user-id');
    if (!token || !igUserId) {
      throw badRequest('Instagram publishing needs both an access token and your Instagram user id in Settings (x-instagram-token and x-instagram-user-id).');
    }
    const videoUrl = typeof body.videoUrl === 'string' ? body.videoUrl.trim() : '';
    let publicUrl = null;
    try {
      const parsed = new URL(videoUrl);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:')
        && !['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)) {
        publicUrl = parsed.toString();
      }
    } catch { /* not a URL */ }
    if (!publicUrl) {
      throw badRequest(
        'Instagram needs a public video URL: Meta fetches the MP4 itself, so a local render cannot be uploaded directly. ' +
        'Host the rendered MP4 at a public https URL and send it as videoUrl.');
    }
    outcome = await social.publishInstagram({ token, igUserId, videoUrl: publicUrl, title, description, hashtags });
  } else {
    const token = headerValue(req, 'x-facebook-token');
    const pageId = headerValue(req, 'x-facebook-page-id');
    if (!token || !pageId) {
      throw badRequest('Facebook publishing needs both a Page access token and your Facebook page id in Settings (x-facebook-token and x-facebook-page-id).');
    }
    if (!renderFile) throw badRequest('Render the video first — there is no rendered MP4 to upload to Facebook.');
    outcome = await social.publishFacebook({ token, pageId, filePath: renderFile, title, description, hashtags });
  }

  project.published[platform] = { id: outcome.id, url: outcome.url || null, at: new Date().toISOString() };
  project.status = 'published';
  saveDb(db);
  res.json({ ok: true, platform, id: outcome.id, url: outcome.url || null });
}));

// ---------- Dynamic model discovery (latest models from the user's key) ----------
app.post('/api/llm/models', wrap(async (req, res) => {
  // scope 'tts' lists models for the separate voiceover key when one is set;
  // otherwise the main LLM key (which also covers Gemini/OpenAI TTS models).
  let cfg;
  if (req.body?.scope === 'tts' && headerValue(req, 'x-tts-api-key')) {
    const tts = ttsConfig(req);
    if (tts.error || !tts.key) throw badRequest(tts.error || 'No voiceover key available to list models.');
    cfg = { key: tts.key, provider: tts.provider, model: '', configured: true, source: 'byok' };
  } else {
    cfg = llmConfig(req);
  }
  const out = await llm.listModels(cfg);
  res.json(out);
}));

// ---------- Test your LLM key ----------
app.post('/api/llm/test', wrap(async (req, res) => {
  const cfg = llmConfig(req);
  const out = await llm.testKey(cfg);
  res.json({
    ...out,
    ...(out.error ? { error: scrubSecrets(req, out.error) } : {}),
  });
}));

// ---------- Settings ----------
function settingsView(db, req) {
  const cfg = llmConfig(req);
  return {
    ...db.settings,
    geminiConfigured: geminiConfigured(req, cfg), // status only — a key itself is never exposed
    llmConfigured: cfg.configured,
    provider: cfg.provider,
    serverKeyConfigured: llm.serverKeyConfigured(),
    ttsModel: llm.TTS_MODEL,
    textModel: llm.TEXT_MODEL,
  };
}
app.get('/api/settings', wrap(async (req, res) => {
  res.json(settingsView(loadDb(), req));
}));

app.put('/api/settings', wrap(async (req, res) => {
  const db = loadDb();
  const body = req.body || {};
  const stringFields = { language: 10, format: 10, voice: 40, tone: 60, subtitleStyle: 40 };
  for (const [key, max] of Object.entries(stringFields)) {
    if (key in body) {
      const value = cleanString(body[key], max);
      if (value !== undefined && (key !== 'format' || FORMATS[value])) db.settings[key] = value;
    }
  }
  if ('creativity' in body) {
    const value = cleanCreativity(body.creativity);
    if (value !== undefined) db.settings.creativity = value;
  }
  if ('sceneCount' in body) {
    db.settings.sceneCount = clampInt(body.sceneCount, 1, 30, db.settings.sceneCount || 6);
  }
  for (const key of ['requireGenerationApproval', 'requirePublishingApproval']) {
    if (key in body) db.settings[key] = Boolean(body[key]);
  }
  if ('renderEngine' in body
    && ['auto', 'toon', 'template'].includes(String(body.renderEngine || '').toLowerCase())) {
    db.settings.renderEngine = String(body.renderEngine).toLowerCase();
  }
  if ('aiImages' in body) db.settings.aiImages = Boolean(body.aiImages);
  if ('renderer' in body && RENDERERS.includes(String(body.renderer || '').toLowerCase())) {
    db.settings.renderer = String(body.renderer).toLowerCase();
  }
  if ('quality' in body && QUALITIES.includes(String(body.quality || '').toLowerCase())) {
    db.settings.quality = String(body.quality).toLowerCase();
  }
  if ('templateId' in body
    && (body.templateId === '' || videoTemplates.isValidTemplateId(body.templateId))) {
    db.settings.templateId = body.templateId || '';
  }
  saveDb(db);
  res.json(settingsView(db, req));
}));

// Unknown API routes: JSON 404 (never the SPA/static fallback).
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Unknown API route: ${req.method} ${req.originalUrl}` });
});

const PORT = process.env.PORT || 3000;
if (require.main === module) app.listen(PORT, () => {
  console.log(`Fully Automated AI Video Production Studio running at http://localhost:${PORT}`);
  console.log(llm.serverKeyConfigured()
    ? 'LLM: server fallback Gemini key configured (users may also bring their own key in Settings)'
    : 'LLM: no server key — users can bring their own key in Settings; otherwise offline template mode');
});

module.exports = app;
