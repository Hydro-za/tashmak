// Scene 02 (film 4-11 s): the client's garments as a 3D photographic world.
// A: wide on the whole splash, push in to the white "Welcome" tee as light crosses its print.
// B: arc across to the black alien hoodie (parallax shows it sitting in front of the paint).
// C: pull back wide while the separate products fly in and orbit the splash.
import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {INOUT, OUT, bob, kf} from '../anim';
import {Aura} from '../Aura';
import {Cam, Rig, fitWidth} from '../world/Rig';
import {PRODUCTS, Product} from '../world/Product';
import {PLANE_W, Splash, at} from '../world/Splash';

export const SHOWCASE_FRAMES = 210;

const TEE = at(432, 445);
const HOODIE = at(705, 455);
const WIDE: [number, number, number] = [0, 0.05, 0];

// ring slots for the products in shot C (world units, around the splash, slightly in front)
const RING = PRODUCTS.map((name, i) => {
  const a = (i / PRODUCTS.length) * Math.PI * 2 + 0.3;
  return {name, a, w: name === 'cap' || name === 'mug_glass' ? 0.8 : 1.15};
});

export const Showcase: React.FC = () => {
  const f = useCurrentFrame();
  const wideDist = fitWidth(PLANE_W * 0.98);
  const teeDist = fitWidth(1.45);
  const hoodDist = fitWidth(1.6);

  let cam: Cam;
  if (f < 75) {
    const p = kf(f, [[0, 0], [70, 1]], INOUT);
    cam = {
      target: [WIDE[0] + (TEE[0] - WIDE[0]) * p, WIDE[1] + (TEE[1] - WIDE[1]) * p, TEE[2] * p],
      dist: wideDist + (teeDist - wideDist) * kf(f, [[0, 0], [70, 1]], INOUT),
      yaw: kf(f, [[0, 0.22], [75, -0.06]], INOUT),
      pitch: kf(f, [[0, -0.08], [75, 0.02]], INOUT),
    };
  } else if (f < 145) {
    const p = kf(f, [[75, 0], [128, 1]], INOUT);
    cam = {
      target: [TEE[0] + (HOODIE[0] - TEE[0]) * p, TEE[1] + (HOODIE[1] - TEE[1]) * p, HOODIE[2]],
      dist: teeDist + (hoodDist - teeDist) * p + Math.sin(p * Math.PI) * 0.9,
      yaw: kf(f, [[75, -0.06], [145, 0.16]], INOUT),
      pitch: 0.02,
    };
  } else {
    const p = kf(f, [[145, 0], [205, 1]], OUT);
    cam = {
      target: [HOODIE[0] * (1 - p), HOODIE[1] + (1.05 - HOODIE[1]) * p, HOODIE[2] * (1 - p)],
      dist: hoodDist + (fitWidth(PLANE_W * 1.12) - hoodDist) * p,
      yaw: 0.16 - 0.26 * p,
      pitch: 0.02 - 0.06 * p,
      roll: -0.03 * p,
    };
  }
  // light passes: across the tee (A), across the hoodie (B)
  const sweep = f < 75 ? kf(f, [[38, -0.1], [74, 0.95]], INOUT) : kf(f, [[100, 0.2], [142, 1.25]], INOUT);
  const sweepGain = f < 75 ? kf(f, [[36, 0], [44, 1], [66, 1], [74, 0]]) : kf(f, [[98, 0], [106, 1], [134, 1], [142, 0]]);
  const ring = kf(f, [[150, 0], [196, 1]], OUT);
  const spin = kf(f, [[150, 0], [210, 0.9]], INOUT);

  return (
    <AbsoluteFill>
      <Aura strength={kf(f, [[0, 0.65], [75, 0.35], [145, 0.35], [200, 0.9]], INOUT)} />
      <Rig cam={cam}>
        <Splash sweep={sweep} sweepGain={sweepGain} />
        {f >= 145 &&
          RING.map(({name, a, w}, i) => {
            const ang = a + spin;
            const rx = 2.15, ry = 3.3;
            const tx = Math.cos(ang) * rx, ty = Math.sin(ang) * ry - 0.9;
            const fromX = Math.cos(ang) * 9, fromY = Math.sin(ang) * 11;
            const delay = i * 2;
            const k = kf(f, [[150 + delay, 0], [188 + delay, 1]], OUT);
            return (
              <Product
                key={name}
                name={name}
                width={w}
                position={[fromX + (tx - fromX) * k, fromY + (ty - fromY) * k + bob(f, i * 0.23, 0.05, 60), 0.9 + (i % 3) * 0.45]}
                rotation={[0, Math.cos(ang) * -0.35, Math.sin(ang + f * 0.02) * 0.12]}
                opacity={Math.min(1, ring * 2)}
              />
            );
          })}
      </Rig>
    </AbsoluteFill>
  );
};

