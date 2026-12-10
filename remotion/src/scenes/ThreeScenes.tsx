import React from "react";
import { ThreeCanvas } from "@remotion/three";
import { interpolate, Easing } from "remotion";
import { theme } from "../theme";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

// ---------- Shared 3D smartphone (boxes + planes only, no external models) ----------
const Phone: React.FC<{
  rotationY: number;
  rotationX: number;
  position?: [number, number, number];
  screenColor?: string;
}> = ({ rotationY, rotationX, position = [0, 0, 0], screenColor = "#1b9aaa" }) => {
  return (
    <group position={position} rotation={[rotationX, rotationY, 0]}>
      {/* body */}
      <mesh>
        <boxGeometry args={[2.3, 4.6, 0.22]} />
        <meshStandardMaterial color="#0e1526" roughness={0.35} metalness={0.4} />
      </mesh>
      {/* screen */}
      <mesh position={[0, 0, 0.12]}>
        <planeGeometry args={[2.05, 4.3]} />
        <meshStandardMaterial color={screenColor} roughness={0.6} />
      </mesh>
      {/* play triangle on screen */}
      <mesh position={[0, 0.3, 0.14]}>
        <circleGeometry args={[0.5, 3]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      {/* progress bar */}
      <mesh position={[0, -1.5, 0.14]}>
        <planeGeometry args={[1.6, 0.09]} />
        <meshBasicMaterial color="#ffffff" opacity={0.85} transparent />
      </mesh>
      {/* camera dot */}
      <mesh position={[0, 2.05, 0.13]}>
        <circleGeometry args={[0.07, 16]} />
        <meshBasicMaterial color="#0b1e3a" />
      </mesh>
    </group>
  );
};

const Lights: React.FC = () => (
  <>
    <ambientLight intensity={1.15} />
    <directionalLight position={[4, 6, 8]} intensity={1.6} />
    <pointLight position={[-6, -3, 6]} intensity={12} color="#2ec4b6" />
  </>
);

const CanvasWrap: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThreeCanvas
    width={720}
    height={1280}
    camera={{ fov: 42, position: [0, 0, 10] }}
    style={{ position: "absolute", inset: 0 }}
  >
    <Lights />
    {children}
  </ThreeCanvas>
);

// ---------- Scene 1: rotating 3D phone, hook ----------
export const Scene1Phone: React.FC<{ frame: number; duration: number }> = ({
  frame,
  duration,
}) => {
  const rotY = interpolate(frame, [0, duration], [-0.65, 0.65], clamp);
  const rotX = Math.sin(frame / 22) * 0.08;
  const bobY = Math.sin(frame / 18) * 0.12;
  return (
    <CanvasWrap>
      <Phone rotationY={rotY} rotationX={rotX} position={[0, bobY + 0.4, 0]} />
    </CanvasWrap>
  );
};

// ---------- Scene 3: file plane flies into a trash-folder box ----------
export const Scene3Trash: React.FC<{ frame: number; duration: number }> = ({
  frame,
  duration,
}) => {
  // file flight: starts top-left, arcs into the folder, shrinks as it lands
  const t = interpolate(frame, [20, duration - 50], [0, 1], {
    ...clamp,
    easing: Easing.inOut(Easing.cubic),
  });
  const fileX = interpolate(t, [0, 1], [-2.6, 0.3]);
  const fileY = interpolate(t, [0, 0.5, 1], [2.6, 3.4, -0.3]);
  const fileScale = interpolate(t, [0, 1], [1, 0.55]);
  const fileRot = interpolate(t, [0, 1], [-0.3, 0.15]);
  const wobble = Math.sin(frame / 16) * 0.05;

  return (
    <CanvasWrap>
      {/* trash folder: orange open box built from boxes */}
      <group position={[0.3, -0.55, 0]} scale={[0.8, 0.8, 0.8]}>
        {/* back */}
        <mesh position={[0, 0.75, -0.55]}>
          <boxGeometry args={[3.4, 2.3, 0.12]} />
          <meshStandardMaterial color={theme.colors.orangeDark} roughness={0.7} />
        </mesh>
        {/* bottom */}
        <mesh position={[0, -0.45, 0]} rotation={[0.35, 0, 0]}>
          <boxGeometry args={[3.4, 0.12, 1.3]} />
          <meshStandardMaterial color={theme.colors.orange} roughness={0.7} />
        </mesh>
        {/* front (slightly tilted, lower) */}
        <mesh position={[0, 0.18, 0.62]} rotation={[0.35, 0, 0]}>
          <boxGeometry args={[3.4, 1.35, 0.12]} />
          <meshStandardMaterial color={theme.colors.orange} roughness={0.7} />
        </mesh>
        {/* sides */}
        <mesh position={[-1.68, 0.35, 0]} rotation={[0, 0, 0]}>
          <boxGeometry args={[0.12, 1.8, 1.3]} />
          <meshStandardMaterial color={theme.colors.orangeDark} roughness={0.7} />
        </mesh>
        <mesh position={[1.68, 0.35, 0]}>
          <boxGeometry args={[0.12, 1.8, 1.3]} />
          <meshStandardMaterial color={theme.colors.orangeDark} roughness={0.7} />
        </mesh>
      </group>
      {/* flying file: white plane + folded corner + video stripe */}
      <group
        position={[fileX, fileY, 0.6]}
        rotation={[0, wobble, fileRot]}
        scale={[fileScale, fileScale, fileScale]}
      >
        <mesh>
          <planeGeometry args={[1.5, 1.9]} />
          <meshStandardMaterial color="#ffffff" roughness={0.5} side={2} />
        </mesh>
        <mesh position={[0, 0.25, 0.02]}>
          <planeGeometry args={[1.1, 0.7]} />
          <meshBasicMaterial color={theme.colors.teal} />
        </mesh>
        <mesh position={[0, 0.25, 0.04]}>
          <circleGeometry args={[0.22, 3]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <mesh position={[0, -0.45, 0.02]}>
          <planeGeometry args={[1.1, 0.12]} />
          <meshBasicMaterial color="#9db4d0" />
        </mesh>
        <mesh position={[0, -0.7, 0.02]}>
          <planeGeometry args={[1.1, 0.12]} />
          <meshBasicMaterial color="#9db4d0" />
        </mesh>
      </group>
    </CanvasWrap>
  );
};

// ---------- Scene 4: glowing data blocks inside a transparent storage box ----------
const BLOCK_POS: Array<[number, number, number]> = [];
for (let r = 0; r < 4; r++) {
  for (let c = 0; c < 3; c++) {
    BLOCK_POS.push([-1.5 + c * 1.5, -2.2 + r * 1.45, 0]);
  }
}

export const Scene4Storage: React.FC<{ frame: number; duration: number }> = ({
  frame,
  duration,
}) => {
  const rotY = interpolate(frame, [0, duration], [-0.35, 0.35], clamp);
  return (
    <CanvasWrap>
      <group rotation={[0.06, rotY, 0]} position={[0, 0.25, 0]} scale={[0.58, 0.58, 0.58]}>
        {/* transparent storage box */}
        <mesh>
          <boxGeometry args={[4.4, 6.6, 1.6]} />
          <meshStandardMaterial
            color="#7fb2ff"
            transparent
            opacity={0.13}
            roughness={0.15}
            metalness={0.1}
          />
        </mesh>
        {/* glowing data blocks */}
        {BLOCK_POS.map((pos, i) => {
          const pulse = 0.75 + Math.sin(frame / 9 + i * 1.3) * 0.25;
          const isDeleted = i % 3 === 0; // every 3rd block = the "deleted" video's data
          return (
            <mesh key={i} position={pos}>
              <boxGeometry args={[1.25, 1.2, 1.1]} />
              <meshStandardMaterial
                color={isDeleted ? theme.colors.orange : theme.colors.tealDark}
                emissive={isDeleted ? theme.colors.orange : theme.colors.teal}
                emissiveIntensity={isDeleted ? pulse * 1.6 : pulse * 0.7}
                roughness={0.4}
              />
            </mesh>
          );
        })}
      </group>
    </CanvasWrap>
  );
};

// ---------- Scene 5: new 3D blocks land on and cover the old ones ----------
export const Scene5Overwrite: React.FC<{ frame: number; duration: number }> = ({
  frame,
  duration,
}) => {
  const rotY = interpolate(frame, [0, duration], [0.3, -0.2], clamp);
  const newColors = ["#2ec4b6", "#7bd88f", "#ff8c42", "#4da3ff", "#ff6b9d", "#ffd166"];
  return (
    <CanvasWrap>
      <group rotation={[0.08, rotY, 0]} position={[0, 0.55, 0]} scale={[0.62, 0.62, 0.62]}>
        {/* old (deleted) blocks — dim, at the bottom */}
        {BLOCK_POS.slice(0, 6).map((pos, i) => (
          <mesh key={`old-${i}`} position={[pos[0], -2.4 + Math.floor(i / 3) * 1.3, 0]}>
            <boxGeometry args={[1.25, 1.15, 1.1]} />
            <meshStandardMaterial
              color={theme.colors.dimBlock}
              emissive={theme.colors.orange}
              emissiveIntensity={Math.max(
                0,
                0.9 - interpolate(frame, [30 + i * 18, 90 + i * 18], [0, 0.9], clamp),
              )}
              roughness={0.8}
            />
          </mesh>
        ))}
        {/* new blocks falling in, staggered, covering the old ones */}
        {BLOCK_POS.slice(0, 6).map((pos, i) => {
          const start = 25 + i * 20;
          const y = interpolate(frame, [start, start + 34], [7.5, -2.4 + Math.floor(i / 3) * 1.3 + 0.02], {
            ...clamp,
            easing: Easing.bounce,
          });
          return (
            <mesh key={`new-${i}`} position={[pos[0], y, 0.35]}>
              <boxGeometry args={[1.3, 1.2, 1.15]} />
              <meshStandardMaterial color={newColors[i]} roughness={0.45} />
            </mesh>
          );
        })}
      </group>
    </CanvasWrap>
  );
};
