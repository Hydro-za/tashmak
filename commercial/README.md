# Tashmak: DTF printing commercial

A 35 s, 9:16 (1080×1920, 30 fps) product advert for Tashmak Design & Print.

**Final film:** `final/tashmak-dtf-commercial.mp4`

## How it's built

| Layer | Tool | What it makes |
|---|---|---|
| Garment and product shots | **Remotion** (`remotion/`) | Three 3D clips. The client's own product photo is turned into a depth-displaced parallax mesh with a moving light sweep: `Showcase`, `Orb` and `Detail`. |
| Edit, type, graphics, brand, audio, final render | **HyperFrames** (`hyperframes/`) | The 35 s timeline: hook typography, glass labels, colour explosion, transitions, the logo end card, voiceover, music and SFX. |

| Time | Scene | Source |
|---|---|---|
| 0–4 s | Hook: "YOUR DESIGN. / YOUR STYLE. / YOUR PRINT." through fluted glass | `hyperframes/compositions/hook.html` |
| 4–11 s | Garment showcase + "TURN ORDINARY INTO EXTRAORDINARY." | `Showcase.mp4` + `compositions/showcase.html` |
| 11–14.6 s | Colour explosion + "VIBRANT COLOURS." | `compositions/explosion.html` |
| 14.6–19 s | Orb of prints + "BOLD DESIGNS." | `Orb.mp4` + `compositions/orb.html` |
| 19–26 s | Print detail macros + "EVERY DETAIL MATTERS." | `Detail.mp4` + `compositions/detail.html` |
| 26–35 s | Brand reveal: logo, "DTF PRINTING", "LET'S BRING YOUR IDEAS TO LIFE." | `compositions/brand.html` |

## Folder structure

```
commercial/
  final/                 the rendered MP4
  remotion/              Remotion project (React + three.js via @remotion/three)
    src/scenes/          Showcase.tsx, Orb.tsx, Detail.tsx
    src/world/           Splash (depth mesh + shader), Product, Rig (camera), asset loading
    render.sh            renders the three clips into ../hyperframes/assets/clips/
  hyperframes/           HyperFrames project
    index.html           root timeline: scene slots, aura background, all audio
    compositions/        one HTML file per scene
    assets/              clips, media, logo, artwork PNGs, fonts, audio, vendored GSAP
  artwork/               six original print designs (artwork.js), the fonts, export_png.cjs
  assets-src/            client splash image + prepare.py / upscale_logo.py (upscale, depth, cut-outs)
  audio/                 make_music.py (original music + SFX), make_vo.py (voiceover), outputs
  sync-shared.sh         copies shared artwork, logo, media and audio into both projects
```

`artwork/`, `audio/`, `assets-src/build/` and `../public/brand/` are the sources of truth. After changing any of them, run `./sync-shared.sh`.

## Reopen and edit

Needs Node 20+ and ffmpeg.

```bash
# Remotion: preview and edit the 3D clips
cd commercial/remotion
npm install
npm run studio            # opens Remotion Studio
./render.sh               # re-renders Showcase, Orb, Detail into hyperframes/assets/clips
./render.sh Orb           # or just one clip

# HyperFrames: edit the timeline, text, timing and audio
cd commercial/hyperframes
npx hyperframes@0.10.58 preview          # Studio in the browser
npx hyperframes@0.10.58 check            # lint + layout + contrast
npx hyperframes@0.10.58 render -q delivery -o ../final/tashmak-dtf-commercial.mp4
```

The delivered MP4 then had a two-pass loudness master applied to its audio, giving −15 LUFS with a −1.5 dBTP peak. The video stream was copied untouched. To repeat it, run ffmpeg `loudnorm=I=-15:TP=-1.5:LRA=9` with the measured values, using `-c:v copy`, then trim to 35 s with `-t 35 -c copy`.

Common edits:
- **Words on screen:** the text lives in each `compositions/*.html` file. Line widths are sized to stay inside the TikTok, Reels and Shorts safe zones, so run `check` after changing them.
- **Timing:** each scene's slot is the `data-start` / `data-duration` on its host in `index.html`. Animation times inside a scene are local to that scene.
- **Colours:** the brand teal is `#289193`, with `#006869` (deep) and `#2bd4c9` (bright), all sampled from the logo files. The print-colour accents are `#ff4fa3`, `#ff8a3d` and `#7b5cff`.
- **Camera moves:** edit the keyframes in `remotion/src/scenes/*.tsx`, run `./render.sh`, then re-render HyperFrames.

## Voiceover (ElevenLabs)

The voiceover is the client's ElevenLabs take: voice "Jamie, Upbeat British Ad Voice", kept whole as `audio/vo_elevenlabs_jamie.mp3`. It is split into the six lines in `audio/vo/line1-6.wav` at these points in the take:

| Line | Cut from the take | Placed at |
|---|---|---|
| 1. Your ideas deserve to stand out. | 0.00–2.45 s | 0.5 s |
| 2. Bring your creativity to life, with vibrant DTF prints. | 2.75–6.65 s | 4.2 s |
| 3. From bold graphics, to custom designs, make your garments something special. | 6.85–11.45 s | 11.15 s |
| 4. Your vision. Your creativity. Your style. | 11.75–15.20 s | 19.45 s |
| 5. Tashmak. Design and Print. | 15.25–17.65 s | 27.35 s |
| 6. Let's make something great. | 17.80 s to the end | 29.9 s |

To use a new take, re-cut it the same way, for example:
`ffmpeg -ss 2.75 -t 3.9 -i take.mp3 -ar 44100 -ac 1 audio/vo/line2.wav`

Then run `./sync-shared.sh`, set each `vo` clip's `data-duration` in `hyperframes/index.html` to the new lengths, and re-render. The script is in `audio/VO_SCRIPT.md`. `audio/make_vo.py` (local Kokoro TTS) is kept only for drafting timing.

## Regenerating the source media

```bash
cd commercial/assets-src
python prepare.py <real-esrgan-x4plus-128.onnx> <depth-anything-v2-small.onnx>   # splash upscale, depth, cut-outs
python upscale_logo.py <real-esrgan-x4plus-128.onnx>                             # 4x logo, same pixels, alpha kept
cd ../audio
python make_music.py                                     # music.wav + sfx/*.wav
python make_vo.py <kokoro-v1.0.onnx> <voices-v1.0.bin>   # stand-in voiceover
cd ../artwork && node export_png.cjs                     # artwork designs to png/ (needs playwright)
cd .. && ./sync-shared.sh
```

The Python scripts need `onnxruntime opencv-python rembg[cpu] numpy pillow scipy kokoro-onnx soundfile`. The ONNX models are not committed; the download links are in each script's header.

## What's whose

- **Client material:** the product splash image (`assets-src/splash_original.png`) and every product and print cut out of it, plus the Tashmak logo files (`public/brand/`). The logo is only upscaled, never redrawn or recoloured.
- **Original to this film:** the six print designs in `artwork/` (Sun Club, Bauhaus "Form + Colour", Make Some Noise, Peaks / Wild Heights, Star Child, In Full Bloom), the music and SFX, and all typography and motion.
- **Fonts:** Inter (bundled with HyperFrames), Archivo Black, League Gothic and Montserrat. All are SIL Open Font License.
- **No business claims:** the copy is the brief's own lines. There are no prices, turnaround times or capability claims.

## Known limits

- The splash source is 1206 px wide, so the macro shots use a 4× AI upscale. They are slightly soft up close, which the depth of field hides. A higher-resolution product shot dropped into `assets-src/` and re-run through `prepare.py` would sharpen every scene.
- The 3D clips are rendered in software (`--gl=swangle`), so `render.sh` takes several minutes.
