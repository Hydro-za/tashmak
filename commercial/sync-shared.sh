#!/usr/bin/env bash
# Copies the shared artwork, fonts, logo and audio into both projects (single source of truth: artwork/, audio/, ../public/brand).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p remotion/src/art remotion/public/fonts remotion/public/brand hyperframes/assets/fonts hyperframes/assets/brand hyperframes/assets/audio/vo hyperframes/assets/audio/sfx hyperframes/assets/clips
cp artwork/artwork.js remotion/src/art/artwork.js
mkdir -p hyperframes/assets/art && cp artwork/png/*.png hyperframes/assets/art/
cp artwork/fonts/*.woff2 remotion/public/fonts/
cp artwork/fonts/*.woff2 hyperframes/assets/fonts/
cp ../public/brand/logo-dark.png ../public/brand/logo.png ../public/brand/icon-512.png remotion/public/brand/
cp ../public/brand/logo-dark.png ../public/brand/logo.png ../public/brand/icon-512.png hyperframes/assets/brand/
cp assets-src/build/logo_4x.png assets-src/build/logo-dark_4x.png assets-src/build/icon-512_4x.png hyperframes/assets/brand/
cp audio/music.wav hyperframes/assets/audio/
cp audio/sfx/*.wav hyperframes/assets/audio/sfx/
cp audio/vo/* hyperframes/assets/audio/vo/
mkdir -p remotion/public/media hyperframes/assets/media
cp -r assets-src/build/. remotion/public/media/
cp -r assets-src/build/products hyperframes/assets/media/
cp assets-src/build/splash_4x.jpg hyperframes/assets/media/
echo synced
