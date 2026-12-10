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
import { theme, SCENE_FRAMES } from "./theme";
import {
  Scene1Phone,
  Scene3Trash,
  Scene4Storage,
  Scene5Overwrite,
} from "./scenes/ThreeScenes";
import { Scene2Diagram, Scene6Finale, Character } from "./scenes/TwoDScenes";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

type SceneDef = {
  label: string;
  audio: string;
  subtitles: [string, string]; // two chunks, switched at scene midpoint (caption chunking)
  render: (frame: number, duration: number) => React.ReactNode;
  overlay?: (frame: number, duration: number) => React.ReactNode;
  characters?: boolean;
};

const chip = (
  frame: number,
  fps: number,
  delay: number,
  text: string,
  color: string,
  top: number,
): React.ReactNode => {
  const s = spring({ frame: frame - delay, fps, config: theme.spring.bouncy });
  return (
    <div
      style={{
        position: "absolute",
        top,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        opacity: s,
        transform: `scale(${interpolate(s, [0, 1], [0.6, 1])})`,
      }}
    >
      <div
        style={{
          backgroundColor: color,
          color: "#0b1e3a",
          fontWeight: 800,
          fontSize: 30,
          letterSpacing: 1.5,
          padding: "12px 30px",
          borderRadius: 999,
          fontFamily: theme.font.family,
          boxShadow: "0 8px 30px rgba(0,0,0,0.45)",
        }}
      >
        {text}
      </div>
    </div>
  );
};

const SCENES: SceneDef[] = [
  {
    label: "DELETE KAR DIYA... PHIR BHI WAPAS?",
    audio: "audio/scene1.mp3",
    subtitles: [
      "Delete kar diya... phir bhi video wapas aa gaya?",
      "Aakhir phone se delete hota kya hai?",
    ],
    render: (frame, duration) => <Scene1Phone frame={frame} duration={duration} />,
    overlay: (frame, duration) => {
      const { fps } = { fps: 30 };
      void fps;
      // DELETE badge early, RECOVERED badge pops in the second half
      const half = duration / 2;
      return (
        <>
          {frame < half + 20 &&
            chip(frame, 30, 18, "DELETE ✕", theme.colors.red, 955)}
          {frame >= half - 10 &&
            chip(frame - half + 10, 30, 10, "RECOVERED!", theme.colors.green, 955)}
        </>
      );
    },
  },
  {
    label: "DELETE = SIRF NAAM MITTA HAI",
    audio: "audio/scene2.mp3",
    subtitles: [
      "Sach ye hai — delete dabane se sirf file ka naam aur entry mit ti hai.",
      "Asli data waisa ka waisa pada rehta hai.",
    ],
    render: (frame, duration) => <Scene2Diagram frame={frame} duration={duration} />,
  },
  {
    label: "PEHLA STOP: TRASH FOLDER",
    audio: "audio/scene3.mp3",
    subtitles: [
      "Pehle file trash folder mein jaati hai,",
      "jahan woh tees din tak rehti hai.",
    ],
    render: (frame, duration) => <Scene3Trash frame={frame} duration={duration} />,
    overlay: (frame) => chip(frame, 30, 90, "30 DAYS", theme.colors.teal, 955),
  },
  {
    label: "DATA AB BHI STORAGE MEIN HAI",
    audio: "audio/scene4.mp3",
    subtitles: [
      "Trash khaali karne ke baad bhi, data storage mein chhupa rehta hai —",
      "isiliye recovery apps use wapas nikaal lete hain.",
    ],
    render: (frame, duration) => <Scene4Storage frame={frame} duration={duration} />,
    overlay: (frame, duration) =>
      frame > duration / 2
        ? chip(frame - Math.floor(duration / 2), 30, 8, "RECOVERY APPS NIKAAL LETE HAIN", theme.colors.orange, 955)
        : null,
  },
  {
    label: "OVERWRITE = ASLI DELETE",
    audio: "audio/scene5.mp3",
    subtitles: [
      "Data tab sach mein mit ta hai jab uske upar naya data likha jaaye —",
      "use kehte hain overwrite.",
    ],
    render: (frame, duration) => <Scene5Overwrite frame={frame} duration={duration} />,
    overlay: (frame, duration) =>
      frame > duration - 90
        ? chip(frame - (duration - 90), 30, 6, "AB SACH MEIN GAYA", theme.colors.green, 955)
        : null,
  },
  {
    label: "PHONE BECHNE SE PEHLE...",
    audio: "audio/scene6.mp3",
    subtitles: [
      "Phone bechne se pehle sirf delete nahi, factory reset zaroor karein.",
      "Kya aapne kabhi deleted photo recover kiya hai? Comment mein batao!",
    ],
    render: (frame, duration) => <Scene6Finale frame={frame} duration={duration} />,
    characters: true,
  },
];

// ---------- Scene chrome: layered background, top pill, subtitle pill ----------
const SceneShell: React.FC<{ scene: SceneDef; index: number }> = ({ scene, index }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const duration = SCENE_FRAMES[index];

  // entrance: slide + fade in (never a lone fade — opacity + translate + scale together)
  const enter = spring({ frame, fps, config: theme.spring.snappy });
  // exit: faster than entrance, last 9 frames
  const exit = interpolate(frame, [duration - 9, duration], [0, 1], {
    ...clamp,
    easing: Easing.in(Easing.cubic),
  });
  const contentOpacity = Math.min(
    interpolate(enter, [0, 1], [0, 1]),
    1 - exit,
  );
  const contentX =
    interpolate(enter, [0, 1], [70, 0]) + interpolate(exit, [0, 1], [0, -70]);
  const contentScale = interpolate(enter, [0, 1], [0.97, 1]);

  // top pill label entrance (staggered after content)
  const pillIn = spring({ frame: frame - 5, fps, config: theme.spring.bouncy });

  // subtitle chunk switches at midpoint
  const subText = frame < duration / 2 ? scene.subtitles[0] : scene.subtitles[1];
  const subKey = frame < duration / 2 ? 0 : 1;
  const subLocal = subKey === 0 ? frame : frame - Math.floor(duration / 2);
  const subIn = spring({ frame: subLocal, fps, config: theme.spring.soft });

  // slow ambient glow drift (background is never a flat solid — layered mesh)
  const glowX = Math.sin(frame / 40 + index) * 60;
  const glowY = Math.cos(frame / 47 + index * 2) * 40;

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.navyDeep, overflow: "hidden" }}>
      {/* layer 1: background mesh */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${50 + glowX / 8}% ${30 + glowY / 8}%, ${theme.colors.navyLight} 0%, ${theme.colors.navy} 52%, ${theme.colors.navyDeep} 100%)`,
        }}
      />
      {/* layer 2-3: scene content + characters + overlays */}
      <AbsoluteFill
        style={{
          opacity: contentOpacity,
          transform: `translateX(${contentX}px) scale(${contentScale})`,
        }}
      >
        {scene.render(frame, duration)}
        {scene.characters && (
          <>
            <Character frame={frame} delay={14} jacket={theme.colors.orange} x={36} />
            <Character frame={frame} delay={20} jacket={theme.colors.teal} x={554} flip />
          </>
        )}
        {scene.overlay ? scene.overlay(frame, duration) : null}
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
            backgroundColor: theme.colors.pillBg,
            border: "1.5px solid rgba(255,255,255,0.35)",
            color: theme.colors.white,
            fontSize: theme.font.labelSize,
            fontWeight: 700,
            letterSpacing: 2.5,
            padding: "14px 30px",
            borderRadius: 999,
            fontFamily: theme.font.family,
            whiteSpace: "nowrap",
          }}
        >
          {scene.label}
        </div>
      </div>

      {/* subtitle pill (bottom, black) — chunk-synced to narration */}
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
            backgroundColor: theme.colors.subtitleBg,
            color: theme.colors.white,
            fontSize: theme.font.subtitleSize,
            fontWeight: 600,
            lineHeight: 1.4,
            textAlign: "center",
            padding: "18px 28px",
            borderRadius: 20,
            maxWidth: 640,
            fontFamily: theme.font.family,
          }}
        >
          {subText}
        </div>
      </div>

      {/* layer 5: vignette */}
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

export const DeleteReel: React.FC = () => {
  let from = 0;
  return (
    <AbsoluteFill>
      {SCENES.map((scene, i) => {
        const dur = SCENE_FRAMES[i];
        const seq = (
          <Sequence key={scene.label} from={from} durationInFrames={dur}>
            <SceneShell scene={scene} index={i} />
          </Sequence>
        );
        from += dur;
        return seq;
      })}
    </AbsoluteFill>
  );
};
