# Credits and licences

**Toon Shorts is a skill created by TechCM.**

TechCM Creative - Toon Shorts is released under the MIT licence (`LICENSE.txt`). The engine (`scripts/toonkit/`) is written from scratch in Python so that it runs offline with no browser, GPU or downloads.

## Bundled

| What | Where | Licence |
|---|---|---|
| Sound effects by Kenney (kenney.nl), "RPG Audio" and "Impact Sounds" packs | `assets/sfx.json` | Creative Commons Zero (CC0) |
| Poppins Bold and ExtraBold (c) 2020 The Poppins Project Authors | `assets/fonts.json` | SIL Open Font License 1.1 |
| Anton (c) 2020 The Anton Project Authors | `assets/fonts.json` | SIL OFL 1.1 |
| Barlow Condensed (c) 2017 The Barlow Project Authors | `assets/fonts.json` | SIL OFL 1.1 |
| IM Fell English (c) 2010 Igino Marini | `assets/fonts.json` | SIL OFL 1.1 |
| Kalam (c) 2014 Indian Type Foundry | `assets/fonts.json` | SIL OFL 1.1 |
| Special Elite (c) 2010 Brian J. Bonislawsky DBA Astigmatic | `assets/fonts.json` | Apache License 2.0 |

Licence texts: `licenses/OFL-1.1.txt`, `licenses/Apache-2.0.txt`.

## Studied (ideas re-implemented, no code or artwork copied)

| Source | What this skill learned from it |
|---|---|
| The "cartoon-audio-short" skill and its playbook (the three.js cartoon-short kit) | The stage order (ideas -> script -> voiceover -> video), look-check before rendering, music and effects held at a fixed level under an untouched voice, music stopping before the twist |
| claude-animated-shorts by mromidev (MIT) | The idea of flat character "cards" standing in a 3D toon world, and its vocabulary of poses and expressions |
| Reference story shorts in this genre supplied by the user | Pace, shot variety, tall-frame staging, caption style and story shape, recorded as patterns in `references/style-bible.md`. No story, character, shot or line from them is reproduced. |
| Manim (3Blue1Brown; Manim Community), MIT | Rate functions and lagged starts |
| Robert Penner's easing equations, BSD | Ease, back, elastic and bounce curves |
| The twelve principles of animation (Thomas and Johnston) | Anticipation, overshoot, follow-through, secondary action |

The character build, sets, props, effects, captions, sound recipes and the software renderer in this skill are original work for TechCM Creative.
