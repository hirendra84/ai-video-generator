"""Toonkit sets: ready-built places. Each returns a Stage with props already in it and `stage.marks` naming useful spots.

Rules every set follows, so cameras and actors work the same everywhere:
  - the acting area is around the origin: actors stand within about 3 m of (0, 0); it is kept clear of props;
  - the default camera looks from +z toward -z (yaw 0), so the "back" of a set is at negative z;
  - roads, rivers and tracks run along z, so they lead the eye into the tall frame;
  - there is something to see in every direction, so the camera can orbit.
Add the story's own props on top:  st = sets.village(); st.add(at(P.cart(load="#E3C25A"), 2.5, -1))
"""
import math

from . import core as C
from . import props as P
from .props import at
from .world import Stage, Group, box, slab, panel, cyl, cone, lathe, prism, extrude, pyramid, ball


def _far(st, seed=1, mountains=4, hills=7, clouds=7, hill_color="#5FAE4A", mount_color="#8792AD", snow="#F4F8FF", ring=True):
    r = C.rng(seed)
    for i in range(mountains):
        a = math.radians(-70 + i * 140 / max(1, mountains - 1) + r.uniform(-8, 8)); d = r.uniform(170, 230)
        st.add(at(P.mountain(r.uniform(60, 100), r.uniform(28, 46), C.shade(mount_color, r.uniform(-.06, .06)), snow, seed=i + seed), math.sin(a) * d, -math.cos(a) * d))
    for i in range(hills):
        a = (i / hills) * math.tau + r.uniform(-.2, .2) if ring else math.radians(-80 + i * 160 / max(1, hills - 1)); d = r.uniform(62, 95)
        st.add(at(P.hill(r.uniform(16, 30), r.uniform(4, 9), C.shade(hill_color, r.uniform(-.1, .04))), math.sin(a) * d, -math.cos(a) * d))
    if clouds: st.add(P.clouds(clouds, seed)); st.add(P.clouds(max(2, clouds // 2), seed + 9, z=150))
    return st


def _scatter(st, fn, n, seed, rmin=6.0, rmax=40.0, keep=lambda x, z: True):
    r = C.rng(seed); k = 0; tries = 0
    while k < n and tries < n * 30:
        tries += 1; a = r.uniform(0, math.tau); d = r.uniform(rmin, rmax); x, z = math.sin(a) * d, -math.cos(a) * d
        if keep(x, z): st.add(at(fn(r, k), x, z, r.uniform(0, 360))); k += 1


# ------------------------------------------------------------------ outdoors
def village(light="day", seed=1, ground="#73C04E", wall="#F0E2C0", snow=False, houses=9):
    """A village lane: dirt road along z, houses and trees on both sides, a well, fences, hills and mountains behind.
    marks: center, left, right, door (a house door at the left), well, far (down the road)."""
    if snow: ground = "#EEF4FA"
    st = Stage(ground=ground, ground2=C.shade(ground, -.06), light="snow" if snow and light == "day" else light, seed=seed); st.name = "village"
    r = C.rng(seed); st.add(P.road(140, 4.6, "#D0BA8E" if not snow else "#DCE6F0", line=None))
    roofs = ["#B5533C", "#8E4B3A", "#C9743C", "#6F7FA8"]; walls = [wall, C.shade(wall, -.08), "#E6C9A0", "#D9E3E8"]
    for i in range(houses):
        side = -1 if i % 2 == 0 else 1; z = 5 - (i // 2) * 9.5 - r.uniform(0, 2); x = side * r.uniform(6.6, 8.2)
        h = P.house(r.uniform(4.2, 5.2), 4, r.uniform(2.8, 3.3), r.choice(walls), "#F4F8FF" if snow else r.choice(roofs), chimney=i % 3 == 0, storeys=1 + (i % 4 == 3))
        st.add(at(h, x, z, -90 * side))
    for i in range(10):
        side = -1 if i % 2 else 1; z = 9 - i * 5.2 + r.uniform(-1, 1)
        st.add(at(P.tree(r.uniform(4.5, 6.5), "pine" if snow or i % 4 == 0 else "round", "#3F9B45" if not snow else "#3E7C5A", seed=i + seed), side * r.uniform(11.5, 15), z))
    st.add(at(P.well(), 3.6, -3.2), at(P.fence(6, 1.0), -3.4, -9, 90), at(P.fence(6, 1.0), 3.4, -15, 90), at(P.cart(), -3.6, 2.5, 20), at(P.barrel(), 3.4, 1.2), at(P.crate(.7), 3.9, 2.0, 20))
    if not snow:
        for i in range(14): st.add(at(P.grass(seed=i), r.choice([-1, 1]) * r.uniform(2.6, 5.0), r.uniform(-14, 7)))
        for i in range(5): st.add(at(P.flowers(seed=i, color=r.choice(["#FF6FA5", "#FFD23F", "#FFFFFF"])), r.choice([-1, 1]) * r.uniform(2.8, 4.6), r.uniform(-12, 6)))
    _scatter(st, lambda rr, k: P.tree(rr.uniform(4, 7), "pine" if snow else rr.choice(["round", "round", "pine"]), seed=k), 16, seed + 3, 24, 52, lambda x, z: abs(x) > 12)
    _far(st, seed, hill_color=C.shade(ground, -.1), snow="#F4F8FF")
    st.marks = dict(center=(0, 0), left=(-1.6, 0), right=(1.6, 0), door=(-4.2, 5), well=(2.4, -2.6), far=(0, -22))
    return st


def town(light="day", seed=1, names=("CAFE", "BANK", "BOOKS", "MART", "HOTEL", "TOYS")):
    """A modern street: road with lane marks along z, pavements, shops with name boards, lamp posts, a parked car, taller
    blocks behind. marks: center (on the road), left / right (pavements), shop, far."""
    st = Stage(ground="#A9ADB5", ground2="#A2A6AE", light=light, seed=seed, tile=3); st.name = "town"; r = C.rng(seed)
    st.add(P.road(160, 6.4, "#55585F", edge="#E9E6DC"), slab(3.2, 160, "#C9C6BC").move(-5.0, 0, 0), slab(3.2, 160, "#C9C6BC").move(5.0, 0, 0))
    aw = ["#D9382E", "#2E86DE", "#2F9E8F", "#E8822E", "#8E6FB5", "#C9A227"]; wl = ["#EBD9B0", "#E8C7B0", "#D5E3EA", "#F0E6C8", "#E3D0E8"]
    for i in range(10):
        side = -1 if i % 2 == 0 else 1; z = 6 - (i // 2) * 6.2
        st.add(at(P.shop(5.4, 4, r.uniform(3.2, 3.8), wl[i % 5], aw[i % 6], names[i % len(names)]), side * 8.7, z, -90 * side))
        st.add(at(P.building(6, 6, r.uniform(9, 20), r.choice(["#9AA7B8", "#B8A99A", "#8FA6A0", "#A99AB8"])), side * 15.5, z - 1))
    for i in range(5):
        st.add(at(P.lamp_post(), -3.7, 4 - i * 9, 0), at(P.lamp_post(), 3.7, 0 - i * 9, 180))
    st.add(at(P.car("#2E86DE"), 2.2, -9, 90), at(P.car(kind="taxi"), -2.2, -20, -90), at(P.tree(4.5, seed=2), -5.4, -3), at(P.tree(4.5, seed=5), 5.4, -12))
    for i in range(6): st.add(at(P.building(9, 9, r.uniform(18, 40), r.choice(["#8B97AA", "#9C8FA6", "#7F97A0"]), cols=5), r.choice([-1, 1]) * r.uniform(24, 60), -r.uniform(40, 120)))
    st.add(P.clouds(6, seed)); st.marks = dict(center=(0, 0), left=(-4.6, 0), right=(4.6, 0), shop=(-5.4, 6), far=(0, -25))
    return st


def field(light="day", seed=1, ground="#7CC653", crop="#E3C25A", tree=True):
    """Open countryside: a road along z through flat fields, one big tree, fences, crop patches, a far hut, mountains.
    marks: center (on the road), verge (grass beside it), tree, far."""
    st = Stage(ground=ground, light=light, seed=seed); st.name = "field"; r = C.rng(seed)
    st.add(P.road(200, 5, "#6A6D74", dashed=True))
    for i in range(8): st.add(slab(r.uniform(10, 18), r.uniform(8, 14), r.choice([crop, C.shade(ground, -.14), "#9BD06A", C.shade(crop, -.1)])).move(r.choice([-1, 1]) * r.uniform(12, 30), 0, -r.uniform(-6, 50)))
    st.add(at(P.fence(60, .9, gap=2.4), -3.4, -18, 90), at(P.fence(60, .9, gap=2.4), 3.4, -18, 90))
    if tree: st.add(at(P.tree(7.5, seed=seed), -5.8, -4))
    st.add(at(P.hut(), 14, -26), at(P.haystack(), 9, -6), at(P.haystack(.8, 1.1), 10.6, -5), at(P.sign("5 KM", 1.4, .6, 1.3), 3.9, 2.5, -10))
    for i in range(22): st.add(at(P.grass(seed=i, h=.4), r.choice([-1, 1]) * r.uniform(2.8, 7), r.uniform(-20, 8)))
    _scatter(st, lambda rr, k: P.tree(rr.uniform(4, 6.5), seed=k), 9, seed + 2, 30, 55, lambda x, z: abs(x) > 9)
    _far(st, seed, hill_color=C.shade(ground, -.1))
    st.marks = dict(center=(0, 0), verge=(-3.6, 0), tree=(-4.6, -3), far=(0, -30))
    return st


def desert(light="day", seed=1, road=False, ruins=False):
    """Sand to the horizon: dunes, cacti, rocks, mesas. road=True adds a highway, ruins=True some broken pillars.
    marks: center, rock, far."""
    st = Stage(ground="#E8C27A", ground2="#E2B96E", light=light, seed=seed); st.name = "desert"; r = C.rng(seed)
    if road: st.add(P.road(200, 5, "#5E5A58"))
    for i in range(9): st.add(at(P.hill(r.uniform(10, 22), r.uniform(2.5, 6), r.choice(["#E3B969", "#DDB060", "#EBC987"])), r.choice([-1, 1]) * r.uniform(14, 50), -r.uniform(-10, 60)))
    for i in range(4): st.add(at(P.cliff(r.uniform(10, 20), r.uniform(8, 16), r.uniform(8, 14)), r.choice([-1, 1]) * r.uniform(30, 70), -r.uniform(50, 110), r.uniform(0, 40)))
    _scatter(st, lambda rr, k: P.cactus(rr.uniform(1.6, 2.8)), 9, seed, 6, 30, lambda x, z: abs(x) > 3.5)
    _scatter(st, lambda rr, k: P.rock(rr.uniform(.3, 1.0), "#B88F5E", k), 14, seed + 4, 4, 30, lambda x, z: abs(x) > 2.8)
    if ruins:
        for i, (x, z, h) in enumerate([(-4, -5, 4), (-2.6, -6.5, 2.2), (4.2, -5.5, 3.2), (5.6, -4, 1.2)]): st.add(at(P.pillar(h, .38, "#D9C9A0"), x, z))
    _far(st, seed, mountains=3, hills=0, clouds=3, mount_color="#C98F62", snow=None)
    st.marks = dict(center=(0, 0), rock=(3.2, -1), far=(0, -30))
    return st


def forest(light="day", seed=1, ground="#4E9E44", clearing=4.5):
    """A clearing in thick woods with a path along z, mushrooms, rocks, logs. marks: center, stump, path_far."""
    st = Stage(ground=ground, ground2=C.shade(ground, -.1), light=light, seed=seed); st.name = "forest"; r = C.rng(seed)
    st.add(P.path([(0.5, 12), (-.6, 5), (.4, 0), (-.5, -7), (1, -16), (-.5, -30)], 1.8, "#B59A6E"))
    _scatter(st, lambda rr, k: P.tree(rr.uniform(6, 10), rr.choice(["round", "pine", "round"]), rr.choice(["#3F9B45", "#2F8A3F", "#4FA83F"]), seed=k), 60, seed, clearing + 1.5, 46, lambda x, z: abs(x) > 1.8 or z > 14)
    _scatter(st, lambda rr, k: P.bush(rr.uniform(.5, .9), seed=k), 16, seed + 1, clearing, 18, lambda x, z: abs(x) > 1.8)
    _scatter(st, lambda rr, k: P.rock(rr.uniform(.3, .8), seed=k), 8, seed + 2, 3.5, 16, lambda x, z: abs(x) > 1.6)
    for i in range(7):
        x, z = r.choice([-1, 1]) * r.uniform(1.8, 4.4), r.uniform(-6, 4)
        st.add(Group(cyl(.05, .16, "#F4F0E6", n=5), cone(.16, .14, "#D9382E", n=7).move(0, .14, 0), order="fixed").move(x, 0, z))
    st.add(cyl(.42, .45, "#8A5A3C", n=9, top="#D9B98A").move(2.6, 0, -1.2), at(Group(cyl(.3, 2.4, "#7A4F30", n=7).tilt(roll=90).move(-1.2, .3, 0)), -2.6, -2.4, 30))
    for i in range(16): st.add(at(P.grass(seed=i, color="#3F8A35"), r.uniform(-5, 5), r.uniform(-8, 6)))
    _far(st, seed, mountains=2, hills=5, clouds=4, hill_color="#3F8A3F")
    st.marks = dict(center=(0, 0), stump=(2.6, -1.2), path_far=(0.6, -14))
    return st


def mountain_pass(light="day", seed=1):
    """High snowy country: white ground, pines, boulders, big peaks close behind, a path. marks: center, ledge, far."""
    st = Stage(ground="#EEF4FA", ground2="#E2ECF6", light="snow" if light == "day" else light, seed=seed); st.name = "mountain_pass"; r = C.rng(seed)
    st.add(P.path([(0, 12), (.6, 4), (-.4, -4), (1.2, -14), (-1, -30)], 1.7, "#CBD6E2"))
    for i in range(6): st.add(at(P.mountain(r.uniform(50, 80), r.uniform(34, 60), r.choice(["#7C89A8", "#8C98B4", "#6F7C9C"]), seed=i), -90 + i * 36 + r.uniform(-8, 8), -r.uniform(70, 120)))
    _scatter(st, lambda rr, k: P.tree(rr.uniform(4, 7), "pine", "#3E7C5A", seed=k), 22, seed, 6, 40, lambda x, z: abs(x) > 3)
    _scatter(st, lambda rr, k: P.rock(rr.uniform(.5, 1.6), "#8E96A8", k), 12, seed + 5, 4, 24, lambda x, z: abs(x) > 2.6)
    st.add(at(P.cliff(9, 5, 7, "#8E96A8", "#EEF4FA"), -9, -7, 12), at(P.cliff(7, 8, 6, "#7F88A0", "#EEF4FA"), 10, -12, -15), P.clouds(5, seed, y=30))
    st.marks = dict(center=(0, 0), ledge=(-5, -5), far=(1, -16))
    return st


def riverside(light="day", seed=1, bridge=True):
    """A river crossing the scene left to right behind the acting area, with a plank bridge on the path over it.
    marks: center (near bank), bank, bridge (middle of the bridge), far (other side)."""
    st = Stage(ground="#73C04E", light=light, seed=seed); st.name = "riverside"; r = C.rng(seed)
    w_slab, anim = P.water(160, 8, "#3C8FD9", n=16, seed=seed); st.add(w_slab.move(0, 0, -8)); st.animate(lambda t: anim(t, 0, -8))
    st.add(slab(160, .6, "#B9A27C", y=.03).move(0, 0, -3.8), slab(160, .6, "#B9A27C", y=.03).move(0, 0, -12.2))
    st.add(P.path([(0, 14), (.3, 4), (0, -3.6)], 1.9), P.path([(0, -12.4), (.5, -20), (-.6, -34)], 1.9))
    if bridge: st.add(at(P.bridge(9.2, 2.6), 0, -8))
    for i in range(18): st.add(at(P.grass(seed=i, color="#6FA83A", h=.7, n=5), r.uniform(-30, 30), r.choice([-3.5, -12.5]) + r.uniform(-.3, .3)))
    _scatter(st, lambda rr, k: P.tree(rr.uniform(4.5, 7), rr.choice(["round", "round", "blossom"]), seed=k), 20, seed, 6, 44, lambda x, z: abs(x) > 3 and not -13.5 < z < -2.5)
    _scatter(st, lambda rr, k: P.rock(rr.uniform(.3, .7), seed=k), 8, seed + 3, 3, 14, lambda x, z: abs(x) > 2 and not -13.5 < z < -2.5)
    st.add(at(P.boat(3.4, "#A9744A"), -7, -7.4, 15), at(P.house(4.4, 4, 3), 9, -20, 0))
    _far(st, seed); st.marks = dict(center=(0, 0), bank=(2.4, -2.6), bridge=(0, -8), far=(0, -16))
    return st


def sea(light="day", seed=1, deck=True, island=True, storm=False):
    """Open sea. deck=True puts the actors on a wooden ship's deck (mast and sail, railings, helm, barrels) with the bow
    pointing at the camera, so the mast, helm and open water are behind them. Keep the camera within the deck: dist <= 7 at
    eye level, or go high (pitch 25+) / far for a view of the whole ship. marks: center (mid deck), wheel, bow, rail, mast."""
    col = "#2F7FCB" if not storm else "#2A4F7A"
    st = Stage(ground=col, ground2=C.shade(col, -.08), light="storm" if storm and light == "day" else light, seed=seed, ground_y=-1.5 if deck else 0, mesh_shadows=not deck, tile=5); st.name = "sea"
    r = C.rng(seed); S = [(r.uniform(-60, 60), r.uniform(-70, 30), r.uniform(1.2, 4.0), r.uniform(0, 6)) for _ in range(46)]; gy = -1.5 if deck else 0
    def waves(t):
        out = []
        for x, z, L, p in S:
            xx = ((x + t * (1.6 if storm else .7) + 60) % 120) - 60; a = .5 + .5 * math.sin(t * 1.5 + p)
            out.append(slab(L * (.4 + .6 * a), .13 if not storm else .3, C.mix(col, "#FFFFFF", .6), y=gy + .02).move(xx, 0, z))
        return out
    st.animate(waves)
    if deck:                                                             # bow toward the camera, helm and stern behind the actors
        hull = extrude([(-2.6, -8), (2.6, -8), (2.9, 3), (1.6, 8), (0, 10.5), (-1.6, 8), (-2.9, 3)], 1.7, "#8A4B32", y=-1.7, top="#C99A5B")
        st.add(hull.on(layer="ground", shadow=False))
        st.add(slab(5.0, 14, "#C99A5B", y=.01).move(0, 0, -1.0).planks("top", 14, across=False, color="#9B7446"))
        for sx in (-1, 1): st.add(box(.14, .95, 11, "#7A4F30", shadow=False).move(sx * 2.72, 0, -2.5))
        st.add(box(5.4, .95, .14, "#7A4F30", shadow=False).move(0, 0, -7.9))
        st.add(Group(cyl(.2, 11, "#8A5A3C", n=8), box(5.4, .16, .16, "#7A4F30").move(0, 9.6, 0), box(4.6, .14, .14, "#7A4F30").move(0, 4.4, 0), order="fixed").move(0, 0, -3.2))
        sail = panel(4.8, 4.8, "#F4EBD2").move(0, 4.6, -3.35); sail.rect("front", .0, .3, 1, .13, "#C0392B", ink=False).rect("front", 0, .6, 1, .13, "#C0392B", ink=False); st.add(sail.on(layer="obj"))
        st.add(at(Group(cyl(.09, 1.0, "#7A4F30", n=6), P.wheel(.5, .1, "#8A5A3C", "#C99A5B").move(0, .55, .12), order="fixed"), 0, -6.2), at(P.barrel(), -2.0, -4.6), at(P.barrel(), -1.4, -5.2), at(P.crate(.8), 2.0, -4.8, 15), at(P.crate(.6), 1.9, -3.8, -20))
        st.marks = dict(center=(0, 0), wheel=(0, -5.4), bow=(0, 5.5), rail=(2.2, -1), mast=(.9, -2.6))
    else: st.marks = dict(center=(0, 0), far=(0, -30))
    if island:
        st.add(at(P.hill(16, 4.5, "#E8D39A").move(0, gy, 0), -46, -95), at(P.tree(8, "palm"), -46, -93, 0, gy + 4), at(P.hill(9, 3, "#6FB85A").move(0, gy, 0), 60, -130))
    st.add(P.clouds(8, seed, y=36))
    return st


def market(light="day", seed=1, signs=("SPICES", "CLOTH", "FRUIT", "TEA")):
    """A busy bazaar lane: stalls with striped roofs on both sides, bunting overhead, crates, sacks, shop fronts behind.
    marks: center, stall (in front of the left stall), right, far."""
    st = Stage(ground="#D9C39A", ground2="#D2BA8E", light=light, seed=seed, tile=3); st.name = "market"; r = C.rng(seed)
    cols = ["#E0462E", "#2E86DE", "#F2C230", "#58B368", "#8E6FB5", "#E8822E"]
    for i in range(10):
        side = -1 if i % 2 == 0 else 1; z = 5 - (i // 2) * 4.6
        st.add(at(P.stall(2.8, cols[i % 6], (cols[(i + 1) % 6], cols[(i + 3) % 6], cols[(i + 4) % 6])), side * 3.9, z, -90 * side))
        st.add(at(P.shop(4.6, 3.6, r.uniform(3.4, 4.6), r.choice(["#EBD9B0", "#E8C7B0", "#F0E6C8"]), cols[(i + 2) % 6], signs[i % len(signs)]), side * 8.2, z, -90 * side))
    for i in range(4): st.add(at(P.bunting(7.4, 4.3), 0, -2.5 - i * 5.5))      # high and behind the acting area: a crane move must not hit it
    st.add(at(P.sack(), 2.3, 1.8), at(P.sack("#B9A27C"), 2.7, 1.4), at(P.crate(.6), -2.4, -1.6, 12), at(P.barrel(.35, .8), -2.5, 2.7), at(P.pot(), 2.4, -2.8), at(P.pot(.3, .6, "#B5562F"), 2.9, -2.5))
    for i in range(5): st.add(at(P.building(7, 7, r.uniform(8, 14), r.choice(["#D9B98A", "#C9A27A", "#E3C8A0"]), cols=3, glass="#7A5A3A"), r.choice([-1, 1]) * r.uniform(15, 30), -r.uniform(5, 50)))
    st.add(at(P.dome(4.5, "#F4EAD0", base=7), 0, -52), P.clouds(5, seed))
    st.marks = dict(center=(0, 0), stall=(-2.5, .4), right=(1.8, 0), far=(0, -18))
    return st


def fort(light="day", seed=1, stone="#C9BCA4", flag="#B5332E"):
    """Outside a fort or palace gate: a paved approach along z to a big gateway in a battlemented wall with towers and
    flags; open ground in front. marks: center, gate (just in front of the gate), left, right, far (down the approach)."""
    st = Stage(ground="#8FC562", light=light, seed=seed); st.name = "fort"; r = C.rng(seed)
    st.add(P.road(80, 5, "#CFC6B4", line=None), at(P.gate(4.4, 5.4, 1.6, stone), 0, -13))
    for sx in (-1, 1):
        st.add(at(P.wall(22, 5.2, 1.2, stone, battlements=True), sx * 14.9, -13), at(P.tower(2.4, 9.5, C.shade(stone, -.05)), sx * 4.4, -13), at(P.tower(2.8, 11, C.shade(stone, -.08)), sx * 26, -13))
        st.add(at(P.flag(3.4, flag), sx * 4.4, -13, 0, 14.6), at(P.banner(1.2, 3.2, flag).move(0, 1.6, 0), sx * 4.4, -10.5), at(P.torch(2.2), sx * 3.0, -11.2))
    st.add(at(P.dome(5, "#F1E6C8", base=9), 0, -34), at(P.tower(2, 16, stone, "#B5533C"), -11, -30), at(P.tower(2, 13, stone, "#B5533C"), 12, -28))
    _scatter(st, lambda rr, k: P.tree(rr.uniform(4.5, 6.5), seed=k), 14, seed, 9, 40, lambda x, z: abs(x) > 5 and z > -11)
    for i in range(12): st.add(at(P.grass(seed=i), r.choice([-1, 1]) * r.uniform(3, 8), r.uniform(-9, 8)))
    _far(st, seed, hills=5, ring=False); st.marks = dict(center=(0, 0), gate=(0, -10.6), left=(-2, 0), right=(2, 0), far=(0, 14))
    return st


def station(light="day", seed=1, name="RAMPUR JN."):
    """A country railway halt: track along z, a platform on the left with a name board, a small station house, signal.
    marks: center (on the platform), track (on the rails), edge (platform edge), far."""
    st = Stage(ground="#8FC562", light=light, seed=seed); st.name = "station"; r = C.rng(seed)
    st.add(at(P.rails(200), 2.6, 0)); st.add(slab(5.6, 46, "#C9C2B4", y=.012).move(-1.9, 0, -6), slab(.3, 46, "#F2C230", y=.02).move(.75, 0, -6), box(.12, .3, 46, "#A9A294", shadow=False).move(.96, -.28, -6).on(layer="ground"))
    st.add(at(P.house(6, 4, 3.2, "#E8C7A0", "#B5533C", sign=name), -6.6, -6, 90), at(P.sign(name, 2.6, .7, 2.1, "#F2C230", "#1D1524"), -2.6, -9))
    st.add(at(P.lamp_post(3.6), -3.9, -2, 0), at(P.lamp_post(3.6), -3.9, -14, 0), at(P.crate(.7), -3.6, 1.4), at(P.sack(), -3.2, .6),
           Group(cyl(.07, 4, "#3A3F4A", n=5), box(.3, .8, .2, "#22252E").move(0, 3.4, 0), box(.2, .2, .06, "#E0322B", unlit=True).move(0, 3.9, .1), order="fixed").move(4.6, 0, -10))
    _scatter(st, lambda rr, k: P.tree(rr.uniform(4.5, 7), seed=k), 16, seed, 10, 46, lambda x, z: x > 7 or x < -12)
    _far(st, seed); st.marks = dict(center=(-1.4, 0), track=(2.6, 0), edge=(.2, 0), far=(2.6, -40))
    return st


# ------------------------------------------------------------------ indoors
def _room_shell(st, w, d, h, wall, skirt=None, window=True, door=True, sky="#9AD4F5"):
    skirt = skirt or C.shade(wall, -.2)
    back = panel(w, h, wall, layer="back").move(0, 0, -d / 2); back.rect("front", 0, 0, 1, .16 / h, skirt, ink=False)
    if window:
        back.rect("front", .58, 1.0 / h, 1.8 / w, 1.5 / h, sky, glow=False).lines("front", [(.58 + .9 / w, 1.0 / h, .58 + .9 / w, 2.5 / h), (.58, 1.75 / h, .58 + 1.8 / w, 1.75 / h)], "#FFFFFF", 2.4)
    left = panel(d, h, C.shade(wall, -.05), layer="back").rot(90).move(-w / 2, 0, 0); right = panel(d, h, C.shade(wall, -.09), layer="back").rot(-90).move(w / 2, 0, 0)
    for p in (left, right): p.rect("front", 0, 0, 1, .16 / h, skirt, ink=False)
    if door: left.rect("front", .36, 0, 1.0 / d, 2.1 / h, "#8A5A3C").rect("front", .36 + .8 / d, 1.0 / h, .08 / d, .08 / h, "#E8B93A", ink=False)
    st.add(back, left, right)
    return back, left, right


def room(kind="home", light="indoor", seed=1, wall=None, floor=None, w=9.0, d=8.0):
    """An interior seen from the open fourth wall. kind: home | office | class | lab | shop | jail | hut | empty.
    Keep the camera inside: dist <= 8, yaw between -40 and 40. marks: center, desk / table / bed..., door, window."""
    looks = dict(home=("#EBD9B8", "#B58A5B"), office=("#DDE6EE", "#7C8A9C"), **{"class": ("#E6E0C8", "#A9825B")}, lab=("#DCEBE6", "#9AA7AE"),
                 shop=("#F0E0C0", "#A9744A"), jail=("#9A9AA2", "#6E6E78"), hut=("#D9B98A", "#B5946A"), empty=("#E6E0D4", "#B5A58F"))
    wl, fl = looks.get(kind, looks["empty"]); wl = wall or wl; fl = floor or fl; h = 4.2
    st = Stage(ground=fl, ground2=C.shade(fl, -.07), light=light, seed=seed, floor=True, tile=1.5, reach=12, sky=False, void=C.shade(wl, -.55)); st.name = "room:" + kind
    back, left, right = _room_shell(st, w, d, h, wl, window=kind != "jail", door=kind != "jail"); z0 = -d / 2; marks = dict(center=(0, 0), door=(-w / 2 + 1.0, -.5), window=(1.6, z0 + 1.2))
    if kind == "home":
        st.add(at(P.bed(), -2.6, z0 + 1.0), at(P.shelf(1.5, 2.1), -.2, z0 + .3), at(P.table(1.3, .8), 2.6, z0 + 2.2), at(P.chair(), 1.6, z0 + 2.2), slab(3, 2, "#C0564A", y=.015).move(0, 0, .6), at(P.clock(.32, 7.2, 3.0), -1.9, z0 + .06))
        back.rect("front", .12, 2.3 / h, .1, .7 / h, "#C99A5B"); marks.update(bed=(-2.6, z0 + 2.0), table=(2.6, z0 + 3.0))
    elif kind == "office":
        for i, x in enumerate((-2.8, 0, 2.8)): st.add(at(P.desk(1.5, .8, computer=True), x, z0 + 2.0), at(P.chair("#3A3F4A"), x, z0 + 1.2, 90))
        st.add(at(P.shelf(1.4, 2.2, books=True), -3.6, z0 + .3), at(P.clock(.34, 9.0, 3.1), -.6, z0 + .06), at(P.machine(.9, 1.5, "#D8DCE2"), 3.9, z0 + .6))
        back.rect("front", .1, 2.0 / h, .16, .9 / h, "#FBF6E6"); marks.update(desk=(0, z0 + 3.0), boss=(2.2, .6))
    elif kind == "class":
        st.add(at(P.board("2 + 2 = 4", 3.4, 1.6, y=1.3), -1.2, z0 + .08), at(P.desk(1.5, .7), -2.6, z0 + 1.6))
        for i in range(3): st.add(at(P.desk(1.1, .5, .62, "#C99A5B"), 1.2 + (i % 3) * 1.25, z0 + 2.4 + i * .0))
        marks.update(teacher=(-1.2, z0 + 2.4), bench=(2.4, z0 + 3.2))
    elif kind == "lab":
        st.add(at(P.machine(1.5, 2.0), -3.0, z0 + .6), at(P.machine(1.2, 1.6, "#56657A", "#F2C230"), -1.2, z0 + .6), at(P.table(2.4, .9, .9, "#D8DCE2"), 1.4, z0 + 2.0), at(P.board("H2O", 2.0, 1.1, y=2.2), 2.9, z0 + .08))
        for i, c_ in enumerate(("#58D68D", "#E0462E", "#3E86D9")): st.add(lathe([(.1, 0), (.13, .12), (.04, .26), (.05, .34)], c_, n=7).move(.7 + i * .5, .9, z0 + 2.0))
        marks.update(table=(1.4, z0 + 3.0), machine=(-2.2, z0 + 1.8))
    elif kind == "shop":
        st.add(at(box(4.2, 1.0, .8, "#A9744A", top="#C99A5B"), 0, z0 + 2.2), at(P.shelf(3.6, 2.4, .4), -1.6, z0 + .3), at(P.shelf(3.6, 2.4, .4), 2.2, z0 + .3), at(P.sack(), 3.4, .6), at(P.barrel(), -3.6, .4), at(P.crate(.7), -3.4, 1.4, 20))
        marks.update(counter=(0, z0 + 1.5), customer=(0, .2))
    elif kind == "jail":
        for i in range(11): st.add(cyl(.045, h, "#3A3F4A", n=5).move(-w / 2 + .6 + i * (w - 1.2) / 10, 0, 1.6))
        st.add(at(P.bed("#8E8E96", .9, 1.9), -2.6, z0 + .8), box(.8, .06, .3, "#6E6E78").move(2.6, 2.6, z0 + .2)); back.rect("front", .7, 2.6 / h, .1, .5 / h, "#9AD4F5")
        marks.update(cell=(0, -.8), outside=(0, 3.0))
    elif kind == "hut":
        st.add(at(P.pot(.4, .7), -3.2, z0 + .8), at(P.pot(.3, .5, "#B5562F"), -2.5, z0 + .6), at(P.sack(), 3.2, z0 + .8), at(P.campfire(), 0, z0 + 2.2), slab(2.2, 1.4, "#C9A24A", y=.015).move(2.4, 0, .4))
        marks.update(fire=(1.2, z0 + 2.6), mat=(2.4, .4))
    st.marks = marks
    return st


def palace(light="indoor_warm", seed=1, carpet="#B5332E", stone="#D8C9A8"):
    """A throne hall: checker floor, red carpet along z to a throne on steps, two rows of pillars, banners, torches,
    tall windows. Keep the camera yaw between -50 and 50. marks: center (on the carpet), throne (the seat), court_left,
    court_right (where courtiers stand), door (near the camera)."""
    st = Stage(ground="#E6D8B8", ground2="#C9B893", light=light, seed=seed, floor=True, tile=1.6, reach=20, sky=False, void="#2A1C18"); st.name = "palace"
    w, d, h = 16.0, 24.0, 9.0; z0 = -13.0
    back = panel(w, h, stone, layer="back").move(0, 0, z0); back.bricks("front", 9, 8, C.shade(stone, -.1))
    for u in (.1, .3, .62, .82): back.rect("front", u, .34, .08, .42, "#F7D98A", glow=True)
    st.add(back)
    for sx in (-1, 1):
        side = panel(d, h, C.shade(stone, -.08), layer="back").rot(-90 * sx).move(sx * w / 2, 0, z0 + d / 2)
        for i in range(4): side.rect("front", .1 + i * .22, .3, .08, .4, "#F7D98A", glow=True)
        st.add(side)
        for i in range(5):
            st.add(at(P.pillar(7.5, .45, "#EFE6D2"), sx * 4.6, z0 + 2.5 + i * 4.2))
            if i % 2 == 0: st.add(at(P.banner(1.1, 3.4, carpet).move(0, 3.4, 0), sx * 4.6, z0 + 2.5 + i * 4.2 + .6))
            if i % 2 == 1: st.add(at(P.torch(2.4), sx * 3.6, z0 + 2.5 + i * 4.2))
    st.add(slab(2.6, 22, carpet, y=.015).move(0, 0, z0 + 12.5), slab(.14, 22, "#F2C230", y=.02).move(-1.2, 0, z0 + 12.5), slab(.14, 22, "#F2C230", y=.02).move(1.2, 0, z0 + 12.5))
    st.add(at(P.steps(5.2, 3, .22, .6, "#D9CCB0"), 0, z0 + 3.4).on(bias=4), box(5.2, .66, 2.4, "#D9CCB0").move(0, 0, z0 + 1.2).on(bias=4), at(P.throne(carpet), 0, z0 + 1.3, 0, .66).on(bias=1.2))
    st.add(at(P.banner(1.6, 4.6, "#6B2A7A").move(0, 3.6, 0), 0, z0 + .12), at(P.glow_light(5, "#FFD37A", .35), 0, z0 + 2, 0, 3))
    st.marks = dict(center=(0, -2), throne=(0, z0 + 1.6), throne_y=.66, court_left=(-2.6, -6), court_right=(2.6, -6), door=(0, 5))
    return st


def studio(color="#FFD98A", floor=None, light="indoor"):
    """A plain coloured space with a soft floor: for explainer beats, 'imagine this' moments and close-ups of one object.
    marks: center."""
    fl = floor or C.shade(color, -.12)
    st = Stage(ground=fl, ground2=C.shade(fl, -.04), light=light, floor=True, tile=2.5, reach=30, sky=False, void=color); st.name = "studio"
    st.add(panel(80, 30, color, layer="back", unlit=True).move(0, 0, -16), panel(60, 30, color, layer="back", unlit=True).rot(90).move(-22, 0, 0), panel(60, 30, color, layer="back", unlit=True).rot(-90).move(22, 0, 0))
    st.marks = dict(center=(0, 0))
    return st


SETS = dict(village=village, town=town, field=field, desert=desert, forest=forest, mountain_pass=mountain_pass, riverside=riverside,
            sea=sea, market=market, fort=fort, station=station, room=room, palace=palace, studio=studio)
