'use strict';
/**
 * Gemini integration (optional) — Bring Your Own Key (BYOK).
 *
 * - Topic ideas + script enhancement via Gemini text model.
 * - Voiceover via Gemini TTS (gemini-2.5-flash-preview-tts), voice "Orus"
 *   by default, chunked into a few requests to respect free-tier quotas
 *   (~10 TTS requests/day). Emotion tags become delivery directions.
 *
 * Key resolution per request: the user's own key (sent by their browser in
 * the `x-gemini-api-key` header, stored only in their localStorage) wins;
 * otherwise the optional server fallback process.env.GEMINI_API_KEY is used.
 * A key is never logged, stored on the server, or returned to the browser.
 */

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';
const TTS_MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';

const NO_KEY_MESSAGE =
  'No Gemini API key available. Add your own free key in Settings (Bring Your Own Key), ' +
  'or set GEMINI_API_KEY on the server.';

/** Effective key for a request: user's BYOK key first, server env fallback. */
function resolveKey(apiKey) {
  return apiKey || process.env.GEMINI_API_KEY || '';
}

function hasKey(apiKey) {
  return Boolean(resolveKey(apiKey));
}

async function callGemini(model, body, apiKey) {
  const key = resolveKey(apiKey);
  if (!key) throw new Error(NO_KEY_MESSAGE);
  const res = await fetch(`${API_BASE}/models/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': key,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = res.status === 429
      ? 'Gemini quota exceeded (HTTP 429). Free-tier TTS allows roughly 10 requests/day; try again after the daily reset.'
      : (res.status === 400 || res.status === 401 || res.status === 403)
        ? `Gemini rejected the API key (HTTP ${res.status}). Check the key you saved in Settings, or create a fresh free key at aistudio.google.com/apikey.`
        : `Gemini API error (HTTP ${res.status})`;
    throw new Error(detail);
  }
  return res.json();
}

function textFromResponse(json) {
  const parts = json?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || '').join('').trim();
}

/** AI topic ideas for a niche/theme. Returns [{title, theme, source}]. */
async function aiTopicIdeas(theme, apiKey) {
  const prompt = `Give me 8 short-form vertical video topic ideas for the niche "${theme || 'technology explainers'}".
Each idea must be a curiosity hook a viewer cannot scroll past (a question or a surprising claim), suitable for a 60-second Hindi explainer reel.
Return ONLY a JSON array of strings, no markdown fences.`;
  const json = await callGemini(TEXT_MODEL, {
    contents: [{ parts: [{ text: prompt }] }],
  }, apiKey);
  const raw = textFromResponse(json).replace(/^```(?:json)?|```$/gm, '').trim();
  const arr = JSON.parse(raw);
  return arr.map((title) => ({ title: String(title), theme: theme || 'AI ideas', source: 'gemini' }));
}

/**
 * AI-enhanced story-first script. Returns sections in the same shape as
 * lib/templates.js: [{beat, emotion, text}].
 */
async function aiScript({ topic, language = 'hi', mode = 'explainer', durationSec = 60, apiKey }) {
  const lang = language === 'en' ? 'English' : 'Hindi (Devanagari script)';
  const prompt = `Write a story-first short-form video script in ${lang} on the topic: "${topic}".
Mode: ${mode}. Target length: about ${durationSec} seconds of narration.
Structure exactly 5 sections: hook (start mid-action, no greeting), escalation, twist, explanation (use a simple analogy), closing (reflective question, NO call-to-action outro).
Return ONLY a JSON array of objects with keys "beat", "emotion" (one of dramatic, tense, intrigue, realization, confident), and "text". No markdown fences.`;
  const json = await callGemini(TEXT_MODEL, {
    contents: [{ parts: [{ text: prompt }] }],
  }, apiKey);
  const raw = textFromResponse(json).replace(/^```(?:json)?|```$/gm, '').trim();
  const sections = JSON.parse(raw);
  if (!Array.isArray(sections) || sections.length === 0) throw new Error('Gemini returned no script sections');
  return { topic, language, mode, sections, source: 'gemini' };
}

/** Split narration into ~3 chunks so one reel costs ~3 TTS requests. */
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

/**
 * Generate voiceover WAV for script sections.
 * Returns { wav: Buffer, requests: number, voice, language }.
 * Throws a clear error when the key is missing or quota is exhausted.
 */
async function generateVoiceover({ sections, voice = 'Orus', language = 'hi', apiKey }) {
  if (!hasKey(apiKey)) {
    throw new Error('No Gemini API key available for voiceover. Add your own free key in Settings (Bring Your Own Key), or set GEMINI_API_KEY on the server.');
  }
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
    const json = await callGemini(TTS_MODEL, {
      contents: [{ parts: [{ text: direction }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
        },
      },
    }, apiKey);
    const part = json?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!part) throw new Error('Gemini TTS returned no audio for a chunk');
    pcmParts.push(Buffer.from(part.inlineData.data, 'base64'));
  }
  return { wav: pcmToWav(Buffer.concat(pcmParts)), requests: chunks.length, voice, language };
}

module.exports = { hasKey, resolveKey, aiTopicIdeas, aiScript, generateVoiceover, TTS_MODEL, TEXT_MODEL };
