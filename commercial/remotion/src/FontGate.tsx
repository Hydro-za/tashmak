// Loads the print fonts and the shared artwork script before any garment texture is drawn.
import React, {useEffect, useState} from 'react';
import {continueRender, delayRender, staticFile} from 'remotion';
import './art/artwork.js';

const FACES: [string, string, string][] = [
  ['Archivo Black', 'fonts/ArchivoBlack.woff2', '400'],
  ['League Gothic', 'fonts/LeagueGothic.woff2', '400'],
  ['Montserrat', 'fonts/Montserrat-400.woff2', '400'],
  ['Montserrat', 'fonts/Montserrat-600.woff2', '600'],
  ['Montserrat', 'fonts/Montserrat-700.woff2', '700'],
  ['Montserrat', 'fonts/Montserrat-800.woff2', '800'],
  ['Montserrat', 'fonts/Montserrat-900.woff2', '900'],
];

let ready: Promise<void> | null = null;
const loadAll = () =>
  (ready ??= Promise.all(
    FACES.map(async ([family, file, weight]) => {
      const f = new FontFace(family, `url(${staticFile(file)})`, {weight});
      document.fonts.add(await f.load());
    }),
  ).then(() => undefined));

export const FontGate: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [ok, setOk] = useState(false);
  const [handle] = useState(() => delayRender('fonts'));
  useEffect(() => {
    loadAll().then(() => {
      setOk(true);
      continueRender(handle);
    });
  }, [handle]);
  return ok ? <>{children}</> : null;
};
