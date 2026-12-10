#!/usr/bin/env python3
"""Check this machine can render toon shorts, offline. Prints what works, what is missing, and how long renders will take.
Run once before the first render:  python3 scripts/doctor.py"""
import importlib.util, os, shutil, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ok = True


def have(mod): return importlib.util.find_spec(mod) is not None


def pip(pkg):
    for extra in ([], ["--user"], ["--break-system-packages"]):
        try:
            if subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--retries", "0", "--timeout", "8", *extra, pkg], capture_output=True, timeout=90).returncode == 0: return True
        except Exception: pass
    return False


print("Toon Shorts doctor - a skill created by TechCM")
print(f"  python   {sys.version.split()[0]}   cores {os.cpu_count()}")
for mod, pkg in (("numpy", "numpy"), ("cairo", "pycairo")):
    if not have(mod):
        print(f"  {mod:8s} missing, trying: pip install {pkg} (needs internet; skipped if offline)")
        pip(pkg); importlib.invalidate_caches()
    good = have(mod); ok &= good
    print(f"  {mod:8s} {'OK' if good else 'MISSING  <- required'}")
ff = shutil.which("ffmpeg")
if not ff:
    if not have("imageio_ffmpeg"): pip("imageio-ffmpeg"); importlib.invalidate_caches()
    if have("imageio_ffmpeg"):
        import imageio_ffmpeg; ff = imageio_ffmpeg.get_ffmpeg_exe()
print(f"  ffmpeg   {'OK ' + ff if ff else 'MISSING  <- required'}"); ok &= bool(ff)
if not ok:
    print("\nNOT READY. Rendering needs python3 + numpy + pycairo + ffmpeg. Without them: deliver the script, the voiceover text and the\n"
          "shot plan, and say plainly that this environment cannot render the video.")
    sys.exit(1)

from toonkit import *            # noqa: E402
s, c = layer(900, 330, alpha=False); src(c, "#22303C"); c.paint()
for i, (role, fam) in enumerate(FONTS.items()): text(c, f"{role}: Toon Shorts 123", 30, 44 + i * 42, 32, "#ffffff", role, bold=(role == "cap"))
out = Path.cwd() / "doctor_fonts.png"; s.write_to_png(str(out))
if shutil.which("fc-list"):
    fams = subprocess.run(["fc-list", ":", "family"], capture_output=True, text=True).stdout
    missing = [f"{r} ({f})" for r, f in FONTS.items() if f.split(" Extra")[0] not in fams]
    print(f"  fonts    {'all bundled fonts registered' if not missing else 'NOT found, a system font will stand in: ' + ', '.join(missing)}   (proof: {out})")
else: print(f"  fonts    could not list fonts here; open {out}: the seven lines should each look different")
try:
    from toonkit import audio; n = len(list(unpack("sfx").glob("*.ogg"))); print(f"  sounds   {n} recorded effects unpacked + {len(audio.RECIPES)} synthesized recipes")
except Exception as e: print(f"  sounds   recorded effects not available ({e}); synthesized ones still work")
st = sets.village(); cast = Cast(); cast.add("a", "farmer"); cast.add("b", "woman"); rig = Rig(dict(u=0, look=(0, 1, 0), dist=6, yaw=15), dict(u=1, dist=4))
t0 = time.time()
for i in range(6):
    sf, cx = layer(alpha=False); st.draw(cx, rig.at(i / 6), i / 6, add=[cast("a", (-.5, 0), i / 6, mood="happy"), cast("b", (.6, .2), i / 6, mood="shock", face=-1)], blur=1, focus=6)
per = (time.time() - t0) / 6; jobs = max(1, min(os.cpu_count() or 2, 8)); sf.write_to_png(str(Path.cwd() / "doctor_frame.png"))
print(f"  speed    {per * 1000:.0f} ms per full-size frame on one core (test frame: {Path.cwd() / 'doctor_frame.png'}), {jobs} render job(s)")
for mins in (1, 2, 3):
    full = mins * 1800 * (per * 3 + .05) / jobs / 60          # real shots carry more props, captions, finish and encoding
    print(f"           {mins} min video = {mins * 1800} frames -> about {max(1, full):.0f}-{max(2, full * 2):.0f} min at full size, {max(1, full * .65):.0f}-{max(2, full * 1.3):.0f} min with --fast")
print("\nREADY. Render with:  python3 film.py all --out final.mp4   (add --fast to draw at 720x1280; re-run the same command to resume)")
