"""Toonkit props: ready-made things for the 3D world, all built from the primitives in world.py.

Every builder returns a Mesh, a Group, a Sprite or a list of them, sitting on the ground at the origin and facing +z
(toward the default camera). Place with .move(x, y, z) / .rot(yaw), or use at(thing, x, z, yaw) which also works on lists.
A story's special object (the "hero prop") is built the same way: see references/engine.md, "Build a hero prop".
"""
import math

from . import core as C
from .core import cairo
from .world import Mesh, Group, Sprite, INK, box, slab, panel, cyl, cone, pyramid, lathe, ball, prism, extrude, gable

WOOD, WOOD_D, STONE, STONE_D, ROOF, PLASTER, METAL, GOLD, LEAF, GLASS = "#A9744A", "#7A4F30", "#B9B4A8", "#8F8A80", "#B5533C", "#F0E2C0", "#8E99A6", "#E8B93A", "#3F9B45", "#9AD4F5"


def at(thing, x=0.0, z=0.0, yaw=0.0, y=0.0):
    """Place a prop (or a list of props) on the ground. Returns it."""
    if isinstance(thing, (list, tuple)):
        return [at(t, x, z, yaw, y) for t in thing]
    if isinstance(thing, Sprite):
        px, py, pz = thing.pos
        if yaw:
            a = math.radians(yaw); px, pz = px * math.cos(a) + pz * math.sin(a), -px * math.sin(a) + pz * math.cos(a)
        thing.pos = (px + x, py + y, pz + z); return thing
    if yaw: thing.rot(yaw)
    return thing.move(x, y, z)


# ------------------------------------------------------------------ flat sprites: foliage, clouds, glows, flames
def _blobs(ctx, s, k, circles, color, hi=.14, lw=.05, ink=True):
    """Overlapping circles drawn as ONE shape: a single outline, a flat fill and a lighter top-left patch."""
    if ink:
        for x, y, r in circles: C.ell(ctx, x * s, -y * s, r * s + lw * s * .5, r * s + lw * s * .5)
        ctx.set_source_rgb(*k.ink); ctx.fill()
    col = k.c(color)
    for x, y, r in circles: C.ell(ctx, x * s, -y * s, r * s - lw * s * .5 * ink, r * s - lw * s * .5 * ink)
    ctx.set_source_rgb(*col); ctx.fill()
    if hi:
        lc = k.c(C.shade(color, hi))
        for x, y, r in circles: C.ell(ctx, (x - r * .22) * s, -(y + r * .22) * s, r * .62 * s, r * .58 * s)
        ctx.set_source_rgb(*lc); ctx.fill()


def leaves(r=1.5, color=LEAF, seed=1, y=0.0, sway=True):
    """A clump of foliage (tree crown, bush) as one inked blob that sways a little."""
    rr = C.rng(seed); circ = [(0, r * .15, r * .78)] + [(math.cos(a) * r * .55, r * .2 + math.sin(a) * r * .42, r * rr.uniform(.42, .6)) for a in (i * math.tau / 5 + rr.uniform(-.3, .3) for i in range(5))]
    def fn(ctx, s, k):
        if sway: ctx.rotate(math.radians(1.6 * math.sin(k.t * 1.1 + seed)))
        _blobs(ctx, s, k, circ, color, lw=min(.07, max(.035, 2.2 / s)))
    return Sprite((0, y, 0), fn, r=r * 1.5, shadow=r * .8, bias=-.05)


def tree(h=5.0, kind="round", color=LEAF, trunk=WOOD_D, seed=1):
    """kind: round | pine | palm | bare | autumn | blossom."""
    if kind == "pine":
        parts = [cyl(.16 * h / 5, h * .3, trunk, n=7)]
        for i in range(3): parts.append(cone(h * (.26 - i * .055), h * .36, C.shade(color, -.12 + i * .06), n=7, smooth=False).move(0, h * (.22 + i * .22), 0))
        return Group(*parts, order="fixed")
    if kind == "palm":
        def fronds(ctx, s, k):
            for i in range(7):
                a = -math.pi * .08 - i * math.pi * .84 / 6 + .05 * math.sin(k.t * 1.4 + i); L = h * .34
                ex, ey = math.cos(a) * L, math.sin(a) * L * .7 + L * .28
                ctx.move_to(0, 0); ctx.curve_to(ex * .4 * s, (ey * .4 - L * .34) * s, ex * .8 * s, (ey - L * .5) * s, ex * s, ey * s)
                ctx.curve_to(ex * .7 * s, (ey - L * .22) * s, ex * .3 * s, (ey * .3 - L * .12) * s, 0, 0)
                ctx.set_source_rgb(*k.c(C.shade(color, -.1 + .04 * (i % 3)))); ctx.fill_preserve(); ctx.set_source_rgb(*k.ink); ctx.set_line_width(max(1, .03 * s)); ctx.stroke()
        return [cyl(.17, h * .82, "#B08A5A", n=7, r_top=.11).tilt(roll=5), Sprite((h * .075, h * .82, 0), fronds, r=h * .45, shadow=h * .22, bias=-.05)]
    col = dict(autumn="#E0892E", blossom="#F4A6C0").get(kind, color)
    t = cyl(.22 * h / 5, h * .5, trunk, n=7, r_top=.13 * h / 5)
    if kind == "bare":
        return Group(t, cyl(.07, h * .3, trunk, n=5).tilt(roll=38).move(0, h * .45, 0), cyl(.07, h * .3, trunk, n=5).tilt(roll=-34).move(0, h * .42, 0), order="fixed")
    return [t, at(leaves(h * .34, col, seed), 0, 0, 0, h * .66)]


def bush(r=0.7, color="#4FA83F", seed=2):
    return leaves(r, color, seed, y=r * .45)


def grass(n=7, color="#4E9E38", spread=0.5, seed=1, h=0.35):
    """A tuft of grass blades (also wheat, reeds: change colour and h)."""
    rr = C.rng(seed); blades = [(rr.uniform(-spread, spread), rr.uniform(.6, 1.0) * h, rr.uniform(-.25, .25)) for _ in range(n)]
    def fn(ctx, s, k):
        w = .08 * math.sin(k.t * 1.7 + seed)
        for x, hh, lean in blades:
            ctx.move_to(x * s, 0)
            ctx.curve_to(x * s, -hh * .5 * s, (x + lean + w) * s, -hh * .8 * s, (x + lean * 1.6 + w * 1.5) * s, -hh * s)
        ctx.set_source_rgb(*k.c(color)); ctx.set_line_width(max(1.2, .045 * s)); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke()
    return Sprite((0, 0, 0), fn, r=spread + h)


def flowers(n=5, color="#FF6FA5", spread=0.5, seed=1):
    rr = C.rng(seed); pts = [(rr.uniform(-spread, spread), rr.uniform(.12, .3)) for _ in range(n)]
    def fn(ctx, s, k):
        for x, hh in pts:
            ctx.move_to(x * s, 0); ctx.line_to(x * s, -hh * s); ctx.set_source_rgb(*k.c("#4E9E38")); ctx.set_line_width(max(1, .025 * s)); ctx.stroke()
            C.ell(ctx, x * s, -hh * s, .06 * s, .06 * s); C.fill(ctx, k.c(color)); C.ell(ctx, x * s, -hh * s, .022 * s, .022 * s); C.fill(ctx, k.c("#FFE27A"))
    return Sprite((0, 0, 0), fn, r=spread + .4)


def cloud(w=14.0, seed=1, color="#FFFFFF", speed=0.25):
    """A far cloud. Place it high and far: at(cloud(), x, z=-140, y=45). It drifts slowly by itself."""
    rr = C.rng(seed); circ = [(i * w / 6 - w * .42, rr.uniform(-.3, .5) * w * .06, w * rr.uniform(.11, .2)) for i in range(6)] + [(-w * .1, w * .08, w * .2), (w * .14, w * .07, w * .17)]
    def fn(ctx, s, k):
        ctx.translate(((k.t * speed + seed * 3) % 40 - 20) * s * .5, 0)
        for x, y, r in circ: C.ell(ctx, x * s, -y * s, r * s, r * s)
        ctx.set_source_rgba(*k.c(C.mix(color, k.light["sky"][2], .25)), .96); ctx.fill()
        for x, y, r in circ: C.ell(ctx, (x - r * .1) * s, -(y + r * .28) * s, r * .8 * s, r * .7 * s)
        ctx.set_source_rgba(*C.rgb(C.mix(color, "#FFFFFF", .5)), .9 if not k.light["moon"] else .25); ctx.fill()
    return Sprite((0, 0, 0), fn, r=w, layer="back", lit=True)


def clouds(n=6, seed=1, y=42, z=-150, spread=160):
    rr = C.rng(seed)
    return [at(cloud(rr.uniform(12, 26), seed + i), rr.uniform(-spread, spread), z - rr.uniform(0, 80), 0, y + rr.uniform(-8, 22)) for i in range(n)]


def glow_light(r=1.6, color="#FFD37A", a=0.55, flicker=0.0, always=False):
    """A soft pool of light (lamp, window, fire, magic). Only shows in dusk/night/warm-indoor light unless always=True."""
    def fn(ctx, s, k):
        if not (always or k.light["lamps"]): return
        f = 1 + flicker * math.sin(k.t * 13) * math.sin(k.t * 7.3)
        C.glow(ctx, 0, 0, r * s * f, color, a)
    return Sprite((0, 0, 0), fn, r=r, lit=False, bias=-.2)


def flame(h=0.6, seed=1):
    def fn(ctx, s, k):
        f = math.sin(k.t * 15 + seed) * .08; g = math.sin(k.t * 9.1 + seed * 2) * .1
        C.glow(ctx, 0, -h * .5 * s, h * 3.2 * s, "#FF9A3C", .5)
        for col, w, hh in (("#E8451E", .34, 1.0), ("#FF9A1E", .25, .78), ("#FFE27A", .13, .5)):
            ctx.move_to(-w * h * s, 0); ctx.curve_to(-w * 1.5 * h * s, -hh * h * .5 * s, (g - .05) * h * s, -hh * h * .7 * s, (f + g) * h * s, -hh * h * (1.05 + f) * s)
            ctx.curve_to((.12 + g) * h * s, -hh * h * .6 * s, w * 1.5 * h * s, -hh * h * .5 * s, w * h * s, 0); ctx.close_path(); C.fill(ctx, col)
    return Sprite((0, 0, 0), fn, r=h * 2, lit=False, bias=-.1)


def smoke(h=5.0, color="#D8D8E0", seed=1, rate=0.35, width=0.5):
    """A rising column of puffs (chimney, fire, wreck, dust cloud). Place its base where the smoke starts."""
    def fn(ctx, s, k):
        for i in range(8):
            u = (k.t * rate + i / 8 + seed * .13) % 1; x = (math.sin(u * 5 + i) * .25 + u * .5) * width * 2; r = width * (.35 + 1.2 * u)
            C.ell(ctx, x * s, -u * h * s, r * s, r * s * .9); ctx.set_source_rgba(*k.c(color), .75 * (1 - u) ** 1.2); ctx.fill()
    return Sprite((0, 0, 0), fn, r=h, bias=-.1)


# ------------------------------------------------------------------ buildings
def house(w=4.5, d=4.0, h=3.0, wall=PLASTER, roof=ROOF, door="#6B4226", windows=2, sign=None, chimney=False, storeys=1):
    """A simple pitched-roof house facing +z. storeys=2 doubles the wall. sign = text over the door."""
    H = h * storeys; b = box(w, H, d, wall)
    b.rect("front", .5 - .55 / w, 0, 1.1 / w, 2.0 / H, door)
    for st in range(storeys):
        for i in range(windows):
            u = (.12 if i == 0 else .88 - 1.0 / w) if windows <= 2 else .08 + i * (.84 / windows)
            if st == 0 and abs(u + .5 / w - .5) < .9 / w: continue
            b.rect("front", u, (1.15 + st * h) / H, 1.0 / w, 1.05 / H, GLASS, glow=True)
        b.rect("right", .34, (1.15 + st * h) / H, .32, 1.05 / H, GLASS, glow=True); b.rect("left", .34, (1.15 + st * h) / H, .32, 1.05 / H, GLASS, glow=True)
    b.lines("front", [(0, .06, 1, .06)], C.shade(wall, -.25)); b.lines("right", [(0, .06, 1, .06)], C.shade(wall, -.25))
    if sign: b.rect("front", .2, 2.15 / H, .6, .5 / H, "#FBF3D9").label("front", sign, "#7A1F1F", .23, 2.2 / H, .54, .4 / H)
    parts = [b, gable(d, w, d * .4, roof).rot(90).move(0, H, 0)]
    parts[1].planks("side1", 6, across=True, color=C.shade(roof, -.2)).planks("side2", 6, across=True, color=C.shade(roof, -.2))
    if chimney: parts.append(box(.5, 1.3, .5, C.shade(wall, -.2)).move(w * .25, H + w * .1, 0))
    return Group(*parts, order="fixed")


def hut(r=1.8, h=2.0, wall="#D9B98A", roof="#C99A3C"):
    """Round mud hut with a thatched cone roof."""
    b = cyl(r, h, wall, n=12)
    return Group(b, cone(r * 1.3, h * .95, roof, n=12).move(0, h, 0), order="fixed")


def shop(w=4.5, d=3.5, h=3.2, wall="#EBD9B0", awning="#D9382E", sign="SHOP", sign_bg="#FBF3D9", sign_fg="#7A1F1F"):
    """A flat-roofed shop with a striped awning, a counter opening and a name board."""
    b = box(w, h, d, wall, top=C.shade(wall, -.15)); b.rect("front", .1, .28, .8, .36, "#3A2A22").rect("front", .1, .22, .8, .07, WOOD)
    b.rect("front", .12, .76, .76, .2, sign_bg).label("front", sign, sign_fg, .15, .78, .7, .16)
    aw = prism([(0, 0), (1.1, -.45), (1.1, -.37), (0, .08)], w * .9, awning).rot(-90).move(0, h * .69, d / 2)
    n = 7
    for i in range(0, n, 2): aw.rect("side2", i / n, 0, 1 / n, 1, "#FFFFFF", ink=False)
    return Group(b, aw, order="fixed")


def building(w=6.0, d=6.0, h=14.0, wall="#9AA7B8", floors=None, cols=4, glass="#CFE8FA"):
    """A city block with a grid of windows (office, flats, hospital, school)."""
    floors = floors or max(2, int(h / 3)); b = box(w, h, d, wall, top=C.shade(wall, -.2))
    for face in ("front", "right", "left"):
        for f in range(floors):
            for c_ in range(cols): b.rect(face, .08 + c_ * (.86 / cols), (f + .35) / floors, .62 / cols, .42 / floors, glass, ink=False, glow=(f * 7 + c_ * 3) % 5 < 2)
    return b


def tower(r=1.6, h=9.0, color=STONE, roof="#4E6FAE", n=10):
    """Round castle tower with battlements-style rim and a cone roof (roof=None for a flat top)."""
    t = cyl(r, h, color, n=n); parts = [t, cyl(r * 1.15, .7, C.shade(color, -.08), n=n).move(0, h, 0)]
    if roof: parts.append(cone(r * 1.3, r * 2.2, roof, n=n).move(0, h + .7, 0))
    for i in range(0, n, 3): t.rect(i, .35, .62, .3, .1, "#3A3340")
    return Group(*parts, order="fixed")


def wall(length=8.0, h=2.2, thick=0.5, color=STONE, bricks=True, battlements=False):
    """A straight wall running along x."""
    b = box(length, h, thick, color, top=C.shade(color, .08))
    if bricks: b.bricks("front", max(3, int(h * 2.2)), max(3, int(length * 1.1))).bricks("back", max(3, int(h * 2.2)), max(3, int(length * 1.1)))
    if not battlements: return b
    n = max(2, int(length / 1.2)); parts = [b]
    for i in range(n): parts.append(box(length / n * .5, .5, thick, color).move(-length / 2 + (i + .5) * length / n, h, 0))
    return Group(*parts, order="fixed")


def gate(w=4.0, h=5.0, thick=1.2, color=STONE, door="#6B4226", open_=0.0):
    """A castle / city gateway facing +z: two piers, a lintel and a wooden door."""
    pier = (w * .28); g = Group(box(pier, h, thick, color).move(-w / 2 - pier / 2, 0, 0), box(pier, h, thick, color).move(w / 2 + pier / 2, 0, 0),
                                 box(w + 2 * pier, h * .28, thick, color).move(0, h, 0), order="fixed")
    g.parts[0].bricks("front", 8, 2); g.parts[1].bricks("front", 8, 2); g.parts[2].bricks("front", 3, 8)
    if open_ < 1:
        dr = panel(w * (1 - open_), h, door).move(-w * open_ / 2, 0, -thick * .2); dr.planks("front", 6); dr.lines("front", [(0, .3, 1, .3), (0, .7, 1, .7)], "#3A2A1E", 2.4); g.add(dr)
    return g


def dome(r=3.0, color="#F4EAD0", base=None, finial=GOLD):
    """A dome on a drum (palace, temple, mosque, observatory)."""
    P = [(r, 0), (r, r * .25)] + [(r * math.cos(a), r * .25 + r * 1.05 * math.sin(a)) for a in (math.pi / 2 * i / 6 for i in range(1, 6))] + [(.12 * r, r * 1.32)]
    parts = [lathe(P, color, n=14)]
    if finial: parts.append(cone(.1 * r, .5 * r, finial, n=6).move(0, r * 1.3, 0))
    if base: parts.insert(0, box(r * 2.4, base, r * 2.4, color).move(0, -base, 0))
    return Group(*parts, order="fixed")


def temple(w=5.0, h=7.0, color="#E9D2A0", top="#D98C3A"):
    """A stepped spire shrine (generic, no religious symbols)."""
    parts = [box(w * 1.3, .5, w * 1.3, C.shade(color, -.1)), box(w, h * .35, w, color).move(0, .5, 0)]
    parts[1].rect("front", .36, 0, .28, .72, "#3A2A22")
    for i in range(4):
        k = 1 - i * .2; parts.append(box(w * k * .9, h * .13, w * k * .9, C.shade(color, -.04 * i)).move(0, .5 + h * .35 + i * h * .13, 0))
    parts.append(cone(w * .14, h * .16, top, n=8).move(0, .5 + h * .87, 0))
    return Group(*parts, order="fixed")


def tent(w=3.0, h=2.2, color="#E8D9B5", stripe="#C0392B"):
    t = prism([(-w / 2, 0), (w / 2, 0), (0, h)], w * 1.2, color)
    t.shape("front", [(.42, 0), (.58, 0), (.5, .55)], "#3A2A22"); t.rect("side1", 0, .4, 1, .12, stripe, ink=False).rect("side2", 0, .4, 1, .12, stripe, ink=False)
    return t


# ------------------------------------------------------------------ landscape
def mountain(w=60.0, h=32.0, color="#8792AD", snow="#F4F8FF", n=5, seed=1):
    """A far peak. Put it 120-250 m away: at(mountain(), -50, -180)."""
    m = pyramid(w, h, color, n=n, shadow=False).rot(seed * 37)
    if not snow: return m
    return Group(m, pyramid(w * .34, h * .34, snow, n=n, shadow=False).rot(seed * 37).move(0, h * .665, 0), order="fixed")


def hill(r=18.0, h=6.0, color="#5FAE4A"):
    """A soft rounded hill (also a dune or a snow mound: change the colour)."""
    P = [(r * math.cos(a), h * math.sin(a)) for a in (math.pi / 2 * i / 5 for i in range(5))] + [(r * .02, h)]
    return lathe(P, color, n=16, shadow=False, ink=False)


def rock(r=0.6, color="#8C8A86", seed=1):
    rr = C.rng(seed); P = [(r * rr.uniform(.8, 1.0), 0), (r * rr.uniform(.9, 1.15), r * .45), (r * rr.uniform(.5, .8), r * .95), (r * .12, r * 1.15)]
    m = lathe(P, color, n=6, smooth=False).scl(1, rr.uniform(.6, 1.0), rr.uniform(.7, 1.1)).rot(seed * 50)
    return m


def cliff(w=10.0, h=8.0, d=8.0, color="#B5694A", top="#C97F58"):
    """A blocky mesa / cliff with layered strata lines."""
    b = box(w, h, d, color, top=top)
    for f in ("front", "left", "right"): b.lines(f, [(0, i / 6, 1, i / 6 + .02 * ((i * 7) % 3 - 1)) for i in range(1, 6)], C.shade(color, -.22), 1.6)
    return b


def cactus(h=2.2, color="#4FA36B"):
    return Group(cyl(.22, h, color, n=8), cyl(.14, h * .35, color, n=6).move(.42, h * .45, 0), box(.5, .14, .14, color).move(.22, h * .42, 0),
                 cyl(.13, h * .28, color, n=6).move(-.4, h * .3, 0), box(.46, .13, .13, color).move(-.2, h * .28, 0))


def road(length=120.0, w=5.0, color="#5E6068", line="#F4F1E4", edge=None, dashed=True, y=0.02):
    """A road running along z (toward and away from the camera). line=None for a dirt track."""
    parts = [slab(w, length, color, y=y)]
    if edge: parts += [slab(.25, length, edge, y=y + .005).move(-w / 2, 0, 0), slab(.25, length, edge, y=y + .005).move(w / 2, 0, 0)]
    if line:
        if dashed: parts += [slab(.16, 2.2, line, y=y + .01).move(0, 0, -length / 2 + 2 + i * 5.5) for i in range(int(length / 5.5))]
        else: parts.append(slab(.16, length, line, y=y + .01))
    return parts


def path(points, w=1.6, color="#C9B38A", y=0.02):
    """A winding dirt path through ground points [(x, z), ...]."""
    out = []; P = C.spline_pts(points, 6)
    for a, b in zip(P, P[1:]):
        dx, dz = b[0] - a[0], b[1] - a[1]; n = math.hypot(dx, dz) or 1; nx, nz = -dz / n * w / 2, dx / n * w / 2
        out.append(Mesh([(a[0] - nx, y, a[1] - nz), (a[0] + nx, y, a[1] + nz), (b[0] + nx, y, b[1] + nz), (b[0] - nx, y, b[1] - nz)], [(0, 1, 2, 3), (3, 2, 1, 0)], color, ink=False, layer="ground", shadow=False))
    return out


def water(w=30.0, d=30.0, color="#3C8FD9", y=0.025, n=10, seed=1):
    """A sheet of water (pond, river reach, sea patch) with drifting light streaks. Returns (slab, animate_fn): add the
    slab and pass the function to stage.animate()."""
    rr = C.rng(seed); S = [(rr.uniform(-w / 2, w / 2), rr.uniform(-d / 2, d / 2), rr.uniform(.8, 2.6), rr.uniform(0, 6)) for _ in range(n)]
    base = slab(w, d, color, y=y)
    def anim(t, ox=0.0, oz=0.0):
        out = []
        for x, z, L, p in S:
            xx = ((x + t * .5 + w / 2) % w) - w / 2; a = .5 + .5 * math.sin(t * 1.3 + p)
            out.append(slab(L * (.5 + .5 * a), .09, C.mix(color, "#FFFFFF", .55), y=y + .01).move(xx + ox, 0, z + oz))
        return out
    return base, anim


def fence(length=8.0, h=1.0, color=WOOD, gap=1.3):
    """A post-and-rail fence running along x."""
    n = max(2, int(length / gap) + 1); parts = [box(.13, h, .13, color).move(-length / 2 + i * length / (n - 1), 0, 0) for i in range(n)]
    parts += [box(length, .09, .06, color).move(0, h * .78, 0), box(length, .09, .06, color).move(0, h * .42, 0)]
    return Group(*parts)


def bridge(length=10.0, w=3.0, color=WOOD, rail=True, y=0.0):
    """A plank bridge running along z, deck top at height y (0 = level with the ground: put it over a water slab)."""
    deck = box(w, .22, length, color).move(0, y - .2, 0); deck.planks("top", max(6, int(length * 1.6)), across=True, color=WOOD_D)
    parts = [deck]
    if rail:
        for sx in (-1, 1):
            parts.append(box(.1, .1, length, WOOD_D).move(sx * (w / 2 - .06), y + .95, 0))
            parts += [box(.12, 1.0, .12, WOOD_D).move(sx * (w / 2 - .06), y, -length / 2 + .2 + i * (length - .4) / 4) for i in range(5)]
    return Group(*parts)


# ------------------------------------------------------------------ street and yard
def lamp_post(h=4.2, color="#3A3F4A"):
    return [Group(cyl(.09, h, color, n=6), box(.9, .09, .09, color).move(.4, h, 0), box(.36, .22, .3, "#FFE9A8", unlit=True).move(.78, h - .26, 0), order="fixed"),
            at(glow_light(2.6), .78, 0, 0, h - .2)]


def torch(h=2.0):
    """A standing fire torch (palace halls, caves, night camps)."""
    return [Group(cyl(.06, h, WOOD_D, n=5), cyl(.16, .2, "#3A3340", n=7, r_top=.2).move(0, h, 0), order="fixed"), at(flame(.5), 0, 0, 0, h + .18), at(glow_light(2.4, flicker=.08), 0, 0, 0, h + .3)]


def campfire():
    logs = Group(*[box(.9, .14, .14, WOOD_D).rot(i * 60) for i in range(3)])
    return [logs, at(flame(.8), 0, 0, 0, .12), at(glow_light(3.2, flicker=.1), 0, 0, 0, .5)]


def sign(text="SIGN", w=2.2, h=0.9, post=1.6, board="#FBF3D9", fg="#7A1F1F", role="display"):
    """A board on a post, facing +z. post=0 for a board to hang on a wall (move it up yourself)."""
    b = box(w, h, .1, board).move(0, post, 0); b.label("front", text, fg, .07, .16, .86, .68, role=role); b.lines("front", [(.02, .04, .98, .04), (.02, .96, .98, .96)], C.shade(board, -.3), 1.5)
    if not post: return b
    return Group(box(.14, post + h * .5, .12, WOOD_D), b, order="fixed")


def banner(w=1.1, h=3.0, color="#B5332E", trim=GOLD, emblem=True):
    """A hanging cloth banner (palace, fort, festival). Move it up so the top is where it hangs."""
    p = panel(w, h, color); p.rect("front", 0, .9, 1, .1, trim, ink=False).shape("front", [(0, 0), (.5, .1), (1, 0), (1, .0)], trim, ink=False)
    if emblem: p.shape("front", [(.5, .62), (.68, .5), (.5, .38), (.32, .5)], trim, ink=False)
    return p


def flag(h=5.0, color="#D9382E", w=1.6):
    """A flag on a pole that waves."""
    def fn(ctx, s, k):
        P = [(i * w / 6, .1 * math.sin(k.t * 5 - i * .9) * i / 6) for i in range(7)]
        C.poly(ctx, [(x * s, -(y) * s) for x, y in P] + [(x * s, -(y - w * .6) * s) for x, y in P[::-1]])
        ctx.set_source_rgb(*k.c(color)); ctx.fill_preserve(); ctx.set_source_rgb(*k.ink); ctx.set_line_width(max(1, .03 * s)); ctx.stroke()
    return [cyl(.06, h, "#D8DCE2", n=5), Sprite((0.05, h - .1, 0), fn, r=w * 1.2, bias=-.05)]


def bunting(length=8.0, y=3.2, n=12, colors=("#E0462E", "#F2C230", "#3E86D9", "#58B368")):
    """A string of little flags across a street (along x)."""
    def fn(ctx, s, k):
        for i in range(n):
            u = i / (n - 1); x = (u - .5) * length; sag = -4 * u * (1 - u) * .5; w = .03 * math.sin(k.t * 4 + i)
            C.poly(ctx, [((x - .18) * s, -sag * s), ((x + .18) * s, -sag * s), ((x + w) * s, -(sag - .4) * s)]); ctx.set_source_rgb(*k.c(colors[i % len(colors)])); ctx.fill()
        ctx.move_to(-length / 2 * s, 0)
        for i in range(1, 13): u = i / 12; ctx.line_to((u - .5) * length * s, 4 * u * (1 - u) * .5 * s)
        ctx.set_source_rgb(*k.ink); ctx.set_line_width(max(1, .02 * s)); ctx.stroke()
    return Sprite((0, y, 0), fn, r=length * .6)


def stall(w=2.6, color="#E0462E", goods=("#E8822E", "#D9382E", "#F2C230")):
    """A market stall: table, goods, striped cloth roof on four posts."""
    parts = [box(w, .9, 1.1, WOOD)]
    for i, gc in enumerate(goods):
        for j in range(3): parts.append(ball(.13, gc, n=6, m=3).move(-w * .3 + i * w * .3 + (j - 1) * .2, .9, .15 * (j % 2)))
    for sx in (-1, 1):
        for sz in (-1, 1): parts.append(box(.08, 2.3, .08, WOOD_D).move(sx * w * .48, 0, sz * .52))
    top = box(w * 1.12, .12, 1.5, color).move(0, 2.3, 0)
    for i in range(0, 7, 2): top.rect("top", i / 7, 0, 1 / 7, 1, "#FFFFFF", ink=False).rect("front", i / 7, 0, 1 / 7, 1, "#FFFFFF", ink=False)
    return Group(*parts, top, order="fixed")


def wheel(r=0.45, w=0.14, color="#3A2A22", hub=WOOD):
    """A wheel standing upright with its axle along z, centred on x = 0."""
    m = cyl(r, w, color, n=12, top=hub).tilt(pitch=90).move(0, r, -w / 2); m.paint(hub, "bottom"); return m


def cart(color=WOOD, load=None):
    """A two-wheeled hand cart pointing along x. load = colour of a heap on it (hay, sacks, gold)."""
    b = box(2.2, .5, 1.2, color).move(0, .55, 0); b.planks("front", 5).planks("back", 5)
    parts = [wheel().move(0, 0, -.7), b, box(1.4, .08, .08, WOOD_D).move(1.7, .78, .5), box(1.4, .08, .08, WOOD_D).move(1.7, .78, -.5), wheel().move(0, 0, .7)]
    if load: parts.insert(2, lathe([(.95, 0), (.8, .35), (.4, .62), (.05, .7)], load, n=9).scl(1, 1, .6).move(0, 1.0, 0))
    return Group(*parts)


def car(color="#D9382E", kind="car"):
    """A boxy toon vehicle pointing along +x. kind: car | van | truck | police | taxi | bus."""
    L, Hh, cab = dict(car=(3.6, .7, (1.9, .62)), van=(4.2, 1.2, (4.0, .7)), truck=(5.2, .8, (1.5, .9)), police=(3.6, .7, (1.9, .62)), taxi=(3.6, .7, (1.9, .62)), bus=(7.0, 1.5, (6.8, .9)))[kind]
    if kind == "police": color = "#F4F6F8"
    if kind == "taxi": color = "#F5C518"
    body = box(L, Hh, 1.7, color).move(0, .32, 0); top = box(cab[0], cab[1], 1.6, color).move(-.2 if kind not in ("truck",) else L * .32, .32 + Hh, 0)
    for f in ("front", "back"): top.rect(f, .08, .14, .84, .7, "#BFE3F7")
    top.rect("right", .1, .14, .8, .7, "#BFE3F7").rect("left", .1, .14, .8, .7, "#BFE3F7")
    body.rect("right", .2, .5, .6, .3, "#FFF3B0", glow=True).rect("left", .2, .4, .6, .3, "#C0392B")
    if kind == "police": body.rect("front", 0, .3, 1, .3, "#2E5E9E", ink=False).rect("back", 0, .3, 1, .3, "#2E5E9E", ink=False).label("front", "POLICE", "#FFFFFF", .3, .32, .4, .26)
    if kind == "taxi": body.label("front", "TAXI", "#1D1524", .36, .3, .28, .4)
    parts = [wheel(.34, .2, "#22252E", "#B8C2CC").move(sx * L * .3, 0, -.82) for sx in (-1, 1)] + [body, top]
    if kind == "truck": parts.append(box(L * .58, 1.3, 1.7, C.shade(color, -.2)).move(-L * .19, .32 + Hh, 0))
    if kind == "police": parts.append(box(.6, .16, .3, "#E0322B", unlit=True).move(-.2, .32 + Hh + cab[1], 0))
    parts += [wheel(.34, .2, "#22252E", "#B8C2CC").move(sx * L * .3, 0, .82) for sx in (-1, 1)]
    return Group(*parts, order="fixed")


def boat(L=4.0, color=WOOD, sail=None):
    """A small boat pointing along +x, floating at y = 0."""
    hull = extrude([(-L * .5, -.6), (L * .3, -.7), (L * .55, 0), (L * .3, .7), (-L * .5, .6)][::-1], .7, color, y=-.2, top=WOOD_D)
    if not sail: return hull
    return Group(hull, cyl(.06, L * .9, WOOD_D, n=5).move(0, .4, 0), prism([(0, 0), (L * .5, 0), (0, L * .7)], .04, sail, double=True).move(.08, 1.0, 0), order="fixed")


def rails(length=120.0, color="#8E99A6", bed="#8A7A68", ties="#5E4630"):
    """A railway track running along z."""
    parts = [slab(2.6, length, bed)]
    parts += [slab(2.0, .28, ties, y=.03).move(0, 0, -length / 2 + i * 1.1) for i in range(int(length / 1.1))]
    parts += [box(.1, .14, length, color, shadow=False).move(sx * .72, 0, 0) for sx in (-1, 1)]
    return parts


def train(color="#2E7D5B", cars=2, car_color="#B5332E"):
    """A steam engine with carriages, pointing along +z (toward the camera), standing on rails()."""
    eng = [box(1.9, .5, 4.2, "#2B2B33").move(0, .35, 0), cyl(.72, 2.6, color, n=10).tilt(pitch=90).move(0, 1.55, -.6), box(1.8, 1.9, 1.3, color).move(0, .85, -1.4),
           cyl(.2, .8, "#2B2B33", n=7, r_top=.3).move(0, 2.25, 1.3), cone(.5, .5, "#C0392B", n=4, smooth=False).move(0, .35, 2.3), box(.4, .3, .1, "#FFF3B0", unlit=True).move(0, 1.5, 2.02)]
    eng[2].rect("front", .2, .5, .6, .35, "#BFE3F7").rect("right", .2, .5, .6, .35, "#BFE3F7").rect("left", .2, .5, .6, .35, "#BFE3F7")
    parts = eng
    for i in range(cars):
        c_ = box(1.9, 2.0, 4.6, car_color).move(0, .5, -4.6 - i * 5.0)
        for f in ("right", "left"):
            for j in range(4): c_.rect(f, .08 + j * .23, .5, .15, .32, "#FFF3B0", glow=True)
        parts.append(c_)
    return Group(*parts, order="fixed", bias=0)


# ------------------------------------------------------------------ containers and small things
def crate(s=0.8, color="#C99A5B"):
    b = box(s, s, s, color)
    for f in ("front", "right", "left", "back"): b.lines(f, [(.1, .1, .9, .9), (.1, .9, .9, .1), (.0, .12, 1, .12), (0, .88, 1, .88)], WOOD_D, 1.4)
    return b


def barrel(r=0.4, h=0.95, color=WOOD):
    return lathe([(r * .82, 0), (r, h * .3), (r, h * .7), (r * .82, h)], color, n=10, colors=[color, C.shade(color, -.14), color, WOOD_D])


def sack(color="#C9B38A"):
    return lathe([(.3, 0), (.4, .25), (.32, .55), (.12, .68), (.18, .78)], color, n=8)


def pot(r=0.45, h=0.8, color="#C0693A"):
    """A clay pot / jar / matka. Scale it up for a giant vessel."""
    return lathe([(r * .5, 0), (r * .95, h * .3), (r, h * .55), (r * .6, h * .85), (r * .45, h * .92), (r * .58, h)], color, n=12)


def chest(color="#8A5A3C", open_=0.0, gold=True):
    """A treasure chest facing +z. open_ 0..1 lifts the lid (animate it); gold shows a heap of coins inside."""
    b = box(1.0, .5, .65, color); b.rect("front", .44, .55, .12, .4, GOLD).lines("front", [(.15, 0, .15, 1), (.85, 0, .85, 1)], "#4A3020", 2)
    lid = prism([(-.5, 0), (.5, 0), (.5, .12), (.3, .26), (-.3, .26), (-.5, .12)], .65, C.shade(color, -.1)).move(0, .5, 0)
    if open_ > 0: lid.tilt(pitch=-75 * open_, pivot=(0, .5, -.325))
    parts = [b, lid]
    if gold and open_ > .15: parts.insert(1, lathe([(.42, 0), (.3, .12), (.05, .2)], GOLD, n=8).scl(1, 1, .6).move(0, .46, 0))
    return Group(*parts, order="fixed")


def coins(n=6, color=GOLD):
    return Group(*[cyl(.14, .05, color, n=8).move((i % 3) * .2 - .2, (i // 3) * .05, (i % 2) * .12) for i in range(n)], order="fixed")


def well(r=0.9, color=STONE):
    w = cyl(r, .8, color, n=10, top="#2A4A6B"); w.bricks(0, 3, 1)
    return Group(w, box(.12, 1.6, .12, WOOD_D).move(-r * .85, .8, 0), box(.12, 1.6, .12, WOOD_D).move(r * .85, .8, 0), gable(r * 2.0, .9, .5, ROOF, over=.1).rot(90).move(0, 2.4, 0), order="fixed")


def haystack(r=1.0, h=1.4, color="#E3C25A"):
    return lathe([(r, 0), (r * 1.05, h * .4), (r * .7, h * .8), (.1, h)], color, n=10)


def statue(h=3.0, color="#B9B4A8"):
    """A plinth with a simple figure on it (generic monument)."""
    return Group(box(1.2, h * .35, 1.2, C.shade(color, -.1)), lathe([(.3, 0), (.36, h * .3), (.2, h * .38), (.3, h * .45), (.32, h * .55), (.1, h * .62)], color, n=8).move(0, h * .35, 0), order="fixed")


def pillar(h=6.0, r=0.4, color="#EDE6D6"):
    return Group(box(r * 3, .3, r * 3, C.shade(color, -.1)), cyl(r, h - .6, color, n=10).move(0, .3, 0), box(r * 3, .3, r * 3, C.shade(color, -.1)).move(0, h - .3, 0), order="fixed")


def steps(w=4.0, n=3, rise=0.22, run=0.5, color="#C9C2B4"):
    """Steps rising toward -z (walk up them going away from the camera)."""
    return Group(*[box(w, rise * (i + 1), run, color).move(0, 0, -i * run) for i in range(n)], order="fixed")


# ------------------------------------------------------------------ furniture
def table(w=1.6, d=0.9, h=0.78, color=WOOD):
    legs = [box(.09, h - .08, .09, WOOD_D).move(sx * (w / 2 - .1), 0, sz * (d / 2 - .1)) for sx in (-1, 1) for sz in (-1, 1)]
    return Group(*legs[:2], box(w, .08, d, color).move(0, h - .08, 0), *legs[2:], order="depth")


def desk(w=1.6, d=0.8, h=0.76, color="#B58A5B", computer=False):
    b = box(w, h, d, color, top=C.shade(color, .1)); b.rect("front", .06, .1, .4, .8, C.shade(color, -.12)).rect("front", .54, .1, .4, .8, C.shade(color, -.12))
    if not computer: return b
    mon = box(.7, .46, .06, "#22252E").move(0, h + .16, -.1); mon.rect("front", .05, .08, .9, .84, "#7FD1FF", ink=False, glow=True)
    return Group(b, box(.1, .18, .08, "#22252E").move(0, h, -.1), mon, box(.5, .03, .18, "#D8DCE2").move(0, h, .2), order="fixed")


def chair(color=WOOD, h=0.46):
    """A chair whose seat faces +x (a character with sit=True and face=1 sits on it at the same x, z)."""
    return Group(box(.5, .06, .5, color).move(0, h, 0), box(.06, 1.0, .5, color).move(-.25, 0, 0),
                 box(.06, h, .06, WOOD_D).move(.2, 0, .2), box(.06, h, .06, WOOD_D).move(.2, 0, -.2), order="fixed")


def bed(color="#5B8FD9", w=1.3, L=2.1):
    """A bed lying along x, pillow at -x."""
    return Group(box(L, .35, w, WOOD).move(0, 0, 0), box(L * .98, .2, w * .96, "#F4F0E6").move(0, .35, 0), box(L * .64, .12, w, color).move(L * .17, .5, 0),
                 box(.4, .14, w * .6, "#FFFFFF").move(-L * .34, .55, 0), box(.1, 1.0, w, WOOD_D).move(-L / 2, 0, 0), order="fixed")


def shelf(w=1.6, h=2.2, d=0.4, color=WOOD, books=True):
    b = box(w, h, d, color); cols = ["#C0392B", "#2E86DE", "#F2C230", "#58B368", "#8E6FB5", "#E8822E"]
    for r in range(4):
        b.rect("front", .05, .04 + r * .24, .9, .2, "#3A2A22")
        if books:
            for i in range(8): b.rect("front", .07 + i * .105, .04 + r * .24, .08, .12 + .06 * ((i * 5 + r) % 3) / 2, cols[(i + r * 2) % 6], ink=False)
    return b


def board(text="E = mc2", w=2.6, h=1.4, color="#2F5D4A", fg="#F4F1E4", y=1.0):
    """A blackboard / notice board on a wall (hangs at height y, facing +z). Text in the 'hand' font."""
    b = box(w, h, .08, WOOD_D).move(0, y, 0); b.rect("front", .03, .05, .94, .9, color).label("front", text, fg, .08, .25, .84, .5, role="hand", bold=True)
    return b


def throne(color="#B5332E", trim=GOLD):
    back = box(1.3, 2.6, .25, trim).move(0, 0, -.45); back.rect("front", .1, .2, .8, .72, color)
    return Group(back, box(1.3, .5, 1.0, trim), box(1.1, .12, .9, color).move(0, .5, .02), box(.2, .75, 1.0, trim).move(-.6, .5, 0), box(.2, .75, 1.0, trim).move(.6, .5, 0), order="fixed")


def machine(w=1.6, h=1.8, color="#6C7A89", light="#58D68D"):
    """A generic machine cabinet with dials and blinking lights (lab, factory, control room)."""
    b = box(w, h, .9, color, top=C.shade(color, -.15)); b.rect("front", .1, .55, .5, .32, "#1D2B36").rect("front", .68, .6, .2, .1, light, glow=True).rect("front", .68, .74, .2, .1, "#E0322B")
    for i in range(4): b.rect("front", .12 + i * .2, .2, .12, .2, "#D8DCE2")
    b.lines("front", [(.1, .48, .9, .48)], INK, 1.6)
    return b


def clock(r=0.4, hour=9.0, y=2.2):
    """A wall clock facing +z showing `hour` (9.5 = half past nine)."""
    def fn(ctx, s, k):
        C.ell(ctx, 0, 0, r * s, r * s); ctx.set_source_rgb(*k.c("#FFFDF5")); ctx.fill_preserve(); ctx.set_source_rgb(*k.c("#C0392B")); ctx.set_line_width(.07 * s); ctx.stroke()
        C.ell(ctx, 0, 0, r * s * 1.1, r * s * 1.1); ctx.set_source_rgb(*k.ink); ctx.set_line_width(max(1, .025 * s)); ctx.stroke()
        for a, L, lw in ((hour / 12 * math.tau, .5, .05), ((hour % 1) * math.tau, .78, .035)):
            ctx.move_to(0, 0); ctx.line_to(math.sin(a) * r * L * s, -math.cos(a) * r * L * s); ctx.set_source_rgb(*k.ink); ctx.set_line_width(lw * s); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke()
    return Sprite((0, y, 0), fn, r=r * 2, bias=-.1)
