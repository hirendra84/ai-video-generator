#!/usr/bin/env python3
"""Generate Hindi narration audio with Google Gemini TTS.

Reads the API key from the GEMINI_API_KEY environment variable (never
hardcode a key in code or commit one to a repository).

The input script is Markdown/plain text. Emotion tags on their own line,
e.g. [dramatic], [tense], [intrigue], [realization], [confident], are
treated as delivery directions for the lines that follow them and are not
spoken. The script is split into a small number of chunked requests
(default: aim for ~3 chunks) so a full reel fits inside the Gemini
free-tier daily request cap.

Examples:
    export GEMINI_API_KEY="your-key-from-google-ai-studio"
    python3 tools/gemini_tts.py scripts-examples/script-train-late.md \
        --out voice.wav
    python3 tools/gemini_tts.py script.md --out voice.mp3 --voice Orus
    python3 tools/gemini_tts.py script.md --dry-run   # show chunks only

Uses only the Python standard library. ffmpeg is used opportunistically
to convert WAV -> MP3 when the output filename ends in .mp3.
"""

import argparse
import base64
import io
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
import wave

API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
DEFAULT_MODEL = "gemini-2.5-flash-preview-tts"
DEFAULT_VOICE = "Orus"
DEFAULT_LANGUAGE = "hi-IN"
SAMPLE_RATE = 24000  # Gemini TTS returns 24 kHz 16-bit mono PCM.

TAG_RE = re.compile(r"^\s*\[([a-zA-Z][a-zA-Z _-]*)\]\s*$")
HEADING_RE = re.compile(r"^\s*#.*$")


def parse_script(text):
    """Return a list of (style_direction, spoken_text) sections.

    If the file opens with a Markdown header block ended by a ``---``
    rule (as the bundled script examples do), everything up to that rule
    is treated as documentation, not narration.
    """
    raw_lines = text.splitlines()
    for i, raw in enumerate(raw_lines[:15]):
        if raw.strip() == "---":
            raw_lines = raw_lines[i + 1:]
            break
    sections = []
    style = "natural, engaging storyteller"
    lines = []
    for raw in raw_lines:
        line = raw.strip()
        if not line or line == "---" or HEADING_RE.match(line):
            continue
        m = TAG_RE.match(line)
        if m:
            if lines:
                sections.append((style, " ".join(lines)))
                lines = []
            style = m.group(1).strip().lower()
            continue
        # Strip simple Markdown emphasis; keep the words themselves.
        lines.append(re.sub(r"[*_`]+", "", line))
    if lines:
        sections.append((style, " ".join(lines)))
    return [(s, t) for s, t in sections if t]


def chunk_sections(sections, target_chunks=3, max_words=140):
    """Group sections into about ``target_chunks`` requests.

    A chunk is a list of (style, text) parts; style changes inside a
    chunk are passed to the model as inline delivery cues, so emotion
    tags do not each cost a request. Keeping the request count low
    matters: the Gemini free tier allows roughly 10 TTS requests per
    day, so ~3 chunks per reel allows 3 reels a day.
    """
    # Flatten to pieces, splitting only sections longer than max_words.
    pieces = []
    for style, text in sections:
        if len(text.split()) <= max_words:
            pieces.append((style, text))
            continue
        buf = []
        for sent in re.split(r"(?<=[।.!?])\s+", text):
            if buf and len(" ".join(buf + [sent]).split()) > max_words:
                pieces.append((style, " ".join(buf)))
                buf = [sent]
            else:
                buf.append(sent)
        if buf:
            pieces.append((style, " ".join(buf)))

    # Partition the pieces into exactly k contiguous chunks, minimising
    # the largest chunk (classic DP), so the request count is predictable.
    k = max(1, min(target_chunks, len(pieces)))
    counts = [len(t.split()) for _, t in pieces]
    prefix = [0]
    for c in counts:
        prefix.append(prefix[-1] + c)
    INF = float("inf")
    # dp[i][j] = best (smallest possible largest chunk) for first i
    # pieces split into j chunks; cut[i][j] = start index of last chunk.
    dp = [[INF] * (k + 1) for _ in range(len(pieces) + 1)]
    cut = [[0] * (k + 1) for _ in range(len(pieces) + 1)]
    dp[0][0] = 0
    for i in range(1, len(pieces) + 1):
        for j in range(1, k + 1):
            for m in range(j - 1, i):
                cost = max(dp[m][j - 1], prefix[i] - prefix[m])
                if cost < dp[i][j]:
                    dp[i][j], cut[i][j] = cost, m
    chunks, i, j = [], len(pieces), k
    while j > 0:
        m = cut[i][j]
        chunks.append(pieces[m:i])
        i, j = m, j - 1
    chunks.reverse()
    return chunks


def chunk_label(chunk):
    styles = []
    for style, _ in chunk:
        if style not in styles:
            styles.append(style)
    words = sum(len(t.split()) for _, t in chunk)
    return "+".join(styles), words


def synthesize(api_key, model, voice, language, chunk):
    """One TTS request. Returns raw PCM bytes (24 kHz, 16-bit, mono).

    ``chunk`` is a list of (style, text) parts; styles are given to the
    model as inline delivery cues in square brackets.
    """
    cued = "\n".join(f"[{style}] {text}" for style, text in chunk)
    prompt = (
        "Read the following Hindi narration aloud at a brisk storyteller "
        "pace. The words in square brackets are delivery directions for "
        "the lines that follow them — follow them, but do not speak "
        f"them. Speak only the narration text, nothing else:\n\n{cued}"
    )
    body = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "languageCode": language,
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": voice}
                },
            },
        },
    }
    req = urllib.request.Request(
        f"{API_BASE}/{model}:generateContent",
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:500]
        if e.code == 429:
            raise SystemExit(
                "Gemini TTS quota exceeded (HTTP 429). The free tier "
                "allows roughly 10 requests/day; wait for the daily "
                "reset or use a key from a project with more quota. "
                f"Details: {detail}"
            )
        raise SystemExit(f"Gemini TTS request failed (HTTP {e.code}): {detail}")
    try:
        b64 = payload["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]
    except (KeyError, IndexError, TypeError):
        raise SystemExit(f"Unexpected Gemini TTS response: {json.dumps(payload)[:500]}")
    return base64.b64decode(b64)


def write_wav(path, pcm_chunks):
    with wave.open(path, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(SAMPLE_RATE)
        for pcm in pcm_chunks:
            wav.writeframes(pcm)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("script", help="Script file (.md/.txt), emotion tags supported")
    ap.add_argument("--out", default="voice.wav", help="Output audio (.wav or .mp3)")
    ap.add_argument("--voice", default=DEFAULT_VOICE, help="Gemini voice name (default: Orus)")
    ap.add_argument("--language", default=DEFAULT_LANGUAGE, help="Language code (default: hi-IN)")
    ap.add_argument("--model", default=DEFAULT_MODEL, help="Gemini TTS model")
    ap.add_argument("--chunks", type=int, default=3,
                    help="Target number of TTS requests (default: 3)")
    ap.add_argument("--dry-run", action="store_true",
                    help="Print the planned chunks and exit (no API call)")
    args = ap.parse_args(argv)

    with open(args.script, encoding="utf-8") as fh:
        sections = parse_script(fh.read())
    if not sections:
        raise SystemExit(f"No narration text found in {args.script}")
    chunks = chunk_sections(sections, target_chunks=args.chunks)

    print(f"{len(sections)} section(s) -> {len(chunks)} TTS request(s)")
    for i, chunk in enumerate(chunks, 1):
        styles, words = chunk_label(chunk)
        print(f"  chunk {i}: [{styles}] {words} words")
    if args.dry_run:
        return 0

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise SystemExit(
            "GEMINI_API_KEY is not set. Create a key in Google AI Studio "
            "(https://aistudio.google.com/apikey) and export it:\n"
            "  export GEMINI_API_KEY=\"your-key\""
        )

    pcm_chunks = []
    for i, chunk in enumerate(chunks, 1):
        styles, _ = chunk_label(chunk)
        print(f"Requesting chunk {i}/{len(chunks)} [{styles}] ...")
        pcm_chunks.append(
            synthesize(api_key, args.model, args.voice, args.language, chunk)
        )

    out = args.out
    if out.lower().endswith(".mp3"):
        if shutil.which("ffmpeg"):
            wav_path = out[:-4] + ".wav"
            write_wav(wav_path, pcm_chunks)
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-i", wav_path,
                 "-codec:a", "libmp3lame", "-q:a", "3", out],
                check=True,
            )
            os.remove(wav_path)
        else:
            out = out[:-4] + ".wav"
            print("ffmpeg not found; writing WAV instead.", file=sys.stderr)
            write_wav(out, pcm_chunks)
    else:
        write_wav(out, pcm_chunks)

    total_seconds = sum(len(p) for p in pcm_chunks) / (SAMPLE_RATE * 2)
    print(f"Wrote {out} ({total_seconds:.1f}s of narration, "
          f"{len(chunks)} request(s) used)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
