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
function generateScript({ topic, language = 'hi', mode = 'explainer', durationSec = 60 }) {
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

/** Split a script into scenes with visual prompt, on-screen text, duration. */
function planScenes(script, durationSec = 60) {
  const sections = script.sections || [];
  const weights = sections.map((s) => Math.max(8, s.text.split(/\s+/).length));
  const total = weights.reduce((a, b) => a + b, 0);
  return sections.map((s, i) => ({
    id: `scene-${i + 1}`,
    beat: s.beat,
    narration: s.text,
    emotion: s.emotion || 'confident',
    visualPrompt: visualFor(script, s),
    onScreenText: onScreenFor(s),
    durationSec: Math.max(4, Math.round((weights[i] / total) * durationSec)),
    status: 'planned',
  }));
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
  const tags = ['#Shorts', '#Reels', '#TechFacts', '#IndieExplainer'];
  if (project.mode === 'fitness') tags.splice(2, 1, '#HomeWorkout', '#Fitness');
  const caption = `${topic}\n\nPoora sach video mein hai. Kya aapke saath kabhi aisa hua hai? Comment mein batao!\n\n${tags.join(' ')}`;
  return ['YouTube Shorts', 'Instagram Reels', 'Facebook Reels'].map((platform) => ({
    platform,
    title: topic.length > 90 ? topic.slice(0, 87) + '...' : topic,
    caption,
    hashtags: tags,
    status: 'draft',
    instructions: `Download the MP4 from Completed Videos, open the ${platform.split(' ')[0]} app, upload as a vertical video, paste the caption, and publish. Auto-posting is intentionally not faked — publishing stays a manual, approved step.`,
  }));
}

module.exports = { THEMES, topicIdeas, generateScript, planScenes, publishingPackages, isFitness };
