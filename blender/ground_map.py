"""Disegna la mappa del terreno (maschere + lastricato + segnaletica) a partire da map/map.json.
Canali: mask.png  R=ghiaia G=lastricato B=terra battuta/asfalto ; paint.png RGBA = lastre, linee, scritte."""
import json, sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.ndimage import gaussian_filter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
X0, Y1, SPAN, N = -32.0, 40.0, 64.0, 4096      # x: -32..32, y: -24..40
K = N / SPAN

def px(p): return ((p[0] - X0) * K, (Y1 - p[1]) * K)

def noise(rng, sigma):
    a = gaussian_filter(rng.standard_normal((N // 4, N // 4)).astype(np.float32), sigma / 4, mode='wrap')
    a /= a.std()
    return np.asarray(Image.fromarray(a).resize((N, N), Image.BICUBIC))

def poly_mask(polys, blur=0, wob=None, amp=0):
    im = Image.new('L', (N, N), 0); d = ImageDraw.Draw(im)
    for p in polys: d.polygon([px(q) for q in p], fill=255)
    a = np.asarray(im, np.float32) / 255
    if blur: a = gaussian_filter(a, blur)
    if wob is not None: a = np.clip((a - .5 + wob * amp) * 6 + .5, 0, 1)
    return a

def rect(x0, x1, y0, y1): return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]

def font(sz):
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
        if os.path.exists(f): return ImageFont.truetype(f, sz)
    return ImageFont.load_default(sz)

def text(img, s, center, h_m, color, squash=1.0):
    f = font(int(h_m * K * 1.35)); l, t, r, b = f.getbbox(s)
    im = Image.new('RGBA', (r - l + 8, b - t + 8), (0, 0, 0, 0)); ImageDraw.Draw(im).text((4 - l, 4 - t), s, font=f, fill=color)
    im = im.resize((im.width, int(im.height * squash))); c = px(center)
    img.alpha_composite(im, (int(c[0] - im.width / 2), int(c[1] - im.height / 2)))

def build(layout, race, out):
    M = json.load(open(f'{ROOT}/map/map.json')); L = M['layouts'][layout]; rng = np.random.default_rng(5)
    n1, n2 = noise(rng, 14), noise(rng, 60)
    corto = M['layouts']['corto']
    nx0, nx1 = -10.5, 11.0
    drive = [corto['outer'], rect(-14.6, -10.2, 9, 21)]
    gravel = poly_mask(drive, 10, n1, .16)
    pave = poly_mask([rect(nx0, nx1, 3.6, 12.0), rect(-8.6, -6.6, -6, 5), rect(6.6, 8.4, -6, 5), rect(-8.6, 8.4, -5.9, -4)])
    gravel *= 1 - pave
    dirt = poly_mask([rect(-32, 32, 22, 27.5)])                                   # strada asfaltata
    trackL = poly_mask([L['outer']], 14, n1, .12) * (1 - poly_mask([L['inner']]))
    worn = np.zeros((N, N), np.float32)
    if layout == 'giardino' and race:                                            # prato consumato dalle gomme
        worn = trackL * (1 - gravel) * (1 - pave)
        worn *= np.clip(.75 + .28 * n1 + .15 * n2, .15, 1)
    # ciuffi d'erba nella ghiaia, come nelle foto (bordi e centro carreggiata)
    tuft = np.clip((n1 * .55 + n2 * .6 - 1.05) * 2.2, 0, .8)
    gravel *= 1 - tuft * (0.55 if race else 1)
    mask = np.dstack([gravel, pave, np.maximum(dirt, 0), np.clip(worn, 0, 1)])
    Image.fromarray((mask[..., :3] * 255).astype(np.uint8)).save(f'{out}_mask.png', compress_level=1)
    Image.fromarray((mask[..., 3] * 255).astype(np.uint8)).save(f'{out}_worn.png', compress_level=1)
    # --- lastre di travertino: modulo "a mulinello" 2:1 come nelle foto
    im = Image.new('RGB', (N, N), (92, 88, 80)); d = ImageDraw.Draw(im)
    u = .34; g = .016
    def slab(x, y, w, h):
        v = rng.normal(0, 9); warm = rng.normal(0, 4); dark = rng.random() < .16
        b = 205 + v - (38 if dark else 0)
        a, c = px((x + g, y + h - g)), px((x + w - g, y + g))
        if c[0] > a[0]: d.rectangle([a, c], fill=(int(b + warm), int(b - 6), int(b - 18 - warm)))
    y = -7.0; row = 0
    while y < 13:
        x = -12.0 - (row % 2) * u
        while x < 12.5:
            slab(x, y, 2 * u, u); slab(x + 2 * u, y, u, 2 * u); slab(x, y + u, u, 2 * u) if 0 else slab(x, y + u, 2 * u, u)
            x += 3 * u
        y += 2 * u; row += 1
    st = np.asarray(im, np.float32) * .86 * (1 - .16 * np.clip(n1 * .5 + n2 * .6, 0, 1.6))[..., None]
    Image.fromarray(np.clip(st, 0, 255).astype(np.uint8)).save(f'{out}_slabs.png', compress_level=1)
    # --- segnaletica di gara
    p = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(p)
    if race:
        s = M['start']; c = .34; ny = int((s['y'][1] - s['y'][0]) / c)
        for i in range(3):
            for j in range(ny + 1):
                y0 = s['y'][0] + j * c; y1 = min(y0 + c, s['y'][1])
                if y1 <= y0: continue
                a, b = px((s['x'] - .5 + i * c, y1)), px((s['x'] - .5 + (i + 1) * c, y0))
                d.rectangle([a, b], fill=(245, 245, 240, 240) if (i + j) % 2 else (22, 22, 24, 240))
        for k in range(5):                                                        # griglia di partenza
            gx, gy = s['x'] - 2.3 - (k // 2) * 2.7 - (k % 2) * 1.1, -9.1 if k % 2 == 0 else -11.8
            a, b = px((gx, gy + .75)), px((gx + .25, gy - .75)); d.rectangle([a, b], fill=(250, 250, 245, 245))
            for q in (.75, -.75):
                a, b = px((gx - .8, gy + q + .06)), px((gx + .2, gy + q - .06)); d.rectangle([a, b], fill=(250, 250, 245, 245))
        P = M['pit']; yl = P['y'][0]
        x = P['x'][0] - .4
        while x < P['x'][1] + .3:
            d.rectangle([px((x, yl + .07)), px((x + .55, yl - .07))], fill=(255, 178, 10, 255)); x += .95
        for i, bx in enumerate(P['boxes']):
            x0, x1, y0, y1 = bx[0] - 1.12, bx[0] + 1.12, bx[1] - 1.0, bx[1] + .95
            d.rectangle([px((x0, y1)), px((x1, y0))], outline=(255, 178, 10, 255), width=int(.12 * K))
        text(p, 'BOX', (3.5, -7.95), .55, (255, 178, 10, 255))
        text(p, 'MALTIGNANI 500', (6.6, -12.7), .72, (250, 248, 240, 245), 1.15)
        arr = [(-11.3, 2.2, 'S'), (12.0, -1.0, 'N')]
        for ax, ay, dr in arr:
            q = -1 if dr == 'S' else 1
            for o in (0, 1.1):
                yy = ay + o * q
                d.polygon([px(v) for v in [(ax - .7, yy), (ax, yy + .75 * q), (ax + .7, yy), (ax + .7, yy - .4 * q), (ax, yy + .35 * q), (ax - .7, yy - .4 * q)]], fill=(250, 248, 240, 240))
        a = np.asarray(p).copy(); a[..., 3] = (a[..., 3] * np.clip(1.02 - .12 * np.abs(n1), .5, 1)).astype(np.uint8); p = Image.fromarray(a)
        # gommate scure sulla traiettoria
        sk = Image.new('L', (N, N), 0); ds = ImageDraw.Draw(sk); pts = np.array(L['line'], float); m = len(pts)
        for t in range(26):
            off = rng.normal(0, .75); path = []
            for i in range(m * 12 + 1):
                u0 = i / 12; i1 = int(u0) % m; f = u0 - int(u0); P0, P1, P2, P3 = (pts[(i1 + z) % m] for z in (-1, 0, 1, 2))
                q = .5 * ((2 * P1) + (P2 - P0) * f + (2 * P0 - 5 * P1 + 4 * P2 - P3) * f * f + (3 * P1 - P0 - 3 * P2 + P3) * f ** 3)
                path.append(q)
            path = np.array(path); tg = np.roll(path, -1, 0) - path; tg /= np.linalg.norm(tg, axis=1)[:, None] + 1e-9
            path = path + np.c_[-tg[:, 1], tg[:, 0]] * (off + .35 * np.sin(np.linspace(0, 6.28 * rng.integers(1, 5), len(path)) + rng.random() * 6))[:, None]
            a0 = rng.integers(0, len(path)); ln = rng.integers(20, 90); seg = [tuple(px(path[(a0 + z) % len(path)])) for z in range(ln)]
            for o in (-.36, .36): ds.line([(q[0] + o * K * .7, q[1] + o * K * .7) for q in seg], fill=int(rng.integers(50, 110)), width=int(.13 * K))
        sk = sk.filter(ImageFilter.GaussianBlur(2)); sk.save(f'{out}_skid.png', compress_level=1)
    else: Image.new('L', (N, N), 0).save(f'{out}_skid.png')
    p.save(f'{out}_paint.png', compress_level=1)

if __name__ == '__main__': build(sys.argv[1], sys.argv[2] == '1', sys.argv[3])
