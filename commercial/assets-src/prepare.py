"""Builds the media both projects use from the client's splash image (assets-src/splash_original.png).

Outputs (into assets-src/build/):
  splash_4x.jpg      Real-ESRGAN x4 upscale, blended 70/30 with Lanczos to tame over-sharpening
  splash_depth.png   Depth Anything V2 (small) depth, 8-bit, edge-smoothed for parallax meshes
  products/*.png     isnet cut-outs of the separate products (x4 upscaled first)
  products/*_shadow.png  soft contact shadows baked from each cut-out's alpha

Needs: onnxruntime, opencv-python, rembg[cpu], numpy, pillow, and the two ONNX models:
  real-esrgan-x4plus-128.onnx  https://huggingface.co/bukuroo/RealESRGAN-ONNX
  depth-anything-v2-small      https://huggingface.co/onnx-community/depth-anything-v2-small
Usage: python prepare.py <esrgan.onnx> <depth.onnx>
"""
import sys
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter
from rembg import new_session, remove

HERE = Path(__file__).parent
OUT = HERE / 'build'
(OUT / 'products').mkdir(parents=True, exist_ok=True)
src = cv2.imread(str(HERE / 'splash_original.png'))
sr = ort.InferenceSession(sys.argv[1])


def upsample(bgr):
    img = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).astype(np.float32) / 255
    h, w, _ = img.shape
    T, O = 128, 16
    st = T - 2 * O
    pad = np.pad(img, ((O, O + T), (O, O + T), (0, 0)), mode='reflect')
    out = np.zeros((h * 4, w * 4, 3), np.float32)
    for y in range(0, h, st):
        for x in range(0, w, st):
            r = sr.run(None, {'image': pad[y:y + T, x:x + T].transpose(2, 0, 1)[None]})[0][0].transpose(1, 2, 0)
            r = r[O * 4:(O + st) * 4, O * 4:(O + st) * 4]
            hh, ww = min(st * 4, h * 4 - y * 4), min(st * 4, w * 4 - x * 4)
            out[y * 4:y * 4 + hh, x * 4:x * 4 + ww] = r[:hh, :ww]
    up = (np.clip(out, 0, 1) * 255).astype(np.uint8)
    lz = cv2.resize(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), (w * 4, h * 4), interpolation=cv2.INTER_LANCZOS4)
    return cv2.addWeighted(up, 0.7, lz, 0.3, 0)  # RGB


h, w = src.shape[:2]
big = upsample(src)
Image.fromarray(big).save(OUT / 'splash_4x.jpg', quality=92)

d = ort.InferenceSession(sys.argv[2])
H, W = 518, int(round(518 * w / h / 14) * 14)
x = cv2.resize(cv2.cvtColor(src, cv2.COLOR_BGR2RGB), (W, H), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255
x = (x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
dep = d.run(None, {d.get_inputs()[0].name: x.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
dep = cv2.resize(dep, (w, h), interpolation=cv2.INTER_CUBIC)
dep = (dep - dep.min()) / (dep.max() - dep.min())
# edge-aware smoothing keeps garment edges crisp but removes texture noise from the depth
dep8 = (dep * 255).astype(np.uint8)
dep8 = cv2.bilateralFilter(dep8, 9, 40, 9)
cv2.imwrite(str(OUT / 'splash_depth.png'), dep8)

# separate products: (x0, y0, x1, y1) boxes in the original 1206 x 888 image
BOX = {
    'denim_jacket': (365, 80, 550, 205), 'denim_shorts': (985, 445, 1125, 555), 'pillow': (770, 120, 950, 230),
    'joggers': (150, 660, 360, 845), 'mug_glass': (250, 135, 355, 240), 'tank': (960, 325, 1160, 440),
    'tote': (650, 80, 775, 210), 'jacket_blue': (60, 530, 235, 670), 'cap': (560, 80, 650, 155),
    'apron': (880, 210, 1070, 340),
    # print-only cut-outs (the cut-out keeps the artwork, not the white garment)
    'print_welcome': (272, 250, 594, 645), 'print_flock': (620, 730, 825, 880), 'print_lion': (360, 695, 570, 888),
}
sess = new_session('isnet-general-use')
for name, (x0, y0, x1, y1) in BOX.items():
    up = upsample(src[y0:y1, x0:x1])
    cut = remove(Image.fromarray(up), session=sess, post_process_mask=True)
    cut = cut.crop(cut.getbbox())
    cut.save(OUT / 'products' / f'{name}.png')
    a = cut.split()[-1]
    pad = 60
    sh = Image.new('L', (cut.width + 2 * pad, cut.height + 2 * pad), 0)
    sh.paste(a, (pad, pad))
    sh = sh.filter(ImageFilter.GaussianBlur(22))
    Image.merge('LA', (Image.new('L', sh.size, 0), sh.point(lambda v: v * 0.55))).save(OUT / 'products' / f'{name}_shadow.png')
    print(name, cut.size, flush=True)
