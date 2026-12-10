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
const videoTemplates = require('./video-templates');
const directionLib = require('./direction');

const PROVIDERS = [
  {
    id: 'gemini', name: 'Google Gemini', keyHint: 'AIza… or AQ.…',
    // Built-in fallback list only — the real list is discovered from the
    // user's own key via POST /api/llm/models, which always wins and
    // auto-selects the newest flash-tier model the key can access.
    // gemini-2.5-flash stays the known-good hardcoded default/fallback.
    defaultModel: 'gemini-2.5-flash',
    models: [
      'gemini-3.1-flash', 'gemini-3.1-pro',
      'gemini-3-flash', 'gemini-3-pro',
      'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite',
      'gemini-2.0-flash',
    ],
    ttsModels: [
      'gemini-3.1-flash-preview-tts', 'gemini-3-flash-preview-tts',
      'gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts',
    ],
    tts: true,
  },
  {
    id: 'openai', name: 'OpenAI', keyHint: 'sk-… or sk-proj-…',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    ttsModels: ['gpt-4o-mini-tts', 'tts-1', 'tts-1-hd'],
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

/* ---------- dynamic model discovery (latest models from the user's key) ---------- */

/**
 * Version tuple parsed from a model id, e.g. "gemini-3.1-flash" -> [3,1],
 * "gpt-4o-mini" -> [4], "claude-sonnet-4-5" -> [4,5], "llama-3.3-70b" -> [3,3].
 * Date stamps (20250514, 2025-05-14) and size suffixes (70b, 8b) are ignored
 * so they cannot outrank a genuinely newer generation.
 */
function modelVersion(id) {
  const s = String(id || '').toLowerCase()
    .replace(/\b20\d{2}[-_]?\d{2}[-_]?\d{2}\b/g, ' ')
    .replace(/\b\d+(?:\.\d+)?b\b/g, ' ');
  const dotted = s.match(/(\d+)\.(\d+)/);
  if (dotted) return [Number(dotted[1]), Number(dotted[2])];
  const nums = (s.match(/\d+/g) || []).map(Number).filter((n) => n < 100);
  return nums.length ? nums.slice(0, 2) : [0];
}
function compareVersionDesc(a, b) {
  const va = modelVersion(a); const vb = modelVersion(b);
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const d = (vb[i] || 0) - (va[i] || 0);
    if (d) return d;
  }
  return 0;
}
/** Within one generation: pro > flash > flash-lite; stable > preview/exp. */
function modelTierRank(id) {
  const s = String(id || '').toLowerCase();
  let rank = 0;
  if (/\bpro\b|-pro\b/.test(s)) rank += 30;
  else if (/flash-lite|lite/.test(s)) rank += 10;
  else if (/flash/.test(s)) rank += 20;
  if (/preview|experimental|-exp\b/.test(s)) rank -= 5;
  if (/latest/.test(s)) rank += 2;
  return rank;
}
function compareModelsNewestFirst(a, b) {
  return compareVersionDesc(a.id, b.id)
    || (modelTierRank(b.id) - modelTierRank(a.id))
    || String(a.id).localeCompare(String(b.id));
}
const NON_GENERATION_RE = /tts|embedding|embed|image|imagen|veo|lyria|audio|live|realtime|transcribe|whisper|moderation|dall-e|robotics|computer-use|deep-research|aqa/i;
/**
 * Newest sensible generation default from a discovered list: for Gemini
 * the newest stable flash-tier model (fast + cheap + strong); otherwise
 * the newest general text model. TTS/specialist models never qualify.
 */
function pickRecommendedModel(models, provider) {
  const usable = (models || []).filter((m) => m && m.id && !m.tts && !NON_GENERATION_RE.test(m.id));
  if (!usable.length) return null;
  if (provider === 'gemini') {
    const flash = usable.filter((m) => /flash/.test(m.id) && !/lite/.test(m.id));
    const stableFlash = flash.filter((m) => !/preview|experimental|-exp\b/.test(m.id));
    return (stableFlash[0] || flash[0] || usable[0]).id;
  }
  if (provider === 'openai') {
    const gpt = usable.filter((m) => /^gpt-/.test(m.id));
    const mini = gpt.filter((m) => /mini/.test(m.id));
    return (mini[0] || gpt[0] || usable[0]).id;
  }
  return usable[0].id;
}
function pickRecommendedTtsModel(models) {
  const tts = (models || []).filter((m) => m && m.tts);
  if (!tts.length) return null;
  const flash = tts.filter((m) => /flash/.test(m.id));
  return (flash[0] || tts[0]).id;
}

async function fetchModelPages(firstUrl, headers, provider, key, extract) {
  const out = [];
  let url = firstUrl;
  for (let page = 0; page < 5 && url; page++) {
    const json = await fetchJson(url, { method: 'GET', headers }, provider, null, key);
    const { items, nextUrl } = extract(json);
    out.push(...items);
    url = nextUrl || '';
  }
  return out;
}

/**
 * List models actually available to the user's key, newest first.
 * Returns {provider, models:[{id, displayName, description, tts}],
 *          ttsModels:[id], recommended, recommendedTts, count}.
 * Throws friendly provider errors; the key is never echoed or logged.
 */
async function listModels(config) {
  const cfg = asConfig(config);
  if (!cfg.configured || !cfg.key) {
    const err = new Error('No API key available to list models. Paste your key in Settings first (Bring Your Own Key), then refresh the model list.');
    err.code = 'NO_LLM_KEY';
    err.status = 400;
    throw err;
  }
  let models = [];
  if (cfg.provider === 'gemini') {
    models = await fetchModelPages(
      `${GEMINI_BASE}/models?pageSize=1000`,
      { 'x-goog-api-key': cfg.key },
      cfg.provider, cfg.key,
      (json) => ({
        items: (json?.models || [])
          .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
          .map((m) => {
            const id = String(m.name || '').replace(/^models\//, '');
            return {
              id,
              displayName: m.displayName || id,
              description: String(m.description || '').slice(0, 240),
              tts: /tts/i.test(id),
            };
          })
          .filter((m) => m.id),
        nextUrl: json?.nextPageToken
          ? `${GEMINI_BASE}/models?pageSize=1000&pageToken=${encodeURIComponent(json.nextPageToken)}`
          : '',
      }),
    );
  } else if (cfg.provider === 'anthropic') {
    models = await fetchModelPages(
      'https://api.anthropic.com/v1/models?limit=100',
      { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' },
      cfg.provider, cfg.key,
      (json) => ({
        items: (json?.data || []).map((m) => ({
          id: String(m.id || ''),
          displayName: m.display_name || m.id || '',
          description: '',
          tts: /tts/i.test(String(m.id || '')),
        })).filter((m) => m.id),
        nextUrl: json?.has_more && json?.last_id
          ? `https://api.anthropic.com/v1/models?limit=100&after_id=${encodeURIComponent(json.last_id)}`
          : '',
      }),
    );
  } else {
    const base = OPENAI_COMPAT_BASE[cfg.provider];
    if (!base) throw new Error(`Unknown LLM provider "${cfg.provider}".`);
    const json = await fetchJson(`${base}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.key}` },
    }, cfg.provider, null, cfg.key);
    models = (json?.data || []).map((m) => {
      const id = String(m.id || '');
      return { id, displayName: m.name || id, description: '', tts: /tts/i.test(id) };
    }).filter((m) => m.id);
  }
  // Dedupe, then newest-first.
  const seen = new Set();
  models = models.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
  models.sort(compareModelsNewestFirst);
  if (!models.length) {
    throw new Error(`${providerInfo(cfg.provider)?.name || cfg.provider} returned no usable models for this key. Check the key in Settings.`);
  }
  return {
    provider: cfg.provider,
    models,
    ttsModels: models.filter((m) => m.tts).map((m) => m.id),
    recommended: pickRecommendedModel(models, cfg.provider),
    recommendedTts: pickRecommendedTtsModel(models),
    count: models.length,
  };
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
async function aiScript({ topic, language = 'hi', mode = 'explainer', durationSec = 60, tone, creativity, config, apiKey, template = null }) {
  const cfg = asConfig(config || (apiKey ? { key: apiKey, provider: 'gemini' } : undefined));
  const lang = language === 'en' ? 'English' : 'Hindi (Devanagari script)';
  const toneLine = tone ? `\nTone: ${tone}.` : '';
  const tpl = template && typeof template === 'object' ? template : videoTemplates.templateById(template);
  const structure = tpl
    ? videoTemplates.templateScriptGuidance(tpl)
    : 'Structure exactly 5 sections: hook (start mid-action, no greeting), escalation, twist, explanation (use a simple analogy), closing (reflective question, NO call-to-action outro).';
  const prompt = `Write a story-first short-form video script in ${lang} on the topic: "${topic}".
Mode: ${tpl ? tpl.mode : mode}. Target length: about ${durationSec} seconds of narration.${toneLine}
${structure}
Each section is acted out by an animated character, so also direct it: vary the character, action, background and camera between sections so the video never looks static, and pick the prop the narration is literally about.
Return ONLY a JSON array of objects with keys "beat", "emotion" (one of dramatic, tense, intrigue, realization, confident), "text", and "direction" — an object with exactly these keys and allowed values:
"character" (one of ${directionLib.CHARACTERS.join(', ')}),
"expression" (one of ${directionLib.EXPRESSIONS.join(', ')}),
"action" (one of ${directionLib.ACTIONS.join(', ')}),
"background" (one of ${directionLib.BACKGROUNDS.join(', ')}),
"prop" (one of ${directionLib.PROPS.join(', ')}),
"camera" (one of ${directionLib.CAMERAS.join(', ')}).
No markdown fences.`;
  const out = await chatJson({
    config: cfg, prompt,
    temperature: creativityToTemperature(creativity),
  });
  const parsed = out.data;
  const rawSections = Array.isArray(parsed) ? parsed : (parsed.sections || []);
  const sections = rawSections.map((s, i) => {
    if (typeof s === 'string') return { beat: `section-${i + 1}`, emotion: 'confident', text: s.trim() };
    const section = {
      beat: String(s.beat || `section-${i + 1}`),
      emotion: EMOTIONS.includes(String(s.emotion || '').toLowerCase())
        ? String(s.emotion).toLowerCase() : 'confident',
      text: String(s.text || s.narration || '').trim(),
    };
    // Validate the AI's direction against the shared enums; anything
    // missing/invalid is filled deterministically from the narration.
    section.direction = directionLib.normalizeDirection(
      { ...section, narration: section.text, direction: s.direction }, i, topic);
    return section;
  }).filter((s) => s.text);
  if (!sections.length) throw new Error('The AI returned no script sections.');
  return { topic, language, mode: tpl ? tpl.mode : mode, ...(tpl ? { templateId: tpl.id } : {}), sections, source: out.provider, provider: out.provider, model: out.model, ...(out.modelNote ? { modelNote: out.modelNote } : {}) };
}

/**
 * AI platform SEO. Returns [{platform, title, description, tags, hashtags}]
 * for youtube/instagram/facebook, normalised (missing platforms filled from
 * the offline template so the shape is always complete).
 */
async function aiSeo({ project, config, template = null }) {
  const cfg = asConfig(config);
  const tpl = template && typeof template === 'object' ? template
    : videoTemplates.templateById(template || project.templateId
      || (project.options && project.options.templateId));
  const scriptText = (project.script?.sections || []).map((s) => s.text).join(' ').slice(0, 2000);
  const prompt = `Write publishing SEO for a short-form vertical video.
Topic: "${project.topic || ''}"
Mode: ${project.mode || 'explainer'}. Language: ${project.language || 'hi'}.${tpl ? `\nVideo template: ${tpl.name}. Prefer these hashtags where relevant: ${tpl.seoHashtags.join(' ')}. Search-tag hints: ${tpl.seoTags.join(', ')}.` : ''}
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

// ---------- scene images (AI backgrounds) ----------

const IMAGE_MODELS = {
  gemini: process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image',
  openai: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1',
};
const IMAGE_PROVIDERS = Object.keys(IMAGE_MODELS);

function imageUnsupportedError(provider) {
  const name = providerInfo(provider)?.name || provider || 'That provider';
  const err = new Error(
    `${name} cannot generate scene images here. AI scene images need a Gemini or OpenAI key — ` +
    'add one in Settings (Bring Your Own Key), or turn off AI images.');
  err.code = 'IMAGE_PROVIDER_UNSUPPORTED';
  err.status = 400;
  return err;
}

function extForMime(mimeType) {
  const m = String(mimeType || '').toLowerCase();
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('webp')) return 'webp';
  return 'png';
}

/**
 * Generate one scene background image.
 * @param {object} args {prompt, config, imageModel}
 *   config: resolved BYOK config (or {key, provider}); imageModel overrides
 *   the provider default (x-image-model header on the server side).
 * @returns {Promise<{buffer: Buffer, mimeType: string, ext: string, model: string, provider: string}>}
 * Throws clear errors for unsupported provider / no key / quota / bad key.
 * The key is used for this request only and never logged or stored.
 */
async function generateSceneImage({ prompt, config, imageModel } = {}) {
  const cfg = asConfig(config);
  const text = String(prompt || '').trim();
  if (!text) {
    const err = new Error('An image prompt is required to generate a scene image.');
    err.code = 'IMAGE_PROMPT_REQUIRED';
    err.status = 400;
    throw err;
  }
  if (!cfg.configured || !cfg.key) {
    const err = new Error(
      'No API key available for AI scene images. Add a Gemini or OpenAI key in Settings ' +
      '(Bring Your Own Key), or set GEMINI_API_KEY on the server.');
    err.code = 'NO_IMAGE_KEY';
    err.status = 400;
    throw err;
  }
  if (!IMAGE_PROVIDERS.includes(cfg.provider)) throw imageUnsupportedError(cfg.provider);
  const model = cleanModel(imageModel || cfg.imageModel || '') || IMAGE_MODELS[cfg.provider];

  if (cfg.provider === 'gemini') {
    const out = await fetchJson(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
      }),
    }, cfg.provider, model, cfg.key);
    const parts = out?.candidates?.[0]?.content?.parts || [];
    const part = parts.find((p) => p.inlineData?.data);
    if (!part) {
      const said = parts.map((p) => p.text || '').join(' ').trim().slice(0, 200);
      const err = new Error(
        `Gemini image model "${model}" returned no image${said ? `: ${scrub(said, cfg.key)}` : ''}. ` +
        'Try again, rephrase the prompt, or pick another image model in Settings.');
      err.code = 'IMAGE_EMPTY';
      err.status = 502;
      throw err;
    }
    const mimeType = part.inlineData.mimeType || 'image/png';
    return {
      buffer: Buffer.from(part.inlineData.data, 'base64'),
      mimeType, ext: extForMime(mimeType), model, provider: cfg.provider,
    };
  }

  // OpenAI images API.
  const out = await fetchJson('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
    body: JSON.stringify({ model, prompt: text, size: '1024x1536', n: 1 }),
  }, cfg.provider, model, cfg.key);
  const b64 = out?.data?.[0]?.b64_json;
  if (!b64) {
    const err = new Error(
      `OpenAI image model "${model}" returned no image. Try again, rephrase the prompt, ` +
      'or pick another image model in Settings.');
    err.code = 'IMAGE_EMPTY';
    err.status = 502;
    throw err;
  }
  return {
    buffer: Buffer.from(b64, 'base64'),
    mimeType: 'image/png', ext: 'png', model, provider: cfg.provider,
  };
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
function resolveTtsConfig({ ttsKey, ttsProvider, ttsModel, llmConfig } = {}) {
  const key = cleanKey(ttsKey || '');
  const override = isValidProvider(ttsProvider) ? String(ttsProvider).toLowerCase() : '';
  // User-selected TTS model (from dynamic discovery); generation falls
  // back to the known-good default TTS model if this one 404s.
  const model = cleanModel(ttsModel || '');
  if (key) {
    const provider = override || detectProvider(key) || '';
    if (provider === 'gemini' || provider === 'openai') return { key, provider, model };
    return {
      error: `The voiceover key looks like a ${provider ? (providerInfo(provider)?.name || provider) : 'unknown-provider'} key, ` +
        'which does not support text-to-speech here. Add a Gemini or OpenAI key for voiceover.',
    };
  }
  const cfg = llmConfig ? asConfig(llmConfig) : resolveConfig({});
  if (override && override !== cfg.provider) {
    if (override === 'gemini' && serverKeyConfigured()) {
      return { key: cleanKey(process.env.GEMINI_API_KEY), provider: 'gemini', model };
    }
    return {
      error: `No ${providerInfo(override)?.name || override} key available for voiceover. ` +
        'Add a Gemini or OpenAI key for voiceover (separate TTS key in Settings), or switch provider.',
    };
  }
  if (cfg.configured && (cfg.provider === 'gemini' || cfg.provider === 'openai')) {
    return { key: cfg.key, provider: cfg.provider, model };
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

async function geminiVoiceover({ sections, voice, language, key, model }) {
  const geminiVoice = geminiVoiceFor(voice);
  const langCode = language === 'en' ? 'en-IN' : 'hi-IN';
  const chunks = chunkNarration(sections, 3);
  const chosen = cleanModel(model || '') || TTS_MODEL;
  async function run(ttsModel) {
    const pcmParts = [];
    for (const chunk of chunks) {
      const direction = [
        `Narrate in ${langCode} as ONE single adult male narrator with a deep, consistent male voice throughout.`,
        'The bracketed words like [dramatic] are delivery directions — do not speak them.',
        '',
        chunk.join('\n'),
      ].join('\n');
      const json = await fetchJson(`${GEMINI_BASE}/models/${encodeURIComponent(ttsModel)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: direction }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: geminiVoice } } },
          },
        }),
      }, 'gemini', ttsModel, key);
      const part = json?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!part) throw new Error('Gemini TTS returned no audio for a chunk. Try again.');
      pcmParts.push(Buffer.from(part.inlineData.data, 'base64'));
    }
    return pcmParts;
  }
  let usedModel = chosen;
  let modelNote = null;
  let pcmParts;
  try {
    pcmParts = await run(chosen);
  } catch (err) {
    if (err.providerStatus !== 404 || chosen === TTS_MODEL) throw err;
    // Selected (discovered) TTS model unavailable on this key — retry once
    // on the known-good default, same safety net as text generation.
    pcmParts = await run(TTS_MODEL);
    usedModel = TTS_MODEL;
    modelNote = `TTS model "${chosen}" was not found, so "${TTS_MODEL}" was used instead. Update the TTS model in Settings.`;
  }
  const wav = pcmToWav(Buffer.concat(pcmParts));
  return { audio: wav, wav, ext: 'wav', contentType: 'audio/wav', requests: chunks.length, voice: geminiVoice, provider: 'gemini', model: usedModel, ...(modelNote ? { modelNote } : {}), language };
}

async function openAiVoiceover({ sections, voice, language, key, model }) {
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
  const chosen = cleanModel(model || '') || OPENAI_TTS_MODEL;
  let usedModel = chosen;
  let modelNote = null;
  const parts = [];
  for (let ci = 0; ci < chunks.length; ci++) {
    const chunk = chunks[ci];
    let res;
    try {
      res = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: usedModel,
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
      const perr = providerError('openai', res.status, typeof detail === 'string' ? detail : '', usedModel, key);
      if (res.status === 404 && usedModel !== OPENAI_TTS_MODEL && !parts.length) {
        modelNote = `TTS model "${chosen}" was not found, so "${OPENAI_TTS_MODEL}" was used instead. Update the TTS model in Settings.`;
        usedModel = OPENAI_TTS_MODEL;
        ci--;
        continue;
      }
      throw perr;
    }
    parts.push(Buffer.from(await res.arrayBuffer()));
  }
  const audio = Buffer.concat(parts);
  return { audio, ext: 'mp3', contentType: 'audio/mpeg', requests: parts.length, voice: openAiVoice, provider: 'openai', model: usedModel, ...(modelNote ? { modelNote } : {}), language };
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
  if (cfg.provider === 'openai') return openAiVoiceover({ sections, voice, language, key: cfg.key, model: cfg.model });
  if (cfg.provider === 'gemini') return geminiVoiceover({ sections, voice, language, key: cfg.key, model: cfg.model });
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
  aiTopicIdeas, aiRefineTopic, aiScript, aiSeo, listModels, pickRecommendedModel, pickRecommendedTtsModel, compareModelsNewestFirst,
  generateSceneImage, IMAGE_MODELS, IMAGE_PROVIDERS,
  generateVoiceover, chunkNarration, openAiVoiceFor, geminiVoiceFor,
  TTS_MODEL, TEXT_MODEL, OPENAI_TTS_MODEL, NO_KEY_MESSAGE,
};
