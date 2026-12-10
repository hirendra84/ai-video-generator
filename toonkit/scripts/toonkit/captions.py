"""Toonkit captions: the one-or-two-word captions that pop in the middle of the frame in time with the voice.

Look: heavy rounded white letters, thick black outline, soft drop shadow, lower third of the frame (about 69 % down),
one to two words at a time, a quick pop on every change. Words listed in emph are drawn in yellow.
Roman script only (English, Hinglish, any Latin-alphabet language): the drawing library cannot shape Devanagari or
other complex scripts, so for those turn captions off (captions=False) and let the platform's own captions do it.
"""
import re

from . import core as C
from .core import cairo


def chunks(words, max_words=2, max_chars=13):
    """Group timed words into caption chunks: at most max_words, never across a sentence or a punctuation pause."""
    out, cur = [], []
    def flush():
        if cur: out.append((" ".join(w[0] for w in cur), cur[0][1], cur[-1][2], cur[0][3])); cur.clear()
    for w in words:
        txt = w[0].strip("\"“”‘’()[]")
        if not re.search(r"\w", txt): continue
        w = (txt,) + tuple(w[1:])
        if cur and (w[3] != cur[-1][3] or len(cur) >= max_words or len(" ".join(x[0] for x in cur)) + 1 + len(txt) > max_chars): flush()
        cur.append(w)
        if re.search(r"[,.;:!?…—]$", txt): flush()
    flush()
    return out


class Captions:
    def __init__(self, timing, max_words=2, max_chars=13, y=0.69, size=84, emph=(), color="#FFFFFF", emph_color="#FFE14A", upper=False, hold=0.55):
        """timing: a Timing. y: height as a fraction of the frame. size in design pixels (1080 wide). emph: words to colour.
        hold: how long a chunk may stay after its last word when nothing follows (a pause)."""
        self.items = chunks(timing.words(), max_words, max_chars); self.y, self.size, self.color, self.emph_color, self.upper, self.hold = y, size, color, emph_color, upper, hold
        self.emph = {re.sub(r"\W", "", e.lower()) for e in emph}

    def at(self, T):
        it = self.items
        for i, (txt, a, b, si) in enumerate(it):
            nxt = it[i + 1][1] if i + 1 < len(it) else b + self.hold
            if a - .02 <= T < min(nxt, b + self.hold): return txt, T - a
        return None

    def draw(self, ctx, T):
        hit = self.at(T)
        if not hit: return
        txt, age = hit; txt = txt.upper() if self.upper else txt; U = C.U; W, H = C.W, C.H
        size = self.size * U; size = C.fit(ctx, txt, W * .86, "cap", size, True)
        pop = .82 + .18 * C.back_out(C.clamp(age / .10), 2.2); size *= pop
        C.font(ctx, "cap", size, True); e = ctx.text_extents(txt); x = W / 2 - e.x_advance / 2; y = H * self.y + size * .35
        ctx.save(); ctx.set_line_join(cairo.LINE_JOIN_ROUND)
        ctx.move_to(x + size * .03, y + size * .07); ctx.text_path(txt); ctx.set_source_rgba(0, 0, 0, .35); ctx.set_line_width(size * .24); ctx.stroke()     # soft shadow
        ctx.move_to(x, y); ctx.text_path(txt); ctx.set_source_rgb(.06, .05, .08); ctx.set_line_width(size * .2); ctx.stroke()                                 # outline
        cx = x
        for wd in txt.split(" "):                                                                                                                             # fill, word by word (emphasis colour)
            key = re.sub(r"\W", "", wd.lower()); ctx.move_to(cx, y); C.src(ctx, self.emph_color if key in self.emph else self.color); ctx.show_text(wd)
            cx += ctx.text_extents(wd + " ").x_advance
        ctx.new_path(); ctx.restore()
