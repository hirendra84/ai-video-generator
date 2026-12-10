'use strict';
/**
 * Backwards-compatible Gemini entry point.
 *
 * The studio is now multi-provider (see lib/llm.js); this module simply
 * re-exports the LLM layer so any older import of lib/gemini.js keeps
 * working, including the legacy `x-gemini-api-key` BYOK flow
 * (hasKey/resolveKey/aiTopicIdeas/aiScript/generateVoiceover with a bare
 * Gemini key string, TTS_MODEL/TEXT_MODEL constants).
 */
const llm = require('./llm');

module.exports = {
  hasKey: llm.hasKey,
  resolveKey: llm.resolveKey,
  aiTopicIdeas: llm.aiTopicIdeas,
  aiScript: llm.aiScript,
  generateVoiceover: llm.generateVoiceover,
  TTS_MODEL: llm.TTS_MODEL,
  TEXT_MODEL: llm.TEXT_MODEL,
};
