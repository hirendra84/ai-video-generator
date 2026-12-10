"""Toonkit cast: flat 2D bean-head characters that stand in the 3D world as sprites.

The build is fixed so every video matches: a big round head (about 40 % of the height) with a thick ink outline and a
simple face, a small bean body in one costume colour, thin ink stick arms and legs, dot hands. Characters are told apart
by costume colour, hat, hair and one or two face extras - never by drawing them in a different style.

  cast = Cast()
  cast.add("raju", "villager", color="#2F7FD8", hat="turban", hat_color="#E0462E", extras=["moustache"])
  stage.draw(ctx, cam, t, add=[cast("raju", (0, 0), t, mood="smug", arms="point", face=1)])
"""
import math

from . import core as C
from .core import cairo
from .world import Sprite, INK

SKINS = dict(paper="#FFF8EE", light="#FFE3C6", tan="#F3C89C", brown="#C98F62", dark="#8D5B3E", gold="#FFD766")
MOUTH, TONGUE, WHITE = "#5A1E28", "#E86E78", "#FFFFFF"

# ------------------------------------------------------------------ looks
ROLES = dict(   # ready costumes; override anything in cast.add(name, role, color=..., hat=...)
    villager=dict(kind="shirt", color="#3E86D9"),
    woman=dict(kind="dress", color="#D9487A", hair="bun", hair_color="#2B1B14"),
    farmer=dict(kind="shirt", color="#C9A24A", hat="turban", hat_color="#E0462E", extras=["moustache"]),
    king=dict(kind="robe", color="#7A2E8E", hat="crown", extras=["beard", "sash"], trim="#F2C230", hair_color="#3A2A1E"),
    queen=dict(kind="dress", color="#B5275B", hat="crown", hair="long", hair_color="#2B1B14", trim="#F2C230"),
    minister=dict(kind="robe", color="#2E6E5E", hat="turban", hat_color="#F2C230", extras=["moustache"]),
    soldier=dict(kind="armor", color="#8C96A8", hat="helmet", hat_color="#9AA5B8", trim="#B5332E"),
    guard=dict(kind="shirt", color="#3B4A6B", hat="police", hat_color="#27324D", extras=["belt"]),
    boss=dict(kind="suit", color="#27324D", hair="side", hair_color="#8E8E96", trim="#C0392B"),
    clerk=dict(kind="suit", color="#5B6B7A", hair="short", hair_color="#2B1B14", extras=["glasses"], trim="#2E86DE"),
    worker=dict(kind="shirt", color="#E8822E", hat="hardhat", hat_color="#F5C518"),
    engineer=dict(kind="shirt", color="#2F9E8F", hat="cap", hat_color="#56657A", extras=["belt"]),
    scientist=dict(kind="coat", color="#F4F6F8", hair="spiky", hair_color="#B9BCC6", extras=["glasses"]),
    doctor=dict(kind="coat", color="#F4F6F8", hair="short", hair_color="#2B1B14", trim="#2E86DE"),
    chef=dict(kind="apron", color="#F4F6F8", hat="chef", hat_color="#FFFFFF"),
    merchant=dict(kind="shirt", color="#B5653F", hat="topi", hat_color="#F4F0E6", extras=["moustache"], stout=1.25),
    rich=dict(kind="suit", color="#C9A227", hat="tophat", hat_color="#1D1524", extras=["moustache"], stout=1.2, trim="#7A1F1F"),
    old=dict(kind="robe", color="#B9A27C", hair="bald", extras=["beard"], hair_color="#E9E9EE"),
    sage=dict(kind="robe", color="#E8862E", hair="bun", hair_color="#E9E9EE", extras=["beard"]),
    kid=dict(kind="shirt", color="#F0902C", hat="cap", hat_color="#E2453C", size=.72, head=1.12),
    teacher=dict(kind="dress", color="#3E7C5A", hair="bun", hair_color="#3A2A1E", extras=["glasses"]),
    pirate=dict(kind="coat", color="#B5332E", hat="bandana", hat_color="#27324D", extras=["beard", "eyepatch"], hair_color="#2B1B14"),
    sailor=dict(kind="shirt", color="#F4F6F8", hat="beanie", hat_color="#2E5E9E", extras=["stripes"], trim="#2E5E9E"),
    thief=dict(kind="shirt", color="#2B2B33", hat="beanie", hat_color="#1D1524", extras=["mask"]),
    police=dict(kind="shirt", color="#B58A4A", hat="police", hat_color="#6B4A22", extras=["belt", "moustache"]),
    monk=dict(kind="robe", color="#C0562B", hair="bald"),
    wizard=dict(kind="robe", color="#3D3A8E", hat="wizard", hat_color="#3D3A8E", extras=["beard"], hair_color="#E9E9EE"),
    cowboy=dict(kind="shirt", color="#9B5B3C", hat="cowboy", hat_color="#6B4226", extras=["belt"]),
    student=dict(kind="shirt", color="#58B368", hair="short", hair_color="#2B1B14"),
    granny=dict(kind="dress", color="#8E6FB5", hair="bun", hair_color="#E9E9EE", extras=["glasses"], size=.9),
)

MOODS = dict(   # eyes, brows (angle: + = sad/inner end up, - = angry/inner end down; None = no brows), mouth, built-in emote
    neutral=("dot", None, "flat", None), happy=("dot", None, "smile", None), joy=("arc", None, "grin", None),
    laugh=("arc", 6, "laugh", None), smug=("lid", -8, "smirk", None), proud=("arc", None, "smile", None),
    angry=("dot", -24, "frown", None), rage=("dot", -30, "grit", "steam"), shout=("dot", -20, "shout", None),
    sad=("dot", 22, "frown", None), cry=("shut", 24, "wail", "tears"), shock=("wide", 12, "o", None),
    scared=("wide", 24, "wavy", "sweat"), nervous=("dot", 18, "wavy", "sweat"), think=("side", -6, "flat", None),
    confused=("uneven", 10, "wavy", "?"), deadpan=("lid", None, "flat", None), evil=("lid", -22, "grin", None),
    sleepy=("lid", 8, "o", None), sleep=("shut", None, "o", "zzz"), love=("heart", None, "smile", None),
    dizzy=("x", 12, "wavy", "stars"), wink=("wink", None, "smirk", None), tired=("lid", 16, "frown", "sweat"),
    idea=("wide", 10, "grin", "idea"), dead=("x", None, "flat", None),
)

ARMS = dict(   # (left hand, right hand) in metres from the feet, for a character facing right. x + = forward.
    hang=((-.27, .50), (.27, .50)), hips=((-.24, .66), (.24, .66)), up=((-.38, 1.50), (.38, 1.50)),
    cheer=((-.42, 1.56), (.42, 1.56)), point=((-.26, .52), (.66, 1.02)), point_up=((-.26, .52), (.42, 1.58)),
    wave=((-.26, .52), (.46, 1.44)), cross=((.08, .78), (-.08, .74)), think=((-.22, .66), (.14, 1.10)),
    hold=((.16, .80), (.36, .80)), shrug=((-.46, 1.02), (.46, 1.02)), facepalm=((-.26, .52), (.06, 1.40)),
    behind=((-.12, .58), (.10, .58)), push=((.40, .86), (.50, .96)), carry=((-.24, 1.74), (.24, 1.74)),
    pray=((.10, .92), (.16, .92)), fists=((-.33, .60), (.33, .60)), cover=((-.26, 1.52), (.26, 1.52)),
    phone=((-.26, .52), (.20, 1.04)), give=((-.26, .52), (.52, .86)), salute=((-.26, .52), (.22, 1.52)),
    stop=((-.26, .52), (.50, 1.16)), pull=((.30, .70), (.44, .78)), write=((-.2, .7), (.30, .74)),
)

HAND_PROPS = "stick spear sword axe hammer torch lantern flag paper book phone cup coin bag bottle box money umbrella shovel broom key bell".split()


def _look(role=None, **kw):
    d = dict(kind="shirt", color="#3E86D9", skin="paper", hat=None, hat_color="#C0392B", hair=None, hair_color="#2B1B14",
             extras=[], size=1.0, stout=1.0, head=1.0, trim=None, legs=INK)
    if role: d.update(ROLES[role])
    d.update(kw); d["extras"] = list(d["extras"] or []); d["skin"] = SKINS.get(d["skin"], d["skin"])
    return d


# ------------------------------------------------------------------ motion helpers (pure functions of time)
def walk(t, t0, t1, a, b, steps_per_m=1.55):
    """Walk from a=(x, z) to b=(x, z) between t0 and t1. Pass the result as the position: cast(name, walk(...), t).
    Returns x, z, phase, moving, face, plants (the times each foot lands - use them for footstep sounds)."""
    dist = math.dist(a, b); u = C.clamp((t - t0) / (t1 - t0)) if t1 > t0 else 1.0
    e = u * u * (3 - 2 * u) * .3 + u * .7                              # near-constant speed with soft ends
    n = max(2, round(dist * steps_per_m)); ph = e * n * math.pi
    plants = [t0 + (t1 - t0) * (i / n) for i in range(1, n + 1)]
    dx = b[0] - a[0]
    return dict(x=a[0] + dx * e, z=a[1] + (b[1] - a[1]) * e, phase=ph, moving=0 < u < 1, face=(1 if dx >= 0 else -1) if abs(dx) > .05 else None, plants=plants)


def hop(t, t0, h=0.28, dur=0.42):
    """Height of a little jump starting at t0 (surprise, joy, landing a point)."""
    u = (t - t0) / dur
    return h * 4 * u * (1 - u) if 0 < u < 1 else 0.0


def take(t, t0, strength=1.0):
    """A cartoon 'take' (sudden reaction) at t0: squash down, spring up, settle. Returns pose keys to pass with **."""
    d = t - t0
    if d < 0 or d > .7: return {}
    if d < .09: return dict(squash=1 - .16 * strength * (d / .09))
    return dict(squash=1 + .14 * strength * math.exp(-(d - .09) * 9) * math.cos((d - .09) * 22), jump=hop(t, t0 + .09, .12 * strength, .3))


def nod(t, t0, n=2, dur=0.7):
    u = (t - t0) / dur
    return -9 * math.sin(u * n * math.tau) * (1 - u) if 0 < u < 1 else 0.0


# ------------------------------------------------------------------ drawing
def _ik(sx, sy, hx, hy, a, b, bend):
    dx, dy = hx - sx, hy - sy; d = math.hypot(dx, dy) or 1e-6; m = a + b - 1e-4
    if d > m: hx, hy, d = sx + dx / d * m, sy + dy / d * m, m; dx, dy = hx - sx, hy - sy
    k = (a * a - b * b + d * d) / (2 * d); h = math.sqrt(max(0.0, a * a - k * k))
    return (sx + dx / d * k - dy / d * h * bend, sy + dy / d * k + dx / d * h * bend), (hx, hy)


def _limb(ctx, p0, pe, p1, col, lw):
    ctx.move_to(*p0); ctx.curve_to(p0[0] + (pe[0] - p0[0]) * 1.2, p0[1] + (pe[1] - p0[1]) * 1.2, p1[0] + (pe[0] - p1[0]) * .9, p1[1] + (pe[1] - p1[1]) * .9, *p1)
    ctx.set_source_rgb(*col); ctx.set_line_width(lw); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke()


def _fs(ctx, fc, ink, lw):
    ctx.set_source_rgb(*fc); ctx.fill_preserve(); ctx.set_source_rgb(*ink); ctx.set_line_width(lw); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()


def _st(ctx, ink, lw):
    ctx.set_source_rgb(*ink); ctx.set_line_width(lw); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()


def _hand_prop(ctx, name, x, y, k, t, lw, ink):
    c = k.c
    if callable(name): ctx.save(); ctx.translate(x, y); name(ctx, k); ctx.restore(); return
    if name in ("stick", "spear", "broom", "shovel", "flag", "torch", "umbrella"):
        top = 1.9 if name in ("spear", "flag") else 1.55
        ctx.move_to(x, .02); ctx.line_to(x, top); _st(ctx, ink, lw * 2.6); ctx.move_to(x, .02); ctx.line_to(x, top); _st(ctx, c("#8A5A3C"), lw * 1.3)
        if name == "spear": C.poly(ctx, [(x - .06, top), (x, top + .22), (x + .06, top)]); _fs(ctx, c("#C9D2DC"), ink, lw)
        if name == "broom": C.poly(ctx, [(x - .12, .02), (x + .12, .02), (x + .06, .30), (x - .06, .30)]); _fs(ctx, c("#D9B55A"), ink, lw)
        if name == "shovel": C.poly(ctx, [(x - .1, .0), (x + .1, .0), (x + .1, .22), (x, .30), (x - .1, .22)]); _fs(ctx, c("#9AA5B8"), ink, lw)
        if name == "flag":
            w = math.sin(t * 5) * .03; C.poly(ctx, [(x, top), (x + .42, top - .06 + w), (x + .42, top - .30 - w), (x, top - .28)]); _fs(ctx, c("#D9382E"), ink, lw)
        if name == "torch":
            f = .05 * math.sin(t * 17); C.ell(ctx, x, top + .12, .09 + f * .3, .15 + f); _fs(ctx, C.rgb("#FF8A1E"), C.rgb("#C0390B"), lw); C.ell(ctx, x, top + .09, .045, .08); C.fill(ctx, "#FFE27A")
        if name == "umbrella":
            ctx.move_to(x - .5, top); ctx.curve_to(x - .45, top + .42, x + .45, top + .42, x + .5, top); ctx.close_path(); _fs(ctx, c("#2E5E9E"), ink, lw)
    elif name in ("sword", "axe", "hammer"):
        ctx.move_to(x, y - .06); ctx.line_to(x + .08, y + .52); _st(ctx, ink, lw * 2.4)
        if name == "sword": C.poly(ctx, [(x + .0, y + .08), (x + .06, y + .06), (x + .14, y + .70), (x + .09, y + .76)]); _fs(ctx, c("#D5DCE4"), ink, lw)
        if name == "axe": C.poly(ctx, [(x + .05, y + .36), (x + .28, y + .30), (x + .30, y + .58), (x + .08, y + .54)]); _fs(ctx, c("#B8C2CC"), ink, lw)
        if name == "hammer": C.rrect(ctx, x - .07, y + .44, .30, .16, .03); _fs(ctx, c("#8E99A6"), ink, lw)
    elif name == "lantern":
        ctx.move_to(x, y); ctx.line_to(x, y - .10); _st(ctx, ink, lw)
        C.rrect(ctx, x - .09, y - .34, .18, .24, .04); _fs(ctx, C.rgb("#FFD766"), ink, lw)
    elif name in ("paper", "book", "phone", "box", "money"):
        w, h, col = dict(paper=(.26, .34, "#FBF6E6"), book=(.24, .30, "#B5332E"), phone=(.12, .22, "#22252E"), box=(.34, .30, "#C99A5B"), money=(.24, .13, "#6FBF73"))[name]
        C.rrect(ctx, x - w * .2, y - h * .25, w, h, .02); _fs(ctx, c(col), ink, lw)
        if name == "paper":
            for i in range(4): ctx.move_to(x - w * .2 + .04, y - h * .25 + .06 + i * .06); ctx.line_to(x + w * .8 - .04, y - h * .25 + .06 + i * .06)
            _st(ctx, c("#9A927C"), lw * .5)
        if name == "phone": C.rrect(ctx, x - w * .2 + .015, y - h * .25 + .03, w - .03, h - .06, .01); C.fill(ctx, c("#7FD1FF"))
    elif name in ("cup", "bottle", "bell"):
        if name == "cup": C.rrect(ctx, x - .06, y - .02, .13, .13, .02); _fs(ctx, c("#F4F0E6"), ink, lw)
        if name == "bottle": C.rrect(ctx, x - .05, y - .04, .11, .26, .03); _fs(ctx, c("#4FA36B"), ink, lw); C.rrect(ctx, x - .02, y + .22, .05, .08, .01); _fs(ctx, c("#4FA36B"), ink, lw)
        if name == "bell":
            a = math.sin(t * 14) * .25; ctx.save(); ctx.translate(x, y); ctx.rotate(a)
            C.poly(ctx, [(-.03, 0), (.03, 0), (.11, -.2), (-.11, -.2)]); _fs(ctx, c("#E8B93A"), ink, lw); ctx.restore()
    elif name in ("coin", "key"):
        C.ell(ctx, x + .02, y + .06, .06, .06); _fs(ctx, c("#F2C230"), ink, lw)
        if name == "key": ctx.move_to(x + .02, y); ctx.line_to(x + .02, y - .16); _st(ctx, c("#F2C230"), lw * 1.6)
    elif name == "bag":
        C.blob(ctx, [(x - .14, y - .30), (x + .16, y - .30), (x + .20, y - .08), (x + .02, y + .02), (x - .18, y - .08)], 6); _fs(ctx, c("#B08A4E"), ink, lw)


def _eyes(ctx, kind, ex, ey, gap, look, ink, lw, k, blink):
    lx, ly = look
    for sgn in (-1, 1):
        x = ex + sgn * gap; y = ey; kd = kind
        if kd == "uneven": kd = "wide" if sgn > 0 else "dot"
        if kd == "wink": kd = "arc" if sgn > 0 else "dot"
        if blink and kd in ("dot", "wide", "lid", "side"): kd = "shut"
        if kd == "dot":
            C.ell(ctx, x + lx * .012, y + ly * .012, .032, .036); C.fill(ctx, ink)
        elif kd == "side":
            C.ell(ctx, x + .03 * (1 if lx >= 0 else -1), y + .02, .03, .034); C.fill(ctx, ink)
        elif kd == "wide":
            C.ell(ctx, x, y, .075, .082); _fs(ctx, C.rgb(WHITE), ink, lw * .8); C.ell(ctx, x + lx * .03, y + ly * .03, .024, .026); C.fill(ctx, ink)
        elif kd == "arc":
            ctx.new_sub_path(); ctx.arc(x, y - .025, .05, math.radians(25), math.radians(155)); _st(ctx, ink, lw * 1.1)
        elif kd == "shut":
            ctx.new_sub_path(); ctx.arc(x, y + .04, .05, math.radians(205), math.radians(335)); _st(ctx, ink, lw * 1.1)
        elif kd == "lid":
            C.ell(ctx, x + lx * .01, y - .008, .032, .030); C.fill(ctx, ink); ctx.move_to(x - .055, y + .026); ctx.line_to(x + .055, y + .026); _st(ctx, ink, lw * 1.1)
        elif kd == "x":
            for a, b in (((-.04, -.04), (.04, .04)), ((-.04, .04), (.04, -.04))): ctx.move_to(x + a[0], y + a[1]); ctx.line_to(x + b[0], y + b[1])
            _st(ctx, ink, lw * 1.1)
        elif kd == "heart":
            ctx.move_to(x, y - .05); ctx.curve_to(x - .09, y + .02, x - .04, y + .08, x, y + .03); ctx.curve_to(x + .04, y + .08, x + .09, y + .02, x, y - .05); C.fill(ctx, "#E8334F")


def _mouth(ctx, kind, mx, my, ink, lw, t, talk):
    if talk > 0 and kind in ("flat", "smile", "smirk", "frown", "o", "wavy", "grin"):
        op = abs(math.sin(t * 12.5)) * (.55 + .45 * math.sin(t * 5.3 + 1)) * talk
        C.ell(ctx, mx, my - .01, .05 + .02 * op, .012 + .055 * op); _fs(ctx, C.rgb(MOUTH), ink, lw * .8); return
    if kind == "flat": ctx.move_to(mx - .05, my); ctx.line_to(mx + .05, my); _st(ctx, ink, lw * 1.1)
    elif kind == "smile": ctx.new_sub_path(); ctx.arc(mx, my + .05, .085, math.radians(215), math.radians(325)); _st(ctx, ink, lw * 1.1)
    elif kind == "smirk": ctx.move_to(mx - .05, my - .005); ctx.curve_to(mx, my - .03, mx + .05, my - .01, mx + .085, my + .035); _st(ctx, ink, lw * 1.1)
    elif kind == "frown": ctx.new_sub_path(); ctx.arc(mx, my - .085, .085, math.radians(40), math.radians(140)); _st(ctx, ink, lw * 1.1)
    elif kind == "o": C.ell(ctx, mx, my - .01, .035, .045); _fs(ctx, C.rgb(MOUTH), ink, lw * .8)
    elif kind == "wavy":
        ctx.move_to(mx - .08, my)
        for i in range(1, 9): ctx.line_to(mx - .08 + i * .02, my + .014 * math.sin(i * 1.7))
        _st(ctx, ink, lw * 1.1)
    elif kind == "grin":
        ctx.move_to(mx - .10, my + .02); ctx.line_to(mx + .10, my + .02); ctx.curve_to(mx + .09, my - .08, mx - .09, my - .08, mx - .10, my + .02); _fs(ctx, C.rgb(WHITE), ink, lw * .9)
        ctx.move_to(mx - .085, my - .018); ctx.line_to(mx + .085, my - .018); _st(ctx, ink, lw * .5)
    elif kind in ("laugh", "shout", "wail"):
        w, h = dict(laugh=(.11, .10), shout=(.10, .12), wail=(.09, .11))[kind]
        if kind == "laugh":
            ctx.move_to(mx - w, my + .03); ctx.line_to(mx + w, my + .03); ctx.curve_to(mx + w, my - h * 1.3, mx - w, my - h * 1.3, mx - w, my + .03)
        else: C.ell(ctx, mx, my - .03, w, h)
        ctx.save(); ctx.clip_preserve(); ctx.set_source_rgb(*C.rgb(MOUTH)); ctx.fill_preserve()
        C.ell(ctx, mx, my - h - .01, w * .7, h * .5); C.fill(ctx, TONGUE)
        if kind == "laugh": ctx.rectangle(mx - w, my, 2 * w, .04); C.fill(ctx, WHITE)
        ctx.restore()
        if kind == "laugh":
            ctx.move_to(mx - w, my + .03); ctx.line_to(mx + w, my + .03); ctx.curve_to(mx + w, my - h * 1.3, mx - w, my - h * 1.3, mx - w, my + .03)
        else: C.ell(ctx, mx, my - .03, w, h)
        _st(ctx, ink, lw * .9)
    elif kind == "grit":
        C.rrect(ctx, mx - .095, my - .05, .19, .085, .03); _fs(ctx, C.rgb(WHITE), ink, lw * .9)
        for i in range(1, 5): ctx.move_to(mx - .095 + i * .038, my - .05); ctx.line_to(mx - .095 + i * .038, my + .035)
        ctx.move_to(mx - .095, my - .008); ctx.line_to(mx + .095, my - .008); _st(ctx, ink, lw * .45)


def _hat(ctx, hat, hc, hy, rx, ry, k, ink, lw, t):
    c = k.c; top = hy + ry; col = c(hc); dk = c(C.shade(hc, -.22))
    if hat == "cap":
        ctx.new_sub_path(); ctx.arc(0, hy + ry * .30, rx * 1.02, 0, math.pi); ctx.close_path(); _fs(ctx, col, ink, lw)
        C.rrect(ctx, rx * .25, hy + ry * .26, rx * 1.05, .06, .03); _fs(ctx, dk, ink, lw)
    elif hat == "tophat":
        C.rrect(ctx, -rx * .62, top - .06, rx * 1.24, .46, .03); _fs(ctx, col, ink, lw)
        C.rrect(ctx, -rx * .62, top - .02, rx * 1.24, .09, .0); C.fill(ctx, c("#B5332E"))
        C.rrect(ctx, -rx * 1.0, top - .10, rx * 2.0, .07, .03); _fs(ctx, col, ink, lw)
    elif hat == "bowler":
        ctx.new_sub_path(); ctx.arc(0, top - .08, rx * .74, 0, math.pi); ctx.close_path(); _fs(ctx, col, ink, lw)
        C.rrect(ctx, -rx * 1.05, top - .12, rx * 2.1, .07, .035); _fs(ctx, col, ink, lw)
    elif hat in ("turban", "pagdi"):
        C.blob(ctx, [(-rx * 1.06, hy + ry * .34), (-rx * .95, top + .12), (-rx * .2, top + .30), (rx * .7, top + .24), (rx * 1.08, top + .02), (rx * 1.02, hy + ry * .34), (0, hy + ry * .52)], 8); _fs(ctx, col, ink, lw)
        for i in range(3):
            ctx.move_to(-rx * .9 + i * .06, hy + ry * .5 + i * .07); ctx.curve_to(-rx * .2, top + .06 + i * .07, rx * .4, top + .1 + i * .05, rx * .98, hy + ry * .6 + i * .07)
        _st(ctx, dk, lw * .7); C.ell(ctx, rx * .12, hy + ry * .78, .05, .06); _fs(ctx, c("#F2C230"), ink, lw * .7)
    elif hat == "topi":
        C.poly(ctx, [(-rx * .85, hy + ry * .62), (rx * .85, hy + ry * .62), (rx * .62, top + .14), (-rx * .62, top + .14)]); _fs(ctx, col, ink, lw)
    elif hat == "crown":
        P = [(-rx * .78, hy + ry * .62), (rx * .78, hy + ry * .62), (rx * .86, top + .26), (rx * .43, top + .10), (0, top + .30), (-rx * .43, top + .10), (-rx * .86, top + .26)]
        C.poly(ctx, P); _fs(ctx, c("#F2C230"), ink, lw)
        for x, col2 in ((-rx * .42, "#D9382E"), (0, "#2E86DE"), (rx * .42, "#D9382E")): C.ell(ctx, x, hy + ry * .80, .035, .035); C.fill(ctx, c(col2))
    elif hat == "helmet":
        ctx.new_sub_path(); ctx.arc(0, hy + ry * .18, rx * 1.06, 0, math.pi); ctx.close_path(); _fs(ctx, col, ink, lw)
        C.rrect(ctx, -.03, top - .02, .06, .16, .02); _fs(ctx, c("#B5332E"), ink, lw * .8)
        C.rrect(ctx, -rx * 1.1, hy + ry * .14, rx * 2.2, .07, .03); _fs(ctx, dk, ink, lw)
    elif hat == "chef":
        C.blob(ctx, [(-rx * .7, top - .04), (-rx * .95, top + .34), (-rx * .35, top + .56), (rx * .3, top + .58), (rx * .95, top + .36), (rx * .7, top - .04)], 8); _fs(ctx, col, ink, lw)
        C.rrect(ctx, -rx * .72, top - .10, rx * 1.44, .15, .02); _fs(ctx, col, ink, lw)
    elif hat == "hardhat":
        ctx.new_sub_path(); ctx.arc(0, hy + ry * .34, rx * 1.0, 0, math.pi); ctx.close_path(); _fs(ctx, col, ink, lw)
        C.rrect(ctx, -rx * 1.12, hy + ry * .30, rx * 2.36, .06, .03); _fs(ctx, col, ink, lw); C.rrect(ctx, -.04, hy + ry * .36, .08, ry * .72, .03); _fs(ctx, dk, ink, lw * .7)
    elif hat == "beanie":
        ctx.new_sub_path(); ctx.arc(0, hy + ry * .30, rx * 1.0, 0, math.pi); ctx.close_path(); _fs(ctx, col, ink, lw)
        C.rrect(ctx, -rx * 1.04, hy + ry * .26, rx * 2.08, .11, .04); _fs(ctx, dk, ink, lw); C.ell(ctx, 0, top + .10, .07, .07); _fs(ctx, dk, ink, lw)
    elif hat == "cowboy":
        C.blob(ctx, [(-rx * 1.5, top - .02), (-rx * .8, top - .14), (0, top - .10), (rx * .8, top - .14), (rx * 1.5, top - .02), (rx * .7, top - .02), (-rx * .7, top - .02)], 6); _fs(ctx, col, ink, lw)
        C.blob(ctx, [(-rx * .62, top - .08), (-rx * .5, top + .26), (0, top + .20), (rx * .5, top + .26), (rx * .62, top - .08)], 6); _fs(ctx, col, ink, lw)
    elif hat == "police":
        C.poly(ctx, [(-rx * .86, hy + ry * .50), (rx * .86, hy + ry * .50), (rx * 1.0, top + .20), (-rx * 1.0, top + .20)]); _fs(ctx, col, ink, lw)
        C.rrect(ctx, rx * .1, hy + ry * .44, rx * 1.0, .06, .03); _fs(ctx, c("#1D1524"), ink, lw); C.ell(ctx, rx * .1, hy + ry * .92, .05, .055); _fs(ctx, c("#F2C230"), ink, lw * .7)
    elif hat == "wizard":
        C.poly(ctx, [(-rx * .8, top - .10), (rx * .8, top - .10), (rx * .25, top + .75)]); _fs(ctx, col, ink, lw)
        C.rrect(ctx, -rx * 1.2, top - .16, rx * 2.4, .08, .04); _fs(ctx, col, ink, lw)
    elif hat == "grad":
        C.rrect(ctx, -rx * .6, top - .08, rx * 1.2, .14, .02); _fs(ctx, col, ink, lw)
        C.poly(ctx, [(-rx * 1.1, top + .08), (0, top + .0), (rx * 1.1, top + .08), (0, top + .18)]); _fs(ctx, col, ink, lw)
        ctx.move_to(rx * .9, top + .08); ctx.line_to(rx * .95, top - .18); _st(ctx, c("#F2C230"), lw)
    elif hat in ("bandana", "headband"):
        C.rrect(ctx, -rx * 1.02, hy + ry * .34, rx * 2.04, .11, .03); _fs(ctx, col, ink, lw)
        if hat == "bandana":
            ctx.new_sub_path(); ctx.arc(0, hy + ry * .42, rx * .98, 0, math.pi); ctx.close_path(); _fs(ctx, col, ink, lw)
        C.poly(ctx, [(-rx * 1.0, hy + ry * .40), (-rx * 1.36, hy + ry * .18 + .03 * math.sin(t * 6)), (-rx * 1.26, hy + ry * .52)]); _fs(ctx, col, ink, lw)
    elif hat == "hood":
        ctx.new_sub_path(); ctx.arc(0, hy, rx * 1.16, math.radians(-25), math.radians(205)); ctx.close_path(); _fs(ctx, col, ink, lw)


def _hair_back(ctx, hair, hc, hy, rx, ry, k, ink, lw):
    if hair == "long":
        C.blob(ctx, [(-rx * 1.12, hy + ry * .3), (-rx * 1.22, hy - ry * 1.5), (0, hy - ry * 1.75), (rx * .9, hy - ry * 1.5), (rx * 1.0, hy + ry * .3), (0, hy + ry * 1.12)], 8); _fs(ctx, k.c(hc), ink, lw)
    elif hair == "ponytail":
        C.blob(ctx, [(-rx * .9, hy + ry * .5), (-rx * 1.75, hy + ry * .2), (-rx * 1.6, hy - ry * 1.3), (-rx * 1.15, hy - ry * .3)], 8); _fs(ctx, k.c(hc), ink, lw)
    elif hair == "bun":
        C.ell(ctx, -rx * .25, hy + ry * 1.12, rx * .42, ry * .38); _fs(ctx, k.c(hc), ink, lw)


def _hair_front(ctx, hair, hc, hy, rx, ry, k, ink, lw):
    if hair in (None, "bald"): return
    col = k.c(hc)
    ctx.save(); C.ell(ctx, 0, hy, rx, ry); ctx.clip()
    if hair == "side":
        C.poly(ctx, [(-rx * 1.2, hy + ry * 1.2), (rx * 1.2, hy + ry * 1.2), (rx * 1.2, hy + ry * .62), (-rx * .1, hy + ry * .30), (-rx * 1.2, hy - ry * .2)])
    else:
        ctx.move_to(-rx * 1.2, hy + ry * 1.2); ctx.line_to(rx * 1.2, hy + ry * 1.2); ctx.line_to(rx * 1.2, hy + ry * .42)
        ctx.curve_to(rx * .4, hy + ry * .70, -rx * .4, hy + ry * .66, -rx * 1.2, hy + ry * .28); ctx.close_path()
    _fs(ctx, col, ink, lw * .8); ctx.restore()
    C.ell(ctx, 0, hy, rx, ry); _st(ctx, ink, lw)
    if hair == "spiky":
        P = [(-rx * .8, hy + ry * .62)]
        for i in range(5): P += [(-rx * .7 + i * rx * .35, hy + ry * (1.34 + .08 * (i % 2))), (-rx * .52 + i * rx * .35, hy + ry * .86)]
        C.poly(ctx, P + [(rx * .86, hy + ry * .55)]); _fs(ctx, col, ink, lw)
    elif hair == "curly":
        for i in range(7):
            a = math.radians(18 + i * 24); C.ell(ctx, rx * 1.0 * math.cos(a), hy + ry * 1.0 * math.sin(a), rx * .27, rx * .27); _fs(ctx, col, ink, lw * .8)


def _emote(ctx, kind, hy, rx, ry, k, ink, lw, t, seed):
    if kind == "sweat":
        y = hy + ry * .5 - ((t * .7 + seed) % 1) * .12; x = rx * .78
        ctx.move_to(x, y + .1); ctx.curve_to(x + .07, y, x + .05, y - .07, x, y - .07); ctx.curve_to(x - .05, y - .07, x - .07, y, x, y + .1); _fs(ctx, C.rgb("#8FD6FF"), ink, lw * .7)
    elif kind == "tears":
        for sgn in (-1, 1):
            for i in range(3):
                u = (t * 1.6 + i / 3 + seed) % 1; x = sgn * (rx * .62 + u * .22); y = hy - .02 + .16 * u - 1.3 * u * u * .5
                C.ell(ctx, x, y, .035, .045); C.fill(ctx, "#8FD6FF", 1 - u * .6)
    elif kind == "steam":
        for sgn in (-1, 1):
            for i in range(3):
                u = (t * 1.3 + i / 3 + seed * .3) % 1; x = sgn * (rx * (1.0 + .5 * u)); y = hy + ry * (.5 + 1.0 * u); r = .07 + .09 * u
                C.ell(ctx, x, y, r, r * .9); ctx.set_source_rgba(1, 1, 1, .95 * (1 - u)); ctx.fill_preserve(); ctx.set_source_rgba(*ink, (1 - u)); ctx.set_line_width(lw * .7); ctx.stroke()
    elif kind == "anger":
        x, y = rx * .78, hy + ry * .78; a = .9 + .1 * math.sin(t * 16)
        for dx, dy in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            ctx.move_to(x + dx * .03 * a, y + dy * .10 * a); ctx.curve_to(x + dx * .03 * a, y + dy * .03, x + dx * .03, y + dy * .03 * a, x + dx * .10 * a, y + dy * .03 * a)
        _st(ctx, C.rgb("#E0322B"), lw * 1.3)
    elif kind == "zzz":
        for i in range(3):
            u = (t * .45 + i / 3) % 1; x = rx * (.7 + .9 * u); y = hy + ry * (.9 + 1.5 * u); sz = .08 + .09 * u
            C.poly(ctx, [(x - sz, y + sz), (x + sz, y + sz), (x - sz, y - sz), (x + sz, y - sz)], False); ctx.set_source_rgba(1, 1, 1, 1 - u * .8); ctx.set_line_width(lw * 1.3)
            ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke()
    elif kind in ("?", "!", "idea"):
        pop = C.back_out(C.clamp(((t * 1.0) % 99) * 4)); x, y = rx * .1, hy + ry * 1.75
        if kind == "idea":
            C.glow(ctx, x, y, .5, "#FFE27A", .5); C.ell(ctx, x, y + .04, .13, .15); _fs(ctx, C.rgb("#FFE27A"), ink, lw); C.rrect(ctx, x - .06, y - .17, .12, .08, .02); _fs(ctx, C.rgb("#9AA5B8"), ink, lw * .8)
        else:
            col = C.rgb("#E0322B" if kind == "!" else "#2E86DE"); ctx.save(); ctx.translate(x, y); ctx.scale(pop, pop)
            if kind == "!": C.poly(ctx, [(-.05, .26), (.05, .26), (.028, -.02), (-.028, -.02)]); _fs(ctx, col, ink, lw)
            else:
                ctx.new_sub_path(); ctx.arc(0, .16, .09, math.radians(-60), math.radians(200)); ctx.set_source_rgb(*ink); ctx.set_line_width(.085); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke_preserve()
                ctx.set_source_rgb(*col); ctx.set_line_width(.05); ctx.stroke()
                ctx.move_to(.045, .085); ctx.line_to(.0, .0); ctx.set_source_rgb(*ink); ctx.set_line_width(.085); ctx.stroke_preserve(); ctx.set_source_rgb(*col); ctx.set_line_width(.05); ctx.stroke()
            C.ell(ctx, 0, -.10, .042, .042); _fs(ctx, col, ink, lw); ctx.restore()
    elif kind == "stars":
        for i in range(3):
            a = t * 4 + i * math.tau / 3; x, y = rx * 1.05 * math.cos(a), hy + ry * 1.25 + .06 * math.sin(a)
            P = [(x + .07 * (1 if j % 2 == 0 else .42) * math.cos(j * math.pi / 5 + .3), y + .07 * (1 if j % 2 == 0 else .42) * math.sin(j * math.pi / 5 + .3)) for j in range(10)]
            C.poly(ctx, P); _fs(ctx, C.rgb("#FFD23F"), ink, lw * .6)
    elif kind == "heart":
        for i in range(2):
            u = (t * .7 + i / 2) % 1; x, y = rx * (.6 + .3 * i) + .05 * math.sin(u * 6), hy + ry * (1.1 + 1.2 * u); s_ = .08 + .04 * u
            ctx.move_to(x, y - s_); ctx.curve_to(x - 2 * s_, y + .3 * s_, x - s_, y + 1.5 * s_, x, y + .5 * s_); ctx.curve_to(x + s_, y + 1.5 * s_, x + 2 * s_, y + .3 * s_, x, y - s_)
            ctx.set_source_rgba(.91, .2, .31, 1 - u); ctx.fill()
    elif kind == "music":
        for i in range(2):
            u = (t * .6 + i / 2) % 1; x, y = rx * (1.0 + .5 * u), hy + ry * (.8 + 1.3 * u) + .05 * math.sin(u * 9)
            C.ell(ctx, x, y, .05, .04); ctx.set_source_rgba(*ink, 1 - u); ctx.fill(); ctx.move_to(x + .045, y); ctx.line_to(x + .045, y + .2); ctx.line_to(x + .13, y + .16)
            ctx.set_source_rgba(*ink, 1 - u); ctx.set_line_width(lw); ctx.stroke()


def draw_char(ctx, s, k, L, P, t):
    """Draw one character at the sprite origin. L = look dict, P = pose dict."""
    size = L["size"] * P.get("scale", 1.0); face = P.get("face", 1) or 1; c = k.c; ink = k.ink
    px = s * size; lod = px < 34                                        # tiny on screen: skip the fine detail
    seed = L.get("seed", 0); mood = P.get("mood", "neutral")
    eyes, brow, mouth, emo = MOODS.get(mood, MOODS["neutral"])
    emo = P.get("emote", emo); talk = P.get("talk", 0.0); sit = P.get("sit", False)
    ph = P.get("phase"); moving = ph is not None
    idle = 0 if P.get("still") else 1
    bob = .012 * math.sin(t * 2.1 + seed) * idle + (.03 * abs(math.sin(ph)) if moving else 0) + (.012 * abs(math.sin(t * 12.5)) * talk)
    if mood == "laugh": bob += .03 * abs(math.sin(t * 13 + seed))
    shake = P.get("shake", .02 if mood == "rage" else (.008 if mood in ("scared", "nervous") else 0))
    jx = shake * math.sin(t * 61 + seed) if shake else 0
    ctx.save(); ctx.scale(px * face, -px)
    ctx.translate(jx, P.get("jump", 0.0) / L["size"])
    lean = P.get("lean", 0.0) + (6 if moving and P.get("run") else 0)
    if lean: ctx.rotate(math.radians(-lean))
    sq = P.get("squash", 1.0)
    if sq != 1.0: ctx.scale(1 / math.sqrt(sq), sq)
    lw = max(.026, 1.5 / px); st = L["stout"]; kind = L["kind"]; long_ = kind in ("robe", "dress")
    hipy = .50 + bob; body_col = c(L["color"]); body_dk = c(C.shade(L["color"], -.16)); skin = L["skin"]
    fl = P.get("flush", ("#C23BD6", .0) if mood != "rage" else ("#E2463A", .55))
    if fl and fl[1] > 0: skin = C.mix(skin, fl[0], fl[1])
    skin_c = c(skin); skin_dk = c(C.mix(C.shade(skin, -.10), "#B58FA8", .18))
    leg_c = c(L["legs"]) if L["legs"] != INK else ink

    # ---- legs
    if not long_:
        for i, sgn in enumerate((-1, 1)):
            hx = sgn * .085 * st
            if sit: knee, foot = (hx + .30, hipy + .02), (hx + .33, .06)
            elif moving:
                a = ph + (0 if i else math.pi); fx = hx + (.26 if P.get("run") else .19) * math.sin(a); fy = (.14 if P.get("run") else .085) * max(0.0, math.cos(a))
                knee, foot = _ik(hx, hipy, fx, fy, .26, .26, -1)
            else: knee, foot = (hx * 1.05, hipy * .5), (sgn * .10 * st, 0.0)
            _limb(ctx, (hx, hipy), knee, foot, leg_c, .048)
            C.ell(ctx, foot[0] + .035, foot[1] + .02, .075, .038); ctx.set_source_rgb(*leg_c); ctx.fill()

    # ---- arms: where the hands are
    arms = P.get("arms", "hang"); hold = P.get("hold")
    if isinstance(arms, str):
        if hold and arms == "hang": arms = "hold" if hold in ("box", "paper", "book") else "hang"
        la, ra = ARMS.get(arms, ARMS["hang"])
    else:
        la, ra = arms; la = ARMS[la][0] if isinstance(la, str) else la; ra = ARMS[ra][1] if isinstance(ra, str) else ra
    name = arms if isinstance(arms, str) else ""
    la, ra = list(la), list(ra)
    if moving and name == "hang": la[0] += .15 * math.sin(ph); ra[0] -= .15 * math.sin(ph)
    if name in ("wave", "cheer"): ra[0] += .07 * math.sin(t * 9); ra[1] += .03 * math.cos(t * 9)
    if name == "cheer": la[0] -= .07 * math.sin(t * 9 + 1); la[1] += .03 * math.cos(t * 9 + 1)
    if name == "fists" or mood == "rage": la[1] += .012 * math.sin(t * 40); ra[1] -= .012 * math.sin(t * 40)
    if talk > 0 and name in ("hang", "hips"): ra[0] += .10 * talk; ra[1] += .16 * talk + .03 * math.sin(t * 6.5)
    sh_y = .955 + bob; shl, shr = (-.165 * st, sh_y), (.165 * st, sh_y)
    el_l, hl = _ik(*shl, la[0] * (st if la[0] < -.2 else 1), la[1] + bob * .5, .27, .27, -1 if la[1] < 1.2 else 1)
    el_r, hr = _ik(*shr, ra[0] * (st if ra[0] > .2 else 1), ra[1] + bob * .5, .27, .27, 1 if ra[1] < 1.2 else -1)

    def arm(sh, el, hd):
        _limb(ctx, sh, el, hd, ink, .042)
        if kind != "armor" and not lod:
            e2 = (sh[0] + (el[0] - sh[0]) * .62, sh[1] + (el[1] - sh[1]) * .62)
            ctx.move_to(*sh); ctx.line_to(*e2); ctx.set_source_rgb(*ink); ctx.set_line_width(.098 + lw); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke()
            ctx.move_to(*sh); ctx.line_to(*e2); ctx.set_source_rgb(*body_col); ctx.set_line_width(.098 - lw); ctx.stroke()
        C.ell(ctx, hd[0], hd[1], .046, .046); _fs(ctx, skin_c, ink, lw * .8)

    if name == "behind": arm(shl, el_l, hl); arm(shr, el_r, hr)

    # ---- body
    w = .205 * st
    if long_:
        hem = .30 * st; sway = .02 * math.sin(ph) if moving else 0
        ctx.move_to(-w * .86, .98 + bob); ctx.curve_to(-w * .9, 1.08 + bob, w * .9, 1.08 + bob, w * .86, .98 + bob)
        ctx.line_to(hem + sway, .03); ctx.curve_to(hem * .5, -.02, -hem * .5, -.02, -hem + sway, .03); ctx.close_path()
        path = ctx.copy_path(); ctx.save(); ctx.clip_preserve(); ctx.set_source_rgb(*body_col); ctx.fill()
        ctx.rectangle(-hem - .1, 0, hem * .55 + .1, 1.2); ctx.set_source_rgb(*body_dk); ctx.fill()
        if L["trim"] and not lod:
            ctx.rectangle(-hem - .1, .03, 2 * hem + .2, .09); ctx.set_source_rgb(*c(L["trim"])); ctx.fill()
            if kind == "robe": ctx.rectangle(-.035, .1, .07, 1.0); ctx.fill()
        ctx.restore(); ctx.append_path(path); _st(ctx, ink, lw)
    else:
        C.rrect(ctx, -w, .44 + bob, 2 * w, .60, .17 * min(1.15, st)); path = ctx.copy_path()
        ctx.save(); ctx.clip_preserve(); ctx.set_source_rgb(*body_col); ctx.fill()
        ctx.rectangle(-w - .02, .4, w * .62, .8); ctx.set_source_rgb(*body_dk); ctx.fill()
        if not lod:
            ex = L["extras"]; tr = c(L["trim"]) if L["trim"] else None
            if kind == "suit":
                C.poly(ctx, [(-.085, 1.06 + bob), (.085, 1.06 + bob), (0, .74 + bob)]); C.fill(ctx, c(WHITE))
                C.poly(ctx, [(-.028, 1.0 + bob), (.028, 1.0 + bob), (.04, .78 + bob), (0, .70 + bob), (-.04, .78 + bob)]); ctx.set_source_rgb(*(tr or c("#C0392B"))); ctx.fill()
            elif kind == "coat":
                ctx.move_to(0, 1.05 + bob); ctx.line_to(0, .44 + bob); _st(ctx, c(C.shade(L["color"], -.3)), lw * .7)
                for i in range(3): C.ell(ctx, .045, .92 + bob - i * .14, .018, .018); C.fill(ctx, tr or ink)
            elif kind == "apron":
                C.rrect(ctx, -w * .6, .40 + bob, w * 1.2, .46, .04); ctx.set_source_rgb(*c(C.shade(L["color"], -.08))); ctx.fill_preserve(); _st(ctx, c(C.shade(L["color"], -.3)), lw * .6)
            elif kind == "armor":
                for i in range(4): ctx.move_to(-w, .56 + bob + i * .115); ctx.line_to(w, .56 + bob + i * .115)
                _st(ctx, c(C.shade(L["color"], -.3)), lw * .7)
                if tr: ctx.rectangle(-w, .44 + bob, 2 * w, .09); ctx.set_source_rgb(*tr); ctx.fill()
            if "stripes" in ex:
                for i in range(4): ctx.rectangle(-w, .52 + bob + i * .13, 2 * w, .055); ctx.set_source_rgb(*(tr or c("#2E5E9E"))); ctx.fill()
            if "belt" in ex: ctx.rectangle(-w, .52 + bob, 2 * w, .065); ctx.set_source_rgb(*c("#3A2A1E")); ctx.fill(); C.rrect(ctx, -.04, .515 + bob, .08, .075, .01); C.fill(ctx, c("#F2C230"))
            if "sash" in ex: C.poly(ctx, [(-w, .98 + bob), (-w + .1, 1.06 + bob), (w, .56 + bob), (w, .44 + bob)]); ctx.set_source_rgb(*(tr or c("#F2C230"))); ctx.fill()
            if "badge" in ex: C.ell(ctx, .09, .88 + bob, .04, .045); C.fill(ctx, c("#F2C230"))
        ctx.restore(); ctx.append_path(path); _st(ctx, ink, lw)
    if long_ and not lod and "sash" in L["extras"]:
        ctx.save(); ctx.rectangle(-.4, .5, .8, .6); ctx.clip(); ctx.move_to(-w * .8, 1.0 + bob); ctx.line_to(w * 1.1, .56); _st(ctx, c(L["trim"] or "#F2C230"), .07); ctx.restore()

    # ---- head
    hs = L["head"]; rx, ry = .335 * hs, .318 * hs; hy = 1.045 + ry + bob * 1.6 + (.0 if not sit else 0)
    tilt = P.get("tilt", 0.0) + (2.5 * math.sin(t * 1.3 + seed) * idle) + (6 * math.sin(t * 13) if mood == "laugh" else 0)
    ctx.save(); ctx.translate(0, hy - ry); ctx.rotate(math.radians(-tilt)); ctx.translate(0, -(hy - ry))
    _hair_back(ctx, L["hair"], L["hair_color"], hy, rx, ry, k, ink, lw)
    if L["hat"] == "hood": _hat(ctx, "hood", L["color"], hy, rx, ry, k, ink, lw, t)
    C.ell(ctx, 0, hy, rx, ry); path = ctx.copy_path()
    ctx.save(); ctx.clip_preserve(); ctx.set_source_rgb(*skin_dk); ctx.fill(); C.ell(ctx, rx * .16, hy + ry * .10, rx * 1.02, ry * 1.0); ctx.set_source_rgb(*skin_c); ctx.fill()
    if "beard" in L["extras"]:
        ctx.move_to(-rx * 1.1, hy - ry * .05); ctx.curve_to(-rx * .5, hy - ry * .42, rx * .9, hy - ry * .42, rx * 1.2, hy - ry * .05); ctx.line_to(rx * 1.2, hy - ry * 1.2); ctx.line_to(-rx * 1.2, hy - ry * 1.2); ctx.close_path()
        ctx.set_source_rgb(*c(L["hair_color"])); ctx.fill()
    ctx.restore(); ctx.append_path(path); _st(ctx, ink, lw)
    _hair_front(ctx, L["hair"] if L["hat"] in (None, "crown", "headband", "bandana") else None, L["hair_color"], hy, rx, ry, k, ink, lw)
    # face
    turn = P.get("turn", .55); lx, ly = P.get("look", (0.5, 0)); fx = turn * rx * .30 + lx * .012; ey = hy + ry * .10 + ly * .014
    blink = (not P.get("noblink")) and ((t * .31 + seed * .137) % 1) > .965
    if lod:
        for sgn in (-1, 1): C.ell(ctx, fx + sgn * rx * .34, ey, .04, .045); C.fill(ctx, ink)
    else:
        gap = rx * .36
        _eyes(ctx, eyes, fx, ey, gap, (lx, ly), ink, lw, k, blink)
        if brow is not None:
            for sgn in (-1, 1):
                a = math.radians(brow) * sgn; x = fx + sgn * gap; y = ey + (.12 if eyes != "wide" else .15); dx, dy = .058 * math.cos(a), .058 * math.sin(a)
                ctx.move_to(x - dx, y + dy); ctx.line_to(x + dx, y - dy); _st(ctx, ink, lw * 1.25)
        my = hy - ry * .44 - (.02 if "moustache" in L["extras"] else 0)
        _mouth(ctx, mouth, fx * 1.05, my, ink, lw, t, talk)
        ex = L["extras"]
        if "moustache" in ex:
            y0 = hy - ry * .26
            ctx.move_to(fx, y0 + .02); ctx.curve_to(fx + .06, y0 + .05, fx + .13, y0 + .0, fx + .16, y0 - .05); ctx.curve_to(fx + .10, y0 - .03, fx + .05, y0 - .04, fx, y0 - .015)
            ctx.curve_to(fx - .05, y0 - .04, fx - .10, y0 - .03, fx - .16, y0 - .05); ctx.curve_to(fx - .13, y0 + .0, fx - .06, y0 + .05, fx, y0 + .02); C.fill(ctx, c(L["hair_color"]))
        if "glasses" in ex or "sunglasses" in ex:
            for sgn in (-1, 1):
                C.ell(ctx, fx + sgn * gap, ey, .085, .085)
                if "sunglasses" in ex: C.fill(ctx, ink)
                else: ctx.set_source_rgba(.75, .9, 1, .25); ctx.fill_preserve(); _st(ctx, ink, lw * .9)
            ctx.move_to(fx - gap + .085, ey); ctx.line_to(fx + gap - .085, ey); _st(ctx, ink, lw * .9)
        if "eyepatch" in ex:
            C.ell(ctx, fx + gap, ey, .08, .08); C.fill(ctx, ink); ctx.move_to(-rx, hy + ry * .5); ctx.line_to(rx * .96, hy - ry * .1); _st(ctx, ink, lw)
        if "mask" in ex:
            ctx.save(); C.ell(ctx, 0, hy, rx, ry); ctx.clip(); ctx.rectangle(-rx, ey - .08, 2 * rx, .16); C.fill(ctx, ink); ctx.restore()
            for sgn in (-1, 1): C.ell(ctx, fx + sgn * gap, ey, .04, .03); C.fill(ctx, WHITE)
        if "blush" in ex or mood == "love":
            for sgn in (-1, 1): C.ell(ctx, fx + sgn * rx * .62, ey - .09, .06, .035); C.fill(ctx, "#FF8FA3", .55)
    if L["hat"] and L["hat"] != "hood": _hat(ctx, L["hat"], L["hat_color"], hy, rx, ry, k, ink, lw, t)
    if emo and not lod: _emote(ctx, emo, hy, rx, ry, k, ink, lw, t, seed)
    ctx.restore()

    # ---- arms in front, and what the hand holds
    if name != "behind": arm(shl, el_l, hl); arm(shr, el_r, hr)
    if hold: _hand_prop(ctx, hold, hr[0], hr[1], k, t, lw, ink)
    ctx.restore()



class Cast:
    """The characters of one video. Add each once; call the cast to place a character in a frame."""

    def __init__(self):
        self.looks = {}

    def add(self, name, role=None, **look):
        """role: one of ROLES (villager, king, boss, scientist, ...) or None. Look keys: kind (shirt suit coat apron armor
        robe dress), color, skin (paper light tan brown dark gold or '#hex'), hat, hat_color, hair, hair_color,
        extras [moustache beard glasses sunglasses eyepatch mask blush belt sash badge stripes], trim, size, stout, head."""
        L = _look(role, **look); L["seed"] = len(self.looks) * 1.7 + 1; self.looks[name] = L; return self

    def __call__(self, name, at, t, y=0.0, **pose):
        """A sprite of `name` for this frame. at = (x, z) on the ground, or the dict returned by walk().
        Pose keys: mood, face (1 = looking screen-right, -1 = left), arms (a name from ARMS or (left, right)),
        hold (a HAND_PROPS name or a draw function), talk (0..1 while this character is speaking), sit, lean (degrees),
        jump (metres), squash, tilt, turn (0 = facing the camera, 1 = full 3/4), look=(x, y), emote
        (sweat tears steam anger zzz ? ! idea stars heart music), flush=(colour, 0..1), shake, run, scale."""
        L = self.looks[name]
        if isinstance(at, dict):
            if at.get("moving"): pose.setdefault("phase", at["phase"])
            if at.get("face") and "face" not in pose: pose["face"] = at["face"]
            x, z = at["x"], at["z"]
        else: x, z = at
        size = L["size"] * pose.get("scale", 1.0)
        return Sprite((x, y, z), lambda ctx, s, k, L=L, P=pose, t=t: draw_char(ctx, s, k, L, P, t), r=1.35 * size, shadow=.30 * size * L["stout"] if y < .05 or pose.get("shadow") else 0, bias=pose.get("bias", -.15))

    def flat(self, ctx, name, x, y, px, t, light="day", **pose):
        """Draw a character straight onto a 2D insert (cutaways, newspaper photos): feet at (x, y), px = pixels per metre."""
        from .world import _K, light as _lt
        ctx.save(); ctx.translate(x, y); draw_char(ctx, px, _K(t, _lt(light), 0.0, True, None, px), self.looks[name], pose, t); ctx.restore(); ctx.new_path()

    def crowd(self, n, x0, x1, z0, z1, t, seed=3, mood="neutral", face=1, moods=None, **pose):
        """n background people scattered in a rectangle of the ground, with varied stock looks. moods = list to pick from."""
        r = C.rng(seed); out = []; cols = ["#3E86D9", "#D9487A", "#58B368", "#E8822E", "#8E6FB5", "#C9A24A", "#2F9E8F", "#B5653F", "#5B6B7A", "#D94C3D"]
        hats = [None, None, "cap", "turban", "beanie", None, "topi", None]; hairs = ["short", "side", "bun", "bald", "short", "long", "curly"]
        for i in range(n):
            key = ("_crowd", seed, i)
            if key not in self.looks:
                kind = r.choice(["shirt", "shirt", "dress", "robe", "shirt"])
                L = _look(None, kind=kind, color=r.choice(cols), hat=r.choice(hats), hat_color=r.choice(cols), hair=r.choice(hairs),
                          hair_color=r.choice(["#2B1B14", "#3A2A1E", "#6B4226", "#8E8E96"]), skin=r.choice(["paper", "paper", "light", "tan"]),
                          extras=r.choice([[], [], ["moustache"], ["glasses"]]), size=r.uniform(.88, 1.04), stout=r.uniform(.95, 1.18))
                L["seed"] = i * 2.3 + seed; L["_pos"] = (r.uniform(x0, x1), r.uniform(z0, z1)); self.looks[key] = L
            L = self.looks[key]; p = dict(pose); p["mood"] = (moods[i % len(moods)] if moods else mood); p.setdefault("face", face)
            out.append(self(key, L["_pos"], t, **p))
        return out
