"""Original soundtrack + sound effects for the Tashmak DTF commercial, synthesised from scratch
(no samples, no third-party audio, so no licensing questions).

120 BPM (beat = 0.5 s, bar = 2 s). Sections follow the edit:
  0-4    intro: pad + rising filter, impact on frame 0
  4-19   full groove: four-on-the-floor kick, clap, hats, sidechained bass, supersaw chords, pluck arp
  19-26  breakdown (the "print detail" slow-down): no kick, open pad, slow pluck
  24-26  riser into the 26.0 s logo impact
  26-35  final groove, light, then a held chord fading out under the end card

Writes music.wav and sfx/*.wav (whoosh_a/b/c, impact, riser, logo_sting, pop).
Usage: python make_music.py
"""
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, sosfilt_zi

SR = 44100
DUR = 35.0
BEAT = 0.5
OUT = Path(__file__).parent
rng = np.random.default_rng(7)  # seeded: identical file every run


def t_axis(sec):
    return np.arange(int(sec * SR)) / SR


def lp(x, hz, order=2):
    return sosfilt(butter(order, hz, "low", fs=SR, output="sos"), x)


def hp(x, hz, order=2):
    return sosfilt(butter(order, hz, "high", fs=SR, output="sos"), x)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], "band", fs=SR, output="sos"), x)


def sweep_lp(x, cutoffs, block=512):
    """Low-pass whose cutoff follows `cutoffs` (one value per sample), filtered block by block."""
    y = np.zeros_like(x)
    sos = butter(2, max(cutoffs[0], 40), "low", fs=SR, output="sos")
    zi = sosfilt_zi(sos) * 0
    for i in range(0, len(x), block):
        c = float(np.clip(cutoffs[min(i, len(cutoffs) - 1)], 40, SR / 2 - 200))
        sos = butter(2, c, "low", fs=SR, output="sos")
        y[i:i + block], zi = sosfilt(sos, x[i:i + block], zi=zi)
    return y


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def saw(f, t, detune=0.0):
    ph = (f * (1 + detune)) * t + rng.random()
    return 2 * (ph % 1) - 1


def env_ad(n, a, d):
    e = np.ones(n)
    na, nd = int(a * SR), int(d * SR)
    if na:
        e[:na] = np.linspace(0, 1, na)
    tail = np.exp(-np.arange(n - na) / max(nd, 1))
    e[na:] = tail
    return e


def place(buf, clip, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(clip))
    buf[i:j] += clip[: j - i] * gain


# ---------- instruments ----------
def kick():
    t = t_axis(0.45)
    f = 45 + 110 * np.exp(-t * 28)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t * 7)
    click = hp(rng.standard_normal(len(t)), 2500) * np.exp(-t * 300) * 0.25
    return np.tanh((body + click) * 1.6)


def clap():
    t = t_axis(0.25)
    n = bp(rng.standard_normal(len(t)), 900, 5000)
    e = np.exp(-t * 22)
    for k in (0.0, 0.011, 0.022):  # three quick flams = clap
        e += np.where(t >= k, np.exp(-(t - k) * 120), 0) * 0.6
    return n * e * 0.5


def hat(open_=False):
    t = t_axis(0.18 if open_ else 0.05)
    return hp(rng.standard_normal(len(t)), 7000) * np.exp(-t * (18 if open_ else 90)) * 0.22


def supersaw(f, sec, voices=7, spread=0.012):
    t = t_axis(sec)
    x = sum(saw(f, t, d) for d in np.linspace(-spread, spread, voices)) / voices
    return x


def pluck(f, sec=0.35):
    t = t_axis(sec)
    x = supersaw(f, sec, voices=3, spread=0.004) * np.exp(-t * 11)
    return sweep_lp(x, 600 + 5200 * np.exp(-t * 18))


# A minor, modern pop-EDM loop: Am F C G (one chord per 2 s bar)
CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]
ROOTS = [45, 41, 36, 43]


def chord_at(bar):
    return CHORDS[bar % 4], ROOTS[bar % 4]


n = int(DUR * SR)
drums = np.zeros(n)
bass = np.zeros(n)
pads = np.zeros(n)
arp = np.zeros(n)
side = np.ones(n)  # sidechain envelope driven by kick hits

K, C, H, HO = kick(), clap(), hat(), hat(True)


def section(tsec):
    if tsec < 4:
        return "intro"
    if tsec < 19:
        return "groove"
    if tsec < 26:
        return "break"
    return "outro"


beats = np.arange(0, DUR, BEAT)
for b in beats:
    s = section(b)
    bi = int(round(b / BEAT))
    kick_on = (s == "groove") or (s == "outro" and b < 33.5)
    if kick_on:
        place(drums, K, b, 0.95)
        dip = 1 - 0.65 * np.exp(-t_axis(BEAT) * 9)  # duck bass/pads under each kick
        i = int(b * SR)
        side[i:i + len(dip)] = np.minimum(side[i:i + len(dip)], dip[: n - i])
        if bi % 2 == 1:
            place(drums, C, b, 0.8)
        place(drums, HO if bi % 4 == 3 else H, b + BEAT / 2, 0.9)
        if s == "groove" and b >= 11:  # extra 16th hats in the colour explosion
            place(drums, H, b + BEAT / 4, 0.45)
            place(drums, H, b + 3 * BEAT / 4, 0.45)

# bars: bass, chords, arp
for bar in range(int(DUR / 2)):
    b0 = bar * 2.0
    s = section(b0)
    notes, root = chord_at(bar)
    if s == "outro" and b0 >= 30:
        notes, root = CHORDS[0], ROOTS[0]  # resolve home on Am for the end card
    # chords (supersaw pad), opening filter in the intro
    pad = sum(supersaw(midi(m), 2.0) for m in notes) / 3
    pad += supersaw(midi(notes[0] + 12), 2.0) * 0.3
    t = t_axis(2.0)
    if s == "intro":
        cut = 300 + (b0 + t) / 4 * 2600
    elif s == "break":
        cut = 900 + 400 * np.sin(np.pi * t / 2)
    else:
        cut = np.full(len(t), 2600.0)
    pad = sweep_lp(pad, cut) * env_ad(len(t), 0.02, 3.0)
    place(pads, pad, b0, 0.33 if s != "break" else 0.4)
    # bass: 8th-note pulse in groove/outro, held note in the break; root + octave for phone speakers
    if s in ("groove", "outro") and not (s == "outro" and b0 >= 33.5):
        for k in range(4):
            bt = t_axis(BEAT)
            f = midi(root)
            x = 0.7 * np.sin(2 * np.pi * f * bt) + 0.35 * lp(saw(f * 2, bt), 900)
            x *= env_ad(len(bt), 0.005, 0.4)
            place(bass, x, b0 + k * BEAT, 0.5)
    elif s == "break":
        bt = t_axis(2.0)
        x = 0.6 * np.sin(2 * np.pi * midi(root) * bt) * env_ad(len(bt), 0.05, 2.5)
        place(bass, x, b0, 0.45)
    # pluck arp: 16ths in the groove (8ths in the break), chord tones up an octave
    if s != "intro":
        step = 0.125 if s in ("groove", "outro") else 0.25
        seq = [notes[0], notes[1], notes[2], notes[1] + 12, notes[2], notes[0] + 12, notes[1], notes[2] + 12]
        for k in range(int(2.0 / step)):
            if s == "outro" and b0 + k * step >= 33.5:
                break
            place(arp, pluck(midi(seq[k % len(seq)] + 12)), b0 + k * step, 0.16 if s != "break" else 0.12)

# final held chord under the end card
end_chord = sum(supersaw(midi(m), 3.0) for m in CHORDS[0] + [69]) / 4
end_chord = lp(end_chord, 2200) * env_ad(len(end_chord), 0.01, 2.2)
place(pads, end_chord, 32.0, 0.35)

mix_mono = drums + (bass + pads) * side + arp * (0.6 + 0.4 * side)
# stereo: drums/bass centre, pads/arp widened with a small Haas delay
d = int(0.012 * SR)
wide = pads + arp
L = mix_mono + 0.15 * np.concatenate([np.zeros(d), wide[:-d]])
R = mix_mono + 0.15 * np.concatenate([wide[d:], np.zeros(d)])
music = np.stack([L, R], axis=1)
# fade out under the end card
fo = t_axis(DUR)
music *= np.clip((DUR - fo) / 1.5, 0, 1)[:, None]
music = np.tanh(music * 1.1) / np.tanh(1.1)  # gentle glue saturation
music *= 0.89 / np.max(np.abs(music))  # about -1 dBFS peak
sf.write(OUT / "music.wav", music, SR)


# ---------- sound effects (one file each, placed in HyperFrames) ----------
def whoosh(sec, lo, hi, seed):
    r = np.random.default_rng(seed)
    t = t_axis(sec)
    x = r.standard_normal(len(t))
    cut = lo + (hi - lo) * np.sin(np.pi * t / sec) ** 2
    y = sweep_lp(x, cut) - sweep_lp(x, cut * 0.35)
    y *= np.sin(np.pi * t / sec) ** 1.5
    pan = np.linspace(-0.6, 0.6, len(t))
    return np.stack([y * (1 - pan) / 2, y * (1 + pan) / 2], axis=1)


def impact():
    t = t_axis(1.6)
    f = 32 + 70 * np.exp(-t * 9)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.4)
    crack = bp(rng.standard_normal(len(t)), 300, 6000) * np.exp(-t * 14) * 0.5
    tail = lp(rng.standard_normal(len(t)), 1800) * np.exp(-t * 2.0) * 0.15
    y = np.tanh((boom + crack + tail) * 1.4)
    return np.stack([y, y], axis=1)


def riser(sec=2.0):
    t = t_axis(sec)
    x = rng.standard_normal(len(t))
    y = sweep_lp(x, 300 + 9000 * (t / sec) ** 2) * (t / sec) ** 2
    tone = supersaw(midi(57) * (1 + t / sec), sec, voices=5) * (t / sec) ** 3 * 0.4
    y = y + lp(tone, 4000)
    return np.stack([y, y], axis=1)


def logo_sting():
    t = t_axis(3.0)
    notes = [57, 64, 69, 72, 76]  # A minor add9 bloom
    y = sum(np.sin(2 * np.pi * midi(m) * t) * np.exp(-t * (1.2 + 0.2 * i)) for i, m in enumerate(notes))
    shimmer = hp(rng.standard_normal(len(t)), 6000) * np.exp(-t * 3) * 0.12
    y = y / len(notes) + shimmer
    y *= np.minimum(1, t / 0.01)
    return np.stack([y, y], axis=1)


def pop():
    t = t_axis(0.12)
    f = 900 * np.exp(-t * 18) + 300
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 40)
    return np.stack([y, y], axis=1)


(OUT / "sfx").mkdir(exist_ok=True)
for name, clip in {
    "whoosh_a": whoosh(0.55, 500, 6500, 1),
    "whoosh_b": whoosh(0.7, 300, 4500, 2),
    "whoosh_c": whoosh(0.45, 900, 9000, 3),
    "impact": impact(),
    "riser": riser(2.0),
    "logo_sting": logo_sting(),
    "pop": pop(),
}.items():
    clip = clip * (0.89 / np.max(np.abs(clip)))
    sf.write(OUT / "sfx" / f"{name}.wav", clip, SR)

# self-check: lengths and peaks
m, _ = sf.read(OUT / "music.wav")
assert abs(len(m) / SR - DUR) < 0.01 and np.max(np.abs(m)) <= 0.9, "music length/peak off"
print("music.wav", len(m) / SR, "s  peak", round(float(np.max(np.abs(m))), 3))
