'use strict';
/**
 * Fully Automated AI Video Production Studio — standalone server.
 *
 * Pipeline: Discover Topics -> Script Generator -> Scene Planner ->
 * Video Generation (approval-gated) -> Voiceover Studio -> Video Editor ->
 * Completed Videos (FFmpeg render) -> Publishing packages (approval-gated).
 *
 * Storage: JSON file under data/. Renders + voiceovers under output/.
 * Secrets: Bring Your Own Key — a user may save their own Gemini key in
 * their browser; it arrives per-request in the `x-gemini-api-key` header
 * and is used only for that request. The optional server fallback is
 * process.env.GEMINI_API_KEY. Keys are never logged, never stored on the
 * server, and never returned to the browser (status booleans only).
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const templates = require('./lib/templates');
const gemini = require('./lib/gemini');
const { renderProject, FORMATS } = require('./lib/render');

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
app.use(express.static(path.join(ROOT, 'public')));
app.use('/output', express.static(OUTPUT_DIR));

// ---------- tiny JSON store ----------
function loadDb() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    return { projects: [], settings: defaultSettings() };
  }
}
function saveDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}
function defaultSettings() {
  return {
    language: 'hi',
    format: '9:16',
    voice: 'Orus',
    requireGenerationApproval: true,
    requirePublishingApproval: true,
  };
}
function getProject(db, id) {
  const p = db.projects.find((x) => x.id === id);
  if (!p) { const e = new Error('Project not found'); e.status = 404; throw e; }
  return p;
}
// ---------- Bring Your Own Key (BYOK) ----------
// The user's own Gemini key arrives per-request from their browser.
// Basic shape check only, to reject garbage. The value is never logged,
// stored, or echoed back — it is used solely for this request's Gemini call.
function userKey(req) {
  const raw = req.get('x-gemini-api-key');
  if (!raw || typeof raw !== 'string') return '';
  const key = raw.trim();
  if (key.length < 20 || key.length > 200 || /\s/.test(key)) return '';
  return key;
}
function geminiConfigured(req) {
  return gemini.hasKey(userKey(req));
}

function wrap(fn) {
  return async (req, res) => {
    try { await fn(req, res); }
    catch (err) { res.status(err.status || 400).json({ error: err.message }); }
  };
}

// ---------- dashboard ----------
app.get('/api/dashboard', wrap(async (req, res) => {
  const db = loadDb();
  const byStatus = {};
  for (const p of db.projects) byStatus[p.status] = (byStatus[p.status] || 0) + 1;
  res.json({
    totalProjects: db.projects.length,
    byStatus,
    completedVideos: db.projects.filter((p) => p.render).length,
    geminiConfigured: geminiConfigured(req),
    recent: db.projects.slice(-6).reverse().map(publicProject),
  });
}));

function publicProject(p) {
  return {
    id: p.id, topic: p.topic, mode: p.mode, language: p.language,
    status: p.status, createdAt: p.createdAt,
    sceneCount: (p.scenes || []).length,
    hasVoiceover: Boolean(p.voiceover),
    render: p.render ? { url: `/output/${path.basename(p.render.file)}`, ...p.render, file: undefined } : null,
  };
}

// ---------- projects ----------
app.get('/api/projects', wrap(async (req, res) => {
  res.json(loadDb().projects.map(publicProject).reverse());
}));

app.post('/api/projects', wrap(async (req, res) => {
  const db = loadDb();
  const { topic, mode = 'explainer', language, durationSec = 60 } = req.body || {};
  if (!topic) throw new Error('topic is required');
  const project = {
    id: crypto.randomBytes(6).toString('hex'),
    topic,
    mode: templates.isFitness(topic, mode) ? 'fitness' : mode,
    language: language || db.settings.language,
    durationSec,
    status: 'draft',
    script: null,
    scenes: [],
    generation: { status: 'not-started', approved: false },
    voiceover: null,
    subtitles: [],
    publishing: [],
    render: null,
    createdAt: new Date().toISOString(),
  };
  db.projects.push(project);
  saveDb(db);
  res.status(201).json(project);
}));

app.get('/api/projects/:id', wrap(async (req, res) => {
  res.json(getProject(loadDb(), req.params.id));
}));

app.delete('/api/projects/:id', wrap(async (req, res) => {
  const db = loadDb();
  db.projects = db.projects.filter((p) => p.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true });
}));

// ---------- 2. Discover Topics ----------
app.get('/api/topics', wrap(async (req, res) => {
  const theme = req.query.theme || '';
  if (geminiConfigured(req) && req.query.ai === '1') {
    try {
      return res.json({ themes: Object.keys(templates.THEMES), ideas: await gemini.aiTopicIdeas(theme, userKey(req)) });
    } catch (err) {
      return res.json({ themes: Object.keys(templates.THEMES), ideas: templates.topicIdeas(theme), aiError: err.message });
    }
  }
  res.json({ themes: Object.keys(templates.THEMES), ideas: templates.topicIdeas(theme), geminiConfigured: geminiConfigured(req) });
}));

// ---------- 3. Script Generator ----------
app.post('/api/projects/:id/script', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  const opts = {
    topic: project.topic, language: project.language,
    mode: project.mode, durationSec: project.durationSec,
    apiKey: userKey(req),
  };
  let script;
  if (geminiConfigured(req) && req.body?.ai !== false) {
    try { script = await gemini.aiScript(opts); }
    catch { script = { ...templates.generateScript(opts), source: 'template-fallback' }; }
  } else {
    script = { ...templates.generateScript(opts), source: 'template' };
  }
  project.script = script;
  project.status = 'scripted';
  saveDb(db);
  res.json(script);
}));

app.put('/api/projects/:id/script', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (!Array.isArray(req.body?.sections)) throw new Error('sections array is required');
  project.script = { ...(project.script || {}), sections: req.body.sections, source: 'edited' };
  saveDb(db);
  res.json(project.script);
}));

// ---------- 4. Scene Planner ----------
app.post('/api/projects/:id/scenes', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (!project.script) throw new Error('Generate a script first');
  project.scenes = templates.planScenes(project.script, project.durationSec);
  project.subtitles = project.scenes.map((s, i) => ({
    index: i + 1, text: s.narration, sceneId: s.id,
  }));
  project.status = 'planned';
  saveDb(db);
  res.json(project.scenes);
}));

app.put('/api/projects/:id/scenes', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (!Array.isArray(req.body?.scenes)) throw new Error('scenes array is required');
  project.scenes = req.body.scenes;
  saveDb(db);
  res.json(project.scenes);
}));

// ---------- 5. Video Generation (approval gate) ----------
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
  if (!project.scenes.length) throw new Error('Plan scenes first');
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
    })),
    note: 'No public Muse video-generation API exists for standalone apps. Use these keyframe prompts with your AI video tool of choice, or render the narrated slideshow export in the Video Editor.',
  };
  project.status = 'generating';
  saveDb(db);
  res.json(project.generation);
}));

// ---------- 6. Voiceover Studio ----------
app.post('/api/projects/:id/voiceover', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (!project.script) throw new Error('Generate a script first');
  const voice = req.body?.voice || db.settings.voice || 'Orus';
  const result = await gemini.generateVoiceover({
    sections: project.script.sections, voice, language: project.language,
    apiKey: userKey(req),
  });
  const file = path.join(OUTPUT_DIR, `${project.id}-voice.wav`);
  fs.writeFileSync(file, result.wav);
  project.voiceover = {
    file, url: `/output/${path.basename(file)}`,
    voice: result.voice, language: result.language, requests: result.requests,
    createdAt: new Date().toISOString(),
  };
  project.status = 'voiced';
  saveDb(db);
  res.json(project.voiceover);
}));

// ---------- 7. Video Editor (subtitles + render) ----------
app.put('/api/projects/:id/subtitles', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  if (!Array.isArray(req.body?.subtitles)) throw new Error('subtitles array is required');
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
  if (!project.scenes.length) throw new Error('Plan scenes first');
  const format = FORMATS[req.body?.format] ? req.body.format : (db.settings.format || '9:16');
  const result = await renderProject(project, {
    format,
    voiceoverPath: project.voiceover?.file,
    outDir: OUTPUT_DIR,
  });
  project.render = { ...result, format, renderedAt: new Date().toISOString() };
  project.status = 'completed';
  saveDb(db);
  res.json({ ...project.render, url: `/output/${path.basename(result.file)}` });
}));

// ---------- 8. Completed Videos ----------
app.get('/api/videos', wrap(async (req, res) => {
  const db = loadDb();
  res.json(db.projects.filter((p) => p.render).map((p) => ({
    projectId: p.id, topic: p.topic,
    url: `/output/${path.basename(p.render.file)}`,
    durationSec: p.render.durationSec, format: p.render.format,
    width: p.render.width, height: p.render.height,
    renderedAt: p.render.renderedAt,
  })).reverse());
}));

// ---------- 9. Publishing (approval gate) ----------
app.post('/api/projects/:id/publishing', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  project.publishing = templates.publishingPackages(project);
  saveDb(db);
  res.json(project.publishing);
}));

app.post('/api/projects/:id/publishing/approve', wrap(async (req, res) => {
  const db = loadDb();
  const project = getProject(db, req.params.id);
  const platform = req.body?.platform;
  project.publishing = (project.publishing.length ? project.publishing : templates.publishingPackages(project))
    .map((pkg) => (pkg.platform === platform ? { ...pkg, status: 'approved-ready-to-post' } : pkg));
  saveDb(db);
  res.json(project.publishing);
}));

// ---------- 10. Settings ----------
app.get('/api/settings', wrap(async (req, res) => {
  const db = loadDb();
  res.json({
    ...db.settings,
    geminiConfigured: geminiConfigured(req), // status only — a key itself is never exposed
    serverKeyConfigured: gemini.hasKey(),
    ttsModel: gemini.TTS_MODEL,
    textModel: gemini.TEXT_MODEL,
  });
}));

app.put('/api/settings', wrap(async (req, res) => {
  const db = loadDb();
  const allowed = ['language', 'format', 'voice', 'requireGenerationApproval', 'requirePublishingApproval'];
  for (const key of allowed) {
    if (key in (req.body || {})) db.settings[key] = req.body[key];
  }
  saveDb(db);
  res.json(db.settings);
}));

app.get('/api/health', (req, res) => res.json({ ok: true, geminiConfigured: geminiConfigured(req) }));

const PORT = process.env.PORT || 3000;
if (require.main === module) app.listen(PORT, () => {
  console.log(`Fully Automated AI Video Production Studio running at http://localhost:${PORT}`);
  console.log(gemini.hasKey()
    ? 'Gemini: server fallback key configured (users may also bring their own key in Settings)'
    : 'Gemini: no server key — users can bring their own key in Settings; otherwise offline template mode');
});

module.exports = app;
