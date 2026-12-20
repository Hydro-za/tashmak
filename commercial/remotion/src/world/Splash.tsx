// The client's splash image as a 3D relief: a dense grid displaced by its depth map, so a moving
// camera sees real parallax (garments in front of the paint, products behind).
// The white studio ground becomes transparent, so the film's own backdrop shows around it.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {pixels, texture, useImages} from './useAssets';

export const SRC_W = 1206; // original image size, used to place cameras on image features
export const SRC_H = 888;
export const PLANE_W = 4.824;
export const PLANE_H = (PLANE_W * SRC_H) / SRC_W;
export const DEPTH = 0.75;

/** World position of a pixel in the original image (front surface, using its depth). */
export function at(px: number, py: number, depth = 0.8): [number, number, number] {
  return [(px / SRC_W - 0.5) * PLANE_W, (0.5 - py / SRC_H) * PLANE_H, depth * DEPTH];
}

const vert = /* glsl */ `
  varying vec2 vUv;
  varying float vDepth;
  attribute float depth;
  void main() {
    vUv = uv;
    vDepth = depth;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// map is sampled raw (sRGB in, sRGB out: no colour-space round trip for a photograph)
const frag = /* glsl */ `
  uniform sampler2D map;
  uniform float sweep;      // position of the light band along the diagonal, -0.5..1.5
  uniform float sweepGain;  // 0 = off
  uniform float sat;        // saturation boost
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vec3 c = texture2D(map, vUv).rgb;
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, sat);
    // a soft specular band sliding across, stronger on raised (near) surfaces
    float d = (vUv.x * 0.8 + (1.0 - vUv.y) * 0.6) - sweep;
    float band = exp(-d * d / 0.0018) * sweepGain * smoothstep(0.35, 0.8, vDepth);
    c += band * 0.55;
    // white studio ground -> transparent; anything with depth or colour stays
    float white = smoothstep(0.90, 0.975, min(c.r, min(c.g, c.b)));
    float near = smoothstep(0.30, 0.45, vDepth);
    float a = max(1.0 - white, near);
    // feather the photo's own borders (the source is cropped through the bottom garments)
    a *= smoothstep(0.0, 0.05, vUv.x) * smoothstep(0.0, 0.05, 1.0 - vUv.x);
    a *= smoothstep(0.0, 0.10, vUv.y) * smoothstep(0.0, 0.04, 1.0 - vUv.y);
    gl_FragColor = vec4(c, a);
  }
`;

export const Splash: React.FC<{sweep?: number; sweepGain?: number; sat?: number}> = ({sweep = -1, sweepGain = 0, sat = 1.06}) => {
  const imgs = useImages(['media/splash_4x.jpg', 'media/splash_depth.png']);
  const built = useMemo(() => {
    if (!imgs) return null;
    const dep = pixels(imgs['media/splash_depth.png']);
    const nx = 600, ny = Math.round((600 * SRC_H) / SRC_W);
    const g = new THREE.PlaneGeometry(PLANE_W, PLANE_H, nx, ny);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const dArr = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i), v = 1 - uv.getY(i);
      const x = Math.min(dep.width - 1, Math.round(u * (dep.width - 1)));
      const y = Math.min(dep.height - 1, Math.round(v * (dep.height - 1)));
      const d = dep.data[(y * dep.width + x) * 4] / 255;
      dArr[i] = d;
      pos.setZ(i, d * DEPTH);
    }
    g.setAttribute('depth', new THREE.BufferAttribute(dArr, 1));
    const map = texture(imgs['media/splash_4x.jpg'], false);
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    const mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      uniforms: {map: {value: map}, sweep: {value: -1}, sweepGain: {value: 0}, sat: {value: 1}},
    });
    return {g, mat};
  }, [imgs]);
  if (!built) return null;
  built.mat.uniforms.sweep.value = sweep;
  built.mat.uniforms.sweepGain.value = sweepGain;
  built.mat.uniforms.sat.value = sat;
  return <mesh geometry={built.g} material={built.mat} />;
};
