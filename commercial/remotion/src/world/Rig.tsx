// An orbit camera written as nested groups, so every move is a pure function of props/frame:
// the world is placed so `target` sits `dist` in front of a fixed camera, then turned by yaw/pitch.
import {ThreeCanvas} from '@remotion/three';
import React from 'react';
import {useVideoConfig} from 'remotion';

export type Cam = {target: [number, number, number]; dist: number; yaw?: number; pitch?: number; roll?: number};

export const Rig: React.FC<{cam: Cam; fov?: number; children: React.ReactNode}> = ({cam, fov = 35, children}) => {
  const {width, height} = useVideoConfig();
  const [tx, ty, tz] = cam.target;
  return (
    <ThreeCanvas width={width} height={height} camera={{fov, position: [0, 0, 0], near: 0.05, far: 200}} gl={{antialias: true, alpha: true}}>
      <group position={[0, 0, -cam.dist]} rotation={[cam.pitch ?? 0, cam.yaw ?? 0, cam.roll ?? 0]}>
        <group position={[-tx, -ty, -tz]}>{children}</group>
      </group>
    </ThreeCanvas>
  );
};

/** Distance at which a world width `w` fills the frame width. */
export const fitWidth = (w: number, fov = 35, aspect = 1080 / 1920) => w / aspect / 2 / Math.tan(((fov / 2) * Math.PI) / 180);
