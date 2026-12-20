// Scene 02 (film 4-11 s): the client's garments as a 3D photographic world.
// A: wide on the whole splash, push in to the white "Welcome" tee as light crosses its print.
// B: arc across to the black alien hoodie (parallax shows it sitting in front of the paint).
// C: pull back wide while the separate products fly in and orbit the splash.
import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {INOUT, OUT, bob, kf, path} from '../anim';
import {Aura} from '../Aura';
import {Cam, Rig, fitWidth} from '../world/Rig';
import {PRODUCTS, Product} from '../world/Product';
import {PLANE_W, Splash, at} from '../world/Splash';

export const SHOWCASE_FRAMES = 210;

const TEE: number[] = at(432, 445);
const HOODIE: number[] = at(705, 455);
const WIDE = [0, 0.05, 0];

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

  const mid = (a: number[], b: number[], k = 0.5) => a.map((v, i) => v + (b[i] - v) * k);
  const MID = mid(TEE, HOODIE);
  const END = [0, 1.05, 0];
  // One continuous camera path (wide -> tee -> arc -> hoodie -> pull back): it slows on each garment
  // but never stops, so the shot flows instead of starting and settling.
  const K: [number, number[], number, number, number, number][] = [
    // frame, target, dist, yaw, pitch, roll
    [0, WIDE, wideDist * 1.04, 0.24, -0.08, 0],
    [40, TEE, teeDist, 0.03, 0.0, 0.01],
    [60, [TEE[0] + 0.12, TEE[1] + 0.02, TEE[2]], teeDist * 0.93, -0.03, 0.02, 0],
    [82, MID, (teeDist + hoodDist) / 2 + 0.7, 0.04, 0.02, 0],
    [104, HOODIE, hoodDist, 0.12, 0.02, 0],
    [124, [HOODIE[0] + 0.1, HOODIE[1] + 0.03, HOODIE[2]], hoodDist * 0.93, 0.17, 0.03, -0.01],
    [170, [HOODIE[0] * 0.3, 0.8, HOODIE[2] * 0.3], (hoodDist + fitWidth(PLANE_W * 1.12)) / 2 + 0.4, 0.02, -0.02, -0.02],
    [210, END, fitWidth(PLANE_W * 1.12), -0.1, -0.04, -0.03],
  ];
  const ch = (get: (k: (typeof K)[number]) => number) => path(f, K.map((k) => [k[0], get(k)] as [number, number]));
  const cam: Cam = {
    target: [ch((k) => k[1][0]), ch((k) => k[1][1]), ch((k) => k[1][2])],
    dist: ch((k) => k[2]),
    yaw: ch((k) => k[3]),
    pitch: ch((k) => k[4]),
    roll: ch((k) => k[5]),
  };
  // light passes: across the tee, then across the hoodie
  const sweep = f < 72 ? kf(f, [[22, -0.1], [62, 0.95]], INOUT) : kf(f, [[84, 0.2], [126, 1.25]], INOUT);
  const sweepGain = f < 72 ? kf(f, [[20, 0], [28, 1], [54, 1], [62, 0]]) : kf(f, [[82, 0], [90, 1], [118, 1], [126, 0]]);
  const ring = kf(f, [[130, 0], [176, 1]], OUT);
  const spin = (f - 130) * 0.016; // constant spin: the ring never settles

  return (
    <AbsoluteFill>
      <Aura strength={kf(f, [[0, 0.65], [40, 0.35], [128, 0.35], [190, 0.9]], INOUT)} />
      <Rig cam={cam}>
        <Splash sweep={sweep} sweepGain={sweepGain} />
        {f >= 128 &&
          RING.map(({name, a, w}, i) => {
            const ang = a + spin;
            const rx = 2.15, ry = 3.3;
            const tx = Math.cos(ang) * rx, ty = Math.sin(ang) * ry - 0.9;
            const fromX = Math.cos(ang) * 9, fromY = Math.sin(ang) * 11;
            const delay = i * 2;
            const k = kf(f, [[130 + delay, 0], [166 + delay, 1]], OUT);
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

