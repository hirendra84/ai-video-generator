"""Toon Shorts - created by TechCM.
WORKED EXAMPLE - "The Cobra Effect" (Hinglish, about 1 minute, 15 shots). Copy this file's structure for every new video
(scripts/new_film.py <folder> does it for you), then replace the cast, the hero props and the shots.

Run:  python3 demo_film.py check | storyboard | stills 2,8.5,31 | all --out demo.mp4      (add --fast for a quick render)
With no voiceover present it uses timing guessed from the script, so it runs anywhere. With voice.mp3 + timing.json next to
it (made by scripts/align.py) every shot, caption and sound follows the real voice.
"""
import sys
from pathlib import Path
SKILL = Path(__file__).resolve().parent.parent          # new_film.py rewrites this line with the real skill path
sys.path.insert(0, str(SKILL / "scripts"))
from toonkit import *

HERE = Path(__file__).resolve().parent
SCRIPT = (HERE / "script.txt") if (HERE / "script.txt").exists() else (HERE / "demo_script.txt")
T = Timing.load(HERE / "timing.json") if (HERE / "timing.json").exists() else Timing.guess(SCRIPT.read_text(encoding="utf-8"), wps=2.6)
VOICE = next((str(p) for p in (HERE / "voice.mp3", HERE / "voice.wav", HERE / "voice.m4a") if p.exists()), None)
film = Toon(timing=T, voice=VOICE, caption_style=dict(emph=["cobra", "inaam", "paise", "farm", "band", "zyada", "effect"]))

# ------------------------------------------------------------------ 1. CAST: add each character once
cast = Cast()
cast.add("afsar", kind="suit", color="#B59A5B", hat="police", hat_color="#8A7340", extras=["moustache"], trim="#7A1F1F", hair_color="#B5653F", stout=1.15)
cast.add("ramu", "farmer", color="#3E86D9")
cast.add("chacha", "merchant")
cast.add("leela", "woman")
cast.add("kid", "kid")

# ------------------------------------------------------------------ 2. HERO PROPS: the story's own objects
def cobra(x, z, t, up=1.0, seed=0, dead=False, color="#7A8F3A", face=1):
    """A cobra rising from its coil (up 0..1 = how far it has risen). A flat sprite, so it reads at any distance."""
    def fn(ctx, s, k):
        ink = k.ink; lw = max(1.5, .03 * s); body = k.c(color); belly = k.c("#E8DFA8"); u = clamp(up)
        if dead:                                                   # a limp rope with crossed-out eyes, to be carried
            ctx.move_to(-.38 * s, -.06 * s); ctx.curve_to(-.2 * s, .16 * s, .15 * s, .16 * s, .36 * s, -.02 * s); ctx.set_line_cap(cairo.LINE_CAP_ROUND)
            ctx.set_source_rgb(*ink); ctx.set_line_width(.12 * s + 2 * lw); ctx.stroke_preserve(); ctx.set_source_rgb(*body); ctx.set_line_width(.12 * s); ctx.stroke()
            ell(ctx, .4 * s, -.05 * s, .11 * s, .09 * s); ctx.set_source_rgb(*body); ctx.fill_preserve(); ctx.set_source_rgb(*ink); ctx.set_line_width(lw); ctx.stroke()
            for a_, b_ in (((.36, -.08), (.44, -.02)), ((.36, -.02), (.44, -.08))): ctx.move_to(a_[0] * s, a_[1] * s); ctx.line_to(b_[0] * s, b_[1] * s)
            ctx.set_source_rgb(*ink); ctx.set_line_width(lw * .8); ctx.stroke(); return
        for i in range(2): ell(ctx, 0, -(.07 + i * .1) * s, (.3 - i * .07) * s, (.1 - i * .015) * s); ctx.set_source_rgb(*body); ctx.fill_preserve(); ctx.set_source_rgb(*ink); ctx.set_line_width(lw); ctx.stroke()
        if u < .05: return
        sw = math.sin(t * 2.2 + seed) * .08 * u; h = .95 * u; hx, hy = (sw + .05 * face) * s, -(.2 + h) * s
        ctx.move_to(0, -.22 * s); ctx.curve_to(-.22 * face * s, -(.2 + h * .35) * s, (.25 * face + sw) * s, -(.2 + h * .6) * s, hx, hy); ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.set_source_rgb(*ink); ctx.set_line_width(.14 * s + 2 * lw); ctx.stroke_preserve(); ctx.set_source_rgb(*body); ctx.set_line_width(.14 * s); ctx.stroke()
        ell(ctx, hx, hy + .06 * s, .22 * s * u, .27 * s * u); ctx.set_source_rgb(*body); ctx.fill_preserve(); ctx.set_source_rgb(*ink); ctx.set_line_width(lw); ctx.stroke()      # hood
        ell(ctx, hx, hy + .1 * s, .1 * s * u, .17 * s * u); ctx.set_source_rgb(*belly); ctx.fill()
        ell(ctx, hx + .03 * face * s, hy - .1 * s, .12 * s, .1 * s); ctx.set_source_rgb(*body); ctx.fill_preserve(); ctx.set_source_rgb(*ink); ctx.set_line_width(lw); ctx.stroke()  # head
        for dx in (-.03, .07): ell(ctx, hx + (dx * face) * s, hy - .12 * s, .022 * s, .026 * s); ctx.set_source_rgb(*ink); ctx.fill()
        if (t * 1.3 + seed) % 1 < .3:
            ctx.move_to(hx + .14 * face * s, hy - .08 * s); ctx.line_to(hx + .26 * face * s, hy - .07 * s); ctx.set_source_rgb(.85, .15, .2); ctx.set_line_width(lw); ctx.stroke()
    return Sprite((x, 0, z), fn, r=1.4, shadow=0 if dead else .26)

def basket(x, z, lid=False):
    b = lathe([(.26, 0), (.36, .2), (.33, .42), (.36, .46)], "#C9A24A", n=10)
    for i in range(10): b.lines(i, [(0, .33, 1, .33), (0, .66, 1, .66)], "#8A6A2A")
    return b.move(x, 0, z)

def pop(t, t0, i=0, lag=.12):                               # staggered 0..1 rise used for cobras appearing one after another
    return back_out(seg(t, t0 + i * lag, t0 + i * lag + .35))

# ------------------------------------------------------------------ 3. PLACES: build each once, reuse in every shot set there
bazaar = sets.market(seed=3, signs=("CHAI", "MASALA", "KAPDA", "MITHAI"))
lane = sets.village(seed=2)
qila = sets.fort(seed=1)
aangan = sets.village(seed=5, houses=5)                      # a farmer's yard
for i in range(12): aangan.add(basket(-2.2 + (i % 4) * 1.45, -1.2 - (i // 4) * 1.5))
bazaar.add(at(P.table(1.3, .7), .9, -.7), at(P.chest(open_=.9), 2.0, -1.5, -25))          # the pay table: this story's extra props
qila.add(box(1.3, .8, 1.3, "#C9A27A").move(0, 0, -9.6).on(bias=3))                          # a block for the officer to stand on
stage_yellow = sets.studio("#FFD98A")
RNG = rng(7); SPOTS = [(RNG.uniform(-2.2, 2.2), RNG.uniform(-13, 3)) for _ in range(26)]

# ------------------------------------------------------------------ 4. SHOTS: one or two per sentence, timed from T
s = T                                                        # s[i].start / s[i].end = when sentence i is spoken

@film.shot(0, s[0].end, bazaar, [dict(u=0, look=(.4, 1.0, -.5), dist=5.8, yaw=26, pitch=7), dict(u=1, dist=4.5, yaw=14)], blur=1, name="hook: dead cobra for cash", trans="cut")
def hook(t):
    give = seg(t, .5, .9)
    return [cast("ramu", (-.15, .25), t, face=1, mood="happy", arms=((-.26, .52), (.42, 1.0))),
            at(cobra(0, 0, t, dead=True), .28, .3, 0, 1.0),
            cast("afsar", (.95, -1.35), t, face=-1, mood="proud", arms=((-.26, .52), (.42 + .12 * give, 1.02)), hold="money", talk=.6),
            fx.sparkle((.7, 1.25, -1.0), t - .7, .5, dur=1.6)]

@film.shot(s[1].start, s[1].end, bazaar, [dict(u=0, look=(0, .8, -3), dist=7, yaw=8, pitch=10), dict(u=1, dist=11, pitch=30, yaw=-8, ease="out")], name="cobras everywhere", trans="whip")
def more(t):
    t0 = s[1].start + .3; out = [cobra(x, z, t, pop(t, t0, i, .06), seed=i) for i, (x, z) in enumerate(SPOTS)]
    out += [cast("afsar", (.95, -1.35), t, face=-1, mood="shock" if t > t0 + .2 else "proud", **take(t, t0 + .2)), cast("ramu", (-1.0, .2), t, face=1, mood="nervous", **take(t, t0 + .35))]
    return out

t_log = T.at("ki log")
@film.shot(s[2].start, t_log, lane, [dict(u=0, look=(0, .5, -2), dist=6, yaw=-6, pitch=5, fov=46), dict(u=1, look=(0, .7, -5), dist=5, yaw=6, pitch=9)], name="a lane full of cobras")
def infested(t):
    return [cobra(x, z * .9 - 4.5, t, 1, seed=i) for i, (x, z) in enumerate(SPOTS)]

@film.shot(t_log, s[2].end, lane, [dict(u=0, look=(-4.5, 1.0, 4.9), dist=6.2, yaw=74, pitch=7), dict(u=1, dist=4.2, yaw=66, pitch=5)], blur=1, name="scared at the door")
def scared(t):
    out = [cobra(-3.0 + (i % 3) * .9, 3.4 + (i // 3) * 1.1, t, 1, seed=i, face=-1) for i in range(6)]
    peek = ease_out(seg(t, t_log + .2, t_log + .7))
    return out + [cast("leela", (-5.5 + .5 * peek, 4.7), t, face=1, mood="scared", arms="cover"), cast("kid", (-5.6 + .35 * peek, 5.5), t, face=1, mood="shock")]

t_el = T.at("elaan")
@film.shot(s[3].start, t_el + .9, qila, [dict(u=0, look=(0, 1.8, -9.2), dist=9.5, yaw=-10, pitch=3), dict(u=1, dist=5.2, yaw=5, pitch=1)], light="morning", name="the announcement")
def elaan(t):
    crowd = cast.crowd(4, -2.3, -.9, -6.8, -4.6, t, seed=4, face=1, moods=["neutral", "confused", "happy"], turn=0)       # two groups: the middle stays open
    crowd += cast.crowd(4, .9, 2.3, -6.8, -4.6, t, seed=9, face=-1, moods=["happy", "neutral", "confused"], turn=0)
    return crowd + [cast("afsar", (0, -9.6), t, y=.8, face=1, turn=0, mood="shout", arms="point_up", talk=1)]

@film.insert(t_el + .9, s[3].end, name="the order")
def order(ctx, t):
    inserts.sunburst(ctx, t, "#F2C97A", "#EDBE63")
    inserts.scroll(ctx, seg(t, t_el + .9, t_el + 1.3), "ELAAN", ("Har mare hue cobra par", "NAKAD INAAM", "- Sarkar"))

@film.shot(s[4].start, s[5].end, bazaar, [dict(u=0, look=(-.2, .9, .4), dist=9, yaw=40, pitch=20), dict(u=.55, dist=7.4, yaw=28, pitch=14), dict(u=1, look=(-.6, 1.0, .9), dist=6.4, yaw=16, pitch=10)], name="the plan works")
def works(t):
    q = [("ramu", "happy"), ("chacha", "joy"), ("leela", "happy"), ("kid", "happy")]; out = []
    leave = walk(t, s[5].start + .2, s[5].end + .6, (.2, .1), (-2.6, 2.6))                       # the first in line gets paid and walks off
    for i, (n, m) in enumerate(q):
        x, z = .2 - i * .62, .1 + i * .95                                                         # the queue runs back toward the camera, not sideways
        if i == 0 and t > s[5].start + .2: out.append(cast(n, leave, t, mood="joy", arms="cheer", hold="bag"))
        else:
            out += [cast(n, (x, z), t, face=1, mood=m, arms="hold"), at(cobra(0, 0, t, dead=True), x + .26, z + .05, 0, .8)]
    return out + [cast("afsar", (.95, -1.35), t, face=-1, mood="happy", arms="give", hold="coin", talk=.4), fx.confetti((.6, 1.0, -.5), t - s[5].start - .1, n=14, dur=1.4, spread=1.6, coin=True)]

t_idea = T.at("jab unhe")
@film.shot(s[6].start, s[6].end, bazaar, [dict(u=0, look=(-1.2, 1.2, 1.2), dist=3.8, yaw=18, pitch=4), dict(t=t_idea, dist=3.4, yaw=10), dict(t=t_idea + .35, look=(-1.2, 1.35, 1.2), dist=2.9, yaw=2, ease="back")], blur=2, name="the sly idea",
           over=lambda ctx, t, cam: fx.dim(ctx, .5 * seg(t, t_idea, t_idea + .3), *cam.px((-1.2, 1.45, 1.2))[:2], r=.3))
def idea(t):
    lit = t > t_idea
    return [cast("chacha", (-1.2, 1.2), t, face=1, mood="idea" if lit else "think", arms="point_up" if lit else "think", **take(t, t_idea)), cast("ramu", (-2.3, .2), t, face=1, mood="confused")]

@film.shot(s[7].start, s[7].end, aangan, [dict(u=0, look=(0, .5, -2.4), dist=5, yaw=-20, pitch=14), dict(u=1, dist=10.5, yaw=10, pitch=38, ease="io")], light="golden", name="cobra farms", trans="whip")
def farm(t):
    out = [cobra(-2.2 + (i % 4) * 1.45, -1.2 - (i // 4) * 1.5 - .02, t, pop(t, s[7].start + .3, i, .09) * .9, seed=i) for i in range(12)]
    return out + [cast("chacha", (2.9, -1.8), t, face=-1, mood="proud", arms="hips"), cast("ramu", (-3.6, -.4), t, face=1, mood="joy", arms="cheer")]

t_band = T.at("band kar")
@film.shot(s[8].start, t_band - .1, qila, [dict(u=0, look=(0, 1.25, -9.9), dist=4.2, yaw=14, pitch=3), dict(u=1, dist=2.6, yaw=4, roll=-4)], light="day", blur=1, name="the officer finds out")
def angry(t):
    k = seg(t, s[8].start + .8, s[8].start + 1.6)
    return [cast("afsar", (0, -10.2), t, face=1, turn=.2, mood="rage" if k > .5 else "shock", arms="fists" if k > .5 else "hang", flush=("#C23BD6", .75 * k))]

@film.insert(t_band - .1, s[8].end, name="reward cancelled", trans="cut")
def band(ctx, t):
    inserts.backdrop(ctx, "#7A1F1F", "#B5332E"); u = seg(t, t_band - .1, t_band + .12)
    ctx.translate(540, 900); ctx.scale(1 + .25 * (1 - ease_out(u)), 1 + .25 * (1 - ease_out(u))); ctx.translate(-540, -900)
    inserts.big_sign(ctx, 1, "INAAM\nBAND", "ab koi paisa nahin", fg="#B5332E")

@film.shot(s[9].start, s[9].end, aangan, [dict(u=0, look=(.6, .9, -1.6), dist=6.5, yaw=24, pitch=12), dict(u=1, dist=5.2, yaw=34, pitch=9)], light=lambda t: blend_light("golden", "dusk", seg(t, s[9].start, s[9].end)), name="worthless cobras")
def stuck(t):
    out = [cobra(-2.2 + (i % 4) * 1.45, -1.2 - (i // 4) * 1.5 - .02, t, .9, seed=i) for i in range(12)]
    return out + [cast("chacha", (2.6, -.6), t, face=-1, mood="confused", arms="shrug"), cast("ramu", (3.5, -1.5), t, face=-1, mood="sad")]

t_sadak = T.at("sadak")
@film.shot(s[10].start, s[10].end, lane, [dict(u=0, look=(-3.3, .9, 3.0), dist=5.2, yaw=34, pitch=8), dict(t=t_sadak, look=(-2.6, .7, 2.4), dist=5.8, yaw=20, pitch=12), dict(u=1, look=(-.6, .5, .6), dist=7.5, yaw=4, pitch=18)], light="dusk", name="set them free")
def free(t):
    go = seg(t, t_sadak - .3, s[10].end + .8); out = []
    for i in range(10):
        x0, z0 = -2.5 + (i % 2) * .3, 2.7 - (i // 2) * .15; x1, z1 = SPOTS[i][0] * .9, SPOTS[i][1] * .5 - .5; e = ease_io(clamp(go * 1.5 - i * .05))
        if e > 0: out.append(cobra(lerp(x0, x1, e), lerp(z0, z1, e), t, .3 + .7 * e, seed=i))
    return out + [basket(-2.9, 2.9).tilt(roll=75 * ease_out(go * 3), pivot=(-2.6, 0, 2.9)), cast("chacha", (-3.6, 3.0), t, face=1, mood="nervous", arms="push"), cast("ramu", (-4.3, 3.9), t, face=1, mood="nervous", arms="shrug")]

@film.shot(s[11].start, s[11].end, bazaar, [dict(u=0, look=(0, .9, -2), dist=5, yaw=10, pitch=8), dict(u=1, dist=12, yaw=-12, pitch=34, ease="out")], light="night", name="more than before", trans="cut",
           over=lambda ctx, t, cam: fx.focus_lines(ctx, W / 2, H * .42, t, .55 * pulse(t, s[11].start, .05, .9)))
def worse(t):
    run = walk(t, s[11].start + .2, s[11].end + .5, (.95, -1.35), (-2.2, 5))
    out = [cobra(x, z, t, 1, seed=i) for i, (x, z) in enumerate(SPOTS)] + [cobra(x * .7 + .4, z * .6 + 1.5, t, 1, seed=i + 40) for i, (x, z) in enumerate(SPOTS[:12])]
    return out + [cast("afsar", run, t, mood="scared", arms="cover", run=True)]

@film.shot(s[12].start, s[13].end, stage_yellow, [dict(u=0, look=(0, 1.0, 0), dist=5.2, yaw=-8, pitch=6), dict(t=s[13].start, dist=4.6, yaw=4), dict(u=1, look=(.1, 1.05, 0), dist=3.9, yaw=8)], name="the lesson",
           over=lambda ctx, t, cam: fx.rays(ctx, *cam.px((.6, 1.2, -.4))[:2], t, a=.35))
def lesson(t):
    grow = 1 + .7 * ease_io(seg(t, s[13].start, s[13].end - .3))
    snake = cobra(.6, -.3, t, 1, seed=3, face=-1); snake_big = Sprite(snake.pos, lambda ctx, sc, k: snake.fn(ctx, sc * grow, k), r=3, shadow=.3 * grow)
    return [cast("afsar", (-.75, .1), t, face=1, mood="tired" if t > s[13].start else "nervous", arms="facepalm" if t > s[13].start + .3 else "hang"), snake_big]

# ------------------------------------------------------------------ 5. SOUND: beds first, then one cue per visible event
film.music("caper", 0, s[9].start, .9).music("tense", s[9].start, t_sadak - .25, 1.0, stop_dead=True).music("bounce", s[12].start, None, .8)
film.bed("crowd_bed", 0, s[1].end, .8).bed("birds", s[2].start, s[8].end, .7).bed("night", s[10].start, s[11].end, 1.0)
film.cue(.7, "coin").cue(s[1].start - .05, "whoosh").cue(s[1].start + .3, "hiss").cue(s[1].start + .5, "boing", gain=.6)
film.steps(walk(0, s[5].start + .2, s[5].end + .6, (.2, .1), (-2.6, 2.6))["plants"], "concrete", .5)
film.cue(t_log + .2, "creak").cue(t_el, "tada", gain=.7).cue(t_el + .9, "paper").cue(t_el + 1.2, "stamp", weight=.6)
film.cue(s[5].start + .2, "coin").cue(s[5].start + .5, "coin", pitch=1.12).cue(s[5].start + .8, "coin", pitch=.9)
film.cue(t_idea, "ding").cue(t_idea + .1, "twinkle").cue(s[7].start - .05, "whoosh")
for i in range(12): film.cue(s[7].start + .3 + i * .09, "pop", gain=.5, pitch=.8 + (i % 5) * .1)
film.cue(s[8].start + 1.0, "rumble", dur=1.2, gain=.5).cue(t_band - .1, "stamp").cue(t_band - .05, "thud").cue(s[9].start + .6, "womp", gain=.6)
film.cue(t_sadak - .2, "sting").cue(t_sadak, "hiss", dur=1.4).cue(s[11].start, "crash", weight=.6).cue(s[11].start + .1, "hiss", dur=1.6, gain=.6)
film.cue(s[13].start, "slide", up=True).cue(s[13].end - .6, "boing")

if __name__ == "__main__":
    film.run()
