// window.TashmakArt is set by ./artwork.js (shared with HyperFrames).
declare global {
  // eslint-disable-next-line no-var
  var TashmakArt: {
    render: (name: string, size: number) => HTMLCanvasElement;
    fontsReady: () => Promise<unknown>;
    names: string[];
  };
}
export {};
