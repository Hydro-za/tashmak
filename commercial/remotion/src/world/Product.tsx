// A cut-out product floating in 3D, with its baked soft shadow a little behind and below it.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {texture, useImages} from './useAssets';

export const PRODUCTS = [
  'denim_jacket', 'denim_shorts', 'pillow', 'joggers', 'mug_glass', 'tank', 'tote', 'jacket_blue', 'cap', 'apron',
] as const;
export const PRINTS = ['print_welcome', 'print_flock', 'print_lion'] as const;

export const Product: React.FC<{
  name: string;
  width: number; // world width
  position: [number, number, number];
  rotation?: [number, number, number];
  opacity?: number;
  shadow?: boolean;
}> = ({name, width, position, rotation = [0, 0, 0], opacity = 1, shadow = true}) => {
  const imgs = useImages([`media/products/${name}.png`, `media/products/${name}_shadow.png`]);
  const mats = useMemo(() => {
    if (!imgs) return null;
    const img = imgs[`media/products/${name}.png`];
    const sh = imgs[`media/products/${name}_shadow.png`];
    return {
      aspect: img.naturalHeight / img.naturalWidth,
      shAspect: sh.naturalHeight / sh.naturalWidth,
      shScale: sh.naturalWidth / img.naturalWidth,
      img: new THREE.MeshBasicMaterial({map: texture(img), transparent: true, toneMapped: false, side: THREE.DoubleSide}),
      sh: new THREE.MeshBasicMaterial({map: texture(sh), transparent: true, toneMapped: false, depthWrite: false}),
    };
  }, [imgs, name]);
  if (!mats) return null;
  mats.img.opacity = opacity;
  mats.sh.opacity = opacity * 0.9;
  const h = width * mats.aspect;
  const sw = width * mats.shScale;
  return (
    <group position={position} rotation={rotation}>
      {shadow && (
        <mesh position={[width * 0.04, -h * 0.06, -0.25]} material={mats.sh}>
          <planeGeometry args={[sw, sw * mats.shAspect]} />
        </mesh>
      )}
      <mesh material={mats.img}>
        <planeGeometry args={[width, h]} />
      </mesh>
    </group>
  );
};
