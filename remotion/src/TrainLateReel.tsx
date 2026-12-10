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
import {
  TRAINLATE_AUDIO_READY,
  TRAINLATE_LINE_FRAMES,
  TRAINLATE_GAP_FRAMES,
  TRAINLATE_TOTAL,
} from "./train-late-data";

// Ricks Clips-inspired reel: "Train late kyun hoti hai" — mirrors the proven
// PhoneListeningReel structure: constant motion, continuous camera flight,
// narration acted out literally, new composition every ~2-2.5s, moving
// dissolves. Brand identity: dark navy, flat characters, English top pill
// label, Hindi (Devanagari) subtitle pill.

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const C = theme.colors;
const FONT = theme.font.family;
const HINDI_FONT = "'Noto Sans Devanagari', Arial, sans-serif";
const OVERLAP = 8; // moving-dissolve overlap frames

// ---------------- Script lines (verbatim) + top pill labels ----------------
const LINES: { text: string; label: string }[] = [
  { label: "11 PM. STATION. BAD NEWS.", text: "रात के 11 बजे हैं। तुम स्टेशन पर खड़े हो, बैग पैरों के पास रखा है... और स्पीकर पर आवाज़ आती है — आपकी ट्रेन चार घंटे विलंब से चलेगी।" },
  { label: "FOUR HOURS?!", text: "चार घंटे!" },
  { label: "DRIVER SO GAYA HOGA?", text: "तुम्हारे मन में सबसे पहला ख्याल आता है... ड्राइवर सो गया होगा?" },
  { label: "THE SMALLEST CHARACTER", text: "लेकिन सच्चाई ये है कि ड्राइवर इस कहानी का सबसे छोटा किरदार है।" },
  { label: "ONE TRACK. DOZENS OF TRAINS.", text: "सोचो, एक ही पटरी पर पीछे-पीछे दर्जनों ट्रेनें चल रही हैं। आगे वाली ट्रेन जहाँ रुकी... पीछे वाली को भी वहीं रुकना पड़ेगा। उसके पीछे वाली को भी। और उसके पीछे वाली को भी।" },
  { label: "10 MINUTES... BECOMES HOURS", text: "एक ट्रेन सिर्फ दस मिनट लेट होती है... और ये देरी धीरे-धीरे पूरे रास्ते में फैल जाती है, जैसे ज़हर फैलता है।" },
  { label: "FOG: THE INVISIBLE WALL", text: "फिर आता है मौसम। सर्दियों में कोहरा इतना घना होता है कि ड्राइवर को सिग्नल दिखता ही नहीं। ट्रेन चाहकर भी तेज़ नहीं चल सकती।" },
  { label: "FREIGHT & VIP GO FIRST", text: "और कभी-कभी तुम्हारी ट्रेन इसलिए रुकी होती है, क्योंकि उसी पटरी से पहले एक मालगाड़ी या कोई VIP ट्रेन गुज़रनी होती है... और तुम्हारी ट्रेन साइड वाली लाइन पर खड़ी इंतज़ार करती रहती है।" },
  { label: "EVERY SMALL THING ADDS UP", text: "बीच-बीच में पटरी की मरम्मत, सिग्नल की खराबी, और हर स्टेशन पर बढ़ती भीड़... हर छोटी रुकावट इस देरी को और बड़ा कर देती है।" },
  { label: "NOT ONE PERSON'S FAULT", text: "तो समझो असली बात — ट्रेन किसी एक इंसान की वजह से लेट नहीं होती।" },
  { label: "ONE DELAY. 100s OF KM.", text: "उसके पीछे एक पूरा सिस्टम होता है — हजारों किलोमीटर की पटरियाँ, लाखों यात्री, और एक ऐसा नेटवर्क जहाँ एक छोटी-सी देरी, सैकड़ों किलोमीटर दूर तक असर डालती है।" },
  { label: "NEXT TIME, THINK...", text: "तो अगली बार जब ट्रेन लेट हो, तो ड्राइवर को कोसने से पहले एक सवाल सोचो..." },
  { label: "WRONG QUESTION", text: "सवाल ये नहीं है कि ट्रेन लेट क्यों हुई..." },
  { label: "THE REAL QUESTION", text: "सवाल ये है कि इतना बड़ा सिस्टम रोज़ चलता ही कैसे है?" },
];

// chunk boundaries: gaps after line 4 and line 8; audio starts at lines 0/5/9
const GAP_AFTER = new Set([4, 8]);
const AUDIO_START_LINES = [0, 5, 9];

const lineStarts: number[] = [];
{
  let t = 0;
  LINES.forEach((_, i) => {
    lineStarts.push(t);
    t += TRAINLATE_LINE_FRAMES[i] + (GAP_AFTER.has(i) ? TRAINLATE_GAP_FRAMES : 0);
  });
}

// ---------------- Shot list: visual + camera move per narration beat ----------------
type Move = "pushIn" | "pullBack" | "driftL" | "driftR" | "tiltUp" | "orbit" | "whipIn";
type ShotDef = { visual: string; move: Move; weight?: number };

const LINE_SHOTS: ShotDef[][] = [
  [{ visual: "stationNight", move: "pushIn", weight: 1.2 }, { visual: "announcement", move: "whipIn" }, { visual: "crowdWait", move: "pullBack", weight: 0.9 }],
  [{ visual: "bigDelay", move: "whipIn" }],
  [{ visual: "driverSleep", move: "driftL" }],
  [{ visual: "driverSmall", move: "pullBack" }],
  [{ visual: "trainQueue", move: "driftR" }, { visual: "leadStop", move: "pushIn" }, { visual: "dominoStop", move: "pullBack", weight: 1.1 }],
  [{ visual: "tenMinClock", move: "tiltUp", weight: 0.8 }, { visual: "poisonSpread", move: "orbit", weight: 1.2 }],
  [{ visual: "fogSignal", move: "pushIn" }, { visual: "fogCrawl", move: "driftL" }],
  [{ visual: "freightPass", move: "driftR" }, { visual: "vipPass", move: "whipIn", weight: 0.9 }, { visual: "sideLineWait", move: "pullBack", weight: 1.1 }],
  [{ visual: "trackRepair", move: "pushIn" }, { visual: "signalFault", move: "orbit", weight: 0.9 }, { visual: "crowdSwell", move: "driftR" }],
  [{ visual: "notOneMan", move: "pullBack" }],
  [{ visual: "networkGrow", move: "orbit", weight: 1.1 }, { visual: "distanceRipple", move: "driftR" }],
  [{ visual: "nextTimeThink", move: "driftL" }],
  [{ visual: "wrongQuestion", move: "tiltUp" }],
  [{ visual: "networkFinale", move: "pullBack" }],
];

type Shot = { visual: string; move: Move; start: number; end: number; line: number };
const SHOTS: Shot[] = [];
LINE_SHOTS.forEach((defs, line) => {
  const totalW = defs.reduce((a, d) => a + (d.weight ?? 1), 0);
  let t = lineStarts[line];
  defs.forEach((d, i) => {
    const dur = Math.round((TRAINLATE_LINE_FRAMES[line] * (d.weight ?? 1)) / totalW);
    const end = i === defs.length - 1 ? lineStarts[line] + TRAINLATE_LINE_FRAMES[line] : t + dur;
    SHOTS.push({ visual: d.visual, move: d.move, start: t, end, line });
    t = end;
  });
});

// ---------------- Subtitle chunks (Devanagari, <=5 words) ----------------
type SubChunk = { start: number; end: number; text: string };
const SUBS: SubChunk[] = [];
LINES.forEach((line, li) => {
  const words = line.text.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += 5) chunks.push(words.slice(i, i + 5).join(" "));
  const totalWords = words.length;
  let t = lineStarts[li];
  chunks.forEach((text, ci) => {
    const w = text.split(/\s+/).length;
    const dur = Math.round((TRAINLATE_LINE_FRAMES[li] * w) / totalWords);
    const end = ci === chunks.length - 1 ? lineStarts[li] + TRAINLATE_LINE_FRAMES[li] : t + dur;
    SUBS.push({ start: t, end, text });
    t = end;
  });
});

// ---------------- Small SVG building blocks ----------------
type Expr = "normal" | "shock" | "think" | "worried" | "confident" | "happy";

const Face: React.FC<{ expr: Expr; frame: number; cx: number; cy: number; r: number }> = ({
  expr, frame, cx, cy, r,
}) => {
  const blink = frame % 107 < 4 ? 0.12 : 1;
  const eyeY = cy - r * 0.08;
  const eyeDX = r * 0.36;
  const ink = "#232323";
  let eyes: React.ReactNode;
  if (expr === "shock") {
    eyes = (
      <>
        <circle cx={cx - eyeDX} cy={eyeY} r={r * 0.2} fill="#fff" stroke={ink} strokeWidth={3} />
        <circle cx={cx + eyeDX} cy={eyeY} r={r * 0.2} fill="#fff" stroke={ink} strokeWidth={3} />
        <circle cx={cx - eyeDX} cy={eyeY} r={r * 0.07} fill={ink} />
        <circle cx={cx + eyeDX} cy={eyeY} r={r * 0.07} fill={ink} />
      </>
    );
  } else if (expr === "happy") {
    eyes = (
      <>
        <path d={`M ${cx - eyeDX - r * 0.16} ${eyeY} Q ${cx - eyeDX} ${eyeY - r * 0.22} ${cx - eyeDX + r * 0.16} ${eyeY}`} stroke={ink} strokeWidth={5} fill="none" strokeLinecap="round" />
        <path d={`M ${cx + eyeDX - r * 0.16} ${eyeY} Q ${cx + eyeDX} ${eyeY - r * 0.22} ${cx + eyeDX + r * 0.16} ${eyeY}`} stroke={ink} strokeWidth={5} fill="none" strokeLinecap="round" />
      </>
    );
  } else {
    const look = expr === "think" ? r * 0.1 : 0;
    eyes = (
      <g transform={`translate(${look} ${expr === "think" ? -r * 0.08 : 0}) scale(1 ${blink})`} style={{ transformOrigin: `${cx}px ${eyeY}px` }}>
        <circle cx={cx - eyeDX} cy={eyeY} r={r * 0.09} fill={ink} />
        <circle cx={cx + eyeDX} cy={eyeY} r={r * 0.09} fill={ink} />
      </g>
    );
  }
  const browY = cy - r * 0.42;
  const brows =
    expr === "shock" ? (
      <>
        <path d={`M ${cx - eyeDX - r * 0.18} ${browY - r * 0.1} L ${cx - eyeDX + r * 0.18} ${browY - r * 0.16}`} stroke={ink} strokeWidth={5} strokeLinecap="round" />
        <path d={`M ${cx + eyeDX - r * 0.18} ${browY - r * 0.16} L ${cx + eyeDX + r * 0.18} ${browY - r * 0.1}`} stroke={ink} strokeWidth={5} strokeLinecap="round" />
      </>
    ) : expr === "worried" ? (
      <>
        <path d={`M ${cx - eyeDX - r * 0.18} ${browY + r * 0.06} L ${cx - eyeDX + r * 0.18} ${browY - r * 0.12}`} stroke={ink} strokeWidth={5} strokeLinecap="round" />
        <path d={`M ${cx + eyeDX - r * 0.18} ${browY - r * 0.12} L ${cx + eyeDX + r * 0.18} ${browY + r * 0.06}`} stroke={ink} strokeWidth={5} strokeLinecap="round" />
      </>
    ) : (
      <>
        <path d={`M ${cx - eyeDX - r * 0.18} ${browY} L ${cx - eyeDX + r * 0.18} ${browY - r * 0.04}`} stroke={ink} strokeWidth={5} strokeLinecap="round" />
        <path d={`M ${cx + eyeDX - r * 0.18} ${browY - r * 0.04} L ${cx + eyeDX + r * 0.18} ${browY}`} stroke={ink} strokeWidth={5} strokeLinecap="round" />
      </>
    );
  const mouthY = cy + r * 0.42;
  const mouth =
    expr === "shock" ? (
      <ellipse cx={cx} cy={mouthY} rx={r * 0.16} ry={r * 0.22} fill={ink} />
    ) : expr === "worried" ? (
      <path d={`M ${cx - r * 0.28} ${mouthY} q ${r * 0.14} ${-r * 0.14} ${r * 0.28} 0 q ${r * 0.14} ${r * 0.14} ${r * 0.28} 0`} stroke={ink} strokeWidth={5} fill="none" strokeLinecap="round" />
    ) : expr === "confident" || expr === "happy" ? (
      <path d={`M ${cx - r * 0.3} ${mouthY - r * 0.06} Q ${cx} ${mouthY + r * 0.34} ${cx + r * 0.3} ${mouthY - r * 0.06}`} stroke={ink} strokeWidth={6} fill="none" strokeLinecap="round" />
    ) : expr === "think" ? (
      <path d={`M ${cx - r * 0.2} ${mouthY} L ${cx + r * 0.22} ${mouthY - r * 0.05}`} stroke={ink} strokeWidth={5} strokeLinecap="round" />
    ) : (
      <path d={`M ${cx - r * 0.24} ${mouthY - r * 0.04} Q ${cx} ${mouthY + r * 0.2} ${cx + r * 0.24} ${mouthY - r * 0.04}`} stroke={ink} strokeWidth={5} fill="none" strokeLinecap="round" />
    );
  const sweat =
    expr === "worried" || expr === "shock" ? (
      <path
        d={`M ${cx + r * 0.92} ${cy - r * 0.55} q ${r * 0.16} ${r * 0.3} 0 ${r * 0.44} q ${-r * 0.16} ${-r * 0.14} 0 ${-r * 0.44}`}
        fill={C.teal}
        opacity={0.75 + Math.sin(frame / 6) * 0.25}
      />
    ) : null;
  return (
    <g>
      {eyes}
      {brows}
      {mouth}
      {sweat}
    </g>
  );
};

// Flat person in SVG local coords, origin at feet centre. Height ~340 at scale 1.
const Person: React.FC<{
  x: number; y: number; scale?: number; jacket: string; expr: Expr; frame: number;
  arm?: "point" | "wave" | "scratch" | "hold" | "down" | "up"; flip?: boolean; walk?: boolean;
}> = ({ x, y, scale = 1, jacket, expr, frame, arm = "down", flip, walk }) => {
  const bob = Math.sin(frame / 13 + x) * 4;
  const lean = Math.sin(frame / 21 + x) * 1.6;
  const legSwing = walk ? Math.sin(frame / 5) * 26 : 8;
  const armR =
    arm === "point" ? -115 : arm === "up" ? -160 : arm === "scratch" ? -150 + Math.sin(frame / 4) * 12
    : arm === "wave" ? -150 + Math.sin(frame / 5) * 24 : arm === "hold" ? -55 : 18;
  const armL = arm === "up" ? 160 : arm === "hold" ? 55 : -18 + Math.sin(frame / 17 + x) * 7;
  return (
    <g transform={`translate(${x} ${y + bob}) scale(${(flip ? -1 : 1) * scale} ${scale}) rotate(${lean})`}>
      <path d={`M -18 -118 L ${-18 - legSwing} 0`} stroke="#2b3a55" strokeWidth={26} strokeLinecap="round" />
      <path d={`M 18 -118 L ${18 + legSwing} 0`} stroke="#22304a" strokeWidth={26} strokeLinecap="round" />
      <g transform={`rotate(${armL} -52 -238)`}>
        <path d="M -52 -238 L -78 -140" stroke={jacket} strokeWidth={24} strokeLinecap="round" />
        <circle cx={-78} cy={-136} r={14} fill="#f2c29b" />
      </g>
      <rect x={-58} y={-262} width={116} height={158} rx={40} fill={jacket} />
      <rect x={-58} y={-262} width={116} height={34} rx={17} fill="rgba(255,255,255,0.18)" />
      <g transform={`rotate(${armR} 52 -238)`}>
        <path d="M 52 -238 L 80 -142" stroke={jacket} strokeWidth={24} strokeLinecap="round" />
        <circle cx={80} cy={-138} r={14} fill="#f2c29b" />
      </g>
      <circle cx={0} cy={-322} r={56} fill="#f2c29b" />
      <path d="M -56 -330 A 56 56 0 0 1 56 -330 L 56 -344 A 56 56 0 0 0 -56 -344 Z" fill="#232323" />
      <Face expr={expr} frame={frame} cx={0} cy={-318} r={52} />
    </g>
  );
};

const Tag: React.FC<{ x: number; y: number; text: string; color?: string; size?: number }> = ({
  x, y, text, color = C.orange, size = 26,
}) => (
  <g transform={`translate(${x} ${y})`}>
    <rect x={-text.length * size * 0.36 - 16} y={-size * 0.95} width={text.length * size * 0.72 + 32} height={size * 1.7} rx={12} fill={color} />
    <text x={0} y={size * 0.36} textAnchor="middle" fontSize={size} fontWeight={800} fill="#0b1e3a" fontFamily={FONT} letterSpacing={1.5}>
      {text}
    </text>
  </g>
);

const HindiTag: React.FC<{ x: number; y: number; text: string; color?: string; size?: number }> = ({
  x, y, text, color = C.orange, size = 30,
}) => (
  <g transform={`translate(${x} ${y})`}>
    <rect x={-text.length * size * 0.42 - 20} y={-size * 1.0} width={text.length * size * 0.84 + 40} height={size * 1.85} rx={14} fill={color} />
    <text x={0} y={size * 0.42} textAnchor="middle" fontSize={size} fontWeight={700} fill="#0b1e3a" fontFamily={HINDI_FONT}>
      {text}
    </text>
  </g>
);

const DataDots: React.FC<{ frame: number; n?: number; spread?: number; cx?: number; cy?: number }> = ({
  frame, n = 22, spread = 300, cx = 360, cy = 600,
}) => (
  <g>
    {Array.from({ length: n }).map((_, i) => {
      const a = (i / n) * Math.PI * 2 + frame / 90;
      const rad = spread * (0.35 + ((i * 37) % 10) / 14);
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a * 1.3) * rad * 0.72 + Math.sin(frame / 12 + i) * 8;
      return <circle key={i} cx={px} cy={py} r={5 + (i % 3) * 2.5} fill={i % 3 === 0 ? C.orange : C.teal} opacity={0.55 + Math.sin(frame / 8 + i * 1.7) * 0.35} />;
    })}
  </g>
);

// ---------------- Train building blocks ----------------
// A rail line: two rails + sleepers. `scroll` shifts sleepers for motion.
const Track: React.FC<{ y: number; frame: number; scroll?: number }> = ({ y, frame, scroll = 0 }) => {
  const off = scroll ? -(Math.abs(frame * scroll) % 52) : 0;
  return (
    <g>
      {Array.from({ length: 17 }).map((_, i) => (
        <rect key={i} x={-70 + i * 52 + off} y={y + 12} width={30} height={12} rx={4} fill="#31465f" />
      ))}
      <rect x={-70} y={y} width={860} height={9} fill="#7d99bd" />
      <rect x={-70} y={y + 30} width={860} height={7} fill="#4c6584" />
    </g>
  );
};

const Wheel: React.FC<{ cx: number; cy: number; r: number; frame: number; speed: number }> = ({
  cx, cy, r, frame, speed,
}) => {
  const a = (frame * speed * 57.3) % 360;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#0d1826" stroke="#637b99" strokeWidth={5} />
      {[0, 60, 120].map((d) => {
        const rad = ((a + d) * Math.PI) / 180;
        const dx = Math.cos(rad) * r * 0.72;
        const dy = Math.sin(rad) * r * 0.72;
        return <line key={d} x1={cx - dx} y1={cy - dy} x2={cx + dx} y2={cy + dy} stroke="#637b99" strokeWidth={5} strokeLinecap="round" />;
      })}
      <circle cx={cx} cy={cy} r={r * 0.2} fill="#9fc6e8" />
    </g>
  );
};

// Side-view train unit, origin at rail-top centre. Front faces right.
const TrainUnit: React.FC<{
  x: number; y: number; scale?: number; frame: number;
  kind: "loco" | "coach" | "freight" | "vip";
  color?: string; wheelSpeed?: number; faces?: boolean; driver?: boolean;
}> = ({ x, y, scale = 1, frame, kind, color = "#c8452c", wheelSpeed = 6, faces, driver }) => {
  const bob = wheelSpeed > 0.5 ? Math.sin(frame / 3.1 + x) * 1.6 : 0;
  if (kind === "freight") {
    const cols = ["#8a5a2b", "#2e6da4", "#5d7a3a"];
    return (
      <g transform={`translate(${x} ${y + bob}) scale(${scale})`}>
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(${-300 + i * 205} 0)`}>
            <rect x={-96} y={-148} width={192} height={104} rx={8} fill={cols[i]} />
            {[-64, -32, 0, 32, 64].map((dx, j) => (
              <line key={j} x1={dx} y1={-142} x2={dx} y2={-50} stroke="rgba(0,0,0,0.28)" strokeWidth={7} />
            ))}
            <rect x={-96} y={-148} width={192} height={20} fill="rgba(255,255,255,0.14)" />
            <Wheel cx={-58} cy={-22} r={22} frame={frame} speed={wheelSpeed} />
            <Wheel cx={58} cy={-22} r={22} frame={frame} speed={wheelSpeed} />
          </g>
        ))}
      </g>
    );
  }
  if (kind === "coach" || kind === "vip") {
    const vip = kind === "vip";
    const body = vip ? "#e8ecf2" : color;
    return (
      <g transform={`translate(${x} ${y + bob}) scale(${scale})`}>
        <path d="M -150 -44 L -150 -140 Q -150 -168 -122 -168 L 108 -168 Q 150 -168 158 -120 L 162 -44 Z" fill={body} />
        <rect x={-150} y={-96} width={312} height={20} fill={vip ? "#c8452c" : C.orange} opacity={0.9} />
        {[-118, -66, -14, 38, 90].map((dx, i) => (
          <g key={i}>
            <rect x={dx} y={-152} width={40} height={42} rx={9} fill={i % 2 === 0 ? "#ffd98a" : "#bcd7f5"} opacity={0.95} />
            {faces && i % 2 === 0 && <circle cx={dx + 20} cy={-134} r={10} fill="#f2c29b" />}
          </g>
        ))}
        {vip && (
          <>
            <path d="M 0 -196 l 7 14 15 2 -11 11 3 15 -14 -8 -14 8 3 -15 -11 -11 15 -2 Z" fill={C.orange} transform="translate(30 -6)" />
            <path d="M -128 -168 L -128 -216" stroke="#dbe7f5" strokeWidth={5} strokeLinecap="round" />
            <path d={`M -128 -216 L ${-96 + Math.sin(frame / 5) * 5} -206 L -128 -196 Z`} fill={C.red} />
          </>
        )}
        <Wheel cx={-96} cy={-22} r={22} frame={frame} speed={wheelSpeed} />
        <Wheel cx={-58} cy={-22} r={22} frame={frame} speed={wheelSpeed} />
        <Wheel cx={84} cy={-22} r={22} frame={frame} speed={wheelSpeed} />
        <Wheel cx={122} cy={-22} r={22} frame={frame} speed={wheelSpeed} />
      </g>
    );
  }
  // loco
  return (
    <g transform={`translate(${x} ${y + bob}) scale(${scale})`}>
      <path d="M -168 -44 L -168 -128 L -96 -128 L -96 -176 Q -96 -192 -78 -192 L -30 -192 Q -12 -192 -12 -176 L -12 -128 L 96 -128 Q 150 -128 162 -84 L 168 -44 Z" fill={color} />
      <rect x={-168} y={-92} width={336} height={18} fill={C.orange} opacity={0.85} />
      {/* cab window + driver */}
      <rect x={-84} y={-180} width={56} height={46} rx={8} fill="#bcd7f5" />
      {driver && (
        <g transform={`translate(-56 ${-152 + Math.sin(frame / 9) * 3})`}>
          <circle cx={0} cy={-14} r={15} fill="#f2c29b" />
          <path d="M -15 -18 A 15 15 0 0 1 15 -18 L 15 -22 A 15 15 0 0 0 -15 -22 Z" fill="#232323" />
        </g>
      )}
      {/* front window */}
      <rect x={6} y={-120} width={52} height={40} rx={8} fill="#bcd7f5" opacity={0.9} />
      {/* chimney + dome */}
      <rect x={96} y={-164} width={30} height={38} rx={6} fill="#22304a" />
      <rect x={88} y={-172} width={46} height={12} rx={6} fill="#22304a" />
      <circle cx={52} cy={-134} r={17} fill="#e8b23a" />
      {/* headlight */}
      <circle cx={160} cy={-66} r={13} fill="#ffe9a8" />
      <circle cx={160} cy={-66} r={22} fill="#ffe9a8" opacity={0.3 + Math.sin(frame / 6) * 0.12} />
      {/* cowcatcher */}
      <path d="M 168 -44 L 196 -6 L 128 -6 Z" fill="#22304a" />
      <Wheel cx={-112} cy={-26} r={27} frame={frame} speed={wheelSpeed} />
      <Wheel cx={-30} cy={-26} r={27} frame={frame} speed={wheelSpeed} />
      <Wheel cx={66} cy={-30} r={32} frame={frame} speed={wheelSpeed} />
    </g>
  );
};

// Signal post: state green / red / flicker / dim (fog)
const SignalPost: React.FC<{
  x: number; y: number; scale?: number; frame: number; state: "green" | "red" | "flicker" | "dim";
}> = ({ x, y, scale = 1, frame, state }) => {
  const flick = state === "flicker" ? frame % 14 < 7 : false;
  const topOn = state === "red" || (state === "flicker" && flick);
  const botOn = state === "green" || (state === "flicker" && !flick);
  const dimO = state === "dim" ? 0.35 : 1;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x={-7} y={-190} width={14} height={190} fill="#4c6584" />
      <rect x={-30} y={-268} width={60} height={96} rx={14} fill="#101c2e" stroke="#35507a" strokeWidth={4} />
      <circle cx={0} cy={-240} r={15} fill={C.red} opacity={topOn ? dimO : 0.18} />
      {topOn && <circle cx={0} cy={-240} r={27} fill={C.red} opacity={0.3 * dimO} />}
      <circle cx={0} cy={-198} r={15} fill={C.green} opacity={botOn ? dimO : 0.18} />
      {botOn && <circle cx={0} cy={-198} r={27} fill={C.green} opacity={0.3 * dimO} />}
      {state === "flicker" && frame % 22 < 3 && (
        <path d="M 44 -250 l -14 20 12 0 -16 24" stroke="#ffd94d" strokeWidth={6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </g>
  );
};

// ---------------- Shot visuals (720x1280 SVG stage) ----------------
type VisualProps = { frame: number; dur: number };
const spr = (
  frame: number,
  delay = 0,
  cfg: { damping: number; stiffness: number; mass: number } = theme.spring.bouncy,
) => spring({ frame: frame - delay, fps: 30, config: cfg });

const VISUALS: Record<string, React.FC<VisualProps>> = {
  stationNight: ({ frame }) => {
    const lampGlow = 0.6 + Math.sin(frame / 8) * 0.15;
    return (
      <g>
        {/* platform roof + pillars */}
        <rect x={-40} y={300} width={800} height={26} fill="#16283f" />
        {[90, 360, 630].map((x, i) => (
          <rect key={i} x={x - 9} y={326} width={18} height={470} fill="#1d3a63" />
        ))}
        {/* hanging station clock ~11 */}
        <line x1={360} y1={326} x2={360} y2={368} stroke="#4c6584" strokeWidth={8} />
        <circle cx={360} cy={428} r={58} fill="#e8eef6" stroke="#35507a" strokeWidth={8} />
        <line x1={360} y1={428} x2={360} y2={388} stroke="#0b1e3a" strokeWidth={8} strokeLinecap="round" />
        <line x1={360} y1={428} x2={392} y2={446} stroke="#0b1e3a" strokeWidth={7} strokeLinecap="round" />
        <circle cx={360} cy={428} r={7} fill={C.red} />
        {/* lamps */}
        {[120, 600].map((x, i) => (
          <g key={i}>
            <circle cx={x} cy={560} r={54} fill="#ffd98a" opacity={lampGlow * 0.22} />
            <rect x={x - 5} y={560} width={10} height={240} fill="#35507a" />
            <circle cx={x} cy={548} r={17} fill="#ffd98a" opacity={lampGlow} />
          </g>
        ))}
        {/* departure board */}
        <rect x={452} y={600} width={238} height={104} rx={12} fill="#0d1826" stroke="#35507a" strokeWidth={4} />
        <text x={571} y={640} textAnchor="middle" fontSize={25} fontWeight={700} fill="#ffd94d" fontFamily={FONT}>EXP 12951</text>
        <text x={571} y={682} textAnchor="middle" fontSize={27} fontWeight={800} fill={C.red} fontFamily={FONT}>DELAYED</text>
        {/* traveller + bag at feet */}
        <Person x={268} y={1006} scale={1.1} jacket={C.orange} expr="worried" frame={frame} arm="down" />
        <g transform={`translate(352 968)`}>
          <rect x={-34} y={-46} width={68} height={52} rx={10} fill={C.teal} />
          <path d="M -18 -46 A 18 18 0 0 1 18 -46" fill="none" stroke={C.teal} strokeWidth={9} />
        </g>
        <rect x={-40} y={1006} width={800} height={12} fill="rgba(219,231,245,0.25)" />
        <text x={110} y={1130} fontSize={30} fontWeight={800} fill="#9fc6e8" fontFamily={FONT} letterSpacing={4}>11:00 PM</text>
      </g>
    );
  },
  announcement: ({ frame }) => {
    const board = spr(frame, 6, theme.spring.snappy);
    return (
      <g>
        {/* loudspeaker */}
        <g transform={`translate(360 400)`}>
          <path d="M -40 -52 L 62 -108 L 62 108 L -40 52 Z" fill="#dbe7f5" />
          <rect x={-92} y={-26} width={56} height={52} rx={10} fill="#35507a" />
          {[0, 1, 2].map((i) => {
            const p = ((frame + i * 16) % 48) / 48;
            return (
              <path key={i} d={`M ${110 + p * 130} ${-58 + p * 10} q 34 58 0 116`} stroke={C.orange} strokeWidth={10} fill="none" strokeLinecap="round" opacity={1 - p} />
            );
          })}
        </g>
        <g transform={`translate(360 720) scale(${board})`} opacity={board}>
          <rect x={-292} y={-118} width={584} height={236} rx={22} fill="#0d1826" stroke={C.red} strokeWidth={6} />
          <text x={0} y={-28} textAnchor="middle" fontSize={56} fontWeight={800} fill="#ffd94d" fontFamily={HINDI_FONT}>आपकी ट्रेन</text>
          <text x={0} y={58} textAnchor="middle" fontSize={62} fontWeight={800} fill={C.red} fontFamily={HINDI_FONT}>चार घंटे विलंब</text>
        </g>
        <Person x={150} y={1120} scale={0.9} jacket={C.orange} expr="shock" frame={frame} arm="up" />
        <Person x={578} y={1120} scale={0.9} jacket={C.teal} expr="worried" frame={frame} arm="down" flip />
      </g>
    );
  },
  crowdWait: ({ frame }) => {
    const people = [
      { x: 96, j: "#35507a", s: 0.92 }, { x: 218, j: C.teal, s: 1.0 }, { x: 345, j: "#5d7a3a", s: 0.88 },
      { x: 470, j: C.orange, s: 0.95 }, { x: 592, j: "#7a4a8a", s: 0.9 },
    ];
    return (
      <g>
        <rect x={-40} y={330} width={800} height={22} fill="#16283f" />
        {[80, 360, 640].map((x, i) => (
          <rect key={i} x={x - 8} y={352} width={16} height={420} fill="#1d3a63" />
        ))}
        {people.map((p, i) => (
          <Person key={i} x={p.x} y={1030} scale={p.s} jacket={p.j} expr={i === 3 ? "worried" : "normal"} frame={frame + i * 23} arm={i === 1 ? "hold" : "down"} flip={i % 2 === 1} />
        ))}
        {/* one checks watch */}
        <g transform="translate(218 690)">
          <circle cx={0} cy={0} r={21} fill="#e8eef6" stroke={C.orange} strokeWidth={6} />
          <line x1={0} y1={0} x2={0} y2={-12} stroke="#0b1e3a" strokeWidth={5} strokeLinecap="round" />
          <line x1={0} y1={0} x2={9} y2={5} stroke="#0b1e3a" strokeWidth={5} strokeLinecap="round" />
        </g>
        {/* bags row */}
        {[60, 300, 520, 640].map((x, i) => (
          <rect key={i} x={x} y={986} width={52} height={42} rx={9} fill={i % 2 ? "#31465f" : "#8a5a2b"} />
        ))}
        <rect x={-40} y={1030} width={800} height={12} fill="rgba(219,231,245,0.25)" />
        <Tag x={360} y={240} text="STILL WAITING..." color="#7d99bd" size={28} />
      </g>
    );
  },
  bigDelay: ({ frame }) => {
    const slam = spr(frame, 2, theme.spring.snappy);
    const shake = frame < 20 ? Math.sin(frame * 2.2) * 5 : 0;
    return (
      <g transform={`translate(${shake} 0)`}>
        <circle cx={360} cy={600} r={290} fill={C.red} opacity={0.13 + Math.sin(frame / 6) * 0.04} />
        <g transform={`translate(360 560) scale(${slam})`}>
          <text x={0} y={0} textAnchor="middle" fontSize={150} fontWeight={800} fill="#ffffff" fontFamily={HINDI_FONT}>चार घंटे!</text>
          <text x={0} y={108} textAnchor="middle" fontSize={64} fontWeight={800} fill={C.red} fontFamily={FONT} letterSpacing={8}>4 HOURS LATE</text>
        </g>
        <Person x={130} y={1080} scale={1} jacket={C.orange} expr="shock" frame={frame} arm="up" />
        <Person x={596} y={1080} scale={1} jacket={C.teal} expr="shock" frame={frame} arm="up" flip />
      </g>
    );
  },
  driverSleep: ({ frame }) => {
    const nod = Math.sin(frame / 16) * 7 + (frame % 90 > 74 ? 14 : 0);
    return (
      <g>
        {/* big cab window close-up */}
        <rect x={70} y={330} width={580} height={480} rx={30} fill="#16283f" stroke="#35507a" strokeWidth={6} />
        <rect x={96} y={356} width={528} height={330} rx={22} fill="#0e2a4d" />
        {/* driver silhouette, head nodding */}
        <g transform={`translate(360 640)`}>
          <path d="M -120 90 A 125 125 0 0 1 120 90 L 120 110 L -120 110 Z" fill="#1d3a63" />
          <g transform={`translate(0 ${nod}) rotate(${nod * 0.5})`}>
            <circle cx={0} cy={-58} r={62} fill="#f2c29b" />
            <path d="M -62 -68 A 62 62 0 0 1 62 -68 L 62 -84 A 62 62 0 0 0 -62 -84 Z" fill="#232323" />
            <path d="M -30 -52 q 10 9 20 0 M 12 -52 q 10 9 20 0" stroke="#232323" strokeWidth={6} fill="none" strokeLinecap="round" />
            <path d="M -16 6 q 16 10 32 0" stroke="#232323" strokeWidth={6} fill="none" strokeLinecap="round" />
          </g>
        </g>
        {/* floating Zzz */}
        {[0, 1, 2].map((i) => {
          const p = ((frame + i * 26) % 78) / 78;
          return (
            <text key={i} x={478 + p * 60} y={470 - p * 130} fontSize={34 + p * 26} fontWeight={800}
              fill={C.teal} fontFamily={FONT} opacity={1 - p * 0.7}>Z</text>
          );
        })}
        {/* thought-bubble frame */}
        <circle cx={128} cy={290} r={16} fill="#ffffff" opacity={0.85} />
        <circle cx={168} cy={318} r={11} fill="#ffffff" opacity={0.8} />
        <HindiTag x={360} y={930} text="ड्राइवर सो गया होगा?" color={C.teal} size={32} />
        <Person x={360} y={1180} scale={0.82} jacket={C.orange} expr="think" frame={frame} arm="scratch" />
      </g>
    );
  },
  driverSmall: ({ frame }) => {
    const gears = [0, 1, 2].map((i) => frame * (i % 2 ? -0.9 : 0.7) + i * 40);
    return (
      <g>
        {/* huge machinery / gears behind */}
        {[{ x: 180, y: 520, r: 150 }, { x: 520, y: 430, r: 110 }, { x: 430, y: 700, r: 86 }].map((g0, gi) => (
          <g key={gi} transform={`rotate(${gears[gi]} ${g0.x} ${g0.y})`} opacity={0.5}>
            {Array.from({ length: 8 }).map((_, i) => (
              <rect key={i} x={g0.x - 16} y={g0.y - g0.r - 22} width={32} height={48} rx={9} fill="#35507a" transform={`rotate(${i * 45} ${g0.x} ${g0.y})`} />
            ))}
            <circle cx={g0.x} cy={g0.y} r={g0.r} fill="#24497c" />
            <circle cx={g0.x} cy={g0.y} r={g0.r * 0.4} fill="#0b1e3a" />
          </g>
        ))}
        {/* tiny driver, bottom corner */}
        <circle cx={118} cy={876} r={86} fill={C.orange} opacity={0.14} />
        <Person x={118} y={1010} scale={0.52} jacket={C.orange} expr="normal" frame={frame} arm="wave" />
        <HindiTag x={118} y={796} text="सबसे छोटा किरदार" color={C.orange} size={23} />
        <Tag x={520} y={1010} text="THE SYSTEM IS HUGE" color="#7d99bd" size={26} />
      </g>
    );
  },
  trainQueue: ({ frame, dur }) => {
    const creep = interpolate(frame, [0, dur], [0, 26], clamp);
    return (
      <g>
        <Track y={880} frame={frame} />
        <g transform={`translate(${creep} 0)`}>
          <TrainUnit x={470} y={880} scale={0.92} frame={frame} kind="loco" wheelSpeed={1.2} driver />
          <TrainUnit x={140} y={880} scale={0.92} frame={frame} kind="coach" wheelSpeed={1.2} faces />
        </g>
        <g opacity={0.75} transform="translate(-30 -118) scale(0.94)">
          <Track y={880} frame={frame} />
          <TrainUnit x={330} y={880} scale={0.8} frame={frame} kind="coach" color="#2e6da4" wheelSpeed={1.2} />
          <TrainUnit x={30} y={880} scale={0.8} frame={frame} kind="loco" color="#5d7a3a" wheelSpeed={1.2} />
        </g>
        <SignalPost x={652} y={880} scale={0.9} frame={frame} state="red" />
        <Tag x={300} y={330} text="ONE TRACK" color={C.orange} size={30} />
        <HindiTag x={330} y={420} text="दर्जनों ट्रेनें, एक ही पटरी" color={C.teal} size={27} />
      </g>
    );
  },
  leadStop: ({ frame, dur }) => {
    const stopAt = dur * 0.45;
    const x = interpolate(frame, [0, stopAt], [-40, 300], { ...clamp, easing: Easing.out(Easing.cubic) });
    const speed = frame < stopAt ? 7 : 0;
    const brakeGlow = frame > stopAt - 12 && frame < stopAt + 26 ? 0.65 : 0;
    return (
      <g>
        <Track y={860} frame={frame} scroll={frame < stopAt ? 6 : 0} />
        <TrainUnit x={x} y={860} scale={1.05} frame={frame} kind="loco" wheelSpeed={speed} driver />
        <TrainUnit x={x - 330} y={860} scale={1.05} frame={frame} kind="coach" wheelSpeed={speed} faces />
        {/* brake glow + sparks */}
        <circle cx={x + 66} cy={806} r={40} fill={C.red} opacity={brakeGlow} />
        {frame > stopAt - 10 && frame < stopAt + 8 && [0, 1, 2, 3].map((i) => (
          <line key={i} x1={x + 40 + i * 18} y1={838} x2={x + 26 + i * 22} y2={862} stroke="#ffd94d" strokeWidth={5} strokeLinecap="round" opacity={0.9 - i * 0.18} />
        ))}
        <SignalPost x={620} y={860} frame={frame} state="red" />
        <Tag x={300} y={330} text="FULL STOP." color={C.red} size={32} />
        <Person x={110} y={1130} scale={0.85} jacket={C.teal} expr="worried" frame={frame} arm="point" />
      </g>
    );
  },
  dominoStop: ({ frame, dur }) => {
    // three trains halt one after another
    const stops = [0.18, 0.45, 0.72].map((f) => dur * f);
    const xs = stops.map((s, i) => interpolate(frame, [Math.max(s - 26, 0), s], [0, 1], clamp));
    const baseX = [560, 250, -60];
    return (
      <g>
        <Track y={900} frame={frame} />
        {[0, 1, 2].map((i) => {
          const moving = frame < stops[i];
          const halt = xs[i] >= 1;
          const bounce = halt && frame < stops[i] + 12 ? Math.sin((frame - stops[i]) * 1.4) * 5 : 0;
          return (
            <g key={i} transform={`translate(${baseX[i] - (1 - xs[i]) * 130} ${bounce})`} opacity={1 - i * 0.16}>
              <TrainUnit x={0} y={900} scale={0.78 - i * 0.05} frame={frame} kind={i === 0 ? "loco" : "coach"}
                color={i === 1 ? "#2e6da4" : i === 2 ? "#5d7a3a" : "#c8452c"} wheelSpeed={moving ? 6 : 0} faces={i > 0} driver={i === 0} />
              {halt && <circle cx={60} cy={838} r={16} fill={C.red} opacity={0.55 + Math.sin(frame / 4) * 0.3} />}
            </g>
          );
        })}
        <HindiTag x={360} y={330} text="एक रुकी... सब रुकीं" color={C.red} size={34} />
        <Tag x={360} y={430} text="THE CASCADE EFFECT" color={C.teal} size={27} />
      </g>
    );
  },
  tenMinClock: ({ frame }) => {
    const hand = interpolate(frame, [6, 66], [0, 360 * 2], clamp);
    return (
      <g>
        <circle cx={360} cy={560} r={196} fill="#e8eef6" stroke={C.orange} strokeWidth={12} />
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i * 30 * Math.PI) / 180;
          return <line key={i} x1={360 + Math.cos(a) * 158} y1={560 + Math.sin(a) * 158} x2={360 + Math.cos(a) * 178} y2={560 + Math.sin(a) * 178} stroke="#0b1e3a" strokeWidth={7} strokeLinecap="round" />;
        })}
        <g transform={`rotate(${hand} 360 560)`}>
          <line x1={360} y1={560} x2={360} y2={428} stroke="#0b1e3a" strokeWidth={13} strokeLinecap="round" />
        </g>
        <g transform={`rotate(${hand / 12} 360 560)`}>
          <line x1={360} y1={560} x2={446} y2={560} stroke={C.red} strokeWidth={10} strokeLinecap="round" />
        </g>
        <circle cx={360} cy={560} r={15} fill={C.red} />
        <g transform={`translate(360 880) scale(${spr(frame, 14)})`}>
          <Tag x={0} y={0} text="JUST 10 MINUTES LATE" color={C.orange} size={31} />
        </g>
        <Person x={120} y={1120} scale={0.85} jacket={C.orange} expr="normal" frame={frame} arm="point" />
        <Person x={606} y={1120} scale={0.85} jacket={C.teal} expr="think" frame={frame} arm="scratch" flip />
      </g>
    );
  },
  poisonSpread: ({ frame, dur }) => {
    const spread = interpolate(frame, [8, dur - 8], [0, 1], clamp);
    const stations = [110, 235, 360, 485, 610];
    return (
      <g>
        <rect x={60} y={300} width={600} height={560} rx={26} fill="#10263f" stroke="#35507a" strokeWidth={5} />
        {/* route */}
        <path d="M 110 700 C 220 560 250 640 360 520 C 450 425 520 470 610 380" fill="none" stroke="#35507a" strokeWidth={12} strokeLinecap="round" />
        <path d="M 110 700 C 220 560 250 640 360 520 C 450 425 520 470 610 380" fill="none" stroke={C.red} strokeWidth={12} strokeLinecap="round"
          strokeDasharray={640} strokeDashoffset={640 * (1 - spread)} opacity={0.95} />
        {stations.map((sx, i) => {
          const sy = [700, 585, 520, 462, 380][i];
          const hit = spread * 4.4 > i;
          return (
            <g key={i}>
              <circle cx={sx} cy={sy} r={hit ? 24 + Math.sin(frame / 5 + i) * 4 : 17} fill={hit ? C.red : "#24497c"} stroke="#dbe7f5" strokeWidth={4} />
              {hit && <text x={sx} y={sy - 42} textAnchor="middle" fontSize={24} fontWeight={800} fill={C.red} fontFamily={FONT}>+{10 + i * 14} MIN</text>}
            </g>
          );
        })}
        <HindiTag x={360} y={960} text="देरी फैलती है... ज़हर की तरह" color={C.red} size={30} />
        <DataDots frame={frame} n={10} spread={330} cy={240} />
      </g>
    );
  },
  fogSignal: ({ frame }) => {
    const pulse = 0.3 + Math.abs(Math.sin(frame / 14)) * 0.25;
    return (
      <g>
        <Track y={920} frame={frame} />
        <SignalPost x={400} y={920} scale={1.5} frame={frame} state="dim" />
        {/* fog banks drifting */}
        {[0, 1, 2, 3].map((i) => {
          const fx = ((frame * (0.7 + i * 0.23) + i * 260) % 980) - 130;
          return (
            <ellipse key={i} cx={fx} cy={430 + i * 170} rx={230} ry={64} fill="#cfe0f2" opacity={0.16 + (i % 2) * 0.05} />
          );
        })}
        <ellipse cx={360} cy={640} rx={420} ry={120} fill="#cfe0f2" opacity={pulse * 0.4} />
        <HindiTag x={360} y={240} text="कोहरा... सिग्नल गायब" color="#7d99bd" size={32} />
        <Person x={130} y={1120} scale={0.85} jacket={C.orange} expr="worried" frame={frame} arm="point" />
      </g>
    );
  },
  fogCrawl: ({ frame, dur }) => {
    const x = interpolate(frame, [0, dur], [240, 330], clamp);
    return (
      <g>
        <Track y={880} frame={frame} scroll={1.1} />
        <TrainUnit x={x} y={880} scale={1.02} frame={frame} kind="loco" wheelSpeed={1.1} driver />
        <TrainUnit x={x - 322} y={880} scale={1.02} frame={frame} kind="coach" wheelSpeed={1.1} />
        {/* headlight cone */}
        <path d={`M ${x + 168} 806 L ${x + 430} 748 L ${x + 430} 872 Z`} fill="#ffe9a8" opacity={0.16 + Math.sin(frame / 7) * 0.04} />
        {[0, 1, 2, 3, 4].map((i) => {
          const fx = ((frame * (0.9 + i * 0.3) + i * 210) % 1020) - 150;
          return <ellipse key={i} cx={fx} cy={380 + i * 130} rx={240} ry={58} fill="#cfe0f2" opacity={0.15} />;
        })}
        <Tag x={360} y={300} text="SLOW... VERY SLOW" color="#7d99bd" size={29} />
        <HindiTag x={360} y={1060} text="चाहकर भी तेज़ नहीं चल सकती" color={C.teal} size={28} />
      </g>
    );
  },
  freightPass: ({ frame, dur }) => {
    const x = interpolate(frame, [0, dur], [-460, 900], clamp);
    return (
      <g>
        <Track y={840} frame={frame} scroll={9} />
        <g transform={`translate(${x} 0)`}>
          <TrainUnit x={330} y={840} scale={1.05} frame={frame} kind="loco" color="#5d7a3a" wheelSpeed={11} />
          <TrainUnit x={-190} y={840} scale={1.05} frame={frame} kind="freight" wheelSpeed={11} />
        </g>
        <Track y={1010} frame={frame} />
        <TrainUnit x={330} y={1010} scale={0.8} frame={frame} kind="coach" wheelSpeed={0} faces />
        <HindiTag x={360} y={300} text="पहले मालगाड़ी..." color={C.orange} size={34} />
        <Person x={110} y={1210} scale={0.72} jacket={C.orange} expr="worried" frame={frame} arm="up" />
      </g>
    );
  },
  vipPass: ({ frame, dur }) => {
    const x = interpolate(frame, [0, dur], [-520, 980], { ...clamp, easing: Easing.in(Easing.quad) });
    return (
      <g>
        <Track y={840} frame={frame} scroll={13} />
        {/* speed lines */}
        {[0, 1, 2, 3].map((i) => (
          <line key={i} x1={x - 320 - i * 60} y1={620 + i * 52} x2={x - 130 - i * 30} y2={620 + i * 52} stroke="#dbe7f5" strokeWidth={7} strokeLinecap="round" opacity={0.5 - i * 0.09} />
        ))}
        <g transform={`translate(${x} 0)`}>
          <TrainUnit x={120} y={840} scale={1.05} frame={frame} kind="vip" wheelSpeed={14} faces />
          <TrainUnit x={-215} y={840} scale={1.05} frame={frame} kind="vip" wheelSpeed={14} />
        </g>
        <Track y={1010} frame={frame} />
        <TrainUnit x={330} y={1010} scale={0.8} frame={frame} kind="coach" wheelSpeed={0} />
        <HindiTag x={360} y={300} text="...या VIP ट्रेन" color={C.red} size={34} />
        <Tag x={360} y={392} text="PRIORITY PASS" color={C.orange} size={26} />
      </g>
    );
  },
  sideLineWait: ({ frame }) => {
    const sway = Math.sin(frame / 20) * 2;
    return (
      <g>
        {/* main line (empty, in front) */}
        <Track y={1010} frame={frame} />
        <text x={80} y={1078} fontSize={25} fontWeight={700} fill="#7d99bd" fontFamily={FONT}>MAIN LINE — EMPTY</text>
        {/* side line behind */}
        <g transform={`translate(0 ${sway})`}>
          <Track y={800} frame={frame} />
          <TrainUnit x={300} y={800} scale={0.98} frame={frame} kind="loco" color="#8a8f98" wheelSpeed={0} driver />
          <TrainUnit x={-30} y={800} scale={0.98} frame={frame} kind="coach" color="#8a8f98" wheelSpeed={0} faces />
        </g>
        <HindiTag x={360} y={420} text="साइड लाइन पर इंतज़ार..." color="#7d99bd" size={32} />
        {/* waiting clock ticks */}
        <g transform={`translate(612 560) scale(${spr(frame, 10)})`}>
          <circle cx={0} cy={0} r={52} fill="#e8eef6" stroke="#35507a" strokeWidth={7} />
          <line x1={0} y1={0} x2={0} y2={-32} stroke="#0b1e3a" strokeWidth={7} strokeLinecap="round" transform={`rotate(${frame * 3} 0 0)`} />
          <line x1={0} y1={0} x2={24} y2={10} stroke={C.red} strokeWidth={6} strokeLinecap="round" />
        </g>
        <Person x={120} y={1210} scale={0.78} jacket={C.teal} expr="worried" frame={frame} arm="down" />
      </g>
    );
  },
  trackRepair: ({ frame }) => {
    const hammer = Math.abs(Math.sin(frame / 4.5)) * 22;
    const spark = frame % 18 < 4;
    return (
      <g>
        <Track y={900} frame={frame} />
        {/* removed rail section */}
        <rect x={300} y={872} width={150} height={16} rx={7} fill="#22304a" transform="rotate(-7 375 880)" />
        {/* worker 1 hammering */}
        <g transform="translate(250 900)">
          <path d="M -14 -104 L -26 0 M 14 -104 L 30 0" stroke="#2b3a55" strokeWidth={22} strokeLinecap="round" />
          <rect x={-46} y={-216} width={92} height={122} rx={32} fill={C.orange} />
          <circle cx={0} cy={-262} r={44} fill="#f2c29b" />
          <path d="M -46 -272 A 46 46 0 0 1 46 -272 L 48 -258 L -48 -258 Z" fill="#ffd94d" />
          <g transform={`rotate(${-52 + hammer} 40 -200)`}>
            <path d="M 40 -200 L 66 -118" stroke={C.orange} strokeWidth={20} strokeLinecap="round" />
            <rect x={52} y={-128} width={52} height={26} rx={7} fill="#637b99" transform="rotate(24 78 -115)" />
          </g>
        </g>
        {spark && [0, 1, 2].map((i) => (
          <line key={i} x1={330} y1={884} x2={330 + (i - 1) * 34} y2={884 - 30 - i * 8} stroke="#ffd94d" strokeWidth={5} strokeLinecap="round" />
        ))}
        {/* worker 2 with wrench + sign */}
        <Person x={520} y={900} scale={0.95} jacket={C.teal} expr="normal" frame={frame} arm="point" />
        <g transform={`translate(610 700) rotate(${Math.sin(frame / 12) * 3})`}>
          <rect x={-78} y={-40} width={156} height={80} rx={12} fill="#ffd94d" />
          <text x={0} y={12} textAnchor="middle" fontSize={33} fontWeight={800} fill="#0b1e3a" fontFamily={HINDI_FONT}>मरम्मत</text>
        </g>
        <Tag x={300} y={300} text="TRACK REPAIR" color={C.orange} size={29} />
      </g>
    );
  },
  signalFault: ({ frame }) => (
    <g>
      <Track y={920} frame={frame} />
      <SignalPost x={360} y={920} scale={1.6} frame={frame} state="flicker" />
      {[0, 1, 2].map((i) => {
        const on = frame % 26 > i * 7 && frame % 26 < i * 7 + 5;
        return on ? (
          <path key={i} d={`M ${250 - i * 40} ${420 + i * 60} l -18 26 14 0 -20 30`} stroke="#ffd94d" strokeWidth={6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ) : null;
      })}
      <HindiTag x={360} y={1060} text="सिग्नल की खराबी" color={C.red} size={32} />
      <Person x={130} y={1150} scale={0.8} jacket={C.orange} expr="shock" frame={frame} arm="point" />
      <Person x={600} y={1150} scale={0.8} jacket={C.teal} expr="worried" frame={frame} arm="down" flip />
    </g>
  ),
  crowdSwell: ({ frame, dur }) => {
    const spots = [
      { x: 84, j: "#35507a" }, { x: 196, j: C.teal }, { x: 308, j: "#5d7a3a" }, { x: 420, j: C.orange },
      { x: 532, j: "#7a4a8a" }, { x: 636, j: "#2e6da4" }, { x: 140, j: "#8a5a2b" }, { x: 478, j: "#c8452c" },
    ];
    return (
      <g>
        <rect x={-40} y={320} width={800} height={22} fill="#16283f" />
        {spots.map((p, i) => {
          const inn = spr(frame, Math.round((dur * i) / spots.length) - 6);
          const back = i > 5;
          return (
            <g key={i} transform={`translate(0 ${back ? -120 : 0}) scale(1)`} opacity={inn}>
              <Person x={p.x} y={back ? 1010 : 1060} scale={(back ? 0.78 : 0.94) * Math.max(inn, 0.01)} jacket={p.j} expr={i === 3 ? "worried" : "normal"} frame={frame + i * 31} arm="down" flip={i % 2 === 1} />
            </g>
          );
        })}
        <rect x={-40} y={1060} width={800} height={12} fill="rgba(219,231,245,0.25)" />
        <HindiTag x={360} y={250} text="हर स्टेशन पर बढ़ती भीड़" color={C.orange} size={31} />
      </g>
    );
  },
  notOneMan: ({ frame, dur }) => {
    const fade = interpolate(frame, [dur * 0.25, dur * 0.7], [1, 0.35], clamp);
    const icons = [
      { t: "TRACK", x: 150, y: 420 }, { t: "SIGNAL", x: 570, y: 420 },
      { t: "WEATHER", x: 150, y: 660 }, { t: "CROWD", x: 570, y: 660 },
    ];
    return (
      <g>
        <g opacity={fade}>
          <Person x={360} y={1000} scale={1.05} jacket={C.orange} expr="normal" frame={frame} arm="down" />
        </g>
        {icons.map((ic, i) => {
          const inn = spr(frame, 16 + i * 14);
          return (
            <g key={i} transform={`translate(${ic.x} ${ic.y}) scale(${inn})`} opacity={inn}>
              <circle cx={0} cy={0} r={64} fill="#16283f" stroke={C.teal} strokeWidth={5} />
              <text x={0} y={9} textAnchor="middle" fontSize={24} fontWeight={800} fill={C.teal} fontFamily={FONT}>{ic.t}</text>
            </g>
          );
        })}
        <HindiTag x={360} y={240} text="किसी एक इंसान की गलती नहीं" color={C.teal} size={31} />
      </g>
    );
  },
  networkGrow: ({ frame, dur }) => {
    const grow = interpolate(frame, [4, dur - 6], [0, 1], clamp);
    const nodes = [
      { x: 360, y: 600 }, { x: 180, y: 440 }, { x: 540, y: 440 }, { x: 150, y: 720 },
      { x: 570, y: 720 }, { x: 360, y: 330 }, { x: 360, y: 880 }, { x: 90, y: 580 }, { x: 630, y: 580 },
    ];
    const links: [number, number][] = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [1, 5], [2, 5], [1, 7], [2, 8], [3, 6], [4, 6], [7, 3], [8, 4]];
    return (
      <g>
        {links.map(([a, b], i) => {
          const on = grow * links.length > i;
          return on ? <line key={i} x1={nodes[a].x} y1={nodes[a].y} x2={nodes[b].x} y2={nodes[b].y} stroke={C.teal} strokeWidth={4} opacity={0.55} /> : null;
        })}
        {nodes.map((p, i) => {
          const inn = spr(frame, 6 + i * 6);
          return (
            <g key={i} transform={`translate(${p.x} ${p.y}) scale(${inn})`}>
              <circle cx={0} cy={0} r={i === 0 ? 26 : 17} fill={i === 0 ? C.orange : "#24497c"} stroke="#dbe7f5" strokeWidth={4} />
              {i === 0 && <circle cx={0} cy={0} r={9} fill="#0b1e3a" />}
            </g>
          );
        })}
        {/* a train dot travelling a link */}
        {(() => {
          const p = ((frame % 80) / 80);
          const x = interpolate(p, [0, 1], [360, 570]);
          const y = interpolate(p, [0, 1], [600, 720]) - Math.sin(p * Math.PI) * 22;
          return <rect x={x - 16} y={y - 10} width={32} height={20} rx={6} fill={C.orange} />;
        })()}
        <Tag x={360} y={240} text="ONE GIANT NETWORK" color={C.teal} size={30} />
        <HindiTag x={360} y={1030} text="हजारों किलोमीटर का नेटवर्क" color={C.orange} size={29} />
      </g>
    );
  },
  distanceRipple: ({ frame, dur }) => {
    const cyc = (frame % 90) / 90;
    return (
      <g>
        <rect x={60} y={330} width={600} height={500} rx={26} fill="#10263f" stroke="#35507a" strokeWidth={5} />
        {[0, 1, 2, 3].map((i) => (
          <g key={i} stroke="rgba(219,231,245,0.14)" strokeWidth={4}>
            <line x1={60} y1={450 + i * 110} x2={660} y2={450 + i * 110} />
            <line x1={190 + i * 110} y1={330} x2={190 + i * 110} y2={830} />
          </g>
        ))}
        {/* origin point + expanding ripple */}
        <circle cx={180} cy={690} r={15} fill={C.red} />
        {[0, 1, 2].map((i) => {
          const p = (cyc + i / 3) % 1;
          return <circle key={i} cx={180} cy={690} r={20 + p * 330} fill="none" stroke={C.red} strokeWidth={5} opacity={(1 - p) * 0.8} />;
        })}
        {/* distant station flashing when ripple arrives */}
        <g transform="translate(560 430)">
          <rect x={-52} y={-16} width={104} height={66} rx={9} fill={cyc > 0.72 ? C.red : "#24497c"} />
          <path d="M -62 -16 L 0 -52 L 62 -16 Z" fill="#35507a" />
          <text x={0} y={28} textAnchor="middle" fontSize={25} fontWeight={800} fill="#ffffff" fontFamily={FONT}>LATE!</text>
        </g>
        {/* scale bar */}
        <line x1={110} y1={910} x2={610} y2={910} stroke="#dbe7f5" strokeWidth={6} />
        {[110, 235, 360, 485, 610].map((x, i) => (
          <line key={i} x1={x} y1={896} x2={x} y2={924} stroke="#dbe7f5" strokeWidth={6} />
        ))}
        <text x={360} y={968} textAnchor="middle" fontSize={28} fontWeight={800} fill="#dbe7f5" fontFamily={FONT}>500 km AWAY</text>
        <HindiTag x={360} y={240} text="असर सैकड़ों किलोमीटर दूर तक" color={C.red} size={29} />
      </g>
    );
  },
  nextTimeThink: ({ frame }) => {
    const bubble = spr(frame, 14);
    return (
      <g>
        <rect x={-40} y={320} width={800} height={22} fill="#16283f" />
        <circle cx={140} cy={520} r={46} fill="#ffd98a" opacity={0.55 + Math.sin(frame / 9) * 0.15} />
        <rect x={135} y={520} width={10} height={230} fill="#35507a" />
        <Person x={300} y={1010} scale={1.12} jacket={C.orange} expr="think" frame={frame} arm="scratch" />
        <g transform={`translate(520 420) scale(${bubble})`}>
          <ellipse cx={0} cy={0} rx={128} ry={94} fill="#ffffff" />
          <g transform="scale(0.42) translate(-360 -560)">
            <text x={360} y={640} textAnchor="middle" fontSize={150} fontWeight={800} fill={C.orangeDark} fontFamily={FONT}>?</text>
          </g>
        </g>
        <circle cx={418} cy={528} r={17 * bubble} fill="#ffffff" opacity={0.9} />
        <circle cx={382} cy={572} r={12 * bubble} fill="#ffffff" opacity={0.8} />
        <rect x={-40} y={1010} width={800} height={12} fill="rgba(219,231,245,0.25)" />
        <HindiTag x={360} y={1090} text="अगली बार... पहले सोचो" color={C.teal} size={30} />
      </g>
    );
  },
  wrongQuestion: ({ frame, dur }) => {
    const strike = interpolate(frame, [dur * 0.35, dur * 0.8], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
    return (
      <g>
        <g transform={`translate(360 540) scale(${spr(frame, 4, theme.spring.snappy)})`}>
          <rect x={-300} y={-92} width={600} height={184} rx={24} fill="#ffffff" />
          <text x={0} y={22} textAnchor="middle" fontSize={52} fontWeight={700} fill="#0b1e3a" fontFamily={HINDI_FONT}>ट्रेन लेट क्यों हुई?</text>
        </g>
        <line x1={70} y1={548} x2={70 + 580 * strike} y2={532} stroke={C.red} strokeWidth={13} strokeLinecap="round" />
        <Person x={360} y={1030} scale={1.05} jacket={C.orange} expr="confident" frame={frame} arm="point" />
        <Tag x={360} y={300} text="NOT THIS QUESTION" color={C.red} size={30} />
      </g>
    );
  },
  networkFinale: ({ frame }) => {
    const burst = spr(frame, 6);
    const nodes = [
      { x: 360, y: 560 }, { x: 170, y: 400 }, { x: 550, y: 400 }, { x: 130, y: 660 },
      { x: 590, y: 660 }, { x: 360, y: 300 }, { x: 360, y: 830 }, { x: 230, y: 800 }, { x: 500, y: 800 },
    ];
    const links: [number, number][] = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [1, 5], [2, 5], [3, 6], [4, 6], [6, 7], [6, 8], [1, 3], [2, 4]];
    return (
      <g>
        <DataDots frame={frame} n={26} spread={345} cy={560} />
        <g transform={`translate(360 560) scale(${0.6 + burst * 0.4}) translate(-360 -560)`}>
          {links.map(([a, b], i) => (
            <line key={i} x1={nodes[a].x} y1={nodes[a].y} x2={nodes[b].x} y2={nodes[b].y} stroke={C.teal} strokeWidth={5} opacity={0.6} />
          ))}
          {/* trains running smoothly along links */}
          {links.slice(0, 6).map(([a, b], i) => {
            const p = ((frame * (0.008 + i * 0.0016) + i * 0.23) % 1);
            const x = nodes[a].x + (nodes[b].x - nodes[a].x) * p;
            const y = nodes[a].y + (nodes[b].y - nodes[a].y) * p;
            return <rect key={i} x={x - 17} y={y - 11} width={34} height={22} rx={7} fill={i % 2 ? C.orange : "#ffd94d"} />;
          })}
          {nodes.map((p, i) => (
            <g key={i}>
              <circle cx={p.x} cy={p.y} r={i === 0 ? 30 : 19} fill={i === 0 ? C.orange : "#24497c"} stroke="#dbe7f5" strokeWidth={4} />
              {i === 0 && <circle cx={p.x} cy={p.y} r={11} fill="#0b1e3a" />}
            </g>
          ))}
        </g>
        <Person x={150} y={1120} scale={1.02} jacket={C.orange} expr="confident" frame={frame} arm="point" />
        <Person x={578} y={1120} scale={1.02} jacket={C.teal} expr="happy" frame={frame} arm="wave" flip />
        <HindiTag x={360} y={252} text="और फिर भी... ये रोज़ चलता है" color={C.orange} size={31} />
      </g>
    );
  },
};

// ---------------- Camera + shot shell ----------------
const cameraFor = (move: Move, p: number, frame: number, index: number) => {
  const e = Easing.inOut(Easing.cubic)(Math.min(p, 1));
  let scale = 1.12, x = 0, y = 0;
  switch (move) {
    case "pushIn": scale = interpolate(e, [0, 1], [1.05, 1.24]); x = interpolate(e, [0, 1], [-16, 16]); break;
    case "pullBack": scale = interpolate(e, [0, 1], [1.3, 1.06]); y = interpolate(e, [0, 1], [26, -8]); break;
    case "driftL": scale = 1.15; x = interpolate(e, [0, 1], [38, -38]); break;
    case "driftR": scale = 1.15; x = interpolate(e, [0, 1], [-38, 38]); break;
    case "tiltUp": scale = 1.14; y = interpolate(e, [0, 1], [46, -34]); break;
    case "orbit": scale = 1.16; x = Math.sin(p * Math.PI) * 52 - 26; y = Math.cos(p * Math.PI) * 18 - 9; break;
    case "whipIn": scale = interpolate(Math.min(p * 2.2, 1), [0, 1], [1.0, 1.26], { easing: Easing.out(Easing.cubic) }); x = interpolate(e, [0, 1], [30, -12]); break;
  }
  const roll = Math.sin(frame / 52 + index * 1.7) * 1.9;
  return { scale, x, y, roll };
};

const ShotShell: React.FC<{ shot: Shot; index: number }> = ({ shot, index }) => {
  const frame = useCurrentFrame();
  const dur = shot.end - shot.start;
  const p = frame / Math.max(dur, 1);
  const cam = cameraFor(shot.move, p, shot.start + frame, index);
  const opacity = index === 0 ? 1 : interpolate(frame, [0, OVERLAP], [0, 1], clamp);
  const Visual = VISUALS[shot.visual];
  return (
    <AbsoluteFill style={{ opacity, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute", inset: 0,
          transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.scale}) rotate(${cam.roll}deg)`,
        }}
      >
        <svg width={720} height={1280} viewBox="0 0 720 1280">
          <Visual frame={frame} dur={dur} />
        </svg>
      </div>
      <div style={{
        position: "absolute", bottom: -120, left: -90, width: 240, height: 380,
        borderRadius: "46% 54% 0 0", backgroundColor: "rgba(4,12,24,0.6)",
        filter: "blur(16px)", transform: `translateX(${-cam.x * 1.8}px)`,
      }} />
      <div style={{
        position: "absolute", bottom: -150, right: -100, width: 260, height: 420,
        borderRadius: "54% 46% 0 0", backgroundColor: "rgba(4,12,24,0.55)",
        filter: "blur(18px)", transform: `translateX(${-cam.x * 1.8}px)`,
      }} />
    </AbsoluteFill>
  );
};

// ---------------- Living background ----------------
const Ambience: React.FC = () => {
  const frame = useCurrentFrame();
  const glowX = Math.sin(frame / 130) * 70;
  const glowY = Math.cos(frame / 170) * 50;
  return (
    <AbsoluteFill style={{ backgroundColor: C.navyDeep, overflow: "hidden" }}>
      <AbsoluteFill style={{
        background: `radial-gradient(circle at ${50 + glowX / 9}% ${32 + glowY / 9}%, ${C.navyLight} 0%, ${C.navy} 54%, ${C.navyDeep} 100%)`,
      }} />
      <svg width={720} height={1280} viewBox="0 0 720 1280">
        {Array.from({ length: 34 }).map((_, i) => {
          const sx = ((i * 173) % 720) + Math.sin(frame / 40 + i * 2.1) * 16;
          const sy = 1280 - (((i * 251) + frame * (0.55 + (i % 4) * 0.22)) % 1360);
          return (
            <circle key={i} cx={sx} cy={sy} r={2.4 + (i % 3) * 1.6}
              fill={i % 4 === 0 ? C.orange : "#9fc6e8"}
              opacity={0.22 + Math.abs(Math.sin(frame / 26 + i * 1.9)) * 0.4} />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

// ---------------- Chrome: top pill + subtitle pill ----------------
const TopPill: React.FC<{ label: string; duration: number }> = ({ label, duration }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const inn = spring({ frame, fps, config: theme.spring.bouncy });
  const out = interpolate(frame, [duration - 7, duration], [1, 0], clamp);
  return (
    <div style={{
      position: "absolute", top: 84, left: 0, right: 0, display: "flex", justifyContent: "center",
      opacity: inn * out,
      transform: `translateY(${interpolate(inn, [0, 1], [-44, 0])}px) scale(${interpolate(inn, [0, 1], [0.86, 1])})`,
    }}>
      <div style={{
        backgroundColor: C.pillBg, border: "1.5px solid rgba(255,255,255,0.35)", color: C.white,
        fontSize: theme.font.labelSize, fontWeight: 700, letterSpacing: 2.5,
        padding: "14px 30px", borderRadius: 999, fontFamily: FONT, whiteSpace: "nowrap",
      }}>
        {label}
      </div>
    </div>
  );
};

const SubtitlePill: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cur = SUBS.find((s) => frame >= s.start && frame < s.end) ?? SUBS[SUBS.length - 1];
  const local = frame - cur.start;
  const inn = spring({ frame: local, fps, config: theme.spring.soft });
  return (
    <div style={{
      position: "absolute", bottom: 92, left: 0, right: 0, display: "flex", justifyContent: "center",
      opacity: inn, transform: `translateY(${interpolate(inn, [0, 1], [26, 0])}px) scale(${interpolate(inn, [0, 1], [0.94, 1])})`,
    }}>
      <div style={{
        backgroundColor: C.subtitleBg, color: C.white, fontSize: 34, fontWeight: 600,
        lineHeight: 1.45, textAlign: "center", padding: "16px 30px", borderRadius: 20,
        maxWidth: 630, fontFamily: HINDI_FONT,
      }}>
        {cur.text}
      </div>
    </div>
  );
};

// ---------------- Reel ----------------
export const TrainLateReel: React.FC = () => {
  const frame = useCurrentFrame();
  const jitterX = Math.sin(frame / 7.3) * 1.4;
  const jitterY = Math.cos(frame / 6.1) * 1.2;
  return (
    <AbsoluteFill style={{ backgroundColor: C.navyDeep }}>
      <Ambience />
      <AbsoluteFill style={{ transform: `translate(${jitterX}px, ${jitterY}px)` }}>
        {SHOTS.map((shot, i) => (
          <Sequence
            key={i}
            from={shot.start}
            durationInFrames={shot.end - shot.start + (i < SHOTS.length - 1 ? OVERLAP : 0)}
          >
            <ShotShell shot={shot} index={i} />
          </Sequence>
        ))}
      </AbsoluteFill>
      {LINES.map((line, i) => (
        <Sequence key={i} from={lineStarts[i]} durationInFrames={TRAINLATE_LINE_FRAMES[i]}>
          <TopPill label={line.label} duration={TRAINLATE_LINE_FRAMES[i]} />
        </Sequence>
      ))}
      <SubtitlePill />
      <AbsoluteFill style={{
        background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(0,0,0,0.42) 100%)",
        pointerEvents: "none",
      }} />
      {TRAINLATE_AUDIO_READY && AUDIO_START_LINES.map((lineIdx, ci) => (
        <Sequence key={ci} from={lineStarts[lineIdx]} durationInFrames={TRAINLATE_TOTAL - lineStarts[lineIdx]}>
          <Audio src={staticFile(`audio-train-rick/chunk${ci + 1}.mp3`)} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
