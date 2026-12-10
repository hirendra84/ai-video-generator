'use strict';
/* Fully Automated AI Video Production Studio — frontend logic.
   BYOK: keys/tokens live ONLY in this browser's localStorage and are sent
   per-request as headers. The server never stores them. */
const $ = (id) => document.getElementById(id);
const ICON = (name) => `https://img.icons8.com/fluency/96/${name}.png`;
const icon = (name, cls = '') => `<img src="${ICON(name)}" alt=""${cls ? ` class="${cls}"` : ''}>`;
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/* ---------------- local storage (namespaced) ---------------- */
const LS = {
  llmKey: 'avs.llm.apiKey',
  llmProvider: 'avs.llm.provider',      // explicit choice, '' = auto
  llmModel: 'avs.llm.model',            // dropdown choice
  llmCustomModel: 'avs.llm.customModel',
  llmModelProvider: 'avs.llm.modelProvider',        // provider the saved model belongs to
  llmCustomModelProvider: 'avs.llm.customModelProvider',
  llmDiscovered: 'avs.llm.discoveredModels',        // cached {provider, models, recommended, recommendedTts}
  ttsKey: 'avs.tts.apiKey',
  ttsProvider: 'avs.tts.provider',
  ttsModel: 'avs.tts.model',                        // selected voiceover model
  ttsModelProvider: 'avs.tts.modelProvider',
  ttsDiscovered: 'avs.tts.discoveredModels',
  ytToken: 'avs.social.youtubeToken',
  igUserId: 'avs.social.instagramUserId',
  igToken: 'avs.social.instagramToken',
  fbPageId: 'avs.social.facebookPageId',
  fbToken: 'avs.social.facebookToken',
};
const LEGACY_GEMINI_KEY = 'ai-video-studio.gemini-api-key';
const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set(k, v) {
    try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* unavailable */ }
  },
};
// Migrate a previously saved Gemini-only key into the any-LLM slot.
if (!store.get(LS.llmKey) && store.get(LEGACY_GEMINI_KEY)) {
  store.set(LS.llmKey, store.get(LEGACY_GEMINI_KEY));
  store.set(LS.llmProvider, 'gemini');
}

/* ---------------- provider detection ---------------- */
function detectProvider(key) {
  const k = String(key || '').trim();
  if (!k) return '';
  if (k.startsWith('AIza') || k.startsWith('AQ.')) return 'gemini';
  if (k.startsWith('sk-ant-')) return 'anthropic';
  if (k.startsWith('sk-or-')) return 'openrouter';
  if (k.startsWith('gsk_')) return 'groq';
  if (k.startsWith('xai-')) return 'xai';
  if (k.startsWith('sk-')) return 'openai'; // DeepSeek looks the same — manual override available
  return '';
}
// Fallback catalog if /api/providers is unavailable; replaced by server data when it loads.
let PROVIDERS = [
  { id: 'gemini', name: 'Google Gemini', keyHint: 'AIza… or AQ.…', defaultModel: 'gemini-2.5-flash', tts: true,
    models: ['gemini-3.1-flash', 'gemini-3.1-pro', 'gemini-3-flash', 'gemini-3-pro',
      'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
    ttsModels: ['gemini-3.1-flash-preview-tts', 'gemini-3-flash-preview-tts',
      'gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'] },
  { id: 'openai', name: 'OpenAI', keyHint: 'sk-… / sk-proj-…', defaultModel: 'gpt-4o-mini', tts: true,
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    ttsModels: ['gpt-4o-mini-tts', 'tts-1', 'tts-1-hd'] },
  { id: 'anthropic', name: 'Anthropic', keyHint: 'sk-ant-…', defaultModel: 'claude-sonnet-4-5', tts: false,
    models: ['claude-sonnet-4-5', 'claude-haiku-4-5'] },
  { id: 'groq', name: 'Groq', keyHint: 'gsk_…', defaultModel: 'llama-3.3-70b-versatile', tts: false,
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'] },
  { id: 'openrouter', name: 'OpenRouter', keyHint: 'sk-or-…', defaultModel: 'openai/gpt-4o-mini', tts: false,
    models: ['openai/gpt-4o-mini', 'google/gemini-2.5-flash', 'anthropic/claude-sonnet-4.5'] },
  { id: 'xai', name: 'xAI', keyHint: 'xai-…', defaultModel: 'grok-4', tts: false,
    models: ['grok-4', 'grok-3-mini'] },
  { id: 'deepseek', name: 'DeepSeek', keyHint: 'sk-… (choose manually)', defaultModel: 'deepseek-chat', tts: false,
    models: ['deepseek-chat', 'deepseek-reasoner'] },
];
let serverKeyConfigured = false;
const providerById = (id) => PROVIDERS.find((p) => p.id === id) || null;
const providerName = (id) => (providerById(id) ? providerById(id).name : id || 'unknown');

function effectiveLlmProvider() {
  return store.get(LS.llmProvider) || detectProvider(store.get(LS.llmKey));
}
function effectiveLlmModel() {
  const provider = effectiveLlmProvider();
  const own = (providerById(provider) || {}).models || [];
  // A saved model from a previous provider must not be sent to the new
  // provider (it 404s). Ignore known models of other providers, and any
  // saved/discovered model recorded against a different provider.
  const usable = (m, mProvider) => m
    && (!mProvider || mProvider === provider)
    && (own.includes(m)
      || !PROVIDERS.some((p) => p.id !== provider && (p.models || []).includes(m)));
  const custom = store.get(LS.llmCustomModel);
  const saved = store.get(LS.llmModel);
  return (usable(custom, store.get(LS.llmCustomModelProvider)) && custom)
    || (usable(saved, store.get(LS.llmModelProvider)) && saved)
    || (providerById(provider) || {}).defaultModel || '';
}
function effectiveTtsModel() {
  const provider = effectiveTtsProvider()
    || (['gemini', 'openai'].includes(effectiveLlmProvider()) ? effectiveLlmProvider() : '');
  const saved = store.get(LS.ttsModel);
  const savedProvider = store.get(LS.ttsModelProvider);
  if (saved && (!savedProvider || savedProvider === provider)) return saved;
  return '';
}
function effectiveTtsProvider() {
  return store.get(LS.ttsProvider) || detectProvider(store.get(LS.ttsKey));
}
function socialStatus() {
  return {
    youtube: Boolean(store.get(LS.ytToken)),
    instagram: Boolean(store.get(LS.igToken) && store.get(LS.igUserId)),
    facebook: Boolean(store.get(LS.fbToken) && store.get(LS.fbPageId)),
  };
}

/* ---------------- toast ---------------- */
function toast(msg, type = 'info') {
  const wrap = $('toastWrap');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${icon(type === 'success' ? 'checkmark' : type === 'error' ? 'question-mark' : 'light-on')}<span>${esc(msg)}</span>`;
  wrap.appendChild(el);
  setTimeout(() => { el.classList.add('leaving'); setTimeout(() => el.remove(), 280); }, 4600);
}

/* ---------------- API ---------------- */
function authHeaders() {
  const headers = {};
  const set = (name, value) => { if (value) headers[name] = value; };
  set('x-llm-api-key', store.get(LS.llmKey));
  set('x-llm-provider', effectiveLlmProvider());
  set('x-llm-model', store.get(LS.llmKey) ? effectiveLlmModel() : '');
  set('x-tts-api-key', store.get(LS.ttsKey));
  set('x-tts-provider', effectiveTtsProvider());
  set('x-tts-model', effectiveTtsModel());
  set('x-youtube-token', store.get(LS.ytToken));
  set('x-instagram-token', store.get(LS.igToken));
  set('x-instagram-user-id', store.get(LS.igUserId));
  set('x-facebook-token', store.get(LS.fbToken));
  set('x-facebook-page-id', store.get(LS.fbPageId));
  return headers;
}
async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...authHeaders(), ...(options.headers || {}) };
  let res;
  try {
    res = await fetch(path, {
      ...options, headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error('Network error — could not reach the studio server.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || data.message || `Request failed (${res.status})`);
    err.status = res.status; err.data = data;
    throw err;
  }
  return data;
}

/* ---------------- shared UI helpers ---------------- */
let currentProjectId = '';
function needProject() {
  if (!currentProjectId) { toast('Create or select a project first (left sidebar), or use Quick Generate.', 'error'); return false; }
  return true;
}
function loadingHTML(text = 'Loading…') {
  return `<div class="glass loading"><span class="spinner large"></span><span>${esc(text)}</span></div>`;
}
function emptyHTML(iconName, text, btnLabel = '', goto = '') {
  return `<div class="glass empty">${icon(iconName)}<p>${esc(text)}</p>${
    btnLabel ? `<button class="primary" data-goto="${esc(goto)}">${esc(btnLabel)}</button>` : ''}</div>`;
}
const AI_SOURCES = ['gemini', 'openai', 'anthropic', 'groq', 'openrouter', 'xai', 'deepseek'];
/** Badge showing where content came from: AI (provider/model), template, or fallback. */
function sourceBadgeHTML(meta, label = 'script') {
  if (!meta || !meta.source) return '';
  if (AI_SOURCES.includes(meta.source)) {
    return `<span class="tag green">AI ${esc(label)} (${esc(providerName(meta.provider || meta.source))}${meta.model ? ` · ${esc(meta.model)}` : ''})</span>`
      + (meta.modelNote ? ` <span class="tag amber">${esc(meta.modelNote)}</span>` : '');
  }
  if (meta.source === 'template-fallback') {
    return `<span class="tag amber">Template fallback — AI failed${meta.aiError ? `: ${esc(meta.aiError)}` : ''}</span>`;
  }
  if (meta.source === 'template') return `<span class="tag amber">Template ${esc(label)} (offline, no AI)</span>`;
  if (meta.source === 'edited') return `<span class="tag">Edited by you</span>`;
  if (meta.source === 'existing') return `<span class="tag">Your topic, kept as is</span>`;
  return `<span class="tag">${esc(meta.source)}</span>`;
}
function aiErrorBannerHTML(aiError, retryId, templateId) {
  return `<div class="glass item error-box" style="margin-bottom:14px">
    <strong>AI generation failed — your key was NOT used successfully</strong>
    <div class="err-msg" style="margin-top:6px">${esc(aiError)}</div>
    <p class="hint" style="margin:10px 0 0">Check the key/model in Settings (use Test key), then retry — or explicitly continue with the offline template.</p>
    <div class="review-actions">
      <button class="primary" id="${retryId}">${icon('refresh')}Retry with AI</button>
      <button id="${templateId}">Use template instead</button>
      <button class="ghost" data-goto="settings">${icon('settings')}Open Settings</button>
    </div></div>`;
}
function errorHTML(message) {
  return `<div class="glass item error-box"><strong>Something went wrong</strong>
    <div class="err-msg" style="margin-top:6px">${esc(message)}</div></div>`;
}
async function withBusy(btn, fn) {
  if (!btn) return fn();
  const original = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Working…';
  try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = original; }
}
function bindRange(inputId, outputId, format = (v) => v) {
  const input = $(inputId); const out = $(outputId);
  if (!input || !out) return;
  const sync = () => { out.textContent = format(input.value); };
  input.addEventListener('input', sync); sync();
}

/* ---------------- option catalogs ---------------- */
const MODES = [
  ['explainer', 'Explainer'], ['fitness', 'Fitness coach'], ['story', 'Story'],
  ['tutorial', 'Tutorial'], ['motivational', 'Motivational'],
];
const TONES = [
  ['dramatic', 'Dramatic'], ['friendly', 'Friendly'], ['funny', 'Funny'],
  ['educational', 'Educational'], ['inspirational', 'Inspirational'], ['serious', 'Serious'],
];
const SUBTITLE_STYLES = [
  ['pill', 'Pill (Hindi subtitle bar)'], ['top-pill', 'Top pill (label style)'],
  ['bold', 'Bold captions'], ['karaoke', 'Karaoke highlight'],
  ['minimal', 'Minimal'], ['none', 'No subtitles'],
];
const VOICE_GROUPS = [
  ['Gemini voices', ['Orus', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede', 'Leda', 'Zephyr']],
  ['OpenAI voices', ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer']],
];
function fillOptionSelects() {
  const simple = { mode: MODES, tone: TONES, subtitle: SUBTITLE_STYLES };
  document.querySelectorAll('select[data-options]').forEach((sel) => {
    const kind = sel.dataset.options;
    if (kind === 'voice') {
      sel.innerHTML = VOICE_GROUPS.map(([label, voices]) =>
        `<optgroup label="${esc(label)}">${voices.map((v) => `<option>${esc(v)}</option>`).join('')}</optgroup>`).join('');
    } else if (simple[kind]) {
      sel.innerHTML = simple[kind].map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
    }
  });
}

/* ---------------- video templates ---------------- */
let VIDEO_TEMPLATES = [];
let TEMPLATE_CATEGORIES = [];
let selectedTemplateId = 'hindi-explainer';
let templateCategory = 'All';
let webgpuSupport = null; // null = unknown, true/false after detect()

function templateById(id) {
  return VIDEO_TEMPLATES.find((t) => t.id === id) || null;
}
function templateSwatchHTML(t) {
  const pal = t.palette || {};
  const bg = Array.isArray(pal.bg) ? pal.bg : ['#0b1d3a', '#123b6d'];
  const dots = [pal.accent, pal.accent2, pal.ink].filter(Boolean)
    .map((c) => `<span style="background:${esc(c)}"></span>`).join('');
  return `<div class="tpl-swatch" style="background:linear-gradient(135deg, ${esc(bg[0])}, ${esc(bg[1] || bg[0])} 60%, ${esc(pal.accent || '#7c5cff')})">
    <span class="tpl-dots">${dots}</span></div>`;
}
function templateCardHTML(t) {
  const selected = t.id === selectedTemplateId;
  return `<button type="button" class="template-card${selected ? ' selected' : ''}"
      data-template-id="${esc(t.id)}" role="radio" aria-checked="${selected}">
    <span class="tpl-check">${icon('checkmark')}</span>
    ${templateSwatchHTML(t)}
    <span class="tpl-head">${icon(t.icon || 'layers')}
      <span><span class="tpl-name">${esc(t.name)}</span><br>
      <span class="tpl-cat">${esc(t.category || '')}</span></span></span>
    <span class="tpl-desc">${esc(t.description || '')}</span>
    <span class="tpl-chips">
      <span class="tpl-chip">${esc(t.durationSec)}s</span>
      <span class="tpl-chip">${esc(t.format)}</span>
      <span class="tpl-chip">${esc(t.sceneCount)} scenes</span>
      <span class="tpl-chip">${esc((t.transition && t.transition.style) || 'fade')} transitions</span>
      <span class="tpl-chip">${esc(t.captionStyle || 'pill')} captions</span>
    </span>
  </button>`;
}
function filteredTemplates() {
  const query = ($('templateSearch') ? $('templateSearch').value : '').trim().toLowerCase();
  return VIDEO_TEMPLATES.filter((t) => {
    if (templateCategory !== 'All' && t.category !== templateCategory) return false;
    if (!query) return true;
    return `${t.name} ${t.description} ${t.category} ${t.mode}`.toLowerCase().includes(query);
  });
}
function renderTemplateGrids() {
  const quick = $('qTemplateGrid');
  if (quick) {
    quick.innerHTML = VIDEO_TEMPLATES.length
      ? VIDEO_TEMPLATES.map(templateCardHTML).join('')
      : '<p class="hint">Loading templates…</p>';
  }
  const gallery = $('templateGallery');
  if (gallery) {
    const list = filteredTemplates();
    gallery.innerHTML = list.length ? list.map(templateCardHTML).join('')
      : emptyHTML('layers', 'No templates match that search. Try another category.');
    const note = $('templateGalleryNote');
    if (note) {
      const t = templateById(selectedTemplateId);
      note.textContent = t
        ? `Selected: ${t.name} — ${t.durationSec}s, ${t.format}, ${t.sceneCount} scenes, ${t.musicMood} music mood. Click a template to use it in Quick Generate.`
        : '';
    }
  }
  const cats = $('templateCategories');
  if (cats && TEMPLATE_CATEGORIES.length) {
    cats.innerHTML = ['All', ...TEMPLATE_CATEGORIES].map((c) =>
      `<button type="button" data-template-category="${esc(c)}" class="${c === templateCategory ? 'active' : ''}">${esc(c)}</button>`).join('');
  }
  const note = $('qTemplateNote');
  const t = templateById(selectedTemplateId);
  if (note && t) {
    note.textContent = `${t.name}: ${t.description} Beats: ${(t.beats || []).map((b) => b.label).join(' → ')}.`;
  }
}
function applyTemplateToQuickForm(t) {
  if (!t) return;
  if ($('qLanguage')) $('qLanguage').value = t.language || 'hi';
  if ($('qMode')) $('qMode').value = t.mode || 'explainer';
  if ($('qTone')) $('qTone').value = t.tone || 'dramatic';
  if ($('qCreativity')) {
    $('qCreativity').value = t.creativity ?? 0.7;
    $('qCreativityOut').textContent = $('qCreativity').value;
  }
  if ($('qDuration')) {
    $('qDuration').value = t.durationSec || 60;
    $('qDurationOut').textContent = `${$('qDuration').value}s`;
  }
  if ($('qSceneCount')) $('qSceneCount').value = t.sceneCount || 8;
  if ($('qVoice') && t.voice) $('qVoice').value = t.voice;
  if ($('qSubtitleStyle')) $('qSubtitleStyle').value = t.captionStyle || 'pill';
  if (t.format) {
    qFormat = t.format;
    document.querySelectorAll('#qFormat button').forEach((b) =>
      b.classList.toggle('active', b.dataset.value === qFormat));
  }
}
function selectTemplate(id, { applyToQuick = true } = {}) {
  const t = templateById(id);
  if (!t) return;
  selectedTemplateId = t.id;
  if (applyToQuick) applyTemplateToQuickForm(t);
  if ($('editorTemplate')) $('editorTemplate').value = t.id;
  renderTemplateGrids();
}
async function loadVideoTemplates() {
  if (VIDEO_TEMPLATES.length) { renderTemplateGrids(); return VIDEO_TEMPLATES; }
  const data = await api('/api/video-templates');
  VIDEO_TEMPLATES = Array.isArray(data.templates) ? data.templates : [];
  TEMPLATE_CATEGORIES = Array.isArray(data.categories) ? data.categories : [];
  const editorSel = $('editorTemplate');
  if (editorSel) {
    editorSel.innerHTML = VIDEO_TEMPLATES.map((t) =>
      `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.category)})</option>`).join('');
  }
  if (!templateById(selectedTemplateId) && VIDEO_TEMPLATES.length) {
    selectedTemplateId = VIDEO_TEMPLATES[0].id;
  }
  selectTemplate(selectedTemplateId);
  return VIDEO_TEMPLATES;
}
document.addEventListener('click', (e) => {
  const catBtn = e.target.closest('[data-template-category]');
  if (catBtn) { templateCategory = catBtn.dataset.templateCategory; renderTemplateGrids(); return; }
  const card = e.target.closest('[data-template-id]');
  if (!card) return;
  const inGallery = Boolean(card.closest('#templateGallery'));
  selectTemplate(card.dataset.templateId);
  if (inGallery) {
    const t = templateById(selectedTemplateId);
    toast(`Template selected: ${t ? t.name : selectedTemplateId}. Describe your idea to generate.`, 'success');
    gotoSection('quick');
  }
});
if ($('templateSearch')) {
  $('templateSearch').addEventListener('input', () => renderTemplateGrids());
}
async function updateRendererNotes() {
  let text;
  if (window.WebGPURender && window.WebGPURender.isSupported()) {
    const probe = await window.WebGPURender.detect().catch(() => ({ supported: false }));
    webgpuSupport = Boolean(probe.supported);
    text = webgpuSupport
      ? 'WebGPU is available on this device — GPU transitions, glow and particles will be used.'
      : 'WebGPU was detected but no GPU adapter is available — Canvas rendering will be used.';
  } else {
    webgpuSupport = false;
    text = 'WebGPU is not available in this browser — Canvas character rendering will be used automatically.';
  }
  if ($('qRendererNote')) $('qRendererNote').textContent = text;
  if ($('editorRendererNote')) $('editorRendererNote').textContent = text;
}
function rendererLabel(renderer) {
  return { webgpu: 'WebGPU (GPU)', canvas: 'Canvas' }[renderer] || renderer || '';
}
function qualityLabel(quality) {
  return { high: 'High 1080p', balanced: 'Balanced 720p', lite: 'Lite 540p', auto: 'Auto quality' }[quality] || quality || '';
}

/* ---------------- navigation ---------------- */
function gotoSection(section) {
  document.querySelectorAll('#nav button').forEach((b) =>
    b.classList.toggle('active', b.dataset.section === section));
  document.querySelectorAll('.panel').forEach((p) =>
    p.classList.toggle('active', p.id === `section-${section}`));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (section === 'dashboard') loadDashboard().catch((e) => toast(e.message, 'error'));
  if (section === 'videos') loadVideos().catch((e) => toast(e.message, 'error'));
  if (section === 'settings') loadSettings().catch((e) => toast(e.message, 'error'));
  if (section === 'publishing') renderPublishStatus();
  if (section === 'editor' && currentProjectId) loadSubtitles().catch((e) => toast(e.message, 'error'));
  if (section === 'templates') loadVideoTemplates().catch((e) => toast(e.message, 'error'));
}
document.querySelectorAll('#nav button').forEach((btn) =>
  btn.addEventListener('click', () => gotoSection(btn.dataset.section)));
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-goto]');
  if (target) { e.preventDefault(); gotoSection(target.dataset.goto); }
});
$('keyStatusBtn').addEventListener('click', () => gotoSection('settings'));

function updateKeyIndicator() {
  const hasKey = Boolean(store.get(LS.llmKey));
  const provider = effectiveLlmProvider();
  $('keyStatusDot').className = `dot ${hasKey || serverKeyConfigured ? 'on' : 'off'}`;
  $('keyStatusText').textContent = hasKey
    ? `${providerName(provider)} key saved`
    : (serverKeyConfigured ? 'Server key active — add yours' : 'No API key — add yours');
}

/* ---------------- projects (sidebar) ---------------- */
async function refreshProjects(selectId) {
  const projects = await api('/api/projects');
  const list = Array.isArray(projects) ? projects : (projects.projects || []);
  const sel = $('projectSelect');
  sel.innerHTML = '<option value="">— none —</option>' + list.map((p) =>
    `<option value="${esc(p.id)}">${esc(String(p.topic || p.prompt || 'Untitled').slice(0, 42))} (${esc(p.status || 'draft')})</option>`).join('');
  if (selectId) { sel.value = selectId; currentProjectId = selectId; }
  else if (currentProjectId) sel.value = currentProjectId;
  return list;
}
$('projectSelect').addEventListener('change', (e) => { currentProjectId = e.target.value; });
async function createProject(body) {
  const project = await api('/api/projects', { method: 'POST', body });
  await refreshProjects(project.id).catch(() => { currentProjectId = project.id; });
  return project;
}
$('newProjectBtn').addEventListener('click', async () => {
  const topic = prompt('Video topic (Hindi or English). Tip: include "workout" for fitness mode.');
  if (!topic) return;
  try {
    const mode = /workout|exercise|fitness|push/i.test(topic) ? 'fitness' : 'explainer';
    const language = /[ऀ-ॿ]/.test(topic) ? 'hi' : undefined;
    await createProject({ topic, mode, language });
    toast(`Project created: ${topic}`, 'success');
  } catch (e) { toast(e.message, 'error'); }
});

/* ---------------- settings: providers + keys ---------------- */
async function loadProviders() {
  try {
    const data = await api('/api/providers');
    if (Array.isArray(data.providers) && data.providers.length) PROVIDERS = data.providers;
    if (typeof data.serverKeyConfigured === 'boolean') serverKeyConfigured = data.serverKeyConfigured;
  } catch { /* fallback catalog stays */ }
  const sel = $('llmProviderSelect');
  sel.innerHTML = '<option value="auto">Auto-detect from key</option>' + PROVIDERS.map((p) =>
    `<option value="${esc(p.id)}">${esc(p.name)}${p.tts ? ' (text + voice)' : ''}</option>`).join('');
  sel.value = store.get(LS.llmProvider) || 'auto';
  refreshModelDropdown();
  refreshTtsModelDropdown();
  updateKeyIndicator();
  // First visit with a saved key but no cached discovery: load the real
  // model list so the dropdown shows the latest models immediately.
  if (store.get(LS.llmKey)
    && (!discoveredLlm || discoveredLlm.provider !== effectiveLlmProvider())) {
    loadDiscoveredModels({ autoSelect: false }).catch(() => {});
  }
}
function currentSettingsProvider() {
  const chosen = $('llmProviderSelect').value;
  if (chosen && chosen !== 'auto') return chosen;
  return detectProvider($('llmKeyInput').value) || effectiveLlmProvider() || 'gemini';
}
/* ----- dynamic model discovery: latest models from the user's own key ----- */
function readDiscovered(lsKey) {
  try {
    const parsed = JSON.parse(store.get(lsKey) || 'null');
    return parsed && Array.isArray(parsed.models) ? parsed : null;
  } catch { return null; }
}
let discoveredLlm = readDiscovered(LS.llmDiscovered);   // {provider, models, recommended, recommendedTts, count}
let discoveredTts = readDiscovered(LS.ttsDiscovered);

function refreshModelDropdown() {
  const providerId = currentSettingsProvider();
  const provider = providerById(providerId);
  const sel = $('llmModelSelect');
  const discovered = discoveredLlm && discoveredLlm.provider === providerId
    ? discoveredLlm.models : null;
  if (discovered && discovered.length) {
    const generation = discovered.filter((m) => !m.tts);
    const tts = discovered.filter((m) => m.tts);
    const option = (m) => `<option value="${esc(m.id)}">${esc(m.displayName && m.displayName !== m.id ? `${m.id} — ${m.displayName}` : m.id)}</option>`;
    sel.innerHTML =
      `<optgroup label="Generation models (from your key)">${generation.map(option).join('')}</optgroup>`
      + (tts.length
        ? `<optgroup label="TTS models (select in Voiceover card)">${tts.map((m) =>
            `<option value="${esc(m.id)}" disabled>${esc(m.id)}</option>`).join('')}</optgroup>`
        : '');
    const saved = store.get(LS.llmModel);
    const savedOk = saved && generation.some((m) => m.id === saved)
      && (!store.get(LS.llmModelProvider) || store.get(LS.llmModelProvider) === providerId);
    if (savedOk) sel.value = saved;
    else if (discoveredLlm.recommended) sel.value = discoveredLlm.recommended;
    return;
  }
  const models = provider && Array.isArray(provider.models) && provider.models.length
    ? provider.models : [provider ? provider.defaultModel : ''].filter(Boolean);
  sel.innerHTML = models.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')
    || '<option value="">Provider default</option>';
  const saved = store.get(LS.llmModel);
  if (saved && models.includes(saved)) sel.value = saved;
  else if (provider && provider.defaultModel) sel.value = provider.defaultModel;
}

function currentTtsSettingsProvider() {
  const chosen = $('ttsProviderSelect').value;
  if (chosen && chosen !== 'auto') return chosen;
  return detectProvider($('ttsKeyInput').value) || effectiveTtsProvider()
    || (['gemini', 'openai'].includes(effectiveLlmProvider()) ? effectiveLlmProvider() : 'gemini');
}
function refreshTtsModelDropdown() {
  const sel = $('ttsModelSelect');
  if (!sel) return;
  const providerId = currentTtsSettingsProvider();
  // Prefer the TTS-key discovery; fall back to main-key discovery when the
  // main provider does voiceover (Gemini/OpenAI).
  const discovered = (discoveredTts && discoveredTts.provider === providerId && discoveredTts)
    || (discoveredLlm && discoveredLlm.provider === providerId && discoveredLlm)
    || null;
  const discoveredTtsModels = discovered
    ? discovered.models.filter((m) => m.tts) : [];
  const builtIn = (providerById(providerId) || {}).ttsModels || [];
  const models = discoveredTtsModels.length
    ? discoveredTtsModels.map((m) => m.id) : builtIn;
  sel.innerHTML = '<option value="">Provider default TTS model</option>'
    + models.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
  const saved = store.get(LS.ttsModel);
  if (saved && models.includes(saved)
    && (!store.get(LS.ttsModelProvider) || store.get(LS.ttsModelProvider) === providerId)) {
    sel.value = saved;
  } else if (discovered && discovered.recommendedTts && models.includes(discovered.recommendedTts)) {
    sel.value = discovered.recommendedTts;
  } else {
    sel.value = '';
  }
}

function modelsNote(noteId, html) {
  const note = $(noteId);
  if (note) note.innerHTML = html;
}

/**
 * Load the real model list for a key from the provider (via the server).
 * opts: {scope:'llm'|'tts', typedKey, provider, autoSelect}
 * On failure the built-in list stays and the note explains why.
 */
async function loadDiscoveredModels({ scope = 'llm', typedKey = '', provider = '', autoSelect = false } = {}) {
  const isTts = scope === 'tts';
  const noteId = isTts ? 'ttsModelsNote' : 'llmModelsNote';
  const headers = {};
  if (typedKey) {
    if (isTts) {
      headers['x-tts-api-key'] = typedKey;
      if (provider) headers['x-tts-provider'] = provider;
    } else {
      headers['x-llm-api-key'] = typedKey;
      if (provider) headers['x-llm-provider'] = provider;
    }
  }
  modelsNote(noteId, '<span class="spinner"></span><span>Loading latest models from your key…</span>');
  try {
    const data = await api('/api/llm/models', {
      method: 'POST', body: { scope }, headers,
    });
    const record = {
      provider: data.provider, models: data.models || [],
      recommended: data.recommended || null,
      recommendedTts: data.recommendedTts || null,
      count: data.count || (data.models || []).length,
    };
    if (isTts) {
      discoveredTts = record;
      store.set(LS.ttsDiscovered, JSON.stringify(record));
    } else {
      discoveredLlm = record;
      store.set(LS.llmDiscovered, JSON.stringify(record));
    }
    // Auto-select newest sensible defaults (explicit custom model wins).
    if (autoSelect && !isTts && record.recommended && !store.get(LS.llmCustomModel)) {
      store.set(LS.llmModel, record.recommended);
      store.set(LS.llmModelProvider, record.provider);
    }
    if (record.recommendedTts
      && (autoSelect || !store.get(LS.ttsModel))) {
      store.set(LS.ttsModel, record.recommendedTts);
      store.set(LS.ttsModelProvider, record.provider);
    }
    refreshModelDropdown();
    refreshTtsModelDropdown();
    const ttsCount = record.models.filter((m) => m.tts).length;
    modelsNote(noteId,
      `<span class="dot on"></span><span><strong>${record.count} models loaded from your ${esc(providerName(record.provider))} key</strong>`
      + `${record.recommended ? ` — newest default: <strong>${esc(record.recommended)}</strong>` : ''}`
      + `${ttsCount ? ` · ${ttsCount} TTS model${ttsCount === 1 ? '' : 's'} available for voiceover` : ''}.</span>`);
    return record;
  } catch (err) {
    refreshModelDropdown();
    refreshTtsModelDropdown();
    modelsNote(noteId,
      `<span class="dot off"></span><span>Could not load models from your key (${esc(err.message)}) `
      + 'Showing the built-in model list instead — generation still works, and Refresh models retries discovery.</span>');
    return null;
  }
}
function detectNote(inputId, noteId, overrideProvider) {
  const key = $(inputId).value.trim();
  const note = $(noteId);
  if (!key) { note.textContent = ''; return; }
  const detected = detectProvider(key);
  if (overrideProvider && overrideProvider !== 'auto') {
    note.textContent = `Provider set manually to ${providerName(overrideProvider)}.`;
  } else if (detected === 'openai') {
    note.textContent = 'Detected: OpenAI. Using DeepSeek instead? Its keys look the same — choose DeepSeek in the provider dropdown.';
  } else if (detected) {
    note.textContent = `Detected: ${providerName(detected)}.`;
  } else {
    note.textContent = 'Provider not recognized from this key format — choose it manually in the dropdown.';
  }
}
$('llmKeyInput').addEventListener('input', () => {
  detectNote('llmKeyInput', 'llmDetectNote', $('llmProviderSelect').value);
  refreshModelDropdown();
});
$('llmProviderSelect').addEventListener('change', () => {
  detectNote('llmKeyInput', 'llmDetectNote', $('llmProviderSelect').value);
  refreshModelDropdown();
});
$('ttsKeyInput').addEventListener('input', () =>
  detectNote('ttsKeyInput', 'ttsDetectNote', $('ttsProviderSelect').value));

function renderKeyStatuses() {
  const hasKey = Boolean(store.get(LS.llmKey));
  const provider = effectiveLlmProvider();
  const tag = $('llmStatusTag');
  tag.textContent = hasKey ? `${providerName(provider)} connected` : (serverKeyConfigured ? 'Server key active' : 'Not configured');
  tag.className = `tag ${hasKey || serverKeyConfigured ? 'green' : 'red'}`;
  $('llmStatus').innerHTML = hasKey
    ? `<span class="dot on"></span><span><strong>Your ${esc(providerName(provider))} key is saved in this browser</strong>
       (model: ${esc(effectiveLlmModel() || 'provider default')}). Generation uses your quota.</span>`
    : (serverKeyConfigured
      ? '<span class="dot on"></span><span>No personal key saved — generation uses the server-configured key. Add your own above to use your quota and choice of model.</span>'
      : '<span class="dot off"></span><span>No key saved — offline template mode (AI topics, scripts and voiceover limited). Add a free key above to enable everything.</span>');
  $('llmKeyInput').value = '';
  $('llmKeyInput').placeholder = hasKey ? 'Key saved in this browser (paste a new one to replace)' : 'Paste your API key';
  $('llmCustomModel').value = store.get(LS.llmCustomModel);

  const hasTts = Boolean(store.get(LS.ttsKey));
  const ttsTag = $('ttsStatusTag');
  ttsTag.textContent = hasTts ? `${providerName(effectiveTtsProvider())} TTS connected` : 'Using main key';
  ttsTag.className = `tag ${hasTts ? 'green' : ''}`;
  $('ttsStatus').innerHTML = hasTts
    ? `<span class="dot on"></span><span><strong>Separate ${esc(providerName(effectiveTtsProvider()))} voiceover key saved.</strong></span>`
    : '<span class="dot"></span><span>No separate TTS key — voiceover uses your main key when the provider supports speech (Gemini / OpenAI).</span>';
  $('ttsKeyInput').value = '';
  $('ttsKeyInput').placeholder = hasTts ? 'TTS key saved (paste a new one to replace)' : 'Paste a Gemini or OpenAI key';
  $('ttsProviderSelect').value = store.get(LS.ttsProvider) || 'auto';
  refreshTtsModelDropdown();

  const social = socialStatus();
  const paint = (dotId, textId, on, label) => {
    $(dotId).className = `dot ${on ? 'on' : 'off'}`;
    $(textId).textContent = on ? `${label} connected` : 'Not connected';
  };
  paint('ytDot', 'ytStatusText', social.youtube, 'YouTube');
  paint('igDot', 'igStatusText', social.instagram, 'Instagram');
  paint('fbDot', 'fbStatusText', social.facebook, 'Facebook');
  $('ytTokenInput').value = ''; $('igTokenInput').value = ''; $('fbTokenInput').value = '';
  $('ytTokenInput').placeholder = social.youtube ? 'Token saved (paste a new one to replace)' : 'Paste your YouTube access token';
  $('igTokenInput').placeholder = store.get(LS.igToken) ? 'Token saved (paste a new one to replace)' : 'Paste your Instagram token';
  $('fbTokenInput').placeholder = store.get(LS.fbToken) ? 'Token saved (paste a new one to replace)' : 'Paste your Page token';
  $('igUserIdInput').value = store.get(LS.igUserId);
  $('fbPageIdInput').value = store.get(LS.fbPageId);
  updateKeyIndicator();
}

$('llmSaveBtn').addEventListener('click', async () => {
  const key = $('llmKeyInput').value.trim();
  const chosen = $('llmProviderSelect').value;
  if (key) {
    if (key.length < 12 || /\s/.test(key)) { toast('That does not look like a valid API key.', 'error'); return; }
    store.set(LS.llmKey, key);
  } else if (!store.get(LS.llmKey)) {
    toast('Paste your API key first.', 'error'); return;
  }
  store.set(LS.llmProvider, chosen === 'auto' ? '' : chosen);
  store.set(LS.llmModel, $('llmModelSelect').value);
  store.set(LS.llmCustomModel, $('llmCustomModel').value.trim());
  const provider = effectiveLlmProvider();
  store.set(LS.llmModelProvider, provider || '');
  store.set(LS.llmCustomModelProvider, $('llmCustomModel').value.trim() ? (provider || '') : '');
  if (!provider) toast('Key saved, but the provider could not be detected — choose it in the dropdown.', 'error');
  else toast(`${providerName(provider)} key saved in this browser. AI generation is ON.`, 'success');
  renderKeyStatuses();
  loadSettings().catch(() => {});
  // Load the latest models this key can access and select the newest default.
  loadDiscoveredModels({ autoSelect: true })
    .then(() => renderKeyStatuses())
    .catch(() => {});
});
$('llmTestBtn').addEventListener('click', async (e) => {
  // Test the typed key if present (before saving), else the saved key.
  const typedKey = $('llmKeyInput').value.trim();
  const chosen = $('llmProviderSelect').value;
  const provider = chosen !== 'auto' ? chosen : (detectProvider(typedKey) || effectiveLlmProvider());
  const model = $('llmCustomModel').value.trim() || $('llmModelSelect').value || effectiveLlmModel();
  const headers = {};
  if (typedKey) {
    headers['x-llm-api-key'] = typedKey;
    if (provider) headers['x-llm-provider'] = provider;
    if (model) headers['x-llm-model'] = model;
  }
  if (!typedKey && !store.get(LS.llmKey) && !serverKeyConfigured) {
    $('llmTestResult').innerHTML = '<span class="dot off"></span><span>Paste your API key above first, then test it.</span>';
    return;
  }
  $('llmTestResult').innerHTML = '<span class="spinner"></span><span>Testing your key with a tiny AI call…</span>';
  try {
    const data = await withBusy(e.currentTarget, () =>
      api('/api/llm/test', { method: 'POST', body: {}, headers }));
    if (data.ok) {
      $('llmTestResult').innerHTML = `<span class="dot on"></span><span><strong>Key works.</strong>
        ${esc(providerName(data.provider))} · model ${esc(data.model || '')} · responded in ${data.latencyMs} ms.
        ${data.modelNote ? esc(data.modelNote) : 'AI generation will use this key.'}</span>`;
      toast('API key verified — AI generation is ready.', 'success');
    } else {
      $('llmTestResult').innerHTML = `<span class="dot off"></span><span><strong>Key test failed.</strong> ${esc(data.error || 'Unknown error')}</span>`;
      toast('API key test failed — see the message in Settings.', 'error');
    }
  } catch (err) {
    $('llmTestResult').innerHTML = `<span class="dot off"></span><span><strong>Key test failed.</strong> ${esc(err.message)}</span>`;
  }
  // Testing a key also loads its real model list (latest models win).
  loadDiscoveredModels({ typedKey, provider, autoSelect: true })
    .then(() => renderKeyStatuses())
    .catch(() => {});
});
$('llmModelsRefreshBtn').addEventListener('click', async (e) => {
  const typedKey = $('llmKeyInput').value.trim();
  const chosen = $('llmProviderSelect').value;
  const provider = chosen !== 'auto' ? chosen : (detectProvider(typedKey) || effectiveLlmProvider());
  if (!typedKey && !store.get(LS.llmKey) && !serverKeyConfigured) {
    modelsNote('llmModelsNote', '<span class="dot off"></span><span>Paste and save your API key first — models are loaded from your key.</span>');
    return;
  }
  await withBusy(e.currentTarget, () =>
    loadDiscoveredModels({ typedKey, provider, autoSelect: true }));
  renderKeyStatuses();
});
$('llmModelSelect').addEventListener('change', () => {
  store.set(LS.llmModel, $('llmModelSelect').value);
  store.set(LS.llmModelProvider, currentSettingsProvider());
});
$('llmRemoveBtn').addEventListener('click', () => {
  store.set(LS.llmKey, ''); store.set(LS.llmProvider, '');
  store.set(LS.llmModel, ''); store.set(LS.llmCustomModel, '');
  store.set(LS.llmModelProvider, ''); store.set(LS.llmCustomModelProvider, '');
  store.set(LS.llmDiscovered, ''); discoveredLlm = null;
  $('llmProviderSelect').value = 'auto';
  $('llmTestResult').innerHTML = '';
  modelsNote('llmModelsNote', '');
  toast('Your API key was removed from this browser.', 'success');
  renderKeyStatuses(); refreshModelDropdown(); refreshTtsModelDropdown();
  loadSettings().catch(() => {});
});
$('ttsSaveBtn').addEventListener('click', () => {
  const key = $('ttsKeyInput').value.trim();
  if (key) {
    if (key.length < 12 || /\s/.test(key)) { toast('That does not look like a valid API key.', 'error'); return; }
    store.set(LS.ttsKey, key);
  } else if (!store.get(LS.ttsKey)) { toast('Paste a Gemini or OpenAI key first.', 'error'); return; }
  const chosen = $('ttsProviderSelect').value;
  store.set(LS.ttsProvider, chosen === 'auto' ? '' : chosen);
  store.set(LS.ttsModel, $('ttsModelSelect').value);
  store.set(LS.ttsModelProvider, $('ttsModelSelect').value ? currentTtsSettingsProvider() : '');
  toast('Voiceover key saved in this browser.', 'success');
  renderKeyStatuses();
  loadDiscoveredModels({ scope: 'tts', autoSelect: true })
    .then(() => renderKeyStatuses())
    .catch(() => {});
});
$('ttsRemoveBtn').addEventListener('click', () => {
  store.set(LS.ttsKey, ''); store.set(LS.ttsProvider, '');
  store.set(LS.ttsModel, ''); store.set(LS.ttsModelProvider, '');
  store.set(LS.ttsDiscovered, ''); discoveredTts = null;
  modelsNote('ttsModelsNote', '');
  toast('Voiceover key removed.', 'success');
  renderKeyStatuses(); refreshTtsModelDropdown();
});
$('ttsModelsRefreshBtn').addEventListener('click', async (e) => {
  const typedKey = $('ttsKeyInput').value.trim();
  const chosen = $('ttsProviderSelect').value;
  const provider = chosen !== 'auto' ? chosen : (detectProvider(typedKey) || effectiveTtsProvider());
  if (!typedKey && !store.get(LS.ttsKey) && !store.get(LS.llmKey) && !serverKeyConfigured) {
    modelsNote('ttsModelsNote', '<span class="dot off"></span><span>Paste and save a Gemini or OpenAI key first — TTS models are loaded from your key.</span>');
    return;
  }
  await withBusy(e.currentTarget, () =>
    loadDiscoveredModels({ scope: 'tts', typedKey, provider, autoSelect: true }));
  renderKeyStatuses();
});
$('ttsProviderSelect').addEventListener('change', () => refreshTtsModelDropdown());
$('ttsModelSelect').addEventListener('change', () => {
  store.set(LS.ttsModel, $('ttsModelSelect').value);
  store.set(LS.ttsModelProvider, $('ttsModelSelect').value ? currentTtsSettingsProvider() : '');
});
function socialSave(label, pairs) {
  let savedAny = false;
  pairs.forEach(([lsKey, inputId]) => {
    const value = $(inputId).value.trim();
    if (value) { store.set(lsKey, value); savedAny = true; }
  });
  if (!savedAny && !pairs.every(([lsKey]) => store.get(lsKey))) {
    toast(`Paste your ${label} details first.`, 'error'); return;
  }
  toast(`${label} connection saved in this browser.`, 'success');
  renderKeyStatuses();
}
$('ytSaveBtn').addEventListener('click', () => socialSave('YouTube', [[LS.ytToken, 'ytTokenInput']]));
$('igSaveBtn').addEventListener('click', () => socialSave('Instagram', [[LS.igUserId, 'igUserIdInput'], [LS.igToken, 'igTokenInput']]));
$('fbSaveBtn').addEventListener('click', () => socialSave('Facebook', [[LS.fbPageId, 'fbPageIdInput'], [LS.fbToken, 'fbTokenInput']]));
$('ytRemoveBtn').addEventListener('click', () => { store.set(LS.ytToken, ''); toast('YouTube token removed.', 'success'); renderKeyStatuses(); });
$('igRemoveBtn').addEventListener('click', () => { store.set(LS.igToken, ''); store.set(LS.igUserId, ''); toast('Instagram connection removed.', 'success'); renderKeyStatuses(); });
$('fbRemoveBtn').addEventListener('click', () => { store.set(LS.fbToken, ''); store.set(LS.fbPageId, ''); toast('Facebook connection removed.', 'success'); renderKeyStatuses(); });

async function loadSettings() {
  renderKeyStatuses();
  let s = {};
  try { s = await api('/api/settings'); } catch (e) {
    $('settingsOut').innerHTML = errorHTML(`Could not load studio defaults: ${e.message}`);
    return;
  }
  if (typeof s.serverKeyConfigured === 'boolean') serverKeyConfigured = s.serverKeyConfigured;
  const configured = s.llmConfigured ?? s.geminiConfigured ?? (Boolean(store.get(LS.llmKey)) || serverKeyConfigured);
  $('settingsOut').innerHTML = `<div class="item" style="margin-bottom:18px">
    AI generation: <strong>${configured ? 'ON' : 'OFF (offline template mode)'}</strong>
    <span class="tag ${configured ? 'green' : 'red'}" style="margin-left:8px">${esc(providerName(s.provider || effectiveLlmProvider()) || 'no provider')}</span>
    <div class="meta">${store.get(LS.llmKey) ? 'Using your own key from this browser.'
      : (serverKeyConfigured ? 'Using the server-configured key.' : 'Add your own key above to turn AI on.')}
    Keys are never shown here.${s.textModel ? ` Text model: ${esc(s.textModel)}.` : ''}${s.ttsModel ? ` TTS model: ${esc(s.ttsModel)}.` : ''}</div></div>`;
  if (s.language) $('setLanguage').value = s.language;
  if (s.format) $('setFormat').value = s.format;
  if (s.voice) $('setVoice').value = s.voice;
  if (s.tone) $('setTone').value = s.tone;
  if (s.creativity !== undefined) { $('setCreativity').value = s.creativity; $('setCreativityOut').textContent = s.creativity; }
  if (s.sceneCount) $('setSceneCount').value = s.sceneCount;
  if (s.subtitleStyle) $('setSubtitleStyle').value = s.subtitleStyle;
  $('setGenApproval').checked = Boolean(s.requireGenerationApproval);
  $('setPubApproval').checked = Boolean(s.requirePublishingApproval);
  renderKeyStatuses();
}
$('saveSettingsBtn').addEventListener('click', async (e) => {
  try {
    await withBusy(e.currentTarget, () => api('/api/settings', {
      method: 'PUT',
      body: {
        language: $('setLanguage').value,
        format: $('setFormat').value,
        voice: $('setVoice').value,
        tone: $('setTone').value,
        creativity: Number($('setCreativity').value),
        sceneCount: Number($('setSceneCount').value),
        subtitleStyle: $('setSubtitleStyle').value,
        requireGenerationApproval: $('setGenApproval').checked,
        requirePublishingApproval: $('setPubApproval').checked,
      },
    }));
    toast('Settings saved.', 'success');
  } catch (err) { toast(err.message, 'error'); }
});

/* ---------------- dashboard ---------------- */
async function loadDashboard() {
  $('dashCards').innerHTML = loadingHTML('Loading your studio…');
  let health = {};
  try { health = await api('/api/health'); } catch { /* dashboard may still work */ }
  if (typeof health.serverKeyConfigured === 'boolean') serverKeyConfigured = health.serverKeyConfigured;
  let d;
  try { d = await api('/api/dashboard'); } catch (e) {
    $('dashCards').innerHTML = errorHTML(e.message);
    $('recentProjects').innerHTML = '';
    return;
  }
  const llmOn = health.llmConfigured ?? d.llmConfigured ?? d.geminiConfigured
    ?? (Boolean(store.get(LS.llmKey)) || serverKeyConfigured);
  const provider = health.provider || d.provider || effectiveLlmProvider();
  const byStatus = d.byStatus || {};
  $('dashCards').innerHTML = `
    <div class="card">${icon('clapperboard', 'card-icon')}<div class="big">${d.totalProjects ?? 0}</div>
      <div class="label">Total projects</div></div>
    <div class="card">${icon('film-reel', 'card-icon')}<div class="big">${d.completedVideos ?? 0}</div>
      <div class="label">Completed videos</div></div>
    <div class="card">${icon('artificial-intelligence', 'card-icon')}<div class="big">${llmOn ? 'ON' : 'OFF'}</div>
      <div class="label">AI generation${provider ? ` — ${esc(providerName(provider))}` : ''}${store.get(LS.llmKey) ? ' (your key)' : serverKeyConfigured ? ' (server key)' : ''}</div></div>
    <div class="card">${icon('bar-chart', 'card-icon')}<div class="big">${Object.keys(byStatus).length}</div>
      <div class="label">Pipeline stages active${Object.keys(byStatus).length
        ? `: ${Object.entries(byStatus).map(([k, v]) => `${esc(k)} ${v}`).join(' · ')}` : ''}</div></div>`;
  const recent = d.recent || [];
  $('recentProjects').innerHTML = recent.length
    ? recent.map((p) => `<div class="item"><strong>${esc(p.topic || p.prompt || 'Untitled')}</strong>
        <div class="meta"><span class="tag">${esc(p.mode || 'explainer')}</span><span class="tag">${esc(p.status || 'draft')}</span>
        ${p.sceneCount ?? (p.scenes ? p.scenes.length : 0)} scenes · voiceover: ${p.hasVoiceover || p.voiceover ? 'yes' : 'no'}</div>
        <div class="row" style="margin:12px 0 0">
          <button class="small open-project" data-id="${esc(p.id)}">${icon('edit')}Open in studio</button>
          <button class="small danger-ghost delete-project" data-id="${esc(p.id)}">Delete</button>
        </div></div>`).join('')
    : emptyHTML('idea', 'No projects yet. Describe your first video and let the pipeline build it.', 'Quick Generate', 'quick');
  document.querySelectorAll('.open-project').forEach((b) => b.addEventListener('click', async () => {
    currentProjectId = b.dataset.id;
    await refreshProjects(currentProjectId).catch(() => {});
    toast('Project loaded — pick a stage from the Manual studio menu.', 'success');
    gotoSection('script');
  }));
  document.querySelectorAll('.delete-project').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this project? This cannot be undone.')) return;
    try {
      await api(`/api/projects/${b.dataset.id}`, { method: 'DELETE' });
      if (currentProjectId === b.dataset.id) currentProjectId = '';
      await refreshProjects().catch(() => {});
      toast('Project deleted.', 'success');
      loadDashboard().catch(() => {});
    } catch (e) { toast(e.message, 'error'); }
  }));
  updateKeyIndicator();
}

/* ---------------- topics ---------------- */
async function loadTopics(ai, btn) {
  $('topicList').innerHTML = loadingHTML(ai ? 'Asking your AI for fresh ideas…' : 'Loading ideas…');
  try {
    const theme = $('themeSelect').value;
    const data = await withBusy(btn, () =>
      api(`/api/topics?theme=${encodeURIComponent(theme)}${ai ? '&ai=1' : ''}`));
    const ideas = data.ideas || [];
    const banner = data.source === 'ai-failed'
      ? aiErrorBannerHTML(data.aiError || 'AI topic generation failed.', 'topicsRetryAiBtn', 'topicsUseTemplateBtn')
      : (data.aiError
        ? `<div class="callout info" style="margin-bottom:14px">${icon('light-on')}<span>${esc(data.aiError)}</span></div>`
        : (data.source && data.source !== 'template'
          ? `<p style="margin:0 0 14px">${sourceBadgeHTML(data, 'ideas')}</p>` : ''));
    $('topicList').innerHTML = banner + (ideas.length ? ideas.map((idea) => `
      <div class="item"><strong>${esc(idea.title)}</strong>
        <div class="meta"><span class="tag">${esc(idea.theme || theme || 'general')}</span>
        <span class="tag">${esc(idea.source || 'curated')}</span></div>
        <button data-topic="${esc(idea.title)}" class="use-topic primary small" style="margin-top:12px">${icon('sparkles')}Use this topic</button>
      </div>`).join('')
      : (data.source === 'ai-failed' ? '' : emptyHTML('search', 'No ideas for this theme yet. Try another theme or generate AI ideas.')));
    const retryBtn = $('topicsRetryAiBtn');
    if (retryBtn) retryBtn.addEventListener('click', (e) => loadTopics(true, e.currentTarget));
    const templateBtn = $('topicsUseTemplateBtn');
    if (templateBtn) templateBtn.addEventListener('click', (e) => loadTopics(false, e.currentTarget));
    document.querySelectorAll('.use-topic').forEach((b) => b.addEventListener('click', async () => {
      try {
        await withBusy(b, async () => {
          const mode = /workout|exercise|fitness/i.test(b.dataset.topic) ? 'fitness' : 'explainer';
          await createProject({ topic: b.dataset.topic, mode });
        });
        toast('Project created — now generate the script.', 'success');
        gotoSection('script');
      } catch (e) { toast(e.message, 'error'); }
    }));
  } catch (e) {
    $('topicList').innerHTML = errorHTML(e.message);
  }
}
$('loadTopicsBtn').addEventListener('click', (e) => loadTopics(false, e.currentTarget));
$('aiTopicsBtn').addEventListener('click', (e) => loadTopics(true, e.currentTarget));

/* ---------------- script (manual) ---------------- */
let scriptSections = [];
function scriptSectionsOf(script) {
  if (!script) return [];
  if (Array.isArray(script.sections)) return script.sections;
  if (Array.isArray(script)) return script;
  if (typeof script === 'string') return [{ beat: 'script', emotion: 'confident', text: script }];
  if (script.text) return [{ beat: 'script', emotion: 'confident', text: script.text }];
  return [];
}
function renderScript(script, containerId = 'scriptOut', cls = 'script-text') {
  scriptSections = scriptSectionsOf(script);
  $(containerId).innerHTML = (script && script.source
    ? `<p style="margin:0 0 14px">${sourceBadgeHTML(script, 'script')}
       ${script.language ? `<span class="tag">${esc(script.language)}</span>` : ''}${script.mode ? `<span class="tag">${esc(script.mode)}</span>` : ''}</p>
       ${script.aiError && script.source !== 'template-fallback'
         ? `<div class="callout info" style="margin-bottom:14px">${icon('light-on')}<span>${esc(script.aiError)}</span></div>` : ''}` : '')
    + (scriptSections.length ? scriptSections.map((s, i) => `
      <div class="item" style="margin-bottom:12px">
        <span class="tag">${esc(s.beat || `part ${i + 1}`)}</span>${s.emotion ? `<span class="tag">[${esc(s.emotion)}]</span>` : ''}
        <textarea data-idx="${i}" class="${cls}" style="margin-top:10px">${esc(s.text || '')}</textarea>
      </div>`).join('')
      : emptyHTML('document', 'No script yet. Generate one above.'));
}
function collectScriptSections(cls = 'script-text') {
  return scriptSections.map((s, i) => {
    const field = document.querySelector(`.${cls}[data-idx="${i}"]`);
    return { ...s, text: field ? field.value : s.text };
  });
}
async function generateManualScript(useTemplate, btn) {
  $('scriptOut').innerHTML = loadingHTML(useTemplate ? 'Building template script…' : 'Writing your script with AI…');
  try {
    const script = await withBusy(btn, () => api(`/api/projects/${currentProjectId}/script`, {
      method: 'POST',
      body: {
        tone: $('scriptTone').value,
        creativity: Number($('scriptCreativity').value),
        language: $('scriptLanguage').value,
        ...(useTemplate ? { useTemplate: true } : { ai: true }),
      },
    }));
    const data = script.script || script;
    renderScript(data);
    toast(data.source === 'template' || data.source === 'template-fallback'
      ? 'Template script ready (not AI). Edit any section, then save.'
      : 'AI script generated. Edit any section, then save.',
    data.source === 'template' ? 'info' : 'success');
  } catch (err) {
    if (err.data && err.data.aiError) {
      $('scriptOut').innerHTML = aiErrorBannerHTML(err.data.aiError, 'scriptRetryAiBtn', 'scriptUseTemplateBtn');
      $('scriptRetryAiBtn').addEventListener('click', (e) => generateManualScript(false, e.currentTarget));
      $('scriptUseTemplateBtn').addEventListener('click', (e) => generateManualScript(true, e.currentTarget));
    } else $('scriptOut').innerHTML = errorHTML(err.message);
  }
}
$('genScriptBtn').addEventListener('click', (e) => {
  if (!needProject()) return;
  generateManualScript(false, e.currentTarget);
});
$('saveScriptBtn').addEventListener('click', async (e) => {
  if (!needProject()) return;
  if (!scriptSections.length) { toast('Generate a script first.', 'error'); return; }
  try {
    const saved = await withBusy(e.currentTarget, () => api(`/api/projects/${currentProjectId}/script`, {
      method: 'PUT', body: { sections: collectScriptSections() },
    }));
    renderScript(saved.script || saved);
    toast('Script saved.', 'success');
  } catch (err) { toast(err.message, 'error'); }
});

/* ---------------- scenes (manual) ---------------- */
let manualScenes = [];
function scenesOf(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.scenes)) return data.scenes;
  if (data && data.project && Array.isArray(data.project.scenes)) return data.project.scenes;
  return [];
}
const DIRECTION_OPTIONS = {
  character: ['hero', 'friend', 'officer', 'woman', 'kid', 'elder', 'merchant', 'scientist'],
  expression: ['happy', 'shocked', 'thinking', 'angry', 'sad', 'confident', 'neutral', 'scared', 'excited'],
  action: ['walk', 'point', 'jump', 'shrug', 'celebrate', 'think', 'run', 'sit', 'wave', 'talk', 'phone', 'hold'],
  background: ['city', 'station', 'office', 'home', 'market', 'village', 'studio', 'nature', 'night'],
  prop: ['none', 'phone', 'money', 'cobra', 'train', 'laptop', 'chart', 'coin', 'bag', 'book'],
  camera: ['static', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'orbit'],
};
function directionSelectHTML(prefix, field, value, idx, readonly) {
  const options = DIRECTION_OPTIONS[field];
  const current = options.includes(value) ? value : options[0];
  return `<label class="field"><span>${field[0].toUpperCase() + field.slice(1)}</span>
    <select class="${prefix}-dir-${field}" data-idx="${idx}" ${readonly ? 'disabled' : ''}>${
      options.map((o) => `<option value="${o}"${o === current ? ' selected' : ''}>${o}</option>`).join('')
    }</select></label>`;
}
function sceneFieldsHTML(scenes, prefix, readonly = false) {
  const ro = readonly ? 'readonly' : '';
  return scenes.map((s, i) => `
    <div class="item" style="margin-bottom:12px">
      <strong>Scene ${i + 1}${s.beat ? ` · ${esc(s.beat)}` : ''}</strong>
      ${s.imageUrl ? `<div style="margin-top:10px"><img src="${esc(s.imageUrl)}" alt="AI scene background" style="max-width:180px;border-radius:12px"></div>` : ''}
      <div class="scene-fields" style="margin-top:12px">
        ${Object.keys(DIRECTION_OPTIONS).map((f) => directionSelectHTML(prefix, f, (s.direction || {})[f], i, readonly)).join('')}
        <label class="field"><span>Visual prompt</span>
          <textarea class="${prefix}-visual" data-idx="${i}" ${ro}>${esc(s.visualPrompt || s.visual || '')}</textarea></label>
        <label class="field"><span>On-screen text</span>
          <textarea class="${prefix}-onscreen" data-idx="${i}" ${ro}>${esc(s.onScreenText || '')}</textarea></label>
        <label class="field"><span>Narration</span>
          <textarea class="${prefix}-narration" data-idx="${i}" ${ro}>${esc(s.narration || '')}</textarea></label>
        <label class="field"><span>Duration (seconds)</span>
          <input type="number" min="1" max="60" class="${prefix}-duration" data-idx="${i}" value="${esc(s.durationSec ?? 6)}" ${ro}></label>
      </div>
    </div>`).join('');
}
function collectScenes(scenes, prefix) {
  const val = (cls, i, fallback) => {
    const field = document.querySelector(`.${prefix}-${cls}[data-idx="${i}"]`);
    return field ? field.value : fallback;
  };
  return scenes.map((s, i) => ({
    ...s,
    direction: Object.fromEntries(Object.keys(DIRECTION_OPTIONS).map((f) => [
      f, val(`dir-${f}`, i, (s.direction || {})[f] || DIRECTION_OPTIONS[f][0]),
    ])),
    visualPrompt: val('visual', i, s.visualPrompt),
    onScreenText: val('onscreen', i, s.onScreenText),
    narration: val('narration', i, s.narration),
    durationSec: Number(val('duration', i, s.durationSec)) || s.durationSec || 6,
  }));
}
$('planScenesBtn').addEventListener('click', async (e) => {
  if (!needProject()) return;
  $('scenesOut').innerHTML = loadingHTML('Planning scenes…');
  try {
    const data = await withBusy(e.currentTarget, () => api(`/api/projects/${currentProjectId}/scenes`, {
      method: 'POST', body: { sceneCount: Number($('sceneCountInput').value) || 8 },
    }));
    manualScenes = scenesOf(data);
    $('scenesOut').innerHTML = manualScenes.length
      ? sceneFieldsHTML(manualScenes, 'mscene')
      : emptyHTML('clapperboard', 'No scenes returned. Generate a script first, then plan scenes.');
    if (manualScenes.length) toast(`${manualScenes.length} scenes planned.`, 'success');
  } catch (err) { $('scenesOut').innerHTML = errorHTML(err.message); }
});
$('saveScenesBtn').addEventListener('click', async (e) => {
  if (!needProject()) return;
  if (!manualScenes.length) { toast('Plan scenes first.', 'error'); return; }
  try {
    const data = await withBusy(e.currentTarget, () => api(`/api/projects/${currentProjectId}/scenes`, {
      method: 'PUT', body: { scenes: collectScenes(manualScenes, 'mscene') },
    }));
    manualScenes = scenesOf(data).length ? scenesOf(data) : collectScenes(manualScenes, 'mscene');
    $('scenesOut').innerHTML = sceneFieldsHTML(manualScenes, 'mscene');
    toast('Scenes saved.', 'success');
  } catch (err) { toast(err.message, 'error'); }
});

/* ---------------- generation queue ---------------- */
$('approveGenBtn').addEventListener('click', async (e) => {
  if (!needProject()) return;
  try {
    await withBusy(e.currentTarget, () =>
      api(`/api/projects/${currentProjectId}/generation/approve`, { method: 'POST', body: {} }));
    toast('Generation approved for this project.', 'success');
  } catch (err) { toast(err.message, 'error'); }
});
$('queueGenBtn').addEventListener('click', async (e) => {
  if (!needProject()) return;
  $('generationOut').innerHTML = loadingHTML('Building the generation queue…');
  try {
    const gen = await withBusy(e.currentTarget, () =>
      api(`/api/projects/${currentProjectId}/generation`, { method: 'POST', body: {} }));
    const queue = gen.queue || [];
    $('generationOut').innerHTML = `${gen.note ? `<p class="hint">${esc(gen.note)}</p>` : ''}`
      + (queue.length ? queue.map((q, i) => `<div class="item" style="margin-bottom:12px">
          <strong>Scene ${i + 1}</strong> <span class="tag">${esc(q.status || 'queued')}</span>
          <span class="meta">${q.durationSec ?? ''}s</span><pre>${esc(q.prompt || '')}</pre></div>`).join('')
        : emptyHTML('robot', 'Queue is empty. Plan scenes first, then build the queue.'));
  } catch (err) { $('generationOut').innerHTML = errorHTML(err.message); }
});

/* ---------------- voiceover (manual) ---------------- */
function voiceoverOf(data) {
  if (!data) return null;
  if (data.url || data.voice) return data;
  if (data.voiceover) return data.voiceover;
  if (data.project && data.project.voiceover) return data.project.voiceover;
  if (data.result && (data.result.url || data.result.voice)) return data.result;
  return null;
}
function voiceoverHTML(v) {
  if (!v || !v.url) return emptyHTML('microphone', 'No voiceover audio yet.');
  return `<div class="item">Voice: <strong>${esc(v.voice || 'default')}</strong>${v.language ? ` (${esc(v.language)})` : ''}
    ${v.requests ? ` · ${v.requests} TTS request(s)` : ''}
    <audio controls src="${esc(v.url)}"></audio></div>`;
}
$('genVoiceBtn').addEventListener('click', async (e) => {
  if (!needProject()) return;
  $('voiceOut').innerHTML = loadingHTML('Generating voiceover — this can take a little while…');
  try {
    const data = await withBusy(e.currentTarget, () => api(`/api/projects/${currentProjectId}/voiceover`, {
      method: 'POST', body: { voice: $('voiceSelect').value },
    }));
    $('voiceOut').innerHTML = voiceoverHTML(voiceoverOf(data));
    toast('Voiceover ready.', 'success');
  } catch (err) { $('voiceOut').innerHTML = errorHTML(err.message); }
});

/* ---------------- editor ---------------- */
async function loadSubtitles() {
  $('subsOut').innerHTML = loadingHTML('Loading subtitles…');
  const project = await api(`/api/projects/${currentProjectId}`);
  const p = project.project || project;
  const subs = p.subtitles && p.subtitles.length
    ? p.subtitles
    : (p.scenes || []).map((s, i) => ({ index: i + 1, text: s.narration || '' }));
  if (p.format) $('formatSelect').value = p.format;
  if (p.subtitleStyle) $('editorSubtitleStyle').value = p.subtitleStyle;
  const tplId = p.templateId || (p.options && p.options.templateId);
  if (tplId && $('editorTemplate')) {
    await loadVideoTemplates().catch(() => {});
    $('editorTemplate').value = tplId;
    const t = templateById(tplId);
    if (t && $('editorTemplateNote')) {
      $('editorTemplateNote').textContent = `${t.name}: ${t.transition.style} transitions, ${t.captionStyle} captions, ${t.musicMood} music mood.`;
    }
  }
  if (p.options && p.options.renderer && $('editorRenderer')) $('editorRenderer').value = p.options.renderer;
  if (p.options && p.options.quality && $('editorQuality')) $('editorQuality').value = p.options.quality;
  $('subsOut').innerHTML = subs.length
    ? subs.map((s, i) => `<div class="item"><strong>Subtitle ${i + 1}</strong>
        <textarea class="sub-text" data-idx="${i}" style="margin-top:10px">${esc(s.text || '')}</textarea></div>`).join('')
    : emptyHTML('subtitles', 'Plan scenes first — subtitles come from scene narration.', 'Scene Planner', 'scenes');
}
$('saveSubsBtn').addEventListener('click', async (e) => {
  if (!needProject()) return;
  const subtitles = [...document.querySelectorAll('.sub-text')].map((t, i) => ({ index: i + 1, text: t.value }));
  if (!subtitles.length) { toast('No subtitles to save yet.', 'error'); return; }
  try {
    await withBusy(e.currentTarget, () => api(`/api/projects/${currentProjectId}/subtitles`, {
      method: 'PUT', body: { subtitles, subtitleStyle: $('editorSubtitleStyle').value },
    }));
    toast('Subtitles saved.', 'success');
  } catch (err) { toast(err.message, 'error'); }
});
function renderOf(data) {
  if (!data) return null;
  if (data.url && (data.width || data.durationSec)) return data;
  if (data.render) return data.render;
  if (data.project && data.project.render) return data.project.render;
  if (data.result && data.result.url) return data.result;
  return null;
}
function renderHTML(r) {
  if (!r || !r.url) return emptyHTML('film-reel', 'No render yet.');
  const wide = r.format === '16:9' ? ' class="wide"' : '';
  return `<div class="item"><strong>Rendered</strong>
    <span class="tag green">${esc(r.format || '')}</span>
    <span class="meta">${r.width && r.height ? `${r.width}x${r.height} · ` : ''}${r.durationSec ? `${r.durationSec}s` : ''}${r.engine ? ` · ${esc(engineLabel(r.engine))}` : ''}${r.renderer ? ` · ${esc(rendererLabel(r.renderer))}` : ''}${r.quality ? ` · ${esc(qualityLabel(r.quality))}` : ''}${r.templateId && templateById(r.templateId) ? ` · ${esc(templateById(r.templateId).name)} template` : ''}</span>
    <video controls src="${esc(r.url)}"${wide}></video>
    <div class="row" style="margin:14px 0 0">
      <a href="${esc(r.url)}" download><button class="primary small">${icon('download')}Download ${esc(String(r.url).split('.').pop().toUpperCase())}</button></a>
      <button class="small" data-goto="publishing">${icon('rocket')}Publish</button>
    </div></div>`;
}

/* ---------------- rendering (server FFmpeg, browser fallback) ----------------
   Serverless hosts such as Vercel have no FFmpeg binary, so the server
   reports ffmpegAvailable:false in /api/health and structured
   FFMPEG_MISSING errors. In that case the video is rendered in this
   browser (canvas + MediaRecorder, see browser-render.js) and uploaded. */
let serverFfmpegAvailable = null;
let serverToonAvailable = null;
async function checkServerEngines() {
  if (serverFfmpegAvailable !== null && serverToonAvailable !== null) {
    return { ffmpeg: serverFfmpegAvailable, toon: serverToonAvailable };
  }
  try {
    const health = await api('/api/health');
    serverFfmpegAvailable = health.ffmpegAvailable !== false;
    serverToonAvailable = Boolean(health.toonAvailable || (health.engines && health.engines.toon));
  } catch { serverFfmpegAvailable = true; serverToonAvailable = false; }
  return { ffmpeg: serverFfmpegAvailable, toon: serverToonAvailable };
}
async function checkServerFfmpeg() {
  return (await checkServerEngines()).ffmpeg;
}
function engineLabel(engine) {
  return { toon: 'Toon characters (server)', browser: 'characters (browser)',
    'browser-toon': 'characters (browser)', 'browser-webgpu': 'characters (WebGPU)',
    'browser-template': 'template cards (browser)', ffmpeg: 'template cards (server)',
    template: 'template cards' }[engine] || engine || '';
}
async function maybeGenerateSceneImages(projectId, enabled) {
  if (!enabled) return null;
  try {
    const data = await api(`/api/projects/${projectId}/scene-images`, { method: 'POST', body: {} });
    const made = (data && (data.generated ?? (data.images || []).length)) || 0;
    if (made) toast(`AI scene images ready (${made}).`, 'success');
    return data;
  } catch (err) {
    toast(`AI scene images skipped: ${err.message}`, 'error');
    return null;
  }
}
function isFfmpegMissing(err) {
  return Boolean(err && (err.code === 'FFMPEG_MISSING'
    || (err.data && err.data.code === 'FFMPEG_MISSING')
    || /ffmpeg not available|FFMPEG_MISSING|spawn ffmpeg ENOENT/i.test(err.message || '')));
}
function browserRenderProgressHTML(percent, label) {
  return `<div class="glass loading" style="flex-direction:column;align-items:stretch;gap:12px">
    <div style="display:flex;align-items:center;gap:12px"><span class="spinner large"></span>
    <span>Rendering in your browser… ${esc(label || '')} ${percent}%</span></div>
    <div class="render-progress"><div style="width:${percent}%"></div></div>
    <p class="hint" style="margin:0">This host has no server FFmpeg, so your browser is rendering the video. Keep this tab open and visible until it finishes.</p>
    <div class="browser-render-slot"></div></div>`;
}
async function browserRenderAndUpload(projectId, { format, subtitleStyle, container, project, engine, templateId, renderer, quality } = {}) {
  if (!window.BrowserRender || !window.BrowserRender.isSupported()) {
    throw new Error('Server rendering is unavailable on this host and this browser cannot record video. '
      + 'Try Chrome or Edge, or run the studio with Docker for server rendering.');
  }
  const full = project && project.scenes && project.scenes.length
    ? project
    : await api(`/api/projects/${projectId}`);
  const proj = full.project || full;
  if (!proj.scenes || !proj.scenes.length) throw new Error('Plan scenes first, then render.');
  let slot = null;
  const paint = (percent, label) => {
    if (!container) return;
    if (!slot || !container.contains(slot)) {
      container.innerHTML = browserRenderProgressHTML(percent, label);
      slot = container.querySelector('.browser-render-slot');
    } else {
      const bar = container.querySelector('.render-progress > div');
      if (bar) bar.style.width = `${percent}%`;
      const text = container.querySelector('.loading span:nth-child(2)');
      if (text) text.textContent = `Rendering in your browser… ${label || ''} ${percent}%`;
    }
  };
  paint(0, 'preparing scenes…');
  await loadVideoTemplates().catch(() => {});
  const tplId = templateId || proj.templateId || proj.options?.templateId || selectedTemplateId;
  const template = templateById(tplId);
  const renderOpts = {
    format: format || proj.options?.format,
    subtitleStyle: subtitleStyle || proj.options?.subtitleStyle,
    engine: engine === 'template' ? 'template' : 'toon',
    template,
    renderer: renderer || proj.options?.renderer || 'auto',
    quality: quality || proj.options?.quality || 'auto',
    container: slot,
    onProgress: ({ percent, sceneIndex, sceneCount, renderer: activeRenderer, quality: activeQuality }) =>
      paint(percent, `scene ${sceneIndex + 1} of ${sceneCount} · ${rendererLabel(activeRenderer)} · ${qualityLabel(activeQuality)} —`),
  };
  const rendered = window.WebGPURender
    ? await window.WebGPURender.renderWithFallback(proj, renderOpts)
    : await window.BrowserRender.renderProjectVideo(proj, renderOpts);
  if (rendered.fallbackFrom === 'webgpu') {
    toast('WebGPU unavailable here — rendered with the Canvas character renderer instead.', 'info');
  }
  paint(100, 'uploading your video…');
  const params = new URLSearchParams({
    engine: rendered.renderer === 'webgpu' ? 'browser-webgpu'
      : engine === 'template' ? 'browser-template' : 'browser-toon',
    renderer: rendered.renderer || 'canvas',
    quality: rendered.quality || quality || 'auto',
    format: rendered.format,
    subtitleStyle: subtitleStyle || proj.options?.subtitleStyle || 'pill',
    durationSec: String(rendered.durationSec),
    width: String(rendered.width),
    height: String(rendered.height),
  });
  // Upload in ~3 MB sequential chunks: serverless hosts (Vercel) cap
  // request bodies at ~4.5 MB, far below a full rendered video.
  const CHUNK_BYTES = 3 * 1024 * 1024;
  const chunkCount = Math.max(1, Math.ceil(rendered.blob.size / CHUNK_BYTES));
  let data = {};
  for (let chunk = 0; chunk < chunkCount; chunk++) {
    const part = rendered.blob.slice(chunk * CHUNK_BYTES, (chunk + 1) * CHUNK_BYTES);
    const chunkParams = new URLSearchParams(params);
    chunkParams.set('chunk', String(chunk));
    chunkParams.set('chunks', String(chunkCount));
    let res;
    try {
      res = await fetch(`/api/projects/${projectId}/render/upload?${chunkParams}`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': rendered.blob.type || rendered.mimeType },
        body: part,
      });
    } catch {
      throw new Error('Upload of the browser-rendered video failed — network error. Your render was not saved; try again.');
    }
    data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
    if (chunkCount > 1) {
      paint(100, `uploading your video… part ${chunk + 1} of ${chunkCount}`);
    }
  }
  return data;
}
/**
 * Render via the server when FFmpeg exists; otherwise (or on an
 * FFMPEG_MISSING error) render in the browser and upload the result.
 * opts: { format, subtitleStyle, container, forceBrowser, project,
 *         serverRender: async () => renderObject }
 */
async function renderVideoSmart(projectId, opts = {}) {
  const { format, subtitleStyle, container } = opts;
  const engine = opts.engine || 'auto';
  await maybeGenerateSceneImages(projectId, opts.aiImages);
  const engines = await checkServerEngines();
  const serverCan = engine === 'template' ? engines.ffmpeg
    : engine === 'toon' ? engines.toon
    : (engines.toon || engines.ffmpeg);
  if (!opts.forceBrowser && serverCan) {
    try {
      if (opts.serverRender) return await opts.serverRender();
      return await api(`/api/projects/${projectId}/render`, {
        method: 'POST',
        body: {
          format, subtitleStyle, renderEngine: engine,
          templateId: opts.templateId, renderer: opts.renderer, quality: opts.quality,
        },
      });
    } catch (err) {
      const code = err.code || (err.data && err.data.code);
      if (!isFfmpegMissing(err) && code !== 'TOON_UNAVAILABLE') throw err;
      if (code === 'TOON_UNAVAILABLE') serverToonAvailable = false;
      else serverFfmpegAvailable = false;
    }
  }
  return browserRenderAndUpload(projectId, {
    format, subtitleStyle, container, project: opts.project,
    engine: engine === 'template' ? 'template' : 'toon',
    templateId: opts.templateId, renderer: opts.renderer, quality: opts.quality,
  });
}

$('renderBtn').addEventListener('click', async (e) => {
  if (!needProject()) return;
  $('renderOut').innerHTML = loadingHTML('Rendering — animated characters, subtitles and voiceover…');
  try {
    const templateId = $('editorTemplate') ? $('editorTemplate').value : selectedTemplateId;
    const renderer = $('editorRenderer') ? $('editorRenderer').value : 'auto';
    const quality = $('editorQuality') ? $('editorQuality').value : 'auto';
    await api(`/api/projects/${currentProjectId}`, {
      method: 'PUT', body: { options: { templateId, renderer, quality } },
    }).catch(() => {});
    const data = await withBusy(e.currentTarget, () => renderVideoSmart(currentProjectId, {
      format: $('formatSelect').value,
      subtitleStyle: $('editorSubtitleStyle').value,
      engine: $('editorRenderEngine').value,
      aiImages: $('editorAiImages').checked,
      container: $('renderOut'),
      templateId, renderer, quality,
    }));
    $('renderOut').innerHTML = renderHTML(renderOf(data));
    const eng = (renderOf(data) || {}).engine || data.engine;
    toast(`Video rendered${eng ? ` — ${engineLabel(eng)}` : ''}.`, 'success');
  } catch (err) { $('renderOut').innerHTML = errorHTML(err.message); }
});

/* ---------------- completed videos ---------------- */
async function loadVideos() {
  $('videosOut').innerHTML = loadingHTML('Loading videos…');
  let videos;
  try {
    const data = await api('/api/videos');
    videos = Array.isArray(data) ? data : (data.videos || []);
  } catch (e) { $('videosOut').innerHTML = errorHTML(e.message); return; }
  $('videosOut').innerHTML = videos.length
    ? videos.map((v) => `<div class="item"><strong>${esc(v.topic || 'Untitled video')}</strong>
        <div class="meta">${v.width && v.height ? `${v.width}x${v.height} · ` : ''}${v.durationSec ? `${v.durationSec}s · ` : ''}${esc(v.format || '')}${v.renderedAt ? ` · ${new Date(v.renderedAt).toLocaleString()}` : ''}</div>
        <video controls src="${esc(v.url)}"${v.format === '16:9' ? ' class="wide"' : ''}></video>
        <div class="row" style="margin:14px 0 0">
          <a href="${esc(v.url)}" download><button class="primary small">${icon('download')}Download ${esc(String(v.url).split('.').pop().toUpperCase())}</button></a>
        </div></div>`).join('')
    : emptyHTML('film-reel', 'No rendered videos yet. Quick Generate builds one end to end.', 'Quick Generate', 'quick');
}

/* ---------------- SEO + publishing (shared) ---------------- */
const PLATFORMS = [
  { id: 'youtube', label: 'YouTube', icon: 'youtube' },
  { id: 'instagram', label: 'Instagram', icon: 'instagram-new' },
  { id: 'facebook', label: 'Facebook', icon: 'facebook-new' },
];
const platformMeta = (id) => PLATFORMS.find((p) => p.id === String(id || '').toLowerCase())
  || { id: String(id || '').toLowerCase(), label: id || 'Platform', icon: 'share' };
let manualSeo = [];
function seoOf(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.seo)) return data.seo;
  if (data && data.project && Array.isArray(data.project.seo)) return data.project.seo;
  if (data && Array.isArray(data.result)) return data.result;
  return [];
}
const listToText = (v) => (Array.isArray(v) ? v.join(', ') : String(v || ''));
const textToList = (v) => String(v || '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
function seoCardsHTML(seo, prefix, readonly = false) {
  const ro = readonly ? 'readonly' : '';
  const social = socialStatus();
  return seo.map((entry, i) => {
    const meta = platformMeta(entry.platform);
    const connected = social[meta.id];
    return `<div class="glass item seo-card" data-platform="${esc(meta.id)}">
      <div class="seo-head">${icon(meta.icon)}<h3>${esc(meta.label)}</h3>
        <span class="dot ${connected ? 'on' : 'off'}"></span>
        <span class="meta" style="margin:0">${connected ? 'Connected' : 'Not connected — add tokens in Settings'}</span>
        <span class="spacer"></span>
        <button class="primary small publish-now" data-prefix="${prefix}" data-idx="${i}" data-platform="${esc(meta.id)}">
          ${icon('upload')}Publish now</button>
      </div>
      <label class="field"><span>Title</span>
        <input type="text" class="${prefix}-title" data-idx="${i}" value="${esc(entry.title || '')}" ${ro}></label>
      <label class="field" style="margin-top:12px"><span>Description / caption</span>
        <textarea class="${prefix}-description" data-idx="${i}" ${ro}>${esc(entry.description || entry.caption || '')}</textarea></label>
      <div class="grid-2" style="margin-top:12px">
        <label class="field"><span>Tags (comma separated)</span>
          <input type="text" class="${prefix}-tags" data-idx="${i}" value="${esc(listToText(entry.tags))}" ${ro}></label>
        <label class="field"><span>Hashtags (comma separated)</span>
          <input type="text" class="${prefix}-hashtags" data-idx="${i}" value="${esc(listToText(entry.hashtags))}" ${ro}></label>
      </div>
      <div class="publish-result" id="${prefix}-result-${i}"></div>
    </div>`;
  }).join('');
}
function collectSeo(seo, prefix) {
  const val = (cls, i, fallback) => {
    const field = document.querySelector(`.${prefix}-${cls}[data-idx="${i}"]`);
    return field ? field.value : fallback;
  };
  return seo.map((entry, i) => ({
    ...entry,
    platform: platformMeta(entry.platform).id,
    title: val('title', i, entry.title),
    description: val('description', i, entry.description),
    tags: textToList(val('tags', i, listToText(entry.tags))),
    hashtags: textToList(val('hashtags', i, listToText(entry.hashtags))),
  }));
}
async function publishEntry(projectId, entry, videoUrl, resultEl, btn) {
  const meta = platformMeta(entry.platform);
  if (!socialStatus()[meta.id]) {
    toast(`${meta.label} is not connected. Add your token in Settings, or use the manual package.`, 'error');
    gotoSection('settings');
    return;
  }
  if (!confirm(`Publish this video to ${meta.label} now?\n\nTitle: ${entry.title || '(untitled)'}\n\nThis posts publicly to your connected account.`)) return;
  if (resultEl) { resultEl.className = 'publish-result'; resultEl.textContent = `Publishing to ${meta.label}…`; }
  try {
    const data = await withBusy(btn, () => api(`/api/projects/${projectId}/publish/${meta.id}`, {
      method: 'POST',
      body: {
        title: entry.title, description: entry.description,
        tags: entry.tags, hashtags: entry.hashtags,
        videoUrl: videoUrl || undefined, confirm: true,
      },
    }));
    if (data && data.error) throw new Error(data.error);
    const url = data && data.url;
    if (resultEl) {
      resultEl.className = 'publish-result ok';
      resultEl.innerHTML = `Published to ${esc(meta.label)}.${url
        ? ` <a href="${esc(url)}" target="_blank" rel="noopener">View post</a>` : ''}`;
    }
    toast(`Published to ${meta.label}.`, 'success');
  } catch (e) {
    if (resultEl) {
      resultEl.className = 'publish-result bad';
      resultEl.textContent = `${meta.label} publishing failed: ${e.message} You can still download the MP4 and post manually with the package below.`;
    }
    toast(e.message, 'error');
  }
}
function bindPublishButtons(getSeo, prefix, getProjectId, getVideoUrl) {
  document.querySelectorAll(`.publish-now[data-prefix="${prefix}"]`).forEach((btn) =>
    btn.addEventListener('click', () => {
      const seo = collectSeo(getSeo(), prefix);
      const entry = seo[Number(btn.dataset.idx)];
      publishEntry(getProjectId(), entry, getVideoUrl(), $(`${prefix}-result-${btn.dataset.idx}`), btn);
    }));
}
function renderPublishStatus() {
  const social = socialStatus();
  $('publishStatus').innerHTML = `<div class="item"><strong>Channel connections</strong>
    <div class="row" style="margin:12px 0 0">
      ${PLATFORMS.map((p) => `<span class="provider-badge">${icon(p.icon)}${p.label}
        <span class="dot ${social[p.id] ? 'on' : 'off'}"></span>${social[p.id] ? 'Connected' : 'Not connected'}</span>`).join('')}
      <button class="small ghost" data-goto="settings">${icon('settings')}Manage in Settings</button>
    </div></div>`;
}
let manualVideoUrl = '';
async function generateManualSeo(useTemplate, btn) {
  $('seoOut').innerHTML = loadingHTML(useTemplate ? 'Building template SEO…' : 'Writing SEO with AI for every platform…');
  try {
    const data = await withBusy(btn, () =>
      api(`/api/projects/${currentProjectId}/seo`, {
        method: 'POST', body: useTemplate ? { useTemplate: true } : { ai: true },
      }));
    manualSeo = seoOf(data);
    const meta = data.seoMeta || (data.project && data.project.seoMeta) || null;
    const project = data.project || {};
    manualVideoUrl = (project.render && project.render.url) || manualVideoUrl;
    const badge = meta && meta.source
      ? `<p style="margin:0 0 14px">${sourceBadgeHTML(meta, 'SEO')}</p>`
        + (meta.aiError && meta.source !== 'template-fallback'
          ? `<div class="callout info" style="margin-bottom:14px">${icon('light-on')}<span>${esc(meta.aiError)}</span></div>` : '')
      : '';
    $('seoOut').innerHTML = badge + (manualSeo.length
      ? seoCardsHTML(manualSeo, 'mseo')
      : emptyHTML('target', 'No SEO returned. Render the video first, then generate SEO.'));
    bindPublishButtons(() => manualSeo, 'mseo', () => currentProjectId, () => manualVideoUrl);
    if (manualSeo.length) {
      toast(meta && meta.source === 'template' ? 'Template SEO ready (not AI).' : 'AI SEO generated. Edit anything, then publish.',
        meta && meta.source === 'template' ? 'info' : 'success');
    }
  } catch (err) {
    if (err.data && err.data.aiError) {
      $('seoOut').innerHTML = aiErrorBannerHTML(err.data.aiError, 'seoRetryAiBtn', 'seoUseTemplateBtn');
      $('seoRetryAiBtn').addEventListener('click', (e) => generateManualSeo(false, e.currentTarget));
      $('seoUseTemplateBtn').addEventListener('click', (e) => generateManualSeo(true, e.currentTarget));
    } else $('seoOut').innerHTML = errorHTML(err.message);
  }
}
$('genSeoBtn').addEventListener('click', (e) => {
  if (!needProject()) return;
  generateManualSeo(false, e.currentTarget);
});
$('saveSeoBtn').addEventListener('click', async (e) => {
  if (!needProject()) return;
  if (!manualSeo.length) { toast('Generate SEO first.', 'error'); return; }
  try {
    const data = await withBusy(e.currentTarget, () => api(`/api/projects/${currentProjectId}/seo`, {
      method: 'PUT', body: { seo: collectSeo(manualSeo, 'mseo') },
    }));
    manualSeo = seoOf(data).length ? seoOf(data) : collectSeo(manualSeo, 'mseo');
    $('seoOut').innerHTML = seoCardsHTML(manualSeo, 'mseo');
    bindPublishButtons(() => manualSeo, 'mseo', () => currentProjectId, () => manualVideoUrl);
    toast('SEO saved.', 'success');
  } catch (err) { toast(err.message, 'error'); }
});
function downloadTextFile(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function renderPackages(pkgs) {
  $('publishOut').innerHTML = pkgs.length ? pkgs.map((pkg, i) => {
    const meta = platformMeta(pkg.platform);
    return `<div class="item"><div class="seo-head" style="margin-bottom:8px">${icon(meta.icon)}
      <h3>${esc(meta.label)}</h3><span class="tag">${esc(pkg.status || 'draft')}</span></div>
      <div><strong>Title:</strong> ${esc(pkg.title || '')}</div>
      <pre>${esc(pkg.caption || pkg.description || '')}</pre>
      ${pkg.hashtags ? `<div class="meta">${esc(listToText(pkg.hashtags))}</div>` : ''}
      ${pkg.instructions ? `<div class="meta">${esc(pkg.instructions)}</div>` : ''}
      <div class="row" style="margin:14px 0 0">
        <button class="small approve-pub" data-platform="${esc(pkg.platform)}">${icon('checkmark')}Approve for posting</button>
        <button class="small download-pkg" data-idx="${i}">${icon('download')}Download package (.txt)</button>
      </div></div>`;
  }).join('')
    : emptyHTML('share', 'No packages yet. Prepare them above, then download the MP4 and post from each app.');
  document.querySelectorAll('.approve-pub').forEach((b) => b.addEventListener('click', async () => {
    try {
      const updated = await withBusy(b, () => api(`/api/projects/${currentProjectId}/publishing/approve`, {
        method: 'POST', body: { platform: b.dataset.platform },
      }));
      renderPackages(Array.isArray(updated) ? updated : (updated.publishing || []));
      toast(`${platformMeta(b.dataset.platform).label} package approved — download the MP4 and post from the app.`, 'success');
    } catch (e) { toast(e.message, 'error'); }
  }));
  document.querySelectorAll('.download-pkg').forEach((b) => b.addEventListener('click', () => {
    const pkg = pkgs[Number(b.dataset.idx)];
    downloadTextFile(`${platformMeta(pkg.platform).id}-package.txt`,
      `Platform: ${pkg.platform}\nTitle: ${pkg.title || ''}\n\n${pkg.caption || pkg.description || ''}\n\nHashtags: ${listToText(pkg.hashtags)}\nTags: ${listToText(pkg.tags)}\n\n${pkg.instructions || ''}\n`);
    toast('Package downloaded.', 'success');
  }));
}
$('genPublishBtn').addEventListener('click', async (e) => {
  if (!needProject()) return;
  $('publishOut').innerHTML = loadingHTML('Preparing publishing packages…');
  try {
    const data = await withBusy(e.currentTarget, () =>
      api(`/api/projects/${currentProjectId}/publishing`, { method: 'POST', body: {} }));
    renderPackages(Array.isArray(data) ? data : (data.publishing || []));
    toast('Manual packages ready.', 'success');
  } catch (err) { $('publishOut').innerHTML = errorHTML(err.message); }
});

/* ---------------- quick generate pipeline ---------------- */
const Q_STAGES = [
  { id: 'topic', label: 'Topic', icon: 'idea', working: 'Sharpening your idea into a strong topic…' },
  { id: 'script', label: 'Script', icon: 'document', working: 'Writing the script — hook, escalation, twist…' },
  { id: 'scenes', label: 'Scenes', icon: 'clapperboard', working: 'Planning scenes, visuals and on-screen text…' },
  { id: 'voiceover', label: 'Voiceover', icon: 'microphone', working: 'Recording the narration…' },
  { id: 'render', label: 'Render', icon: 'film-reel', working: 'Rendering your MP4…' },
  { id: 'seo', label: 'SEO', icon: 'target', working: 'Writing titles, descriptions and hashtags per platform…' },
];
let q = null; // active quick run
let qRunSeq = 0;
let qFormat = '9:16';
document.querySelectorAll('#qFormat button').forEach((btn) => btn.addEventListener('click', () => {
  qFormat = btn.dataset.value;
  document.querySelectorAll('#qFormat button').forEach((b) => b.classList.toggle('active', b === btn));
}));

function renderStepper() {
  $('qStepper').innerHTML = Q_STAGES.map((stage) => {
    const state = q.states[stage.id] || 'pending';
    const stateLabel = { pending: '', running: 'Running…', review: 'Your review', done: 'Done', skipped: 'Skipped', error: 'Needs attention' }[state];
    return `<div class="step ${state}"><div class="step-badge">${icon(stage.icon)}</div>
      <div class="step-label">${stage.label}</div><div class="step-state">${stateLabel}</div></div>`;
  }).join('');
}
function qProjectField(field) {
  return q.project ? q.project[field] : undefined;
}
function mergeQProject(project) {
  if (project && typeof project === 'object') q.project = { ...(q.project || {}), ...project };
  const render = renderOf(q.project);
  if (render && render.url) q.videoUrl = render.url;
  const seo = seoOf(q.project);
  if (seo.length) q.seo = seo;
}

$('qStartBtn').addEventListener('click', async (e) => {
  const prompt = $('qPrompt').value.trim();
  if (!prompt) { toast('Describe the video you want to generate first.', 'error'); $('qPrompt').focus(); return; }
  if (!store.get(LS.llmKey) && !serverKeyConfigured) {
    toast('No API key yet — add one in Settings for full AI generation (template mode may still run).', 'error');
  }
  const runId = ++qRunSeq;
  try {
    const project = await withBusy(e.currentTarget, () => createProject({
      prompt,
      mode: $('qMode').value,
      language: $('qLanguage').value,
      durationSec: Number($('qDuration').value),
      format: qFormat,
      voice: $('qVoice').value,
      tone: $('qTone').value,
      creativity: Number($('qCreativity').value),
      sceneCount: Number($('qSceneCount').value) || 8,
      subtitleStyle: $('qSubtitleStyle').value,
      renderEngine: $('qRenderEngine').value,
      aiImages: $('qAiImages').checked,
      templateId: selectedTemplateId,
      renderer: $('qRenderer') ? $('qRenderer').value : 'auto',
      quality: $('qQuality') ? $('qQuality').value : 'auto',
    }));
    if (runId !== qRunSeq) return;
    q = {
      runId, project, projectId: project.id, templateId: selectedTemplateId,
      auto: $('qAutoApprove').checked,
      states: {}, seo: [], videoUrl: '', scriptSections: [], scenes: [],
    };
    mergeQProject(project);
    $('qRun').hidden = false;
    $('qFinal').innerHTML = '';
    renderStepper();
    $('qRun').scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('Project created — running the pipeline.', 'success');
    runStage(0);
  } catch (err) { toast(err.message, 'error'); }
});


/**
 * Quick Generate render stage. Uses the server pipeline when FFmpeg is
 * available; on serverless hosts (no FFmpeg) it renders in the browser
 * automatically instead of dead-ending at Retry/Skip.
 * Returns pipeline-shaped data, or null when the run was superseded or
 * an error panel was already shown.
 */
async function runRenderStage(index, runId) {
  const stage = Q_STAGES[index];
  const qEngine = () => ($('qRenderEngine') ? $('qRenderEngine').value : 'auto');
  const browserFallback = async (projectHint) => {
    $('qStagePanel').innerHTML = `<div class="glass review-card">
      <div class="review-head">${icon(stage.icon)}<h2>${stage.label}</h2><span class="tag">Stage ${index + 1} of ${Q_STAGES.length}</span></div>
      <div id="qBrowserRender"></div></div>`;
    const render = await browserRenderAndUpload(q.projectId, {
      format: qFormat,
      subtitleStyle: $('qSubtitleStyle').value,
      container: $('qBrowserRender'),
      project: projectHint,
      engine: qEngine() === 'template' ? 'template' : 'toon',
      templateId: q.templateId || selectedTemplateId,
      renderer: $('qRenderer') ? $('qRenderer').value : 'auto',
      quality: $('qQuality') ? $('qQuality').value : 'auto',
    });
    const fresh = await api(`/api/projects/${q.projectId}`).catch(() => null);
    return { stage: 'render', status: 'done', result: render, project: (fresh && (fresh.project || fresh)) || q.project };
  };
  try {
    await maybeGenerateSceneImages(q.projectId, $('qAiImages') && $('qAiImages').checked);
    const engines = await checkServerEngines();
    const serverCan = qEngine() === 'template' ? engines.ffmpeg
      : qEngine() === 'toon' ? engines.toon
      : (engines.toon || engines.ffmpeg);
    if (!serverCan) {
      // Proactive path: no server FFmpeg on this host. Make sure scenes
      // exist (user may have skipped the scenes stage), then render here.
      let proj = q.project;
      if (!proj || !proj.scenes || !proj.scenes.length) {
        const fetched = await api(`/api/projects/${q.projectId}`).catch(() => null);
        proj = (fetched && (fetched.project || fetched)) || proj;
      }
      if (!proj || !proj.scenes || !proj.scenes.length) {
        const scenesData = await api(`/api/projects/${q.projectId}/pipeline/scenes`, { method: 'POST', body: {} });
        if (scenesData && scenesData.project) { mergeQProject(scenesData.project); proj = q.project; }
      }
      if (!q || q.runId !== runId) return null;
      return await browserFallback(proj);
    }
    const data = await api(`/api/projects/${q.projectId}/pipeline/render`, {
      method: 'POST',
      body: {
        renderEngine: qEngine(),
        templateId: q.templateId || selectedTemplateId,
        renderer: $('qRenderer') ? $('qRenderer').value : 'auto',
        quality: $('qQuality') ? $('qQuality').value : 'auto',
      },
    });
    if (data && data.status === 'error'
      && (data.code === 'FFMPEG_MISSING' || data.code === 'TOON_UNAVAILABLE'
        || /ffmpeg not available|spawn ffmpeg ENOENT/i.test(data.error || ''))) {
      if (data.code === 'TOON_UNAVAILABLE') serverToonAvailable = false;
      else serverFfmpegAvailable = false;
      if (!q || q.runId !== runId) return null;
      return await browserFallback(data.project || q.project);
    }
    return data;
  } catch (err) {
    if (!q || q.runId !== runId) return null;
    const errCode = err.code || (err.data && err.data.code);
    if (isFfmpegMissing(err) || errCode === 'TOON_UNAVAILABLE') {
      if (errCode === 'TOON_UNAVAILABLE') serverToonAvailable = false;
      else serverFfmpegAvailable = false;
      try { return await browserFallback(q.project); } catch (fallbackErr) {
        if (!q || q.runId !== runId) return null;
        showStageError(index, fallbackErr.message);
        return null;
      }
    }
    showStageError(index, err.message);
    return null;
  }
}

async function runStage(index, opts = {}) {
  const stage = Q_STAGES[index];
  const runId = q.runId;
  q.index = index;
  q.states[stage.id] = 'running';
  renderStepper();
  $('qStagePanel').innerHTML = `<div class="glass review-card">
    <div class="review-head">${icon(stage.icon)}<h2>${stage.label}</h2><span class="tag">Stage ${index + 1} of ${Q_STAGES.length}</span></div>
    <div class="loading" style="padding:18px 0 6px"><span class="spinner large"></span><span>${esc(stage.working)}</span></div>
  </div>`;
  let data;
  try {
    if (stage.id === 'render') {
      data = await runRenderStage(index, runId);
      if (!data) return; // superseded run or error already shown
    } else {
      data = await api(`/api/projects/${q.projectId}/pipeline/${stage.id}`, {
        method: 'POST',
        body: {
          templateId: q.templateId || selectedTemplateId,
          ...(stage.id === 'voiceover' ? { voice: $('qVoice').value } : {}),
          ...(opts.useTemplate ? { useTemplate: true } : { ai: true }),
        },
      });
    }
  } catch (err) {
    if (!q || q.runId !== runId) return;
    if (err.data && (err.data.status || err.data.project)) data = err.data;
    else { showStageError(index, err.message); return; }
  }
  if (!q || q.runId !== runId) return;
  mergeQProject(data.project);
  if (data.result && stage.id === 'seo') { const s = seoOf(data.result); if (s.length) q.seo = s; }
  const status = data.status || 'done';
  if (status === 'error') { showStageError(index, data.error || `${stage.label} stage failed.`, data); return; }
  if (q.auto) {
    q.states[stage.id] = status === 'skipped' ? 'skipped' : 'done';
    renderStepper();
    if (status === 'skipped') toast(`${stage.label} skipped${data.error ? `: ${data.error}` : ''}.`, 'info');
    advance(index);
    return;
  }
  q.states[stage.id] = 'review';
  renderStepper();
  showStageReview(index, status, data);
}
function advance(index) {
  if (index + 1 < Q_STAGES.length) runStage(index + 1);
  else showFinal();
}
function showStageError(index, message, data = {}) {
  const stage = Q_STAGES[index];
  q.states[stage.id] = 'error';
  renderStepper();
  const aiFailed = Boolean(data.aiError || data.canUseTemplate);
  $('qStagePanel').innerHTML = `<div class="glass review-card error-box">
    <div class="review-head">${icon(stage.icon)}<h2>${stage.label} hit a problem</h2><span class="tag red">Error</span></div>
    <p class="err-msg">${esc(aiFailed ? data.aiError : message)}</p>
    <p class="hint" style="margin-bottom:0">${aiFailed
      ? 'Your API key is configured but the AI call failed, so nothing was generated with AI — and no template was substituted silently. Check the key/model in Settings (use Test key), retry with AI, or explicitly continue with the offline template.'
      : `Retry the stage, or skip it and continue with the rest of the pipeline.
    ${stage.id === 'voiceover' ? 'Skipping voiceover renders a silent video — add a Gemini/OpenAI TTS key in Settings to enable narration.' : ''}`}</p>
    <div class="review-actions">
      <button class="primary" id="qRetryBtn">${icon('refresh')}${aiFailed ? 'Retry with AI' : `Retry ${stage.label}`}</button>
      ${aiFailed ? '<button id="qUseTemplateBtn">Use template instead</button>' : ''}
      <button id="qSkipBtn">Skip this stage</button>
      <button class="ghost" data-goto="settings">${icon('settings')}Open Settings</button>
    </div></div>`;
  $('qRetryBtn').addEventListener('click', () => runStage(index));
  const templateBtn = $('qUseTemplateBtn');
  if (templateBtn) templateBtn.addEventListener('click', () => runStage(index, { useTemplate: true }));
  $('qSkipBtn').addEventListener('click', () => {
    q.states[stage.id] = 'skipped';
    renderStepper();
    advance(index);
  });
}

function stageReviewBody(stage, status, data) {
  const result = data.result || {};
  if (status === 'skipped') {
    return `<div class="callout info">${icon('light-on')}<span>This stage was skipped${data.error ? `: ${esc(data.error)}` : ''}.
      ${stage.id === 'voiceover' ? 'The video will render without narration. Add a Gemini or OpenAI TTS key in Settings, then regenerate this stage.' : 'You can continue, or regenerate to try again.'}</span></div>`;
  }
  if (stage.id === 'topic') {
    const topic = result.topic || result.title || qProjectField('topic') || qProjectField('prompt') || '';
    const angle = result.angle || result.description || qProjectField('angle') || '';
    return `<p style="margin:0 0 14px">${sourceBadgeHTML(result, 'topic')}</p>
      ${result.aiError ? `<div class="callout info" style="margin-bottom:14px">${icon('light-on')}<span>${esc(result.aiError)}</span></div>` : ''}
      <label class="field"><span>Topic title</span>
        <input type="text" id="qTopicTitle" value="${esc(topic)}" readonly></label>
      ${angle ? `<p class="hint" style="margin-top:14px">${esc(angle)}</p>` : ''}`;
  }
  if (stage.id === 'script') {
    const scriptMeta = result.sections ? result : (qProjectField('script') || result);
    q.scriptSections = scriptSectionsOf(scriptMeta);
    if (!q.scriptSections.length) return emptyHTML('document', 'The script stage returned no sections. Regenerate to try again.');
    return `<p style="margin:0 0 14px">${sourceBadgeHTML(scriptMeta, 'script')}</p>`
      + (scriptMeta.aiError && scriptMeta.source !== 'template-fallback'
        ? `<div class="callout info" style="margin-bottom:14px">${icon('light-on')}<span>${esc(scriptMeta.aiError)}</span></div>` : '')
      + q.scriptSections.map((s, i) => `
      <div class="item" style="margin-bottom:12px">
        <span class="tag">${esc(s.beat || `part ${i + 1}`)}</span>${s.emotion ? `<span class="tag">[${esc(s.emotion)}]</span>` : ''}
        <textarea class="qscript-text" data-idx="${i}" style="margin-top:10px" readonly>${esc(s.text || '')}</textarea>
      </div>`).join('');
  }
  if (stage.id === 'scenes') {
    q.scenes = scenesOf(result).length ? scenesOf(result) : (qProjectField('scenes') || []);
    if (!q.scenes.length) return emptyHTML('clapperboard', 'The scenes stage returned no scenes. Regenerate to try again.');
    return sceneFieldsHTML(q.scenes, 'qscene', true);
  }
  if (stage.id === 'voiceover') {
    const v = voiceoverOf(result) || voiceoverOf(q.project);
    return `${voiceoverHTML(v)}
      <label class="field" style="margin-top:16px;max-width:320px"><span>Voice for regeneration</span>
        <select id="qReviewVoice"></select></label>`;
  }
  if (stage.id === 'render') {
    const r = renderOf(result) || renderOf(q.project);
    if (r && r.url) q.videoUrl = r.url;
    return renderHTML(r);
  }
  if (stage.id === 'seo') {
    if (!q.seo.length) q.seo = seoOf(result);
    if (!q.seo.length) return emptyHTML('target', 'The SEO stage returned nothing. Regenerate to try again.');
    const seoMeta = qProjectField('seoMeta');
    return (seoMeta && seoMeta.source ? `<p style="margin:0 0 14px">${sourceBadgeHTML(seoMeta, 'SEO')}</p>`
      + (seoMeta.aiError && seoMeta.source !== 'template-fallback'
        ? `<div class="callout info" style="margin-bottom:14px">${icon('light-on')}<span>${esc(seoMeta.aiError)}</span></div>` : '') : '')
      + seoCardsHTML(q.seo, 'qseo', true);
  }
  return `<pre>${esc(JSON.stringify(result, null, 2))}</pre>`;
}

function showStageReview(index, status, data) {
  const stage = Q_STAGES[index];
  const isLast = index === Q_STAGES.length - 1;
  $('qStagePanel').innerHTML = `<div class="glass review-card">
    <div class="review-head">${icon(stage.icon)}<h2>Review: ${stage.label}</h2>
      <span class="tag ${status === 'skipped' ? 'amber' : 'green'}">${status === 'skipped' ? 'Skipped' : 'Ready'}</span>
      <span class="tag">Stage ${index + 1} of ${Q_STAGES.length}</span>
      ${templateById(q.templateId || selectedTemplateId)
        ? `<span class="tag">${esc(templateById(q.templateId || selectedTemplateId).name)} template</span>` : ''}</div>
    <p class="hint">Approve to continue, edit the fields inline, or regenerate just this stage.</p>
    <div id="qReviewBody">${stageReviewBody(stage, status, data)}</div>
    <div class="review-actions">
      <button class="primary" id="qApproveBtn">${icon('checkmark')}${isLast ? 'Approve and finish' : 'Approve and continue'}</button>
      <button id="qEditBtn">${icon('edit')}Edit</button>
      <button id="qRegenBtn">${icon('refresh')}Regenerate stage</button>
    </div></div>`;
  if (stage.id === 'voiceover' && $('qReviewVoice')) {
    $('qReviewVoice').innerHTML = VOICE_GROUPS.map(([label, voices]) =>
      `<optgroup label="${esc(label)}">${voices.map((v) => `<option>${esc(v)}</option>`).join('')}</optgroup>`).join('');
    $('qReviewVoice').value = $('qVoice').value;
    $('qReviewVoice').addEventListener('change', (e) => { $('qVoice').value = e.target.value; });
  }
  if (stage.id === 'seo') bindPublishButtons(() => q.seo, 'qseo', () => q.projectId, () => q.videoUrl);
  $('qEditBtn').addEventListener('click', () => {
    const fields = document.querySelectorAll('#qReviewBody textarea[readonly], #qReviewBody input[readonly], #qReviewBody select[disabled]');
    fields.forEach((f) => { f.removeAttribute('readonly'); f.removeAttribute('disabled'); });
    if (fields.length) { fields[0].focus(); toast('Editing enabled — Approve saves your changes.', 'info'); }
    else toast('Nothing editable in this stage — regenerate to change it.', 'info');
  });
  $('qRegenBtn').addEventListener('click', () => runStage(index));
  $('qApproveBtn').addEventListener('click', async (e) => {
    try {
      await withBusy(e.currentTarget, () => saveStageEdits(stage.id));
      q.states[stage.id] = status === 'skipped' ? 'skipped' : 'done';
      renderStepper();
      advance(index);
    } catch (err) { toast(`Could not save edits: ${err.message}`, 'error'); }
  });
}

async function saveStageEdits(stageId) {
  if (stageId === 'topic') {
    const field = $('qTopicTitle');
    const topic = field ? field.value.trim() : '';
    if (topic && topic !== qProjectField('topic')) {
      try {
        const updated = await api(`/api/projects/${q.projectId}`, { method: 'PUT', body: { topic } });
        mergeQProject(updated.project || updated);
      } catch {
        if (q.project) q.project.topic = topic;
        toast('Topic edit kept for this session; the server does not accept topic edits yet.', 'info');
      }
    }
  } else if (stageId === 'script' && q.scriptSections.length) {
    const sections = q.scriptSections.map((s, i) => {
      const field = document.querySelector(`.qscript-text[data-idx="${i}"]`);
      return { ...s, text: field ? field.value : s.text };
    });
    const saved = await api(`/api/projects/${q.projectId}/script`, { method: 'PUT', body: { sections } });
    q.scriptSections = scriptSectionsOf(saved.script || saved).length
      ? scriptSectionsOf(saved.script || saved) : sections;
  } else if (stageId === 'scenes' && q.scenes.length) {
    const scenes = collectScenes(q.scenes, 'qscene');
    const saved = await api(`/api/projects/${q.projectId}/scenes`, { method: 'PUT', body: { scenes } });
    q.scenes = scenesOf(saved).length ? scenesOf(saved) : scenes;
  } else if (stageId === 'seo' && q.seo.length) {
    const seo = collectSeo(q.seo, 'qseo');
    const saved = await api(`/api/projects/${q.projectId}/seo`, { method: 'PUT', body: { seo } });
    q.seo = seoOf(saved).length ? seoOf(saved) : seo;
  }
}

function showFinal() {
  $('qStagePanel').innerHTML = '';
  renderStepper();
  const title = qProjectField('topic') || qProjectField('prompt') || 'Your video';
  $('qFinal').innerHTML = `<div class="glass review-card" style="margin-top:6px">
    <div class="review-head">${icon('trophy')}<h2>Your video is ready</h2><span class="tag green">Pipeline complete</span></div>
    <p class="hint">${esc(title)}${templateById(q.templateId || selectedTemplateId)
      ? ` · ${esc(templateById(q.templateId || selectedTemplateId).name)} template` : ''}${(q.project && q.project.render && q.project.render.engine)
      ? ` · Rendered with ${esc(engineLabel(q.project.render.engine))}` : ''}${(q.project && q.project.render && q.project.render.quality)
      ? ` · ${esc(qualityLabel(q.project.render.quality))}` : ''}</p>
    <div class="final-layout">
      <div>
        ${q.videoUrl
          ? `<video controls src="${esc(q.videoUrl)}"></video>
             <div class="row" style="margin:16px 0 0">
               <a href="${esc(q.videoUrl)}" download><button class="primary">${icon('download')}Download ${esc(String(q.videoUrl).split('.').pop().toUpperCase())}</button></a>
             </div>`
          : emptyHTML('film-reel', 'No rendered video in this run (render stage skipped or failed). Open the Editor to render manually.', 'Video Editor', 'editor')}
        <div class="row" style="margin-top:16px">
          <button id="qOpenManualBtn">${icon('layers')}Refine in manual studio</button>
          <button id="qAgainBtn">${icon('sparkles')}Create another</button>
        </div>
      </div>
      <div>
        <h3 style="margin-bottom:12px">SEO and publishing</h3>
        ${q.seo.length ? seoCardsHTML(q.seo, 'qfinalseo')
          : emptyHTML('target', 'No SEO in this run. Generate it from the Publishing page.', 'Publishing', 'publishing')}
        ${q.seo.length ? `<button id="qSaveFinalSeoBtn">${icon('checkmark')}Save SEO edits</button>` : ''}
      </div>
    </div></div>`;
  if (q.seo.length) bindPublishButtons(() => q.seo, 'qfinalseo', () => q.projectId, () => q.videoUrl);
  const saveBtn = $('qSaveFinalSeoBtn');
  if (saveBtn) saveBtn.addEventListener('click', async (e) => {
    try {
      const seo = collectSeo(q.seo, 'qfinalseo');
      const saved = await withBusy(e.currentTarget, () =>
        api(`/api/projects/${q.projectId}/seo`, { method: 'PUT', body: { seo } }));
      q.seo = seoOf(saved).length ? seoOf(saved) : seo;
      toast('SEO saved.', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });
  $('qOpenManualBtn').addEventListener('click', async () => {
    currentProjectId = q.projectId;
    await refreshProjects(currentProjectId).catch(() => {});
    gotoSection('publishing');
  });
  $('qAgainBtn').addEventListener('click', () => {
    $('qRun').hidden = true;
    $('qPrompt').value = '';
    $('quickForm').scrollIntoView({ behavior: 'smooth' });
    $('qPrompt').focus();
  });
  $('qFinal').scrollIntoView({ behavior: 'smooth', block: 'start' });
  toast('Pipeline complete — your video is ready to publish.', 'success');
  refreshProjects(q.projectId).catch(() => {});
}

/* ---------------- init ---------------- */
(async () => {
  fillOptionSelects();
  bindRange('qDuration', 'qDurationOut', (v) => `${v}s`);
  bindRange('qCreativity', 'qCreativityOut');
  bindRange('scriptCreativity', 'scriptCreativityOut');
  bindRange('setCreativity', 'setCreativityOut');
  updateKeyIndicator();
  renderKeyStatuses();
  loadVideoTemplates().catch(() => {
    if ($('qTemplateGrid')) $('qTemplateGrid').innerHTML = '<p class="hint">Templates could not be loaded — Quick Generate still works with manual options.</p>';
  });
  updateRendererNotes().catch(() => {});
  await loadProviders();
  renderKeyStatuses();
  try {
    const health = await api('/api/health');
    if (typeof health.serverKeyConfigured === 'boolean') serverKeyConfigured = health.serverKeyConfigured;
  } catch { /* health is best-effort */ }
  updateKeyIndicator();
  try {
    const s = await api('/api/settings');
    if (typeof s.serverKeyConfigured === 'boolean') serverKeyConfigured = s.serverKeyConfigured;
    if (s.language) { $('qLanguage').value = s.language; $('scriptLanguage').value = s.language; }
    if (s.format) {
      qFormat = s.format;
      document.querySelectorAll('#qFormat button').forEach((b) =>
        b.classList.toggle('active', b.dataset.value === qFormat));
      $('formatSelect').value = s.format;
    }
    if (s.voice) { $('qVoice').value = s.voice; $('voiceSelect').value = s.voice; }
    if (s.tone) { $('qTone').value = s.tone; $('scriptTone').value = s.tone; }
    if (s.creativity !== undefined) {
      $('qCreativity').value = s.creativity; $('qCreativityOut').textContent = s.creativity;
      $('scriptCreativity').value = s.creativity; $('scriptCreativityOut').textContent = s.creativity;
    }
    if (s.sceneCount) { $('qSceneCount').value = s.sceneCount; $('sceneCountInput').value = s.sceneCount; }
    if (s.subtitleStyle) { $('qSubtitleStyle').value = s.subtitleStyle; $('editorSubtitleStyle').value = s.subtitleStyle; }
    if (s.renderer) { if ($('qRenderer')) $('qRenderer').value = s.renderer; if ($('editorRenderer')) $('editorRenderer').value = s.renderer; }
    if (s.quality) { if ($('qQuality')) $('qQuality').value = s.quality; if ($('editorQuality')) $('editorQuality').value = s.quality; }
    if (s.templateId) {
      await loadVideoTemplates().catch(() => {});
      if (templateById(s.templateId)) selectTemplate(s.templateId, { applyToQuick: false });
    }
  } catch { /* defaults in the form are fine */ }
  updateKeyIndicator();
  try {
    const data = await api('/api/topics');
    const themes = data.themes || [];
    $('themeSelect').innerHTML = '<option value="">All themes</option>' +
      themes.map((t) => `<option>${esc(t)}</option>`).join('');
    await refreshProjects();
    await loadTopics(false);
  } catch (e) {
    $('themeSelect').innerHTML = '<option value="">All themes</option>';
    $('topicList').innerHTML = errorHTML(`Could not load topics: ${e.message}`);
  }
})();
