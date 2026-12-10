"""Toonkit world: a small cel-shaded 3D renderer drawn with cairo (no GPU, no browser).

World axes: x = right, y = up, z = toward the default camera. Units are metres. A character is about 1.7 m tall.

  stage = Stage(ground="#6FBF4A")            # a place: ground + props (built once, reused by every shot)
  stage.add(box(4, 3, 4, "#E8D9B5").move(-5, 0, -6))
  rig = Rig(dict(t=0, look=(0, 1.2, 0), dist=7, yaw=20, pitch=8), dict(t=4, dist=4, yaw=-10))
  stage.draw(ctx, rig.at(t), t, light="golden", add=[actor_sprite, ...], focus=4, blur=1)

Look: flat toon shading in three steps, black ink outlines on silhouettes and creases, ground shadows, distance haze,
gradient sky with sun / moon / stars, and a two-layer depth of field. Flat things (characters, foliage, effects) are
Sprites: 2D drawings that stand in the 3D world and always face the camera.
"""
import math

import numpy as np

from . import core as C
from .core import cairo

INK = "#1D1524"
NEAR = 0.12


def _rgb(c):
    return np.array(C.rgb(c), float)


# ------------------------------------------------------------------ light presets
def _L(sky, fog, dens, az, el, lit, mid, sh, spr, disc=None, moon=False, stars=0.0, lamps=False, shadow=.24, haze=.85, ink=1.0):
    return dict(sky=sky, fog=fog, dens=dens, az=az, el=el, lit=lit, mid=mid, sh=sh, spr=spr, disc=disc, moon=moon,
                stars=stars, lamps=lamps, shadow=shadow, haze=haze, ink=ink)


LIGHTS = dict(
    day=_L(("#2C7BD6", "#79BBF2", "#CDE9FB"), "#CFE6F7", .008, 35, 52, (1.06, 1.04, .98), (.86, .87, .93), (.62, .66, .82), (1, 1, 1), "#FFF6C8"),
    morning=_L(("#5AA2E8", "#A9D6F5", "#FFE9C9"), "#F4E3CC", .010, 70, 22, (1.08, 1.02, .92), (.87, .85, .87), (.63, .63, .79), (1.02, .99, .95), "#FFF0B8"),
    golden=_L(("#4F68C2", "#F2A65A", "#FFD98A"), "#FFCF8F", .012, -60, 15, (1.12, .98, .78), (.88, .75, .67), (.58, .50, .66), (1.05, .95, .84), "#FFE08A"),
    sunset=_L(("#34296F", "#E8627A", "#FFB36B"), "#F59C84", .013, -75, 9, (1.10, .86, .72), (.80, .63, .66), (.48, .40, .62), (1.02, .85, .80), "#FFC46B"),
    dusk=_L(("#161B4E", "#4B4A9A", "#C9789A"), "#7E6FA8", .014, -80, 12, (.80, .74, .94), (.62, .58, .82), (.41, .39, .63), (.93, .87, .98), None, stars=.45, lamps=True, shadow=.16),
    night=_L(("#060A22", "#0F1946", "#243877"), "#1A2758", .016, 30, 42, (.54, .62, .96), (.38, .44, .76), (.23, .27, .54), (.76, .81, 1.0), "#F4F6FF", moon=True, stars=1.0, lamps=True, shadow=.22),
    storm=_L(("#252C3A", "#465162", "#7A8592"), "#6F7B88", .026, 20, 50, (.74, .78, .84), (.60, .64, .72), (.44, .48, .58), (.78, .82, .88), None, shadow=.12),
    snow=_L(("#86B2E6", "#C2DBF4", "#F2F7FC"), "#EAF2FA", .017, 40, 30, (1.04, 1.05, 1.08), (.88, .90, .97), (.68, .73, .90), (1, 1, 1.03), "#FFFFFF", shadow=.18),
    indoor=_L(("#E9E4DA", "#E9E4DA", "#E9E4DA"), "#E9E4DA", .0, 25, 62, (1.04, 1.03, 1.0), (.87, .86, .88), (.69, .69, .78), (1, 1, 1), None, shadow=.15, haze=0),
    indoor_warm=_L(("#3A2418", "#3A2418", "#3A2418"), "#3A2418", .0, -30, 55, (1.10, .98, .80), (.86, .72, .60), (.56, .46, .50), (1.05, .93, .80), None, lamps=True, shadow=.20, haze=0),
    indoor_night=_L(("#0B1030", "#0B1030", "#0B1030"), "#0B1030", .0, 30, 50, (.64, .68, .96), (.46, .50, .80), (.29, .31, .58), (.80, .84, 1.0), None, lamps=True, shadow=.18, haze=0),
)


def light(name_or_dict):
    return LIGHTS[name_or_dict] if isinstance(name_or_dict, str) else name_or_dict


def blend_light(a, b, k):
    """A light part-way between two presets: time passing inside one shot (golden -> dusk -> night)."""
    a, b = light(a), light(b); k = C.clamp(k)
    if k <= 0: return a
    if k >= 1: return b
    out = {}
    for key, va in a.items():
        vb = b[key]
        if key == "sky": out[key] = tuple(C.mix(x, y, k) for x, y in zip(va, vb))
        elif key in ("fog",): out[key] = C.mix(va, vb, k)
        elif key in ("lit", "mid", "sh", "spr"): out[key] = tuple(C.lerp(va, vb, k))
        elif key in ("dens", "az", "el", "stars", "shadow", "haze", "ink"): out[key] = C.lerp(va, vb, k)
        else: out[key] = vb if k > .5 else va
    return out


# ------------------------------------------------------------------ camera
class Cam3:
    """A camera at pos looking at look. fov = vertical field of view in degrees. roll in degrees."""

    def __init__(self, pos, look, fov=40.0, roll=0.0):
        self.pos = np.array(pos, float); self.look = np.array(look, float); self.fov = fov; self.roll = roll
        f = self.look - self.pos; n = np.linalg.norm(f); f = f / n if n > 1e-9 else np.array([0, 0, -1.0])
        r = np.cross(f, [0, 1.0, 0]); n = np.linalg.norm(r); r = r / n if n > 1e-6 else np.array([1.0, 0, 0])
        u = np.cross(r, f); a = math.radians(roll); c, s = math.cos(a), math.sin(a)
        self.R = np.stack([r * c + u * s, -r * s + u * c, f]); self.fwd = f
        self.F = (C.H / 2) / math.tan(math.radians(fov) / 2)

    def cam(self, P):
        return (np.asarray(P, float) - self.pos) @ self.R.T

    def px(self, p):
        """World point -> (screen x, screen y, depth in metres). depth <= 0 means behind the camera."""
        c = self.cam(p); z = max(float(c[2]), 1e-3)
        return C.W / 2 + c[0] / z * self.F, C.H / 2 - c[1] / z * self.F, float(c[2])

    def scale_at(self, p):
        """Pixels per metre at a world point."""
        return self.F / max(float(self.cam(p)[2]), 1e-3)


class Rig:
    """Keyframed film camera. Each key is a dict; a key only needs the values that change:
         WHEN: u (0..1 through the shot) or t (film time in seconds, e.g. T.at("word")). First key: u=0.
         look=(x, y, z) the point it looks at, dist (metres from that point),
         yaw (degrees around it: 0 = in front, 90 = from the right side, 180 = from behind), pitch (degrees above the
         horizon: 8 = eye level, 35 = crane, 80 = top-down), fov (38 normal, 24 long lens, 55 wide), roll, ease.
       The ease of a key shapes the move INTO it: smooth | io | out | in | expo | back | linear.
       Every hold creeps slowly (push + drift) so the picture is never frozen; hand adds a tiny hand-held float."""

    DEF = dict(look=(0, 1.2, 0), dist=7.0, yaw=0.0, pitch=8.0, fov=38.0, roll=0.0)

    def __init__(self, *keys, hand=0.35, creep=0.012, seed=1):
        if len(keys) == 1 and isinstance(keys[0], (list, tuple)): keys = keys[0]
        cur = dict(self.DEF); self.raw = []
        for k in keys or [dict(u=0)]:
            cur = {**cur, **{a: b for a, b in k.items() if a not in ("t", "u", "ease")}}
            self.raw.append((k.get("t"), k.get("u"), dict(cur), k.get("ease", "smooth")))
        self.hand, self.creep, self.seed, self.shakes = hand, creep, seed, []; self.bind(0.0, 1.0)

    def bind(self, t0, t1):
        """Fix the keys to a shot's time span: keys given with u (0..1 through the shot) become seconds. film.shot does this."""
        self.keys = sorted(((float(t) if t is not None else t0 + (u or 0.0) * (t1 - t0), s, e) for t, u, s, e in self.raw), key=lambda q: q[0])
        return self

    def shake(self, t0, amp=0.10, dur=0.45):
        """Impact shake at film time t0. amp is in metres at the look point (0.05 soft, 0.12 hit, 0.25 collapse)."""
        self.shakes.append((t0, amp, dur)); return self

    def state(self, t):
        K = self.keys
        if t <= K[0][0]: s = dict(K[0][1]); hold_t = 0.0
        elif t >= K[-1][0]: s = dict(K[-1][1]); hold_t = t - K[-1][0]
        else:
            hold_t = 0.0
            for i in range(1, len(K)):
                if t <= K[i][0]:
                    (t0, a, _), (t1, b, e) = K[i - 1], K[i]
                    u = (C.EASES[e] if isinstance(e, str) else e)((t - t0) / (t1 - t0))
                    s = {k: (tuple(C.lerp(tuple(a[k]), tuple(b[k]), u)) if k == "look" else C.lerp(a[k], b[k], u)) for k in a}
                    s["dist"] = math.exp(C.lerp(math.log(a["dist"]), math.log(b["dist"]), u)); break
        if len(K) == 1: hold_t = t - K[0][0]
        if self.creep and hold_t > 0:                       # holds are never frozen
            s["dist"] *= math.exp(-self.creep * hold_t); s["yaw"] += 0.5 * hold_t
        return s

    def at(self, t):
        s = self.state(t); lx, ly, lz = s["look"]; d = s["dist"]; yaw, pit, roll = s["yaw"], s["pitch"], s["roll"]
        if self.hand:
            h = self.hand; yaw += C.fbm(t * .33, self.seed) * h; pit += C.fbm(t * .29, self.seed + 5) * h * .6
            roll += C.fbm(t * .21, self.seed + 9) * h * .35
        for t0, amp, dur in self.shakes:
            p = C.pulse(t, t0, .03, dur)
            if p > 0:
                lx += C.noise1(t * 37, 3) * amp * p; ly += C.noise1(t * 41, 7) * amp * p; roll += C.noise1(t * 29, 11) * amp * p * 9
        y, p_ = math.radians(yaw), math.radians(C.clamp(pit, -85, 89))
        pos = (lx + d * math.sin(y) * math.cos(p_), max(0.08, ly + d * math.sin(p_)), lz + d * math.cos(y) * math.cos(p_))
        return Cam3(pos, (lx, ly, lz), s["fov"], roll)


# ------------------------------------------------------------------ meshes
class Mesh:
    """Vertices + faces + flat colours. Build with box/cyl/lathe/... then place with .move/.rot/.tilt/.scl (chainable)."""

    def __init__(self, V, faces, color="#cccccc", colors=None, smooth=False, ink=True, double=False, unlit=False,
                 layer="obj", shadow=True, bias=0.0, names=None, glow=None):
        self.V = np.array(V, float).reshape(-1, 3); self.faces = [tuple(f) for f in faces]
        self.colors = [color] * len(self.faces) if colors is None else list(colors)
        self.smooth, self.ink, self.double, self.unlit, self.layer, self.shadow, self.bias = smooth, ink, double, unlit, layer, shadow, bias
        self.names = dict(names or {}); self.decals = []; self.glow = glow

    # ---- placing
    def copy(self):
        m = Mesh(self.V.copy(), self.faces, colors=list(self.colors), smooth=self.smooth, ink=self.ink, double=self.double,
                 unlit=self.unlit, layer=self.layer, shadow=self.shadow, bias=self.bias, names=self.names, glow=self.glow)
        m.decals = list(self.decals); return m

    def move(self, x=0.0, y=0.0, z=0.0):
        self.V = self.V + (x, y, z); return self

    def scl(self, sx=1.0, sy=None, sz=None):
        self.V = self.V * (sx, sx if sy is None else sy, sx if sz is None else sz); return self

    def rot(self, yaw=0.0, pivot=(0, 0, 0)):
        """Turn about the vertical axis (degrees, anticlockwise seen from above)."""
        a = math.radians(yaw); c, s = math.cos(a), math.sin(a); p = np.array(pivot, float); v = self.V - p
        self.V = np.stack([v[:, 0] * c + v[:, 2] * s, v[:, 1], -v[:, 0] * s + v[:, 2] * c], 1) + p; return self

    def tilt(self, pitch=0.0, roll=0.0, pivot=(0, 0, 0)):
        """pitch = lean toward +z (degrees, about the x axis); roll = lean toward +x (about the z axis). Topple, swing, fall."""
        p = np.array(pivot, float); v = self.V - p
        if pitch:
            a = math.radians(pitch); c, s = math.cos(a), math.sin(a)
            v = np.stack([v[:, 0], v[:, 1] * c - v[:, 2] * s, v[:, 1] * s + v[:, 2] * c], 1)
        if roll:
            a = math.radians(-roll); c, s = math.cos(a), math.sin(a)
            v = np.stack([v[:, 0] * c - v[:, 1] * s, v[:, 0] * s + v[:, 1] * c, v[:, 2]], 1)
        self.V = v + p; return self

    def placed(self, x=0.0, y=0.0, z=0.0, yaw=0.0, pitch=0.0, roll=0.0, scale=1.0, pivot=(0, 0, 0)):
        """A moved copy for this frame (the original stays where it was): falling, rolling, swinging props."""
        m = self.copy()
        if scale != 1.0: m.scl(scale)
        if pitch or roll: m.tilt(pitch, roll, pivot)
        if yaw: m.rot(yaw, pivot)
        return m.move(x, y, z)

    def paint(self, color, face=None):
        """Recolour the whole mesh or one face (by name such as 'top', 'front', or by index)."""
        if face is None: self.colors = [color] * len(self.faces)
        else: self.colors[self.names.get(face, face) if isinstance(face, str) else face] = color
        return self

    def on(self, layer=None, shadow=None, bias=None, ink=None):
        if layer is not None: self.layer = layer
        if shadow is not None: self.shadow = shadow
        if bias is not None: self.bias = bias
        if ink is not None: self.ink = ink
        return self

    # ---- decals: details painted on one face in that face's own (u, v) coordinates, 0..1 across and up
    def _f(self, face):
        return self.names[face] if isinstance(face, str) else face

    def rect(self, face, u, v, w, h, color, ink=True, glow=False):
        """A flat rectangle on a face: window, door, panel, stripe, screen. (u, v) = lower-left corner, all in 0..1."""
        self.decals.append(("poly", self._f(face), [(u, v), (u + w, v), (u + w, v + h), (u, v + h)], color, ink, glow)); return self

    def shape(self, face, pts, color, ink=True, glow=False):
        self.decals.append(("poly", self._f(face), list(pts), color, ink, glow)); return self

    def lines(self, face, segs, color=None, lw=1.0):
        """Thin painted lines on a face: [(u0, v0, u1, v1), ...]. color None = a darker shade of the face."""
        self.decals.append(("line", self._f(face), list(segs), color, lw)); return self

    def planks(self, face, n=5, across=False, color=None):
        """Board seams. across=False -> seams run up the face; True -> they run along it."""
        return self.lines(face, [((i / n, 0, i / n, 1) if not across else (0, i / n, 1, i / n)) for i in range(1, n)], color)

    def bricks(self, face, rows=6, cols=5, color=None):
        segs = [(0, r / rows, 1, r / rows) for r in range(1, rows)]
        for r in range(rows):
            off = .5 / cols if r % 2 else 0
            segs += [(c / cols + off, r / rows, c / cols + off, (r + 1) / rows) for c in range(0 if off else 1, cols)]
        return self.lines(face, segs, color)

    def label(self, face, s, color="#1D1524", u=.08, v=.2, w=.84, h=.6, role="display", bold=False):
        """Text painted on a face (signs, shop names, banners). The box (u, v, w, h) is in face coordinates."""
        self.decals.append(("text", self._f(face), (u, v, w, h), str(s), color, role, bold)); return self


class Group:
    """Several meshes that are one thing (a house, a cart). Sorted against the rest of the world as one object."""

    def __init__(self, *parts, order="depth", bias=0.0, layer="obj"):
        self.parts = []
        for p in parts:
            self.parts += p.parts if isinstance(p, Group) else [p]
        self.order, self.bias, self.layer = order, bias, layer

    def _each(self, name, *a, **k):
        for p in self.parts: getattr(p, name)(*a, **k)
        return self

    def move(self, *a, **k): return self._each("move", *a, **k)
    def rot(self, *a, **k): return self._each("rot", *a, **k)
    def tilt(self, *a, **k): return self._each("tilt", *a, **k)
    def scl(self, *a, **k): return self._each("scl", *a, **k)
    def add(self, *parts):
        for p in parts: self.parts += p.parts if isinstance(p, Group) else [p]
        return self

    def on(self, layer=None, shadow=None, bias=None, ink=None):
        if layer is not None: self.layer = layer
        if bias is not None: self.bias = bias
        for p in self.parts: p.on(layer=layer, shadow=shadow, ink=ink)
        return self

    def copy(self):
        return Group(*[p.copy() for p in self.parts], order=self.order, bias=self.bias, layer=self.layer)

    def placed(self, x=0.0, y=0.0, z=0.0, yaw=0.0, pitch=0.0, roll=0.0, scale=1.0, pivot=(0, 0, 0)):
        return Group(*[p.placed(x, y, z, yaw, pitch, roll, scale, pivot) for p in self.parts], order=self.order, bias=self.bias, layer=self.layer)


class Sprite:
    """A flat drawing standing in the world, always facing the camera: characters, foliage, clouds, effects.
    fn(ctx, s, k): draw around (0, 0) = the world point, with s = pixels per metre and y pointing DOWN on screen
    (so 1.7 m up is y = -1.7 * s). k.c(colour) gives the colour as lit by the scene light and haze; k.t, k.depth, k.light."""

    def __init__(self, pos, fn, r=1.0, shadow=0.0, layer="obj", bias=0.0, lit=True, upright=True):
        self.pos, self.fn, self.r, self.shadow, self.layer, self.bias, self.lit, self.upright = tuple(pos), fn, r, shadow, layer, bias, lit, upright


class _K:
    """What a sprite's draw function is told about the frame."""

    def __init__(self, t, L, depth, lit, cam, s):
        self.t, self.light, self.depth, self.cam, self.s = t, L, depth, cam, s
        self._mul = L["spr"] if lit else (1, 1, 1); self._fog = C.rgb(L["fog"])
        self._k = (1 - math.exp(-max(depth, 0) * L["dens"])) if lit else 0.0
        self.ink = self.c(INK) if lit else C.rgb(INK)

    def c(self, col):
        r, g, b = C.rgb(col); m = self._mul; k = self._k; f = self._fog
        return (min(1, r * m[0]) * (1 - k) + f[0] * k, min(1, g * m[1]) * (1 - k) + f[1] * k, min(1, b * m[2]) * (1 - k) + f[2] * k)


# ------------------------------------------------------------------ primitive builders (base centred on the origin, sitting on y = 0)
def box(w=1.0, h=1.0, d=1.0, color="#cccccc", top=None, **kw):
    """A block w wide (x), h tall (y), d deep (z). Faces: front(+z) back right(+x) left top bottom."""
    x, z = w / 2, d / 2
    V = [(-x, 0, z), (x, 0, z), (x, h, z), (-x, h, z), (-x, 0, -z), (x, 0, -z), (x, h, -z), (-x, h, -z)]
    F = [(0, 1, 2, 3), (5, 4, 7, 6), (1, 5, 6, 2), (4, 0, 3, 7), (3, 2, 6, 7), (4, 5, 1, 0)]
    m = Mesh(V, F, color, names=dict(front=0, back=1, right=2, left=3, top=4, bottom=5), **kw)
    if top: m.paint(top, "top")
    return m


def slab(w, d, color="#cccccc", y=0.02, **kw):
    """A flat patch lying on the ground (road, rug, field, pond). Drawn with the ground, under everything else."""
    x, z = w / 2, d / 2; kw.setdefault("layer", "ground"); kw.setdefault("ink", False); kw.setdefault("shadow", False)
    return Mesh([(-x, y, z), (x, y, z), (x, y, -z), (-x, y, -z)], [(0, 1, 2, 3)], color, names=dict(top=0), **kw)


def panel(w, h, color="#cccccc", **kw):
    """A thin upright sheet facing +z, standing on the ground: wall, sign board, screen, banner, backdrop. Two-sided."""
    x = w / 2; kw.setdefault("double", True); kw.setdefault("shadow", False)
    return Mesh([(-x, 0, 0), (x, 0, 0), (x, h, 0), (-x, h, 0)], [(0, 1, 2, 3)], color, names=dict(front=0), **kw)


def cyl(r=0.5, h=1.0, color="#cccccc", n=12, r_top=None, top=None, **kw):
    """Cylinder; give r_top for a tapered post / cone frustum (r_top=0 -> cone). Faces: sides are 0..n-1, then 'top', 'bottom'."""
    rt = r if r_top is None else r_top; kw.setdefault("smooth", True); V, F = [], []
    for i in range(n):
        a = math.tau * i / n; V.append((r * math.sin(a), 0, r * math.cos(a)))
    if rt > 1e-6:
        for i in range(n):
            a = math.tau * i / n; V.append((rt * math.sin(a), h, rt * math.cos(a)))
        for i in range(n): F.append((i, (i + 1) % n, n + (i + 1) % n, n + i))
        F.append(tuple(range(n, 2 * n))); names = dict(top=n, bottom=n + 1)
    else:
        V.append((0, h, 0))
        for i in range(n): F.append((i, (i + 1) % n, n))
        names = dict(bottom=n)
    F.append(tuple(range(n - 1, -1, -1)))
    m = Mesh(V, F, color, names=names, **kw)
    if top and "top" in names: m.paint(top, "top")
    return m


def cone(r=0.5, h=1.0, color="#cccccc", n=12, **kw):
    return cyl(r, h, color, n, r_top=0, **kw)


def pyramid(w=1.0, h=1.0, color="#cccccc", n=4, **kw):
    """Hard-edged pyramid / low-poly mountain (n sides)."""
    kw.setdefault("smooth", False)
    return cyl(w / 2 / math.cos(math.pi / n), h, color, n, r_top=0, **kw).rot(180 / n)


def lathe(profile, color="#cccccc", n=14, colors=None, **kw):
    """Spin a side profile [(radius, height), ...] (bottom to top) around the vertical axis: jars, pots, bells, vases,
    bottles, towers, domes, lamps, wheels lying flat. colors = one colour per band if the bands differ."""
    kw.setdefault("smooth", True); P = list(profile); V, F, cols = [], [], []
    for r, y in P:
        for i in range(n):
            a = math.tau * i / n; V.append((max(r, 1e-4) * math.sin(a), y, max(r, 1e-4) * math.cos(a)))
    for j in range(len(P) - 1):
        for i in range(n):
            F.append((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i)); cols.append(colors[j] if colors else color)
    names = {}
    if P[-1][0] > 1e-3: names["top"] = len(F); F.append(tuple(range((len(P) - 1) * n, len(P) * n))); cols.append(colors[-1] if colors else color)
    if P[0][0] > 1e-3: names["bottom"] = len(F); F.append(tuple(range(n - 1, -1, -1))); cols.append(colors[0] if colors else color)
    return Mesh(V, F, colors=cols, names=names, **kw)


def ball(r=0.5, color="#cccccc", n=12, m=6, **kw):
    """A sphere sitting on the ground (centre at y = r)."""
    return lathe([(r * math.sin(math.pi * j / m), r - r * math.cos(math.pi * j / m)) for j in range(m + 1)], color, n, **kw)


def _area(P):
    return sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))


def prism(profile, depth=1.0, color="#cccccc", **kw):
    """Extrude a side shape [(x, y), ...] along z: gable roofs, ramps, wedges, arches, steps, awnings.
    Faces: 'front', 'back', then one face per profile edge (side0 = first edge, side1, ...), in anticlockwise order."""
    P = list(profile); n = len(P); z = depth / 2
    if _area(P) < 0: P = P[::-1]
    V = [(x, y, z) for x, y in P] + [(x, y, -z) for x, y in P]
    F = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    names = dict(front=0, back=1, **{f"side{i}": 2 + i for i in range(n)})
    return Mesh(V, F, color, names=names, **kw)


def extrude(outline, h=1.0, color="#cccccc", y=0.0, top=None, **kw):
    """Raise a ground outline [(x, z), ...] to height h: odd-shaped platforms, pools, cliffs, ship hulls, islands."""
    P = list(outline); n = len(P)
    if _area(P) > 0: P = P[::-1]
    V = [(x, y, z) for x, z in P] + [(x, y + h, z) for x, z in P]
    F = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n, 2 * n))]
    m = Mesh(V, F, color, names=dict(top=n), **kw)
    if top: m.paint(top, "top")
    return m


def gable(w, d, h, color="#B5533C", over=0.25, **kw):
    """A pitched roof w wide, d deep, h tall, with its ridge along z. Sits at y = 0: move it up to the wall top."""
    x = w / 2 + over
    return prism([(-x, 0), (x, 0), (0, h)], d + 2 * over, color, **kw)


# ------------------------------------------------------------------ small helpers
def _hull(pts):
    pts = sorted(set((round(x, 3), round(y, 3)) for x, y in pts))
    if len(pts) < 3: return pts
    def half(seq):
        out = []
        for p in seq:
            while len(out) >= 2 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]) <= 0: out.pop()
            out.append(p)
        return out
    lo, hi = half(pts), half(pts[::-1])
    return lo[:-1] + hi[:-1]


def _clip_near(P):
    """Clip a camera-space polygon against the near plane."""
    out = []; n = len(P)
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]; ia, ib = a[2] >= NEAR, b[2] >= NEAR
        if ia: out.append(a)
        if ia != ib:
            k = (NEAR - a[2]) / (b[2] - a[2]); out.append((a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, NEAR))
    return out


class _Batch:
    """All meshes of a list flattened into arrays so a frame is projected and shaded in a few numpy calls."""

    def __init__(self, items):
        self.items = items; Vs, off = [], 0
        idx, cnt, FB, Fm, flags, self.slices, E, self.edge_slices, self.decals = [], [], [], [], [], [], [], [], []
        for mi, m in enumerate(items):
            f0 = len(idx); e0 = len(E); V = m.V; Vs.append(V); emap = {}
            for fi, f in enumerate(m.faces):
                idx.append([off + i for i in f]); cnt.append(len(f)); FB.append(C.rgb(m.colors[fi])); Fm.append(mi)
                flags.append((m.unlit, m.double))
                for a, b in zip(f, f[1:] + f[:1]):
                    emap.setdefault((min(a, b), max(a, b)), []).append(f0 + fi)
            self.slices.append((f0, len(idx)))
            if m.ink:
                for (a, b), fs in emap.items(): E.append((off + a, off + b, fs[0], fs[1] if len(fs) > 1 else -1, mi))
            self.edge_slices.append((e0, len(E))); off += len(V)
        self.V = np.concatenate(Vs) if Vs else np.zeros((0, 3)); self.nF = len(idx)
        K = max(cnt) if cnt else 3
        self.IDX = np.array([f + [f[-1]] * (K - len(f)) for f in idx], int).reshape(-1, K); self.CNT = cnt
        self.FB = np.array(FB, float).reshape(-1, 3); self.Fm = np.array(Fm, int)
        self.unlit = np.array([f[0] for f in flags], bool); self.double = np.array([f[1] for f in flags], bool)
        P = self.V[self.IDX] if self.nF else np.zeros((0, K, 3))
        nrm = np.zeros((self.nF, 3))
        for k in range(K):                                              # Newell normal: fine for any planar polygon
            a, b = P[:, k], P[:, (k + 1) % K]
            nrm[:, 0] += (a[:, 1] - b[:, 1]) * (a[:, 2] + b[:, 2]); nrm[:, 1] += (a[:, 2] - b[:, 2]) * (a[:, 0] + b[:, 0]); nrm[:, 2] += (a[:, 0] - b[:, 0]) * (a[:, 1] + b[:, 1])
        ln = np.linalg.norm(nrm, axis=1, keepdims=True); self.FN = nrm / np.where(ln < 1e-12, 1, ln)
        w = (np.arange(K)[None, :] < np.array(cnt)[:, None]) if self.nF else np.zeros((0, K), bool)
        self.FC = (P * w[..., None]).sum(1) / np.maximum(w.sum(1, keepdims=True), 1) if self.nF else np.zeros((0, 3))
        if E:
            E = np.array(E, int); self.Ea, self.Eb, self.Ef0, self.Ef1 = E[:, 0], E[:, 1], E[:, 2], E[:, 3]
            sm = np.array([items[i].smooth for i in E[:, 4]], bool); both = self.Ef1 >= 0
            dot = np.where(both, (self.FN[self.Ef0] * self.FN[np.maximum(self.Ef1, 0)]).sum(1), -1)
            self.Ehard = np.where(sm, dot < .45, True); self.Eskip = both & (dot > .995)       # coplanar seam: no line
        else:
            self.Ea = self.Eb = self.Ef0 = self.Ef1 = np.zeros(0, int); self.Ehard = self.Eskip = np.zeros(0, bool)
        # decals -> world-space points appended after the mesh vertices
        dv = []; base = len(self.V)
        for mi, m in enumerate(items):
            f0 = self.slices[mi][0]
            for d in m.decals:
                f = m.faces[d[1]]; a, b, dd = m.V[f[0]], m.V[f[1]], m.V[f[-1]]; gf = f0 + d[1]
                P3 = lambda u, v: a + (b - a) * u + (dd - a) * v + self.FN[gf] * 0.012
                if d[0] == "poly":
                    i0 = base + len(dv); dv += [P3(u, v) for u, v in d[2]]
                    self.decals.append(("poly", gf, list(range(i0, base + len(dv))), C.rgb(d[3]), d[4], d[5]))
                elif d[0] == "line":
                    i0 = base + len(dv)
                    for u0, v0, u1, v1 in d[2]: dv += [P3(u0, v0), P3(u1, v1)]
                    self.decals.append(("line", gf, list(range(i0, base + len(dv))), None if d[3] is None else C.rgb(d[3]), d[4]))
                else:
                    u, v, w_, h_ = d[2]; i0 = base + len(dv); dv += [P3(u, v), P3(u + w_, v), P3(u, v + h_)]
                    self.decals.append(("text", gf, [i0, i0 + 1, i0 + 2], d[3], C.rgb(d[4]), d[5], d[6]))
        if dv: self.V = np.concatenate([self.V, np.array(dv)])
        self.by_face = {}
        for d in self.decals: self.by_face.setdefault(d[1], []).append(d)
        self._shadow_cache = {}

    def shadows(self, ldir):
        """Ground-shadow outlines (convex hulls) per mesh for a light direction; cached."""
        key = tuple(np.round(ldir, 2))
        if key not in self._shadow_cache:
            out = []; ly = max(ldir[1], .38); off = 0
            for m in self.items:
                if m.shadow and m.layer == "obj" and len(m.V) and m.V[:, 1].max() > .12:
                    V = m.V; g = [(x - ldir[0] / ly * y, z - ldir[2] / ly * y) for x, y, z in V]
                    out.append(_hull(g))
                else: out.append(None)
            self._shadow_cache[key] = out
        return self._shadow_cache[key]


def _flat(drawables):
    """-> (list of meshes, list of (kind, obj, [mesh indices]))."""
    meshes, units = [], []
    for d in drawables:
        if isinstance(d, Mesh): units.append(("mesh", d, [len(meshes)])); meshes.append(d)
        elif isinstance(d, Group):
            ids = list(range(len(meshes), len(meshes) + len(d.parts))); meshes += d.parts; units.append(("group", d, ids))
        elif isinstance(d, Sprite): units.append(("sprite", d, []))
        elif d is None: continue
        else: raise TypeError(f"cannot draw {type(d).__name__}: add Mesh, Group or Sprite objects")
    return meshes, units


# ------------------------------------------------------------------ the stage
class Stage:
    """One place. Build it once at the top of the film file and reuse it in every shot set there."""

    def __init__(self, ground="#6FBF4A", ground2=None, tile=4.0, reach=56.0, light="day", seed=1, floor=False, sky=True,
                 void="#241C2A", ground_y=0.0, mesh_shadows=True):
        """ground: main colour; ground2: second colour for the patchwork (None = a near shade); tile: patch size in metres;
        floor=True draws a clean checker (indoor floors); sky=False for interiors: what shows past the walls is `void`.
        ground_y: drop the ground below the acting level (a sea under a deck); mesh_shadows=False keeps only the soft
        shadows under characters."""
        self.light, self.items, self.anim, self.sky, self._batch = light, [], [], sky, None
        self.void, self.mesh_shadows, self.marks, self.name = void, mesh_shadows, {}, "stage"
        self.ground = ground; self.reach = reach; self._ground_meshes = []
        if ground:
            g2 = ground2 or C.shade(ground, -.07); n = int(reach / tile); V, F, cols = [], [], []; r = C.rng(seed)
            for i in range(-n, n):
                for j in range(-n, n):
                    x0, z0 = i * tile, j * tile; i0 = len(V)
                    V += [(x0, ground_y, z0 + tile), (x0 + tile, ground_y, z0 + tile), (x0 + tile, ground_y, z0), (x0, ground_y, z0)]; F.append((i0, i0 + 1, i0 + 2, i0 + 3))
                    if floor: cols.append(ground if (i + j) % 2 == 0 else g2)
                    else:
                        q = r.random(); cols.append(C.mix(ground, g2, 0 if q < .5 else (1 if q < .8 else .5)))
            self._ground_meshes = [Mesh(V, F, colors=cols, ink=False, layer="ground", shadow=False)]

    # ---- building
    def add(self, *things):
        """Add props (Mesh / Group / Sprite). Returns the last one so it can be kept in a variable."""
        for t in things:
            if isinstance(t, (list, tuple)): self.add(*t)
            elif t is not None: self.items.append(t)
        self._batch = None
        return things[-1] if things else None

    def animate(self, fn):
        """fn(t) -> list of Mesh / Group / Sprite that move by themselves in this place (water, flags, smoke, a mill)."""
        self.anim.append(fn); return fn

    # ---- drawing
    def _static(self):
        if self._batch is None:
            meshes, units = _flat(self._ground_meshes + self.items); self._batch = (_Batch(meshes), units)
        return self._batch

    def draw(self, ctx, cam, t=0.0, light=None, add=(), focus=None, blur=0, far=None):
        """Draw this place from a camera. add = this frame's actors, moving props and effects.
        blur 0..3 = depth of field: everything farther than `far` metres (default focus x 1.7 + 1.5) goes soft, the rest stays
        sharp. Use blur=1-2 on close-ups and medium shots, 0 on wides. Returns the camera (cam.px(point) for 2D overlays)."""
        if isinstance(cam, Rig): cam = cam.at(t)
        L = globals()["light"](light or self.light); W, H = C.W, C.H
        sb, s_units = self._static(); dyn = list(add)
        for fn in self.anim: dyn += list(fn(t) or [])
        d_meshes, d_units = _flat(dyn); db = _Batch(d_meshes) if d_meshes else None
        az, el = math.radians(L["az"]), math.radians(L["el"])
        ldir = np.array([math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)])
        frames = [self._frame(b, cam, L, ldir) for b in (sb, db) if b is not None and b.nF]
        entries = []                                                     # (layer, depth, order, kind, obj, mesh ids, (batch, frame))
        fi = 0; order = 0
        for b, units in [(sb, s_units)] + ([(db, d_units)] if d_units else []):
            fr = None
            if b is not None and b.nF: fr = frames[fi]; fi += 1
            for kind, obj, ids in units:
                order += 1
                if kind == "sprite":
                    c = cam.cam(obj.pos); depth = float(c[2])
                    if depth < NEAR: continue
                    entries.append((obj.layer, depth + obj.bias, order, kind, obj, None, None))
                else:
                    if kind == "mesh": lay, bias = obj.layer, obj.bias
                    else: lay, bias = obj.layer, obj.bias
                    f0, f1 = b.slices[ids[0]][0], b.slices[ids[-1]][1]
                    if f1 <= f0: continue
                    depth = float(fr["FD"][f0:f1].mean()) if lay != "ground" else 0.0
                    entries.append((lay, depth + bias, order, kind, obj, ids, (b, fr)))
        ground = [e for e in entries if e[0] == "ground"]
        back = sorted((e for e in entries if e[0] == "back"), key=lambda e: -e[1])
        objs = sorted((e for e in entries if e[0] not in ("ground", "back", "over")), key=lambda e: -e[1])
        over = [e for e in entries if e[0] == "over"]

        def base(c):
            if self.sky: self._sky(c, cam, t, L)
            else:
                C.src(c, self.void); c.paint()
            for e in ground: self._draw_unit(c, e, cam, L, t)
            if self.ground and L["haze"] > 0: self._haze(c, cam, L)
            self._shadows(c, cam, L, ldir, [(sb, s_units)] + ([(db, d_units)] if db else []), entries)
            for e in back: self._draw_unit(c, e, cam, L, t)

        if blur and focus:
            cut = far if far is not None else focus * 1.7 + 1.5
            soft = [e for e in objs if e[1] > cut]; sharp = [e for e in objs if e[1] <= cut]
            k = 2 ** int(C.clamp(blur, 1, 3)); s, c = C.layer(W // k + 2, H // k + 2, alpha=False); c.scale(1 / k, 1 / k)
            base(c)
            for e in soft: self._draw_unit(c, e, cam, L, t)
            if k > 2:
                s2, c2 = C.layer(W // 2 + 2, H // 2 + 2, alpha=False); c2.scale(k / 2, k / 2); c2.set_source_surface(s, 0, 0)
                c2.get_source().set_filter(cairo.FILTER_BILINEAR); c2.paint(); s, k = s2, 2
            ctx.save(); ctx.scale(k, k); ctx.set_source_surface(s, 0, 0); ctx.get_source().set_filter(cairo.FILTER_BILINEAR); ctx.paint(); ctx.restore()
            for e in sharp: self._draw_unit(ctx, e, cam, L, t)
        else:
            base(ctx)
            for e in objs: self._draw_unit(ctx, e, cam, L, t)
        for e in over: self._draw_unit(ctx, e, cam, L, t)
        return cam

    # ---- per-frame arrays for a batch
    def _frame(self, b, cam, L, ldir):
        Cc = (b.V - cam.pos) @ cam.R.T; Z = Cc[:, 2]; zc = np.maximum(Z, NEAR)
        SX = C.W / 2 + Cc[:, 0] / zc * cam.F; SY = C.H / 2 - Cc[:, 1] / zc * cam.F
        facing = ((cam.pos - b.FC) * b.FN).sum(1); FV = (facing > 1e-6) | b.double
        FD = (b.FC - cam.pos) @ cam.fwd
        ndl = b.FN @ ldir; ndl = np.where(b.double & (facing < 0), -ndl, ndl)
        lit, mid, sh = (np.array(L[k]) for k in ("lit", "mid", "sh"))
        mul = np.where((ndl > .32)[:, None], lit, np.where((ndl > -.12)[:, None], mid, sh))
        col = np.where(b.unlit[:, None], b.FB, np.minimum(b.FB * mul, 1.0))
        k = (1 - np.exp(-np.maximum(FD, 0) * L["dens"]))[:, None]
        col = col * (1 - k) + _rgb(L["fog"]) * k
        K = b.IDX.shape[1]; PZ = Z[b.IDX]; PX = SX[b.IDX]; PY = SY[b.IDX]
        on = FV & (PZ.max(1) > NEAR) & (PX.max(1) > -8) & (PX.min(1) < C.W + 8) & (PY.max(1) > -8) & (PY.min(1) < C.H + 8)
        return dict(SX=SX.tolist(), SY=SY.tolist(), Z=Z, Zl=Z.tolist(), FV=FV, FD=FD, col=col.tolist(), on=on, clip=(PZ.min(1) < NEAR), Cc=Cc)

    def _draw_unit(self, ctx, e, cam, L, t):
        lay, depth, _, kind, obj, ids, bf = e
        if kind == "sprite": return self._draw_sprite(ctx, obj, cam, L, t)
        b, fr = bf
        if kind == "group" and len(ids) > 1 and obj.order == "depth":
            ids = sorted(ids, key=lambda i: -float(fr["FD"][b.slices[i][0]:b.slices[i][1]].mean()) if b.slices[i][1] > b.slices[i][0] else 0)
        for mi in ids: self._draw_mesh(ctx, b, fr, mi, cam, L, lay)

    def _draw_mesh(self, ctx, b, fr, mi, cam, L, lay):
        f0, f1 = b.slices[mi]
        if f1 <= f0: return
        on = fr["on"][f0:f1]
        if not on.any(): return
        vis = np.nonzero(on)[0] + f0
        if lay != "ground" and len(vis) > 1: vis = vis[np.argsort(-fr["FD"][vis])]
        SX, SY, col, clip, IDX, CNT = fr["SX"], fr["SY"], fr["col"], fr["clip"], b.IDX, b.CNT
        U = C.U; W2, H2, F = C.W / 2, C.H / 2, cam.F
        for f in vis.tolist():
            ids = IDX[f, :CNT[f]].tolist()
            if clip[f]:
                P = _clip_near([tuple(fr["Cc"][i]) for i in ids])
                if len(P) < 3: continue
                pts = [(W2 + x / z * F, H2 - y / z * F) for x, y, z in P]
            else:
                pts = [(SX[i], SY[i]) for i in ids]
            ctx.move_to(*pts[0])
            for p in pts[1:]: ctx.line_to(*p)
            ctx.close_path(); r, g, bb = col[f]; ctx.set_source_rgb(r, g, bb)
            ctx.fill_preserve(); ctx.set_line_width(max(.6, U)); ctx.stroke()          # the hairline closes seams between faces
            if f in b.by_face and not clip[f]: self._decals(ctx, b, fr, f, cam, L)
        m = b.items[mi]
        if not m.ink: return
        e0, e1 = b.edge_slices[mi]
        if e1 <= e0: return
        FV = fr["FV"]; a = FV[b.Ef0[e0:e1]]; f1_ = b.Ef1[e0:e1]; bvis = np.where(f1_ >= 0, FV[np.maximum(f1_, 0)], False)
        draw = np.where(b.Ehard[e0:e1], a | bvis, a ^ bvis) & ~b.Eskip[e0:e1]
        if not draw.any(): return
        Zl = fr["Zl"]; Ea = b.Ea[e0:e1][draw].tolist(); Eb = b.Eb[e0:e1][draw].tolist(); n = 0
        depth = max(.3, float(fr["FD"][f0:f1].mean()))
        for i, j in zip(Ea, Eb):
            za, zb = Zl[i], Zl[j]
            if za < NEAR or zb < NEAR: continue
            ctx.move_to(SX[i], SY[i]); ctx.line_to(SX[j], SY[j]); n += 1
        if n:
            lw = U * C.clamp(26 / depth, 1.1, 5.0) * L["ink"]; k = 1 - math.exp(-depth * L["dens"] * 1.6)
            r, g, bb = C.mix(INK, L["fog"], min(.8, k)); ctx.set_source_rgba(r, g, bb, 1.0)
            ctx.set_line_width(lw); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
        else: ctx.new_path()

    def _decals(self, ctx, b, fr, f, cam, L):
        SX, SY, Zl = fr["SX"], fr["SY"], fr["Zl"]; depth = max(.3, float(fr["FD"][f])); U = C.U
        fogk = 1 - math.exp(-depth * L["dens"]); base = fr["col"][f]; fog = C.rgb(L["fog"])
        shade = [base[i] / max(1e-6, b.FB[f][i]) if b.FB[f][i] > .02 else 1 for i in range(3)]      # how the face was lit
        def lit(c):
            return tuple(min(1, c[i] * min(shade[i], 1.25)) for i in range(3))
        for d in b.by_face[f]:
            ids = d[2]
            if min(Zl[i] for i in ids) < NEAR: continue
            if d[0] == "poly":
                glow = d[5] and L["lamps"]
                c = (1.0, .86, .45) if glow else lit(d[3]); c = C.mix(c, fog, fogk * (.4 if glow else 1))
                ctx.move_to(SX[ids[0]], SY[ids[0]])
                for i in ids[1:]: ctx.line_to(SX[i], SY[i])
                ctx.close_path(); ctx.set_source_rgb(*c)
                if d[4] and depth < 60:
                    ctx.fill_preserve(); ctx.set_source_rgba(*C.mix(INK, fog, min(.8, fogk * 1.6)), 1); ctx.set_line_width(U * C.clamp(18 / depth, .9, 3.4)); ctx.stroke()
                else: ctx.fill()
            elif d[0] == "line":
                if depth > 55: continue
                c = d[3] if d[3] is not None else tuple(x * .78 for x in base)
                for q in range(0, len(ids), 2):
                    ctx.move_to(SX[ids[q]], SY[ids[q]]); ctx.line_to(SX[ids[q + 1]], SY[ids[q + 1]])
                ctx.set_source_rgba(*c, C.clamp(1.6 - depth / 34)); ctx.set_line_width(U * C.clamp(14 / depth, .8, 2.6) * d[4])
                ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.stroke()
            else:
                o, ux, vy = ids; ox, oy = SX[o], SY[o]; ax, ay = SX[ux] - ox, SY[ux] - oy; bx, by = SX[vy] - ox, SY[vy] - oy
                if abs(ax * by - ay * bx) < 4: continue
                s = d[3]; ctx.save()
                ctx.transform(cairo.Matrix(ax, ay, -bx, -by, ox + bx, oy + by))          # unit box: x across, y down
                C.font(ctx, d[5], 1.0, d[6]); ext = ctx.text_extents(s)
                if ext.width > 1e-6 and ext.height > 1e-6:
                    asp = math.hypot(ax, ay) / max(1e-6, math.hypot(bx, by))                # box aspect on screen
                    k = min(1 / ext.width, 1 / (asp * ext.height)) * .96
                    ctx.translate(.5, .5); ctx.scale(k, k * asp)
                    ctx.move_to(-ext.width / 2 - ext.x_bearing, -ext.height / 2 - ext.y_bearing)
                    ctx.set_source_rgb(*C.mix(lit(d[4]), fog, fogk)); ctx.show_text(s)
                ctx.restore(); ctx.new_path()

    def _draw_sprite(self, ctx, sp, cam, L, t):
        x, y, z = cam.px(sp.pos)
        if z < 0.45: return                                              # touching the lens: it would fill the frame
        s = cam.F / z; r = sp.r * s
        if x + r < 0 or x - r > C.W or y + r * .4 < 0 or y - r * 2.6 > C.H: return
        ctx.save(); ctx.translate(x, y)
        if sp.upright and cam.roll: ctx.rotate(math.radians(cam.roll))
        sp.fn(ctx, s, _K(t, L, z, sp.lit, cam, s)); ctx.restore(); ctx.new_path()

    def _shadows(self, ctx, cam, L, ldir, batches, entries):
        a = L["shadow"]
        if a <= 0: return
        polys = []; ly = max(ldir[1], .38); W2, H2, F = C.W / 2, C.H / 2, cam.F
        def proj(g):
            P = cam.cam([(x, .035, z) for x, z in g])
            if (P[:, 2] < NEAR).any():
                P = np.array(_clip_near([tuple(p) for p in P]))
                if len(P) < 3: return None
            if P[:, 2].min() > 120: return None
            return [(W2 + px / pz * F, H2 - py / pz * F) for px, py, pz in P]
        for b, units in batches:
            if b is None or not self.mesh_shadows: continue
            for g in b.shadows(ldir):
                if g and len(g) >= 3:
                    p = proj(g)
                    if p: polys.append(p)
        for e in entries:
            if e[3] == "sprite" and e[4].shadow > 0:
                sp = e[4]; r = sp.shadow; x, y0, z = sp.pos; k = min(2.2, ldir[1] and (1 / ly - 1) * .9)
                dx, dz = -ldir[0], -ldir[2]; n = math.hypot(dx, dz) or 1; dx, dz = dx / n, dz / n
                cx, cz = x + dx * r * k * .9, z + dz * r * k * .9
                g = [(cx + math.cos(q) * r * (1 + k * abs(dx)) , cz + math.sin(q) * r * (1 + k * abs(dz))) for q in (math.tau * i / 14 for i in range(14))]
                p = proj(g)
                if p: polys.append(p)
        if not polys: return
        for p in polys:
            # consistent winding so overlapping shadows merge into one tone instead of stacking darker
            area = sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
            if area < 0: p = p[::-1]
            ctx.move_to(*p[0])
            for q in p[1:]: ctx.line_to(*q)
            ctx.close_path()
        ctx.set_fill_rule(cairo.FILL_RULE_WINDING); r, g, bb = C.mix("#101030", L["fog"], .15); ctx.set_source_rgba(r, g, bb, a); ctx.fill()

    def _sky(self, ctx, cam, t, L):
        """Sky gradient, stars, sun or moon and the far ground, drawn in a frame that turns with the camera roll."""
        W, H = C.W, C.H; F = cam.F; top, mid, hor = L["sky"]; big = 3 * max(W, H)
        hy = F * math.tan(math.asin(C.clamp(float(cam.fwd[1]), -.999, .999)))            # horizon, relative to screen centre
        ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(math.radians(cam.roll))
        ctx.set_source(C.lin(0, hy - 1.25 * F, 0, hy + 2, [(0, top), (.55, mid), (1, hor)])); ctx.rectangle(-big, -big, 2 * big, 2 * big); ctx.fill()
        ctx.restore()
        if L["stars"] > 0:
            for i in range(110):
                az, el = C.hash1(i, 3) * math.tau, C.hash1(i, 7) ** 1.4 * 1.3 + .03
                c = cam.R @ np.array((math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)))
                if c[2] <= .05: continue
                x, y = W / 2 + c[0] / c[2] * F, H / 2 - c[1] / c[2] * F
                if 0 <= x <= W and 0 <= y <= H:
                    tw = .6 + .4 * math.sin(t * (1.5 + C.hash1(i, 11) * 3) + i); r = C.U * (1.2 + 2.2 * C.hash1(i, 13))
                    C.ell(ctx, x, y, r, r); C.fill(ctx, "#FFFFFF", L["stars"] * tw * .9)
        if L["disc"]:
            az, el = math.radians(L["az"]), math.radians(max(L["el"], 30 if L["moon"] else 6))
            c = cam.R @ np.array([math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)])
            if c[2] > .05:
                x, y = W / 2 + c[0] / c[2] * F, H / 2 - c[1] / c[2] * F; r = F * (.035 if L["moon"] else .05)
                if -6 * r < x < W + 6 * r and -6 * r < y < H + 6 * r:
                    C.glow(ctx, x, y, r * (4 if L["moon"] else 6), L["disc"], .35 if L["moon"] else .55)
                    C.ell(ctx, x, y, r, r); C.fill(ctx, L["disc"])
                    if L["moon"]:
                        for dx, dy, rr in ((-.3, -.2, .2), (.25, .3, .14), (.1, -.4, .1)):
                            C.ell(ctx, x + dx * r, y + dy * r, rr * r, rr * r); C.fill(ctx, "#C9D2F0", .7)
        if self.ground:                                                                  # far ground out to the horizon
            g = np.minimum(_rgb(self.ground) * np.array(L["mid"]), 1); k = 1 - math.exp(-self.reach * 1.5 * L["dens"])
            ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(math.radians(cam.roll))
            ctx.set_source_rgb(*(g * (1 - k) + _rgb(L["fog"]) * k)); ctx.rectangle(-big, hy, 2 * big, 2 * big); ctx.fill(); ctx.restore()

    def _haze(self, ctx, cam, L):
        """A band of haze sitting on the horizon: hides the edge of the patchwork and gives the world depth."""
        F = cam.F; hy = F * math.tan(math.asin(C.clamp(float(cam.fwd[1]), -.999, .999))); band = F * .085; big = 3 * max(C.W, C.H)
        ctx.save(); ctx.translate(C.W / 2, C.H / 2); ctx.rotate(math.radians(cam.roll))
        ctx.set_source(C.lin(0, hy - 2, 0, hy + band, [(0, L["fog"], L["haze"]), (1, L["fog"], 0)]))
        ctx.rectangle(-big, hy - 2, 2 * big, band + 2); ctx.fill(); ctx.restore()
