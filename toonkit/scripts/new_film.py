#!/usr/bin/env python3
"""Start a new video from the worked example.
  python3 scripts/new_film.py <folder>
Creates <folder>/film.py wired to this skill. Put script.txt (the exact voiceover text), the voiceover (voice.mp3 / .wav /
.m4a) and timing.json (from scripts/align.py) in the same folder, replace the example's cast, props and shots, then run
  python3 <folder>/film.py check | storyboard | stills t1,t2,... | all --out final.mp4"""
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
if len(sys.argv) < 2: sys.exit(__doc__)
folder = Path(sys.argv[1]); folder.mkdir(parents=True, exist_ok=True)
src = (SKILL / "examples" / "demo_film.py").read_text(encoding="utf-8").splitlines()
src = [f'SKILL = Path(r"{SKILL}")' if l.startswith("SKILL = ") else l for l in src]
(folder / "film.py").write_text("\n".join(src) + "\n", encoding="utf-8")
if not (folder / "script.txt").exists(): (folder / "demo_script.txt").write_text((SKILL / "examples" / "demo_script.txt").read_text(encoding="utf-8"), encoding="utf-8")
print(f"created {folder / 'film.py'} from the worked example. Next: python3 {folder / 'film.py'} storyboard --draft")
