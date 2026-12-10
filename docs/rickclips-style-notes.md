# Ricks Clips — Animation Style Research & Build Spec for @indieexplainer

Researched 2026-12-10. Purpose: adapt the *motion and storytelling craft* of Ricks Clips
to Hirendra's code-based pipeline (Remotion + Three.js) — not to clone his characters,
stories or branding. Note the caution from analysts of this niche: YouTube's
inauthentic-content policy is a live risk for mass-produced lookalike channels, so the
traits below should be absorbed into IndieExplainer's own identity (dark navy, flat
characters, top pill labels, Hindi subtitle pill), with original stories and scripts.

---

## 1. Channel identity

- **Channel:** "Ricks Clips" — handle **@RicksClips3000** on YouTube.
  Bio: "Hey I'm Rick! Just a regular guy who loves doing voiceovers."
- **What it makes:** narrated "3D stick stories" — flat 2D stick/bean-head characters
  acting inside a 3D-rendered world, telling true-story / history / science anecdotes
  with a trick and a twist. Mostly Shorts (~40–66 s), plus some 1–4 min videos.
- **Scale signals (screenshots/reports, Nov–Dec 2026):** ~150 videos; subscriber count
  seen at 112K → 152K → 169K → 226K across Nov 10 – Dec 3 screenshots (fast growth).
  After a 67-day hiatus it returned on 7 Oct 2026 with this format and reportedly gained
  ~161M views and ~100K subscribers in 30 days. Individual Shorts: "The Ancient Jar That
  Warned an Empire" ~32–33M views, "Why Perfect Railroads Don't Work" ~24–28M,
  "The Job Nobody Wants in Japan" ~16–17M; last ~20 Shorts averaging ~8M views each.
- **Other candidates checked (not the match):** "Rick Clipss" @rickclips3000
  (vidanalyze) — a tiny AI-superhero-shorts channel, ~7 subscribers, unrelated;
  @RicksClips0000 appears in one curator post and looks like a typo/mirror of the main
  handle. The animation-style reference is unambiguously **@RicksClips3000**.

Key sources: an open-source style kit built from a measured frame-by-frame study of 19
Ricks Clips videos (~33,000 frames) — github.com/haytam111234/ricksclips-style-kit
(docs/07_RICKS_DEEP_STUDY.md is the richest single source; all "measured" numbers below
come from it), plus a second study repo (NurMohammadDuari/ricksclips-animation-skill)
and multiple creator breakdowns of the format.

---

## 2. The animation style — measured traits

### The one-sentence secret
**One continuous camera flight through a living world, where the narration is acted out
literally, word by word.** Almost nothing is ever static, and there are almost no cuts.

### Measured motion targets (median across 19 videos)
| Metric | Ricks median | What it means for us |
|---|---|---|
| Video length | 60.5 s (39–66 s) | His "shorts" already run ~1 min |
| Frames with ANY motion | 96.6% | Target ≥ 95% |
| Dead frames (nothing moves) | 3.4%; longest dead stretch 0.47 s | Never park the camera > 0.5 s |
| Share of frame pixels moving | ~33% | Motion must fill the frame, not just one character |
| Composition changes every | ~2.1 s | New picture every ~2 s, without cutting |
| Hard cuts per video | 0 (median) | Transitions = camera moves, not cuts |
| Camera moving | 83.5% of frames | Push/drift/orbit almost always |
| Camera roll (dutch tilt drift) | 38% of frames | Subtle ±1–3° roll sells "handheld life" |
| Camera direction reversals | ~26 / min | Fast move in → slow drift → fast move out, ~every 2 s |
| New action starting ("motion burst") | 1.2 / s | Something new begins roughly every second |
| Narration speed | 3.67 words/s, pauses > 0.3 s only ~5 per video, longest 0.44 s | Fast, dense, almost no silence |
| SFX hits | ~7.7 per 10 s at ~−12 dB under voice | Whooshes on moves, dings on reveals, foley on actions |
| Music bed | ~20 dB under voice, never silent | Light playful bed (ukulele/pizzicato feel) |
| Final loudness | −14 LUFS | Standard short-form master |

### The 7 motion layers (stacked in almost every shot)
- **A. Story action** — the character physically performs the verb the narrator just said
  ("sawed gaps" → sawing, with sparks). Every noun and verb gets a visual.
- **B. Face** — expression changes every ~0.3–0.8 s, driven by meaning (squint → grin →
  smug); eyes dart, blinks, mouth flaps on quoted dialogue.
- **C. Body idle** — sway, weight shifts, leg swing, fidgeting props, wobbling hats.
  The focal character is *never* just standing.
- **D. Reactors** — other characters laugh, lean in, point, walk in, fall over.
  3+ characters on screen in ~25% of frames.
- **E. Props/FX** — sparks, glints, smoke, pours, glows on the "important" object.
- **F. Living environment** — always-on ambience: waves, rain, clock hands, candle
  flames, stars, birds, chimney smoke, background trains.
- **G. Parallax** — camera glides past foreground objects so near/far move at different
  speeds.

Important correction from the study: motion is **not** pulsed on syllables/words
(no nodding on every word — that reads as jitter). The world moves *continuously*;
*actions* sync to the *meaning* of the narration.

### Camera language (his "transitions" are camera moves)
1. **Moving dissolve** (most common): 6–10 frame cross-dissolve where both shots keep
   moving in the same direction.
2. **Pull-back reveal**: start on a macro detail (a ticket, a clock, a fly on a cup),
   pull back fast to reveal character + room.
3. **Tilt/pedestal reveal**: start on the mentioned object, glide up to the face.
4. **Follow-the-object**: camera flies with the cannonball / falling man.
5. **Orbit**: circle the character 90–180° while they talk.
6. **Foreground wipe**: a train/pole/door passes close to the lens and reveals the
   next composition behind it.
7. **Push-through**: fly through a doorway/window, or dive *into* an object.
8. **Look-through/iris**: a mirror/porthole view becomes the next scene.
9. **Speed whip**: fast rush with motion blur.
10. **X-ray/cutaway dive**: into the mechanism for the "You see…" explanation.
- **Scale rhythm:** macro → wide → macro. Never two medium shots in a row.
- **Framing:** heads are usually small (~7% of frame width — the world is the star);
  close-ups (20–45%) are saved for reactions/punchlines. ~40% of frames show no face at
  all — but always a *named object doing something*, never an empty set.

### Characters, world, colour, text
- **Characters:** flat 2D toon figures — big round **pure-white head** (never tinted by
  scene light; soft cool shading on one side only), dark plum ink outline (#272236-ish),
  bean torso, long stick legs, noodle arms with ball hands, bendy spine (lean/bend/
  squash), rich face set (dot eyes + brows, wide shock eyes, laugh arcs, grin, worried
  wavy mouth, blush, sweat drops). Poses are flat cutout cards placed in the 3D world,
  always facing the camera (billboards) with a soft blob shadow underneath.
- **World (newer videos):** stylised game-engine 3D — real materials (glossy paint, wet
  asphalt, steel, tile), hard sun shadows, bloom on lamps, rain/god-rays; foliage stays
  painted/cel so it doesn't look photographic. One dominant cool base colour per video
  + **one loud accent** (coaster red, Baker-Miller pink…).
- **Colour per frame:** ~4 saturated hue families mixed (teal shirt + red bow tie + blue
  sky + yellow sign), bright overall (median brightness 0.64), even night is saturated
  blue, never grey. Sets are *dressed*: props everywhere, ~2,000 scattered small details
  near the lens; empty fields read as cheap.
- **Captions:** 1–2 words at a time, white with black outline, centred around
  y ≈ 1250–1350 / 1920. Word-timed to the narration.
- **In-world text:** 3–6 diegetic signs/labels per video carry facts and jokes
  ("STORM OIL" can, "CAREER DEVELOPMENT ROOM", a fire-alarm box labelled "LAW").
  Abstract ideas become physical labelled props.
- **Flashes/shake:** white flashes 0–1 per video (only for literal light); ~55 small
  camera jitter/impact shakes per minute (1–2 px handheld noise + real shake on hits).

### Hooks & endings
- **Frame 0 is already mid-action**, showing the hook sentence literally; a second
  visual beat (reveal/impact/glow) lands by ~2.5 s. Never an establishing shot.
- **Ending:** the biggest spectacle of the video in the last ~3 s (derailment, wave,
  money rain) → reaction faces or an ironic sign → video ends 0.05–0.5 s after the last
  word. No outro, no CTA. The last *line* often calls back to the hook.

---

## 3. Script formula (measured from his transcripts)

- **Story, never explainer.** Every hit is a story with a person, a trick and a twist.
  His flops are school-explainer titles ("The Science Behind…", "How X Actually Works")
  with no person/story. Title test: if it could be a school lesson, rewrite it.
  Hit title patterns: "The [object] That [did the impossible]", "Why [obvious thing]
  Doesn't Work", "The Job Nobody Wants in [place]", "Why [group] [did odd thing]".
- **Skeleton:** 1) Hook — absurd action or paradox, 8–20 words (~3 s).
  2) "You see," + one sentence of context. 3) **Mockery** — a rival/crowd mocks the hero
  in a short quoted joke line. 4) **Escalation with time markers** ("Weeks later…",
  "At 15 minutes… At 20…"). 5) **"Wait, …?"** — the viewer's confusion said out loud.
  6) **Twist/payoff** — hero proven right, often ironic. 7) **"You see,"** — the real
  explanation with **one everyday analogy** (blowing on soup, catching a falling phone).
  8) **Last line** = a short physical image that closes the loop / calls back the hook.
- **Texture:** a joke roughly every 10 s; present tense; second person "you" to pull the
  viewer in; specific numbers everywhere (39 feet, 47 scratches, 90%); 145–246 words for
  40–66 s at ~3.6 words/s; voice bright and melodic (~12-semitone pitch range),
  tightly compressed (5–6 dB loudness range) so no word gets lost under SFX.

---

## 4. Build spec for Hirendra's pipeline (Remotion + GSAP-style + Three.js)

Current state (checked in repo): Remotion at 720×1280, compositions for the locked
6-scene template; `Day2Reels.tsx` already uses `interpolate` + `spring`; 2D characters
are SVG components (`scenes/TwoDScenes.tsx`); a `@remotion/three` `ThreeCanvas` exists
(`scenes/ThreeScenes.tsx`) building sets from boxes/planes only. The jump needed is not
new tools — it is **motion density and shot structure**.

### Adopt now (fully achievable in Remotion)
1. **Kill the static scene.** Replace "1 composition per 10 s scene" with a **shot
   system**: each narration beat is a shot of ~2–2.5 s. Implement a `Shot` wrapper that
   takes (camera move, action, layers) and guarantees: continuous drift/push (never a
   parked frame), ±1–3° roll drift, and at least layers A + C + F active.
2. **Camera moves as transitions.** Drop the fixed fade/slide transition lock. Use:
   moving dissolves (both shots translating the same direction — trivial with
   `interpolate` on both sides of an overlap), pull-back reveals (scale/translate from
   macro framing), foreground wipes (a full-frame prop shape sweeping past), push-in
   scale ramps, and speed-whip (fast translate + motion-blur via layered opacity).
   Keep hard cuts ≤ 1–2 per reel, landed on a narration word onset.
3. **Character rig upgrade (2D SVG/canvas):** add the face set (shock eyes, laugh arcs,
   worried mouth, sweat, blush), expression changes every 0.3–0.8 s driven by the beat
   sheet (not by syllables), idle sway/weight-shift loop, blink timer, mouth flap only
   on quoted lines, and a reactor character in most shots (the second character already
   exists — use her as the reactor/crowd of 1–2).
4. **Living background layer:** a reusable `Ambience` component per set — drifting
   clouds/stars, rain, a ticking clock, floating dust/particles, chimney smoke, passing
   background vehicles. Always on; this alone kills most dead frames.
5. **Parallax:** every shot gets a foreground element (post, plant, furniture edge)
   translating faster than the background — cheap in 2D, and in ThreeCanvas scenes it
   comes free from real depth.
6. **Literal acting beat sheet:** script format gains two columns per beat —
   *action* (the verb performed on screen) and *camera* (which of the 10 moves).
   Rule from the study: no clause of narration without an action.
7. **SFX layer:** whoosh on camera moves, ding/chime on reveals, foley on actions —
   target ~6–8 hits per 10 s at ~−12 dB under voice; music bed ~−20 dB, mastered to
   −14 LUFS. (Royalty-free SFX from Mixkit/Pixabay, as the clone kits use.)
8. **Captions:** keep the Hindi subtitle pill (brand identity), but shorten chunks
   toward his rhythm — his are 1–2 words; a middle ground of 3–5 Hindi words per pill
   change keeps readability while doubling caption change frequency. Keep the top pill
   label; add 3–6 **in-world labels** per reel (signs, boards, name tags) carrying a
   fact or joke.
9. **Hook & ending rules:** frame 0 mid-action + second beat by 2.5 s; final 3 s =
   biggest visual spectacle + reaction face; end ≤ 0.5 s after the last word; last line
   calls back to the hook. Keep IndieExplainer's follow/comment prompt only if it can
   ride on the callback line — Ricks uses no CTA, so don't let a CTA flatten the ending.
10. **Colour:** keep dark navy as the brand base, but per the study, navy-everywhere is
    a risk: his frames mix ~4 hue families and stay bright. Compromise: keep navy as
    the *night/home* base, but give each reel one dominant set colour + one loud accent,
    and always dress sets with contrasting props. Keep character faces unlit/bright so
    they pop against the world.

### Achievable with real effort (phase 2)
- **Connected 3D world + one continuous camera flight** (ThreeCanvas): build one set
  per story from primitives with dressed props and fly the camera through it. This is
  the single biggest fidelity item — and the biggest build cost. The style kits do it
  with Three.js/Blender; in Remotion it means per-reel set-building code and a camera
  path timeline. Do it for hero reels first, not all 3/day.
- **Word-level timing:** Ricks times everything to Whisper word timestamps. We can
  approximate with per-chunk measured TTS durations (already done for the hacker reel)
  and upgrade to faster-whisper later for exact caption/action sync.
- **Post chain:** bloom/DOF/grade passes exist for three.js but add render time and
  complexity in Remotion; a light grade + vignette in ffmpeg is the cheap 80% version.

### Not realistic in this pipeline (skip)
- Blender/EEVEE-level PBR sets with real-time lighting, god-rays and rain at his newer
  videos' fidelity, rendered daily on this machine — treat his *older* inked-toon 3D
  look as the ceiling.
- His exact character/world assets and stories (IP + platform-policy risk, and the
  analysts' main warning: copies get flagged; the *craft rules* are what's transferable).

### QA gate (adapted from the study's thresholds)
Before shipping a reel, sample frames and check: anything moving ≥ 95% of frames;
longest fully-still stretch ≤ 0.5 s; new composition ≤ every ~2.2 s; hard cuts ≤ 2;
≥ 4 motion layers per shot; SFX ~7/10 s. If it fails, add actions/ambience — don't ship.

---

## 5. Format change: reels over 1 minute (65–75 s)

### Structure
- **Keep 6 narration acts, subdivide into ~30 shots.** A 70 s reel at his measured
  ~2.1 s per composition = ~33 compositions. Practical mapping for our template:
  6 scenes (acts) of ~11–12 s each, each scene built from **4–6 shots of ~2–2.5 s**.
  The scene/act is now a *story unit*, not a single picture.
- Alternative: 8 shorter acts × ~9 s if a story needs more turns. Prefer 6 acts ×
  5 shots — it reuses the existing template skeleton and script approval flow.
- **Pacing budget per act:** fast camera move in (~0.4 s) → drift under narration →
  action burst roughly every 1 s → move out. No act may contain a > 0.5 s still moment.

### Script changes for 65–75 s engaging scripts
- Word count: his density is ~3.6 words/s (English). Hindi Orus narration runs slower
  per word; plan scripts by **seconds per act** (~11–12 s of speech per act,
  ~70 s total) and verify against measured TTS durations, as the hacker reel did.
- Use the §3 skeleton, stretched: Hook (0–3 s, mid-action) → context (3–10 s) →
  mockery quote (~10–15 s) → escalation ×2–3 beats with time markers (15–40 s) →
  "Wait, …?" pattern interrupt (~40 s) → twist (45–55 s) → "You see" explanation with
  analogy + X-ray/macro shot (55–68 s) → spectacle + callback last line (68–72 s).
- **Pattern interrupts every ~12–15 s** to survive the longer runtime: a quoted joke
  line, a direct "you" question, a scale jump (macro ↔ wide), a reactor gag, or a
  sound-hit reveal. A joke roughly every 10 s is his measured cadence.
- Prefer **story-first topics** (a person, a trick, a twist — money/loophole stories
  are his strongest lane) over pure explainers; retitle calendar topics into his hit
  title patterns where the topic allows.

### TTS cost — the binding constraint
- Gemini TTS free tier ≈ **10 requests/day** (already hit once: the 6-scene hacker
  reel + earlier usage exhausted a day's quota).
- At the current 6 requests/reel (one per scene), a 70 s reel still costs 6 requests →
  **only 1 reel/day**, and 3 reels/day is impossible on the free tier.
- **Fix: chunk by act-groups, not by scene.** Generate narration in **3 chunks of
  ~20–25 s each** (Acts 1–2, 3–4, 5–6) = **3 requests per reel → 3 reels = 9 requests,
  inside the daily quota.** Gemini TTS accepts multi-sentence input per request, so
  chunk length is a pacing choice, not a quality loss.
- Even safer: 2 chunks of ~35 s (2 requests/reel, 6/day for 3 reels) — but 3 chunks
  keeps retakes cheaper (re-doing one bad act-group costs 1 request, not half a reel)
  and gives 3 measured duration anchors for syncing shots/captions inside the chunk.
- Within a chunk, distribute shot timings proportionally by word count until/unless
  Whisper word-timing is added; tighten inter-sentence pauses in ffmpeg (his pauses:
  ≤ ~0.45 s, only ~5 per video) to recover his dense rhythm.
- Budget rule for the calendar: **reserve quota per day before rendering** —
  3 reels × 3 chunks = 9 of 10 requests; the 10th is the retake buffer. Any day a
  4th reel or a full re-render is wanted, it waits for the next quota day or a paid tier.

---

## 6. Bottom line for IndieExplainer

Take from Ricks: (1) never-static motion (≥95% moving frames, new picture ~2 s),
(2) camera moves instead of cuts, (3) literal acting of every narration clause,
(4) reactors + living background + parallax in every shot, (5) story-first scripts with
his skeleton and joke cadence, (6) dense SFX/music mix. Keep ours: dark-navy brand,
flat characters, top pill labels, Hindi subtitle pill, Orus Hindi voice, approval
before publishing. The format grows to 65–75 s / ~30 shots / 3 TTS chunks per reel —
which, done right, also *solves* the TTS quota problem instead of worsening it.
