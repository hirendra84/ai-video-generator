'use strict';
/**
 * Multi-provider LLM + TTS layer (Bring Your Own Key).
 *
 * Providers: Gemini, OpenAI, Anthropic, Groq, OpenRouter, xAI, DeepSeek.
 * The user's key arrives per-request in a header (x-llm-api-key, or the
 * legacy x-gemini-api-key), is used only for that request, and is never
 * logged, stored on the server, or returned to the browser. The optional
 * server fallback is process.env.GEMINI_API_KEY (provider: gemini).
 *
 * Text: chatText() speaks each provider's native/compatible API.
 * Voice: Gemini TTS (Orus default, chunked, single-male-narrator direction)
 * or OpenAI TTS (gpt-4o-mini-tts). Other providers have no TTS here — the
 * caller must supply a separate Gemini/OpenAI key for voiceover.
 */
const templates = require('./templates');

const PROVIDERS = [
  {
    id: 'gemini', name: 'Google Gemini', keyHint: 'AIza… or AQ.…',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    tts: true,
  },
  {
    id: 'openai', name: 'OpenAI', keyHint: 'sk-… or sk-proj-…',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    tts: true,
  },
  {
    id: 'anthropic', name: 'Anthropic Claude', keyHint: 'sk-ant-…',
    defaultModel: 'claude-3-5-haiku-latest',
    models: ['claude-3-5-haiku-latest', 'claude-3-5-sonnet-latest'],
    tts: false,
  },
  {
    id: 'groq', name: 'Groq', keyHint: 'gsk_…',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    tts: false,
  },
  {
    id: 'openrouter', name: 'OpenRouter', keyHint: 'sk-or-…',
    defaultModel: 'openai/gpt-4o-mini',
    models: ['openai/gpt-4o-mini', 'anthropic/claude-3.5-haiku', 'google/gemini-2.5-flash', 'meta-llama/llama-3.3-70b-instruct'],
    tts: false,
  },
  {
    id: 'xai', name: 'xAI Grok', keyHint: 'xai-…',
    defaultModel: 'grok-3-mini',
    models: ['grok-3-mini', 'grok-3', 'grok-2-latest'],
    tts: false,
  },
  {
    id: 'deepseek', name: 'DeepSeek', keyHint: 'sk-… (select DeepSeek as provider)',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    tts: false,
  },
];
const PROVIDER_IDS = PROVIDERS.map((p) => p.id);
const OPENAI_COMPAT_BASE = {
  openai: 'https://api.openai.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  xai: 'https://api.x.ai/v1',
  deepseek: 'https://api.deepseek.com/v1',
};
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const TTS_MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';
const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';
const OPENAI_TTS_MODEL = 'gpt-4o-mini-tts';
// Known-good model to retry once when the selected model 404s.
const FALLBACK_MODELS = {
  gemini: 'gemini-2.0-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  groq: 'llama-3.1-8b-instant',
  openrouter: 'openai/gpt-4o-mini',
  xai: 'grok-3-mini',
  deepseek: 'deepseek-chat',
};
const REQUEST_TIMEOUT_MS = 45000;

const NO_KEY_MESSAGE =
  'No LLM API key available. Add your own key in Settings (Bring Your Own Key — Gemini, OpenAI, ' +
  'Anthropic, Groq, OpenRouter, xAI or DeepSeek), or set GEMINI_API_KEY on the server.';

function providerInfo(id) {
  return PROVIDERS.find((p) => p.id === id) || null;
}
function isValidProvider(id) {
  return PROVIDER_IDS.includes(String(id || '').toLowerCase());
}
function cleanKey(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const key = raw.trim();
  if (key.length < 8 || key.length > 500 || /\s/.test(key)) return '';
  return key;
}
function cleanModel(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const model = raw.trim();
  if (!model || model.length > 120 || /\s/.test(model)) return '';
  return model;
}

/**
 * Guess the provider from a key's prefix. DeepSeek keys look like OpenAI
 * keys, so DeepSeek is only reachable via an explicit provider override.
 */
function detectProvider(key) {
  const k = cleanKey(key);
  if (!k) return null;
  if (k.startsWith('AIza') || k.startsWith('AQ.')) return 'gemini';
  if (k.startsWith('sk-ant-')) return 'anthropic';
  if (k.startsWith('sk-or-')) return 'openrouter';
  if (k.startsWith('gsk_')) return 'groq';
  if (k.startsWith('xai-')) return 'xai';
  if (k.startsWith('sk-proj-') || k.startsWith('sk-')) return 'openai';
  return null;
}

function defaultModelFor(provider) {
  if (provider === 'gemini') return TEXT_MODEL;
  return providerInfo(provider)?.defaultModel || TEXT_MODEL;
}

/**
 * Resolve {key, provider, model} request input into a usable config.
 * Falls back to the server GEMINI_API_KEY (provider gemini) when the
 * request carries no key. `configured` is false when no key exists at all;
 * provider is then null.
 */
/**
 * A saved model from a previous provider (e.g. "gpt-4o-mini" left over
 * after pasting a Gemini key) must not be sent to the new provider — it
 * 404s and used to trigger a silent template fallback. If the model is a
 * known model of a DIFFERENT provider and not of this one, ignore it.
 * Unknown/custom model names are respected as-is.
 */
function modelForProvider(provider, model) {
  const m = cleanModel(model || '');
  if (!m) return defaultModelFor(provider);
  const own = providerInfo(provider)?.models || [];
  if (own.includes(m)) return m;
  const belongsElsewhere = PROVIDERS.some((p) => p.id !== provider && p.models.includes(m));
  return belongsElsewhere ? defaultModelFor(provider) : m;
}

function resolveConfig(input = {}) {
  const key = cleanKey(input.key || input.apiKey || '');
  const override = isValidProvider(input.provider) ? String(input.provider).toLowerCase() : '';
  const model = cleanModel(input.model || '');
  if (key) {
    const provider = override || detectProvider(key) || 'gemini';
    return { key, provider, model: modelForProvider(provider, model), configured: true, source: 'byok' };
  }
  const serverKey = cleanKey(process.env.GEMINI_API_KEY || '');
  if (serverKey) {
    return { key: serverKey, provider: 'gemini', model: modelForProvider('gemini', model), configured: true, source: 'server' };
  }
  return { key: '', provider: null, model: model || '', configured: false, source: 'none' };
}

function serverKeyConfigured() {
  return Boolean(cleanKey(process.env.GEMINI_API_KEY || ''));
}

/** Legacy helper: is a Gemini key available (BYOK string or server env)? */
function hasKey(apiKey) {
  return Boolean(cleanKey(apiKey || '') || serverKeyConfigured());
}
function resolveKey(apiKey) {
  return cleanKey(apiKey || '') || cleanKey(process.env.GEMINI_API_KEY || '');
}

/** Accept a resolved config, a {key,provider,model} object, or a bare Gemini key string. */
function asConfig(input) {
  if (!input) return resolveConfig({});
  if (typeof input === 'string') return resolveConfig({ key: input, provider: 'gemini' });
  if (input.configured !== undefined && input.provider !== undefined && 'key' in input) {
    // Already resolved — but re-resolve if it claims configured with no key.
    if (input.configured && !input.key) return resolveConfig(input);
    return { ...input, model: input.model || (input.provider ? defaultModelFor(input.provider) : '') };
  }
  return resolveConfig(input);
}

function scrub(text, secret) {
  let out = String(text || '');
  if (secret) out = out.split(secret).join('[redacted]');
  // Providers sometimes echo a masked key back ("sk-dummy********6789") —
  // strip anything key-shaped too, not just the exact value.
  out = out.replace(/\b(sk-[A-Za-z0-9*_-]{4,}|AIza[A-Za-z0-9*_-]{4,}|AQ\.[A-Za-z0-9*_-]{4,}|gsk_[A-Za-z0-9*_-]{4,}|xai-[A-Za-z0-9*_-]{4,})/g, '[redacted]');
  return out;
}

function providerError(provider, status, detail, model, secret) {
  const name = providerInfo(provider)?.name || provider || 'LLM';
  const clean = scrub(detail, secret).slice(0, 300);
  let message;
  if (status === 401 || status === 403) {
    message = `${name} rejected the API key (HTTP ${status}). Check the key you saved in Settings${clean ? `: ${clean}` : '.'}`;
  } else if (status === 404) {
    message = `${name} model not found (HTTP 404)${model ? ` for model "${model}"` : ''}. Check the model name in Settings${clean ? `: ${clean}` : '.'}`;
  } else if (status === 429) {
    message = `${name} quota/rate limit exceeded (HTTP 429). Wait and try again, or check your plan/billing${clean ? `: ${clean}` : '.'}`;
  } else if (status === 400) {
    message = `${name} rejected the request (HTTP 400)${clean ? `: ${clean}` : '. Check the key and model in Settings.'}`;
  } else {
    message = `${name} API error (HTTP ${status})${clean ? `: ${clean}` : ''}`;
  }
  const err = new Error(message);
  err.status = status === 429 ? 429 : 400;
  err.providerStatus = status;
  return err;
}

async function fetchJson(url, options, provider, model, secret) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (err) {
    const name = providerInfo(provider)?.name || provider || 'LLM';
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    const e = new Error(timedOut
      ? `The ${name} API did not respond within ${Math.round(REQUEST_TIMEOUT_MS / 1000)} seconds (timeout). Try again, or pick a faster model in Settings.`
      : `Could not reach the ${name} API (network error${err?.cause?.code ? ` ${err.cause.code}` : ''}). Check the server connection and try again.`);
    e.status = timedOut ? 504 : 502;
    e.code = timedOut ? 'LLM_TIMEOUT' : 'LLM_NETWORK';
    throw e;
  }
  const text = await res.text().catch(() => '');
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
  if (!res.ok) {
    const detail = json?.error?.message || json?.error?.detail || json?.message || text;
    throw providerError(provider, res.status, typeof detail === 'string' ? detail : '', model, secret);
  }
  return json;
}

function clampTemperature(t, provider) {
  let temp = Number(t);
  if (!Number.isFinite(temp)) temp = 0.8;
  const max = provider === 'anthropic' ? 1 : 2;
  return Math.min(max, Math.max(0, temp));
}

/** creativity (0–1 slider, 0–100 percent, or raw temperature) -> temperature. */
function creativityToTemperature(creativity) {
  if (creativity === undefined || creativity === null || creativity === '') return 0.8;
  const c = Number(creativity);
  if (!Number.isFinite(c)) return 0.8;
  if (c > 2) return 0.1 + Math.min(1, Math.max(0, c / 100)) * 1.3;
  if (c > 1) return c;
  return 0.1 + Math.min(1, Math.max(0, c)) * 1.3;
}

/**
 * One text completion against the resolved provider.
 * @param {object} args {config, system, prompt, temperature, json}
 * @returns {Promise<string>} model text
 */
async function chatTextOnce({ config, system = '', prompt, temperature = 0.8, json = false, maxTokens }) {
  const cfg = asConfig(config);
  if (!cfg.configured || !cfg.key) {
    const err = new Error(NO_KEY_MESSAGE);
    err.code = 'NO_LLM_KEY';
    err.status = 400;
    throw err;
  }
  const temp = clampTemperature(temperature, cfg.provider);
  const sys = json && system && !/json/i.test(system)
    ? `${system}\nRespond with valid JSON only — no markdown fences, no commentary.`
    : system;

  if (cfg.provider === 'gemini') {
    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: temp, ...(json ? { responseMimeType: 'application/json' } : {}), ...(maxTokens ? { maxOutputTokens: maxTokens } : {}) },
    };
    if (sys) body.systemInstruction = { parts: [{ text: sys }] };
    const out = await fetchJson(`${GEMINI_BASE}/models/${encodeURIComponent(cfg.model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
      body: JSON.stringify(body),
    }, cfg.provider, cfg.model, cfg.key);
    const parts = out?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('').trim();
    if (!text) throw new Error('Gemini returned an empty response. Try again or pick another model.');
    return text;
  }

  if (cfg.provider === 'anthropic') {
    const body = {
      model: cfg.model,
      max_tokens: maxTokens || 4096,
      temperature: temp,
      messages: [{ role: 'user', content: prompt }],
    };
    if (sys) body.system = sys;
    const out = await fetchJson('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    }, cfg.provider, cfg.model, cfg.key);
    const text = (out?.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join('').trim();
    if (!text) throw new Error('Anthropic returned an empty response. Try again or pick another model.');
    return text;
  }

  const base = OPENAI_COMPAT_BASE[cfg.provider];
  if (!base) throw new Error(`Unknown LLM provider "${cfg.provider}".`);
  const messages = [];
  if (sys) messages.push({ role: 'system', content: sys });
  messages.push({ role: 'user', content: prompt });
  const out = await fetchJson(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
    body: JSON.stringify({ model: cfg.model, messages, temperature: temp, ...(maxTokens ? { max_tokens: maxTokens } : {}) }),
  }, cfg.provider, cfg.model, cfg.key);
  const content = out?.choices?.[0]?.message?.content;
  const text = (Array.isArray(content)
    ? content.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('')
    : String(content || '')).trim();
  if (!text) {
    const name = providerInfo(cfg.provider)?.name || cfg.provider;
    throw new Error(`${name} returned an empty response. Try again or pick another model.`);
  }
  return text;
}


/**
 * One text completion, with a single retry on a known-good fallback model
 * when the selected model 404s (renamed/retired models are a common cause
 * of "my key is ignored"). Returns {text, provider, model, modelNote}.
 */
async function chatTextWithMeta(args) {
  const cfg = asConfig(args.config);
  try {
    const text = await chatTextOnce({ ...args, config: cfg });
    return { text, provider: cfg.provider, model: cfg.model, modelNote: null };
  } catch (err) {
    const fallback = FALLBACK_MODELS[cfg.provider];
    if (err.providerStatus !== 404 || !fallback || fallback === cfg.model) throw err;
    const retryCfg = { ...cfg, model: fallback };
    const text = await chatTextOnce({ ...args, config: retryCfg });
    return {
      text, provider: cfg.provider, model: fallback,
      modelNote: `Model "${cfg.model}" was not found, so "${fallback}" was used instead. Update the model in Settings.`,
    };
  }
}

async function chatText(args) {
  return (await chatTextWithMeta(args)).text;
}

/** Tiny generation call to verify a key/provider/model actually work. */
async function testKey(config) {
  const cfg = asConfig(config);
  if (!cfg.configured || !cfg.key) {
    return { ok: false, provider: cfg.provider, model: cfg.model || null, error: NO_KEY_MESSAGE };
  }
  const started = Date.now();
  try {
    const out = await chatTextWithMeta({
      config: cfg, prompt: 'Reply with the single word: OK', temperature: 0, maxTokens: 16,
    });
    return {
      ok: true, provider: out.provider, model: out.model,
      latencyMs: Date.now() - started,
      ...(out.modelNote ? { modelNote: out.modelNote } : {}),
    };
  } catch (err) {
    return {
      ok: false, provider: cfg.provider, model: cfg.model,
      latencyMs: Date.now() - started,
      error: scrub(err.message, cfg.key),
    };
  }
}

/** Parse JSON from model output, tolerating markdown fences and prose around it. */
function parseJsonLoose(text) {
  const raw = String(text || '').replace(/```(?:json)?/gi, '').trim();
  try { return JSON.parse(raw); } catch { /* fall through */ }
  // Find the first [ or { and scan to its matching close, respecting
  // strings and escapes, so prose before/after the JSON is ignored.
  for (let start = 0; start < raw.length; start++) {
    const open = raw[start];
    if (open !== '[' && open !== '{') continue;
    const close = open === '[' ? ']' : '}';
    let depth = 0; let inString = false; let escaped = false;
    for (let i = start; i < raw.length; i++) {
      const ch = raw[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(raw.slice(start, i + 1)); } catch { break; }
        }
      }
    }
  }
  const err = new Error('The AI returned invalid JSON. Try again, or lower the creativity setting.');
  err.code = 'AI_PARSE_ERROR';
  throw err;
}

/**
 * JSON completion with one stricter retry when the model returns
 * unparseable output. Returns {data, provider, model, modelNote}.
 */
async function chatJson(args) {
  const first = await chatTextWithMeta({ ...args, json: true });
  try {
    return { data: parseJsonLoose(first.text), provider: first.provider, model: first.model, modelNote: first.modelNote };
  } catch (parseErr) {
    const second = await chatTextWithMeta({
      ...args, json: true, temperature: Math.min(args.temperature ?? 0.8, 0.3),
      prompt: `${args.prompt}\n\nIMPORTANT: Return ONLY valid JSON. No markdown fences, no commentary, no trailing commas.`,
    });
    return { data: parseJsonLoose(second.text), provider: second.provider, model: second.model, modelNote: second.modelNote || first.modelNote };
  }
}

/** AI topic ideas. Returns {ideas:[{title,theme,source}], provider, model, modelNote}. */
async function aiTopicIdeas(theme, config) {
  const cfg = asConfig(config);
  const prompt = `Give me 8 short-form vertical video topic ideas for the niche "${theme || 'technology explainers'}".
Each idea must be a curiosity hook a viewer cannot scroll past (a question or a surprising claim), suitable for a 60-second Hindi explainer reel.
Return ONLY a JSON array of strings, no markdown fences.`;
  const out = await chatJson({ config: cfg, prompt, temperature: 0.9 });
  const arr = out.data;
  const list = Array.isArray(arr) ? arr : (arr.ideas || arr.topics || []);
  if (!Array.isArray(list) || !list.length) throw new Error('The AI returned no topic ideas.');
  const ideas = list.map((item) => ({
    title: String(typeof item === 'string' ? item : (item.title || item.topic || '')).trim(),
    theme: theme || 'AI ideas',
    source: out.provider,
  })).filter((i) => i.title);
  if (!ideas.length) throw new Error('The AI returned no topic ideas.');
  return { ideas, provider: out.provider, model: out.model, modelNote: out.modelNote };
}

/** Refine a rough prompt into one sharp topic title. Returns {topic, provider, model, modelNote}. */
async function aiRefineTopic({ prompt, language = 'hi', config }) {
  const cfg = asConfig(config);
  const lang = language === 'en' ? 'English' : 'Hindi (Roman/Hinglish is fine, matching the input style)';
  const out = await chatTextWithMeta({
    config: cfg,
    system: 'You write curiosity-hook titles for short-form vertical videos.',
    prompt: `Turn this rough idea into ONE sharp short-form video topic title in ${lang} — a question or surprising claim a viewer cannot scroll past, under 90 characters.
Idea: "${prompt}"
Return ONLY the title text, no quotes, no explanation.`,
    temperature: 0.8,
  });
  const title = out.text.replace(/^["'“”]+|["'“”]+$/g, '').split('\n')[0].trim().slice(0, 140);
  if (!title) throw new Error('The AI returned an empty topic title.');
  return { topic: title, provider: out.provider, model: out.model, modelNote: out.modelNote };
}

const EMOTIONS = ['dramatic', 'tense', 'intrigue', 'realization', 'confident'];

/**
 * AI story-first script. Returns sections in the same shape as
 * lib/templates.js: [{beat, emotion, text}], plus source/provider/model.
 */
async function aiScript({ topic, language = 'hi', mode = 'explainer', durationSec = 60, tone, creativity, config, apiKey }) {
  const cfg = asConfig(config || (apiKey ? { key: apiKey, provider: 'gemini' } : undefined));
  const lang = language === 'en' ? 'English' : 'Hindi (Devanagari script)';
  const toneLine = tone ? `\nTone: ${tone}.` : '';
  const prompt = `Write a story-first short-form video script in ${lang} on the topic: "${topic}".
Mode: ${mode}. Target length: about ${durationSec} seconds of narration.${toneLine}
Structure exactly 5 sections: hook (start mid-action, no greeting), escalation, twist, explanation (use a simple analogy), closing (reflective question, NO call-to-action outro).
Return ONLY a JSON array of objects with keys "beat", "emotion" (one of dramatic, tense, intrigue, realization, confident), and "text". No markdown fences.`;
  const out = await chatJson({
    config: cfg, prompt,
    temperature: creativityToTemperature(creativity),
  });
  const parsed = out.data;
  const rawSections = Array.isArray(parsed) ? parsed : (parsed.sections || []);
  const sections = rawSections.map((s, i) => {
    if (typeof s === 'string') return { beat: `section-${i + 1}`, emotion: 'confident', text: s.trim() };
    return {
      beat: String(s.beat || `section-${i + 1}`),
      emotion: EMOTIONS.includes(String(s.emotion || '').toLowerCase())
        ? String(s.emotion).toLowerCase() : 'confident',
      text: String(s.text || s.narration || '').trim(),
    };
  }).filter((s) => s.text);
  if (!sections.length) throw new Error('The AI returned no script sections.');
  return { topic, language, mode, sections, source: out.provider, provider: out.provider, model: out.model, ...(out.modelNote ? { modelNote: out.modelNote } : {}) };
}

/**
 * AI platform SEO. Returns [{platform, title, description, tags, hashtags}]
 * for youtube/instagram/facebook, normalised (missing platforms filled from
 * the offline template so the shape is always complete).
 */
async function aiSeo({ project, config }) {
  const cfg = asConfig(config);
  const scriptText = (project.script?.sections || []).map((s) => s.text).join(' ').slice(0, 2000);
  const prompt = `Write publishing SEO for a short-form vertical video.
Topic: "${project.topic || ''}"
Mode: ${project.mode || 'explainer'}. Language: ${project.language || 'hi'}.
${scriptText ? `Script: ${scriptText}` : ''}
Return ONLY a JSON array with exactly 3 objects, one per platform in this order: "youtube", "instagram", "facebook".
Each object: {"platform": "...", "title": "hook title under 90 characters", "description": "2-4 sentence description/caption in the video language, ending with an engagement question", "tags": ["8-12 search tags without #"], "hashtags": ["5-8 hashtags with #"]}.
YouTube title/description optimised for Shorts search; Instagram/Facebook captions optimised for Reels discovery. No markdown fences.`;
  const out = await chatJson({ config: cfg, prompt, temperature: 0.7 });
  const parsed = out.data;
  const list = Array.isArray(parsed) ? parsed : (parsed.seo || parsed.platforms || []);
  if (!Array.isArray(list) || !list.length) throw new Error('The AI returned no SEO packages.');
  return { seo: templates.normalizeSeo(list, project), provider: out.provider, model: out.model, modelNote: out.modelNote };
}

// ---------- voiceover (TTS) ----------

/** Split narration into ~3 chunks so one reel costs ~3 Gemini TTS requests. */
function chunkNarration(sections, maxChunks = 3) {
  const texts = sections.map((s) => `[${s.emotion || 'confident'}] ${s.text}`);
  if (texts.length <= maxChunks) return texts.map((t) => [t]);
  const chunks = Array.from({ length: maxChunks }, () => []);
  texts.forEach((t, i) => {
    const idx = Math.min(maxChunks - 1, Math.floor((i / texts.length) * maxChunks));
    chunks[idx].push(t);
  });
  return chunks.filter((c) => c.length > 0);
}

function pcmToWav(pcm, sampleRate = 24000) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

const OPENAI_VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse', 'marin', 'cedar'];
// Gemini voice names -> closest OpenAI voice.
const GEMINI_TO_OPENAI_VOICE = {
  orus: 'onyx', charon: 'onyx', fenrir: 'ash', puck: 'echo', kore: 'nova',
  leda: 'shimmer', aoede: 'coral', zephyr: 'alloy', callirrhoe: 'sage',
  autonoe: 'nova', enceladus: 'ash', iapetus: 'onyx', umbriel: 'echo',
  algenib: 'ash', despina: 'shimmer', erinome: 'coral', laomedeia: 'nova',
  schedar: 'onyx', achird: 'echo', zubenelgenubi: 'ash', vindemiatrix: 'shimmer',
  sadachbia: 'sage', sadaltager: 'onyx', sulafat: 'coral',
};

function openAiVoiceFor(voice) {
  const v = String(voice || '').trim().toLowerCase();
  if (OPENAI_VOICES.includes(v)) return v;
  return GEMINI_TO_OPENAI_VOICE[v] || 'onyx';
}
function geminiVoiceFor(voice) {
  const v = String(voice || '').trim();
  if (!v || OPENAI_VOICES.includes(v.toLowerCase())) return 'Orus';
  return v;
}

/**
 * Resolve which key/provider should do TTS.
 * Input: {ttsKey, ttsProvider, llmConfig}. A separate TTS key wins; else
 * the LLM key when its provider supports TTS (gemini/openai); else the
 * server Gemini key. Returns {key, provider} or {error: message}.
 */
function resolveTtsConfig({ ttsKey, ttsProvider, llmConfig } = {}) {
  const key = cleanKey(ttsKey || '');
  const override = isValidProvider(ttsProvider) ? String(ttsProvider).toLowerCase() : '';
  if (key) {
    const provider = override || detectProvider(key) || '';
    if (provider === 'gemini' || provider === 'openai') return { key, provider };
    return {
      error: `The voiceover key looks like a ${provider ? (providerInfo(provider)?.name || provider) : 'unknown-provider'} key, ` +
        'which does not support text-to-speech here. Add a Gemini or OpenAI key for voiceover.',
    };
  }
  const cfg = llmConfig ? asConfig(llmConfig) : resolveConfig({});
  if (override && override !== cfg.provider) {
    if (override === 'gemini' && serverKeyConfigured()) {
      return { key: cleanKey(process.env.GEMINI_API_KEY), provider: 'gemini' };
    }
    return {
      error: `No ${providerInfo(override)?.name || override} key available for voiceover. ` +
        'Add a Gemini or OpenAI key for voiceover (separate TTS key in Settings), or switch provider.',
    };
  }
  if (cfg.configured && (cfg.provider === 'gemini' || cfg.provider === 'openai')) {
    return { key: cfg.key, provider: cfg.provider };
  }
  if (cfg.configured) {
    return {
      error: `${providerInfo(cfg.provider)?.name || cfg.provider} does not support text-to-speech. ` +
        'Add a separate Gemini or OpenAI key for voiceover in Settings.',
    };
  }
  return {
    error: 'No voiceover key available. Add a Gemini or OpenAI API key in Settings ' +
      '(Bring Your Own Key), or set GEMINI_API_KEY on the server.',
  };
}

async function geminiVoiceover({ sections, voice, language, key }) {
  const geminiVoice = geminiVoiceFor(voice);
  const langCode = language === 'en' ? 'en-IN' : 'hi-IN';
  const chunks = chunkNarration(sections, 3);
  const pcmParts = [];
  for (const chunk of chunks) {
    const direction = [
      `Narrate in ${langCode} as ONE single adult male narrator with a deep, consistent male voice throughout.`,
      'The bracketed words like [dramatic] are delivery directions — do not speak them.',
      '',
      chunk.join('\n'),
    ].join('\n');
    const json = await fetchJson(`${GEMINI_BASE}/models/${encodeURIComponent(TTS_MODEL)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: direction }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: geminiVoice } } },
        },
      }),
    }, 'gemini', TTS_MODEL, key);
    const part = json?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!part) throw new Error('Gemini TTS returned no audio for a chunk. Try again.');
    pcmParts.push(Buffer.from(part.inlineData.data, 'base64'));
  }
  const wav = pcmToWav(Buffer.concat(pcmParts));
  return { audio: wav, wav, ext: 'wav', contentType: 'audio/wav', requests: chunks.length, voice: geminiVoice, provider: 'gemini', language };
}

async function openAiVoiceover({ sections, voice, language, key }) {
  const openAiVoice = openAiVoiceFor(voice);
  // gpt-4o-mini-tts input limit is 4096 chars — chunk sections to stay under it.
  const chunks = [];
  let current = '';
  for (const s of sections) {
    const line = String(s.text || '').trim();
    if (!line) continue;
    if (current && (current.length + 1 + line.length) > 3500) { chunks.push(current); current = line; }
    else current = current ? `${current}\n${line}` : line;
  }
  if (current) chunks.push(current);
  if (!chunks.length) throw new Error('Nothing to narrate — the script has no text.');
  const parts = [];
  for (const chunk of chunks) {
    let res;
    try {
      res = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: OPENAI_TTS_MODEL,
          voice: openAiVoice,
          input: chunk.slice(0, 4000),
          response_format: 'mp3',
          instructions: language === 'en'
            ? 'Narrate as one single adult male narrator with a deep, consistent voice. Dramatic, story-first delivery for a short-form video.'
            : 'Narrate in Hindi as one single adult male narrator with a deep, consistent voice. Dramatic, story-first delivery for a short-form video.',
        }),
        signal: AbortSignal.timeout(120000),
      });
    } catch (err) {
      const e = new Error(`Could not reach the OpenAI API (network error${err?.cause?.code ? ` ${err.cause.code}` : ''}). Check the server connection and try again.`);
      e.status = 502;
      throw e;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let detail = text;
      try { detail = JSON.parse(text)?.error?.message || text; } catch { /* keep raw */ }
      throw providerError('openai', res.status, typeof detail === 'string' ? detail : '', OPENAI_TTS_MODEL, key);
    }
    parts.push(Buffer.from(await res.arrayBuffer()));
  }
  const audio = Buffer.concat(parts);
  return { audio, ext: 'mp3', contentType: 'audio/mpeg', requests: chunks.length, voice: openAiVoice, provider: 'openai', language };
}

/**
 * Generate voiceover audio for script sections.
 * Accepts {sections, voice, language, ttsConfig:{key,provider}} or the
 * legacy {apiKey} (Gemini). Returns {audio, ext, voice, provider, requests}.
 */
async function generateVoiceover({ sections, voice = 'Orus', language = 'hi', ttsConfig, apiKey }) {
  if (!Array.isArray(sections) || !sections.length) throw new Error('Generate a script first');
  let cfg = ttsConfig;
  if (!cfg || !cfg.key) {
    const resolved = resolveTtsConfig({ ttsKey: apiKey, ttsProvider: apiKey ? 'gemini' : '', llmConfig: null });
    if (resolved.error) {
      const err = new Error(resolved.error);
      err.code = 'NO_TTS_KEY';
      err.status = 400;
      throw err;
    }
    cfg = resolved;
  }
  if (cfg.provider === 'openai') return openAiVoiceover({ sections, voice, language, key: cfg.key });
  if (cfg.provider === 'gemini') return geminiVoiceover({ sections, voice, language, key: cfg.key });
  const err = new Error(
    `${providerInfo(cfg.provider)?.name || cfg.provider || 'That provider'} does not support text-to-speech. ` +
    'Add a separate Gemini or OpenAI key for voiceover in Settings.');
  err.code = 'NO_TTS_KEY';
  err.status = 400;
  throw err;
}

module.exports = {
  PROVIDERS, PROVIDER_IDS, providerInfo, isValidProvider,
  detectProvider, resolveConfig, resolveTtsConfig, serverKeyConfigured,
  hasKey, resolveKey, chatText, chatTextWithMeta, chatJson, testKey, parseJsonLoose, creativityToTemperature, modelForProvider,
  aiTopicIdeas, aiRefineTopic, aiScript, aiSeo,
  generateVoiceover, chunkNarration, openAiVoiceFor, geminiVoiceFor,
  TTS_MODEL, TEXT_MODEL, OPENAI_TTS_MODEL, NO_KEY_MESSAGE,
};
