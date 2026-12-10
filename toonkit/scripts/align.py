#!/usr/bin/env python3
"""Sentence timings: python3 align.py vo.mp3 script.txt [--out timing.json]  |  python3 align.py --estimate script.txt"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from toonkit.timing import main
main()
