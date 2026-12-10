"""Voiceover timing: find where every sentence of the script is spoken, so pictures, captions and sounds land on the words.

  python3 scripts/align.py vo.mp3 script.txt        -> prints a table and writes timing.json
  python3 scripts/align.py --estimate script.txt    -> timing.json guessed from the text (storyboards before the voice exists)
In a film file:  T = Timing.load("timing.json");  T[4].start;  T.at("cobra");  T.words() for the captions
"""
import json, re, shutil, subprocess, sys
from pathlib import Path


def _ff():
    from .film import ffmpeg
    return ffmpeg()


def duration(path):
    if shutil.which("ffprobe"):
        o = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True).stdout
        try: return float(o.strip())
        except ValueError: pass
    e = subprocess.run([_ff(), "-i", str(path)], capture_output=True, text=True).stderr
    h, m, s = re.search(r"Duration: (\d+):(\d+):([\d.]+)", e).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)


def silences(path, noise_db=-35, d=0.2):
    e = subprocess.run([_ff(), "-i", str(path), "-af", f"silencedetect=noise={noise_db}dB:d={d}", "-f", "null", "-"], capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r"silence_start: (-?[\d.]+)", e)]; en = [float(x) for x in re.findall(r"silence_end: (-?[\d.]+)", e)]
    return list(zip(st, en + [None] * (len(st) - len(en))))


def sentences(text):
    text = re.sub(r"<[^>]+>|\[[^\]]+\]", " ", text)                   # drop <break/> and [tags]
    parts = re.split(r"(?<!\.\.)(?<=[.!?।])\s+|\n+", text)          # "..." and "…" are pauses inside a sentence, not sentence ends
    return [p.strip() for p in parts if re.search(r"\w", p)]


def weight(s):
    """Rough spoken length of a sentence: syllables for Roman text, letters for Devanagari, extra for digits and pauses."""
    w = 0
    for word in s.split():
        if re.search(r"[ऀ-ॿ]", word): w += max(1, len(re.findall(r"[ऄ-हक़-ॡ]", word)) - len(re.findall("्", word)))
        elif re.search(r"\d", word): w += 2 * len(re.findall(r"\d", word))
        else: w += max(1, len(re.findall(r"[aeiouy]+", word.lower())))
    return w + 0.6 * len(re.findall(r"[,;:—-]", s))


def align(text, vo, noise_db=-35, d=0.2):
    """Sentence start/end times. Spreads sentences over the spoken stretches by length, then snaps starts to real pauses."""
    S = sentences(text); D = duration(vo); sil = [(a, b if b is not None else D) for a, b in silences(vo, noise_db, d)]
    if len(sil) < max(2, len(S) // 3):                                 # tight delivery: listen harder
        sil = [(a, b if b is not None else D) for a, b in silences(vo, noise_db + 3, 0.14)]
    speech, t = [], 0.0
    for a, b in sil:
        if a > t + .02: speech.append((t, a))
        t = b
    if D > t + .02: speech.append((t, D))
    tot = sum(b - a for a, b in speech) or D; W = [weight(s) for s in S]; TW = sum(W) or 1
    def spot(fr):
        x = fr * tot
        for a, b in speech:
            if x <= b - a: return a + x
            x -= b - a
        return D
    # Sentence starts: pick one real pause per sentence boundary. Long pauses are sentence ends far more often than short
    # ones (commas, "..."), so each choice trades closeness to the expected time against the length of the pause.
    first = speech[0][0] if speech else 0.0; G, c = [], 0
    for w in W: G.append(spot(c / TW)); c += w
    cand = [(b, b - a) for a, b in sil if b > first + .05 and b < D - .05]; N, M = len(S), len(cand); starts = [round(first, 2)]
    if N > 1 and M:
        INF = 1e9; lam = 2.6
        def cost(i, j):
            t, d = cand[j]; e = abs(t - G[i]); return e + (3.0 if e > 1.6 else 0.0) - lam * min(d, .8)
        best = [[INF] * M for _ in range(N)]; back = [[-1] * M for _ in range(N)]
        for j in range(M): best[1][j] = cost(1, j)
        for i in range(2, N):
            run, arg = INF, -1
            for j in range(M):
                if j > 0 and best[i - 1][j - 1] < run: run, arg = best[i - 1][j - 1], j - 1
                if arg >= 0: best[i][j] = run + cost(i, j); back[i][j] = arg
        if N - 1 <= M and min(best[N - 1]) < INF / 2:
            j = min(range(M), key=lambda q: best[N - 1][q]); pick = [0] * N
            for i in range(N - 1, 0, -1): pick[i] = j; j = back[i][j]
            starts += [round(cand[pick[i]][0] if abs(cand[pick[i]][0] - G[i]) < 2.5 else G[i], 2) for i in range(1, N)]
        else: starts += [round(min((t for t, d in cand), key=lambda e: abs(e - g)) if cand else g, 2) for g in G[1:]]
    else: starts += [round(g, 2) for g in G[1:]]
    for i in range(1, len(starts)):                                    # keep order
        if starts[i] <= starts[i - 1]: starts[i] = round(starts[i - 1] + .25, 2)
    out = []
    for i, s in enumerate(S):
        nxt = starts[i + 1] if i + 1 < len(S) else D
        pause = max((b - a for a, b in sil if starts[i] < a <= nxt), default=0)
        out.append(dict(i=i, text=s, start=starts[i], end=round(nxt, 2), pause_after=round(pause, 2)))
    return dict(duration=round(D, 2), sentences=out, silences=[(round(a, 2), round(b, 2)) for a, b in sil])


def estimate(text, wps=2.6, gap=0.28, lead=0.15):
    """Timing guessed from the text alone: about wps words a second with a short pause after every sentence.
    Hinglish and Hindi narration ~2.5-2.7 words/s, English ~2.9-3.3. Only for storyboards and examples; the real
    voiceover always replaces it."""
    S = sentences(text); W = [weight(s) for s in S]; n_words = sum(len(s.split()) for s in S); speak = n_words / wps
    per = speak / (sum(W) or 1); t = lead; out = []
    for i, s in enumerate(S):
        d = W[i] * per; out.append(dict(i=i, text=s, start=round(t, 2), end=round(t + d + gap, 2), pause_after=gap)); t += d + gap
    return dict(duration=round(t + .3, 2), sentences=out, silences=[], estimated=True)


class _S:
    def __init__(self, d): self.__dict__.update(d); self.dur = self.end - self.start


class Timing:
    """Loaded timing.json. T[i] = sentence i (.start .end .dur .text). T.at('phrase') = when that phrase is spoken."""

    def __init__(self, data): self.duration = data["duration"]; self.s = [_S(x) for x in data["sentences"]]; self.estimated = bool(data.get("estimated"))
    @classmethod
    def load(cls, path): return cls(json.load(open(path, encoding="utf-8")))
    @classmethod
    def guess(cls, text, wps=2.6): return cls(estimate(text, wps))

    def find(self, phrase, nth=0):
        """The sentence that contains a phrase (so shots can be cut by meaning, not by counting sentences)."""
        hits = [s for s in self.s if phrase.lower() in s.text.lower()]
        if not hits: raise KeyError(f"'{phrase}' is not in the script")
        return hits[min(nth, len(hits) - 1)]

    def words(self):
        """Every spoken word with its own start and end: [(word, start, end, sentence index)]. Words share their
        sentence's speaking time by length (syllables), commas get a small pause."""
        out = []
        for s in self.s:
            toks = re.sub(r"<[^>]+>|\[[^\]]+\]", " ", s.text).split()
            if not toks: continue
            w = [weight(x) + (.9 if re.search(r"[,;:—]$", x) else 0) + (.5 if re.search(r"\.\.\.$|…$", x) else 0) for x in toks]
            span = max(.2, s.dur - min(s.pause_after, s.dur * .5)); tot = sum(w) or 1; t = s.start
            for x, k in zip(toks, w):
                d = span * k / tot; out.append((x, round(t, 3), round(t + d, 3), s.i)); t += d
        return out
    def __getitem__(self, i): return self.s[i]
    def __len__(self): return len(self.s)

    def at(self, phrase, nth=0):
        """Time a word or phrase is spoken (estimated inside its sentence by position). Sync marks, stamps and hits to this."""
        hits = [s for s in self.s if phrase.lower() in s.text.lower()]
        if not hits: raise KeyError(f"'{phrase}' is not in the script")
        s = hits[min(nth, len(hits) - 1)]; k = s.text.lower().index(phrase.lower()) / max(1, len(s.text))
        return round(s.start + (s.dur - min(s.pause_after, s.dur * .5)) * k, 2)


def main():
    if len(sys.argv) < 3: sys.exit("usage: align.py voiceover.mp3 script.txt [--out timing.json] [--noise -35] [--d 0.2]\n       align.py --estimate script.txt [--wps 2.6] [--out timing.json]")
    a = sys.argv; opt = lambda k, d: a[a.index(k) + 1] if k in a else d
    if a[1] == "--estimate": r = estimate(Path(a[2]).read_text(encoding="utf-8"), float(opt("--wps", 2.6)))
    else: r = align(Path(a[2]).read_text(encoding="utf-8"), a[1], float(opt("--noise", -35)), float(opt("--d", 0.2)))
    out = opt("--out", "timing.json"); json.dump(r, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{'ESTIMATED timing' if r.get('estimated') else 'voiceover'} {r['duration']}s, {len(r['sentences'])} sentences, {len(r['silences'])} pauses -> {out}")
    for s in r["sentences"]: print(f"{s['i']:>3} | {s['start']:7.2f} - {s['end']:7.2f} | pause {s['pause_after']:.2f} | {s['text'][:90]}")
