"""Voiceover: one WAV per line, so each line can be placed on its scene.

shortcut: local Kokoro TTS stands in for ElevenLabs (no API key was provided);
swap in ElevenLabs takes with the same file names (vo/line1.wav ...) and the
HyperFrames timeline picks them up unchanged.

Usage: python make_vo.py <kokoro-v1.0.onnx> <voices-v1.0.bin> [voice]
"""
import sys
from pathlib import Path

import soundfile as sf
from kokoro_onnx import Kokoro

LINES = [
    "Your ideas deserve to stand out.",
    "Bring your creativity to life, with vibrant D-T-F prints.",
    "From bold graphics, to custom designs, make your garments something special.",
    "Your vision. Your creativity. Your style.",
    "Tashmak. Design and Print.",
    "Let's make something great.",
]

model, voices = sys.argv[1], sys.argv[2]
voice = sys.argv[3] if len(sys.argv) > 3 else "af_heart"
out = Path(__file__).parent / "vo"
out.mkdir(exist_ok=True)
k = Kokoro(model, voices)
for i, text in enumerate(LINES, 1):
    samples, sr = k.create(text, voice=voice, speed=1.05, lang="en-us")
    sf.write(out / f"line{i}.wav", samples, sr)
    print(f"line{i}.wav {len(samples) / sr:.2f}s  {text}")
