'use strict';
/* Fully Automated AI Video Production Studio — frontend logic */
const $ = (id) => document.getElementById(id);
let currentProjectId = '';

// ----- Bring Your Own Key (BYOK) -----
// The user's Gemini key lives ONLY in this browser's localStorage and is
// sent per-request in the x-gemini-api-key header. The server uses it for
// that request only and never stores it.
const BYOK_STORAGE_KEY = 'ai-video-studio.gemini-api-key';
function getUserKey() {
  try { return localStorage.getItem(BYOK_STORAGE_KEY) || ''; } catch { return ''; }
}
function setUserKey(key) {
  try {
    if (key) localStorage.setItem(BYOK_STORAGE_KEY, key);
    else localStorage.removeItem(BYOK_STORAGE_KEY);
  } catch { /* storage unavailable — key simply won't persist */ }
  updateKeyIndicator();
}
function updateKeyIndicator() {
  const el = $('keyStatusText');
  if (!el) return;
  el.textContent = getUserKey() ? 'Your API key saved ✓' : 'No API key — add yours';
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.style.display = 'block';
  setTimeout(() => { t.style.display = 'none'; }, 4200);
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const userKey = getUserKey();
  if (userKey) headers['x-gemini-api-key'] = userKey;
  const res = await fetch(path, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function needProject() {
  if (!currentProjectId) { toast('Create or select a project first (left sidebar).'); return false; }
  return true;
}

// ----- navigation -----
document.querySelectorAll('#nav button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#nav button').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $('section-' + btn.dataset.section).classList.add('active');
    const section = btn.dataset.section;
    if (section === 'dashboard') loadDashboard();
    if (section === 'videos') loadVideos();
    if (section === 'settings') loadSettings();
    if (section === 'editor' && currentProjectId) loadSubtitles();
  });
});

// ----- projects -----
async function refreshProjects(selectId) {
  const projects = await api('/api/projects');
  const sel = $('projectSelect');
  sel.innerHTML = '<option value="">— none —</option>' + projects.map((p) =>
    `<option value="${p.id}">${esc(p.topic.slice(0, 42))} (${esc(p.status)})</option>`).join('');
  if (selectId) { sel.value = selectId; currentProjectId = selectId; }
  else if (currentProjectId) sel.value = currentProjectId;
}
$('projectSelect').addEventListener('change', (e) => { currentProjectId = e.target.value; });

async function createProject(topic) {
  const mode = /workout|exercise|fitness|push/i.test(topic) ? 'fitness' : 'explainer';
  const language = /[ऀ-ॿ]/.test(topic) ? 'hi' : undefined;
  const project = await api('/api/projects', { method: 'POST', body: { topic, mode, language } });
  await refreshProjects(project.id);
  toast(`Project created: ${topic}`);
  return project;
}
$('newProjectBtn').addEventListener('click', async () => {
  const topic = prompt('Video topic (Hindi or English). Tip: include "workout" for fitness mode.');
  if (topic) { try { await createProject(topic); } catch (e) { toast(e.message); } }
});

// ----- 1. Dashboard -----
async function loadDashboard() {
  const d = await api('/api/dashboard');
  $('dashCards').innerHTML = `
    <div class="card"><div class="big">${d.totalProjects}</div><div class="label">Total projects</div></div>
    <div class="card"><div class="big">${d.completedVideos}</div><div class="label">Completed videos</div></div>
    <div class="card"><div class="big">${d.geminiConfigured ? 'ON' : 'OFF'}</div><div class="label">Gemini AI + voiceover${getUserKey() ? ' (your key)' : ''}</div></div>
    <div class="card"><div class="big">${Object.keys(d.byStatus).length}</div><div class="label">Pipeline stages active</div></div>`;
  $('recentProjects').innerHTML = d.recent.length
    ? d.recent.map((p) => `<div class="item"><strong>${esc(p.topic)}</strong>
        <div class="meta"><span class="tag">${esc(p.mode)}</span><span class="tag">${esc(p.status)}</span>
        ${p.sceneCount} scenes · voiceover: ${p.hasVoiceover ? 'yes' : 'no'}</div></div>`).join('')
    : '<p class="hint">No projects yet — start in Discover Topics.</p>';
}

// ----- 2. Discover Topics -----
async function loadTopics(ai) {
  const theme = $('themeSelect').value;
  const data = await api(`/api/topics?theme=${encodeURIComponent(theme)}${ai ? '&ai=1' : ''}`);
  if (data.aiError) toast('AI ideas unavailable, showing templates: ' + data.aiError);
  $('topicList').innerHTML = data.ideas.map((idea) => `
    <div class="item"><strong>${esc(idea.title)}</strong>
      <div class="meta"><span class="tag">${esc(idea.theme)}</span><span class="tag">${esc(idea.source)}</span></div>
      <button data-topic="${esc(idea.title)}" class="use-topic" style="margin-top:8px">Use this topic</button>
    </div>`).join('') || '<p class="hint">No ideas for this theme.</p>';
  document.querySelectorAll('.use-topic').forEach((b) => b.addEventListener('click', async () => {
    try { await createProject(b.dataset.topic); } catch (e) { toast(e.message); }
  }));
}
$('loadTopicsBtn').addEventListener('click', () => loadTopics(false).catch((e) => toast(e.message)));
$('aiTopicsBtn').addEventListener('click', () => loadTopics(true).catch((e) => toast(e.message)));

// ----- 3. Script Generator -----
let scriptSections = [];
function renderScript(script) {
  scriptSections = script.sections || [];
  $('scriptOut').innerHTML = `<p class="hint">Source: ${esc(script.source || 'template')} · ${esc(script.language)} · ${esc(script.mode)}</p>` +
    scriptSections.map((s, i) => `
      <div class="item"><span class="tag">${esc(s.beat)}</span><span class="tag">[${esc(s.emotion)}]</span>
        <textarea data-idx="${i}" class="script-text" style="margin-top:8px">${esc(s.text)}</textarea>
      </div>`).join('');
}
$('genScriptBtn').addEventListener('click', async () => {
  if (!needProject()) return;
  try { renderScript(await api(`/api/projects/${currentProjectId}/script`, { method: 'POST', body: {} })); }
  catch (e) { toast(e.message); }
});
$('saveScriptBtn').addEventListener('click', async () => {
  if (!needProject()) return;
  const sections = scriptSections.map((s, i) => ({
    ...s, text: document.querySelector(`.script-text[data-idx="${i}"]`).value,
  }));
  try {
    renderScript(await api(`/api/projects/${currentProjectId}/script`, { method: 'PUT', body: { sections } }));
    toast('Script saved.');
  } catch (e) { toast(e.message); }
});

// ----- 4. Scene Planner -----
$('planScenesBtn').addEventListener('click', async () => {
  if (!needProject()) return;
  try {
    const scenes = await api(`/api/projects/${currentProjectId}/scenes`, { method: 'POST', body: {} });
    $('scenesOut').innerHTML = scenes.map((s, i) => `
      <div class="item"><strong>Scene ${i + 1} · ${esc(s.beat)} · ${s.durationSec}s</strong>
        <div>🖼️ ${esc(s.visualPrompt)}</div>
        <div>🔤 On-screen: <strong>${esc(s.onScreenText)}</strong></div>
        <div class="meta">🎙️ ${esc(s.narration)}</div></div>`).join('');
    toast(`${scenes.length} scenes planned.`);
  } catch (e) { toast(e.message); }
});

// ----- 5. Video Generation -----
$('approveGenBtn').addEventListener('click', async () => {
  if (!needProject()) return;
  try {
    await api(`/api/projects/${currentProjectId}/generation/approve`, { method: 'POST', body: {} });
    toast('Generation approved for this project.');
  } catch (e) { toast(e.message); }
});
$('queueGenBtn').addEventListener('click', async () => {
  if (!needProject()) return;
  try {
    const gen = await api(`/api/projects/${currentProjectId}/generation`, { method: 'POST', body: {} });
    $('generationOut').innerHTML = `<p class="hint">${esc(gen.note)}</p>` +
      gen.queue.map((q, i) => `<div class="item"><strong>Scene ${i + 1}</strong> · ${q.durationSec}s · ${esc(q.status)}
        <pre>${esc(q.prompt)}</pre></div>`).join('');
  } catch (e) { toast(e.message); }
});

// ----- 6. Voiceover Studio -----
$('genVoiceBtn').addEventListener('click', async () => {
  if (!needProject()) return;
  $('voiceOut').innerHTML = '<p class="hint">Generating voiceover…</p>';
  try {
    const v = await api(`/api/projects/${currentProjectId}/voiceover`, {
      method: 'POST', body: { voice: $('voiceSelect').value },
    });
    $('voiceOut').innerHTML = `<div class="item">Voice: <strong>${esc(v.voice)}</strong> (${esc(v.language)}) ·
      ${v.requests} TTS request(s)<audio controls src="${esc(v.url)}"></audio></div>`;
  } catch (e) { $('voiceOut').innerHTML = ''; toast(e.message); }
});

// ----- 7. Video Editor -----
async function loadSubtitles() {
  const project = await api(`/api/projects/${currentProjectId}`);
  const subs = project.subtitles && project.subtitles.length
    ? project.subtitles
    : (project.scenes || []).map((s, i) => ({ index: i + 1, text: s.narration }));
  $('subsOut').innerHTML = subs.length
    ? subs.map((s, i) => `<div class="item"><strong>Subtitle ${i + 1}</strong>
        <textarea class="sub-text" data-idx="${i}" style="margin-top:8px">${esc(s.text)}</textarea></div>`).join('')
    : '<p class="hint">Plan scenes first — subtitles come from scene narration.</p>';
}
$('saveSubsBtn').addEventListener('click', async () => {
  if (!needProject()) return;
  const subtitles = [...document.querySelectorAll('.sub-text')].map((t, i) => ({ index: i + 1, text: t.value }));
  try {
    await api(`/api/projects/${currentProjectId}/subtitles`, { method: 'PUT', body: { subtitles } });
    toast('Subtitles saved.');
  } catch (e) { toast(e.message); }
});
$('renderBtn').addEventListener('click', async () => {
  if (!needProject()) return;
  $('renderOut').innerHTML = '<p class="hint">Rendering MP4 with FFmpeg…</p>';
  try {
    const r = await api(`/api/projects/${currentProjectId}/render`, {
      method: 'POST', body: { format: $('formatSelect').value },
    });
    $('renderOut').innerHTML = `<div class="item">✅ Rendered ${r.width}×${r.height} · ${r.durationSec}s
      <video controls src="${esc(r.url)}"></video>
      <div><a href="${esc(r.url)}" download>⬇️ Download MP4</a></div></div>`;
  } catch (e) { $('renderOut').innerHTML = ''; toast(e.message); }
});

// ----- 8. Completed Videos -----
async function loadVideos() {
  const videos = await api('/api/videos');
  $('videosOut').innerHTML = videos.length
    ? videos.map((v) => `<div class="item"><strong>${esc(v.topic)}</strong>
        <div class="meta">${v.width}×${v.height} · ${v.durationSec}s · ${esc(v.format)} · ${new Date(v.renderedAt).toLocaleString()}</div>
        <video controls src="${esc(v.url)}"></video>
        <div><a href="${esc(v.url)}" download>⬇️ Download MP4</a></div></div>`).join('')
    : '<p class="hint">No rendered videos yet — render one in the Video Editor.</p>';
}

// ----- 9. Publishing -----
function renderPackages(pkgs) {
  $('publishOut').innerHTML = pkgs.map((pkg) => `
    <div class="item"><strong>${esc(pkg.platform)}</strong> <span class="tag">${esc(pkg.status)}</span>
      <div style="margin-top:8px"><strong>Title:</strong> ${esc(pkg.title)}</div>
      <pre>${esc(pkg.caption)}</pre>
      <div class="meta">${esc(pkg.instructions)}</div>
      <button class="approve-pub" data-platform="${esc(pkg.platform)}" style="margin-top:8px">✅ Approve for posting</button>
    </div>`).join('');
  document.querySelectorAll('.approve-pub').forEach((b) => b.addEventListener('click', async () => {
    try {
      const updated = await api(`/api/projects/${currentProjectId}/publishing/approve`, {
        method: 'POST', body: { platform: b.dataset.platform },
      });
      renderPackages(updated);
      toast(`${b.dataset.platform} package approved — download the MP4 and post from the app.`);
    } catch (e) { toast(e.message); }
  }));
}
$('genPublishBtn').addEventListener('click', async () => {
  if (!needProject()) return;
  try {
    renderPackages(await api(`/api/projects/${currentProjectId}/publishing`, { method: 'POST', body: {} }));
  } catch (e) { toast(e.message); }
});

// ----- 10. Settings -----
function renderByokStatus(serverKeyConfigured) {
  const hasUserKey = Boolean(getUserKey());
  $('byokStatus').innerHTML = hasUserKey
    ? '✅ <strong>Your key is saved in this browser</strong> — AI topics, scripts and voiceovers will use it.'
    : (serverKeyConfigured
      ? 'ℹ️ No personal key saved — generation will use the server-configured key. Add your own above to use your quota instead.'
      : '❌ No key saved — offline template mode (AI topics/scripts and voiceover disabled). Add your free key above to enable everything.');
  $('byokKeyInput').value = '';
  $('byokKeyInput').placeholder = hasUserKey ? 'Key saved in this browser (paste a new one to replace)' : 'Paste your Gemini API key';
  updateKeyIndicator();
}

async function loadSettings() {
  const s = await api('/api/settings');
  renderByokStatus(s.serverKeyConfigured);
  $('settingsOut').innerHTML = `<div class="item">
    Gemini AI: <strong>${s.geminiConfigured ? '✅ ON' : '❌ OFF (offline template mode)'}</strong>
    <div class="meta">${getUserKey() ? 'Using your own key from this browser.' : (s.serverKeyConfigured ? 'Using the server-configured key.' : 'Add your own key above to turn AI on.')}
    Keys are never shown here. TTS model: ${esc(s.ttsModel)} · Text model: ${esc(s.textModel)}</div></div>`;
  $('setLanguage').value = s.language;
  $('setFormat').value = s.format;
  $('setVoice').value = s.voice;
  $('setGenApproval').checked = s.requireGenerationApproval;
  $('setPubApproval').checked = s.requirePublishingApproval;
}
$('byokSaveBtn').addEventListener('click', async () => {
  const key = $('byokKeyInput').value.trim();
  if (!key) { toast('Paste your Gemini API key first.'); return; }
  if (key.length < 20 || /\s/.test(key)) { toast('That does not look like a valid API key.'); return; }
  setUserKey(key);
  toast('Your API key is saved in this browser. AI generation is ON.');
  loadSettings().catch((e) => toast(e.message));
  loadDashboard().catch(() => {});
});
$('byokRemoveBtn').addEventListener('click', async () => {
  setUserKey('');
  toast('Your API key was removed from this browser.');
  loadSettings().catch((e) => toast(e.message));
  loadDashboard().catch(() => {});
});
$('keyStatusBtn').addEventListener('click', () => {
  document.querySelector('#nav button[data-section="settings"]').click();
});

$('saveSettingsBtn').addEventListener('click', async () => {
  try {
    await api('/api/settings', {
      method: 'PUT',
      body: {
        language: $('setLanguage').value,
        format: $('setFormat').value,
        voice: $('setVoice').value,
        requireGenerationApproval: $('setGenApproval').checked,
        requirePublishingApproval: $('setPubApproval').checked,
      },
    });
    toast('Settings saved.');
  } catch (e) { toast(e.message); }
});

// ----- init -----
(async () => {
  updateKeyIndicator();
  try {
    const data = await api('/api/topics');
    $('themeSelect').innerHTML = '<option value="">All themes</option>' +
      data.themes.map((t) => `<option>${esc(t)}</option>`).join('');
    await refreshProjects();
    await loadDashboard();
    await loadTopics(false);
  } catch (e) { toast(e.message); }
})();
