// Loads images as Three.js textures (and raw pixels) behind delayRender, so no frame renders early.
import {useEffect, useState} from 'react';
import * as THREE from 'three';
import {continueRender, delayRender, staticFile} from 'remotion';

const cache = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(path: string) {
  if (!cache.has(path))
    cache.set(
      path,
      new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = () => rej(new Error(`failed to load ${path}`));
        img.src = staticFile(path);
      }),
    );
  return cache.get(path)!;
}

export function useImages(paths: string[]) {
  const key = paths.join('|');
  const [imgs, setImgs] = useState<Record<string, HTMLImageElement> | null>(null);
  const [handle] = useState(() => delayRender(`images ${key.slice(0, 60)}`));
  useEffect(() => {
    Promise.all(paths.map(loadImage)).then((list) => {
      setImgs(Object.fromEntries(paths.map((p, i) => [p, list[i]])));
      continueRender(handle);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, handle]);
  return imgs;
}

export function texture(img: HTMLImageElement | HTMLCanvasElement, srgb = true) {
  const t = new THREE.Texture(img);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export function pixels(img: HTMLImageElement) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}
