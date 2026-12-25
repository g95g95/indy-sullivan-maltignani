"""Geometria condivisa: mezzeria, bordi, corsia box. Stessa spline usata dal gioco (game/sim.js)."""
import json, math, os
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M = json.load(open(f'{ROOT}/map/map.json')); HW = M['half_width']; G = M['ground']; V = M['view']; PIT = M['pit']
E = math.radians(V['elev_deg']); K = V['w'] / V['width_m']

def gz(x, y):
    t = np.clip((np.asarray(y, float) - G['y_low']) / (G['y_high'] - G['y_low']), 0, 1); return G['z_top'] * t * t * (3 - 2 * t)

def px(x, y, z=0):
    c = V['center']; return V['w'] / 2 + (x - c[0]) * K, V['h'] / 2 - ((y - c[1]) * math.sin(E) + (z - c[2]) * math.cos(E)) * K

def center(layout, step=.5):
    p = np.array(M['layouts'][layout]['line'], float); n = len(p); f = np.linspace(0, 1, 40, endpoint=False)[:, None]; out = []
    for i in range(n):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]; out.append(.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3))
    q = np.concatenate(out); s = np.r_[0, np.cumsum(np.linalg.norm(np.roll(q, -1, 0) - q, axis=1))]; k = int(s[-1] / step); t = np.linspace(0, s[-1], k, endpoint=False); q = np.r_[q, q[:1]]
    return np.c_[np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1])]

def normals(c):
    t = np.roll(c, -1, 0) - np.roll(c, 1, 0); t /= np.linalg.norm(t, axis=1)[:, None]; return np.c_[-t[:, 1], t[:, 0]]   # verso sinistra = interno

def dist(c, x, y): return np.sqrt(((c[:, 0] - x) ** 2 + (c[:, 1] - y) ** 2).min())

def pit_poly(): x0, x1 = PIT['x']; return [(x0, PIT['line'] - .4), (x0 + 5, PIT['top']), (x1 - 5, PIT['top']), (x1, PIT['line'] - .4)]
