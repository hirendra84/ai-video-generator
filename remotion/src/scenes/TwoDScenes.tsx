import React from "react";
import { interpolate, spring, useVideoConfig, Easing } from "remotion";
import { theme } from "../theme";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

// Flat vector character (no emoji): circle head + rounded body, brand colours
export const Character: React.FC<{
  frame: number;
  delay: number;
  jacket: string;
  x: number;
  flip?: boolean;
}> = ({ frame, delay, jacket, x, flip }) => {
  const { fps } = useVideoConfig();
  const enter = spring({ frame: frame - delay, fps, config: theme.spring.soft });
  const breathe = Math.sin((frame + delay * 7) / 16) * 5; // idle micro-motion (skill rule)
  const y = interpolate(enter, [0, 1], [90, 0]) + breathe;
  return (
    <div
      style={{
        position: "absolute",
        bottom: 300,
        left: x,
        width: 130,
        height: 250,
        opacity: enter,
        transform: `translateY(${y}px) scaleX(${flip ? -1 : 1})`,
      }}
    >
      {/* head */}
      <div
        style={{
          width: 74,
          height: 74,
          borderRadius: "50%",
          backgroundColor: "#f2c29b",
          margin: "0 auto",
          position: "relative",
        }}
      >
        {/* hair */}
        <div
          style={{
            position: "absolute",
            top: -4,
            left: 6,
            right: 6,
            height: 30,
            borderRadius: "40px 40px 8px 8px",
            backgroundColor: "#232323",
          }}
        />
      </div>
      {/* body / jacket */}
      <div
        style={{
          width: 110,
          height: 150,
          borderRadius: "36px 36px 14px 14px",
          backgroundColor: jacket,
          margin: "8px auto 0",
          position: "relative",
        }}
      >
        {/* pointing arm */}
        <div
          style={{
            position: "absolute",
            top: 34,
            right: -34,
            width: 52,
            height: 20,
            borderRadius: 10,
            backgroundColor: jacket,
            transform: "rotate(-28deg)",
          }}
        />
      </div>
    </div>
  );
};

// ---------- Scene 2 (2D): entry crossed out, data blocks still glow below ----------
export const Scene2Diagram: React.FC<{ frame: number; duration: number }> = ({
  frame,
}) => {
  const { fps } = useVideoConfig();
  const cardIn = spring({ frame, fps, config: theme.spring.snappy });
  const strike = interpolate(frame, [35, 65], [0, 100], {
    ...clamp,
    easing: Easing.inOut(Easing.cubic),
  });
  const rows = ["video_04.mp4", "photo_118.jpg", "video_07.mp4"];
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {/* file list card */}
      <div
        style={{
          position: "absolute",
          top: 330,
          left: 90,
          right: 90,
          backgroundColor: "rgba(255,255,255,0.07)",
          border: "2px solid rgba(255,255,255,0.18)",
          borderRadius: 24,
          padding: "28px 30px",
          opacity: cardIn,
          transform: `translateY(${interpolate(cardIn, [0, 1], [60, 0])}px) scale(${interpolate(cardIn, [0, 1], [0.92, 1])})`,
        }}
      >
        {rows.map((name, i) => {
          const rowIn = spring({
            frame: frame - 8 - i * 6,
            fps,
            config: theme.spring.soft,
          });
          const isTarget = i === 0;
          return (
            <div
              key={name}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                padding: "14px 4px",
                opacity: rowIn,
                transform: `translateX(${interpolate(rowIn, [0, 1], [-30, 0])}px)`,
                borderBottom:
                  i < rows.length - 1 ? "1px solid rgba(255,255,255,0.12)" : "none",
              }}
            >
              <div
                style={{
                  width: 40,
                  height: 30,
                  borderRadius: 6,
                  backgroundColor: isTarget ? theme.colors.orange : theme.colors.teal,
                  flexShrink: 0,
                }}
              />
              <div
                style={{
                  position: "relative",
                  color: "#dbe7f5",
                  fontSize: 30,
                  fontFamily: theme.font.family,
                }}
              >
                {name}
                {isTarget && (
                  <div
                    style={{
                      position: "absolute",
                      left: -4,
                      right: "auto",
                      top: "52%",
                      height: 5,
                      width: `${strike}%`,
                      backgroundColor: theme.colors.red,
                      borderRadius: 3,
                    }}
                  />
                )}
              </div>
              {isTarget && (
                <div
                  style={{
                    marginLeft: "auto",
                    color: theme.colors.red,
                    fontSize: 26,
                    fontWeight: 700,
                    fontFamily: theme.font.family,
                    opacity: interpolate(frame, [60, 75], [0, 1], clamp),
                  }}
                >
                  ENTRY DELETED
                </div>
              )}
            </div>
          );
        })}
      </div>
      {/* glowing data blocks underneath — the data itself is untouched */}
      <div
        style={{
          position: "absolute",
          top: 760,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          gap: 18,
        }}
      >
        {[0, 1, 2, 3, 4].map((i) => {
          const blockIn = spring({
            frame: frame - 55 - i * 5,
            fps,
            config: theme.spring.bouncy,
          });
          const pulse = 0.72 + Math.sin(frame / 9 + i * 1.4) * 0.28;
          return (
            <div
              key={i}
              style={{
                width: 92,
                height: 92,
                borderRadius: 16,
                backgroundColor: theme.colors.orange,
                opacity: blockIn * pulse,
                transform: `scale(${blockIn})`,
                boxShadow: `0 0 ${26 * pulse}px rgba(255,140,66,0.8)`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#3a1c00",
                fontWeight: 800,
                fontSize: 24,
                fontFamily: theme.font.family,
              }}
            >
              {`0${i + 1}`}
            </div>
          );
        })}
      </div>
      <div
        style={{
          position: "absolute",
          top: 890,
          left: 0,
          right: 0,
          textAlign: "center",
          color: theme.colors.orange,
          fontSize: 27,
          fontWeight: 700,
          letterSpacing: 2,
          fontFamily: theme.font.family,
          opacity: interpolate(frame, [80, 95], [0, 1], clamp),
        }}
      >
        DATA AB BHI WAISA KA WAISA HAI
      </div>
    </div>
  );
};

// ---------- Scene 6 (2D): factory-reset shield sweep + comment question ----------
export const Scene6Finale: React.FC<{ frame: number; duration: number }> = ({
  frame,
  duration,
}) => {
  const { fps } = useVideoConfig();
  const phoneIn = spring({ frame, fps, config: theme.spring.snappy });
  const sweep = interpolate(frame, [45, 95], [-140, 140], {
    ...clamp,
    easing: Easing.inOut(Easing.cubic),
  });
  const check = interpolate(frame, [100, 125], [0, 1], {
    ...clamp,
    easing: Easing.out(Easing.cubic),
  });
  const questionIn = spring({
    frame: frame - (duration - 120),
    fps,
    config: theme.spring.bouncy,
  });
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {/* phone outline */}
      <div
        style={{
          position: "absolute",
          top: 300,
          left: "50%",
          width: 250,
          height: 480,
          marginLeft: -125,
          borderRadius: 34,
          border: "6px solid #35507a",
          backgroundColor: "#0e2a4d",
          overflow: "hidden",
          opacity: phoneIn,
          transform: `scale(${interpolate(phoneIn, [0, 1], [0.85, 1])}) translateY(${interpolate(phoneIn, [0, 1], [50, 0])}px)`,
        }}
      >
        {/* reset sweep */}
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            width: 90,
            left: `${50 + sweep / 2.8}%`,
            background:
              "linear-gradient(90deg, rgba(46,196,182,0) 0%, rgba(46,196,182,0.55) 50%, rgba(46,196,182,0) 100%)",
          }}
        />
        {/* shield + check */}
        <svg
          width="150"
          height="170"
          viewBox="0 0 150 170"
          style={{ position: "absolute", top: 130, left: 50 }}
        >
          <path
            d="M75 6 L138 28 V84 C138 126 110 152 75 164 C40 152 12 126 12 84 V28 Z"
            fill="none"
            stroke={theme.colors.teal}
            strokeWidth="8"
            strokeDasharray={520}
            strokeDashoffset={520 * (1 - check)}
          />
          <path
            d="M48 86 L68 106 L104 62"
            fill="none"
            stroke={theme.colors.green}
            strokeWidth="11"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={110}
            strokeDashoffset={110 * (1 - check)}
          />
        </svg>
        <div
          style={{
            position: "absolute",
            bottom: 42,
            left: 0,
            right: 0,
            textAlign: "center",
            color: "#dbe7f5",
            fontSize: 25,
            fontWeight: 700,
            letterSpacing: 2,
            fontFamily: theme.font.family,
            opacity: check,
          }}
        >
          FACTORY RESET
        </div>
      </div>
      {/* closing question card */}
      <div
        style={{
          position: "absolute",
          top: 850,
          left: 70,
          right: 70,
          backgroundColor: "rgba(255,255,255,0.09)",
          border: `2px solid ${theme.colors.teal}`,
          borderRadius: 22,
          padding: "22px 26px",
          textAlign: "center",
          color: "#ffffff",
          fontSize: 30,
          fontWeight: 700,
          lineHeight: 1.35,
          fontFamily: theme.font.family,
          opacity: questionIn,
          transform: `scale(${interpolate(questionIn, [0, 1], [0.8, 1])}) translateY(${interpolate(questionIn, [0, 1], [40, 0])}px)`,
        }}
      >
        Deleted photo kabhi recover kiya hai?
      </div>
    </div>
  );
};
