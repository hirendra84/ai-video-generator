import React from "react";
import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";
import { theme } from "./theme";
import { Character } from "./scenes/TwoDScenes";
import { HACKER_FRAMES, TRAIN_FRAMES, VENDING_FRAMES } from "./day2-data";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

const C = theme.colors;
const FONT = theme.font.family;

// ---------------- SVG icon set (flat, geometric, no emoji) ----------------
const Icon: React.FC<{ name: string; size?: number; color?: string }> = ({
  name,
  size = 190,
  color = C.teal,
}) => {
  const s = color;
  const common = {
    fill: "none",
    stroke: s,
    strokeWidth: 9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  const paths: Record<string, React.ReactNode> = {
    alert: (
      <>
        <path d="M100 22 L188 176 H12 Z" {...common} fill={C.red} stroke="none" />
        <rect x="93" y="82" width="14" height="52" fill="#fff" />
        <circle cx="100" cy="152" r="8" fill="#fff" />
      </>
    ),
    lock: (
      <>
        <rect x="42" y="92" width="116" height="88" rx="14" fill={s} />
        <path d="M62 92 V64 a38 38 0 0 1 76 0 V92" {...common} />
        <circle cx="100" cy="126" r="11" fill="#0b1e3a" />
        <rect x="95" y="126" width="10" height="24" fill="#0b1e3a" />
      </>
    ),
    keyOff: (
      <>
        <circle cx="74" cy="74" r="34" {...common} />
        <path d="M98 98 L168 168 M140 140 L162 118 M118 118 L140 96" {...common} />
        <path d="M28 28 L172 172" stroke={C.red} strokeWidth="13" strokeLinecap="round" />
      </>
    ),
    key: (
      <>
        <circle cx="74" cy="74" r="34" {...common} />
        <path d="M98 98 L168 168 M140 140 L162 118 M118 118 L140 96" {...common} />
      </>
    ),
    money: (
      <>
        <rect x="22" y="56" width="156" height="88" rx="12" fill={s} />
        <circle cx="100" cy="100" r="24" fill="#0b1e3a" opacity="0.35" />
        <text x="100" y="114" textAnchor="middle" fontSize="34" fontWeight="800" fill="#0b1e3a" fontFamily={FONT}>
          ₹
        </text>
        <path d="M22 78 h156 M22 122 h156" stroke="#0b1e3a" strokeWidth="4" opacity="0.3" />
      </>
    ),
    shield: (
      <>
        <path
          d="M100 14 L168 38 V96 C168 142 138 168 100 184 C62 168 32 142 32 96 V38 Z"
          fill={s}
          opacity="0.92"
        />
        <path d="M66 100 L90 124 L136 72" stroke="#0b1e3a" strokeWidth="13" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
    train: (
      <>
        <rect x="46" y="26" width="108" height="112" rx="18" fill={s} />
        <rect x="62" y="44" width="76" height="40" rx="8" fill="#0b1e3a" opacity="0.55" />
        <circle cx="74" cy="112" r="9" fill="#fff" />
        <circle cx="126" cy="112" r="9" fill="#fff" />
        <path d="M62 156 L38 186 M138 156 L162 186 M52 172 H148" {...common} strokeWidth="8" />
      </>
    ),
    clock: (
      <>
        <circle cx="100" cy="100" r="78" {...common} />
        <path d="M100 58 V100 L134 120" {...common} strokeWidth="11" />
      </>
    ),
    fog: (
      <>
        <path d="M52 74 a30 30 0 0 1 12-56 a38 38 0 0 1 70 10 a26 26 0 0 1 14 46 Z" fill={s} opacity="0.9" />
        <path d="M30 108 H170 M44 136 H156 M58 164 H142" {...common} strokeWidth="10" />
      </>
    ),
    freight: (
      <>
        <rect x="14" y="70" width="84" height="58" rx="8" fill={s} />
        <rect x="106" y="84" width="56" height="44" rx="8" fill={C.orange} />
        <path d="M162 96 h14 l12 18 v14 h-26 Z" fill={C.orange} />
        <circle cx="42" cy="140" r="11" fill="#dbe7f5" />
        <circle cx="80" cy="140" r="11" fill="#dbe7f5" />
        <circle cx="128" cy="140" r="11" fill="#dbe7f5" />
        <circle cx="172" cy="140" r="11" fill="#dbe7f5" />
        <path d="M10 164 H190" {...common} strokeWidth="7" />
      </>
    ),
    network: (
      <>
        <circle cx="100" cy="100" r="17" fill={s} />
        <circle cx="36" cy="48" r="12" fill={C.orange} />
        <circle cx="164" cy="48" r="12" fill={C.orange} />
        <circle cx="36" cy="152" r="12" fill={C.orange} />
        <circle cx="164" cy="152" r="12" fill={C.orange} />
        <path d="M88 90 L46 56 M112 90 L154 56 M88 110 L46 144 M112 110 L154 144" stroke={s} strokeWidth="6" />
      </>
    ),
    magnet: (
      <>
        <path
          d="M52 26 V104 a48 48 0 0 0 96 0 V26"
          fill="none"
          stroke={C.red}
          strokeWidth="30"
        />
        <rect x="37" y="14" width="30" height="26" fill="#dbe7f5" />
        <rect x="133" y="14" width="30" height="26" fill="#dbe7f5" />
        <path d="M52 168 l-8 14 M100 176 v14 M148 168 l8 14" stroke={C.orange} strokeWidth="7" strokeLinecap="round" />
      </>
    ),
    ruler: (
      <>
        <rect x="18" y="76" width="164" height="48" rx="8" fill={s} transform="rotate(-18 100 100)" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <line
            key={i}
            x1={44 + i * 24}
            y1={66 - i * 7.6}
            x2={44 + i * 24}
            y2={84 - i * 7.6}
            stroke="#0b1e3a"
            strokeWidth="5"
            transform="rotate(-18 100 100)"
          />
        ))}
      </>
    ),
    eye: (
      <>
        <path d="M14 100 C44 52 156 52 186 100 C156 148 44 148 14 100 Z" {...common} />
        <circle cx="100" cy="100" r="27" fill={s} />
        <circle cx="100" cy="100" r="10" fill="#0b1e3a" />
      </>
    ),
    bill: (
      <>
        <rect x="22" y="56" width="156" height="88" rx="10" fill={s} />
        <circle cx="100" cy="100" r="23" fill="#0b1e3a" opacity="0.35" />
        <text x="100" y="114" textAnchor="middle" fontSize="32" fontWeight="800" fill="#0b1e3a" fontFamily={FONT}>
          ₹
        </text>
      </>
    ),
    uv: (
      <>
        <circle cx="100" cy="88" r="30" fill={C.orange} />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <line
            key={a}
            x1={100 + 44 * Math.cos((a * Math.PI) / 180)}
            y1={88 + 44 * Math.sin((a * Math.PI) / 180)}
            x2={100 + 62 * Math.cos((a * Math.PI) / 180)}
            y2={88 + 62 * Math.sin((a * Math.PI) / 180)}
            stroke={C.orange}
            strokeWidth="8"
            strokeLinecap="round"
          />
        ))}
        <path d="M40 178 H160" stroke={s} strokeWidth="9" strokeLinecap="round" />
      </>
    ),
  };
  return (
    <svg width={size} height={size} viewBox="0 0 200 200">
      {paths[name] ?? paths.alert}
    </svg>
  );
};

// ---------------- Diagram variants ----------------
type VisualKind = "icon" | "queue" | "cascade" | "scan" | "finale";

const BigWord: React.FC<{ frame: number; delay: number; text: string; color: string }> = ({
  frame,
  delay,
  text,
  color,
}) => {
  const { fps } = useVideoConfig();
  const inn = spring({ frame: frame - delay, fps, config: theme.spring.bouncy });
  return (
    <div
      style={{
        position: "absolute",
        top: 905,
        left: 0,
        right: 0,
        textAlign: "center",
        color,
        fontSize: 30,
        fontWeight: 800,
        letterSpacing: 2.5,
        fontFamily: FONT,
        opacity: inn,
        transform: `scale(${interpolate(inn, [0, 1], [0.7, 1])})`,
      }}
    >
      {text}
    </div>
  );
};

const Diagram: React.FC<{
  frame: number;
  duration: number;
  kind: VisualKind;
  icon: string;
  accent: string;
  bigWord: string;
  question?: string;
}> = ({ frame, duration, kind, icon, accent, bigWord, question }) => {
  const { fps } = useVideoConfig();
  const cardIn = spring({ frame, fps, config: theme.spring.snappy });
  const pulse = 1 + Math.sin(frame / 11) * 0.03;

  if (kind === "queue") {
    // row of train-like blocks on a track; first one stopped, rest queue behind
    return (
      <div style={{ position: "absolute", inset: 0 }}>
        <div
          style={{
            position: "absolute",
            top: 560,
            left: 40,
            right: 40,
            height: 8,
            backgroundColor: "rgba(219,231,245,0.5)",
            borderRadius: 4,
          }}
        />
        {[0, 1, 2, 3].map((i) => {
          const inn = spring({ frame: frame - 10 - i * 14, fps, config: theme.spring.soft });
          const isFirst = i === 0;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                top: 400,
                left: 52 + i * 158,
                width: 132,
                height: 150,
                borderRadius: 18,
                backgroundColor: isFirst ? C.red : accent,
                opacity: inn,
                transform: `translateY(${interpolate(inn, [0, 1], [70, 0])}px)`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                paddingTop: 16,
              }}
            >
              <div style={{ width: 84, height: 44, borderRadius: 8, backgroundColor: "rgba(11,30,58,0.55)" }} />
              <div style={{ display: "flex", gap: 34, marginTop: 38 }}>
                <div style={{ width: 17, height: 17, borderRadius: "50%", backgroundColor: "#fff" }} />
                <div style={{ width: 17, height: 17, borderRadius: "50%", backgroundColor: "#fff" }} />
              </div>
              {isFirst && (
                <div
                  style={{
                    position: "absolute",
                    top: -52,
                    color: C.red,
                    fontSize: 25,
                    fontWeight: 800,
                    fontFamily: FONT,
                    letterSpacing: 1.5,
                  }}
                >
                  STOP
                </div>
              )}
            </div>
          );
        })}
        <BigWord frame={frame} delay={70} text={bigWord} color={accent} />
      </div>
    );
  }

  if (kind === "cascade") {
    // domino blocks tipping one after another
    return (
      <div style={{ position: "absolute", inset: 0 }}>
        {[0, 1, 2, 3, 4].map((i) => {
          const tip = interpolate(frame, [25 + i * 22, 55 + i * 22], [0, 62], {
            ...clamp,
            easing: Easing.in(Easing.cubic),
          });
          const inn = spring({ frame: frame - i * 5, fps, config: theme.spring.soft });
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                top: 430,
                left: 92 + i * 108,
                width: 62,
                height: 210,
                borderRadius: 12,
                backgroundColor: i === 0 ? C.orange : accent,
                opacity: inn,
                transformOrigin: "bottom right",
                transform: `rotate(${tip}deg)`,
              }}
            />
          );
        })}
        <div
          style={{
            position: "absolute",
            top: 660,
            left: 60,
            right: 60,
            height: 8,
            backgroundColor: "rgba(219,231,245,0.5)",
            borderRadius: 4,
          }}
        />
        <BigWord frame={frame} delay={120} text={bigWord} color={accent} />
      </div>
    );
  }

  if (kind === "scan") {
    // a banknote card with a moving scan line + glow
    const scanY = interpolate(frame % 110, [0, 110], [330, 700], clamp);
    const noteIn = spring({ frame, fps, config: theme.spring.snappy });
    return (
      <div style={{ position: "absolute", inset: 0 }}>
        <div
          style={{
            position: "absolute",
            top: 330,
            left: 95,
            width: 530,
            height: 370,
            borderRadius: 26,
            backgroundColor: accent,
            opacity: noteIn,
            transform: `scale(${interpolate(noteIn, [0, 1], [0.85, 1])})`,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 110,
              left: "50%",
              marginLeft: -78,
              width: 156,
              height: 156,
              borderRadius: "50%",
              backgroundColor: "rgba(11,30,58,0.3)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#0b1e3a",
              fontSize: 74,
              fontWeight: 800,
              fontFamily: FONT,
            }}
          >
            ₹
          </div>
          <div
            style={{
              position: "absolute",
              top: scanY - 330,
              left: 0,
              right: 0,
              height: 12,
              backgroundColor: "#ffffff",
              boxShadow: "0 0 34px 12px rgba(255,255,255,0.75)",
            }}
          />
        </div>
        <div
          style={{
            position: "absolute",
            top: 745,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <Icon name={icon} size={105} color={accent} />
        </div>
        <BigWord frame={frame} delay={55} text={bigWord} color={accent} />
      </div>
    );
  }

  if (kind === "finale") {
    const inn = spring({ frame, fps, config: theme.spring.snappy });
    const questionIn = spring({
      frame: frame - (duration - 130),
      fps,
      config: theme.spring.bouncy,
    });
    return (
      <div style={{ position: "absolute", inset: 0 }}>
        <div
          style={{
            position: "absolute",
            top: 300,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            opacity: inn,
            transform: `scale(${interpolate(inn, [0, 1], [0.8, 1]) * pulse})`,
          }}
        >
          <Icon name={icon} size={330} color={accent} />
        </div>
        <div
          style={{
            position: "absolute",
            top: 720,
            left: 70,
            right: 70,
            backgroundColor: "rgba(255,255,255,0.09)",
            border: `2px solid ${accent}`,
            borderRadius: 22,
            padding: "22px 26px",
            textAlign: "center",
            color: "#ffffff",
            fontSize: 31,
            fontWeight: 700,
            lineHeight: 1.35,
            fontFamily: FONT,
            opacity: questionIn,
            transform: `scale(${interpolate(questionIn, [0, 1], [0.8, 1])}) translateY(${interpolate(questionIn, [0, 1], [40, 0])}px)`,
          }}
        >
          {question}
        </div>
      </div>
    );
  }

  // default: icon card
  const iconIn = spring({ frame: frame - 6, fps, config: theme.spring.bouncy });
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <div
        style={{
          position: "absolute",
          top: 320,
          left: 110,
          right: 110,
          height: 480,
          backgroundColor: "rgba(255,255,255,0.07)",
          border: "2px solid rgba(255,255,255,0.18)",
          borderRadius: 30,
          opacity: cardIn,
          transform: `translateY(${interpolate(cardIn, [0, 1], [60, 0])}px)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ opacity: iconIn, transform: `scale(${interpolate(iconIn, [0, 1], [0.6, 1]) * pulse})` }}>
          <Icon name={icon} size={265} color={accent} />
        </div>
      </div>
      <BigWord frame={frame} delay={48} text={bigWord} color={accent} />
    </div>
  );
};

// ---------------- Scene shell (same chrome as DeleteReel) ----------------
type SceneDef = {
  label: string;
  audio: string;
  subtitles: [string, string];
  kind: VisualKind;
  icon: string;
  accent: string;
  bigWord: string;
  question?: string;
  characters?: boolean;
};

const SceneShell: React.FC<{ scene: SceneDef; duration: number; index: number }> = ({
  scene,
  duration,
  index,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({ frame, fps, config: theme.spring.snappy });
  const exit = interpolate(frame, [duration - 9, duration], [0, 1], {
    ...clamp,
    easing: Easing.in(Easing.cubic),
  });
  const contentOpacity = Math.min(interpolate(enter, [0, 1], [0, 1]), 1 - exit);
  const contentX =
    interpolate(enter, [0, 1], [70, 0]) + interpolate(exit, [0, 1], [0, -70]);
  const contentScale = interpolate(enter, [0, 1], [0.97, 1]);

  const pillIn = spring({ frame: frame - 5, fps, config: theme.spring.bouncy });

  const subText = frame < duration / 2 ? scene.subtitles[0] : scene.subtitles[1];
  const subKey = frame < duration / 2 ? 0 : 1;
  const subLocal = subKey === 0 ? frame : frame - Math.floor(duration / 2);
  const subIn = spring({ frame: subLocal, fps, config: theme.spring.soft });

  const glowX = Math.sin(frame / 40 + index) * 60;
  const glowY = Math.cos(frame / 47 + index * 2) * 40;

  return (
    <AbsoluteFill style={{ backgroundColor: C.navyDeep, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${50 + glowX / 8}% ${30 + glowY / 8}%, ${C.navyLight} 0%, ${C.navy} 52%, ${C.navyDeep} 100%)`,
        }}
      />
      <AbsoluteFill
        style={{
          opacity: contentOpacity,
          transform: `translateX(${contentX}px) scale(${contentScale})`,
        }}
      >
        <Diagram
          frame={frame}
          duration={duration}
          kind={scene.kind}
          icon={scene.icon}
          accent={scene.accent}
          bigWord={scene.bigWord}
          question={scene.question}
        />
        {scene.characters && (
          <>
            <Character frame={frame} delay={14} jacket={C.orange} x={36} />
            <Character frame={frame} delay={20} jacket={C.teal} x={554} flip />
          </>
        )}
      </AbsoluteFill>

      {/* top pill label */}
      <div
        style={{
          position: "absolute",
          top: 86,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          opacity: pillIn * (1 - exit),
          transform: `translateY(${interpolate(pillIn, [0, 1], [-46, 0])}px) scale(${interpolate(pillIn, [0, 1], [0.85, 1])})`,
        }}
      >
        <div
          style={{
            backgroundColor: C.pillBg,
            border: "1.5px solid rgba(255,255,255,0.35)",
            color: C.white,
            fontSize: theme.font.labelSize,
            fontWeight: 700,
            letterSpacing: 2.5,
            padding: "14px 30px",
            borderRadius: 999,
            fontFamily: FONT,
            whiteSpace: "nowrap",
          }}
        >
          {scene.label}
        </div>
      </div>

      {/* subtitle pill */}
      <div
        style={{
          position: "absolute",
          bottom: 96,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          opacity: subIn * (1 - exit),
          transform: `translateY(${interpolate(subIn, [0, 1], [34, 0])}px)`,
        }}
      >
        <div
          style={{
            backgroundColor: C.subtitleBg,
            color: C.white,
            fontSize: theme.font.subtitleSize,
            fontWeight: 600,
            lineHeight: 1.4,
            textAlign: "center",
            padding: "18px 28px",
            borderRadius: 20,
            maxWidth: 640,
            fontFamily: FONT,
          }}
        >
          {subText}
        </div>
      </div>

      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(0,0,0,0.42) 100%)",
          pointerEvents: "none",
        }}
      />
      <Audio src={staticFile(scene.audio)} />
    </AbsoluteFill>
  );
};

const makeReel =
  (scenes: SceneDef[], frames: number[]): React.FC =>
  () => {
    let from = 0;
    return (
      <AbsoluteFill>
        {scenes.map((scene, i) => {
          const dur = frames[i];
          const seq = (
            <Sequence key={scene.label} from={from} durationInFrames={dur}>
              <SceneShell scene={scene} duration={dur} index={i} />
            </Sequence>
          );
          from += dur;
          return seq;
        })}
      </AbsoluteFill>
    );
  };

// ---------------- Reel 1: Hacker / encrypted data ----------------
const HACKER_SCENES: SceneDef[] = [
  {
    label: "HACKER NE DATA CHURA LIYA!",
    audio: "audio-hacker/scene1.mp3",
    subtitles: ["Hacker ne company ka encrypted data chura liya —", "ab woh iska karega kya?"],
    kind: "icon", icon: "alert", accent: C.red, bigWord: "DATA CHORI HO GAYA!",
  },
  {
    label: "ENCRYPTION = LOCKED BOX",
    audio: "audio-hacker/scene2.mp3",
    subtitles: ["Encrypted data matlab taala laga hua box hai —", "andar kya hai, bina chaabi ke dikhta hi nahi."],
    kind: "icon", icon: "lock", accent: C.teal, bigWord: "BINA CHAABI, ANDAR KUCH NAHI DIKHTA",
  },
  {
    label: "WITHOUT KEY, IT'S USELESS",
    audio: "audio-hacker/scene3.mp3",
    subtitles: ["Agar encryption strong hai aur key safe hai,", "toh chori ka data hacker ke liye bekaar hai."],
    kind: "icon", icon: "keyOff", accent: C.orange, bigWord: "KEY NAHI = DATA BEKAAR",
  },
  {
    label: "THE REAL DANGER: THE KEY",
    audio: "audio-hacker/scene4.mp3",
    subtitles: ["Asli khatra tab hai jab key bhi saath mein chori ho,", "ya password kamzor ho."],
    kind: "icon", icon: "key", accent: C.orange, bigWord: "ASLI KHATRA: KEY AUR PASSWORD",
  },
  {
    label: "RANSOM, NOT READING",
    audio: "audio-hacker/scene5.mp3",
    subtitles: ["Isiliye hacker aksar data padhta nahi,", "wapas karne ke paise maangta hai — use kehte hain ransomware."],
    kind: "icon", icon: "money", accent: C.green, bigWord: "RANSOMWARE = FIRAUTI",
  },
  {
    label: "AAPKA DATA SAFE HAI?",
    audio: "audio-hacker/scene6.mp3",
    subtitles: ["Strong password aur two-factor authentication hi", "aapki chaabi ko safe rakhta hai. Aap 2FA use karte ho? Comment karo!"],
    kind: "finale", icon: "shield", accent: C.teal, bigWord: "",
    question: "Aap 2FA use karte ho?", characters: true,
  },
];

// ---------------- Reel 2: Trains ----------------
const TRAIN_SCENES: SceneDef[] = [
  {
    label: "TRAIN PHIR LATE?",
    audio: "audio-train/scene1.mp3",
    subtitles: ["Aapki train phir se 2 ghante late —", "kya driver so gaya tha?"],
    kind: "icon", icon: "clock", accent: C.orange, bigWord: "2 GHANTE LATE!",
  },
  {
    label: "ONE TRACK, MANY TRAINS",
    audio: "audio-train/scene2.mp3",
    subtitles: ["Ek hi track par peeche-peeche kai trains chalti hain —", "aage wali ruki, toh peeche wali bhi rukegi."],
    kind: "queue", icon: "train", accent: C.teal, bigWord: "EK TRACK, KAI TRAINS",
  },
  {
    label: "THE CASCADE EFFECT",
    audio: "audio-train/scene3.mp3",
    subtitles: ["Ek train 10 minute late hui,", "toh uske peeche ki har train late hoti chali jaati hai."],
    kind: "cascade", icon: "train", accent: C.orange, bigWord: "EK LATE = SAB LATE",
  },
  {
    label: "FOG: THE WINTER ENEMY",
    audio: "audio-train/scene4.mp3",
    subtitles: ["Sardi mein kohra itna ghana hota hai,", "ki signal dikhta nahi — train ko slow chalna padta hai."],
    kind: "icon", icon: "fog", accent: C.teal, bigWord: "KOHRA = SLOW TRAIN",
  },
  {
    label: "FREIGHT GETS PRIORITY?",
    audio: "audio-train/scene5.mp3",
    subtitles: ["Kai baar maal-gaadi ya VIP train ko pehle raasta milta hai,", "aur passenger train ko side wali line par rokna padta hai."],
    kind: "icon", icon: "freight", accent: C.orange, bigWord: "PEHLE MAAL-GAADI, PHIR AAP",
  },
  {
    label: "SYSTEM, NOT ONE PERSON",
    audio: "audio-train/scene6.mp3",
    subtitles: ["Toh train late hone ke peeche ek driver nahi,", "poora network hota hai. Aapki sabse late train kaunsi thi? Comment karo!"],
    kind: "finale", icon: "network", accent: C.teal, bigWord: "",
    question: "Aapki sabse late train kaunsi thi?", characters: true,
  },
];

// ---------------- Reel 3: Vending machine ----------------
const VENDING_SCENES: SceneDef[] = [
  {
    label: "NAKLI NOTE? NO ENTRY!",
    audio: "audio-vending/scene1.mp3",
    subtitles: ["Vending machine mein nakli note daalo,", "toh machine turant wapas kar deti hai — kaise?"],
    kind: "scan", icon: "bill", accent: C.red, bigWord: "NAKLI NOTE? WAPAS!",
  },
  {
    label: "UV LIGHT CHECK",
    audio: "audio-vending/scene2.mp3",
    subtitles: ["Pehle machine note par UV roshni daalti hai —", "asli note par chhupe hue nishan chamak uthte hain."],
    kind: "scan", icon: "uv", accent: C.orange, bigWord: "UV MEIN CHHUPE NISHAN CHAMAKTE HAIN",
  },
  {
    label: "MAGNETIC INK TEST",
    audio: "audio-vending/scene3.mp3",
    subtitles: ["Asli note ki syahi mein magnetic gun hote hain,", "machine unhe pehchan leti hai."],
    kind: "icon", icon: "magnet", accent: C.red, bigWord: "SYAHI BHI MAGNETIC HOTI HAI",
  },
  {
    label: "SIZE AND THICKNESS",
    audio: "audio-vending/scene4.mp3",
    subtitles: ["Machine note ki lambai, chaudai aur motai bhi naapti hai —", "ek millimetre ka farak bhi pakda jaata hai."],
    kind: "icon", icon: "ruler", accent: C.teal, bigWord: "1 MM KA FARAK BHI PAKDA JAATA HAI",
  },
  {
    label: "INFRARED SCAN",
    audio: "audio-vending/scene5.mp3",
    subtitles: ["Aakhir mein infrared scan se note ki tasveer", "asli note se milayi jaati hai."],
    kind: "scan", icon: "eye", accent: C.teal, bigWord: "TASVEER ASLI NOTE SE MILTI HAI",
  },
  {
    label: "HUMAN EYES VS MACHINE",
    audio: "audio-vending/scene6.mp3",
    subtitles: ["Machine ek second mein woh sab jaanch leti hai,", "jo hum aankhon se nahi dekh paate. Aapko kabhi nakli note mila hai? Comment karo!"],
    kind: "finale", icon: "eye", accent: C.orange, bigWord: "",
    question: "Aapko kabhi nakli note mila hai?", characters: true,
  },
];

export const HackerReel = makeReel(HACKER_SCENES, HACKER_FRAMES);
export const TrainReel = makeReel(TRAIN_SCENES, TRAIN_FRAMES);
export const VendingReel = makeReel(VENDING_SCENES, VENDING_FRAMES);
