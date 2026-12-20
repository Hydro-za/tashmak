// Scene 04 (film 19-26 s): slower macro moves over the actual prints, shallow focus, a light pass.
// A: the alien hoodie print. B: the "Welcome" car print. C: from the lion puffer, pull back to the
// bottom row of finished pieces.
import React from 'react';
import {AbsoluteFill, Sequence, useCurrentFrame} from 'remotion';
import {INOUT, OUT, kf} from '../anim';
import {Aura} from '../Aura';
import {TiltShift} from '../Lens';
import {Cam, Rig, fitWidth} from '../world/Rig';
import {Splash, at} from '../world/Splash';

export const DETAIL_FRAMES = 210;

const Shot: React.FC<{cam: (f: number) => Cam; sweep: (f: number) => [number, number]; blur: (f: number) => number; focus?: number}> = ({cam, sweep, blur, focus = 0.5}) => {
  const f = useCurrentFrame();
  const [s, g] = sweep(f);
  const b = blur(f);
  const scene = () => (
    <Rig cam={cam(f)} fov={30}>
      <Splash sweep={s} sweepGain={g} sat={1.1} />
    </Rig>
  );
  return (
    <AbsoluteFill>
      <Aura strength={0.5} />
      {b > 0.4 ? <TiltShift render={scene} px={b} focus={focus} band={0.17} /> : scene()}
    </AbsoluteFill>
  );
};

const ALIEN = at(706, 462, 0.85);
const CAR = at(437, 462, 0.85);
const LION = at(466, 800, 0.85);
const ROW = at(590, 470, 0.8);

export const Detail: React.FC = () => (
  <AbsoluteFill style={{background: '#fff'}}>
    <Sequence durationInFrames={75}>
      <Shot
        cam={(f) => ({
          target: [ALIEN[0] + kf(f, [[0, 0.06], [75, -0.04]], INOUT), ALIEN[1] + kf(f, [[0, -0.05], [75, 0.04]], INOUT), ALIEN[2]],
          dist: kf(f, [[0, fitWidth(0.95, 30)], [75, fitWidth(0.78, 30)]], INOUT),
          yaw: kf(f, [[0, 0.2], [75, 0.04]], INOUT),
          pitch: kf(f, [[0, -0.18], [75, -0.08]], INOUT),
        })}
        sweep={(f) => [kf(f, [[10, 0.35], [70, 0.85]], INOUT), kf(f, [[8, 0], [20, 1], [60, 1], [72, 0]])]}
        blur={() => 7}
      />
    </Sequence>
    <Sequence from={75} durationInFrames={75}>
      <Shot
        cam={(f) => ({
          target: [CAR[0] + kf(f, [[0, -0.12], [75, 0.1]], INOUT), CAR[1], CAR[2]],
          dist: kf(f, [[0, fitWidth(0.9, 30)], [75, fitWidth(0.8, 30)]], INOUT),
          yaw: kf(f, [[0, -0.22], [75, -0.06]], INOUT),
          pitch: -0.12,
          roll: 0.02,
        })}
        sweep={(f) => [kf(f, [[10, 0.1], [70, 0.6]], INOUT), kf(f, [[8, 0], [20, 1], [60, 1], [72, 0]])]}
        blur={() => 7}
      />
    </Sequence>
    <Sequence from={150} durationInFrames={60}>
      <Shot
        cam={(f) => {
          const p = kf(f, [[0, 0], [56, 1]], OUT);
          return {
            target: [LION[0] + (ROW[0] - LION[0]) * p, LION[1] + (ROW[1] - LION[1]) * p, LION[2]],
            dist: fitWidth(0.75, 30) + (fitWidth(1.75, 30) - fitWidth(0.75, 30)) * p,
            yaw: 0.12 - 0.1 * p,
            pitch: -0.14 + 0.08 * p,
          };
        }}
        sweep={(f) => [kf(f, [[0, 0.2], [40, 0.75]], INOUT), kf(f, [[0, 0], [8, 1], [32, 1], [42, 0]])]}
        blur={(f) => kf(f, [[0, 7], [44, 0]], OUT)}
      />
    </Sequence>
  </AbsoluteFill>
);
