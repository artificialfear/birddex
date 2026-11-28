import numpy as np, potrace
from PIL import Image, ImageFilter
im = Image.open('/mnt/user-data/uploads/155617de-image.jpg').convert('RGB')
a = np.asarray(im).astype(float)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
BG = np.array([17, 17, 17.]); OR = np.array([255, 110, 20.]); WH = np.array([242, 236, 224.])
def score(c):  # 0..1 how close each pixel is to colour c vs background, along the bg->c line
    d = c - BG
    return np.clip(((a - BG) @ d) / (d @ d), 0, 1)
orange_ness = (r - b) / 255  # orange has big r-b; white and bg ~0
o = np.clip((r - b - 40) / (180), 0, 1)
w = np.clip(score(WH) * (1 - np.clip((r - b) / 120, 0, 1)), 0, 1)
def clean(m):
    img = Image.fromarray((m * 255).astype(np.uint8)).resize((im.width * 2, im.height * 2), Image.LANCZOS).filter(ImageFilter.GaussianBlur(2.2))
    return np.asarray(img) > 127
O, W = clean(o), clean(w)
def path(mask):
    bm = potrace.Bitmap(~mask)  # potracer fills the False pixels
    pl = bm.trace(turdsize=60, turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY, alphamax=1.0, opticurve=True, opttolerance=0.3)
    parts = []
    for curve in pl:
        s = curve.start_point; parts.append(f'M{s.x/2:.1f} {s.y/2:.1f}')
        for seg in curve.segments:
            if seg.is_corner: parts.append(f'L{seg.c.x/2:.1f} {seg.c.y/2:.1f}L{seg.end_point.x/2:.1f} {seg.end_point.y/2:.1f}')
            else: parts.append(f'C{seg.c1.x/2:.1f} {seg.c1.y/2:.1f} {seg.c2.x/2:.1f} {seg.c2.y/2:.1f} {seg.end_point.x/2:.1f} {seg.end_point.y/2:.1f}')
        parts.append('Z')
    return ''.join(parts)
po, pw = path(O), path(W)
# bounding boxes for cropping: emblem = orange left of x=1000, wordmark = rest
ys, xs = np.nonzero(O | W); print('content bbox', xs.min()/2, ys.min()/2, xs.max()/2, ys.max()/2)
ye, xe = np.nonzero(O[:, :2000]); print('emblem bbox', xe.min()/2, ye.min()/2, xe.max()/2, ye.max()/2)
open('/tmp/logo/paths.txt', 'w').write(po + '\n' + pw)
print(len(po), len(pw))
