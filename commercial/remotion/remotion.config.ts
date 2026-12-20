import {Config} from '@remotion/cli/config';

// No GPU on the render machine: software WebGL. Use 'angle' on a machine with a GPU.
Config.setChromiumOpenGlRenderer('swangle');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
