// Scene 03b (film 14.6-19 s): a glossy liquid-gradient orb with the print designs orbiting it on a
// tilted ring, cards turning to camera and growing as they come forward.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {INOUT, OUT, kf} from '../anim';
import {Aura} from '../Aura';
import {FontGate} from '../FontGate';
import {Rig} from '../world/Rig';
import {texture, useImages} from '../world/useAssets';
import {PRINTS} from '../world/Product';

export const ORB_FRAMES = 132;

const orbVert = /* glsl */ `
  varying vec3 vN; varying vec3 vP; varying vec3 vObj;
  void main() {
    vN = normalize(normalMatrix * normal);
    vObj = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vP = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
// Flowing bands of the brand teal and the print colours, a pearly rim and a studio highlight.
const orbFrag = /* glsl */ `
  uniform float t;
  varying vec3 vN; varying vec3 vP; varying vec3 vObj;
  vec3 pal(float x) {
    vec3 a = vec3(0.17, 0.83, 0.79);  // turquoise
    vec3 b = vec3(0.16, 0.57, 0.58);  // Tashmak teal
    vec3 c = vec3(1.00, 0.31, 0.64);  // magenta
    vec3 d = vec3(1.00, 0.54, 0.24);  // orange
    vec3 e = vec3(0.54, 0.25, 0.99);  // violet
    x = fract(x) * 5.0;
    if (x < 1.0) return mix(a, b, smoothstep(0.0, 1.0, x));
    if (x < 2.0) return mix(b, e, smoothstep(1.0, 2.0, x));
    if (x < 3.0) return mix(e, c, smoothstep(2.0, 3.0, x));
    if (x < 4.0) return mix(c, d, smoothstep(3.0, 4.0, x));
    return mix(d, a, smoothstep(4.0, 5.0, x));
  }
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(-vP);
    vec3 p = normalize(vObj);
    float w = p.y * 1.3 + 0.35 * sin(p.x * 3.0 + t * 1.3) + 0.25 * sin(p.z * 4.0 - t * 0.9) + t * 0.08;
    vec3 col = pal(w * 0.5);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 2.5);
    col = mix(col, vec3(1.0), fres * 0.75);
    vec3 l = normalize(vec3(-0.5, 0.7, 0.6));
    float spec = pow(max(dot(reflect(-l, n), v), 0.0), 60.0);
    float soft = pow(max(dot(reflect(-l, n), v), 0.0), 8.0);
    col += spec * 0.9 + soft * 0.12;
    col *= 0.88 + 0.12 * max(dot(n, l), 0.0);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const Cards: React.FC<{spin: number; open: number}> = ({spin, open}) => {
  const imgs = useImages(PRINTS.map((p) => `media/products/${p}.png`));
  const mats = useMemo(() => {
    if (!imgs) return null;
    const list: {mat: THREE.MeshBasicMaterial; aspect: number}[] = [];
    // the client's own prints plus the six original designs drawn for this film
    for (const p of PRINTS) {
      const img = imgs[`media/products/${p}.png`];
      list.push({mat: new THREE.MeshBasicMaterial({map: texture(img), transparent: true, toneMapped: false}), aspect: img.naturalHeight / img.naturalWidth});
    }
    for (const name of globalThis.TashmakArt.names) {
      const c = globalThis.TashmakArt.render(name, 768);
      list.push({mat: new THREE.MeshBasicMaterial({map: texture(c), transparent: true, toneMapped: false}), aspect: 1});
    }
    return list;
  }, [imgs]);
  if (!mats) return null;
  return (
    <>
      {mats.map(({mat, aspect}, i) => {
        const a = (i / mats.length) * Math.PI * 2 + spin;
        const R = 1.0 + 1.05 * open;
        const x = Math.cos(a) * R;
        const z = Math.sin(a) * R;
        const y = Math.sin(a) * 0.55 * open + (i % 2 ? 0.25 : -0.25) * open;
        const s = 0.75 * (0.75 + 0.25 * ((z / R + 1) / 2));
        mat.opacity = Math.min(1, open * 1.6) * (0.55 + 0.45 * ((z / R + 1) / 2));
        return (
          <mesh key={i} material={mat} position={[x, y, z]} renderOrder={z > 0 ? 3 : 0}>
            <planeGeometry args={[s, s * aspect]} />
          </mesh>
        );
      })}
    </>
  );
};

export const Orb: React.FC = () => {
  const f = useCurrentFrame();
  const mat = useMemo(() => new THREE.ShaderMaterial({vertexShader: orbVert, fragmentShader: orbFrag, uniforms: {t: {value: 0}}}), []);
  mat.uniforms.t.value = f / 30;
  const grow = kf(f, [[0, 0.35], [24, 1]], OUT);
  const open = kf(f, [[6, 0], [40, 1]], OUT);
  const spin = -1.5 + f * 0.026; // constant spin: no ease to a stop
  return (
    <AbsoluteFill>
      <Aura strength={0.8} />
      <FontGate>
        <Rig cam={{target: [0, 0, 0], dist: 8.4 - f * 0.012, pitch: 0.24 - f * 0.0006, yaw: Math.sin(f / 40) * 0.05}} fov={35}>
          <mesh material={mat} scale={grow * 0.95} rotation={[0, f * 0.01, 0]}>
            <sphereGeometry args={[1, 96, 64]} />
          </mesh>
          <Cards spin={spin} open={open} />
        </Rig>
      </FontGate>
    </AbsoluteFill>
  );
};
