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

// Constant-speed moves (no ease to a stop) in one direction: the camera always travels right, so each
// shot hands its motion to the next through a horizontal whip at the cut.
const lin = (f: number, len: number, a: number, b: number) => a + ((b - a) * f) / len;
const A = 64, B = 64, C = 82; // shot lengths (frames)
const CUTS = [A, A + B];

/** Whip pan at each cut: horizontal motion blur and a slide, peaking on the cut frame. */
const useWhip = () => {
  const f = useCurrentFrame();
  let blur = 0, x = 0;
  for (const c of CUTS) {
    const d = f - c; // -5..4 around the cut
    if (d >= -5 && d < 0) { const k = (d + 5) / 5; blur = Math.max(blur, 40 * k * k); x = -140 * k * k; }
    if (d >= 0 && d < 5) { const k = 1 - d / 5; blur = Math.max(blur, 40 * k * k); x = 140 * k * k; }
  }
  return {blur, x};
};

export const Detail: React.FC = () => {
  const {blur, x} = useWhip();
  return (
    <AbsoluteFill style={{background: '#fff'}}>
      <svg width={0} height={0} style={{position: 'absolute'}}>
        <filter id="whip" x="-10%" y="0" width="120%" height="100%">
          <feGaussianBlur stdDeviation={`${blur} 0`} />
        </filter>
      </svg>
      <AbsoluteFill style={{filter: blur > 0.5 ? 'url(#whip)' : undefined, transform: `translateX(${x}px) scale(${1 + blur / 400})`}}>
        <Sequence durationInFrames={A}>
          <Shot
            cam={(f) => ({
              target: [ALIEN[0] + lin(f, A, -0.16, 0.16), ALIEN[1] + lin(f, A, -0.04, 0.03), ALIEN[2]],
              dist: lin(f, A, fitWidth(1.0, 30), fitWidth(0.8, 30)),
              yaw: lin(f, A, 0.18, -0.02),
              pitch: lin(f, A, -0.18, -0.08),
            })}
            sweep={(f) => [lin(f, A, 0.3, 0.9), kf(f, [[4, 0], [14, 1], [50, 1], [62, 0]])]}
            blur={() => 7}
          />
        </Sequence>
        <Sequence from={A} durationInFrames={B}>
          <Shot
            cam={(f) => ({
              target: [CAR[0] + lin(f, B, -0.18, 0.14), CAR[1], CAR[2]],
              dist: lin(f, B, fitWidth(0.95, 30), fitWidth(0.8, 30)),
              yaw: lin(f, B, 0.14, -0.08),
              pitch: -0.12,
              roll: 0.02,
            })}
            sweep={(f) => [lin(f, B, 0.05, 0.7), kf(f, [[4, 0], [14, 1], [50, 1], [62, 0]])]}
            blur={() => 7}
          />
        </Sequence>
        <Sequence from={A + B} durationInFrames={C}>
          <Shot
            cam={(f) => {
              // eases out over a longer span than the shot, so it is still moving on the last frame
              // macro on the lion first (still drifting right), then the pull-back, still moving on the last frame
              const x = Math.min(Math.max((f - 16) / 84, 0), 1), p = x * x * (3 - 2 * x);
              return {
                target: [LION[0] + lin(f, C, -0.12, 0.08) + (ROW[0] - LION[0]) * p, LION[1] + (ROW[1] - LION[1]) * p, LION[2]],
                dist: fitWidth(0.75, 30) + (fitWidth(1.75, 30) - fitWidth(0.75, 30)) * p,
                yaw: 0.12 - 0.14 * p,
                pitch: -0.14 + 0.08 * p,
              };
            }}
            sweep={(f) => [kf(f, [[0, 0.2], [40, 0.75]], INOUT), kf(f, [[0, 0], [8, 1], [32, 1], [42, 0]])]}
            blur={(f) => kf(f, [[16, 7], [66, 0]], OUT)}
          />
        </Sequence>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
