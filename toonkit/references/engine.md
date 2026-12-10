# Engine reference - `scripts/toonkit`

Python 3 + numpy + pycairo + ffmpeg. Offline. `from toonkit import *` gives everything below. World axes: **x right, y up, z toward the default camera**; metres; a character is about 1.7 m tall. The acting area of every set is around (0, 0).

## Commands (run inside the project folder)

```
python3 SKILL/scripts/doctor.py                     # can this machine render? how long will it take?
python3 SKILL/scripts/new_film.py work              # work/film.py from the worked example
python3 SKILL/scripts/align.py work/voice.mp3 work/script.txt --out work/timing.json
python3 film.py check                               # gaps, overlaps, over-long shots
python3 film.py storyboard --draft                  # one frame per shot -> storyboard.png
python3 film.py stills 0.3,4.1,9.5 --fast           # chosen times -> sheet.png   (look at it)
python3 film.py all --out final.mp4                 # render + sound + final.mp4 + qc_sheet.jpg
python3 film.py all --out final.mp4 --redo 12-18    # after a fix: only those seconds are re-rendered
python3 film.py thumb 31.5 "COBRA FARM?!"           # thumb.png from the film, hook text on top
```

`--fast` draws at 720x1280, `--draft` at 540x960; the MP4 is always 1080x1920. Rendering is chunked and resumable: if a command times out, run the same command again. Each scale keeps its own chunks.

## A film file, top to bottom

```python
from toonkit import *
T = Timing.load("timing.json")                                   # or Timing.guess(text) before the voice exists
film = Toon(timing=T, voice="voice.mp3", caption_style=dict(emph=["cobra", "inaam"]))

cast = Cast(); cast.add("raju", "farmer", color="#3E86D9")       # 1. cast
def hero_prop(...): ...                                           # 2. the story's own objects
lane = sets.village(seed=2); lane.add(at(P.cart(), 3, -2))       # 3. places (built once)

@film.shot(T[0].start, T[0].end, lane,                            # 4. shots
           [dict(u=0, look=(0, 1.0, 0), dist=5, yaw=20, pitch=7), dict(u=1, dist=3.6, yaw=8)],
           light="day", blur=1, name="hook", trans="cut")
def hook(t):                                                      # t = film time in seconds
    return [cast("raju", (0, 0), t, mood="smug", arms="point", talk=1)]

film.music("caper", 0, None).cue(T.at("gaya"), "thud")            # 5. sound
film.run()
```

The first shot starts at 0 and the last ends at `T.duration`; shots must touch (`check` tells you).

## `film.shot(t0, t1, stage, cam, light=None, name=None, trans="fade", td=0.22, blur=0, focus=None, far=None, over=None)`

- `cam`: one key dict, a list of key dicts, or a `Rig`. Key fields: `u` (0..1 through the shot) or `t` (film seconds), `look=(x, y, z)`, `dist`, `yaw` (0 front, 90 from the right, 180 behind), `pitch` (8 eye level, 35 crane, 80 top-down, negative = looking up), `fov` (38 normal, 24 long, 50 wide), `roll`, `ease` (`smooth io out in expo back linear`). A key keeps the previous key's values for anything it leaves out.
- `light`: a preset name, or a function of film time returning one (see `blend_light`).
- `blur` 1-3: soft background (depth of field). Things farther than `far` metres go soft (default: 1.7 x the distance to `look` + 1.5). Use 1-2 on close-ups and two-shots, 0 on wides.
- `over(ctx, t, cam)`: 2D drawing over the shot; `cam.px((x, y, z))` gives screen pixels of a world point.
- The decorated function returns the list for that frame: actors, moving props, effects (`None` entries are ignored).

`film.insert(t0, t1, name=None, trans="fade")` decorates `fn(ctx, t)` drawing a flat 2D shot in 1080x1920 coordinates.

Light presets: `day morning golden sunset dusk night storm snow indoor indoor_warm indoor_night`. `blend_light(a, b, k)` mixes two.

## Sets - `sets.<name>(light=..., seed=...)` -> `Stage` with `.marks`

| Set | What is there | marks |
|---|---|---|
| `village(snow=False, houses=9, wall=, ground=)` | dirt lane along z, houses and trees both sides, well, cart, fences, hills, mountains | center left right door well far |
| `town(names=(...))` | modern street: road with lane marks, pavements, shops with name boards, lamp posts, cars, tower blocks | center left right shop far |
| `field(crop=, tree=True)` | open farmland, road, one big tree, fences, hut, haystacks, mountains | center verge tree far |
| `desert(road=False, ruins=False)` | sand, dunes, cacti, rocks, mesas | center rock far |
| `forest(clearing=4.5)` | clearing in thick woods, path, mushrooms, stump, log | center stump path_far |
| `mountain_pass()` | snow, pines, boulders, big peaks | center ledge far |
| `riverside(bridge=True)` | river across the back, plank bridge, boat, trees | center bank bridge far |
| `sea(deck=True, island=True, storm=False)` | open water with moving waves; a ship's deck with mast, sail, helm | center wheel bow rail mast |
| `market(signs=(...))` | bazaar lane: striped stalls both sides, shop fronts, bunting, sacks, pots, a dome far off | center stall right far |
| `fort(stone=, flag=)` | paved approach to a gate in a battlemented wall, towers, flags, torches, palace dome behind | center gate left right far |
| `station(name="...")` | rail track along z, platform, station house with name board, signal | center track edge far |
| `room(kind)` | interior: `home office class lab shop jail hut empty` | center door window + bed/table, desk/boss, teacher/bench, table/machine, counter/customer, cell/outside, fire/mat |
| `palace()` | throne hall: checker floor, red carpet, pillars, banners, torches, throne on steps | center throne (stand at `y=marks["throne_y"]`) court_left court_right door |
| `studio(color)` | plain coloured space for explanations and object close-ups | center |

Interiors: keep the camera inside (`dist` up to 8, `yaw` within about +-40; palace +-50, `dist` up to 14). Add story props with `stage.add(at(P.thing(), x, z, yaw))`. Things that move by themselves in a place: `stage.animate(fn)` where `fn(t)` returns a list.

A place of your own: `st = Stage(ground="#73C04E", light="day")` (options: `ground2`, `tile`, `floor=True` for a checker floor, `sky=False, void="#hex"` for interiors, `ground_y`), then `st.add(...)` and set `st.marks`.

## Props - `P.<name>(...)`, placed with `at(thing, x, z, yaw=0, y=0)`

Buildings: `house(w, d, h, wall, roof, sign=, storeys=, chimney=)`, `hut`, `shop(sign=, awning=)`, `building(w, d, h, wall)`, `tower`, `wall(length, h, battlements=)`, `gate(open_=)`, `dome(base=)`, `temple`, `tent`.
Land: `tree(h, kind)` (`round pine palm bare autumn blossom`), `bush`, `grass`, `flowers`, `rock`, `hill`, `mountain`, `cliff`, `cactus`, `road(length, w, color, line=, dashed=)`, `path(points)`, `water(w, d)` -> `(slab, anim)`, `fence(length)`, `bridge(length, w)`, `cloud`, `clouds(n)`.
Street and yard: `lamp_post`, `torch`, `campfire`, `sign(text, w, h, post)`, `banner`, `flag(h, color)`, `bunting(length, y)`, `stall`, `cart(load=)`, `car(color, kind)` (`car van truck police taxi bus`), `boat(sail=)`, `rails`, `train(cars=)`, `well`, `haystack`, `statue`, `pillar`, `steps`.
Containers: `crate`, `barrel`, `sack`, `pot`, `chest(open_=, gold=)`, `coins`.
Furniture: `table`, `desk(computer=)`, `chair`, `bed`, `shelf`, `board(text)`, `throne`, `machine`, `clock(hour=)`.
Light and air: `glow_light(r, color)`, `flame(h)`, `smoke(h)`.

Vehicles point along +x, `train` along +z; `chair` seats face +x; buildings and signs face +z. Turn with `yaw` (90 = facing +x).

## Build a hero prop (primitives)

All sit on the ground at the origin; chain `.move(x, y, z) .rot(yaw) .tilt(pitch, roll, pivot) .scl(k)`.

| Primitive | Makes |
|---|---|
| `box(w, h, d, color, top=)` | blocks; faces `front back left right top bottom` |
| `cyl(r, h, color, n=12, r_top=)` / `cone(r, h, color)` / `pyramid(w, h, color, n=4)` | posts, drums, tapered things, spikes |
| `lathe([(radius, height), ...], color, n=14, colors=)` | anything round: jar, bell, bottle, vase, lamp, cannon barrel, dome, wheel hub |
| `ball(r, color)` | spheres: fruit, cannonballs, heads of statues |
| `prism([(x, y), ...], depth, color)` | a side outline pushed through: ramps, wedges, arches, roofs (`gable(w, d, h, color)`) |
| `extrude([(x, z), ...], h, color, top=)` | a floor outline raised: platforms, pools, hulls, islands |
| `slab(w, d, color)` / `panel(w, h, color)` | flat patches on the ground / thin upright sheets (walls, screens, cloth) |

Detail painted on a face (u, v run 0..1 across and up the face): `.rect(face, u, v, w, h, color, glow=False)`, `.shape(face, points, color)`, `.lines(face, [(u0, v0, u1, v1), ...])`, `.planks(face, n)`, `.bricks(face, rows, cols)`, `.label(face, "TEXT", color, u, v, w, h)`. `glow=True` rects light up at night. Combine parts with `Group(a, b, c, order="fixed")` (drawn in the order given) or `order="depth"`.

```python
def quake_jar(x, z):                                             # a bronze jar with a ball in a dragon's mouth
    jar = lathe([(.5, 0), (.8, .5), (.85, 1.2), (.55, 1.7), (.6, 1.8)], "#B58A3C", n=16)
    lid = cone(.6, .35, "#9A742E", n=16).move(0, 1.8, 0)
    snout = box(.16, .14, .34, "#D9B24A").move(0, 1.25, .95)
    return Group(jar, lid, snout, order="fixed").move(x, 0, z)

def ball_drop(x, z, t, t_drop):                                  # animate: recompute the position every frame
    u = seg(t, t_drop, t_drop + .45); y = 1.2 - 1.1 * ease_in(u, 2)
    return ball(.09, "#C0562B").move(x, y, z + 1.15)
```

Moving a built prop for one frame without changing the original: `thing.placed(x, y, z, yaw=, pitch=, roll=, scale=, pivot=)`.
Flat hero props (animals, ghosts, flames, anything organic) are easier as a `Sprite((x, y, z), fn, r=, shadow=)` with `fn(ctx, s, k)` drawing around (0, 0) in pixels, `s` = pixels per metre, y down, colours through `k.c("#hex")` so they take the scene light. See `cobra()` in the example.

If an actor and a prop share a spot (a king on a throne, a clerk at a desk), make the prop draw first: `prop.on(bias=1.5)`. Flat things under feet (rugs, platforms' tops) belong on the ground layer: `.on(layer="ground")`.

## Cast

```python
cast.add("name", role=None, kind=, color=, skin=, hat=, hat_color=, hair=, hair_color=, extras=[...], trim=, size=1.0, stout=1.0, head=1.0)
cast("name", (x, z), t, y=0, mood=, face=1, arms=, hold=, talk=0..1, sit=False, lean=, jump=, squash=, tilt=, turn=.55,
     look=(x, y), emote=, flush=(colour, 0..1), shake=, run=False, scale=1.0)
```

- **Roles** (ready costumes): `villager woman farmer king queen minister soldier guard boss clerk worker engineer scientist doctor chef merchant rich old sage kid teacher pirate sailor thief police monk wizard cowboy student granny`.
- **kind**: `shirt suit coat apron armor robe dress`. **hat**: `cap tophat bowler turban topi crown helmet chef hardhat beanie cowboy police wizard grad bandana headband hood`. **hair**: `short side long bun spiky curly ponytail bald`. **extras**: `moustache beard glasses sunglasses eyepatch mask blush belt sash badge stripes`. **skin**: `paper light tan brown dark gold` or a hex colour.
- **Moods**: `neutral happy joy laugh smug proud angry rage shout sad cry shock scared nervous think confused deadpan evil sleepy sleep love dizzy wink tired idea dead`.
- **Arms**: `hang hips up cheer point point_up wave cross think hold shrug facepalm behind push carry pray fists cover phone give salute stop pull write`, or `((lx, ly), (rx, ry))` hand positions in metres from the feet (x forward).
- **Hold** (in the forward hand): `stick spear sword axe hammer torch lantern flag paper book phone cup coin bag bottle box money umbrella shovel broom key bell`, or a function `fn(ctx, k)`.
- **Emotes**: `sweat tears steam anger zzz ? ! idea stars heart music`.
- Motion: `walk(t, t0, t1, (x0, z0), (x1, z1))` (pass it as the position), `hop(t, t0)`, `take(t, t0)` (spread with `**`), `nod(t, t0)`.
- `cast.crowd(n, x0, x1, z0, z1, t, seed=, mood= or moods=[...], face=)` - background people. `cast.flat(ctx, name, x, y, px_per_m, t, **pose)` - a character on a 2D insert.

## Effects - `fx`

In the add-list (age = `t - t_start`; they return `None` outside their life): `puff(pos, age)`, `burst(pos, age)`, `sparkle(pos, age, dur=None)`, `debris(pos, age, color=)`, `confetti(pos, age, coin=False)`, `splash(pos, age)`, `ring(pos, age)`, `bolt(pos, age)`, `word(pos, age, "DHADAAM!")`, `beam(pos, age)`.
On the frame, inside `over=`: `rain(ctx, t)`, `snow(ctx, t)`, `speed_lines(ctx, t, angle)`, `focus_lines(ctx, x, y, t, a)`, `dim(ctx, a, x, y)`, `tint(ctx, color, a)`, `rays(ctx, x, y, t)`, and `flash(ctx, a)` (white flash; `a = pulse(t, t0, .03, .25)`).

## Inserts - `inserts` (inside `@film.insert`)

Backgrounds: `backdrop(ctx, top, bottom)`, `sunburst(ctx, t, c1, c2)`, `cutaway(ctx, ground_y, layers=)`. Cards (u = entrance progress, e.g. `seg(t, t0, t0 + .4)`): `newspaper(ctx, u, name, headline, sub, date, picture=)`, `scroll(ctx, u, title, lines)`, `calendar(ctx, u, month, day, year, flip=)`, `phone(ctx, u, [("them", "..."), ("me", "...")])`, `big_sign(ctx, u, "TEXT", sub)`, `time_card(ctx, u, "3 SAAL BAAD")`. Diagram bits: `arrow(ctx, points, u)`, `label(ctx, "2-3 words", x, y)`. Text on inserts is Roman letters.

## Timing helpers (from `core`)

`seg(t, a, b)` 0..1 between two times - the workhorse. Eases: `smooth ease_in ease_out ease_io expo_out back_out elastic_out bounce_out`. `pulse(t, t0, attack, release)` for hits. `spring(t)` settles on 1. `lerp(a, b, u)`, `clamp`, `kf(t, [(time, value, ease), ...])`, `stagger(u, i, n)`, `noise1(x)`, `hash1(i)`, `rng(seed)`.

## Gotchas

- **Stage in depth** (see `shot-craft.md`): the frame is only 0.39 x `dist` wide.
- Build places once, outside the shot functions. Inside a shot function only make this frame's actors, moving props and effects.
- Everything is a pure function of `t`. No counters, no random calls without a fixed seed: the render is split across processes and must give the same frame every time.
- Times are **film seconds** everywhere (`T[i].start`, `T.at(...)`), also in camera keys with `t=` and in `rig.shake`.
- Sorting is by distance, per object. If something draws in front when it should be behind, nudge it with `.on(bias=+1)` (draw earlier) or `bias=-1`, or split a long object into shorter pieces.
- Keep the camera at least 0.6 m from every prop and character; a sprite closer than 0.45 m is not drawn.
- Text: Roman letters only (captions, signs, inserts). Keep signs to 1-2 words; long text shrinks to fit.
- Colours are `"#RRGGBB"`; use bright, slightly warm mid-tones and let the light presets do the mood.
- If a full-size render is too slow for the session, deliver `--fast` and say so.
