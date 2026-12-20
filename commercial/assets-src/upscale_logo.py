"""4x upscale of the supplied logo (public/brand/logo.png, logo-dark.png) with Real-ESRGAN, alpha kept.
The logo is not redrawn: same pixels, same proportions and colours, just more of them.
Usage: python upscale_logo.py <esrgan.onnx>
"""
import sys
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

HERE = Path(__file__).parent
ses = ort.InferenceSession(sys.argv[1])


def up(rgb):
    img = rgb.astype(np.float32) / 255
    h, w, _ = img.shape
    T, O = 128, 16
    st = T - 2 * O
    pad = np.pad(img, ((O, O + T), (O, O + T), (0, 0)), mode='edge')
    out = np.zeros((h * 4, w * 4, 3), np.float32)
    for y in range(0, h, st):
        for x in range(0, w, st):
            r = ses.run(None, {'image': pad[y:y + T, x:x + T].transpose(2, 0, 1)[None]})[0][0].transpose(1, 2, 0)
            r = r[O * 4:(O + st) * 4, O * 4:(O + st) * 4]
            hh, ww = min(st * 4, h * 4 - y * 4), min(st * 4, w * 4 - x * 4)
            out[y * 4:y * 4 + hh, x * 4:x * 4 + ww] = r[:hh, :ww]
    return (np.clip(out, 0, 1) * 255).astype(np.uint8)


for name in ['logo', 'logo-dark', 'icon-512']:
    src = cv2.imread(str(HERE.parent.parent / 'public' / 'brand' / f'{name}.png'), cv2.IMREAD_UNCHANGED)
    if src.shape[2] == 3:
        src = np.dstack([src, np.full(src.shape[:2], 255, np.uint8)])
    a = src[:, :, 3]
    # colour under transparent pixels is undefined: fill it from neighbours so edges don't halo
    rgb = cv2.cvtColor(src[:, :, :3], cv2.COLOR_BGR2RGB)
    rgb = cv2.inpaint(rgb, (a < 8).astype(np.uint8), 3, cv2.INPAINT_TELEA)
    big = up(rgb)
    alpha = cv2.resize(a, (a.shape[1] * 4, a.shape[0] * 4), interpolation=cv2.INTER_CUBIC)
    out = np.dstack([cv2.cvtColor(big, cv2.COLOR_RGB2BGR), alpha])
    (HERE / 'build').mkdir(exist_ok=True)
    cv2.imwrite(str(HERE / 'build' / f'{name}_4x.png'), out)
    print(name, out.shape)
