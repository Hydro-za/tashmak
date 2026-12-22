'use client';
export default function FullScreenButton() {
  return <button type="button" className="btn sm" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()}>Full screen</button>;
}
