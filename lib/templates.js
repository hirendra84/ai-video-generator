'use strict';
/**
 * Offline template engine.
 *
 * Everything in this file works with NO API key: topic ideas, story-first
 * scripts (hook -> escalation -> twist -> explanation), scene planning and
 * the specialist exercise/fitness mode. When GEMINI_API_KEY is set, the
 * server upgrades ideas/scripts with Gemini (see lib/gemini.js) and falls
 * back to these templates on any error.
 */
const { ensureScenesDirection } = require('./direction');
const videoTemplates = require('./video-templates');

const THEMES = {
  'UPI & Payments': [
    'UPI payment fail hone par paisa kahan jaata hai?',
    'QR code scan karte hi paisa kaise kat jaata hai?',
    'Bank holiday par bhi UPI kaise chalta hai?',
    'Galat number par bheja paisa wapas kaise milega?',
  ],
  'Phone Secrets': [
    'Kya aapka phone aapki baatein sun raha hai?',
    'Photo delete karne ke baad bhi wapas kaise aa jaati hai?',
    'Airplane mode on karne se battery kyun bachti hai?',
    'Phone garam kyun ho jaata hai charging ke time?',
  ],
  'Internet & Apps': [
    'Free app paisa kaise kamaata hai?',
    'OTP kisi ko kyun nahi batana chahiye?',
    'Incognito mode mein sach mein koi nahi dekhta?',
    'Video call mein awaaz video se pehle kyun aati hai?',
  ],
  'Bank & Security': [
    'Hacker encrypted data chura ke kya karega?',
    'ATM card clone kaise hota hai?',
    'Bank aapka password khud kyun nahi dekh sakta?',
    'SIM swap fraud kaise kaam karta hai?',
  ],
  'Daily Science': [
    'Train late kyun hoti hai — asli system kya hai?',
    'Vending machine nakli note kaise pehchanti hai?',
    'Lift mein network kyun chala jaata hai?',
    'Baarish se pehle mitti ki khushboo kyun aati hai?',
  ],
  'How Things Work': [
    'Fridge thanda kaise karta hai?',
    'Metro bina driver ke kaise chalti hai?',
    'Barcode scan hote hi price kaise pata chalta hai?',
    'Escalator ki seedhiyan gayab kahan hoti hain?',
  ],
  'Fitness & Exercise': [
    'Beginner home chest workout — no equipment needed',
    '7-minute full body workout at home',
    'Belly fat ke liye 5 best home exercises',
    'Desk par baithe-baithe posture fix karne ki exercises',
    'Push-ups sahi tareeke se kaise karein — common mistakes',
  ],
};

const FITNESS_EXERCISES = {
  chest: [
    { name: 'Wall Push-Ups', cue: 'Haath deewar par, body seedhi rakho', seconds: 30 },
    { name: 'Knee Push-Ups', cue: 'Ghuttne zameen par, chest neeche tak', seconds: 30 },
    { name: 'Standard Push-Ups', cue: 'Core tight, elbows 45 degree par', seconds: 40 },
    { name: 'Wide Push-Ups', cue: 'Haath kandhon se zyada chaade', seconds: 30 },
    { name: 'Diamond Push-Ups', cue: 'Haathon se diamond shape banao', seconds: 30 },
    { name: 'Cool Down Stretch', cue: 'Chest stretch, gehri saans lo', seconds: 20 },
  ],
  'full-body': [
    { name: 'Jumping Jacks', cue: 'Halki speed se shuru karo', seconds: 40 },
    { name: 'Bodyweight Squats', cue: 'Kulhe peeche, ghuttne pairon ki disha mein', seconds: 40 },
    { name: 'Push-Ups', cue: 'Apni capacity ke hisaab se reps', seconds: 40 },
    { name: 'Mountain Climbers', cue: 'Core tight, ghuttne chest ki taraf', seconds: 40 },
    { name: 'Plank Hold', cue: 'Body ek seedhi line mein', seconds: 40 },
    { name: 'Cool Down', cue: 'Stretch aur paani piyo', seconds: 20 },
  ],
  belly: [
    { name: 'Crunches', cue: 'Gardan par zor mat do', seconds: 40 },
    { name: 'Leg Raises', cue: 'Pair dheere upar, dheere neeche', seconds: 40 },
    { name: 'Russian Twists', cue: 'Dono taraf barabar ghoomo', seconds: 40 },
    { name: 'Bicycle Crunches', cue: 'Elbow opposite ghuttne ki taraf', seconds: 40 },
    { name: 'Plank', cue: 'Saans normal rakho', seconds: 40 },
    { name: 'Cool Down', cue: 'Stretch karke relax karo', seconds: 20 },
  ],
};

/** Built-in topic ideas, optionally filtered by theme/niche. */
function topicIdeas(theme) {
  const out = [];
  for (const [name, topics] of Object.entries(THEMES)) {
    if (theme && name.toLowerCase() !== String(theme).toLowerCase()) continue;
    for (const title of topics) out.push({ title, theme: name, source: 'template' });
  }
  return out;
}

function isFitness(topic, mode) {
  return mode === 'fitness' || /workout|exercise|fitness|push-?up|chest|belly|fat/i.test(topic || '');
}

function fitnessPlan(topic) {
  const t = (topic || '').toLowerCase();
  if (t.includes('chest') || t.includes('push')) return FITNESS_EXERCISES.chest;
  if (t.includes('belly') || t.includes('fat') || t.includes('abs')) return FITNESS_EXERCISES.belly;
  return FITNESS_EXERCISES['full-body'];
}

/**
 * Story-first script: hook mid-action -> escalation -> twist -> analogy
 * explanation -> reflective closing question. Emotion tags in [brackets]
 * are delivery directions for the TTS voice, not spoken words.
 */
function generateScript({ topic, language = 'hi', mode = 'explainer', durationSec = 60, template = null }) {
  const tpl = template && typeof template === 'object' ? template : videoTemplates.templateById(template);
  if (tpl && tpl.id === 'fitness-workout') return fitnessScript(topic, language, durationSec);
  if (tpl) return templateScript(tpl, topic, language, durationSec);
  if (isFitness(topic, mode)) return fitnessScript(topic, language, durationSec);
  if (language === 'en') {
    return {
      topic, language, mode,
      sections: [
        { beat: 'hook', emotion: 'dramatic', text: `Wait — ${topic} The answer is stranger than you think.` },
        { beat: 'escalation', emotion: 'tense', text: 'It happens to everyone, every single day, and almost nobody notices what is really going on behind the scenes.' },
        { beat: 'twist', emotion: 'intrigue', text: 'Here is the twist: the obvious explanation is wrong. The real system works completely differently.' },
        { beat: 'explanation', emotion: 'realization', text: 'Think of it like a traffic signal for information — everything waits its turn, and one small delay changes the whole flow.' },
        { beat: 'closing', emotion: 'confident', text: 'Now you know the hidden system. Have you ever noticed this happening to you?' },
      ],
    };
  }
  return {
    topic, language, mode,
    sections: [
      { beat: 'hook', emotion: 'dramatic', text: `Ruko — ${topic} Sach isse bhi zyada ajeeb hai.` },
      { beat: 'escalation', emotion: 'tense', text: 'Ye roz hota hai, har kisi ke saath, aur lagbhag koi nahi jaanta ki peeche asal mein chal kya raha hai.' },
      { beat: 'twist', emotion: 'intrigue', text: 'Lekin asli twist ye hai — jo wajah sabko lagti hai, woh galat hai. Asli system bilkul alag tareeke se kaam karta hai.' },
      { beat: 'explanation', emotion: 'realization', text: 'Ise aise samjho jaise information ke liye ek traffic signal ho — sab apni baari ka intezaar karte hain, aur ek chhoti si deri poora flow badal deti hai.' },
      { beat: 'closing', emotion: 'confident', text: 'Ab aapko iske peeche ka system pata hai. Kya aapke saath kabhi aisa hua hai?' },
    ],
  };
}

/**
 * Offline script from a video template: one section per template beat,
 * using the beat's Hindi/English fallback line (topic interpolated) and
 * its direction, so template mode still produces a structured, directed
 * script with no API key.
 */
function templateScript(template, topic, language, durationSec) {
  const sections = template.beats.map((b, i) => {
    const line = (language === 'en' ? b.en : b.hi) || b.en || b.hi || topic;
    return {
      beat: b.beat,
      emotion: b.emotion || 'confident',
      text: String(line).replaceAll('{topic}', topic),
      direction: videoTemplates.templateDirectionFor(template, b.beat, i),
    };
  });
  return {
    topic, language, mode: template.mode, durationSec,
    templateId: template.id, sections,
  };
}

function fitnessScript(topic, language, durationSec) {
  const plan = fitnessPlan(topic);
  const sections = [
    { beat: 'hook', emotion: 'confident', text: language === 'en'
      ? `${topic}. No equipment, no gym — just follow along.`
      : `${topic}. Koi equipment nahi, koi gym nahi — bas saath-saath karo.` },
  ];
  for (const ex of plan) {
    sections.push({
      beat: 'exercise', emotion: 'confident',
      text: language === 'en'
        ? `${ex.name}. ${ex.seconds} seconds. Keep your form clean and breathe.`
        : `${ex.name}. ${ex.seconds} second. Form sahi rakho aur saans lete raho. ${ex.cue}.`,
    });
  }
  sections.push({ beat: 'closing', emotion: 'confident', text: language === 'en'
    ? 'Done. Consistency beats intensity — see you tomorrow.'
    : 'Ho gaya. Roz thoda karna, kabhi-kabhi bahut karne se behtar hai. Kal phir milte hain.' });
  return { topic, language, mode: 'fitness', sections, exercises: plan };
}

/**
 * Split a script into scenes with visual prompt, on-screen text, duration.
 * Optional `count`: plan exactly that many scenes — sections are merged
 * (adjacent groups) when count < sections, or split (at sentence/word
 * boundaries, longest first) when count > sections.
 */
function planScenes(script, durationSec = 60, count, template = null) {
  const sections = (script.sections || []).filter((s) => s && String(s.text || '').trim());
  if (!sections.length) return [];
  let units = sections.map((s) => ({
    beat: s.beat, emotion: s.emotion || 'confident', text: String(s.text).trim(),
    direction: s.direction,
  }));
  const wanted = Number(count);
  if (Number.isFinite(wanted) && wanted > 0) {
    const target = Math.max(1, Math.min(30, Math.round(wanted)));
    if (target < units.length) units = mergeUnits(units, target);
    else if (target > units.length) units = splitUnits(units, target);
  }
  const tpl = template && typeof template === 'object' ? template
    : videoTemplates.templateById(template || script.templateId);
  // Duration = narration length x template pacing weight for the beat,
  // so hooks stay punchy and explanations get room to breathe.
  const weights = units.map((s, i) => Math.max(8, s.text.split(/\s+/).length)
    * videoTemplates.templateBeatWeight(tpl, s.beat, i));
  const total = weights.reduce((a, b) => a + b, 0);
  const scenes = units.map((s, i) => ({
    id: `scene-${i + 1}`,
    beat: s.beat,
    narration: s.text,
    emotion: s.emotion || 'confident',
    visualPrompt: visualFor(script, s),
    onScreenText: onScreenFor(s),
    durationSec: Math.max(3, Math.round((weights[i] / total) * durationSec)),
    status: 'planned',
    // Direction from the script section (AI path) is preserved and
    // validated; missing fields fall back to the video template's
    // direction defaults, then deterministic derivation.
    direction: (() => {
      const dir = {
        ...videoTemplates.templateDirectionFor(tpl, s.beat, i),
        ...(s.direction || {}),
      };
      // Split units share the parent section's direction; rotate the
      // cast/set through the template world so they do not look cloned.
      if (tpl && units.slice(0, i).some((u) => u.beat === s.beat)) {
        dir.character = tpl.characters[i % tpl.characters.length];
        dir.background = tpl.backgrounds[i % tpl.backgrounds.length];
      }
      return dir;
    })(),
  }));
  return ensureScenesDirection(scenes, script.topic || '');
}

/** Merge adjacent narration units into exactly `target` groups. */
function mergeUnits(units, target) {
  const out = [];
  for (let i = 0; i < target; i++) {
    const start = Math.floor((i * units.length) / target);
    const end = Math.max(start + 1, Math.floor(((i + 1) * units.length) / target));
    const group = units.slice(start, end);
    out.push({
      beat: group[0].beat,
      emotion: group[0].emotion,
      text: group.map((u) => u.text).join(' '),
      direction: group[0].direction,
    });
  }
  return out;
}

/** Split narration units (longest first) until there are exactly `target`. */
function splitUnits(units, target) {
  const out = units.map((u) => ({ ...u }));
  let guard = 0;
  while (out.length < target && guard++ < 200) {
    let idx = -1;
    let most = 3; // need at least 4 words to split sensibly
    out.forEach((u, i) => {
      const words = u.text.split(/\s+/).filter(Boolean).length;
      if (words > most) { most = words; idx = i; }
    });
    if (idx === -1) break;
    const [a, b] = splitText(out[idx].text);
    if (!a || !b) break;
    out.splice(idx, 1, { ...out[idx], text: a }, { ...out[idx], text: b });
  }
  // Extremely short scripts: pad by repeating the closing line's beat so the
  // requested count is still honoured.
  while (out.length < target) {
    const last = out[out.length - 1];
    out.push({ beat: last.beat, emotion: last.emotion, text: last.text });
  }
  return out;
}

/** Split text near its middle, preferring a sentence boundary. */
function splitText(text) {
  const sentences = String(text).match(/[^.!?।]+[.!?।]?\s*/g)?.map((s) => s.trim()).filter(Boolean) || [];
  if (sentences.length >= 2) {
    const total = sentences.join(' ').length;
    let acc = 0;
    let cut = 1;
    for (let i = 0; i < sentences.length - 1; i++) {
      acc += sentences[i].length;
      cut = i + 1;
      if (acc >= total / 2) break;
    }
    return [sentences.slice(0, cut).join(' '), sentences.slice(cut).join(' ')];
  }
  const words = String(text).split(/\s+/).filter(Boolean);
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

function visualFor(script, section) {
  if (script.mode === 'fitness') {
    return `Flat 3D animated character demonstrating the exercise at home, clean minimal room, bold colours, vertical 9:16, scene: ${section.text.slice(0, 80)}`;
  }
  const base = 'Flat bean-head characters in a colourful cel-shaded 3D world, constant camera motion, vertical 9:16';
  const byBeat = {
    hook: 'character frozen mid-action, dramatic zoom-in, question mark elements floating',
    escalation: 'chaos escalating around the character, objects multiplying, camera orbiting',
    twist: 'everything stops, spotlight on the hidden mechanism, camera push-in',
    explanation: 'clean diagram-style analogy scene, labelled parts assembling',
    closing: 'character looking at camera, biggest spectacle of the video behind them',
  };
  return `${base}; ${byBeat[section.beat] || 'character acting out the narration literally'}; topic: ${script.topic}`;
}

function onScreenFor(section) {
  const words = section.text.replace(/[^\p{L}\p{N}\s-]/gu, '').split(/\s+/).filter(Boolean);
  return words.slice(0, 5).join(' ').toUpperCase();
}

/** Publishing package (title/caption/hashtags) per platform. */
function publishingPackages(project) {
  const topic = project.topic || 'New video';
  const tpl = projectTemplate(project);
  const tags = tpl ? [...new Set([...tpl.seoHashtags, '#Shorts', '#Reels'])].slice(0, 8)
    : ['#Shorts', '#Reels', '#TechFacts', '#IndieExplainer'];
  if (project.mode === 'fitness') tags.splice(2, 1, '#HomeWorkout', '#Fitness');
  const caption = `${topic}\n\nPoora sach video mein hai. Kya aapke saath kabhi aisa hua hai? Comment mein batao!\n\n${tags.join(' ')}`;
  return ['YouTube Shorts', 'Instagram Reels', 'Facebook Reels'].map((platform) => ({
    platform,
    platformId: platform.split(' ')[0].toLowerCase(),
    title: topic.length > 90 ? topic.slice(0, 87) + '...' : topic,
    caption,
    description: caption,
    tags: topicTags(project),
    hashtags: tags,
    status: 'draft',
    instructions: `Download the MP4 from Completed Videos, open the ${platform.split(' ')[0]} app, upload as a vertical video, paste the caption, and publish. Auto-posting is intentionally not faked — publishing stays a manual, approved step.`,
  }));
}

const SEO_PLATFORMS = ['youtube', 'instagram', 'facebook'];
const PLATFORM_LABELS = { youtube: 'YouTube Shorts', instagram: 'Instagram Reels', facebook: 'Facebook Reels' };

function projectTemplate(project) {
  return videoTemplates.templateById(
    (project && (project.templateId || (project.options && project.options.templateId))) || '');
}

function topicTags(project) {
  const words = String(project.topic || '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 6);
  const base = project.mode === 'fitness'
    ? ['home workout', 'fitness', 'exercise at home', 'no equipment workout']
    : ['tech facts', 'explained in hindi', 'how it works', 'daily science', 'indie explainer'];
  const tpl = projectTemplate(project);
  return [...new Set([...words.map((w) => w.toLowerCase()), ...(tpl ? tpl.seoTags : []), ...base])].slice(0, 12);
}

function topicHashtags(project) {
  const tpl = projectTemplate(project);
  if (tpl) return [...new Set([...tpl.seoHashtags, '#Shorts', '#Reels'])].slice(0, 8);
  const tags = project.mode === 'fitness'
    ? ['#Shorts', '#Reels', '#HomeWorkout', '#Fitness', '#WorkoutAtHome']
    : ['#Shorts', '#Reels', '#TechFacts', '#ExplainedInHindi', '#IndieExplainer'];
  return tags;
}

/** Offline platform SEO packages: [{platform, title, description, tags, hashtags}]. */
function templateSeo(project) {
  const topic = project.topic || 'New video';
  const title = topic.length > 90 ? topic.slice(0, 87) + '...' : topic;
  const tags = topicTags(project);
  const hashtags = topicHashtags(project);
  const hook = project.language === 'en'
    ? `${topic}\n\nThe full story is in the video. Has this ever happened to you? Tell us in the comments!`
    : `${topic}\n\nPoora sach video mein hai. Kya aapke saath kabhi aisa hua hai? Comment mein batao!`;
  return SEO_PLATFORMS.map((platform) => ({
    platform,
    title,
    description: platform === 'youtube' ? `${hook}\n\n${hashtags.join(' ')}` : hook,
    tags: [...tags],
    hashtags: [...hashtags],
  }));
}

function cleanStringArray(value, { hashtag = false, max = 15 } = {}) {
  const list = Array.isArray(value)
    ? value
    : (typeof value === 'string' ? value.split(/[,\n]/) : []);
  const out = [];
  for (const item of list) {
    let s = String(item || '').trim();
    if (!s) continue;
    if (hashtag) {
      s = s.replace(/\s+/g, '');
      if (!s.startsWith('#')) s = `#${s}`;
    } else {
      s = s.replace(/^#+/, '').trim();
    }
    if (s && s !== '#' && !out.includes(s)) out.push(s.slice(0, 60));
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Normalise SEO input (AI output or user edits) into the canonical shape:
 * exactly one entry per platform, missing fields filled from the template.
 */
function normalizeSeo(input, project = {}) {
  const fallback = templateSeo(project);
  const byPlatform = {};
  for (const entry of Array.isArray(input) ? input : []) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = String(entry.platform || '').toLowerCase();
    const platform = SEO_PLATFORMS.find((p) => raw.includes(p));
    if (platform && !byPlatform[platform]) byPlatform[platform] = entry;
  }
  return SEO_PLATFORMS.map((platform, i) => {
    const entry = byPlatform[platform] || {};
    const fb = fallback[i];
    const title = String(entry.title || '').trim().slice(0, 100) || fb.title;
    const description = String(entry.description || entry.caption || '').trim().slice(0, 5000) || fb.description;
    const tags = cleanStringArray(entry.tags, { max: 15 });
    const hashtags = cleanStringArray(entry.hashtags, { hashtag: true, max: 12 });
    return {
      platform,
      title,
      description,
      tags: tags.length ? tags : fb.tags,
      hashtags: hashtags.length ? hashtags : fb.hashtags,
    };
  });
}

/** Publishing packages derived from SEO entries (keeps the legacy shape). */
function publishingFromSeo(seo) {
  return (Array.isArray(seo) ? seo : []).map((entry) => {
    const label = PLATFORM_LABELS[entry.platform] || entry.platform;
    const caption = entry.hashtags?.length && !entry.description.includes(entry.hashtags[0])
      ? `${entry.description}\n\n${entry.hashtags.join(' ')}`
      : entry.description;
    return {
      platform: label,
      platformId: entry.platform,
      title: entry.title,
      caption,
      description: entry.description,
      tags: entry.tags || [],
      hashtags: entry.hashtags || [],
      status: 'draft',
      instructions: `Publish directly from the studio with your ${label.split(' ')[0]} token (Settings), or download the MP4 from Completed Videos and upload it in the ${label.split(' ')[0]} app with this caption.`,
    };
  });
}

module.exports = {
  THEMES, topicIdeas, generateScript, templateScript, planScenes, publishingPackages, isFitness, projectTemplate,
  SEO_PLATFORMS, PLATFORM_LABELS, templateSeo, normalizeSeo, publishingFromSeo,
};
