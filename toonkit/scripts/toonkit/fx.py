"""Toonkit effects. Two kinds:

World effects return a Sprite to put in stage.draw(add=[...]). They take `age` = seconds since the effect began and
return None before it starts and after it ends, so they can sit in the add-list for the whole shot:
    add=[..., fx.puff((1, 0, 0), t - t_land), fx.burst((1, 1, 0), t - t_hit)]

Screen effects draw straight on the frame after stage.draw: fx.rain(ctx, t), fx.focus_lines(ctx, x, y, t), fx.tint(...).
"""
import math

from . import core as C
from .core import cairo
from .world import Sprite, INK


# ------------------------------------------------------------------ world effects
def puff(pos, age, r=0.7, color="#E9DFC8", dur=0.7, n=6):
    """A dust / smoke puff that bursts out and fades: footfalls, landings, things dropped, a door slammed."""
    if age is None or age < 0 or age > dur: return None
    u = age / dur
    def fn(ctx, s, k):
        for i in range(n):
            a = i * math.tau / n + .4; d = r * C.ease_out(u, 3) * (.7 + .3 * C.hash1(i, 5)); rr = r * (.42 - .22 * u) * (.7 + .5 * C.hash1(i, 9))
            C.ell(ctx, math.cos(a) * d * s, -(abs(math.sin(a)) * d * .55 + .1 * r) * s, rr * s, rr * s)
            ctx.set_source_rgba(*k.c(color), .9 * (1 - u) ** 1.3); ctx.fill()
    return Sprite(pos, fn, r=r * 2.2, bias=-.3)


def burst(pos, age, r=0.9, color="#FFE14A", dur=0.35, n=9):
    """Impact star: a hit, a slap, a clang, a sudden idea."""
    if age is None or age < 0 or age > dur: return None
    u = age / dur
    def fn(ctx, s, k):
        for i in range(n):
            a = i * math.tau / n + .2; r0 = r * (.25 + .6 * C.ease_out(u)); r1 = r * (.45 + .75 * C.ease_out(u))
            ctx.move_to(math.cos(a) * r0 * s, math.sin(a) * r0 * s); ctx.line_to(math.cos(a) * r1 * s, math.sin(a) * r1 * s)
        ctx.set_source_rgba(*C.rgb(INK), 1 - u); ctx.set_line_width(max(2, .11 * s) * (1 - u * .5)); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke_preserve()
        ctx.set_source_rgba(*C.rgb(color), 1 - u); ctx.set_line_width(max(1, .06 * s) * (1 - u * .5)); ctx.stroke()
    return Sprite(pos, fn, r=r * 2, lit=False, bias=-.4)


def sparkle(pos, age, r=0.8, color="#FFF3B0", n=5, dur=None, seed=1):
    """Twinkling stars around something precious or clever. dur=None keeps twinkling."""
    if age is None or age < 0 or (dur and age > dur): return None
    def fn(ctx, s, k):
        for i in range(n):
            ph = (age * 1.4 + C.hash1(i, seed)) % 1; a = C.hash1(i, seed + 3) * math.tau; d = r * (.4 + .6 * C.hash1(i, seed + 5))
            x, y = math.cos(a) * d * s, -abs(math.sin(a)) * d * s - .2 * r * s; q = math.sin(ph * math.pi) * r * .22 * s
            ctx.move_to(x, y - q); ctx.curve_to(x, y, x, y, x + q, y); ctx.curve_to(x, y, x, y, x, y + q); ctx.curve_to(x, y, x, y, x - q, y); ctx.curve_to(x, y, x, y, x, y - q)
            C.fill(ctx, color, .95)
    return Sprite(pos, fn, r=r * 1.6, lit=False, bias=-.4)


def debris(pos, age, n=12, color="#B9B4A8", speed=4.0, dur=1.3, size=0.16, seed=1):
    """Chunks flying out and falling: a wall breaking, a pot smashing, a crash."""
    if age is None or age < 0 or age > dur: return None
    def fn(ctx, s, k):
        for i in range(n):
            a = math.radians(20 + 140 * C.hash1(i, seed)); v = speed * (.5 + .7 * C.hash1(i, seed + 2))
            x = math.cos(a) * v * age * (1 if i % 2 else -1) * .6; y = math.sin(a) * v * age - 4.9 * age * age
            if y < -.05: continue
            ctx.save(); ctx.translate(x * s, -y * s); ctx.rotate(age * (5 + i)); q = size * (.6 + .8 * C.hash1(i, seed + 7)) * s
            C.poly(ctx, [(-q, -q * .7), (q, -q * .5), (q * .6, q * .8), (-q * .8, q * .5)]); ctx.set_source_rgb(*k.c(C.shade(color, -.1 + .2 * C.hash1(i, 4)))); ctx.fill_preserve()
            ctx.set_source_rgb(*k.ink); ctx.set_line_width(max(1, .025 * s)); ctx.stroke(); ctx.restore()
    return Sprite(pos, fn, r=speed * dur, bias=-.3)


def confetti(pos, age, n=40, dur=3.0, spread=3.0, seed=1, colors=("#E0462E", "#F2C230", "#3E86D9", "#58B368", "#FF6FA5"), coin=False):
    """Paper confetti (or coins with coin=True) thrown up and fluttering down: a win, a festival, a jackpot."""
    if age is None or age < 0 or age > dur: return None
    def fn(ctx, s, k):
        for i in range(n):
            vx = (C.hash1(i, seed) - .5) * spread; vy = 3 + 3 * C.hash1(i, seed + 1); g = 4.9 if coin else 2.2
            x = vx * age + .3 * math.sin(age * 5 + i) * (0 if coin else 1); y = vy * age - g * age * age
            if y < 0: continue
            ctx.save(); ctx.translate(x * s, -y * s); ctx.rotate(age * 6 + i)
            if coin: C.ell(ctx, 0, 0, .09 * s, .09 * s * abs(math.cos(age * 9 + i)) + 1); ctx.set_source_rgb(*k.c("#F2C230")); ctx.fill_preserve(); ctx.set_source_rgb(*k.ink); ctx.set_line_width(max(1, .02 * s)); ctx.stroke()
            else: ctx.rectangle(-.06 * s, -.03 * s, .12 * s, .06 * s * abs(math.cos(age * 7 + i)) + 1); ctx.set_source_rgb(*k.c(colors[i % len(colors)])); ctx.fill()
            ctx.restore()
    return Sprite(pos, fn, r=spread + 4, bias=-.3)


def splash(pos, age, r=0.8, color="#BFE3F7", dur=0.6):
    if age is None or age < 0 or age > dur: return None
    u = age / dur
    def fn(ctx, s, k):
        for i in range(7):
            a = math.radians(30 + i * 20); d = r * C.ease_out(u) * (.8 + .4 * C.hash1(i, 2)); y = math.sin(a) * d - 2.2 * u * u * r
            C.ell(ctx, math.cos(a) * d * s, -y * s, .09 * r * s * (1.4 - u), .13 * r * s * (1.4 - u)); ctx.set_source_rgba(*k.c(color), 1 - u * .7); ctx.fill()
        C.ell(ctx, 0, 0, r * (.4 + u) * s, r * (.12 + .25 * u) * s); ctx.set_source_rgba(*k.c("#FFFFFF"), .8 * (1 - u)); ctx.set_line_width(max(1, .04 * s)); ctx.stroke()
    return Sprite(pos, fn, r=r * 2.5, bias=-.3)


def ring(pos, age, r=3.0, color="#FFFFFF", dur=0.6):
    """A flat shockwave spreading on the ground: a stomp, an explosion, an earthquake starting."""
    if age is None or age < 0 or age > dur: return None
    u = age / dur
    def fn(ctx, s, k):
        tilt = max(.12, abs(float(k.cam.fwd[1])) + .1); rr = r * C.ease_out(u) * s
        C.ell(ctx, 0, 0, rr, rr * tilt); ctx.set_source_rgba(*C.rgb(color), .85 * (1 - u)); ctx.set_line_width(max(2, .16 * s * (1 - u))); ctx.stroke()
    return Sprite(pos, fn, r=r * 1.2, lit=False, bias=.5)


def bolt(pos, age, h=30.0, dur=0.28, seed=1):
    """Lightning striking a point. Pair it with core.flash(ctx, ...) and a 'thunder' cue."""
    if age is None or age < 0 or age > dur: return None
    def fn(ctx, s, k):
        P = [(0, 0)]
        for i in range(1, 9): P.append(((C.hash1(i, seed + int(age * 30)) - .5) * h * .14 * s, -i / 8 * h * s))
        C.poly(ctx, P, False); ctx.set_source_rgba(.7, .8, 1, .5); ctx.set_line_width(max(6, .5 * s)); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke_preserve()
        ctx.set_source_rgba(1, 1, 1, 1); ctx.set_line_width(max(2, .16 * s)); ctx.stroke()
    return Sprite(pos, fn, r=h, lit=False, bias=-.5)


def word(pos, age, text="BOOM!", color="#FFE14A", size=0.5, dur=0.8):
    """A comic sound word popping out of an event (CRASH! DING! WAH?). Use it at most two or three times in a video."""
    if age is None or age < 0 or age > dur: return None
    u = age / dur
    def fn(ctx, s, k):
        z = C.back_out(C.clamp(u * 4), 2.4) * (1 - C.seg(u, .8, 1)); px = size * s * z
        if px < 2: return
        C.font(ctx, "display", px); e = ctx.text_extents(text)
        if e.width > C.W * .7: px *= C.W * .7 / e.width; C.font(ctx, "display", px); e = ctx.text_extents(text)      # never wider than the frame
        ctx.rotate(-.12); ctx.move_to(-e.width / 2, 0); ctx.text_path(text)
        ctx.set_source_rgb(*C.rgb(INK)); ctx.set_line_width(px * .22); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke_preserve(); ctx.set_source_rgb(*C.rgb(color)); ctx.fill()
    return Sprite(pos, fn, r=size * 4, lit=False, bias=-.6)


def beam(pos, age=0.0, h=12.0, w=2.2, color="#FFF3B0", a=0.35):
    """A soft shaft of light falling on a spot: a discovery, a 'chosen one' moment, a window at night."""
    if age is None or age < 0: return None
    def fn(ctx, s, k):
        g = C.lin(0, -h * s, 0, 0, [(0, color, 0), (.5, color, a * C.clamp(age * 3)), (1, color, a * .5 * C.clamp(age * 3))])
        C.poly(ctx, [(-w * .35 * s, -h * s), (w * .35 * s, -h * s), (w * s, 0), (-w * s, 0)]); ctx.save(); ctx.set_operator(cairo.OPERATOR_SCREEN); ctx.set_source(g); ctx.fill(); ctx.restore()
    return Sprite(pos, fn, r=h, lit=False, bias=-.2)


# ------------------------------------------------------------------ screen effects (call after stage.draw)
def rain(ctx, t, amount=1.0, angle=12, color="#DCEBFF"):
    W, H, U = C.W, C.H, C.U; n = int(110 * amount); a = math.radians(angle)
    for i in range(n):
        sp = 2600 + 1400 * C.hash1(i, 3); x = (C.hash1(i, 1) * 1.3 - .15) * W; y = ((C.hash1(i, 2) + t * sp / 1920) % 1.15 - .08) * H; L = (40 + 60 * C.hash1(i, 4)) * U
        ctx.move_to(x, y); ctx.line_to(x - math.sin(a) * L, y + math.cos(a) * L)
    ctx.set_source_rgba(*C.rgb(color), .42); ctx.set_line_width(2.2 * U); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke()


def snow(ctx, t, amount=1.0):
    W, H, U = C.W, C.H, C.U
    for i in range(int(90 * amount)):
        d = .4 + .6 * C.hash1(i, 5); x = ((C.hash1(i, 1) + .04 * math.sin(t * .8 + i) + t * .01) % 1) * W; y = ((C.hash1(i, 2) + t * .09 * d) % 1.05 - .03) * H
        C.ell(ctx, x, y, 6 * d * U, 6 * d * U); C.fill(ctx, "#FFFFFF", .55 + .4 * d)


def speed_lines(ctx, t, angle=0.0, amount=1.0, color="#FFFFFF"):
    """Streaks across the frame for a fast move (a chase, a fall, a zoom). angle 0 = horizontal, 90 = vertical."""
    W, H, U = C.W, C.H, C.U; ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(math.radians(angle)); R = math.hypot(W, H)
    for i in range(int(26 * amount)):
        y = (C.hash1(i, 1) - .5) * R; x = ((C.hash1(i, 2) + t * (2.5 + 2 * C.hash1(i, 3))) % 1.4 - .7) * R; L = (.1 + .2 * C.hash1(i, 4)) * R
        ctx.move_to(x, y); ctx.line_to(x + L, y)
    ctx.set_source_rgba(*C.rgb(color), .5); ctx.set_line_width(5 * U); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke(); ctx.restore()


def focus_lines(ctx, x, y, t, a=1.0, color="#FFFFFF", inner=0.34):
    """Manga-style lines racing toward a point: shock, a big reveal, 'he did WHAT?'. x, y in pixels (cam.px(point)[:2])."""
    W, H = C.W, C.H; R = math.hypot(W, H); n = 46; k = int(t * 12)
    for i in range(n):
        ang = i * math.tau / n + C.hash1(i, k) * .09; r0 = H * inner * (.8 + .5 * C.hash1(i, k + 3)); w = .012 + .02 * C.hash1(i, k + 7)
        ctx.move_to(x + math.cos(ang) * r0, y + math.sin(ang) * r0); ctx.line_to(x + math.cos(ang - w) * R, y + math.sin(ang - w) * R); ctx.line_to(x + math.cos(ang + w) * R, y + math.sin(ang + w) * R); ctx.close_path()
    ctx.set_source_rgba(*C.rgb(color), .8 * a); ctx.fill()


def tint(ctx, color, a=0.25, op="multiply"):
    """Wash the whole frame: memory (sepia), danger (red), cold, dream."""
    C.grade(ctx, color, a, op)


def dim(ctx, a=0.45, x=None, y=None, r=0.42):
    """Darken everything except a soft circle (a spotlight on the thing the line is about). x, y in pixels."""
    W, H = C.W, C.H
    if x is None: C.flash(ctx, a, "#000010"); return
    ctx.set_source(C.rad(x, y, H * r * .55, H * r * 1.5, [(0, "#000010", 0), (1, "#000010", a)])); ctx.rectangle(0, 0, W, H); ctx.fill()


def rays(ctx, x, y, t, color="#FFF3B0", a=0.5, n=14):
    """Slowly turning rays behind a hero object or a title moment. x, y in pixels."""
    R = math.hypot(C.W, C.H); ctx.save(); ctx.set_operator(cairo.OPERATOR_SCREEN)
    for i in range(n):
        a0 = i * math.tau / n + t * .25; w = math.tau / n * .28
        ctx.move_to(x, y); ctx.line_to(x + math.cos(a0 - w) * R, y + math.sin(a0 - w) * R); ctx.line_to(x + math.cos(a0 + w) * R, y + math.sin(a0 + w) * R); ctx.close_path()
    ctx.set_source(C.rad(x, y, 0, R * .7, [(0, color, a), (1, color, 0)])); ctx.fill(); ctx.restore()
