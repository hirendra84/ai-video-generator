// One theme object for the whole project (skill rule: never inline hex/easings in components)
export const theme = {
  colors: {
    navy: "#0b1e3a",
    navyDeep: "#071426",
    navyLight: "#12325e",
    orange: "#ff8c42",
    orangeDark: "#e56b1f",
    teal: "#2ec4b6",
    tealDark: "#15917f",
    white: "#ffffff",
    pillBg: "rgba(255,255,255,0.14)",
    subtitleBg: "rgba(0,0,0,0.85)",
    red: "#ff5252",
    green: "#7bd88f",
    dimBlock: "#8a5a2b",
  },
  font: {
    family: "Arial, Helvetica, sans-serif",
    labelSize: 30,
    subtitleSize: 29,
  },
  spring: {
    snappy: { damping: 12, stiffness: 160, mass: 0.7 },
    soft: { damping: 16, stiffness: 90, mass: 0.9 },
    bouncy: { damping: 9, stiffness: 140, mass: 0.8 },
  },
} as const;

// Scene timing: real Gemini TTS (Orus voice) durations measured with ffprobe + 0.35s buffer each, at 30fps
// scene audio durations (s): 5.091, 7.771, 4.291, 7.691, 5.931, 9.571
export const FPS = 30;
export const SCENE_FRAMES = [164, 244, 140, 242, 189, 298];
export const TOTAL_FRAMES = SCENE_FRAMES.reduce((a, b) => a + b, 0); // 1277 frames = 42.6s
