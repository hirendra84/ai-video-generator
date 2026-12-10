"""Sound for toon shorts, made in code: synthesized effects, ambience beds, simple music beds, real CC0 foley
samples (assets/sfx.json), voiceover ducking and a measurable mix report. Needs numpy + ffmpeg only.

Every recipe is called by name from film.cue(t, "name", **kw) or film.bed("name", t0, t1, gain).
"""
import math, subprocess, wave
from pathlib import Path

import numpy as np

from .core import unpack
from .film import ffmpeg

SR = 44100
_cache = {}


# ---------------------------------------------------------------- building blocks
def _t(dur): return np.arange(int(dur * SR)) / SR


def band(sig, lo=0, hi=SR / 2, soft=0.25):
    """FFT band-pass with soft shoulders (no scipy needed)."""
    n = len(sig); F = np.fft.rfft(sig); f = np.fft.rfftfreq(n, 1 / SR); m = np.ones_like(f)
    if lo > 0: m *= np.clip((f - lo * (1 - soft)) / (lo * soft + 1e-9), 0, 1)
    if hi < SR / 2: m *= np.clip((hi * (1 + soft) - f) / (hi * soft + 1e-9), 0, 1)
    return np.fft.irfft(F * m, n)


def noise(dur, lo=20, hi=16000, seed=0):
    return band(np.random.default_rng(seed).standard_normal(int(dur * SR)), lo, hi)


def tone(freq, dur, shape="sine"):
    f = np.full(int(dur * SR), freq, float) if np.isscalar(freq) else np.asarray(freq, float)
    ph = np.cumsum(f) * math.tau / SR
    if shape == "saw": return sum(np.sin(ph * k) / k for k in range(1, 9)) * .6
    if shape == "tri": return np.sin(ph) + np.sin(ph * 3) / 9
    return np.sin(ph)


def sweep(f0, f1, dur, curve=1.0):
    return f0 + (f1 - f0) * np.linspace(0, 1, int(dur * SR)) ** curve


def env(n, a=.005, r=.2, hold=0.0, curve=2.0):
    """Attack / hold / release envelope over n samples (times in seconds)."""
    e = np.zeros(n); na = max(1, int(a * SR)); nh = int(hold * SR); nr = max(1, n - na - nh)
    e[:na] = np.linspace(0, 1, na)[:len(e[:na])]
    e[na:na + nh] = 1
    tail = np.linspace(1, 0, nr) ** curve; e[na + nh:na + nh + nr] = tail[:len(e[na + nh:na + nh + nr])]
    return e


def bell_env(n, peak=0.5, sharp=2.0):
    x = np.linspace(0, 1, n)
    return np.where(x < peak, (x / peak) ** sharp, ((1 - x) / (1 - peak)) ** sharp)


def reverb(sig, decay=1.2, wet=.3, seed=5, dark=4000):
    ir = noise(decay, 150, dark, seed) * np.exp(-np.linspace(0, 6, int(decay * SR)))
    n = len(sig) + len(ir); out = np.fft.irfft(np.fft.rfft(sig, n) * np.fft.rfft(ir, n), n)
    out *= (np.abs(sig).max() + 1e-9) / (np.abs(out).max() + 1e-9)
    dry = np.zeros(n); dry[:len(sig)] = sig
    return dry * (1 - wet * .5) + out * wet


def norm(sig, peak=1.0):
    return sig * (peak / (np.abs(sig).max() + 1e-9))


def loop_to(sig, n, xf=0.5):
    """Tile a bed to n samples with crossfades so the loop point cannot be heard."""
    x = int(xf * SR); L = len(sig) - x; out = np.zeros(n + len(sig)); f = np.linspace(0, 1, x); pos = 0
    while pos < n:
        s = sig.copy(); s[:x] *= f; s[-x:] *= f[::-1]; out[pos:pos + len(s)] += s; pos += L
    return out[:n]


def sample(name, pitch=1.0, lowpass=None):
    """A real recording from the bundled set (e.g. 'footstep-wood-001', 'impactmetal-heavy-002', 'dooropen-1')."""
    key = (name, pitch, lowpass)
    if key not in _cache:
        try: p = unpack("sfx") / (name + ".ogg")
        except Exception:                      # recordings missing: fall back to a synthesized knock so the mix still builds
            _cache[key] = impact(.5, .25) if "step" not in name else impact(.35, .12); return _cache[key]
        if not p.exists(): raise KeyError(f"no recording named '{name}'. Have: {sorted(x.stem for x in unpack('sfx').glob('*.ogg'))[:200]}")
        raw = subprocess.run([ffmpeg(), "-v", "error", "-i", str(p), "-f", "f32le", "-ac", "1", "-ar", str(int(SR / pitch)), "-"],
                             capture_output=True).stdout
        s = np.frombuffer(raw, np.float32).astype(float)
        _cache[key] = band(s, 0, lowpass) if lowpass and len(s) else s
    return _cache[key]


# ---------------------------------------------------------------- effect recipes (mono arrays)
def whoosh(dur=.55, lo=250, hi=5000, gain=1.0, seed=1):
    """Camera move / card slide. Longer + lower = heavier."""
    n = int(dur * SR); a, b = noise(dur, lo, lo * 3, seed), noise(dur, hi / 3, hi, seed + 1); x = np.linspace(0, 1, n)
    return (a * (1 - x) + b * x) * bell_env(n, .55, 2.2) * .7 * gain


def swish(dur=.22, **k): return whoosh(dur, 900, 9000, .6)


def impact(weight=1.0, dur=.7):
    """Low hit under a slam, stamp or cut."""
    n = int(dur * SR)
    return (tone(sweep(95, 38, dur, .4), dur) * env(n, .002, dur, curve=3) + noise(dur, 80, 1800, 3) * env(n, .001, .09) * .5) * weight


def boom(dur=2.2, weight=1.0):
    n = int(dur * SR)
    return (tone(sweep(60, 30, dur, .5), dur) * env(n, .004, dur, curve=2.5) + noise(dur, 30, 220, 4) * env(n, .01, dur, curve=3) * .6) * weight


def riser(dur=2.0, gain=.7):
    """Tension build into a reveal. End it exactly on the reveal frame."""
    n = int(dur * SR); x = np.linspace(0, 1, n)
    return (noise(dur, 400, 9000, 6) * x ** 2.2 * .5 + tone(sweep(110, 440, dur, 2), dur, "saw") * x ** 3 * .25) * gain


def tick(freq=2400, gain=.5):
    n = int(.03 * SR); return tone(freq, .03) * env(n, .001, .03) * gain


def keys(n=12, rate=22, seed=2, gain=.5):
    """Typewriter / HUD type-on: one click per character at rate chars/sec."""
    r = np.random.default_rng(seed); out = np.zeros(int((n / rate + .2) * SR))
    for i in range(n):
        c = (noise(.035, 1500, 7000, int(r.integers(1e6))) * env(int(.035 * SR), .001, .03) + tone(190, .035) * env(int(.035 * SR), .001, .03) * .6)
        p = int((i / rate + r.uniform(-.006, .006)) * SR); p = max(0, p); out[p:p + len(c)] += c * r.uniform(.6, 1)
    return out * gain


def stamp(weight=1.0):
    return impact(weight * .9, .5)[:int(.5 * SR)] + np.pad(noise(.12, 900, 5000, 8) * env(int(.12 * SR), .001, .1), (0, int(.38 * SR))) * .8


def scratch(dur=.5, gain=.5, seed=9):
    """Marker circle / underline being drawn."""
    n = int(dur * SR); w = .6 + .4 * np.sin(np.linspace(0, dur * 40, n) + np.random.default_rng(seed).uniform(0, 6))
    return noise(dur, 1800, 6500, seed) * w * bell_env(n, .3, 1.2) * gain


def paper(dur=.3, gain=.45, seed=11): return noise(dur, 1200, 7000, seed) * bell_env(int(dur * SR), .35, 1.5) * gain


def shutter(gain=.6):
    c = noise(.02, 2000, 9000, 12) * env(int(.02 * SR), .001, .02)
    return np.concatenate([c, np.zeros(int(.07 * SR)), c * .8]) * gain


def bubbles(n=7, dur=.9, seed=3, gain=.45):
    r = np.random.default_rng(seed); out = np.zeros(int((dur + .2) * SR))
    for _ in range(n):
        d = r.uniform(.04, .09); f0 = r.uniform(350, 900); b = tone(sweep(f0, f0 * 1.8, d), d) * env(int(d * SR), .004, d)
        p = int(r.uniform(0, dur) * SR); out[p:p + len(b)] += b * r.uniform(.4, 1)
    return band(out, 200, 3000) * gain


def splash(weight=1.0):
    return (noise(.9, 500, 9000, 13) * env(int(.9 * SR), .004, .9, curve=2.5) * .7 + np.pad(impact(.7, .4), (0, int(.5 * SR)))[:int(.9 * SR)]) * weight


def sonar(freq=880, gain=.5): return reverb(tone(freq, .12) * env(int(.12 * SR), .002, .12), 2.2, .55, dark=3000) * gain


def blip(freq=1300, gain=.35):
    a = tone(freq, .045) * env(int(.045 * SR), .002, .04); return np.concatenate([a, tone(freq * 1.34, .06) * env(int(.06 * SR), .002, .05)]) * gain


def data(dur=.6, seed=4, gain=.3):
    """HUD numbers ticking / readout chatter."""
    r = np.random.default_rng(seed); out = np.zeros(int(dur * SR)); p = 0
    while p < len(out) - 2000:
        b = tone(r.choice([900, 1200, 1500, 1800, 2400]), .022) * env(int(.022 * SR), .001, .02); out[p:p + len(b)] += b; p += int(r.uniform(.03, .06) * SR)
    return out * gain


def lock(gain=.4):
    """Target reticle locking on: three rising beeps."""
    return np.concatenate([np.concatenate([tone(f, .06) * env(int(.06 * SR), .002, .05), np.zeros(int(.05 * SR))]) for f in (880, 1100, 1480)]) * gain


def heartbeat(gain=.8):
    a = impact(.8, .25)[:int(.25 * SR)]; return np.concatenate([a, np.zeros(int(.03 * SR)), a * .7]) * gain


def sword(seed=1, gain=.5):
    r = np.random.default_rng(seed); d = .7; n = int(d * SR)
    ring = sum(tone(f * r.uniform(.97, 1.03), d) * np.exp(-np.linspace(0, k, n)) for f, k in ((1250, 7), (2930, 9), (4120, 11), (5710, 14), (7900, 18)))
    return (ring * .25 + noise(d, 2500, 12000, seed) * env(n, .001, .05)) * gain


def swords(n=4, seed=2, gain=.5):
    r = np.random.default_rng(seed); out = np.zeros(int((n * .22 + 1) * SR))
    for i in range(n):
        s = sword(seed + i, 1); p = int((i * .22 + r.uniform(0, .08)) * SR); out[p:p + len(s)] += s * r.uniform(.5, 1)
    return out * gain


def hooves(dur=2.0, bpm=150, gain=.5, seed=6):
    """Gallop: da-da-DUM pattern."""
    r = np.random.default_rng(seed); out = np.zeros(int((dur + .3) * SR)); beat = 60 / bpm; t = 0
    while t < dur:
        for off, g in ((0, .7), (.13, .8), (.26, 1)):
            h = (tone(sweep(140, 70, .07), .07) + noise(.07, 300, 2500, int(r.integers(1e6))) * .6) * env(int(.07 * SR), .001, .07)
            p = int((t + off * beat * 2) * SR); out[p:p + len(h)] += h[:len(out) - p] * g * r.uniform(.7, 1)
        t += beat * 2
    return out[:int(dur * SR)] * gain * np.minimum(1, np.linspace(0, 6, int(dur * SR))) * np.minimum(1, np.linspace(6, 0, int(dur * SR)))


def cannon(weight=1.0):
    return reverb(boom(1.2, 1) + np.pad(noise(.25, 400, 6000, 15) * env(int(.25 * SR), .001, .25), (0, int(.95 * SR))), 2.0, .4, dark=1800) * weight


def drum(weight=1.0): return reverb(tone(sweep(110, 62, .5, .3), .5) * env(int(.5 * SR), .002, .5, curve=3) + noise(.5, 100, 900, 16) * env(int(.5 * SR), .001, .08) * .5, 1.4, .3, dark=1500) * weight


def drums(n=4, gap=.5, weight=1.0):
    out = np.zeros(int((n * gap + 2.2) * SR)); d = drum(weight)
    for i in range(n): p = int(i * gap * SR); out[p:p + len(d)] += d * (1.0 if i == n - 1 else .75)
    return out


def bell(freq=440, gain=.4, dur=2.5):
    n = int(dur * SR); return sum(tone(freq * m, dur) * np.exp(-np.linspace(0, k, n)) * a for m, k, a in ((1, 5, 1), (2.76, 7, .5), (5.4, 9, .3), (8.93, 12, .18))) * gain


def horn(dur=2.2, freq=98, gain=.5):
    n = int(dur * SR); return reverb(band(tone(freq, dur, "saw"), 60, 900) * env(n, .35, .5, hold=dur - .9), 1.8, .35, dark=1500) * gain


def crowd(dur=3.0, gain=.4, seed=7):
    n = int(dur * SR); lfo = .6 + .4 * np.sin(np.linspace(0, dur * 5, n)) * np.sin(np.linspace(0, dur * 1.7, n) + 1)
    return noise(dur, 250, 1800, seed) * lfo * bell_env(n, .35, 1.2) * gain


def thunder(dur=3.5, gain=.8, seed=8):
    n = int(dur * SR); r = np.random.default_rng(seed); e = np.exp(-np.linspace(0, 4, n)) * (1 + .6 * np.sin(np.linspace(0, 30, n) + r.uniform(0, 6)))
    return noise(dur, 25, 300, seed) * e * gain


def glitch(dur=.3, seed=5, gain=.4):
    r = np.random.default_rng(seed); n = int(dur * SR); s = np.sign(noise(dur, 200, 8000, seed)) * .3; hold = np.repeat(r.uniform(0, 1, n // 400 + 1), 400)[:n]
    return s * (hold > .45) * gain


def pop(gain=.4): return tone(sweep(500, 1100, .05), .05) * env(int(.05 * SR), .002, .05) * gain


def ding(freq=1568, gain=.3): return bell(freq, gain, 1.2)


def arrow_fly(gain=.45): return whoosh(.35, 1500, 11000, gain, 14)


def ink(dur=1.6, gain=.3): return noise(dur, 700, 5000, 17) * bell_env(int(dur * SR), .25, 1.0) * gain


def gunshot(weight=1.0):
    return reverb(noise(.18, 300, 9000, 18) * env(int(.18 * SR), .0005, .18, curve=3) + np.pad(impact(.9, .3), (0, 0))[:int(.18 * SR)], 1.6, .35, dark=2500) * weight


def step(surface="concrete", i=0, pitch=1.0): return sample(f"footstep-{surface}-00{i % 5}", pitch) * .8


def sfx(file="impactwood-medium-000", pitch=1.0, lowpass=None, gain=1.0): return sample(file, pitch, lowpass) * gain


# ---- cartoon recipes
def boing(gain=.5, f=220):
    n = int(.5 * SR); x = np.linspace(0, 1, n); return tone(f * (1 + .35 * np.sin(x * 60) * (1 - x)) * (1 + .6 * x), .5) * env(n, .003, .45, curve=2) * gain


def slide(up=True, dur=.45, gain=.4):
    """Slide whistle: something rises / falls / sneaks away."""
    f = sweep(500, 1500, dur, 1.4) if up else sweep(1500, 420, dur, .7); return (tone(f, dur) + tone(f * 2, dur) * .2) * bell_env(int(dur * SR), .5, .6) * gain


def twinkle(gain=.35):
    out = np.zeros(int(1.3 * SR))
    for i, f in enumerate((1568, 2093, 2637, 3136, 3951)):
        t_ = tone(f, .5) * env(int(.5 * SR), .002, .5, curve=3); p = int(i * .07 * SR); out[p:p + len(t_)] += t_
    return reverb(out, 1.2, .3) * gain


def thud(weight=1.0): return impact(weight * .8, .35)


def sting(weight=1.0):
    """The twist hit: a low boom with a short dark shimmer. Put it on the first word of the twist line."""
    b = boom(1.6, weight); n = len(b); sh = noise(1.6, 2500, 9000, 44)[:n] * env(n, .002, 1.4, curve=4) * .22
    return b + sh + np.pad(tone(55, 1.2) * env(int(1.2 * SR), .01, 1.2, curve=2) * .5, (0, max(0, n - int(1.2 * SR))))[:n]


def tada(gain=.4):
    out = np.zeros(int(1.5 * SR))
    for i, (f, d) in enumerate(((523, .12), (659, .12), (784, .12), (1047, .9))):
        t_ = (tone(f, d, "saw") + tone(f * 1.5, d, "saw") * .4) * env(int(d * SR), .01, d * .7, hold=d * .3); p = int(i * .13 * SR); out[p:p + len(t_)] += t_
    return reverb(band(out, 200, 5000), 1.0, .25) * gain


def womp(gain=.45):
    """Sad trombone: a plan fails."""
    out = np.zeros(int(1.9 * SR))
    for i, f in enumerate((233, 220, 208, 196)):
        d = .34 if i < 3 else .8; f_ = f * (1 - .04 * np.linspace(0, 1, int(d * SR)) ** 2 * (2 if i == 3 else 1)) * (1 + .012 * np.sin(np.linspace(0, d * 38, int(d * SR))))
        t_ = band(tone(f_, d, "saw"), 120, 1800) * env(int(d * SR), .02, d * .5, hold=d * .5); p = int(i * .36 * SR); out[p:p + len(t_)] += t_
    return out * gain


def coin(gain=.35): return np.concatenate([tone(1319, .07) * env(int(.07 * SR), .001, .07), tone(1760, .45) * env(int(.45 * SR), .001, .45, curve=3)]) * gain


def zap(gain=.4): return (tone(sweep(1800, 200, .25, .5), .25, "saw") * env(int(.25 * SR), .001, .25) + noise(.25, 2000, 9000, 51) * env(int(.25 * SR), .001, .12) * .5) * gain


def rumble(dur=2.0, gain=.7): return noise(dur, 25, 140, 52) * bell_env(int(dur * SR), .3, 1.0) * gain * 2.2


def crash(weight=1.0):
    n = int(1.4 * SR); return (noise(1.4, 200, 7000, 53) * env(n, .001, 1.2, curve=4) * .7 + np.pad(impact(weight, .6), (0, n))[:n]) * weight


def creak(i=1, pitch=1.0): return sample(f"creak{1 + (i - 1) % 3}", pitch) * .9


def door(open_=True, i=1): return sample(f"{'dooropen' if open_ else 'doorclose'}-{1 + (i - 1) % 2}") * .9


def clang(i=0, heavy=True, pitch=1.0): return sample(f"impactmetal-{'heavy' if heavy else 'light'}-00{i % 5}", pitch)


def smash(i=0, pitch=1.0): return sample(f"impactglass-heavy-00{i % 5}", pitch)


def knock(i=0, pitch=1.0): return sample(f"impactwood-medium-00{i % 5}", pitch)


def punch(i=0, pitch=1.0): return sample(f"impactpunch-heavy-00{i % 5}", pitch)


def snore(gain=.4):
    n = int(1.6 * SR); x = np.linspace(0, 1, n); return band(noise(1.6, 60, 600, 54) * (.5 + .5 * np.sign(np.sin(x * 1.6 * 38 * math.tau))), 60, 700) * bell_env(n, .45, 1.2) * gain * 1.6


def hiss(dur=.9, gain=.4): return noise(dur, 3500, 12000, 55) * bell_env(int(dur * SR), .3, .8) * gain


def chirp(gain=.25):
    out = np.zeros(int(.5 * SR))
    for i in range(3):
        t_ = tone(sweep(2600, 3600, .07), .07) * env(int(.07 * SR), .005, .06); p = int(i * .11 * SR); out[p:p + len(t_)] += t_
    return out * gain


def tick_tock(n=4, gain=.4):
    out = np.zeros(int(n * .5 * SR) + SR // 4)
    for i in range(n):
        t_ = tick(2200 if i % 2 == 0 else 1700, 1.0); p = int(i * .5 * SR); out[p:p + len(t_)] += t_
    return out * gain


def drumroll(dur=1.4, gain=.5):
    n = int(dur * SR); out = np.zeros(n); r = np.random.default_rng(56)
    for i in range(int(dur * 24)):
        t_ = noise(.05, 180, 3000, 57 + i % 5) * env(int(.05 * SR), .001, .05); p = int((i / 24 + r.uniform(0, .008)) * SR); out[p:p + len(t_)] += t_[:n - p] * (.5 + .5 * i / (dur * 24))
    return out * gain


RECIPES = {k: v for k, v in globals().items() if callable(v) and k in (
    "whoosh swish impact boom riser tick keys stamp scratch paper shutter bubbles splash sonar blip data lock heartbeat sword swords "
    "hooves cannon drum drums bell horn crowd thunder glitch pop ding arrow_fly ink gunshot step sfx "
    "boing slide twinkle thud sting tada womp coin zap rumble crash creak door clang smash knock punch snore hiss chirp tick_tock drumroll").split()}


# ---------------------------------------------------------------- beds (looped ambience and music)
def _pad(freqs, dur, cut=900):
    n = int(dur * SR); s = sum(tone(f * d, dur, "saw") for f in freqs for d in (.997, 1.003))
    return band(s, 40, cut) * env(n, dur * .3, dur * .3, hold=dur * .4, curve=1)


def bed_tile(name, seed=0):
    d = 12.0; n = int(d * SR); x = np.linspace(0, d, n)
    if name == "underwater":   # deep pressure rumble + slow swell
        return norm(noise(d, 30, 260, 21) * (.7 + .3 * np.sin(x * .9)) + noise(d, 300, 900, 22) * .12 * (.5 + .5 * np.sin(x * .5 + 1)), .5)
    if name == "surface":      # open water: wind and small waves
        return norm(noise(d, 200, 3500, 23) * (.45 + .35 * np.sin(x * math.tau / 6) ** 2) + noise(d, 60, 250, 24) * .4, .45)
    if name == "wind": return norm(noise(d, 150, 1200, 25) * (.5 + .5 * np.sin(x * .7) * np.sin(x * .23 + 2)), .4)
    if name == "room": return norm(noise(d, 60, 500, 26), .12)
    if name == "air": return norm(noise(d, 500, 4000, 27), .08)
    if name == "rain": return norm(noise(d, 1500, 11000, 28) * (.85 + .15 * np.sin(x * 3)) + noise(d, 200, 900, 29) * .3, .4)
    if name == "night": return norm(noise(d, 80, 400, 30) * .5 + tone(4300, d) * (np.sin(x * 38) > .6) * (np.sin(x * 2.1) > 0) * .05, .2)
    if name == "street": return norm(noise(d, 80, 900, 31) * (.6 + .4 * np.sin(x * .4)), .25)
    if name == "battle": return norm(noise(d, 200, 1600, 32) * (.6 + .4 * np.sin(x * 2.3) * np.sin(x * .7)) + noise(d, 40, 160, 33) * .5, .45)
    if name == "fire": return norm(noise(d, 300, 2500, 34) * .4 + (np.random.default_rng(35).random(n) > .9993) * 3.0, .3)
    if name == "projector": return norm((np.sin(x * math.tau * 24) > .82) * noise(d, 900, 4500, 36) * .8 + noise(d, 3000, 9000, 37) * .15, .3)
    if name == "drone":        # dark documentary drone
        return norm(_pad([55, 82.4, 110], d, 500) + tone(55, d) * .5 * (.8 + .2 * np.sin(x * .6)), .45)
    if name == "pulse":        # ticking tension pulse, 100 bpm eighths
        out = np.zeros(n); t = tone(73.4, .16) * env(int(.16 * SR), .004, .16)
        for i in range(int(d / .3)): p = int(i * .3 * SR); out[p:p + len(t)] += t[:n - p] * (1 if i % 4 == 0 else .55)
        return norm(out + _pad([73.4, 110], d, 400) * .5, .4)
    if name == "birds":        # daytime outdoors: light air and scattered chirps
        out = noise(d, 400, 3000, 61) * .06; r = np.random.default_rng(62)
        for i in range(14):
            f0 = r.uniform(2200, 4200); t_ = tone(sweep(f0, f0 * r.uniform(1.1, 1.5), .08), .08) * env(int(.08 * SR), .005, .07) * r.uniform(.2, .6)
            for k in range(r.integers(1, 4)):
                p = int((r.uniform(0, d - 1) + k * .12) * SR); out[p:p + len(t_)] += t_[:n - p]
        return norm(out, .25)
    if name == "crowd_bed": return norm(band(noise(d, 250, 2200, 63) * (.6 + .4 * np.sin(x * 1.3) * np.sin(x * .37 + 1)), 250, 2400), .25)
    if name in ("caper", "bounce", "march"):   # plucked cartoon music: bass + staccato chords + light hat, 8 bars looped
        bpm = dict(caper=104, bounce=126, march=112)[name]; beat = 60 / bpm; bars = int(round(d / (beat * 4))); d2 = bars * beat * 4; out = np.zeros(int(d2 * SR) + SR)
        prog = dict(caper=[(110, (220, 261.6, 329.6)), (110, (220, 261.6, 329.6)), (146.8, (220, 293.7, 349.2)), (164.8, (207.7, 246.9, 329.6))],
                    bounce=[(130.8, (261.6, 329.6, 392)), (174.6, (261.6, 349.2, 440)), (196, (246.9, 293.7, 392)), (130.8, (261.6, 329.6, 392))],
                    march=[(98, (196, 246.9, 293.7)), (130.8, (196, 261.6, 329.6)), (146.8, (220, 293.7, 370)), (98, (196, 246.9, 293.7))])[name]
        def pluck(f, dur_, g=1.0, bright=1800): return band(tone(f, dur_, "saw"), 60, bright) * env(int(dur_ * SR), .003, dur_, curve=3.2) * g
        for b in range(bars * 4):
            root, chord = prog[(b // 4) % 4]; p = int(b * beat * SR)
            bt = pluck(root if b % 2 == 0 else root * 1.5, beat * .9, .9, 700); out[p:p + len(bt)] += bt
            if name != "caper" or b % 2 == 1:
                p2 = p + int(beat * .5 * SR)
                for f in chord: ct = pluck(f * 2, beat * .28, .22, 3200); out[p2:p2 + len(ct)] += ct
            if name == "caper" and b % 4 in (0, 3):
                for j, f in enumerate(chord[::-1]): ct = pluck(f * 2, beat * .22, .3, 3600); pj = p + int(j * beat / 3 * SR); out[pj:pj + len(ct)] += ct
            ht = noise(.03, 6000, 12000, 64) * env(int(.03 * SR), .001, .03) * .12; ph = p + int(beat * .5 * SR); out[ph:ph + len(ht)] += ht
            if name == "march" and b % 2 == 1: sn = noise(.09, 300, 4000, 65) * env(int(.09 * SR), .001, .09) * .3; out[p:p + len(sn)] += sn
        return norm(out[:int(d2 * SR)], .4)
    moods = dict(warm=[[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 293.7]],
                 sad=[[220, 261.6, 329.6], [174.6, 220, 261.6], [130.8, 196, 261.6], [196, 246.9, 293.7]],
                 tense=[[110, 164.8, 220], [116.5, 174.6, 233.1], [110, 164.8, 220], [103.8, 155.6, 207.7]],
                 hopeful=[[261.6, 329.6, 392], [196, 293.7, 392], [220, 261.6, 329.6], [174.6, 261.6, 349.2]],
                 epic=[[73.4, 110, 146.8], [87.3, 130.8, 174.6], [65.4, 98, 130.8], [98, 146.8, 196]])
    if name in moods:
        out = np.concatenate([_pad(ch, d / 4, 1400 if name != "epic" else 700) for ch in moods[name]])[:n]
        if name == "epic":
            dr = drum(1.0)
            for b in (0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 11.25): p = int(b * SR); out[p:p + len(dr)] += dr[:n - p] * .9
        return norm(out, .4)
    raise KeyError(f"unknown bed '{name}'")


BEDS = "surface wind room air rain night street battle fire birds crowd_bed drone pulse warm sad tense hopeful epic caper bounce march".split()
MUSIC = set("drone pulse warm sad tense hopeful epic caper bounce march".split())


# ---------------------------------------------------------------- the mix
class Mix:
    """Three layers under the voice: music, ambience and effects. The voice is never changed. Each layer is set to a fixed
    fraction of the voice's own loudness (measured only while it speaks), so the balance is the same in every video."""

    def __init__(self, dur):
        self.dur = dur; self.n = int(dur * SR); self.fx = np.zeros((self.n, 2)); self.amb = np.zeros((self.n, 2)); self.mus = np.zeros((self.n, 2))
        self.vo = None; self.log = []; self.music_ratio, self.amb_ratio, self.fx_ratio = .40, .16, .50; self.levels = {}

    def _add(self, bus, sig, t, gain=1.0, pan=0.0):
        p = int(t * SR)
        if p >= self.n or len(sig) == 0: return
        if p < 0: sig = sig[-p:]; p = 0
        sig = sig[:self.n - p]; a = (pan + 1) * math.pi / 4
        bus[p:p + len(sig), 0] += sig * gain * math.cos(a) * 1.414; bus[p:p + len(sig), 1] += sig * gain * math.sin(a) * 1.414

    def play(self, name, t, gain=1.0, pan=0.0, pitch=None, wet=0.0, **kw):
        """One effect at time t. pan -1..1. wet adds room reverb. Extra kwargs go to the recipe."""
        if name not in RECIPES: raise KeyError(f"unknown sound '{name}'. Have: {sorted(RECIPES)}")
        if pitch is not None and name in ("sfx", "step", "creak", "clang", "smash", "knock", "punch"): kw["pitch"] = pitch
        s = RECIPES[name](**kw)
        if pitch is not None and "pitch" not in kw:
            idx = np.arange(0, len(s), pitch); s = np.interp(idx, np.arange(len(s)), s)
        if wet: s = reverb(s, 1.3, wet)
        self._add(self.fx, s, t, gain, pan); self.log.append((round(t, 2), name))

    def bed(self, name, t0=0.0, t1=None, gain=1.0, fade=1.0, fade_out=None):
        """A looped bed between t0 and t1. Music names go to the music layer, the rest to ambience.
        fade_out=0.05 makes music stop dead (the silence before a twist)."""
        t1 = self.dur if t1 is None else min(t1, self.dur); n = int((t1 - t0) * SR)
        if n <= 0: return
        if ("bed", name) not in _cache: _cache[("bed", name)] = bed_tile(name)
        tile = _cache[("bed", name)]; s = loop_to(tile, n, 1.0) if name not in ("caper", "bounce", "march") else np.tile(tile, n // len(tile) + 1)[:n].copy()
        f = max(1, min(int(fade * SR), n // 2)); fo = max(1, min(int((fade if fade_out is None else fade_out) * SR), n // 2))
        s[:f] *= np.linspace(0, 1, f); s[-fo:] *= np.linspace(1, 0, fo)
        self._add(self.mus if name in MUSIC else self.amb, s, t0, gain); self.log.append((round(t0, 2), "bed:" + name))

    def music_file(self, path, t0=0.0, gain=1.0):
        raw = subprocess.run([ffmpeg(), "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True).stdout
        self._add(self.mus, np.frombuffer(raw, np.float32).astype(float), t0, gain)

    def voice(self, path, at=0.0, gain_db=0.0):
        raw = subprocess.run([ffmpeg(), "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True).stdout
        v = np.frombuffer(raw, np.float32).astype(float) * 10 ** (gain_db / 20)      # one plain gain; nothing else touches the voice
        self.vo = np.zeros(self.n); p = int(at * SR); v = v[:self.n - p]; self.vo[p:p + len(v)] = v

    @staticmethod
    def _rms(x, floor=.02):
        """Loudness while sounding: RMS over the stretches louder than a small fraction of the peak."""
        m = x.mean(1) if x.ndim == 2 else x
        if not len(m) or np.abs(m).max() < 1e-6: return 0.0
        w = int(.05 * SR); e = np.sqrt(np.convolve(m * m, np.ones(w) / w, "same")); g = e > floor * e.max()
        return float(np.sqrt(np.mean(m[g] ** 2))) if g.any() else 0.0

    def master(self):
        fx, amb, mus = self.fx.copy(), self.amb.copy(), self.mus.copy()
        if self.vo is not None and np.abs(self.vo).max() > 1e-5: v_rms, v_pk = self._rms(self.vo), float(np.abs(self.vo).max())
        else: v_rms, v_pk = .10, .7                                                  # no voice: mix as if one were there
        def lock(bus, ratio, cap=None):
            r = self._rms(bus)
            if r <= 0: return bus, 0.0
            g = v_rms * ratio / r
            if cap is not None: g = min(g, cap * v_pk / (np.abs(bus).max() + 1e-9))
            return bus * g, r * g
        mus, lm = lock(mus, self.music_ratio); amb, la = lock(amb, self.amb_ratio); fx, lf = lock(fx, self.fx_ratio, cap=.7)
        self.levels = dict(voice=v_rms, music=lm, ambience=la, fx=lf)
        out = fx + amb + mus
        if self.vo is not None: out = out + self.vo[:, None]
        pk = np.abs(out).max() + 1e-9
        return out * (.89 / pk) if pk > .89 else out                                 # one linear gain for everything: the balance is untouched

    def export(self, path):
        o = (np.clip(self.master(), -1, 1) * 32767).astype("<i2")
        with wave.open(str(path), "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(o.tobytes())
        return path

    def report(self):
        """Numbers to state honestly in the delivery note (the model cannot listen)."""
        def db(x): return 20 * math.log10(max(1e-9, float(np.sqrt(np.mean(np.square(x))))))
        m = self.master(); mono = m.mean(1); F = np.abs(np.fft.rfft(mono[:min(len(mono), SR * 60)])); f = np.fft.rfftfreq(min(len(mono), SR * 60), 1 / SR)
        cen = float((F * f).sum() / (F.sum() + 1e-9))
        L = self.levels; rel = lambda k: (f"{20 * math.log10(L[k] / L['voice']):+.1f} dB" if L.get(k) and L.get("voice") else "none")
        return (f"audio: {self.dur:.1f}s | effects {len([l for l in self.log if not l[1].startswith('bed:')])} | beds {len([l for l in self.log if l[1].startswith('bed:')])} | "
                f"voice {'yes (unchanged)' if self.vo is not None else 'NO VOICE'} | relative to the voice: music {rel('music')}, ambience {rel('ambience')}, effects {rel('fx')} | "
                f"master peak {20 * math.log10(np.abs(m).max() + 1e-9):.1f} dBFS, RMS {db(m):.1f} dBFS, spectral centroid {cen:.0f} Hz")
