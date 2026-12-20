import {Easing, interpolate} from 'remotion';

// One easing vocabulary for the whole film (see DIRECTION.md): expo-out for arrivals,
// expo-in for exits, a soft in-out for camera drifts.
export const OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const IN = Easing.bezier(0.7, 0, 0.84, 0);
export const INOUT = Easing.bezier(0.65, 0, 0.35, 1);

/** Keyframes: [[frame, value], ...]; each segment eases with `ease` (default OUT). */
export function kf(frame: number, keys: [number, number][], ease: (t: number) => number = OUT) {
  if (frame <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [f0, v0] = keys[i], [f1, v1] = keys[i + 1];
    if (frame <= f1) return interpolate(frame, [f0, f1], [v0, v1], {easing: ease, extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  }
  return keys[keys.length - 1][1];
}

/** Slow seeded float so nothing is ever perfectly still. */
export const bob = (frame: number, phase: number, amp = 0.05, period = 90) =>
  Math.sin(((frame + phase * period) / period) * Math.PI * 2) * amp;

/** Smooth path through [[frame, value], ...] with continuous velocity (Catmull-Rom / Hermite):
 *  slows near each key but never stops, and keeps moving past the ends, so a cut lands mid-move. */
export function path(frame: number, keys: [number, number][]) {
  const n = keys.length;
  const slope = (i: number) => {
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  if (frame <= keys[0][0]) return keys[0][1] + slope(0) * (frame - keys[0][0]);
  if (frame >= keys[n - 1][0]) return keys[n - 1][1] + slope(n - 1) * (frame - keys[n - 1][0]);
  let i = 0;
  while (frame > keys[i + 1][0]) i++;
  const [t0, p0] = keys[i], [t1, p1] = keys[i + 1], h = t1 - t0, t = (frame - t0) / h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * h * slope(i) + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * h * slope(i + 1);
}
