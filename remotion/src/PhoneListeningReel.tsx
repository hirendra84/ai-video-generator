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
  PHONE_LINE_FRAMES,
  PHONE_GAP_FRAMES,
  PHONE_TOTAL,
} from "./phone-listening-data";

// Ricks Clips-inspired demo reel: "Kya mera phone meri baatein sun raha hai?"
// Constant motion, continuous camera flight (push/pull/drift/roll instead of
// cuts), narration acted out literally, new composition every ~2-2.5s,
// moving dissolves between shots. Brand identity kept: dark navy, flat
// characters, English top pill label, Hindi (Devanagari) subtitle pill.

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const C = theme.colors;
const FONT = theme.font.family;
const HINDI_FONT = "'Noto Sans Devanagari', Arial, sans-serif";
const OVERLAP = 8; // moving-dissolve overlap frames

// ---------------- Script lines (verbatim) + top pill labels ----------------
const LINES: { text: string; label: string }[] = [
  { label: "JUST THINKING ABOUT IT?", text: "कभी ऐसा हुआ है कि तुम किसी चीज़ के बारे में सिर्फ सोच रहे हो... और कुछ देर बाद वही चीज़ तुम्हारे फोन पर दिखाई देने लगती है?" },
  { label: "NEVER SEARCHED. STILL ADS?", text: "तुमने कभी उसे Google पर सर्च नहीं किया, किसी को मैसेज नहीं किया, फिर भी Instagram पर उसी चीज़ के विज्ञापन आने लगते हैं।" },
  { label: "ONE QUESTION...", text: "और फिर तुम्हारे मन में एक सवाल आता है..." },
  { label: "IS MY PHONE LISTENING?", text: "क्या मेरा फोन मेरी बातें सुन रहा है?" },
  { label: "THE TRUTH IS SCARIER", text: "लेकिन शायद सच्चाई इससे भी ज्यादा डरावनी है।" },
  { label: "IT DOESN'T NEED TO LISTEN", text: "तुम्हारे फोन को तुम्हारी बातें सुनने की जरूरत ही नहीं है।" },
  { label: "THOUSANDS OF SIGNALS", text: "क्योंकि तुम दिनभर जो करते हो, वो खुद तुम्हारे बारे में हजारों संकेत छोड़ता है।" },
  { label: "EVERY MOVE IS DATA", text: "तुम कितनी देर किसी वीडियो पर रुकते हो, किस पोस्ट को दोबारा देखते हो, किस जगह जाते हो, किस समय ऑनलाइन आते हो, किस तरह के लोगों से जुड़े हो..." },
  { label: "YOUR DIGITAL PROFILE", text: "ये सारी छोटी-छोटी चीजें मिलकर तुम्हारी एक डिजिटल प्रोफाइल बनाती हैं।" },
  { label: "IT KNOWS YOUR TASTE", text: "और मशीन लर्निंग की मदद से एल्गोरिदम सिर्फ ये नहीं समझते कि तुम्हें क्या पसंद है..." },
  { label: "IT PREDICTS YOUR FUTURE", text: "वो ये अनुमान लगाने की कोशिश करते हैं कि भविष्य में तुम्हें क्या पसंद आने वाला है।" },
  { label: "LIKES. WEAKNESSES. NEXT BUY.", text: "सोचो, एक ऐसी मशीन जो तुम्हारी पसंद, तुम्हारी कमजोरियों और तुम्हारी अगली खरीदारी का अंदाजा लगा सकती है..." },
  { label: "BEFORE YOU DECIDE", text: "वो भी तब, जब तुमने खुद अभी तक फैसला नहीं किया हो।" },
  { label: "PREDICTIVE ANALYTICS", text: "इसे Predictive Analytics कहते हैं।" },
  { label: "THE STRANGEST TRUTH", text: "और शायद यही आधुनिक इंटरनेट की सबसे अजीब सच्चाई है..." },
  { label: "YOU'RE NOT USING IT", text: "तुम इंटरनेट इस्तेमाल नहीं कर रहे होते..." },
  { label: "IT'S UNDERSTANDING YOU", text: "इंटरनेट तुम्हारे व्यवहार को समझ रहा होता है।" },
  { label: "THE REAL QUESTION", text: "और सबसे बड़ा सवाल ये नहीं है कि टेक्नोलॉजी तुम्हारे बारे में कितना जानती है..." },
  { label: "DO YOU KNOW YOURSELF?", text: "सवाल ये है कि क्या तुम खुद अपने बारे में इतना जानते हो?" },
];

// chunk boundaries: gaps after line 4 and line 10; audio starts at lines 0/5/11
const GAP_AFTER = new Set([4, 10]);
const AUDIO_START_LINES = [0, 5, 11];

const lineStarts: number[] = [];
{
  let t = 0;
  LINES.forEach((_, i) => {
    lineStarts.push(t);
    t += PHONE_LINE_FRAMES[i] + (GAP_AFTER.has(i) ? PHONE_GAP_FRAMES : 0);
  });
}

// ---------------- Shot list: visual + camera move per narration beat ----------------
type Move = "pushIn" | "pullBack" | "driftL" | "driftR" | "tiltUp" | "orbit" | "whipIn";
type ShotDef = { visual: string; move: Move; weight?: number };

const LINE_SHOTS: ShotDef[][] = [
  [{ visual: "thoughtShoe", move: "pushIn" }, { visual: "phoneBuzz", move: "whipIn" }, { visual: "phoneAd", move: "pullBack" }],
  [{ visual: "searchCross", move: "driftR" }, { visual: "chatCross", move: "driftL" }, { visual: "adFeed", move: "pushIn" }],
  [{ visual: "questionBubble", move: "tiltUp" }],
  [{ visual: "phoneEar", move: "pushIn" }, { visual: "shockReveal", move: "pullBack" }],
  [{ visual: "scaryPhone", move: "whipIn" }],
  [{ visual: "micCross", move: "orbit" }],
  [{ visual: "signalTrail", move: "driftR" }, { visual: "dotConstellation", move: "pullBack" }],
  [{ visual: "videoPause", move: "driftL" }, { visual: "mapPin", move: "pushIn" }, { visual: "clockNetwork", move: "orbit" }],
  [{ visual: "profileCard", move: "pullBack" }],
  [{ visual: "algoBrain", move: "pushIn" }, { visual: "algoBrain", move: "orbit" }],
  [{ visual: "futureBag", move: "driftR" }, { visual: "futureBag", move: "whipIn" }],
  [{ visual: "machineCards", move: "driftR" }, { visual: "bagZoom", move: "pushIn" }],
  [{ visual: "headScratch", move: "pullBack" }, { visual: "headScratch", move: "driftL" }],
  [{ visual: "bigWordChart", move: "pullBack" }],
  [{ visual: "globeNet", move: "orbit" }],
  [{ visual: "arrowReverse", move: "driftL" }],
  [{ visual: "eyeScan", move: "pushIn" }, { visual: "profileComplete", move: "pullBack" }],
  [{ visual: "serverCounters", move: "tiltUp" }, { visual: "serverCounters", move: "pushIn" }],
  [{ visual: "mirrorSelf", move: "driftR" }, { visual: "finaleWide", move: "pullBack" }],
];

type Shot = { visual: string; move: Move; start: number; end: number; line: number };
const SHOTS: Shot[] = [];
LINE_SHOTS.forEach((defs, line) => {
  const totalW = defs.reduce((a, d) => a + (d.weight ?? 1), 0);
  let t = lineStarts[line];
  defs.forEach((d, i) => {
    const dur = Math.round((PHONE_LINE_FRAMES[line] * (d.weight ?? 1)) / totalW);
    const end = i === defs.length - 1 ? lineStarts[line] + PHONE_LINE_FRAMES[line] : t + dur;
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
    const dur = Math.round((PHONE_LINE_FRAMES[li] * w) / totalWords);
    const end = ci === chunks.length - 1 ? lineStarts[li] + PHONE_LINE_FRAMES[li] : t + dur;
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
      {/* legs */}
      <path d={`M -18 -118 L ${-18 - legSwing} 0`} stroke="#2b3a55" strokeWidth={26} strokeLinecap="round" />
      <path d={`M 18 -118 L ${18 + legSwing} 0`} stroke="#22304a" strokeWidth={26} strokeLinecap="round" />
      {/* arms (behind body for left) */}
      <g transform={`rotate(${armL} -52 -238)`}>
        <path d="M -52 -238 L -78 -140" stroke={jacket} strokeWidth={24} strokeLinecap="round" />
        <circle cx={-78} cy={-136} r={14} fill="#f2c29b" />
      </g>
      {/* body */}
      <rect x={-58} y={-262} width={116} height={158} rx={40} fill={jacket} />
      <rect x={-58} y={-262} width={116} height={34} rx={17} fill="rgba(255,255,255,0.18)" />
      {/* right arm */}
      <g transform={`rotate(${armR} 52 -238)`}>
        <path d="M 52 -238 L 80 -142" stroke={jacket} strokeWidth={24} strokeLinecap="round" />
        <circle cx={80} cy={-138} r={14} fill="#f2c29b" />
      </g>
      {/* head */}
      <circle cx={0} cy={-322} r={56} fill="#f2c29b" />
      <path d="M -56 -330 A 56 56 0 0 1 56 -330 L 56 -344 A 56 56 0 0 0 -56 -344 Z" fill="#232323" />
      <Face expr={expr} frame={frame} cx={0} cy={-318} r={52} />
    </g>
  );
};

const Phone: React.FC<{
  x: number; y: number; w?: number; glow?: string; frame: number; children?: React.ReactNode; tilt?: number;
}> = ({ x, y, w = 250, glow, frame, children, tilt = 0 }) => {
  const h = w * 2.02;
  const pulse = 0.55 + Math.sin(frame / 9) * 0.2;
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt + Math.sin(frame / 26) * 1.2})`}>
      {glow && <rect x={-w / 2 - 16} y={-h / 2 - 16} width={w + 32} height={h + 32} rx={44} fill={glow} opacity={pulse * 0.35} />}
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={34} fill="#16283f" stroke="#35507a" strokeWidth={6} />
      <rect x={-w / 2 + 14} y={-h / 2 + 14} width={w - 28} height={h - 28} rx={24} fill="#0e2a4d" />
      <rect x={-42} y={-h / 2 + 24} width={84} height={16} rx={8} fill="#35507a" />
      {children}
    </g>
  );
};

const Shoe: React.FC<{ x: number; y: number; scale?: number; color?: string }> = ({
  x, y, scale = 1, color = C.orange,
}) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path d="M -78 26 L -78 -18 Q -78 -34 -58 -30 L -18 -8 Q 30 8 66 14 Q 86 18 84 30 L 84 38 L -78 38 Z" fill={color} />
    <rect x={-82} y={38} width={170} height={16} rx={8} fill="#ffffff" />
    <path d="M -40 -22 L -22 -4 M -16 -14 L 2 2 M 8 -6 L 24 8" stroke="#ffffff" strokeWidth={7} strokeLinecap="round" />
  </g>
);

const Bag: React.FC<{ x: number; y: number; scale?: number; color?: string }> = ({
  x, y, scale = 1, color = C.teal,
}) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path d="M -34 -58 A 34 34 0 0 1 34 -58" fill="none" stroke={color} strokeWidth={13} />
    <path d="M -62 -52 L 62 -52 L 52 74 L -52 74 Z" fill={color} />
    <circle cx={0} cy={8} r={24} fill="rgba(11,30,58,0.35)" />
    <text x={0} y={20} textAnchor="middle" fontSize={32} fontWeight={800} fill="#0b1e3a" fontFamily={FONT}>₹</text>
  </g>
);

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

const Cross: React.FC<{ x: number; y: number; scale: number }> = ({ x, y, scale }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`} stroke={C.red} strokeWidth={20} strokeLinecap="round">
    <path d="M -52 -52 L 52 52" />
    <path d="M 52 -52 L -52 52" />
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

// ---------------- Shot visuals (720x1280 SVG stage) ----------------
type VisualProps = { frame: number; dur: number };
const spr = (
  frame: number,
  delay = 0,
  cfg: { damping: number; stiffness: number; mass: number } = theme.spring.bouncy,
) => spring({ frame: frame - delay, fps: 30, config: cfg });

const VISUALS: Record<string, React.FC<VisualProps>> = {
  thoughtShoe: ({ frame }) => {
    const bubble = spr(frame, 12);
    const shoeIn = spr(frame, 30);
    return (
      <g>
        <rect x={70} y={760} width={430} height={150} rx={44} fill="#1d3a63" />
        <rect x={50} y={660} width={120} height={250} rx={40} fill="#24497c" />
        <rect x={420} y={660} width={110} height={250} rx={40} fill="#24497c" />
        <Person x={265} y={905} scale={1.05} jacket={C.orange} expr="think" frame={frame} arm="scratch" />
        <circle cx={395} cy={520} r={17 * bubble} fill="#ffffff" opacity={0.9} />
        <circle cx={440} cy={468} r={26 * bubble} fill="#ffffff" opacity={0.95} />
        <g transform={`translate(520 360) scale(${bubble})`}>
          <ellipse cx={0} cy={0} rx={158} ry={118} fill="#ffffff" />
          <g transform={`scale(${shoeIn})`}>
            <Shoe x={0} y={-6} scale={1.05} />
          </g>
          <text x={0} y={88} textAnchor="middle" fontSize={27} fontWeight={800} fill="#0b1e3a" fontFamily={FONT}>NEW SHOES?</text>
        </g>
        <DataDots frame={frame} n={12} spread={330} cy={520} />
      </g>
    );
  },
  phoneBuzz: ({ frame }) => {
    const buzz = Math.sin(frame * 2.4) * (frame < 40 ? 5 : 1.5);
    const notif = spr(frame, 16);
    return (
      <g>
        <Person x={180} y={920} scale={1} jacket={C.orange} expr="normal" frame={frame} arm="hold" />
        <g transform={`translate(${buzz} 0)`}>
          <Phone x={470} y={610} w={300} glow={C.orange} frame={frame} tilt={-4}>
            <g transform={`translate(0 ${interpolate(notif, [0, 1], [-160, -120])})`} opacity={notif}>
              <rect x={-118} y={-52} width={236} height={104} rx={20} fill="#ffffff" />
              <circle cx={-82} cy={0} r={24} fill={C.orange} />
              <text x={-82} y={10} textAnchor="middle" fontSize={26} fontWeight={800} fill="#fff" fontFamily={FONT}>!</text>
              <rect x={-44} y={-26} width={140} height={17} rx={8} fill="#0b1e3a" opacity={0.8} />
              <rect x={-44} y={4} width={104} height={15} rx={7} fill="#0b1e3a" opacity={0.4} />
            </g>
            <Shoe x={0} y={120} scale={1.15} />
          </Phone>
        </g>
        {[0, 1, 2].map((i) => (
          <path key={i} d={`M ${300 - i * 34} ${430 - i * 8} q -26 60 0 120`} stroke={C.orange} strokeWidth={9} fill="none" strokeLinecap="round" opacity={0.35 + 0.3 * Math.sin(frame / 5 + i)} />
        ))}
      </g>
    );
  },
  phoneAd: ({ frame }) => {
    const adIn = spr(frame, 8);
    return (
      <g>
        <Phone x={360} y={620} w={360} glow={C.teal} frame={frame}>
          <g transform={`translate(0 ${interpolate(adIn, [0, 1], [260, 30])})`} opacity={adIn}>
            <rect x={-150} y={-190} width={300} height={380} rx={24} fill="#ffffff" />
            <Tag x={-92} y={-150} text="AD" color={C.red} size={24} />
            <Shoe x={0} y={-40} scale={1.35} />
            <text x={0} y={86} textAnchor="middle" fontSize={34} fontWeight={800} fill="#0b1e3a" fontFamily={FONT}>RUNNING SHOES</text>
            <text x={0} y={132} textAnchor="middle" fontSize={30} fontWeight={800} fill={C.orangeDark} fontFamily={FONT}>50% OFF · TODAY</text>
            <rect x={-96} y={152} width={192} height={0} fill="none" />
          </g>
        </Phone>
        <Person x={118} y={960} scale={0.82} jacket={C.orange} expr="shock" frame={frame} arm="point" />
        <Person x={612} y={960} scale={0.82} jacket={C.teal} expr="worried" frame={frame} arm="up" flip />
      </g>
    );
  },
  searchCross: ({ frame }) => {
    const bar = spr(frame, 4, theme.spring.snappy);
    const cross = spr(frame, 34);
    const cursor = frame % 30 < 15 ? 1 : 0;
    return (
      <g>
        <text x={360} y={430} textAnchor="middle" fontSize={64} fontWeight={800} fontFamily={FONT}>
          <tspan fill="#4285f4">G</tspan><tspan fill="#ea4335">o</tspan><tspan fill="#fbbc05">o</tspan>
          <tspan fill="#4285f4">g</tspan><tspan fill="#34a853">l</tspan><tspan fill="#ea4335">e</tspan>
        </text>
        <g transform={`translate(360 560) scale(${bar})`}>
          <rect x={-290} y={-52} width={580} height={104} rx={52} fill="#ffffff" />
          <circle cx={-228} cy={0} r={24} fill="none" stroke="#5f6368" strokeWidth={9} />
          <path d="M -210 18 L -186 42" stroke="#5f6368" strokeWidth={10} strokeLinecap="round" />
          <rect x={-150} y={-24} width={6} height={48} fill="#0b1e3a" opacity={cursor} />
          <text x={-128} y={12} fontSize={31} fill="#9aa5b1" fontFamily={FONT}>shoes...</text>
        </g>
        <Cross x={360} y={560} scale={cross * 2.1} />
        <Tag x={360} y={760} text="NEVER SEARCHED" color={C.red} size={30} />
        <Person x={360} y={1080} scale={0.9} jacket={C.orange} expr="normal" frame={frame} arm="down" />
      </g>
    );
  },
  chatCross: ({ frame }) => {
    const cross = spr(frame, 36);
    return (
      <g>
        {[0, 1, 2].map((i) => {
          const inn = spr(frame, 6 + i * 12, theme.spring.soft);
          const left = i % 2 === 0;
          return (
            <g key={i} transform={`translate(${left ? 250 : 470} ${400 + i * 165}) scale(${inn})`} opacity={inn}>
              <rect x={-165} y={-58} width={330} height={116} rx={30} fill={left ? "#ffffff" : C.teal} />
              <rect x={-128} y={-30} width={210 - i * 34} height={18} rx={9} fill="#0b1e3a" opacity={0.55} />
              <rect x={-128} y={2} width={150 - i * 18} height={18} rx={9} fill="#0b1e3a" opacity={0.3} />
            </g>
          );
        })}
        <Cross x={360} y={565} scale={cross * 2.6} />
        <Tag x={360} y={940} text="NEVER MESSAGED" color={C.red} size={30} />
        <Person x={140} y={1120} scale={0.8} jacket={C.teal} expr="worried" frame={frame} arm="down" />
        <Person x={590} y={1120} scale={0.8} jacket={C.orange} expr="shock" frame={frame} arm="up" flip />
      </g>
    );
  },
  adFeed: ({ frame }) => {
    const scroll = (frame * 3.2) % 300;
    return (
      <g>
        <Phone x={360} y={620} w={370} glow={C.orange} frame={frame}>
          <clipPath id="feedClip"><rect x={-171} y={-360} width={342} height={720} rx={24} /></clipPath>
          <g clipPath="url(#feedClip)">
            {[0, 1, 2, 3].map((i) => (
              <g key={i} transform={`translate(0 ${-330 + i * 300 - scroll})`}>
                <rect x={-150} y={-135} width={300} height={270} rx={22} fill="#ffffff" />
                <Tag x={-96} y={-96} text="AD" color={C.red} size={21} />
                <Shoe x={0} y={-6} scale={1.1} color={i % 2 ? C.teal : C.orange} />
                <rect x={-110} y={72} width={220} height={20} rx={10} fill="#0b1e3a" opacity={0.65} />
                <rect x={-110} y={104} width={150} height={17} rx={8} fill="#0b1e3a" opacity={0.3} />
              </g>
            ))}
          </g>
        </Phone>
        <Tag x={360} y={1060} text="SAME AD. AGAIN." color={C.orange} size={29} />
      </g>
    );
  },
  questionBubble: ({ frame }) => {
    const q = spr(frame, 10);
    const tilt = Math.sin(frame / 16) * 4;
    return (
      <g>
        <g transform={`rotate(${tilt} 360 620)`}>
          <Person x={330} y={1010} scale={1.5} jacket={C.orange} expr="think" frame={frame} arm="scratch" />
        </g>
        <g transform={`translate(545 400) scale(${q})`}>
          <circle cx={0} cy={0} r={92} fill="#ffffff" />
          <text x={0} y={48} textAnchor="middle" fontSize={128} fontWeight={800} fill={C.orangeDark} fontFamily={FONT}>?</text>
        </g>
        <circle cx={452} cy={512} r={20 * q} fill="#ffffff" opacity={0.9} />
        <circle cx={415} cy={562} r={13 * q} fill="#ffffff" opacity={0.8} />
        <DataDots frame={frame} n={10} spread={320} cy={640} />
      </g>
    );
  },
  phoneEar: ({ frame }) => {
    const ear = spr(frame, 14);
    return (
      <g>
        <Person x={150} y={900} scale={1.05} jacket={C.orange} expr="normal" frame={frame} arm="point" />
        {[0, 1, 2].map((i) => {
          const p = ((frame + i * 14) % 42) / 42;
          return (
            <path key={i} d={`M ${268 + p * 90} ${560 - p * 30} q 34 44 0 96`} stroke={C.teal} strokeWidth={9} fill="none" strokeLinecap="round" opacity={1 - p} />
          );
        })}
        <Phone x={520} y={620} w={300} glow={C.red} frame={frame} tilt={5}>
          <g transform={`translate(0 -40) scale(${ear})`}>
            <path d="M -58 -84 A 92 92 0 1 1 58 66 A 58 58 0 1 1 -20 -22 A 34 34 0 1 0 26 22" fill="none" stroke="#f2c29b" strokeWidth={30} strokeLinecap="round" />
          </g>
          <circle cx={86} cy={-238} r={15} fill={C.red} opacity={0.5 + Math.sin(frame / 4) * 0.5} />
          <text x={0} y={238} textAnchor="middle" fontSize={30} fontWeight={800} fill={C.red} fontFamily={FONT} letterSpacing={3}>LISTENING?</text>
        </Phone>
      </g>
    );
  },
  shockReveal: ({ frame }) => {
    const glow = 0.5 + Math.sin(frame / 6) * 0.3;
    return (
      <g>
        <circle cx={360} cy={560} r={270} fill={C.red} opacity={glow * 0.16} />
        <Phone x={360} y={570} w={265} glow={C.red} frame={frame}>
          <circle cx={0} cy={-60} r={62} fill="none" stroke={C.red} strokeWidth={13} />
          <circle cx={0} cy={-60} r={24} fill={C.red} opacity={0.6 + Math.sin(frame / 5) * 0.4} />
          <text x={0} y={150} textAnchor="middle" fontSize={33} fontWeight={800} fill="#ffffff" fontFamily={FONT}>MIC ON?</text>
        </Phone>
        <Person x={140} y={1010} scale={1.1} jacket={C.orange} expr="shock" frame={frame} arm="up" />
        <Person x={588} y={1010} scale={1.1} jacket={C.teal} expr="shock" frame={frame} arm="up" flip />
        <Tag x={360} y={1025} text="WAIT... WHAT?!" color={C.red} size={32} />
      </g>
    );
  },
  scaryPhone: ({ frame }) => {
    const pulse = 1 + Math.sin(frame / 7) * 0.05;
    return (
      <g>
        <circle cx={360} cy={620} r={330 * pulse} fill={C.red} opacity={0.13} />
        <circle cx={360} cy={620} r={225 * pulse} fill={C.red} opacity={0.15} />
        <Phone x={360} y={620} w={320} glow={C.red} frame={frame}>
          <path d="M -96 -150 L -30 -60 L -78 10 L 6 96 L -40 196" stroke={C.red} strokeWidth={8} fill="none" opacity={0.85} />
          <circle cx={0} cy={-30} r={54} fill="none" stroke="#ffffff" strokeWidth={11} />
          <circle cx={0} cy={-30} r={19} fill={C.red} />
          <text x={0} y={230} textAnchor="middle" fontSize={31} fontWeight={800} fill={C.red} fontFamily={FONT} letterSpacing={2}>SCARIER TRUTH</text>
        </Phone>
        <Person x={110} y={1060} scale={0.85} jacket={C.orange} expr="worried" frame={frame} arm="down" />
        <Person x={616} y={1060} scale={0.85} jacket={C.teal} expr="worried" frame={frame} arm="down" flip />
      </g>
    );
  },
  micCross: ({ frame }) => {
    const cross = spr(frame, 26);
    const shake = Math.sin(frame / 3.2) * (frame > 26 && frame < 62 ? 7 : 2);
    return (
      <g>
        <g transform={`translate(${360 + shake} 560)`}>
          <rect x={-58} y={-210} width={116} height={240} rx={58} fill={C.teal} />
          <path d="M -118 -60 A 118 118 0 0 0 118 -60" fill="none" stroke="#dbe7f5" strokeWidth={20} strokeLinecap="round" />
          <path d="M 0 62 L 0 170 M -84 196 L 84 196" stroke="#dbe7f5" strokeWidth={20} strokeLinecap="round" />
          {[0, 1, 2].map((i) => (
            <path key={i} d={`M ${-150 - i * 42} ${-150 - i * 10} q -30 62 0 124`} stroke={C.teal} strokeWidth={9} fill="none" strokeLinecap="round" opacity={0.65 - i * 0.18} />
          ))}
        </g>
        <Cross x={360} y={540} scale={cross * 3} />
        <Tag x={360} y={880} text="NO MIC NEEDED" color={C.teal} size={31} />
        <Person x={360} y={1170} scale={0.85} jacket={C.orange} expr="shock" frame={frame} arm="point" />
      </g>
    );
  },
  signalTrail: ({ frame, dur }) => {
    const walkX = interpolate(frame, [0, dur], [120, 560], clamp);
    return (
      <g>
        <rect x={0} y={952} width={720} height={10} fill="rgba(219,231,245,0.35)" />
        {Array.from({ length: 16 }).map((_, i) => {
          const dx = 90 + i * 34;
          const on = dx < walkX - 30;
          return (
            <circle key={i} cx={dx} cy={925 - (i % 3) * 26 + Math.sin(frame / 9 + i) * 6} r={on ? 9 : 5}
              fill={i % 3 === 0 ? C.orange : C.teal} opacity={on ? 0.95 : 0.25} />
          );
        })}
        <Person x={walkX} y={950} scale={1.05} jacket={C.orange} expr="normal" frame={frame} arm="hold" walk />
        <Phone x={walkX + 96} y={690} w={86} frame={frame} tilt={8} />
        <Tag x={360} y={300} text="1000s OF SIGNALS" color={C.orange} size={31} />
        <DataDots frame={frame} n={14} spread={340} cy={520} />
      </g>
    );
  },
  dotConstellation: ({ frame }) => {
    const pts = Array.from({ length: 14 }).map((_, i) => {
      const a = (i / 14) * Math.PI * 2 + frame / 160;
      const rad = 150 + ((i * 53) % 130);
      return { x: 360 + Math.cos(a) * rad, y: 600 + Math.sin(a) * rad * 0.78 };
    });
    return (
      <g>
        {pts.map((p, i) => {
          const q = pts[(i + 3) % pts.length];
          return <line key={i} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={C.teal} strokeWidth={2.5} opacity={0.4} />;
        })}
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={9 + (i % 3) * 4} fill={i % 3 === 0 ? C.orange : C.teal} opacity={0.7 + Math.sin(frame / 7 + i) * 0.3} />
        ))}
        <Person x={360} y={1030} scale={1} jacket={C.orange} expr="think" frame={frame} arm="down" />
        <Tag x={360} y={300} text="EVERY DAY. EVERY TAP." color={C.teal} size={29} />
      </g>
    );
  },
  videoPause: ({ frame, dur }) => {
    const prog = interpolate(frame, [0, dur], [0.15, 0.72], clamp);
    return (
      <g>
        <rect x={80} y={360} width={560} height={360} rx={26} fill="#10263f" stroke="#35507a" strokeWidth={5} />
        <circle cx={360} cy={520} r={74} fill={C.red} opacity={0.92} />
        <path d="M 338 482 L 398 520 L 338 558 Z" fill="#ffffff" />
        <rect x={112} y={668} width={496} height={14} rx={7} fill="rgba(255,255,255,0.22)" />
        <rect x={112} y={668} width={496 * prog} height={14} rx={7} fill={C.red} />
        <circle cx={112 + 496 * prog} cy={675} r={15} fill="#ffffff" />
        <g transform={`translate(568 330) scale(${spr(frame, 18)})`}>
          <path d="M -72 0 C -36 -44 36 -44 72 0 C 36 44 -36 44 -72 0 Z" fill="none" stroke={C.teal} strokeWidth={9} />
          <circle cx={0} cy={0} r={21} fill={C.teal} />
        </g>
        <Tag x={250} y={812} text="WATCH TIME" color={C.orange} size={28} />
        <Tag x={492} y={812} text="REWATCH" color={C.teal} size={28} />
        <Person x={360} y={1130} scale={0.88} jacket={C.orange} expr="normal" frame={frame} arm="point" />
      </g>
    );
  },
  mapPin: ({ frame }) => {
    const pin = spr(frame, 30);
    const dash = interpolate(frame, [0, 70], [620, 0], clamp);
    return (
      <g>
        <rect x={70} y={330} width={580} height={480} rx={28} fill="#10263f" stroke="#35507a" strokeWidth={5} />
        {[0, 1, 2, 3].map((i) => (
          <g key={i} stroke="rgba(219,231,245,0.16)" strokeWidth={4}>
            <line x1={70} y1={450 + i * 110} x2={650} y2={450 + i * 110} />
            <line x1={200 + i * 110} y1={330} x2={200 + i * 110} y2={810} />
          </g>
        ))}
        <path d="M 140 740 C 260 640 240 520 360 540 C 470 558 470 440 575 420" fill="none" stroke={C.orange} strokeWidth={10} strokeLinecap="round" strokeDasharray={620} strokeDashoffset={dash} />
        <circle cx={140} cy={740} r={17} fill={C.teal} />
        <g transform={`translate(575 ${420 - interpolate(pin, [0, 1], [90, 0])}) scale(${pin})`}>
          <path d="M 0 66 C -52 6 -46 -58 0 -58 C 46 -58 52 6 0 66 Z" fill={C.red} />
          <circle cx={0} cy={-16} r={21} fill="#ffffff" />
        </g>
        <Tag x={360} y={905} text="EVERY PLACE YOU GO" color={C.orange} size={29} />
        <Person x={118} y={1150} scale={0.8} jacket={C.teal} expr="worried" frame={frame} arm="point" />
        <Person x={606} y={1150} scale={0.8} jacket={C.orange} expr="shock" frame={frame} arm="up" flip />
      </g>
    );
  },
  clockNetwork: ({ frame }) => {
    const hand = (frame * 7) % 360;
    const nodes = Array.from({ length: 6 }).map((_, i) => {
      const a = (i / 6) * Math.PI * 2 + frame / 130;
      return { x: 360 + Math.cos(a) * 248, y: 590 + Math.sin(a) * 205 };
    });
    return (
      <g>
        {nodes.map((p, i) => (
          <line key={i} x1={360} y1={590} x2={p.x} y2={p.y} stroke={C.teal} strokeWidth={3} opacity={0.45} />
        ))}
        <circle cx={360} cy={590} r={128} fill="#10263f" stroke={C.orange} strokeWidth={11} />
        <g transform={`rotate(${hand} 360 590)`}>
          <path d="M 360 590 L 360 500" stroke="#ffffff" strokeWidth={11} strokeLinecap="round" />
        </g>
        <g transform={`rotate(${(frame * 0.7) % 360} 360 590)`}>
          <path d="M 360 590 L 428 590" stroke={C.teal} strokeWidth={9} strokeLinecap="round" />
        </g>
        <circle cx={360} cy={590} r={14} fill={C.orange} />
        {nodes.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r={34} fill={i % 2 ? C.teal : C.orange} />
            <circle cx={p.x} cy={p.y - 9} r={13} fill="#f2c29b" />
            <path d={`M ${p.x - 17} ${p.y + 24} A 19 19 0 0 1 ${p.x + 17} ${p.y + 24}`} fill="#0b1e3a" opacity={0.55} />
          </g>
        ))}
        <Tag x={360} y={250} text="WHEN + WITH WHOM" color={C.teal} size={29} />
        <Person x={360} y={1120} scale={0.88} jacket={C.orange} expr="think" frame={frame} arm="down" />
      </g>
    );
  },
  profileCard: ({ frame }) => {
    const card = spr(frame, 6, theme.spring.snappy);
    const bars = [0.82, 0.64, 0.93, 0.47];
    return (
      <g>
        <DataDots frame={frame} n={20} spread={330} cy={590} />
        <g transform={`translate(360 600) scale(${card})`}>
          <rect x={-215} y={-285} width={430} height={570} rx={32} fill="#ffffff" />
          <circle cx={0} cy={-168} r={66} fill="#dbe7f5" />
          <circle cx={0} cy={-188} r={30} fill="#f2c29b" />
          <path d="M -46 -118 A 50 50 0 0 1 46 -118" fill={C.orange} />
          <rect x={-110} y={-72} width={220} height={22} rx={11} fill="#0b1e3a" opacity={0.75} />
          {bars.map((b, i) => {
            const fill = interpolate(frame, [24 + i * 13, 58 + i * 13], [0, b], clamp);
            return (
              <g key={i}>
                <rect x={-160} y={-16 + i * 66} width={320} height={26} rx={13} fill="#e3ecf7" />
                <rect x={-160} y={-16 + i * 66} width={320 * fill} height={26} rx={13} fill={i % 2 ? C.teal : C.orange} />
              </g>
            );
          })}
          <text x={0} y={262} textAnchor="middle" fontSize={27} fontWeight={800} fill="#0b1e3a" fontFamily={FONT} letterSpacing={2}>DIGITAL PROFILE</text>
        </g>
      </g>
    );
  },
  algoBrain: ({ frame }) => {
    const rot = (frame * 1.6) % 360;
    return (
      <g>
        <g transform={`rotate(${rot} 360 560)`}>
          {Array.from({ length: 8 }).map((_, i) => (
            <rect key={i} x={336} y={368} width={48} height={76} rx={14} fill={C.tealDark} transform={`rotate(${i * 45} 360 560)`} />
          ))}
          <circle cx={360} cy={560} r={148} fill={C.teal} />
        </g>
        <circle cx={360} cy={560} r={104} fill="#0e2a4d" />
        <path d="M 300 560 h34 l16 -42 l26 84 l18 -42 h44" stroke={C.orange} strokeWidth={11} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        {[0, 1, 2, 3, 4].map((i) => {
          const p = ((frame + i * 17) % 85) / 85;
          const sx = 90 + (i % 2) * 540;
          const px = sx + (360 - sx) * p;
          const py = 330 + (i % 3) * 90 + (560 - (330 + (i % 3) * 90)) * p - Math.sin(p * Math.PI) * 60;
          return (
            <path key={i} transform={`translate(${px} ${py}) scale(${1 - p * 0.4})`} opacity={1 - p * 0.5}
              d="M 0 22 C -34 -8 -20 -40 0 -24 C 20 -40 34 -8 0 22 Z" fill={C.red} />
          );
        })}
        <Tag x={360} y={880} text="MACHINE LEARNING" color={C.teal} size={30} />
        <Person x={140} y={1110} scale={0.85} jacket={C.orange} expr="happy" frame={frame} arm="point" />
        <Person x={590} y={1110} scale={0.85} jacket={C.teal} expr="normal" frame={frame} arm="wave" flip />
      </g>
    );
  },
  futureBag: ({ frame }) => {
    const bagIn = spr(frame, 26);
    const dash = (frame * 2) % 44;
    return (
      <g>
        <path d="M 70 830 L 650 830" stroke="rgba(219,231,245,0.4)" strokeWidth={8} strokeLinecap="round" />
        <path d="M 150 830 L 560 830" stroke={C.orange} strokeWidth={8} strokeLinecap="round" strokeDasharray="26 18" strokeDashoffset={-dash} />
        <path d="M 618 806 L 662 830 L 618 854" fill="none" stroke={C.orange} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" />
        <text x={130} y={770} fontSize={28} fontWeight={800} fill="#dbe7f5" fontFamily={FONT}>TODAY</text>
        <text x={512} y={770} fontSize={28} fontWeight={800} fill={C.orange} fontFamily={FONT}>TOMORROW</text>
        <Person x={165} y={828} scale={1.02} jacket={C.orange} expr="think" frame={frame} arm="scratch" />
        <circle cx={545} cy={600} r={128} fill={C.teal} opacity={0.16 + Math.sin(frame / 8) * 0.07} />
        <g transform={`translate(545 ${600 + Math.sin(frame / 11) * 12}) scale(${bagIn * 1.5})`}>
          <Bag x={0} y={0} scale={1} />
        </g>
        <Tag x={545} y={405} text="YOU'LL WANT THIS" color={C.teal} size={27} />
        <DataDots frame={frame} n={12} spread={320} cy={520} />
      </g>
    );
  },
  machineCards: ({ frame }) => {
    const cards = [
      { t: "पसंद", en: "LIKES", color: C.red },
      { t: "कमज़ोरी", en: "WEAKNESS", color: C.orange },
      { t: "अगली खरीदारी", en: "NEXT BUY", color: C.teal },
    ];
    return (
      <g>
        <rect x={235} y={300} width={250} height={330} rx={26} fill="#16283f" stroke="#35507a" strokeWidth={6} />
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <rect x={262} y={332 + i * 74} width={196} height={52} rx={12} fill="#0e2a4d" />
            <circle cx={292} cy={358 + i * 74} r={9} fill={frame % 40 > i * 9 ? C.green : "#35507a"} />
            <rect x={316} y={348 + i * 74} width={118} height={12} rx={6} fill="rgba(219,231,245,0.5)" />
            <rect x={316} y={368 + i * 74} width={84} height={10} rx={5} fill="rgba(219,231,245,0.28)" />
          </g>
        ))}
        {cards.map((c, i) => {
          const inn = spr(frame, 8 + i * 18);
          return (
            <g key={i} transform={`translate(${150 + i * 212} 748) scale(${inn})`} opacity={inn}>
              <rect x={-96} y={-86} width={192} height={172} rx={22} fill="#ffffff" />
              <rect x={-96} y={-86} width={192} height={52} rx={22} fill={c.color} />
              <text x={0} y={-48} textAnchor="middle" fontSize={25} fontWeight={800} fill="#0b1e3a" fontFamily={FONT}>{c.en}</text>
              <text x={0} y={38} textAnchor="middle" fontSize={i === 2 ? 30 : 40} fontWeight={700} fill="#0b1e3a" fontFamily={HINDI_FONT}>{c.t}</text>
            </g>
          );
        })}
        <Person x={112} y={1135} scale={0.78} jacket={C.orange} expr="worried" frame={frame} arm="down" />
        <Person x={612} y={1135} scale={0.78} jacket={C.teal} expr="shock" frame={frame} arm="point" flip />
      </g>
    );
  },
  bagZoom: ({ frame }) => {
    const zoom = spr(frame, 6);
    return (
      <g>
        <circle cx={360} cy={590} r={255} fill={C.teal} opacity={0.14 + Math.sin(frame / 8) * 0.05} />
        <g transform={`translate(360 ${590 + Math.sin(frame / 12) * 10}) scale(${zoom * 2.5})`}>
          <Bag x={0} y={0} scale={1} />
        </g>
        <g transform={`translate(545 800) rotate(${Math.sin(frame / 14) * 9})`}>
          <circle cx={0} cy={0} r={74} fill="rgba(255,255,255,0.14)" stroke="#ffffff" strokeWidth={11} />
          <path d="M 54 54 L 116 116" stroke="#ffffff" strokeWidth={20} strokeLinecap="round" />
        </g>
        <Tag x={360} y={290} text="NEXT PURCHASE: KNOWN" color={C.orange} size={29} />
        <DataDots frame={frame} n={14} spread={335} cy={590} />
      </g>
    );
  },
  headScratch: ({ frame }) => {
    const bubble = spr(frame, 14);
    return (
      <g>
        <Person x={255} y={960} scale={1.25} jacket={C.orange} expr="think" frame={frame} arm="scratch" />
        <g transform={`translate(430 400) scale(${bubble})`}>
          <ellipse cx={0} cy={0} rx={118} ry={86} fill="#ffffff" opacity={0.94} />
          <text x={0} y={30} textAnchor="middle" fontSize={84} fontWeight={800} fill="#9aa5b1" fontFamily={FONT}>?</text>
        </g>
        <circle cx={338} cy={505} r={15 * bubble} fill="#ffffff" opacity={0.85} />
        <rect x={520} y={700} width={140} height={190} rx={20} fill="#16283f" stroke="#35507a" strokeWidth={5} />
        {[0, 1].map((i) => (
          <g key={i}>
            <rect x={538} y={724 + i * 62} width={104} height={44} rx={10} fill="#0e2a4d" />
            <circle cx={558} cy={746 + i * 62} r={8} fill={C.green} />
          </g>
        ))}
        <g transform={`translate(590 ${640 + Math.sin(frame / 10) * 8}) scale(0.95)`}>
          <Bag x={0} y={0} scale={1} />
        </g>
        <Tag x={590} y={500} text="ALREADY DECIDED" color={C.teal} size={24} />
      </g>
    );
  },
  bigWordChart: ({ frame }) => {
    const w1 = spr(frame, 2, theme.spring.snappy);
    const w2 = spr(frame, 12, theme.spring.snappy);
    const line = interpolate(frame, [8, 52], [900, 0], clamp);
    return (
      <g>
        <path d="M 90 860 L 210 760 L 320 800 L 450 640 L 560 680 L 650 500" fill="none" stroke={C.teal} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={900} strokeDashoffset={line} />
        <path d="M 596 486 L 656 492 L 640 552" fill="none" stroke={C.teal} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" opacity={interpolate(frame, [44, 56], [0, 1], clamp)} />
        {[90, 210, 320, 450, 560].map((x, i) => (
          <circle key={i} cx={x} cy={[860, 760, 800, 640, 680][i]} r={13} fill={C.orange} opacity={interpolate(frame, [10 + i * 9, 20 + i * 9], [0, 1], clamp)} />
        ))}
        <g transform={`translate(360 430) scale(${w1})`} opacity={w1}>
          <text x={0} y={0} textAnchor="middle" fontSize={86} fontWeight={800} fill="#ffffff" fontFamily={FONT} letterSpacing={2}>PREDICTIVE</text>
        </g>
        <g transform={`translate(360 535) scale(${w2})`} opacity={w2}>
          <text x={0} y={0} textAnchor="middle" fontSize={86} fontWeight={800} fill={C.orange} fontFamily={FONT} letterSpacing={6}>ANALYTICS</text>
        </g>
        <Person x={130} y={1090} scale={0.85} jacket={C.orange} expr="shock" frame={frame} arm="point" />
        <Person x={596} y={1090} scale={0.85} jacket={C.teal} expr="happy" frame={frame} arm="wave" flip />
      </g>
    );
  },
  globeNet: ({ frame }) => {
    const nodes = Array.from({ length: 9 }).map((_, i) => {
      const a = (i / 9) * Math.PI * 2 + frame / 200;
      return { x: 360 + Math.cos(a) * 215, y: 590 + Math.sin(a) * 215 };
    });
    return (
      <g>
        <circle cx={360} cy={590} r={228} fill="#10263f" stroke={C.teal} strokeWidth={7} />
        {[0.35, 0.7, 1].map((s, i) => (
          <ellipse key={i} cx={360} cy={590} rx={228 * s} ry={228} fill="none" stroke="rgba(46,196,182,0.4)" strokeWidth={3.5} />
        ))}
        {[-140, -70, 0, 70, 140].map((dy, i) => (
          <path key={i} d={`M ${360 - Math.sqrt(228 * 228 - dy * dy)} ${590 + dy} Q 360 ${590 + dy + 42} ${360 + Math.sqrt(228 * 228 - dy * dy)} ${590 + dy}`} fill="none" stroke="rgba(46,196,182,0.4)" strokeWidth={3.5} />
        ))}
        {nodes.map((p, i) => (
          <g key={i}>
            <line x1={360} y1={590} x2={p.x} y2={p.y} stroke={C.orange} strokeWidth={2.5} opacity={0.4} />
            <circle cx={p.x} cy={p.y} r={11 + Math.sin(frame / 6 + i) * 3.5} fill={i % 2 ? C.orange : C.teal} />
          </g>
        ))}
        <circle cx={360} cy={590} r={17} fill="#ffffff" />
        <Tag x={360} y={255} text="THE MODERN INTERNET" color={C.teal} size={29} />
        <Person x={360} y={1120} scale={0.88} jacket={C.orange} expr="think" frame={frame} arm="down" />
      </g>
    );
  },
  arrowReverse: ({ frame, dur }) => {
    const flip = interpolate(frame, [dur * 0.35, dur * 0.75], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
    return (
      <g>
        <Person x={185} y={940} scale={1.15} jacket={C.orange} expr="normal" frame={frame} arm="hold" />
        <Phone x={545} y={630} w={255} glow={C.teal} frame={frame}>
          <circle cx={0} cy={-50} r={52} fill="none" stroke={C.teal} strokeWidth={11} />
          <circle cx={0} cy={-50} r={18} fill={C.teal} />
          <rect x={-80} y={70} width={160} height={18} rx={9} fill="rgba(219,231,245,0.6)" />
          <rect x={-80} y={104} width={116} height={18} rx={9} fill="rgba(219,231,245,0.35)" />
        </Phone>
        <g opacity={1 - flip}>
          <path d="M 290 560 L 400 560" stroke="#dbe7f5" strokeWidth={13} strokeLinecap="round" strokeDasharray="24 16" strokeDashoffset={-(frame * 2.4) % 40} />
          <path d="M 382 532 L 424 560 L 382 588" fill="none" stroke="#dbe7f5" strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" />
          <text x={345} y={515} textAnchor="middle" fontSize={27} fontWeight={800} fill="#dbe7f5" fontFamily={FONT}>YOU USE IT?</text>
        </g>
        <g opacity={flip}>
          <path d="M 400 690 L 292 690" stroke={C.orange} strokeWidth={15} strokeLinecap="round" strokeDasharray="24 16" strokeDashoffset={(frame * 2.4) % 40} />
          <path d="M 312 660 L 268 690 L 312 720" fill="none" stroke={C.orange} strokeWidth={15} strokeLinecap="round" strokeLinejoin="round" />
          <text x={345} y={762} textAnchor="middle" fontSize={27} fontWeight={800} fill={C.orange} fontFamily={FONT}>IT STUDIES YOU</text>
        </g>
      </g>
    );
  },
  eyeScan: ({ frame, dur }) => {
    const scanY = interpolate(frame % 64, [0, 64], [560, 940], clamp);
    const eyeBlink = frame % 130 < 5 ? 0.15 : 1;
    return (
      <g>
        <g transform={`translate(360 400) scale(1 ${eyeBlink})`}>
          <path d="M -235 0 C -120 -128 120 -128 235 0 C 120 128 -120 128 -235 0 Z" fill="#ffffff" />
          <circle cx={Math.sin(frame / 18) * 34} cy={0} r={76} fill={C.tealDark} />
          <circle cx={Math.sin(frame / 18) * 34} cy={0} r={34} fill="#0b1e3a" />
          <circle cx={Math.sin(frame / 18) * 34 + 24} cy={-26} r={13} fill="#ffffff" />
        </g>
        <Person x={360} y={1010} scale={1.18} jacket={C.orange} expr="worried" frame={frame} arm="down" />
        <rect x={205} y={scanY} width={310} height={9} rx={4} fill={C.teal} opacity={0.9} />
        <rect x={205} y={scanY - 46} width={310} height={46} fill={C.teal} opacity={0.14} />
        {[0, 1, 2, 3].map((i) => (
          <line key={i} x1={215 + i * 96} y1={575} x2={215 + i * 96} y2={985} stroke={C.teal} strokeWidth={2} opacity={0.3} />
        ))}
      </g>
    );
  },
  profileComplete: ({ frame }) => {
    const check = interpolate(frame, [30, 58], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
    const bars = [1, 0.88, 1, 0.76];
    return (
      <g>
        <DataDots frame={frame} n={24} spread={340} cy={590} />
        <g transform="translate(360 600)">
          <rect x={-215} y={-285} width={430} height={570} rx={32} fill="#ffffff" />
          <circle cx={0} cy={-168} r={66} fill="#dbe7f5" />
          <circle cx={0} cy={-188} r={30} fill="#f2c29b" />
          <path d="M -46 -118 A 50 50 0 0 1 46 -118" fill={C.orange} />
          {bars.map((b, i) => {
            const fill = interpolate(frame, [8 + i * 9, 40 + i * 9], [0.3, b], clamp);
            return (
              <g key={i}>
                <rect x={-160} y={-56 + i * 62} width={320} height={26} rx={13} fill="#e3ecf7" />
                <rect x={-160} y={-56 + i * 62} width={320 * fill} height={26} rx={13} fill={i % 2 ? C.teal : C.orange} />
              </g>
            );
          })}
          <circle cx={148} cy={-218} r={44} fill={C.green} />
          <path d="M 128 -218 L 143 -202 L 172 -238" fill="none" stroke="#0b1e3a" strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={80} strokeDashoffset={80 * (1 - check)} />
          <text x={0} y={262} textAnchor="middle" fontSize={29} fontWeight={800} fill="#0b1e3a" fontFamily={FONT}>PROFILE: COMPLETE</text>
        </g>
      </g>
    );
  },
  serverCounters: ({ frame }) => {
    const counts = [1284, 932, 4711].map((base, i) => base + Math.floor(frame * (3 + i * 2)));
    return (
      <g>
        {[0, 1, 2].map((r) => (
          <g key={r} transform={`translate(360 ${400 + r * 185})`}>
            <rect x={-250} y={-78} width={500} height={156} rx={22} fill="#16283f" stroke="#35507a" strokeWidth={5} />
            {[0, 1, 2, 3, 4].map((i) => (
              <circle key={i} cx={-205 + i * 42} cy={-34} r={10} fill={frame % 36 > i * 6 + r * 3 ? C.green : "#35507a"} />
            ))}
            <rect x={-205} y={4} width={250} height={17} rx={8} fill="rgba(219,231,245,0.45)" />
            <rect x={-205} y={36} width={170} height={15} rx={7} fill="rgba(219,231,245,0.25)" />
            <text x={228} y={26} textAnchor="end" fontSize={44} fontWeight={800} fill={r === 1 ? C.orange : C.teal} fontFamily={FONT}>
              {counts[r].toLocaleString("en-IN")}
            </text>
          </g>
        ))}
        <Tag x={360} y={275} text="DATA POINTS ABOUT YOU" color={C.orange} size={29} />
        <Person x={360} y={1150} scale={0.82} jacket={C.teal} expr="shock" frame={frame} arm="point" />
      </g>
    );
  },
  mirrorSelf: ({ frame }) => {
    const q = spr(frame, 20);
    return (
      <g>
        <Person x={215} y={980} scale={1.2} jacket={C.orange} expr="think" frame={frame} arm="scratch" />
        <rect x={415} y={330} width={240} height={560} rx={26} fill="#12325e" stroke="#7fa8d9" strokeWidth={7} />
        <path d="M 445 860 L 600 380" stroke="rgba(255,255,255,0.2)" strokeWidth={34} strokeLinecap="round" />
        <g opacity={0.92}>
          <Person x={535} y={880} scale={1.05} jacket="#35507a" expr="confident" frame={frame} arm="point" flip />
        </g>
        {[0, 1, 2].map((i) => (
          <text key={i} x={470 + i * 72} y={300 - (i % 2) * 36 + Math.sin(frame / 10 + i * 2) * 8} textAnchor="middle"
            fontSize={54} fontWeight={800} fill={C.orange} fontFamily={FONT} opacity={q}>?</text>
        ))}
        <Tag x={360} y={1035} text="DO YOU KNOW YOURSELF?" color={C.orange} size={29} />
      </g>
    );
  },
  finaleWide: ({ frame }) => {
    const burst = spr(frame, 8);
    return (
      <g>
        <DataDots frame={frame} n={30} spread={345} cy={560} />
        <g transform={`translate(360 430) scale(${burst})`}>
          <path d="M -200 0 C -102 -108 102 -108 200 0 C 102 108 -102 108 -200 0 Z" fill="#ffffff" />
          <circle cx={Math.sin(frame / 16) * 26} cy={0} r={64} fill={C.tealDark} />
          <circle cx={Math.sin(frame / 16) * 26} cy={0} r={29} fill="#0b1e3a" />
          <circle cx={Math.sin(frame / 16) * 26 + 20} cy={-22} r={11} fill="#ffffff" />
        </g>
        <Person x={185} y={1010} scale={1.12} jacket={C.orange} expr="confident" frame={frame} arm="point" />
        <Person x={540} y={1010} scale={1.12} jacket={C.teal} expr="happy" frame={frame} arm="wave" flip />
        <Phone x={362} y={830} w={150} glow={C.orange} frame={frame}>
          <text x={0} y={24} textAnchor="middle" fontSize={44} fontWeight={800} fill={C.orange} fontFamily={FONT}>?</text>
        </Phone>
        <Tag x={360} y={300} text="SO... WHO KNOWS YOU BEST?" color={C.orange} size={29} />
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
      {/* foreground parallax silhouettes (move faster than the world) */}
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
export const PhoneListeningReel: React.FC = () => {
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
        <Sequence key={i} from={lineStarts[i]} durationInFrames={PHONE_LINE_FRAMES[i]}>
          <TopPill label={line.label} duration={PHONE_LINE_FRAMES[i]} />
        </Sequence>
      ))}
      <SubtitlePill />
      <AbsoluteFill style={{
        background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(0,0,0,0.42) 100%)",
        pointerEvents: "none",
      }} />
      {AUDIO_START_LINES.map((lineIdx, ci) => (
        <Sequence key={ci} from={lineStarts[lineIdx]} durationInFrames={PHONE_TOTAL - lineStarts[lineIdx]}>
          <Audio src={staticFile(`audio-phone/chunk${ci + 1}.mp3`)} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
