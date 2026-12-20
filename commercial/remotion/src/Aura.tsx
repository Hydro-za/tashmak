// The film's ground: clean white with large soft fields of brand teal and print colour that drift
// and breathe (the "liquid light" look). Pure function of the frame.
import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

export type Field = {x: number; y: number; r: number; color: string; drift?: [number, number]; phase?: number};

export const AURA_TEAL: Field[] = [
  {x: 18, y: 12, r: 760, color: 'rgba(43,212,201,0.55)', drift: [0.04, 0.02], phase: 0},
  {x: 88, y: 30, r: 680, color: 'rgba(40,145,147,0.45)', drift: [-0.05, 0.03], phase: 0.3},
  {x: 10, y: 88, r: 720, color: 'rgba(255,79,163,0.32)', drift: [0.03, -0.04], phase: 0.6},
  {x: 92, y: 92, r: 640, color: 'rgba(255,138,61,0.30)', drift: [-0.03, -0.02], phase: 0.15},
];

export const Aura: React.FC<{fields?: Field[]; strength?: number; base?: string}> = ({fields = AURA_TEAL, strength = 1, base = '#ffffff'}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{background: base, overflow: 'hidden'}}>
      {fields.map((b, i) => {
        const breathe = 1 + 0.08 * Math.sin((f / 75 + (b.phase ?? 0)) * Math.PI * 2);
        const r = b.r * breathe;
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: `${b.x + (b.drift?.[0] ?? 0) * f}%`,
              top: `${b.y + (b.drift?.[1] ?? 0) * f}%`,
              width: r * 2,
              height: r * 2,
              marginLeft: -r,
              marginTop: -r,
              borderRadius: '50%',
              opacity: strength,
              background: `radial-gradient(circle, ${b.color} 0%, transparent 66%)`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};
