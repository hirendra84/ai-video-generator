# Shot craft - directing in the tall frame

Read `style-bible.md` first. This file turns it into numbers and habits for `film.shot(...)`.

## The tall frame is narrow

At a normal lens (fov 38) the frame is only **0.39 x the camera distance wide** and 0.69 x tall:

| dist (m) | width seen | height seen | what fits |
|---|---|---|---|
| 2.5 | 1.0 m | 1.7 m | one face and shoulders (close-up) |
| 3.5 | 1.4 m | 2.4 m | one character head to knee, or a tight over-shoulder |
| 5 | 1.9 m | 3.4 m | one full character; two if one stands behind the other |
| 7 | 2.7 m | 4.8 m | two or three characters, a doorway, a cart |
| 10 | 3.9 m | 6.9 m | a group, a house front, a gate |
| 16+ | 6+ m | 11+ m | the street, the crowd, the landscape (use pitch 20-40 for a crane view) |

So: **stage in depth, not in width.** Put the second character 0.8-1.2 m to the side and 0.6-1.5 m farther from the camera; run queues, roads and crowds toward or away from the lens; swing the camera 15-40 degrees (yaw) to separate people instead of spreading them out.

## Camera recipes (keys for `cam=[...]`)

`look` is the point aimed at. Aim at **chest height (y about 1.0)** for people so faces sit in the upper half, clear of the caption at 69 %.

| Shot | Keys |
|---|---|
| Hook close-up, slow push | `dict(u=0, look=(x, 1.2, z), dist=3.6, yaw=15, pitch=5), dict(u=1, dist=2.8, yaw=8)` with `blur=2` |
| Two-shot with drift | `dict(u=0, look=(mid_x, 1.0, mid_z), dist=5.8, yaw=25, pitch=7), dict(u=1, dist=4.6, yaw=14)` with `blur=1` |
| Wide reveal, crane up | `dict(u=0, look=(0, .8, -3), dist=7, pitch=10), dict(u=1, dist=12, pitch=30, yaw=-8, ease="out")` |
| Drop from the sky onto a detail | `dict(u=0, look=(x, .5, z), dist=18, pitch=55), dict(u=1, dist=4, pitch=14, ease="io")` |
| Low hero / villain angle | `dict(u=0, look=(x, 1.5, z), dist=3.6, pitch=-8, fov=46), dict(u=1, dist=3.0)` |
| Object insert (the hero prop) | `dict(u=0, look=(x, h/2, z), dist=2.4, yaw=-20, pitch=18), dict(u=1, yaw=10, dist=2.0)` with `blur=2` |
| Travel beside a walker | give `look` the walker's start and end: `dict(u=0, look=(x0, 1, z0), dist=5, yaw=60), dict(u=1, look=(x1, 1, z1))` |
| Snap zoom on a word | add `dict(t=T.at("word"), dist=3.4), dict(t=T.at("word") + .3, dist=2.5, ease="back")` |
| Dutch tilt for trouble | add `roll=-5` on the last key |
| Impact | `rig.shake(t_hit, amp=.12)` - make the `Rig` yourself and pass it as `cam` |

A shot longer than 3.5 s needs at least two keys with different `dist` or `yaw`; holds creep by themselves but a creep alone is not a move. Never put the camera inside a prop: check the stills for a frame filled by one flat colour.

## Transitions (`trans=`)

| Use | When |
|---|---|
| `"fade"` (default, 0.22 s dissolve) | most shot changes: it reads as flow, not as a cut |
| `"whip"` / `"whipr"` | a jump to another place while the sentence continues; add a `whoosh` cue |
| `"white"` | a jump in time ("three years later", "the next morning") |
| `"cut"` | the first shot, a shock, the twist, a stamp or slam |
| `"zoom"`, `"push"`, `"iris"`, `"dip"` | sparingly: once a video at most |

## Light per beat (`light=`)

`day` normal life - `morning` a beginning - `golden` pride, harvest, the plan working - `sunset` the last good moment - `dusk` doubt, things going wrong - `night` secrets, the turn, the explanation - `storm` danger - `snow` cold places - `indoor`, `indoor_warm` (lamps, palaces, firesides), `indoor_night`.

Use at least three moods per minute. For time passing inside one shot: `light=lambda t: blend_light("golden", "dusk", seg(t, t0, t1))`. Lamps, windows and torches glow by themselves in `dusk`, `night` and the warm/night interiors.

## Acting

- **One clear pose per phrase.** Choose `mood`, `arms`, `face` for the phrase; change them on the stressed word with `T.at("word")`.
- **Reactions**: `**take(t, t_word)` on the frame something lands; `jump=hop(t, t0)` for joy; `tilt=nod(t, t0)` for agreement; `lean=8` for pleading or pushing; `flush=("#C23BD6", k)` with `mood="rage"` for the purple-faced boss.
- **Speaking** a quoted line: `talk=1` on the speaker only, others listen (`mood="confused"`, `"shock"`, `"smug"`).
- **Eyes lead**: `face=1` looks screen-right, `-1` left; people look at who is talking or at the hero prop. `turn=0` faces the camera (crowds, a speech to camera).
- **Walking**: `cast(name, walk(t, t0, t1, a, b), t)`; add `run=True` for panic. Feed `walk(...)["plants"]` to `film.steps`.
- **Crowds** stand in two groups with the middle open, or behind the action, never between the lens and the hero.
- **Props act too**: animate with `.placed(...)` or `.tilt(...)` (a door opening, a basket tipping, a ball dropping), and pop things in with `back_out(seg(t, t0, t0 + .35))`.

## Effects budget

Per minute: 6-10 world effects (`puff`, `burst`, `sparkle`, `debris`, `confetti`, `splash`, `ring`), 1-3 screen effects (`focus_lines` on the biggest shock, `dim` for a thought, `rain` / `snow` for weather), at most 2 comic words (`fx.word`), 1-2 inserts per 30 s (`newspaper`, `scroll`, `calendar`, `big_sign`, `phone`, `cutaway`). Every effect has a sound.

## The twist recipe

1. Music runs under the build-up: `film.music("tense", t_a, t_twist - .25, stop_dead=True)`.
2. A quarter-second of near silence.
3. On the first word of the twist: `film.cue(t_twist, "sting")`, `trans="cut"`, a snap push-in or `focus_lines`, the hero's `take`.
4. After the twist line, new lighter music for the explanation: `film.music("bounce", t_why, None)`.

## Pre-render checklist (look at `sheet.png`, then at `qc_sheet.jpg`)

- Frame at 0.3 s: is the strangest image of the story already there?
- Every shot: is the subject fully in frame, in the upper two-thirds, not hidden by a prop, a pillar, a crowd member or the caption?
- No frame filled by one flat colour (camera inside or touching something); no character cut in half by the frame edge unless it is a deliberate over-shoulder.
- Feet on the ground: characters on a platform use `y=height`; nobody floats or sinks.
- Faces match the words: no smiling through bad news.
- Signs and labels read correctly and are spelled like the script.
- At least three different places or light moods in a minute; no two neighbouring shots with the same size and angle.
- The hero prop appears in close-up at least twice.
- The last shot holds the punchline image through the final word.
- `python3 film.py check` prints 0 warnings.
