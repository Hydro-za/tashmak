// Depth of field without a post-processing pass (software WebGL is slow):
// - <Blurred>: a layer rendered out of focus (background garments).
// - <TiltShift>: the same 3D layer drawn twice, the second copy blurred and masked to the top and
//   bottom of frame, giving a macro lens's shallow focus band.
import React from 'react';
import {AbsoluteFill} from 'remotion';

export const Blurred: React.FC<{px: number; children: React.ReactNode; opacity?: number}> = ({px, children, opacity = 1}) => (
  <AbsoluteFill style={{filter: `blur(${px}px)`, opacity}}>{children}</AbsoluteFill>
);

export const TiltShift: React.FC<{
  render: () => React.ReactNode;
  px: number;
  focus: number; // focus band centre, 0..1 of height
  band?: number; // half-height of the sharp band, 0..1
}> = ({render, px, focus, band = 0.16}) => {
  const a = Math.max(0, focus - band) * 100, b = Math.min(1, focus + band) * 100;
  const mask = `linear-gradient(to bottom, black 0%, transparent ${a}%, transparent ${b}%, black 100%)`;
  return (
    <>
      <AbsoluteFill>{render()}</AbsoluteFill>
      <AbsoluteFill style={{filter: `blur(${px}px)`, WebkitMaskImage: mask, maskImage: mask}}>{render()}</AbsoluteFill>
    </>
  );
};
