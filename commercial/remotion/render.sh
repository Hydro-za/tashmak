#!/usr/bin/env bash
# Renders every Remotion scene clip into the HyperFrames project (assets/clips/).
# Software WebGL (swangle) because the render machine has no GPU; on a GPU machine use --gl=angle.
set -euo pipefail
cd "$(dirname "$0")"
for c in ${@:-Showcase Orb Detail}; do
  npx remotion render src/index.ts "$c" "../hyperframes/assets/clips/$c.mp4" --gl=swangle --codec=h264 --crf=14 --concurrency=4 --muted
done
