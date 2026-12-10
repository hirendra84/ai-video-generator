# Voiceover and sound

## The voice

**Recommend the user's own voice first.** Say why in plain words: it makes the channel theirs, it keeps a channel of code-made videos from looking mass-produced (YouTube does not monetize videos it judges template-made or mass-produced, and a human narrator with a personal telling is the clearest signal of original work), and viewers come back for a voice they know. It is advice, not a guarantee of monetization; never promise approval.

Recording tips to give them:
- Phone voice-recorder app, phone 15 cm from the mouth, a quiet room with curtains or clothes around (a cupboard works), no fan.
- Stand up, smile slightly, speak a little faster than normal talk, as if telling a friend a story they will not believe.
- Read one sentence per line; a real pause (about half a second) at every full stop; a held beat at "...".
- One take if possible; if a line goes wrong, pause, say the whole sentence again, and cut the bad one out before uploading (or tell you which lines were repeated).
- Export MP3, WAV or M4A. No music, no effects, no noise-removal "robot" filter.

If they prefer a voice tool (ElevenLabs, or any other text-to-speech): one warm storyteller voice kept for every video, speed about 1.05x, stability in the middle; paste the voiceover block exactly; download the file and upload it here. For Hindi voices offer the Devanagari version of the script if the Roman one is mispronounced.

The voice is never edited by the engine: no trimming, no speed change, no noise gate. The picture bends to it.

## Timing

```
python3 SKILL/scripts/align.py work/voice.mp3 work/script.txt --out work/timing.json
```

It finds the pauses in the audio and gives every sentence of `script.txt` a start and an end; long pauses are treated as sentence ends. Then:

- **Check it.** Print the table; the last `end` must equal the audio length. Listen to the audio if you can and fix any sentence start that is more than about 0.3 s off by editing `timing.json` (keep starts increasing).
- If the speaker changed words, update `script.txt` to what was actually said and align again.
- If the reader left almost no pauses, alignment falls back to spreading sentences by length; check it harder.
- Before the voice exists, `Timing.guess(script_text, wps=2.6)` (or `align.py --estimate script.txt`) gives a stand-in for storyboards. Never render the final video from a guess.

In the film file: `T[i].start`, `T[i].end`, `T[i].dur`, `T.at("phrase")` (when that phrase is spoken), `T.find("phrase")` (its sentence), `T.duration`. Captions use `T.words()` automatically.

## Captions

On by default from the timing: one or two words, white with black outline, at 69 % of the height, popping on each word. Options go in `Toon(..., caption_style=dict(emph=[...], max_words=2, size=84, y=.69))`. `emph` words are drawn yellow: use 5-8 per minute (the hero object, the key number, the pay-off verbs).

Roman letters only. For Devanagari or other scripts use `Toon(..., captions=False)`, or give the engine a Roman-letter copy of the script for the captions (`script.txt` in Roman letters, the voice in any script: the timing is the same).

## Sound design

Three layers under the voice, each held at a fixed loudness relative to the voice so every video sounds the same:

| Layer | Default level vs voice | Set with |
|---|---|---|
| Music | 40 % (-8 dB) | `film.music_level = 0.40` (0.5 = louder, 0.3 = quieter) |
| Ambience | 16 % (-16 dB) | `film.amb_level` |
| Effects | up to 50 % (-6 dB), peaks capped at 0.7 x the voice peak | `film.fx_level` |

The whole mix then gets one plain gain toward -14 LUFS with peaks under -1 dBFS. No compressor, ducking or auto-leveller is used, so the voice sounds exactly as recorded. The render prints the measured levels: quote that line when delivering, and say you could not listen.

### Music beds - `film.music(name, t0, t1, gain=1.0, stop_dead=False)`

`caper` (sneaky plucked, the default story bed) - `bounce` (cheerful) - `march` (armies, officials, big plans) - `tense` (trouble building) - `sad` - `warm` - `hopeful` - `epic` - `drone` (dread) - `pulse` (ticking clock).

Change the bed 2-4 times a minute with the story's mood. `stop_dead=True` ends it instantly: use it a quarter-second before the twist.

### Ambience - `film.bed(name, t0, t1, gain)`

`birds` (day outdoors) - `crowd_bed` (market, court, station) - `wind` - `rain` - `night` (crickets) - `street` - `surface` (sea) - `fire` - `room` - `battle`.

### Effects - `film.cue(t, name, gain=1.0, pan=0, pitch=None, **options)`

| Moment | Names |
|---|---|
| Moves and cuts | `whoosh`, `swish`, `slide` (`up=True/False`), `riser` |
| Hits and falls | `thud`, `impact`, `punch`, `knock`, `crash`, `boom`, `rumble`, `smash` (glass), `clang` (metal), `stamp` |
| Cartoon | `boing`, `pop`, `ding`, `twinkle`, `tada`, `womp` (sad trombone), `zap`, `snore`, `chirp`, `drumroll` |
| Things | `coin`, `paper`, `door` (`open_=True/False`), `creak`, `bell`, `tick`, `tick_tock`, `keys`, `splash`, `bubbles`, `hiss`, `scratch`, `shutter`, `lock` |
| Big | `sting` (the twist), `thunder`, `horn`, `crowd`, `cannon`, `drum`, `drums`, `hooves`, `sword`, `swords`, `gunshot` (use sparingly, comic contexts only) |
| Feet | `film.steps(walk(...)["plants"], "grass" | "concrete" | "wood" | "carpet")` |
| Any bundled recording | `film.cue(t, "sfx", file="impactwood-heavy-002")` |

Rules: every visible event gets a sound 0-2 frames before it is seen; whoosh on every whip transition and fast camera move; nothing louder than the voice; do not stack more than three effects in one second; pitch-vary repeats (`pitch=.9`, `1.1`) so a row of pops is not a machine gun.

## Dubbing into another language

The film file is driven by the timing, not by fixed numbers. For a dubbed version: save the new voice and its text next to the film, run `align.py` again, switch captions to the new text (or off), and render again. Shots stretch or shrink to the new sentences; check the stills once.
