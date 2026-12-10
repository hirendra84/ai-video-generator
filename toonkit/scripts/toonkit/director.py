"""Toonkit director: the film object for a toon short. It ties the voice timing, 3D shots, 2D inserts, captions and sound
together so a film file reads like a shot list.

  film = Toon(timing=T, voice="voice.mp3")            # captions come from the timing automatically
  @film.shot(T[0].start, T[1].end, st, [dict(u=0, look=(0, 1.2, 0), dist=5), dict(u=1, dist=3.4)], light="day", blur=1)
  def hook(t):                                        # t = film time in seconds
      return [cast("raju", (0, 0), t, mood="smug", talk=1)]
  film.run()
"""
from . import core as C
from .captions import Captions
from .film import Film
from .world import Rig, light as _light, blend_light


class Toon(Film):
    def __init__(self, timing=None, voice=None, captions=True, caption_style=None, finish="toon", **kw):
        """timing: a Timing (from the voiceover, or Timing.guess(script) before the voice exists). voice: the audio file.
        captions=False for scripts that are not in Roman letters. caption_style: Captions options (emph=[...], size, y)."""
        super().__init__(dur=(timing.duration if timing else None), finish=finish, **kw)
        self.timing = timing; self.caps = None
        if voice: self.voice(voice)
        if timing is not None and captions: self.caps = Captions(timing, **(caption_style or {}))
        self.finish["post"] = self._post

    def _post(self, ctx, surf, T, fi):
        if self.caps: self.caps.draw(ctx, T)

    def shot(self, t0, t1, stage, cam, light=None, name=None, trans="fade", td=0.22, blur=0, focus=None, far=None, over=None, hand=0.35):
        """A 3D shot from t0 to t1 (film seconds) in a Stage.
        cam: a Rig, one key dict, or a list of key dicts (see Rig). light: a preset name, a dict, or a function of film
        time (use blend_light for time passing). blur 1-3 = soft background behind `focus` metres (default: the distance to
        the point the camera looks at). over(ctx, t, cam): 2D drawing on top (fx.rain, fx.focus_lines...).
        trans = how the shot ARRIVES: fade (quick dissolve, the default) | cut | white (time jump) | whip | whipr | push |
        zoom | dip | wipe | iris. td = transition length in seconds.
        The decorated function gets film time t and returns the list of actors / moving props / effects for that frame."""
        rig = cam if isinstance(cam, Rig) else Rig(*(cam if isinstance(cam, (list, tuple)) else [cam]), hand=hand, seed=len(self.scenes) + 1)
        rig.bind(t0, t1)

        def deco(fn):
            def scene(ctx, lt, S):
                T = S.T; L = light(T) if callable(light) else light; c = rig.at(T)
                f = focus(T) if callable(focus) else focus
                if blur and f is None: f = float(((c.look - c.pos) ** 2).sum() ** .5)
                stage.draw(ctx, c, T, light=L, add=(fn(T) if fn else None) or [], focus=f, blur=blur, far=far)
                if over: over(ctx, T, c)
            self.scene(t0, t1, scene, name=name or (fn.__name__ if fn else "shot"), trans=trans, td=td)
            scene.rig = rig
            return fn
        return deco

    def insert(self, t0, t1, name=None, trans="fade", td=0.22):
        """A flat 2D shot (newspaper, order, calendar, phone, cutaway, time card). The function gets (ctx, t) with ctx
        already in 1080 x 1920 design coordinates and t = film time."""
        def deco(fn):
            def scene(ctx, lt, S):
                C.design(ctx); fn(ctx, S.T)
            self.scene(t0, t1, scene, name=name or fn.__name__, trans=trans, td=td); return fn
        return deco

    def music(self, name, t0=0.0, t1=None, gain=1.0, stop_dead=False):
        """A music bed (caper | bounce | march | warm | sad | tense | hopeful | epic | drone | pulse).
        stop_dead=True cuts it instantly at t1: the half-second of silence before the twist line."""
        return self.bed(name, t0, t1, gain, **(dict(fade_out=.05) if stop_dead else {}))

    def steps(self, plants, surface="grass", gain=0.6, pan=0.0):
        """Footstep sounds on the exact frames the feet land: film.steps(walk(...)["plants"], "wood").
        surface: grass | concrete | wood | carpet."""
        for i, p in enumerate(plants): self.cue(p - .02, "step", surface=surface, i=i, gain=gain, pan=pan)
        return self

    def check(self):
        """Shot-list sanity: gaps, overlaps, shots that run too long without a change. Prints warnings; returns their count."""
        n = 0; S = sorted(self.scenes, key=lambda s: s.t0)
        for a, b in zip(S, S[1:]):
            if b.t0 > a.t1 + .05: print(f"WARNING gap {a.t1:.2f}-{b.t0:.2f}s after '{a.name}': the frame would freeze on the last shot"); n += 1
            if b.t0 < a.t1 - .05: print(f"WARNING overlap: '{b.name}' starts at {b.t0:.2f}s before '{a.name}' ends at {a.t1:.2f}s"); n += 1
        for s in S:
            if s.dur > 6.5: print(f"WARNING '{s.name}' runs {s.dur:.1f}s: split it or make sure its camera has 2+ moves (aim for a change every 2-4s)"); n += 1
        if self.timing and S and abs(S[-1].t1 - self.timing.duration) > .6: print(f"WARNING last shot ends at {S[-1].t1:.2f}s but the voice lasts {self.timing.duration:.2f}s"); n += 1
        print(f"shots: {len(S)} | length {self.dur:.1f}s | average {self.dur / max(1, len(S)):.1f}s per shot | warnings {n}")
        return n

    def thumb(self, t, text="", out="thumb.png", color="#FFE14A"):
        """A thumbnail from the film itself: the frame at time t without captions, plus 2-3 words of hook text at the top."""
        caps, self.caps = self.caps, None; fo, self.fade_out = self.fade_out, 0
        surf = self.frame(min(self.frames - 1, int(t * self.fps))); self.caps, self.fade_out = caps, fo
        import cairo; ctx = cairo.Context(surf); W, H, U = C.W, C.H, C.U
        if text:
            lines = text.upper().split("|") if "|" in text else ([text.upper()] if len(text) < 13 else [" ".join(text.upper().split()[:len(text.split()) // 2]), " ".join(text.upper().split()[len(text.split()) // 2:])])
            size = min(210 * U, *(C.fit(ctx, l, W * .9, "display", 210 * U) for l in lines)); y = H * .1 + size * .6
            for l in lines:
                C.font(ctx, "display", size); e = ctx.text_extents(l); x = W / 2 - e.x_advance / 2
                ctx.move_to(x, y); ctx.text_path(l); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.set_source_rgb(.06, .05, .08); ctx.set_line_width(size * .16); ctx.stroke_preserve(); C.src(ctx, color); ctx.fill()
                y += size * 1.08
        surf.write_to_png(str(self.dir / out)); print("thumbnail:", self.dir / out)

    def run(self, argv=None):
        import sys
        a = [x for x in (sys.argv[1:] if argv is None else argv) if x not in ("--fast", "--draft")]
        if a and a[0] == "check": return self.check()
        if a and a[0] == "thumb": return self.thumb(float(a[1]), a[2] if len(a) > 2 else "")
        if a and a[0] in ("all", "render", "storyboard"): self.check()
        return super().run(a)
