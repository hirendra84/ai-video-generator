"""Toonkit inserts: flat 2D close-ups that break up the 3D shots - the newspaper, the royal order, the calendar, the phone,
a cutaway of the ground, a time card. Call design(ctx) first (or use these inside film.insert), then draw in 1080 x 1920.

Every function takes u = 0..1 progress of its entrance (use seg(t, t0, t0 + 0.4)) so it arrives with a move, never a cut.
"""
import math

from . import core as C
from .core import cairo

INK = "#1D1524"


def backdrop(ctx, top="#2C7BD6", bottom="#CDE9FB"):
    ctx.set_source(C.lin(0, 0, 0, 1920, [(0, top), (1, bottom)])); ctx.rectangle(0, 0, 1080, 1920); ctx.fill()


def sunburst(ctx, t, c1="#FFD23F", c2="#FFB52E", cx=540, cy=900, n=16):
    """Turning two-tone rays: the classic backdrop for a reveal, a prize, a 'ta-da'."""
    C.src(ctx, c1); ctx.rectangle(0, 0, 1080, 1920); ctx.fill()
    for i in range(n):
        a0 = i * math.tau / n + t * .22; a1 = a0 + math.tau / n / 2
        ctx.move_to(cx, cy); ctx.line_to(cx + math.cos(a0) * 2600, cy + math.sin(a0) * 2600); ctx.line_to(cx + math.cos(a1) * 2600, cy + math.sin(a1) * 2600); ctx.close_path()
    C.fill(ctx, c2)


def _enter(ctx, u, cx=540, cy=900, spin=10):
    e = C.back_out(C.clamp(u), 1.4); ctx.translate(cx, cy + (1 - e) * 900); ctx.rotate(math.radians((1 - e) * spin - 3)); ctx.scale(.7 + .3 * e, .7 + .3 * e)


def newspaper(ctx, u, name="THE DAILY NEWS", headline="BIG NEWS!", sub="", date="", w=860, h=1080, cy=880, picture=None):
    """A newspaper front page that slides up and settles. headline max ~18 characters per line (use \\n for two lines).
    picture(ctx, w, h): optional function drawing the photo box (e.g. a character with cast.flat)."""
    ctx.save(); _enter(ctx, u, 540, cy); x, y = -w / 2, -h / 2
    C.drop_shadow(ctx, x, y, w, h, 6, 30, .5, 18); ctx.rectangle(x, y, w, h); C.fs(ctx, "#F6EFD9", INK, 5)
    C.text(ctx, name, 0, y + 110, 78, INK, "serif", align="center", max_w=w - 80)
    for yy in (y + 140, y + 150): ctx.move_to(x + 36, yy); ctx.line_to(x + w - 36, yy)
    C.stroke(ctx, INK, 3)
    if date: C.text(ctx, date, 0, y + 190, 28, "#5A5248", "type", align="center")
    yy = y + 300
    for line in headline.split("\n"):
        C.text(ctx, line, 0, yy, 124, INK, "display", align="center", max_w=w - 90); yy += 128
    if sub: C.text(ctx, sub, 0, yy - 30, 40, "#3A342C", "serif", italic=False, align="center", max_w=w - 100); yy += 40
    bx, by, bw, bh = x + 50, yy, w * .5, h / 2 - yy - 50
    if bh > 120:
        ctx.rectangle(bx, by, bw, bh); C.fs(ctx, "#D9D0B4", INK, 3)
        if picture: ctx.save(); ctx.rectangle(bx, by, bw, bh); ctx.clip(); ctx.translate(bx, by); picture(ctx, bw, bh); ctx.restore()
        for i in range(int(bh / 30)):
            ctx.move_to(bx + bw + 30, by + 14 + i * 30); ctx.line_to(x + w - 50 - (60 if i % 4 == 3 else 0), by + 14 + i * 30)
        C.stroke(ctx, "#8E8672", 5, cap="butt")
    ctx.restore()


def scroll(ctx, u, title="ROYAL ORDER", lines=("By order of the king",), seal=True, w=760, h=1000, cy=880, paper="#F2DFAE"):
    """A parchment notice / royal order / old letter with a wax seal. lines: 2-5 short lines in the hand font."""
    ctx.save(); _enter(ctx, u, 540, cy, spin=-8); x, y = -w / 2, -h / 2
    C.drop_shadow(ctx, x, y, w, h, 20, 30, .45, 18); C.rrect(ctx, x, y, w, h, 18); C.fs(ctx, paper, "#7A5A2E", 5)
    for yy in (y - 6, y + h - 34): C.rrect(ctx, x - 40, yy, w + 80, 40, 20); C.fs(ctx, C.shade(paper, -.15), "#7A5A2E", 5)
    C.text(ctx, title, 0, y + 170, 86, "#5A2A1E", "serif", align="center", max_w=w - 100)
    ctx.move_to(x + 120, y + 205); ctx.line_to(x + w - 120, y + 205); C.stroke(ctx, "#5A2A1E", 3)
    for i, ln in enumerate(lines): C.text(ctx, ln, 0, y + 320 + i * 96, 60, "#3A2A1E", "hand", bold=True, align="center", max_w=w - 110)
    if seal:
        C.ell(ctx, w * .28, h * .34, 70, 70); C.fs(ctx, "#B5332E", "#7A1F1F", 5); C.ell(ctx, w * .28, h * .34, 42, 42); C.stroke(ctx, "#7A1F1F", 4)
    ctx.restore()


def calendar(ctx, u, month="MAY", day="15", year="", flip=0.0, cy=880, color="#D9382E"):
    """A wall calendar page. flip 0..1 tears the top page off to show the next (draw it again with the new date under it)."""
    ctx.save(); _enter(ctx, u, 540, cy, spin=6); w, h = 560, 660; x, y = -w / 2, -h / 2
    C.drop_shadow(ctx, x, y, w, h, 20, 26, .45, 16); C.rrect(ctx, x, y, w, h, 26); C.fs(ctx, "#FFFDF5", INK, 6)
    ctx.save(); C.rrect(ctx, x, y, w, h, 26); ctx.clip(); ctx.rectangle(x, y, w, 170); C.fill(ctx, color); ctx.restore()
    C.text(ctx, month + (" " + year if year else ""), 0, y + 122, 96, "#FFFFFF", "display", align="center", max_w=w - 60)
    C.text(ctx, str(day), 0, y + 520, 360, INK, "display", align="center", max_w=w - 80)
    for sx in (-150, 150): C.rrect(ctx, sx - 14, y - 40, 28, 90, 14); C.fs(ctx, "#B8C2CC", INK, 4)
    if flip > 0:
        ctx.save(); ctx.translate(0, y + 170); ctx.rotate(-flip * 1.1); ctx.translate(flip * 500, flip * flip * 1300)
        ctx.rectangle(x, 0, w, h - 170); C.fs(ctx, "#F4EFE0", INK, 5); ctx.restore()
    ctx.restore()


def phone(ctx, u, lines=(("them", "Kahan ho?"), ("me", "Aa raha hoon")), title="Messages", cy=920, color="#22252E"):
    """A phone with a chat on it. lines: [("them" | "me", text)]. Reveal bubbles one by one by passing only the first n."""
    ctx.save(); _enter(ctx, u, 540, cy, spin=5); w, h = 620, 1180; x, y = -w / 2, -h / 2
    C.drop_shadow(ctx, x, y, w, h, 70, 30, .5, 20); C.rrect(ctx, x, y, w, h, 70); C.fs(ctx, color, INK, 6)
    C.rrect(ctx, x + 24, y + 24, w - 48, h - 48, 50); C.fill(ctx, "#F2F5F9"); C.rrect(ctx, -90, y + 38, 180, 34, 17); C.fill(ctx, color)
    C.text(ctx, title, 0, y + 150, 46, INK, "sans", bold=True, align="center"); ctx.move_to(x + 24, y + 180); ctx.line_to(x + w - 24, y + 180); C.stroke(ctx, "#C9D2DC", 3)
    yy = y + 240
    for who, s in lines:
        me = who == "me"; L = C.wrap(ctx, s, 400, "sans", 40, True); bw = max(C.text_w(ctx, l, "sans", 40, True) for l in L) + 56; bh = len(L) * 52 + 36
        bx = x + w - 60 - bw if me else x + 60; C.rrect(ctx, bx, yy, bw, bh, 28); C.fill(ctx, "#2E86DE" if me else "#DDE3EA")
        for i, l in enumerate(L): C.text(ctx, l, bx + 28, yy + 54 + i * 52, 40, "#FFFFFF" if me else INK, "sans", bold=True)
        yy += bh + 26
    ctx.restore()


def big_sign(ctx, u, text="CLOSED", sub="", board="#FBF3D9", fg="#7A1F1F", w=820, h=520, cy=860):
    """A painted board filling the frame: shop sign, warning, notice, price, 'WANTED'. text may hold \\n."""
    ctx.save(); _enter(ctx, u, 540, cy, spin=-6); x, y = -w / 2, -h / 2
    C.drop_shadow(ctx, x, y, w, h, 18, 30, .5, 18); C.rrect(ctx, x, y, w, h, 18); C.fs(ctx, board, INK, 7); C.rrect(ctx, x + 22, y + 22, w - 44, h - 44, 10); C.stroke(ctx, fg, 5)
    L = text.split("\n"); size = min(190, (h - 140 - (60 if sub else 0)) / len(L)); yy = -((len(L) - 1) * size) / 2 + size * .34 - (30 if sub else 0)
    for l in L: C.text(ctx, l, 0, yy, size, fg, "display", align="center", max_w=w - 110); yy += size
    if sub: C.text(ctx, sub, 0, h / 2 - 60, 50, INK, "sans", bold=True, align="center", max_w=w - 110)
    for sx, sy in ((x + 40, y + 40), (x + w - 40, y + 40), (x + 40, y + h - 40), (x + w - 40, y + h - 40)): C.ell(ctx, sx, sy, 9, 9); C.fill(ctx, "#8E99A6")
    ctx.restore()


def time_card(ctx, u, text="3 SAAL BAAD", bg="#1D1524", fg="#FFE14A"):
    """A full-frame card for a jump in time or place. Keep it under 1.2 seconds."""
    C.src(ctx, bg); ctx.rectangle(0, 0, 1080, 1920); ctx.fill(); e = C.back_out(C.clamp(u * 1.4))
    ctx.save(); ctx.translate(540, 900); ctx.scale(.8 + .2 * e, .8 + .2 * e); C.text(ctx, text, 0, 40, 150, fg, "display", align="center", max_w=900, a=C.clamp(u * 3)); ctx.restore()


def cutaway(ctx, ground_y=760, sky=("#2C7BD6", "#CDE9FB"), layers=(("#6FBF4A", 46), ("#8A5A3C", 260), ("#6E4A32", 320), ("#565058", 700)), stones=True, seed=1):
    """A side-on slice through the ground for 'what is really happening underneath / inside' explanations.
    layers: (colour, thickness) from the surface down. Draw pipes, roots, tunnels, coffins, treasure on top yourself."""
    backdrop(ctx, *sky); y = ground_y; r = C.rng(seed)
    for col, th in layers:
        ctx.rectangle(0, y, 1080, th + 2); C.fill(ctx, col); y += th
    ctx.move_to(0, ground_y); ctx.line_to(1080, ground_y); C.stroke(ctx, INK, 6)
    if stones:
        for i in range(26):
            x, yy, s = r.uniform(0, 1080), r.uniform(ground_y + 80, 1900), r.uniform(8, 22); C.ell(ctx, x, yy, s, s * .7); C.fill(ctx, "#000000", .14)


def arrow(ctx, pts, u=1.0, color="#E0322B", width=16):
    """A pointer arrow that grows along its path: 'this bit', 'it goes here', cause and effect in a cutaway."""
    C.arrow(ctx, pts, INK, width + 9, u); C.arrow(ctx, pts, color, width, u)


def label(ctx, s, x, y, size=58, fg="#FFFFFF", bg="#1D1524", u=1.0):
    """A small tag naming a part of a diagram (2-3 words)."""
    if u <= 0: return
    w = C.text_w(ctx, s, "sans", size, True) + 44; e = C.back_out(C.clamp(u))
    ctx.save(); ctx.translate(x, y); ctx.scale(e, e); C.rrect(ctx, -w / 2, -size * .8, w, size * 1.3, size * .3); C.fs(ctx, bg, "#FFFFFF", 4)
    C.text(ctx, s, 0, size * .16, size, fg, "sans", bold=True, align="center"); ctx.restore()
