'use strict';
/**
 * Scene direction: the shared character-animation contract.
 *
 * Every scene carries `direction = {character, expression, action,
 * background, prop, camera}` with values from the enums below. The browser
 * character renderer, the ToonKit server renderer and the AI script prompt
 * all speak this vocabulary, so a scene directed once renders everywhere.
 *
 * normalizeDirection() fills/validates a direction deterministically:
 * explicit valid values win; missing/invalid ones are derived from keyword
 * detection over the narration / on-screen text / topic (train -> station
 * + train, paisa -> money, saanp -> cobra, ...), the scene emotion, and a
 * seeded rotation so consecutive scenes vary instead of repeating one pose.
 */

const CHARACTERS = ['hero', 'friend', 'officer', 'woman', 'kid', 'elder', 'merchant', 'scientist'];
const EXPRESSIONS = ['happy', 'shocked', 'thinking', 'angry', 'sad', 'confident', 'neutral', 'scared', 'excited'];
const ACTIONS = ['walk', 'point', 'jump', 'shrug', 'celebrate', 'think', 'run', 'sit', 'wave', 'talk', 'phone', 'hold'];
const BACKGROUNDS = ['city', 'station', 'office', 'home', 'market', 'village', 'studio', 'nature', 'night'];
const PROPS = ['none', 'phone', 'money', 'cobra', 'train', 'laptop', 'chart', 'coin', 'bag', 'book'];
const CAMERAS = ['static', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'orbit'];

const ENUMS = {
  character: CHARACTERS,
  expression: EXPRESSIONS,
  action: ACTIONS,
  background: BACKGROUNDS,
  prop: PROPS,
  camera: CAMERAS,
};

/** Script emotion tags (TTS delivery) -> facial expression. */
const EMOTION_TO_EXPRESSION = {
  dramatic: 'shocked',
  tense: 'scared',
  intrigue: 'thinking',
  realization: 'excited',
  confident: 'confident',
  happy: 'happy',
  sad: 'sad',
  angry: 'angry',
  scared: 'scared',
  neutral: 'neutral',
};

/**
 * Keyword rules, checked in order against narration + on-screen text +
 * topic (lowercased). Devanagari spellings included because Hindi scripts
 * arrive in Devanagari from the AI path and Roman from the templates.
 * `background`/`prop`/`character`/`action`/`expression` are hints — only
 * fields not already set explicitly are filled from a match.
 */
const KEYWORD_RULES = [
  { re: /train|railway|station|metro|platform|ट्रेन|रेल|स्टेशन|मेट्रो/, background: 'station', prop: 'train' },
  { re: /cobra|saanp|saamp|snake|naag|साँप|सांप|कोबरा|नाग/, prop: 'cobra', expression: 'scared' },
  { re: /phone|mobile|smartphone|call|फोन|मोबाइल|कॉल/, prop: 'phone', action: 'phone' },
  { re: /paisa|paise|money|cash|rupaye|rupee|inaam|reward|पैसा|पैसे|रुपये|इनाम|नकद/, prop: 'money', background: 'market' },
  { re: /coin|sikka|सिक्का/, prop: 'coin' },
  { re: /bank|office|atm|card|password|hacker|बैंक|ऑफिस|कार्ड|पासवर्ड/, background: 'office', prop: 'laptop' },
  { re: /laptop|computer|internet|app|website|online|लैपटॉप|कंप्यूटर|इंटरनेट|ऐप/, prop: 'laptop', background: 'office' },
  { re: /chart|graph|data|report|price|rate|चार्ट|ग्राफ|डेटा/, prop: 'chart' },
  { re: /bazaar|market|dukaan|shop|vendor|बाज़ार|बाजार|दुकान/, background: 'market', character: 'merchant' },
  { re: /gaon|village|kisan|farmer|khet|गाँव|गांव|किसान|खेत/, background: 'village' },
  { re: /police|officer|afsar|inspector|पुलिस|अफसर|अधिकारी/, character: 'officer' },
  { re: /scientist|lab|experiment|research|वैज्ञानिक|प्रयोग/, character: 'scientist', background: 'studio' },
  { re: /bachcha|bacha|kid|child|school|बच्चा|बच्चे|स्कूल/, character: 'kid' },
  { re: /dada|dadi|buddha|elder|old man|दादा|दादी|बूढ़ा/, character: 'elder' },
  { re: /ghar|home|kitchen|fridge|room|घर|रसोई|फ्रिज/, background: 'home' },
  { re: /raat|night|andhera|रात|अंधेरा/, background: 'night' },
  { re: /ped|tree|baarish|rain|mausam|weather|पेड़|बारिश|मौसम/, background: 'nature' },
  { re: /sheher|city|traffic|road|sadak|शहर|ट्रैफिक|सड़क/, background: 'city' },
  { re: /kitaab|book|padhai|study|किताब|पढ़ाई/, prop: 'book' },
  { re: /bag|jhola|shopping|बैग|झोला/, prop: 'bag' },
  { re: /workout|exercise|push-?up|fitness|gym/, background: 'home', action: 'jump', expression: 'excited' },
];

/** Small deterministic string hash (FNV-1a) for seeded variation. */
function hashSeed(str) {
  let h = 0x811c9dc5;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Pick from a list by hashing seed+index+salt (deterministic, varied).
 *  A splitmix-style finalizer decorrelates the low bits FNV leaves similar
 *  for near-identical inputs, which otherwise repeats one value per field. */
function pick(list, seed, index, salt) {
  let h = hashSeed(`${seed}:${index}:${salt}`);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return list[h % list.length];
}

function valid(field, value) {
  const v = String(value || '').trim().toLowerCase();
  return ENUMS[field].includes(v) ? v : null;
}

/**
 * Normalise one scene's direction.
 * @param {object} scene - may carry .direction, .narration/.text,
 *   .onScreenText, .emotion, .beat
 * @param {number} index - scene position (drives rotation)
 * @param {string} topic - project topic (keyword source + seed)
 * @returns {{character,expression,action,background,prop,camera}}
 */
function normalizeDirection(scene = {}, index = 0, topic = '') {
  const given = (scene && typeof scene.direction === 'object' && scene.direction) || {};
  const i = Math.max(0, Math.floor(Number(index) || 0));
  const seed = hashSeed(topic || scene.narration || scene.text || 'studio');
  const haystack = [scene.narration, scene.text, scene.onScreenText]
    .filter(Boolean).join(' ').toLowerCase();
  const topicText = String(topic || '').toLowerCase();

  // Keyword hints: first matching rule wins per field. Scene text is the
  // primary source; topic hints only fill gaps on alternate scenes, so a
  // "train" topic gets station/train shots without every scene looking
  // identical (the character hint, e.g. officer, applies throughout).
  const hintsFrom = (text) => {
    const out = {};
    for (const rule of KEYWORD_RULES) {
      if (!rule.re.test(text)) continue;
      for (const field of Object.keys(ENUMS)) {
        if (rule[field] && out[field] === undefined) out[field] = rule[field];
      }
    }
    return out;
  };
  const hints = hintsFrom(haystack);
  const topicHints = hintsFrom(topicText);
  for (const field of Object.keys(ENUMS)) {
    if (hints[field] !== undefined || topicHints[field] === undefined) continue;
    if (field === 'character' || i % 2 === 0) hints[field] = topicHints[field];
  }

  // Beat-aware defaults: hook grabs, explanation points at the diagram,
  // closing addresses the camera.
  const beat = String(scene.beat || '').toLowerCase();
  const beatDefaults = {
    hook: { action: 'jump', expression: 'shocked', camera: 'zoom-in' },
    escalation: { action: 'run', camera: 'pan-right' },
    twist: { action: 'point', expression: 'shocked', camera: 'zoom-in' },
    explanation: { action: 'point', expression: 'thinking', background: 'studio', camera: 'orbit' },
    exercise: { action: 'jump', expression: 'excited', background: 'home', camera: 'static' },
    closing: { action: 'wave', expression: 'confident', camera: 'zoom-out' },
  }[beat] || {};

  const emotionExpr = EMOTION_TO_EXPRESSION[String(scene.emotion || '').toLowerCase()] || null;

  const direction = {
    character: valid('character', given.character) || hints.character
      || (i === 0 ? 'hero' : pick(['hero', 'friend', 'hero', 'woman', 'hero', 'kid', 'elder', 'merchant'], seed, i, 1)),
    expression: valid('expression', given.expression) || hints.expression || emotionExpr
      || beatDefaults.expression
      || pick(['happy', 'confident', 'thinking', 'excited', 'neutral'], seed, i, 2),
    action: valid('action', given.action) || hints.action || beatDefaults.action
      || pick(['talk', 'point', 'walk', 'shrug', 'wave', 'think', 'hold', 'celebrate'], seed, i, 3),
    background: valid('background', given.background) || hints.background || beatDefaults.background
      || pick(['city', 'market', 'home', 'village', 'office', 'nature', 'studio'], seed, i, 4),
    prop: valid('prop', given.prop) || hints.prop
      || (i % 3 === 2 ? pick(['chart', 'coin', 'book', 'bag'], seed, i, 5) : 'none'),
    camera: valid('camera', given.camera) || beatDefaults.camera
      || pick(['zoom-in', 'pan-left', 'orbit', 'pan-right', 'zoom-out', 'static'], seed, i, 6),
  };

  // Keep action/prop coherent: phoning needs a phone in hand, holding
  // needs something to hold.
  if (direction.action === 'phone' && direction.prop === 'none') direction.prop = 'phone';
  if (direction.prop === 'phone' && !valid('action', given.action) && direction.action === 'hold') {
    direction.action = 'phone';
  }
  if (direction.action === 'hold' && direction.prop === 'none') direction.prop = 'bag';
  return direction;
}

/**
 * Ensure every scene has a valid, varied direction (mutates + returns the
 * array). Adjacent scenes never repeat the exact same action+camera pair:
 * if rotation/keywords collide, the later scene's camera advances.
 */
function ensureScenesDirection(scenes, topic = '') {
  if (!Array.isArray(scenes)) return scenes;
  scenes.forEach((scene, i) => {
    if (!scene || typeof scene !== 'object') return;
    scene.direction = normalizeDirection(scene, i, topic);
    const prev = scenes[i - 1]?.direction;
    if (prev && prev.action === scene.direction.action && prev.camera === scene.direction.camera) {
      const idx = CAMERAS.indexOf(scene.direction.camera);
      scene.direction.camera = CAMERAS[(idx + 1) % CAMERAS.length];
    }
  });
  return scenes;
}

module.exports = {
  CHARACTERS, EXPRESSIONS, ACTIONS, BACKGROUNDS, PROPS, CAMERAS, ENUMS,
  EMOTION_TO_EXPRESSION, normalizeDirection, ensureScenesDirection, hashSeed,
};
