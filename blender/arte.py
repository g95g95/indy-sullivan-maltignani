"""Dipinge i fondali del gioco pixel per pixel (320x240, palette da sala giochi, retino) e impacchetta tutto in game/assets.js.
uso: python arte.py <cartella con auto.png casa.png jeep.png> [cartella anteprime]"""
import sys, os, json, math, base64, io, zlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, binary_dilation, binary_erosion, distance_transform_edt
from scipy.spatial import cKDTree
from track import *
SRC = sys.argv[1]; PREV = sys.argv[2] if len(sys.argv) > 2 else None; W, HH = V['w'], V['h']; FONT = json.load(open(f'{ROOT}/map/font.json')); WALL = HW + 1.0; ZW = .85
RED, YEL, BLU, GRE, WHI, BLK, INK = (224, 0, 0), (255, 236, 24), (108, 116, 240), (12, 180, 12), (255, 255, 255), (32, 32, 32), (60, 60, 60)
EARTH = [(255, 212, 176), (255, 176, 104), (255, 136, 20), (208, 112, 56)]; GRASS = [(84, 220, 20), (16, 180, 12), (8, 136, 12), (36, 100, 36)]; ASPH = [(100, 100, 100), (118, 118, 118), (136, 136, 136), (156, 156, 156)]
CROWD = [(255, 255, 255), RED, YEL, BLU, (255, 180, 140), RED, WHI, GRE, INK]
J, I = np.mgrid[0:HH, 0:W]

class Quadro:
    def __init__(s, layout, seed):
        s.r = np.random.default_rng(seed); s.name = layout; s.img = np.zeros((HH, W, 3), np.uint8); s.dep = np.full((HH, W), 99.); s.todo = []; s.lamps = []
        c = s.c = center(layout, .25); s.n = normals(c); s.tree = cKDTree(c)
        s.gx = (I + .5 - W / 2) / K + V['center'][0]; y = np.zeros((HH, W))
        for _ in range(12): y = V['center'][1] + ((HH / 2 - J - .5) / K - (gz(0, y) - V['center'][2]) * math.cos(E)) / math.sin(E)
        s.gy = y; d, i = s.tree.query(np.c_[s.gx.ravel(), y.ravel()]); s.i = i.reshape(HH, W); s.d = d.reshape(HH, W); v = np.dstack([s.gx, y]) - c[s.i]; s.side = np.sign((v * s.n[s.i]).sum(2))
        s.pit = s.inpoly(s.gx, y, pit_poly()); s.pad = s.pit | s.inpoly(s.gx, y, [(-17, PIT['top'] - 1), (-10, 6), (10, 6), (17, PIT['top'] - 1)])
    @staticmethod
    def inpoly(x, y, P):
        o = np.zeros(np.shape(x), bool)
        for (x0, y0), (x1, y1) in zip(P, P[1:] + P[:1]):
            if y0 != y1: o ^= ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
        return o
    def noise(s, sig): n = gaussian_filter(s.r.standard_normal((HH, W)), sig, mode='wrap'); return n / n.std()
    def dith(s, val, ramp, k=.8):
        """valore 0..1 -> indice nella rampa, con retino casuale"""
        i = np.clip(np.floor(val * len(ramp) + (s.r.random((HH, W)) - .5) * k), 0, len(ramp) - 1).astype(int); return np.array(ramp, np.uint8)[i]
    def put(s, x, y, col, dep=99.):
        x, y = int(x), int(y)
        if 0 <= x < W and 0 <= y < HH: s.img[y, x] = col; s.dep[y, x] = dep
    def rect(s, x0, y0, x1, y1, col, dep=99.):
        x0, y0, x1, y1 = (int(round(v)) for v in (x0, y0, x1, y1)); s.img[max(0, y0):max(0, y1), max(0, x0):max(0, x1)] = col; s.dep[max(0, y0):max(0, y1), max(0, x0):max(0, x1)] = dep
    def text(s, t, x, y, col, dep=99., out=None, sp=6):
        for pas in ((1, out), (0, col)) if out else ((0, col),):
            for q, ch in enumerate(t):
                g = FONT.get(ch); 
                if not g: continue
                for u in range(5):
                    b = int(g[u * 2:u * 2 + 2], 16)
                    for v in range(7):
                        if b >> v & 1: [s.put(x + q * sp + u + e, y + v + f, pas[1], dep) for e in ((-1, 0, 1) if pas[0] else (0,)) for f in ((-1, 0, 1) if pas[0] else (0,))]
    def stamp(s, im, x, y, dep):
        a = np.array(im.convert('RGBA')); h, w = a.shape[:2]; x, y = int(round(x)), int(round(y))
        for j, i in zip(*np.where(a[..., 3] > 127)): s.put(x + i, y + j, a[j, i, :3], dep)
    def art(s, rows, pal, x, y, dep):
        """sprite scritto a mano: x,y = pixel di appoggio (centro in basso)"""
        w = max(map(len, rows)); x, y = int(round(x - w / 2)), int(round(y - len(rows)))
        for j, r in enumerate(rows):
            for i, ch in enumerate(r):
                if ch in pal: s.put(x + i, y + j, pal[ch], dep)
    def later(s, y, f): s.todo.append((y, f))
    def away(s, x, y): return s.tree.query((x, y))[0]
    def free(s, x, y, r): return s.away(x, y) > WALL + r and not s.inpoly(x, y, [(-20 - r, PIT['line']), (-15 - r, PIT['top'] + r), (15 + r, PIT['top'] + r), (20 + r, PIT['line'])]) and not (abs(x) < 10 + r and -9 < y < 6.5 + r) and y > -20 and all(math.hypot(x - a, y - b) > c + r for a, b, c in s.busy)

    # ------------------------------------------------ terreno e pista
    def ground(s):
        a, b, w = s.noise(16), s.noise(5), s.noise(1.2); e = .42 + .15 * a + .13 * b; s.img[:] = s.dith(e, EARTH, .9)
        g = (.6 * a + .8 * s.noise(9) + .25 * w + .5 * (s.pad & ~s.pit) - .1) > .12; G = s.dith(.48 + .2 * s.noise(7), GRASS[:3], 1.0); s.img[g] = G[g]; s.grass = g
        # sterrato chiaro attorno a casa: la ghiaia vera
        k = (np.abs(s.gx) < 11 + b) & (s.gy > PIT['top'] - .5) & (s.gy < 7.5 + b * .6); s.img[k] = s.dith(.5 + .12 * w, [(255, 236, 208), (236, 212, 184), (212, 188, 164)], 1.2)[k]
    def asphalt(s):
        t = np.unwrap(np.arctan2(*(np.roll(s.c, -3, 0) - np.roll(s.c, 3, 0)).T[::-1])); tone = .5 + .42 * np.sin(t * 2 + .9) + .12 * np.sin(np.arange(len(t)) * .031); T = tone[s.i] - .22 * np.exp(-(s.d / 1.3) ** 2) + .05 * s.noise(4)
        verge = s.d < WALL; vv = .3 + .3 * np.sin(t * 1.5 + 2)[s.i] + .1 * s.noise(3); s.img[verge] = s.dith(vv, [(255, 196, 184), (255, 212, 176), (255, 176, 104), (255, 136, 20)], .9)[verge]
        s.img[s.pit] = s.dith(.32 + .06 * s.noise(5) + .22 * (s.gx < -14), ASPH, .5)[s.pit]
        road = s.road = s.d < HW; s.img[road] = s.dith(T, ASPH, .55)[road]
        x0, x1 = PIT['x']; mouth = s.pit & (np.abs(s.gx) < 18.5)                       # imbocco e uscita: niente erba tra pista e corsia
        gap = (s.d >= HW) & verge & (s.side > 0) & s.inpoly(s.gx, s.gy, [(-19.6, -13.9), (-18, -11), (18, -11), (19.6, -13.9)]); s.img[gap] = s.dith(.3 + .05 * s.noise(4), ASPH, .5)[gap]; tar = road | s.pit | gap; s.tar = tar
        edge = road & ~binary_erosion(road, np.ones((3, 3)), border_value=1); ok = edge & ~binary_dilation(gap, np.ones((3, 3))); s.img[ok] = (228, 228, 228); out = binary_dilation(ok, [[0, 1, 0], [1, 1, 1], [0, 1, 0]]) & ~road & ~s.pit & ~gap; s.img[out & (s.gy > s.c[s.i][..., 1])] = (120, 104, 96)
        y = gz(0, 0); 
        for q in range(30, len(s.c), 74):                                              # giunti dell'asfalto
            for e in np.arange(-HW + .3, HW - .3, .16): X, Y = px(*(s.c[q] + s.n[q] * e), float(gz(0, s.c[q][1] + s.n[q][1] * e))); s.put(X, Y, (76, 76, 76))
        for x in np.arange(-19.4, 19.5, .2):                                           # riga gialla dell'ingresso box
            if x < PIT['island'][0] or x > PIT['island'][1]: X, Y = px(x, -13.35); s.put(X, Y, (232, 208, 32))
        X, Y = px(4.6, M['start']['y']); X, Y = int(X), int(Y); k = s.img.copy(); s.text('INDY 500', X, Y - 6, (212, 212, 212)); q = (s.r.random((HH, W)) < .14); s.img[q] = k[q]   # scritta consumata sull'asfalto
        X, Y = px(M['start']['x'], M['start']['y'] - HW)                               # traguardo: scacchi obliqui come una volta
        for j in range(int(HW * 2 * math.sin(E) * K) - 1):
            for i in range(5): s.put(X - 4 + i + j * .42, Y - j - 1, WHI if (i + j) // 2 % 2 else BLK)
        for k in range(5):                                                             # posti in griglia
            gx, gy = s.grid(k); a, b = px(gx + 2.2, gy + 1.05)[0], px(0, gy + 1.05)[1]; c = px(0, gy - 1.05)[1]; [s.put(a, y, WHI) for y in range(int(b), int(c) + 1)]; [s.put(a - i, y, WHI) for i in range(5) for y in (int(b), int(c))]
        for k, (bx, by) in enumerate(PIT['boxes']):                                    # piazzole a parallelogramma
            X, Y = px(bx, by); col = LIV[k][1]
            for j in range(11):
                for i in range(23): s.put(X - 13 + i + (10 - j) * .5, Y - 5 + j, col)
    @staticmethod
    def grid(k): return M['start']['x'] - 3.4 - (k // 2) * 5.2 - (k % 2) * 2.2, M['start']['y'] + (1.45 if k % 2 == 0 else -1.45)

    # ------------------------------------------------ muretti
    def wallpts(s, pts, z=ZW, face=(84, 84, 84), top=(204, 204, 204)):
        for x, y in pts:
            g = float(gz(0, y)); X, Y0 = px(x, y, g); Y1 = px(x, y, g + z)[1]
            if not 0 <= X < W: continue
            def f(X=int(X), a=int(Y1), b=int(Y0), y=y):
                [s.put(X, q, face, y) for q in range(a + 1, b + 1)]; s.put(X, a, top, y); s.put(X, b + 1, (52, 52, 52), 99) if s.dep[min(HH - 1, b + 1), X] == 99 else None
            s.later(y, f)
    def walls(s):
        for sg in (1, -1):
            P = s.c + s.n * WALL * sg; P = np.concatenate([P + (np.roll(P, -1, 0) - P) * f for f in (0, .5)]); d, i = s.tree.query(P); ok = d > WALL - .12
            if sg > 0: ok &= ~((np.abs(P[:, 0]) < 19.2) & (P[:, 1] < -10.5))
            s.wallpts(P[ok]); s.curva = s.curva if sg < 0 and hasattr(s, 'curva') else None
        (a, t0), (b, t) = (-19.2, -12.2), (-15, PIT['top']); L = lambda p, q, n: np.linspace(p, q, n)
        s.wallpts(L((a, t0), (b, t), 60)); s.wallpts(L((b, t), (-b, t), 330)); s.wallpts(L((-b, t), (-a, t0), 60))
        i0, i1 = PIT['island']; y0 = PIT['line'] + .1; x0, Y0 = px(i0, y0); x1, _ = px(i1, y0)      # isola tra pista e box, con la gente sopra
        def isl():
            s.rect(x0, Y0 - 7, x1, Y0 - 3, (112, 112, 112), y0); s.rect(x0, Y0 - 3, x1, Y0, (72, 72, 72), y0); s.rect(x0, Y0 - 4, x1, Y0 - 3, (220, 220, 220), y0); s.rect(x0, Y0 - 8, x1, Y0 - 7, (220, 220, 220), y0); s.rect(x0, Y0 - 7, x0 + 1, Y0, (220, 220, 220), y0); s.rect(x1 - 1, Y0 - 7, x1, Y0, (220, 220, 220), y0)
            for x in range(int(x0) + 3, int(x1) - 3, 3):
                if s.r.random() < .8: s.person(x + s.r.integers(2), Y0 - 4, y0)
        s.later(y0, isl)
        # gomme all'esterno delle curve strette
        t = np.unwrap(np.arctan2(*(np.roll(s.c, -8, 0) - np.roll(s.c, 8, 0)).T[::-1])); k = gaussian_filter((np.roll(t, -8) - np.roll(t, 8) + np.pi) % (2 * np.pi) - np.pi, 6, mode='wrap'); 
        for sg in (1, -1):
            for q in range(0, len(s.c), 3):
                if -sg * k[q] > .52:
                    x, y = s.c[q] + s.n[q] * sg * (WALL + .55)
                    if s.away(x, y) > WALL + .3 and not (abs(x) < 20 and y < -7 and y > -14):
                        X, Y = px(x, y, float(gz(0, y))); s.later(y, lambda X=X, Y=Y, y=y: (s.rect(X - 1, Y - 4, X + 2, Y, (36, 36, 36), y), s.rect(X - 1, Y - 4, X + 2, Y - 3, (92, 92, 92), y), s.put(X, Y - 2, (72, 72, 72), y)))
    def person(s, x, y, dep, h=4):
        c = CROWD[s.r.integers(len(CROWD))]; s.put(x, y, (40, 40, 60), dep); s.put(x, y - 1, c, dep); s.put(x, y - 2, c, dep) if h > 3 else None; s.put(x, y - h + 1, [(255, 180, 140), (160, 84, 60), (255, 204, 168), (96, 48, 24)][s.r.integers(4)], dep)

    # ------------------------------------------------ vegetazione
    def tree_(s, x, y, r, h, kind='verde', shade=True):
        """chioma di fogliame a ciuffi: scuro sotto a sinistra, chiaro in alto a destra"""
        R = {'verde': [(36, 72, 36), (8, 128, 12), (16, 180, 12), (108, 240, 28)], 'olivo': [(52, 72, 60), (84, 128, 88), (128, 172, 116), (188, 220, 156)], 'cedro': [(28, 60, 36), (12, 108, 28), (52, 148, 16), (172, 204, 24)], 'autunno': [(96, 48, 24), (176, 88, 16), (232, 148, 20), (255, 212, 60)], 'tuia': [(48, 52, 20), (112, 96, 28), (156, 140, 32), (204, 192, 60)]}[kind]
        g = float(gz(0, y)); X, Y = px(x, y, g); top = px(x, y, g + h)[1]; rx = r * K; ry = (r * math.sin(E) * .8 + h * math.cos(E) * .42) * K; cy = (Y + top) / 2 - 1
        def f():
            if shade:
                for j in range(-int(rx * .5), int(rx * .5) + 1):
                    for i in range(-int(rx), int(rx * 1.5)):
                        if (i - rx * .25) ** 2 / (rx * 1.05) ** 2 + j * j / (rx * .5) ** 2 < 1 and s.r.random() < .8:
                            xx, yy = int(X + i), int(Y + j)
                            if 0 <= xx < W and 0 <= yy < HH and s.dep[yy, xx] == 99: s.img[yy, xx] = (70, 70, 70) if s.tar[yy, xx] else (60, 84, 44)
            s.rect(X - 1, cy, X + 1, Y + 1, (92, 52, 28), y); n = max(5, int(rx * ry / 5.5)); P = []
            for _ in range(n): a, q = s.r.random() * 6.28, s.r.random() ** .6; P.append((q * math.cos(a) * rx * .82, q * math.sin(a) * ry * .82))
            for i, j in sorted(P, key=lambda p: p[1] - s.r.random() * 3):               # ogni ciuffo e' una pallina con la sua ombra
                q = s.r.uniform(1.6, 2.7) if rx > 5 else 1.7; hi = -j / ry * .5 + i / rx * .3
                for dj in range(-3, 4):
                    for di in range(-3, 4):
                        e = math.hypot(di, dj * 1.15)
                        if e > q + s.r.random() * .7: continue
                        l = (di * .5 - dj * .8) / q + hi + s.r.normal(.16, .24); s.put(X + i + di, cy + j + dj, R[0 if l < -.45 else 1 if l < .28 else 2 if l < 1.0 else 3], y)
        s.later(y, f)
    def conifer(s, x, y, r, h):
        """il cedro grande di fianco alla tettoia: palchi orizzontali"""
        g = float(gz(0, y)); X, Y = px(x, y, g); H_ = h * math.cos(E) * K + r * 2
        def f():
            for i in range(-int(r * K), int(r * K * 1.6)):
                for j in range(-5, 6):
                    if (i - 5) ** 2 / (r * K * 1.2) ** 2 + j * j / 26 < 1 and s.r.random() < .75 and 0 <= int(X + i) < W and 0 <= int(Y + j) < HH and s.dep[int(Y + j), int(X + i)] == 99: s.img[int(Y + j), int(X + i)] = (56, 72, 44)
            s.rect(X - 1, Y - H_ * .5, X + 1, Y + 1, (92, 52, 28), y); T = 8
            for t in range(T):
                q = t / (T - 1); yy = Y - H_ * (.2 + .8 * q); w = r * K * (1 - q) ** .8 + 1.5
                for i in range(-int(w), int(w) + 1):
                    d = abs(i) / w; dr = int(3.2 * d * d + s.r.random() * 1.6)
                    for j in range(-1, 4 if d < .8 else 2):
                        if s.r.random() < .9: s.put(X + i, yy + dr + j, [(196, 212, 28), (72, 164, 16), (12, 112, 28), (28, 60, 36)][min(3, max(0, j + 1 - (i > 0) * (s.r.random() < .5)))], y)
        s.later(y, f)
    def mulberry(s, x, y):
        """il gelso spoglio davanti a casa"""
        X, Y = px(x, y, float(gz(0, y)))
        def f():
            br, lt, dk = (120, 72, 44), (188, 132, 92), (72, 44, 32); s.rect(X - 2, Y - 10, X + 2, Y, br, y); s.rect(X + 1, Y - 10, X + 2, Y, lt, y); s.rect(X - 2, Y - 9, X - 1, Y, dk, y)
            def go(a, b, an, L, d):
                for _ in range(int(L)): an += s.r.normal(0, .13); a += math.cos(an); b -= math.sin(an) * .8; s.put(a, b, lt if s.r.random() < .35 else br, y); d < 1 and s.put(a + 1, b, dk, y)
                if d < 3: [go(a, b, an + e + s.r.normal(0, .15), L * .72, d + 1) for e in ((-.6, .55) if d else (-.75, 0, .75))]
                elif s.r.random() < .7: s.put(a, b, (176, 200, 40), y)
            for a in (.5, 1.05, 1.6, 2.15, 2.7): go(X, Y - 9, a, 7, 0)
        s.later(y, f)
    def forest(s):
        """riempie i vuoti: boschetti fitti con rumore, siepe d'alloro a est, ulivi"""
        n = s.noise(13); k = 0
        for _ in range(5000):
            x, y = s.r.uniform(-33, 33), s.r.uniform(-19.5, 33); r = s.r.uniform(.8, 1.9); h = r * s.r.uniform(1.6, 2.3); X, Y = px(x, y, float(gz(0, y))); j, i = int(np.clip(Y, 0, HH - 1)), int(np.clip(X, 0, W - 1))
            if n[j, i] < -.55 or not s.free(x, y, r + .3): continue
            if s.away(x, y - 0) < WALL + r + h * .75 and s.c[s.tree.query((x, y))[1]][1] > y: h *= .55; r *= .8   # davanti alla pista solo cespugli bassi
            s.tree_(x, y, r, h, 'olivo' if s.r.random() < .14 else 'autunno' if s.r.random() < .07 else 'verde'); s.busy.append((x, y, r * .7)); k += 1
            if k > 150: break
        for _ in range(1500):                                                          # cespugli e ciuffi sparsi
            x, y = s.r.uniform(-32, 32), s.r.uniform(-19.5, 31)
            if s.free(x, y, .3):
                X, Y = px(x, y, float(gz(0, y))); R = GRASS
                for _ in range(s.r.integers(2, 7)): i, j = s.r.integers(-2, 3), s.r.integers(-1, 2); xx, yy = int(X + i), int(Y + j); 0 <= xx < W and 0 <= yy < HH and s.dep[yy, xx] == 99 and s.img.__setitem__((yy, xx), R[s.r.integers(3)])

    # ------------------------------------------------ cose
    CARS = [((224, 0, 0), (140, 0, 0)), ((236, 236, 236), (150, 150, 150)), ((108, 116, 240), (60, 64, 160)), ((84, 220, 20), (8, 128, 12)), ((236, 208, 32), (160, 128, 16)), ((72, 72, 72), (32, 32, 32))]
    def parking(s, x0, x1, y0, y1, prob=.9):
        s.busy += [(x, y, 1.7) for x in np.arange(x0 + 1, x1, 2) for y in np.arange(y0 + 1, y1, 2) if s.free(x, y, .6)]; m = (s.gx > x0 - .5) & (s.gx < x1 + .5) & (s.gy > y0 - .5) & (s.gy < y1 + .8) & (s.d > WALL + .8) & ~s.pad; s.img[m] = s.dith(.3 + .1 * s.noise(2), EARTH[:3], 1)[m]
        for r, y in enumerate(np.arange(y0, y1, 1.62)):
            for x in np.arange(x0 + (r % 2) * 1.1, x1, 2.35):
                if s.r.random() < prob and s.away(x, y) > WALL + 1.6:
                    c, d = s.CARS[s.r.integers(6)]; X, Y = px(x, y, float(gz(0, y))); s.later(y, lambda X=X, Y=Y, c=c, d=d, y=y: s.art(['..ccc....', '.cwwdcc..', '.dcccccc.', 'sddddddds', '.sks.sks.'], {'c': c, 'd': d, 'w': (190, 200, 255) if c[0] < 100 or c[2] < 60 else (60, 64, 120), 'k': (24, 24, 24), 's': (72, 60, 52)}, X, Y + 1, y))
    def stand(s, x, y, w, rows=7):
        """tribuna piena"""
        X, Y = px(x, y, float(gz(0, y))); s.busy += [(q, y + 1, 1.6) for q in np.arange(x, x + w / K, 1.5)]
        def f():
            s.rect(X, Y - rows - 3, X + w, Y, (8, 104, 8), y); s.rect(X, Y - rows - 3, X + w, Y - rows - 2, (84, 220, 20), y); [s.rect(q, Y - 2, q + 1, Y, (24, 48, 24), y) for q in range(int(X) + 1, int(X + w), 3)]
            for j in range(rows):
                for i in range(1, w - 1): s.put(X + i, Y - rows - 2 + j, CROWD[s.r.integers(len(CROWD))] if s.r.random() < .88 else (8, 104, 8), y)
        s.later(y, f)
    def tent(s, x, y, a=RED):
        X, Y = px(x, y, float(gz(0, y))); s.busy.append((x, y, 1.9))
        def f():
            s.rect(X - 8, Y - 5, X + 9, Y, (120, 40, 24), y); s.rect(X - 8, Y - 2, X + 9, Y, WHI, y); [s.rect(q, Y - 2, q + 2, Y, a, y) for q in range(int(X) - 8, int(X) + 9, 4)]; s.rect(X - 7, Y - 5, X + 8, Y - 2, BLK, y); [s.person(X - 5 + q * 4, Y - 2, y, 3) for q in range(3)]
            for j in range(8):
                for i in range(-9 + max(0, 3 - j), 10 - max(0, 3 - j)): s.put(X + i, Y - 12 + j, a if (i + j // 2) // 2 % 2 else WHI, y)
            [s.put(X + i, Y - 4, a if i // 2 % 2 else WHI, y) for i in range(-9, 10)]
        s.later(y, f); s.gente(x, y - 1.6, 9, 2.6, 1)
    def gente(s, x, y, n, dx, dy):
        for _ in range(n):
            a, b = x + s.r.uniform(-dx, dx), y + s.r.uniform(-dy, dy)
            if s.away(a, b) > WALL + .5: X, Y = px(a, b, float(gz(0, b))); s.later(b, lambda X=X, Y=Y, b=b: s.person(X, Y, b))
    def box3(s, x, y, w, h, d, c, dep=None, wheels=False):
        """scatola vista da sud: fronte w x h pixel, tetto alto d"""
        X, Y = px(x, y, float(gz(0, y))); dep = y if dep is None else dep; hi = tuple(min(255, int(v * 1.0 + 50)) for v in c); lo = tuple(int(v * .66) for v in c)
        def f():
            s.rect(X + 1, Y - 1, X + w + 2, Y + 1, (64, 60, 56), 99); s.rect(X, Y - h, X + w, Y, c, dep); s.rect(X, Y - h - d, X + w, Y - h, hi, dep); s.rect(X, Y - h, X + 1, Y, lo, dep); s.rect(X, Y - 1, X + w, Y, lo, dep); wheels and [s.rect(X + q, Y - 1, X + q + 2, Y + 1, (24, 24, 24), dep) for q in (1, w - 4, w - 7)]
        s.later(y, f)
    def truck(s, x, y, c):
        s.busy.append((x + 2, y, 2)); s.box3(x, y, 17, 7, 5, c, wheels=True); s.box3(x + 3.5, y - .05, 5, 6, 3, tuple(int(v * .8) for v in c)); X, Y = px(x + 3.5, y, float(gz(0, y))); s.later(y - .1, lambda: s.rect(X + 1, Y - 5, X + 5, Y - 3, (60, 64, 120), y))
    def tower(s, x, y, col):
        """torretta dei commissari, con lo sbandieratore"""
        X, Y = px(x, y, float(gz(0, y))); g = (8, 128, 12); s.busy.append((x, y, 1))
        def f():
            for q in (-4, 0, 3): s.rect(X + q, Y - 11, X + q + 1, Y, g, y)
            [s.put(X - 4 + i, Y - 9 + i, (84, 220, 20), y) for i in range(8)]; s.rect(X - 5, Y - 13, X + 5, Y - 11, (232, 156, 84), y); s.rect(X - 5, Y - 11, X + 5, Y - 10, (140, 72, 36), y); s.rect(X - 1, Y - 17, X + 2, Y - 13, BLU, y); s.rect(X - 1, Y - 18, X + 2, Y - 16, RED, y); s.put(X, Y - 17, (255, 180, 140), y)
            for j in range(4):
                for i in range(5): s.put(X + 3 + i, Y - 21 + j, col[(i // 2 + j // 2) % 2], y)
            s.rect(X + 2, Y - 21, X + 3, Y - 14, INK, y)
        s.later(y, f)
    def sign(s, i, t, col, z0=2.1):
        """insegna a ponte: le auto ci passano sotto"""
        c = s.c[i % len(s.c)]; w = max(len(t) * 6 + 7, int((2 * WALL + 1.6) * K)); y = c[1]; g = float(gz(0, y)); X, Y = px(c[0], y, g); X = int(X - w / 2); a = int(px(0, y, g + z0)[1]); hi, lo = tuple(min(255, int(v * .8 + 60)) for v in col), tuple(int(v * .6) for v in col); s.busy.append((c[0] - WALL, y, 1.5)); s.busy.append((c[0] + WALL, y, 1.5))
        for j in range(5):                                                              # ombra sull'asfalto
            for q in range(w): yy, xx = int(Y + 1 + j), X + q; 0 <= xx < W and 0 <= yy < HH and s.tar[yy, xx] and s.img.__setitem__((yy, xx), (76, 76, 76))
        def f():
            for q in (0, w - 3): s.rect(X + q, a, X + q + 3, Y + 1, (112, 112, 112), y); s.rect(X + q, a, X + q + 1, Y + 1, (204, 204, 204), y)
            s.rect(X - 1, a - 14, X + w + 1, a - 10, lo, y); [s.put(X + q + j, a - 14 + j, hi, y) for q in range(2, w, 8) for j in range(4)]; s.rect(X - 1, a - 10, X + w + 1, a + 1, col, y); s.rect(X - 1, a - 10, X + w + 1, a - 9, hi, y); s.rect(X - 1, a, X + w + 1, a + 1, lo, y); s.text(t, X + (w - len(t) * 6 + 1) // 2, a - 8, (236, 236, 236), y, tuple(int(v * .35) for v in col))
        s.later(y, f)
    def board(s):
        """torre segnaposizioni: le cifre le scrive il gioco"""
        x, y = M['tower']; X, Y = (int(v) for v in px(x, y))
        def f():
            s.rect(X - 14, Y - 21, X + 15, Y, BLK, y); s.rect(X - 14, Y - 24, X + 15, Y - 21, (176, 60, 48), y); s.rect(X - 6, Y - 66, X + 7, Y - 21, BLK, y); s.rect(X - 6, Y - 69, X + 7, Y - 66, (176, 60, 48), y); s.rect(X - 6, Y - 66, X - 5, Y - 21, INK, y); s.rect(X - 14, Y - 21, X - 13, Y, INK, y); s.rect(X + 14, Y - 21, X + 15, Y, (12, 12, 12), y)
        s.later(y, f); s.busy.append((x, y + 1, 3.4)); return [X, Y]
    def house(s):
        h, dy = M['house'], M['house']['dy']; X, Y = px(0, dy, 3); s.later(H_Y, lambda: s.stamp(Image.open(f'{SRC}/casa.png'), X - 64, Y - 56, H_Y)); by = px(0, h['y'][0] - 1.5 + dy, h['floor1_z'])[1]
        def f(): 
            for q in range(-39, 10, 3): s.r.random() < .75 and (s.put(X + q, by - 4, CROWD[s.r.integers(8)], H_Y), s.put(X + q, by - 5, (255, 180, 140), H_Y))
        s.later(H_Y - .01, f)
        # tettoia con la jeep
        x0, x1, y0, y1 = M['props']['carport']; a, b = px(x0, y0)[0], px(x1, y0)[0]; jx, jy = px((x0 + x1) / 2 + .4, y0 + 1.3)
        s.busy.append(((x0 + x1) / 2, (y0 + y1) / 2, 3.2)); s.later(y0 + .6, lambda: s.stamp(Image.open(f'{SRC}/jeep.png'), jx - 16, jy - 15, y0)); g = (112, 112, 104)
        def tet():
            t0 = px(0, y0 + 1.6, 3.0)[1]; t1 = px(0, y1, 3.4)[1]; [s.rect(q, t0, q + 1, px(0, y0)[1], g, y0) for q in (a, b)]
            for j in range(int(t1), int(t0)): s.rect(a - 1, j, b + 2, j + 1, [(148, 180, 132), (120, 152, 108)][(j - int(t1)) // 2 % 2], y0)
            s.rect(a - 1, t0, b + 2, t0 + 1, (72, 96, 64), y0)
        s.later(y0 + .5, tet); X2, Y2 = px(8.3, -4.1); s.later(-4.1, lambda: s.art(['..rrr..', '.rrrrr.', 'rrrrrrr', '.dddkd.', '.dddkd.'], {'r': (255, 60, 40), 'd': (140, 0, 0), 'k': BLK}, X2, Y2, -4.1))   # cuccia
        X3, Y3 = px(-8.7, -3.8); s.later(-3.8, lambda: s.art(['w.w...', 'www..w', 'wwwwww', '.w..w.'], {'w': WHI}, X3, Y3, -3.8))                       # il gatto bianco
    def finish(s, y=None):
        for y, f in sorted(s.todo, key=lambda t: -t[0]): f()
        s.todo = []
H_Y = -4.35
LIV = [((140, 0, 0), (224, 0, 0), (255, 72, 40)), ((176, 124, 0), (240, 208, 16), (255, 252, 120)), ((44, 52, 160), (92, 104, 240), (160, 172, 255)), ((0, 92, 8), (12, 172, 12), (112, 244, 40)), ((136, 136, 136), (208, 208, 208), (255, 255, 255))]
SEC = [(255, 255, 255), (32, 32, 32), (255, 255, 255), (255, 236, 24), (255, 96, 0)]

CONF = {
 'casa': dict(seed=5, park=[(-29, -12, 21.5, 31), (14, 30, 21.5, 31)], stand=[(-9, 19.6, 92, 8)], tent=[(-10.6, 24), (11.8, 24.4)], tw=[(-30.4, 13), (30.4, 14), (18.4, 2.5)], truck=[(12.5, 5.2), (13.5, 8.2), (-19.8, 5.6), (-18.8, 8.6)], sign=[(90, 'CEDRO', BLU), (270, 'ALLORO', (0, 128, 12))], gelso=(4, 27.5)),
 'gelso': dict(seed=9, park=[(-7.5, 1.5, 22.5, 31), (-31, -29, 0, 5)], stand=[(-5.6, 19.2, 58, 6)], tent=[(9.4, 27.8), (-26.6, .6)], tw=[(-6.9, 19.6), (14.4, 2.6), (-30.8, 14), (26.6, 5.4)], truck=[(11.6, 6.6), (12.4, 9.6), (-17.2, 8.4)], sign=[(90, 'TRAVERTINO', RED), (270, 'GELSO', BLU)], gelso=(5.4, 22.8)),
 'cancello': dict(seed=14, park=[(-31, -17.4, 19.6, 31), (-9, 5, 17.8, 20.4)], stand=[(6, 18.2, 58, 7)], tent=[(21.2, 14.6), (-8.4, 12.4)], tw=[(-9.4, 19.8), (14, 4.6), (25.4, 3.4), (-20, 2.4)], truck=[(12, 9.4), (-19, 7.4), (4, 11.6)], sign=[(90, 'GHIAIA', (176, 88, 16)), (270, 'CANCELLO', (0, 128, 12))], gelso=(3.2, 14.6)),
}
def paint(l):
    C = CONF[l]; s = Quadro(l, C['seed']); s.busy = []; s.ground(); s.asphalt(); s.walls(); info = s.board(); s.house()
    ang = np.degrees(np.arctan2(*(np.roll(s.c, -4, 0) - np.roll(s.c, 4, 0)).T[::-1])) % 360
    for a, t, col in C['sign']:                                                        # dove la pista corre piu' verticale
        d = np.abs((ang - a + 180) % 360 - 180) + 1.2 * np.abs(s.c[:, 1] - 3); m = len(t) * 3 + 4; d[np.abs(px(s.c[:, 0], 0)[0] - W / 2) > W / 2 - max(m, 26)] += 40; s.sign(int(d.argmin()), t, col)
    s.mulberry(*C['gelso']); s.busy.append((*C['gelso'], 2)); T = (17.6, -4.2) if s.free(17.6, -4.2, .8) else (12.6, 2.6); s.conifer(*T, 1.8, 7); s.busy.append((*T, 2))
    for q in C['tent']: s.tent(*q)
    for i, q in enumerate(C['tw']): s.free(*q, .3) and s.tower(*q, [(YEL, YEL), (WHI, BLK), (GRE, GRE), (RED, WHI)][i % 4])
    for i, q in enumerate(C['truck']): s.free(q[0], q[1], .9) and s.free(q[0] + 4, q[1], .7) and s.truck(*q, [(196, 0, 0), (88, 96, 216), (224, 192, 24), (12, 156, 12)][i % 4])
    for q in C['stand']: s.stand(*q)
    for q in C['park']: s.parking(*q)
    s.gente(-14, 4, 16, 4, 5); s.gente(13, 3, 14, 3, 5); s.gente(0, 8, 14, 9, 1.4); s.gente(-9.6, -3.4, 6, 1.2, .5); s.forest()
    # pubblico sotto il rettilineo e cabina dello starter
    for x in range(2, W, 2):
        for j in (0, 1): s.later(-21.4 - j, lambda x=x, j=j: s.r.random() < .8 and s.person(x + j, 211 + j * 3, -21.4 - j))
    s.later(-21.2, lambda: (s.rect(0, 208, W, 209, (8, 104, 8), -21.2), [s.rect(x, 208, x + 1, 214, (8, 104, 8), -21.2) for x in range(0, W, 16)]))
    X = int(px(M['start']['x'], 0)[0]) + 16; s.later(-21.9, lambda: (s.rect(X - 8, 200, X + 9, 212, (204, 204, 204), -20.9), s.rect(X - 8, 200, X + 9, 201, WHI, -20.9), s.rect(X - 5, 202, X + 6, 208, INK, -20.9), s.rect(X - 1, 203, X + 2, 208, BLU, -20.9), s.rect(X - 1, 197, X + 2, 200, RED, -20.9), s.put(X, 200, (255, 180, 140), -20.9)))
    s.finish(); return s, info

def mood(img, lit, when):
    """stessa scena, altra luce: si rimappa la palette, come si faceva allora"""
    a = img.astype(float) / 255
    if when == 'tramonto': a = a * [1.0, .74, .62] + [.05, .0, .1] * (1 - a)
    if when == 'notte': l = a @ [.3, .5, .2]; b = a * [.30, .38, .62] + l[..., None] * [.02, .04, .16]; w = a * [1.0, .97, .86]; k = lit > .5 + (np.random.default_rng(3).random(lit.shape) - .5) * .5; a = np.where(k[..., None], w, b)
    a = np.clip(a * 255, 0, 255); return (np.round(a / 12) * 12).clip(0, 255).astype(np.uint8)
def b64(im): f = io.BytesIO(); im.save(f, 'PNG', optimize=True); return base64.b64encode(f.getvalue()).decode()

if __name__ == '__main__':
    A = {'map': M, 'font': {k: v for k, v in FONT.items() if len(k) == 1}, 'bg': {}, 'dep': {}, 'cars': [], 'liv': LIV}
    au = np.array(Image.open(f'{SRC}/auto.png'))
    for i in range(5):                                                                # livree: si colora una sola auto cinque volte
        o = np.zeros_like(au); p, t = np.round(au[..., 0] / 40).astype(int), np.minimum(2, np.round(au[..., 1] / 100)).astype(int); s2 = SEC[i]; tab = {1: LIV[i], 2: (tuple(int(v * .7) for v in s2), s2, s2), 3: ((16, 16, 16), (36, 36, 36), (92, 92, 92)), 4: (s2, s2, WHI), 5: ((64, 64, 64),) * 3}
        for k, c in tab.items():
            for q in range(3): o[(p == k) & (t == q) & (au[..., 3] > 0)] = (*c[q], 255)
        A['cars'].append(b64(Image.fromarray(o)))
    R = [('casa', 'giorno'), ('gelso', 'giorno'), ('cancello', 'tramonto'), ('gelso', 'notte')]
    for l in dict.fromkeys(a for a, _ in R):
        s, info = paint(l); A['dep'][l] = b64(Image.fromarray(np.where(s.dep > 90, 255, np.clip((s.dep + 25) * 4, 0, 254)).astype(np.uint8))); A['tower'] = info
        lit = np.clip(1.5 - (s.d - WALL) / 1.6, 0, 1) + s.pit; lit = np.maximum(lit, np.clip(1.9 - np.hypot(s.gx / 9.5, (s.gy + 3) / 5), 0, 1)); lit[s.dep == H_Y] = 1
        for a, w in R:
            if a != l: continue
            im = Image.fromarray(mood(s.img, lit, w)); k = f'{l}_{w}'; q = im.quantize(255, dither=0) if len(im.getcolors(99999)) > 255 else im.convert('P', palette=Image.ADAPTIVE, colors=255); A['bg'][k] = b64(q)
            if PREV: im.resize((W * 4, HH * 4), 0).save(f'{PREV}/{k}.png')
    js = 'window.ART=' + json.dumps(A, separators=(',', ':')) + ';\n'; open(f'{ROOT}/game/assets.js', 'w').write(js); print('assets.js', len(js) // 1024, 'KB')
