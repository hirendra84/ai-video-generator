// Generated from real Orus TTS durations (ffprobe) + 0.6s buffer per scene, at 30fps.
// HACKER: real measured durations. TRAIN/VENDING: placeholder frames — narration
// generation was blocked by the Gemini TTS free-tier daily quota (HTTP 429) on
// 2026-12-10; regenerate with gen_day2_audio.py after quota reset, which will
// overwrite this file with real timings for all three reels.
export const HACKER_FRAMES = [166, 197, 188, 195, 204, 261];
export const HACKER_TOTAL = 1211; // 40.4s
// hacker audio durations (s): [4.93, 5.97, 5.65, 5.89, 6.21, 8.09]
export const TRAIN_FRAMES = [180, 210, 200, 200, 230, 240];
export const TRAIN_TOTAL = 1260; // placeholder
export const VENDING_FRAMES = [180, 200, 180, 210, 180, 240];
export const VENDING_TOTAL = 1190; // placeholder
