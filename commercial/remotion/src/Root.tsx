import React from 'react';
import {Composition} from 'remotion';
import {Detail, DETAIL_FRAMES} from './scenes/Detail';
import {Orb, ORB_FRAMES} from './scenes/Orb';
import {Showcase, SHOWCASE_FRAMES} from './scenes/Showcase';

// Each composition renders one scene clip for the HyperFrames timeline (hyperframes/assets/clips/).
const V = {fps: 30, width: 1080, height: 1920} as const;

export const Root: React.FC = () => (
  <>
    <Composition id="Showcase" component={Showcase} durationInFrames={SHOWCASE_FRAMES} {...V} />
    <Composition id="Orb" component={Orb} durationInFrames={ORB_FRAMES} {...V} />
    <Composition id="Detail" component={Detail} durationInFrames={DETAIL_FRAMES} {...V} />
  </>
);
