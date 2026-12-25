"""Ricostruzione della casa e del suo anello.
uso: python scene.py <corto|giardino> <giorno|tramonto|notte> <gara 0|1> <cartella texture> <output senza estensione> [larghezza] [campioni] [thread] [bg|mask|shade|foto:<n>]"""
import sys, os, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
from mathutils import Vector
import kit
from kit import *

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M = json.load(open(f'{ROOT}/map/map.json')); G, H, P = M['ground'], M['house'], M['props']

def gz(x, y):
    t = np.clip((np.asarray(y, float) - G['y_low']) / (G['y_high'] - G['y_low']), 0, 1); return G['z_top'] * t * t * (3 - 2 * t)

# ================================================================= terreno
def ground(tex, race):
    n = 260; xs, ys = np.linspace(-32, 32, n), np.linspace(-24, 40, n); X, Y = np.meshgrid(xs, ys); Z = gz(X, Y)
    v = np.c_[X.ravel(), Y.ravel(), Z.ravel()]; i = np.arange((n - 1) * n).reshape(n - 1, n)[:, :-1].ravel(); f = np.c_[i, i + 1, i + n + 1, i + n]
    uv = np.c_[(v[:, 0] + 32) / 64, (v[:, 1] + 24) / 64][f.ravel()]
    def build(t, b):
        N, L = t.nodes, t.links; tc = N.new('ShaderNodeTexCoord').outputs['Object']; uvn = N.new('ShaderNodeUVMap').outputs[0]
        def img(p, data=True):
            q = N.new('ShaderNodeTexImage'); q.image = bpy.data.images.load(f'{tex}_{p}.png'); q.interpolation = 'Cubic'
            if data: q.image.colorspace_settings.name = 'Non-Color'
            L.new(uvn, q.inputs[0]); return q
        def noise(sc, det=5):
            q = N.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = sc; q.inputs['Detail'].default_value = det; L.new(tc, q.inputs['Vector']); return q.outputs[0]
        def mix(fac, a, c, mode='MIX'):
            q = N.new('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = mode
            for s, k in ((0, fac), (6, a), (7, c)):
                if isinstance(k, (int, float)): q.inputs[s].default_value = k
                elif isinstance(k, tuple): q.inputs[s].default_value = (*k, 1)
                else: L.new(k, q.inputs[s])
            return q.outputs[2]
        sep = N.new('ShaderNodeSeparateColor'); L.new(img('mask').outputs[0], sep.inputs[0]); mk = sep.outputs
        # prato (verde invernale con muschio e terra)
        grass = mix(ramp(t, [(.42, (0, 0, 0)), (.66, (1, 1, 1))], noise(.55, 8)), hexc('#5a7a2f'), hexc('#7d8a3c'))
        grass = mix(ramp(t, [(.35, (0, 0, 0)), (.75, (.8, .8, .8))], noise(11, 6)), grass, hexc('#3f5f22'))
        grass = mix(ramp(t, [(.6, (0, 0, 0)), (.74, (.65, .65, .65))], noise(1.7, 7)), grass, hexc('#8a7a55'))
        # ghiaia chiara
        vo = N.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 13; L.new(tc, vo.inputs['Vector'])
        sv = N.new('ShaderNodeSeparateColor'); L.new(vo.outputs['Color'], sv.inputs[0])
        gr = ramp(t, [(0, hexc('#8d8474')), (.5, hexc('#aea491')), (1, hexc('#cbc2b0'))], sv.outputs[0])
        gr = mix(ramp(t, [(.4, (0, 0, 0)), (.72, (.55, .55, .55))], noise(.8, 7)), gr, hexc('#857861'))
        c = mix(mk[0], grass, gr)
        c = mix(mix(1.0, img('worn').outputs[0], ramp(t, [(.3, (.55,) * 3), (.7, (1,) * 3)], noise(3, 7)), 'MULTIPLY'), c, mix(noise(5), hexc('#8f7650'), hexc('#b39a70')))
        c = mix(mk[1], c, img('slabs', False).outputs[0])
        c = mix(mk[2], c, mix(noise(30), hexc('#4c4c4e'), hexc('#5d5d5e')))
        c = mix(mix(1.0, img('skid').outputs[0], (.62,) * 3, 'MULTIPLY'), c, hexc('#3a3632'))
        p = img('paint', False); c = mix(p.outputs[1], c, p.outputs[0]); L.new(c, b.inputs['Base Color'])
        bu = N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = .5; bu.inputs['Distance'].default_value = .03; L.new(mix(mk[0], noise(24), vo.outputs[0]), bu.inputs['Height']); L.new(bu.outputs[0], b.inputs['Normal'])
        b.inputs['Roughness'].default_value = .9; b.inputs['Specular IOR Level'].default_value = .25
    g = mesh('terreno', v, f, mat('terreno', build=build), uv, smooth=True, fg=False); return g

# ================================================================= casa
def house():
    x0, x1 = H['x']; y0, y1 = H['y']; z1, ze, ov = H['floor1_z'], H['eave_z'], H['overhang']
    stucco = noisemat('stucco', '#7d7872', '#97918a', 30, bump=.5); green = noisemat('verde', '#4f6428', '#64793a', 12); yellow = brickmat('cortina'); yst = brickmat('cortinaN', True)
    brown, dark, white = mat('marrone', hexc('#5b3a26'), .5), mat('vetro', hexc('#1d2428'), .15), mat('bianco', hexc('#e9e4d8'), .6); conc = noisemat('cls', '#8a8277', '#a39a8c', 6); trav = mat('trav', hexc('#d8cdb8'), .6)
    warm = mat('luce', hexc('#ffc46b'), emit=WARM) if WARM else dark
    box(x0 + .45, x1 - .45, y0 + .3, y1 - .4, -.4, z1, stucco)                    # piano terra arretrato
    box(x0, x1, y0, y1, z1 - .02, z1 + .32, green); box(x0, x1, y0, y1 - .02, z1 + .32, ze - .5, yellow); box(x0 + .01, x1 - .01, y1 - .1, y1, z1 + .32, ze - .5, yst); box(x0, x1, y0, y1, ze - .5, ze, green)
    # --- tetto a padiglione con coppi
    a, b, c, d = x0 - ov, x1 + ov, y0 - ov, y1 + ov; box(a, b, c, d, ze, ze + .14, conc); gut = mat('gronda', hexc('#3b2a22'), .4)
    for q in ([(a, c), (b, c)], [(b, c), (b, d)], [(b, d), (a, d)], [(a, d), (a, c)]): tube([(*q[0], ze + .12), (*q[1], ze + .12)], .075, gut)
    rh = 1.55; hy = (d - c) / 2; cy = (c + d) / 2; r0, r1 = a + hy, b - hy; zt = ze + .16; under = mat('sottocoppo', hexc('#6e3a24'), .9)
    mesh('tetto', [(a, c, zt), (b, c, zt), (b, d, zt), (a, d, zt), (r0, cy, zt + rh), (r1, cy, zt + rh)], [[0, 1, 5, 4], [1, 2, 5], [2, 3, 4, 5], [3, 0, 4]], under)
    w, ln = .21, .40; ang = np.linspace(0, math.pi, 6); V = []; sl = math.hypot(hy, rh)
    def slope(org, u, v, width, top):                                             # u lungo la gronda, v su per la falda
        n = np.cross(u, v)
        for j in range(int(sl / (ln * .82)) + 1):
            s = j * ln * .82; f = s / sl; lo, hi = f * hy, width - f * hy
            for i in range(int(width / w) + 1):
                q = (i + .5) * w
                if q < lo - .05 or q > hi + .05 or s + ln > sl + .1: continue
                o = np.array(org) + u * q + v * s; ring = []
                for k, rr in ((0, w * .56), (ln, w * .44)):
                    ring.append(o + v * k + u * (np.cos(ang) * rr)[:, None] + n * (np.sin(ang) * rr * .8 + (.045 if k == 0 else .02))[:, None])
                V.append(np.concatenate(ring))
    def nv(p): p = np.array(p, float); return p / np.linalg.norm(p)
    slope((a, c, zt), nv((1, 0, 0)), nv((0, hy, rh)), b - a, 0); slope((b, d, zt), nv((-1, 0, 0)), nv((0, -hy, rh)), b - a, 0)
    slope((b, c, zt), nv((0, 1, 0)), nv((-hy, 0, rh)), d - c, 0); slope((a, d, zt), nv((0, -1, 0)), nv((hy, 0, rh)), d - c, 0)
    k = len(V); V = np.concatenate(V); i = np.arange(5); q = np.c_[i, i + 1, i + 7, i + 6]; F = (np.arange(k)[:, None, None] * 12 + q[None]).reshape(-1, 4)
    mesh('coppi', V, F, leafmat('coppi', ['#8f4a2c', '#b4633a', '#c97a4b', '#a5583a', '#d1916a', '#7f4a35'], .85), smooth=True)
    ridge = mat('colmo', hexc('#a8603c'), .85); e = zt + .06
    for p, q in (((a, c), (r0, cy)), ((a, d), (r0, cy)), ((b, c), (r1, cy)), ((b, d), (r1, cy))): tube([(*p, e), (*q, e + rh)], .11, ridge)
    tube([(r0, cy, e + rh), (r1, cy, e + rh)], .13, ridge)
    # camino, antenna, parabola
    box(3.0, 3.7, .8, 1.4, ze + .8, ze + 2.2, yellow); box(2.9, 3.8, .7, 1.5, ze + 2.2, ze + 2.32, conc); [box(3.05 + i * .3, 3.2 + i * .3, .85, 1.35, ze + 2.32, ze + 2.5, ridge) for i in (0, 1)]
    st = mat('acciaio', hexc('#b9bcc0'), .3, .8); tube([(-3.4, .5, ze + 1), (-3.4, .5, ze + 3.1)], .03, st)
    for i in range(6): tube([(-3.4 - .45 + i * .16, .15 + .03 * i, ze + 3 - .0 * i), (-3.4 - .45 + i * .16, .85 - .03 * i, ze + 3)], .012, st, 4)
    tube([(-3.95, .5, ze + 3), (-2.8, .5, ze + 3)], .016, st, 4); ball((4.6, 2.2, ze + 1.35), .42, white, scale=(1, .35, 1)); tube([(4.6, 2.35, ze + .7), (4.6, 2.35, ze + 1.4)], .03, st)
    # --- finestre
    def win(cx, face, wd=1.05, z=3.75, h=1.35, lit=False):
        for m, g, o in ((trav, .08, .03), (brown if not lit else warm, 0, .06)):
            if face in 'SN': y = y0 if face == 'S' else y1; s = -1 if face == 'S' else 1; box(cx - wd / 2 - g, cx + wd / 2 + g, min(y, y + s * o), max(y, y + s * o), z - g, z + h, m)
            else: x = x0 if face == 'W' else x1; s = -1 if face == 'W' else 1; box(min(x, x + s * o), max(x, x + s * o), cx - wd / 2 - g, cx + wd / 2 + g, z - g, z + h, m)
        for i in range(12):
            zz = z + .05 + i * h / 12
            if lit: break
            if face in 'SN': y = (y0 - .07) if face == 'S' else y1 + .05; box(cx - wd / 2, cx + wd / 2, y, y + .02, zz, zz + .07, mat('stecca', hexc('#7a4a2c'), .5))
            else: x = (x0 - .07) if face == 'W' else x1 + .05; box(x, x + .02, cx - wd / 2, cx + wd / 2, zz, zz + .07, mat('stecca', hexc('#7a4a2c'), .5))
    for q in (3.6, 5.7): win(q, 'S', lit=WARM and q < 4)
    win(3.0, 'W'); win(1.0, 'W', lit=WARM); win(-2.6, 'W', 1.3, 3.2, 1.9); win(2.4, 'E'); win(-1.0, 'E', lit=WARM); win(-3.2, 'S', 1.6, 3.2, 1.95, lit=WARM); win(-.4, 'S', 1.2, 3.2, 1.95)
    for yy in (2.4, -.6): box(x0 + .38, x0 + .5, yy - .35, yy + .35, 1.75, 2.35, trav); box(x0 + .36, x0 + .5, yy - .25, yy + .25, 1.85, 2.25, dark); box(x1 - .5, x1 - .38, yy - .35, yy + .35, 1.75, 2.35, trav); box(x1 - .5, x1 - .36, yy - .25, yy + .25, 1.85, 2.25, dark)
    # porta a vetri del seminterrato + finestra con grata
    yb = y0 + .3; box(-1.75, .15, yb - .06, yb, 0, 2.3, trav); box(-1.65, .05, yb - .1, yb, 0, 2.2, brown); [box(x, x + .62, yb - .13, yb, .35, 2.05, warm) for x in (-1.52, -.7)]
    box(4.4, 5.4, yb - .05, yb, 1.1, 2.2, brown); [box(4.45 + i * .15, 4.48 + i * .15, yb - .1, yb - .06, 1.1, 2.2, mat('ruggine', hexc('#7a3b22'), .8)) for i in range(7)]
    # --- balcone ad angolo sud-ovest con ringhiera a doghe e rombi
    gsl = noisemat('verde2', '#6d7838', '#84904a', 12); by, bx = y0 - 1.25, x0 - 1.15
    box(bx, 1.8, by, y0, z1 - .22, z1, gsl); box(bx, x0, y0, -.9, z1 - .22, z1, gsl); rail = mat('corrimano', hexc('#7d4630'), .5); sl_, dm = [], []
    def run(p, q):
        L = math.dist(p, q); n = int(L / .115); a = math.atan2(q[1] - p[1], q[0] - p[0])
        for i in range(n + 1):
            t = i / n; X, Y = p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t; sl_.append((X, Y, z1 + .12, .065, .025, .82, a))
            if i % 2: dm.append((X, Y, z1 + .34 + .2 * ((i // 2) % 2), .075, .045, .17, a))
        for z in (z1 + .12, z1 + 1.0): tube([(*p, z), (*q, z)], .035, rail)
        for i in range(int(L / 1.6) + 2): t = min(1, i * 1.6 / L); X, Y = p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t; tube([(X, Y, z1 - .2), (X, Y, z1 + 1.0)], .03, rail, 6)
    by += .05; bx += .05; run((bx, by), (1.75, by)); run((bx, -.95), (bx, by)); run((1.75, by), (1.75, y0)); run((bx, -.95), (x0, -.95)); boxes(sl_, white); boxes(dm, rail)
    pot = mat('coccio', hexc('#b5613c'), .8)
    for i in range(5): X = -7.4 + i * .85; box(X, X + .6, by + .08, by + .28, z1, z1 + .2, pot); leaves(ellipsoid((X + .3, by + .18, z1 + .32), (.3, .14, .17), 160), .06, leafmat('fiori', ['#4a7a2c', '#5b8a38', '#d6334a', '#e8536a'])), 
    # tenda da sole a smerlo
    aw = mat('tenda', hexc('#e6e2d6'), .8); n = 24; X = np.linspace(-6.9, -3.0, n * 6 + 1); sc = .1 * np.abs(np.sin(np.linspace(0, n * math.pi, len(X)))) + .12
    v = np.concatenate([np.c_[X, X * 0 + y0, X * 0 + 5.35], np.c_[X, X * 0 + y0 - 1.15, X * 0 + 4.95], np.c_[X, X * 0 + y0 - 1.17, 4.95 - sc]]); k = len(X); i = np.arange(k - 1); mesh('tenda', v, np.concatenate([np.c_[i, i + 1, i + 1 + k, i + k], np.c_[i + k, i + k + 1, i + 1 + 2 * k, i + 2 * k]]), aw)
    # pluviali, condizionatore, scudo in legno
    for (X, Y, zb) in ((x0 - .06, .2, 1.0), (2.2, y0 - .06, 0), (x1 + .06, 0, 1.3)): tube([(X, Y - .5 if Y < -3 else Y, ze + .05), (X, Y, ze - .3), (X, Y, z1 - .1), (X + (.4 if X < 0 else -.4 if X > 6 else 0), Y + (.3 if Y < -3 else 0), z1 - .4), (X + (.4 if X < 0 else -.4 if X > 6 else 0), Y + (.3 if Y < -3 else 0), zb)], .05, gut)
    ball((2.7, y0 - .03, 4.1), .22, rail, scale=(.8, .15, 1.1))

def carport():
    x0, x1, y0, y1 = P['carport']; gr = mat('ferro', hexc('#77756f'), .5, .4); x0 += 2.1
    for x in (x0, (x0 + x1) / 2, x1):
        t = np.linspace(0, 1, 9); arc = [(x, y0 + (y1 - y0) * q, 2.1 + .5 * math.sin(q * math.pi * .55)) for q in t]
        tube([(x, y0, 0), (x, y0, 2.1)], .05, gr); tube(arc, .04, gr); tube([(x, y1, 0), (x, y1, arc[-1][2])], .05, gr)
        for q in (.25, .5): tube([(x, y0, 2.1 - q * .8), (x, y0 + q, arc[2 if q < .4 else 3][2])], .025, gr, 6)
    v = [(x, y0 - .1 + (y1 - y0 + .2) * q, 2.15 + .5 * math.sin(q * math.pi * .55) - .05 * math.sin(3.14 * 2 * ((x - x0) / (x1 - x0)) % 3.14)) for q in np.linspace(0, 1, 13) for x in np.linspace(x0 - .1, x1 + .1, 17)]
    f = [[j * 17 + i, j * 17 + i + 1, (j + 1) * 17 + i + 1, (j + 1) * 17 + i] for j in range(12) for i in range(16)]; mesh('telo', v, f, noisemat('telo', '#6f7f63', '#8d9a80', 5), smooth=True)

def suv(cx, cy, a, col, kind='jeep', fg=False, z=None, plate='IS 500'):
    """auto parcheggiate: jeep rossa squadrata oppure utilitaria argento"""
    m = mat('car' + col, hexc(col), .25, .1, coat=1); bk = mat('gommanera', hexc('#17181a'), .7); gl = mat('cristallo', hexc('#10181d'), .05); rm = mat('cerchio', hexc('#a9acb0'), .3, .8); rd = mat('stop', hexc('#a01818'), .3); z = float(gz(cx, cy)) if z is None else z
    J = kind == 'jeep'; L, W, h = (4.1, 1.8, 1.62) if J else (3.9, 1.68, 1.45); n0 = len(bpy.data.objects); objs0 = set(bpy.data.objects)
    prof = [(-.5, .3), (-.5, .55), (-.49, .62), (-.44, .97), (-.38, 1), (.08, .98), (.2, .66), (.45, .58), (.5, .48), (.5, .3)] if J else [(-.5, .3), (-.5, .6), (-.46, .72), (-.38, .98), (-.3, 1), (0, .98), (.2, .7), (.44, .55), (.5, .42), (.5, .28)]
    prof = [(p * L, q * h) for p, q in prof]; k = len(prof); V = []
    for s in (-1, 1):
        for p, q in prof: V.append((p, s * W / 2 * (1 - .16 * max(0, (q / h - .6) / .4)), q))
    o = mesh('auto', V, [list(range(k))[::-1], list(range(k, 2 * k))] + [[i, (i + 1) % k, k + (i + 1) % k, k + i] for i in range(k)], m, fg=False)
    bv = o.modifiers.new('b', 'BEVEL'); bv.width = .06; bv.segments = 2; o.data.polygons.foreach_set('use_smooth', np.zeros(len(o.data.polygons), bool))
    g0, g1 = h * .66, h * .93
    for s in (-1, 1):
        w0, w1 = W / 2 * .985 + .005, W / 2 * .87 + .012
        mesh('vetri', [(-L * .43, s * w0, g0), (L * .15, s * w0, g0), (L * .06, s * w1, g1), (-L * .39, s * w1, g1)], [[0, 1, 2, 3]], gl, fg=False); box(-L * .16, -L * .14, min(s * w1, s * (w0 + .01)), max(s * w1, s * (w0 + .01)), g0, g1, m, False)
    mesh('lun', [(-L * .478, -.68, g0 + .02), (-L * .478, .68, g0 + .02), (-L * .447, .6, g1), (-L * .447, -.6, g1)], [[0, 1, 2, 3]], gl, fg=False); mesh('par', [(L * .195, -.7, g0 + .02), (L * .195, .7, g0 + .02), (L * .095, .62, g1 + .02), (L * .095, -.62, g1 + .02)], [[0, 1, 2, 3]], gl, fg=False)
    box(-L * .515, -L * .47, -W * .48, W * .48, .3, .62, bk, False); box(L * .47, L * .515, -W * .48, W * .48, .28, .5, bk, False)
    for s in (-1, 1):
        box(-L * .505, -L * .48, s * .72 - .12, s * .72 + .12, .8, 1.0, rd, False); box(L * .47, L * .505, s * .68 - .12, s * .68 + .12, .66, .8, mat('faro', (.9, .9, .85), .2, emit=.5), False)
        for q in (-.31, .32): tube([(q * L, s * W * .4, .34), (q * L, s * W * .51, .34)], .34, bk, 20, False); tube([(q * L, s * W * .5, .34), (q * L, s * W * .52, .34)], .2, rm, 12, False)
    if J: [box(-L * .3, L * .05, s * .62 - .02, s * .62 + .02, h, h + .06, bk, False) for s in (-1, 1)]
    box(-L * .52, -L * .5, -.26, .26, .68, .8, mat('targa', (.85, .85, .85)), False); label(plate, (-L * .521, 0, .74), .1, bk, (math.pi / 2, 0, -math.pi / 2), False, 0)
    e = bpy.data.objects.new('auto', None); bpy.context.scene.collection.objects.link(e); new = [q for q in bpy.data.objects if q not in objs0 and q is not e]
    for q in new:
        q.parent = e
        if fg: FG.append(q)
    e.location = (cx, cy, z); e.rotation_euler = (0, 0, a)

def surroundings(race, layout):
    olive = ['#5f6f55', '#7c8a6d', '#93a085', '#4e5d45']; laurel = ['#1f3d17', '#2f5420', '#44702c', '#5d8a38']; red_h = ['#3d4a1e', '#5b5f2a', '#6e4a2a', '#4b6a2a']
    corto = layout == 'corto'
    # siepi: ovest (alloro+roseti), sud (alloro), nord lungo strada (fotinia)
    hedge((-15.9, -9.5), (-15.9, 13.5), .95, 1.5, gz, laurel, 620); hedge((-14.6, -15.3), (15.2, -15.3), 1.0, .95, gz, laurel, 720)
    hedge((-10.0, 20.9), (17.0, 20.9), .9, 1.5, gz, red_h, 520); hedge((-22.4, 20.9), (-15.2, 20.9), .9, 1.5, gz, red_h, 520)
    for y in (-7.5, -3.6, 1.5): bush(-16.5, y, float(gz(0, y)), (1.0, 1.1, 1.0), ['#7d7a2c', '#5b6a2a', '#9a8a34', '#46602a'], 4200, .1, name='ginestra')
    rose = mat('rosa', hexc('#e0365f'), .5)
    for i in range(24): a = rng.random(2); ball((-15.7 + a[0] * .9 - .3, -5.4 + a[1] * 3.6, float(gz(0, -4)) + 1.4 + rng.random() * .7), .1, rose, sub=1)
    cedar(*P['cedar_sw'], 0, 7.2, 3.2, ['#3f5a4a', '#58786a', '#7c988c'], 26000); cedar(*P['cedar_se'], float(gz(0, P['cedar_se'][1])), 10, 4.0, ['#4a5f22', '#6d8030', '#95a040', '#3d5426'], 44000, 11)
    x, y = P['pine']; umbrella_pine(x, y, 2.6, 7.2, 3.6); x, y = P['thuja']; thuja(x, y, 2.6, 5.0, 2.0)
    x, y = P['spruce']; cedar(x, y, 2.6, 7.0, 2.4, ['#5d8a94', '#7aa3ab', '#9fc0c4', '#486f78'], 30000, 11); x, y = P['loquat']; bush(x + 2, y - .2, 2.6, (1.5, .9, 1.5), ['#2f5226', '#4d7434', '#7f9a55'], 5000, .22, .35, 'nespolo')
    x, y = P['mulberry']; bare_tree(x, y, 2.6, 5.0, 3.0, twigs=1.0, maxd=6)
    x, y = P['pampas']; grass_blades(x, y, 2.6, 1.5, 3600, 1.25, ['#6f8a4a', '#93a868', '#b9b987', '#587840'])
    x, y = P['olive']
    tube([(x, y, 1.5), (x + .2, y, 2.6), (x - .1, y, 3.6)], [.3, .24, .15], BARKG()); [leaves(ellipsoid((x + a, y + b, 4.3 + c), (1.3, 1.3, 1.05), 5200, .3), .09, leafmat('olivo', olive), .3) for a, b, c in ((-.7, -.6, 0), (.8, .3, .2), (-.2, 1.0, .5), (.1, -.2, 1.0))]
    if race is False or not corto or True:
        pass
    x, y = P['pomegranate']; t = bare_tree(x, y, 0, 2.6, 1.3, bud=None, maxd=4); pm = mat('melograno', hexc('#c8461e'), .4); [ball(tuple(t[i] - [0, 0, .1]), .1, pm, sub=1) for i in rng.choice(len(t), 14)]
    # confine est: muretto, rete, palo, pozzo col pallone, rosmarino, capanno in lamiera
    wall = noisemat('muretto', '#a59a86', '#bdb29d', 5); rust = mat('ruggine', hexc('#7a3b22'), .8); net = mat('rete', hexc('#7c7f78'), .5, .5)
    for i in range(19):
        y0 = -9 + i * 1.6; z = float(gz(0, y0 + .8)); box(16.05, 16.3, y0, y0 + 1.6, z - .6, z + .28, wall); tube([(16.18, y0, z), (16.18, y0, z + 1.5)], .035, rust, 6)
    for k in range(6): tube([(16.18, y, float(gz(0, y)) + .35 + k * .22) for y in np.linspace(-9, 21, 40)], .008, net, 4)
    x, y = P['pole']; z = float(gz(0, y)); tube([(x, y, z), (x + .25, y, z + 6.6)], [.13, .09], noisemat('palo', '#5a4c3e', '#75675a', 8)); xw = np.linspace(0, 1, 24); wire = [(x + .25 + (7.6 - x) * q, y + 1.6 * q, z + 6.5 - 1.2 * q - 1.6 * q * (1 - q)) for q in xw]; tube(wire, .014, mat('cavo', (.03, .03, .03)), 5)
    if race:
        cols = ['#d8342b', '#f2c230', '#f4f1e8', '#2f6db5', '#3c8a4e']; f = lambda q: np.array([np.interp(q, xw, np.array(wire)[:, i]) for i in range(3)])
        for i in range(17): a, b = f(.04 + i * .055), f(.04 + i * .055 + .035); mesh('bandierina', [a, b, (a + b) / 2 - [0, .12, .36]], [[0, 1, 2]], mat('band' + cols[i % 5], hexc(cols[i % 5]), .7))
    x, y = P['well']; z = float(gz(0, y)); cyl(x + .15, y, z - .3, z + .55, .52, noisemat('cls', '#8a8277', '#a39a8c', 6)); cyl(x + .15, y, z + .55, z + .62, .56, wall); ball((x - .1, y - .2, z + .76), .14, mat('pallone', (.9, .9, .9), .4)); [ball((x - .1 + .1 * math.cos(a), y - .2 + .1 * math.sin(a), z + .84), .035, mat('nero', (.01, .01, .01)), sub=1) for a in (0, 2.1, 4.2)]
    bush(17.4, -6.4, 0.0, (.7, .7, .5), ['#5d6f5a', '#76876f', '#48593f'], 2500, .09, .25, 'rosmarino')
    x, y = P['shed']; lam = mat('lamiera', hexc('#9da1a0'), .4, .6); boxes([(x - 1.2 + i * .16, y, 0, .09, 2.2, 1.9, 0) for i in range(16)], lam); box(x - 1.3, x + 1.4, y - 1.2, y + 1.2, 1.9, 1.98, lam, rot=.02)
    # cancello, pilastri, auto in strada, cartello
    x, y = P['gate']; y = 20.9; z = 2.6; pil = noisemat('pilastro', '#b08a66', '#c9a680', 4)
    for q in (-2.4, 2.1): box(x + q - .25, x + q + .25, y - .25, y + .25, z, z + 1.7, pil); box(x + q - .33, x + q + .33, y - .33, y + .33, z + 1.7, z + 1.8, wall)
    boxes([(x - 2.1 + i * .15, y, z + .1, .03, .03, 1.35 + .2 * math.sin(i * .11 * math.pi / 3), 0) for i in range(28)], rust); [box(x - 2.1, x + 1.9, y - .02, y + .02, z + q, z + q + .05, rust) for q in (.2, 1.2)]
    # tettoia con la Jeep, cucce, scala, sedie, gatto bianco
    carport(); x0, x1, y0, y1 = P['carport']; suv(x0 + 2.0, -5.9, 0, '#c4161c')
    dr, gry = mat('cuccia', hexc('#7a2f25'), .8), mat('tettuccio', hexc('#6f7478'), .7)
    box(3.0, 3.75, -4.7, -4.05, 0, .6, dr, False); mesh('tet', [(2.95, -4.8, .58), (3.8, -4.8, .58), (3.8, -4.0, .58), (2.95, -4.0, .58), (2.95, -4.4, .85), (3.8, -4.4, .85)], [[0, 1, 5, 4], [2, 3, 4, 5], [1, 2, 5], [3, 0, 4]], gry, fg=False)
    al = mat('alluminio', hexc('#c5c8cb'), .35, .8); [tube([(2.3 + q, -4.5, 0), (2.36 + q * .8, -4.08, 2.0)], .025, al, 6, False) for q in (0, .42)]; [tube([(2.3, -4.5 + .42 * k / 8, 2.0 * k / 8), (2.72, -4.5 + .42 * k / 8, 2.0 * k / 8)], .018, al, 5, False) for k in range(1, 8)]
    ch = mat('sedia', hexc('#eceae4'), .5); [box(-1 + i * .13 + g, -.93 + i * .13 + g, 4.0, 4.55, 2.6, 3.5, ch) for g in (0, 1.6) for i in range(5)]; box(3.2, 3.9, 4.0, 4.5, 2.6, 3.0, mat('sgabello', hexc('#b5562a'), .7)); ball((3.55, 4.25, 3.2), .26, mat('pentola', hexc('#27483f'), .3))
    cat = mat('gatto', hexc('#f2efe8'), .7); cx, cy, cz = -7.6, 5.0, float(gz(0, 5.0)); ball((cx, cy, cz + .16), .13, cat, scale=(1, 1, 1.3)); ball((cx, cy - .06, cz + .4), .085, cat); [ball((cx + q, cy - .06, cz + .49), .035, cat, sub=1) for q in (-.05, .05)]; tube([(cx + .1, cy + .1, cz + .05), (cx + .25, cy + .1, cz + .15), (cx + .22, cy + .1, cz + .35)], .025, cat, 6)
    # braciere di mattoni e vaso sotto il gelso
    x, y = P['firepit']; mt = mat('mattone', hexc('#b5502c'), .8); boxes([(x + a, y + b, 2.6, *((.42, .2) if h else (.2, .42)), .16, rng.normal(0, .05)) for a, b, h in ((-.35, -.4, 1), (.1, -.4, 1), (-.35, .4, 1), (.1, .4, 1), (-.65, -.15, 0), (-.65, .25, 0), (.42, -.15, 0), (.42, .2, 0))], mt)
    x, y = P['mulberry']; tube([(x + 1.6, y + .1, 2.6), (x + 1.6, y + .1, 3.0)], [.22, .34], mat('coccio', hexc('#b5613c'), .8), 18)
    # dintorni: strada, casa dei vicini, alberi lontani
    suv(-12.8, 24.0, 0.05, '#b9bec4', 'car', True, 2.6); suv(2.0, 25.4, math.pi, '#5f676e', 'car', True, 2.6)
    if not race: suv(-8.6, 7.4, math.pi / 2 + .2, '#c2c6ca', 'car', True, 2.45)
    else: suv(-18.5, 22.7, 0.1, '#c2c6ca', 'car', True, 2.6)

def match_extras():
    """solo per il confronto con le foto: orizzonte, vicini"""
    w = mat('intonaco', hexc('#e4e0d6'), .9); r = mat('tettov', hexc('#a5583a'), .9); box(28, 40, -9, 2, -3, 3.0, w); mesh('tv', [(27, -10, 3), (41, -10, 3), (41, 3, 3), (27, 3, 3), (31, -3.5, 5), (37, -3.5, 5)], [[0, 1, 5, 4], [1, 2, 5], [2, 3, 4, 5], [3, 0, 4]], r)
    g = noisemat('collina', '#7f9a4c', '#94a868', .05, bump=0); mesh('valle', [(-300, -24, -1), (300, -24, -1), (300, -400, -45), (-300, -400, -45)], [[0, 3, 2, 1]], g); mesh('campoE', [(32, -24, 0), (32, 40, 2.4), (300, 40, 16), (300, -24, -6)], [[0, 1, 2, 3]], g); mesh('campoW', [(-32, -24, 0), (-32, 40, 2.4), (-300, 40, 4), (-300, -24, -6)], [[0, 1, 2, 3]], g); mesh('campoN', [(-300, 40, 2.4), (300, 40, 2.4), (300, 200, 12), (-300, 200, 5)], [[0, 1, 2, 3]], g)
    for i in range(60): x = rng.uniform(-150, 150); y = rng.uniform(-300, -60); ball((x, y, -1 - (-24 - y) * .117 + 1), rng.uniform(2, 5), mat('bosco', hexc('#4a5a3a'), .9), sub=1, scale=(1.6, 1, .8))

# ================================================================= arredo di gara
def race_dress(layout):
    L = M['layouts'][layout]; outer, inner = np.array(L['outer'], float), np.array(L['inner'], float)
    white, red, blk = mat('jerseyB', hexc('#efece4'), .6), mat('jerseyR', hexc('#cf2a22'), .6), mat('pneu', hexc('#1b1b1d'), .85); yel = mat('pneuG', hexc('#e9b52a'), .7)
    def walk(poly, step, off):
        n = len(poly); area = .5 * sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n)); s = math.copysign(1, area); out = []
        for i in range(n):
            a, b = poly[i], poly[(i + 1) % n]; l = np.linalg.norm(b - a); d = (b - a) / l; nn = np.array([d[1], -d[0]]) * s * off; k = max(1, round(l / step))
            for j in range(k): p = a + d * (j + .5) * l / k + nn; out.append((p[0], p[1], math.atan2(d[1], d[0]), l / k, l))
        return out
    J = {(c, f): [] for c in 'WR' for f in (0, 1)}
    for i, (x, y, a, l, seg) in enumerate(walk(outer, 1.15, .22)):
        fg = int(y < 6); corner = seg < 4.2; c = 'R' if (i % 2 and corner) or (not corner and i % 6 == 0) else 'W'; z = float(gz(x, y))
        J[c, fg] += [(x, y, z - .15, l * .97, .42, .33, a), (x, y, z + .18, l * .97, .2, .36, a)]
    for (c, f), it in J.items():
        if it: boxes(it, white if c == 'W' else red, bool(f), 'barriera')
    base = None
    for i, (x, y, a, l, seg) in enumerate(walk(inner, .46, -.27)):
        if -4.45 < x < 2.95 and y > -5.6 and y < 0: continue                      # piazzola box libera davanti alla porta
        z = float(gz(x, y)); fg = y > 0
        for k in range(2):
            c = (x, y, z + .1 + k * .17); m = [white, red][(i // 2) % 2] if k else blk
            if base is None: base = torus((0, 0, -50), .16, .085, blk, False, seg=16)
            inst(base, c, 0, 1, m, fg)
    # gomme e attrezzi ai box, tanica, bandiera a scacchi
    for (x, y) in ((-4.0, -4.3), (-3.6, -4.25), (.6, -4.25)):
        for k in range(3): inst(base, (x, y, .09 + k * .17), 0, 1.05, yel if k == 2 else blk, False)
    box(1.0, 1.5, -4.5, -4.2, 0, .5, mat('tanica', hexc('#cf2a22'), .4), False); box(1.65, 2.05, -4.45, -4.15, 0, .7, mat('carrello', hexc('#2f6db5'), .4), False)
    # striscione sul tetto
    x0, x1 = -4.9, 4.9; hy, rh = (H['y'][1] - H['y'][0] + 2 * H['overhang']) / 2, 1.55; yb = H['y'][0] - H['overhang']; zt = H['eave_z'] + .16; ang = math.atan2(rh, hy); f = lambda s, up: (yb + s * math.cos(ang) - up * math.sin(ang), zt + s * math.sin(ang) + up * math.cos(ang))
    a, b = f(1.0, .2), f(2.9, .2); mesh('striscione', [(x0, *a), (x1, *a), (x1, *b), (x0, *b)], [[0, 1, 2, 3]], mat('telobanner', hexc('#f3efe4'), .7))
    for s, w in ((.92, .14), (2.84, .14)): p, q = f(s, .215), f(s + w, .215); [mesh('sc', [(x0 + i * .35, *p), (x0 + (i + 1) * .35, *p), (x0 + (i + 1) * .35, *q), (x0 + i * .35, *q)], [[0, 1, 2, 3]], mat('nero', (.01, .01, .01))) for i in range(0, 28, 2)]
    c = f(2.18, .206); label('INDY SULLIVAN 500', (0, *c), .78, mat('scrittaR', hexc('#c81e1e'), .6), (ang, 0, 0), extrude=0); c = f(1.36, .206); label('GRAN PREMIO MALTIGNANI', (0, *c), .4, mat('scrittaB', hexc('#1d3f73'), .6), (ang, 0, 0), extrude=0)
    # pubblico: balcone, prato, siepe sud, recinzione est
    for x in np.arange(-2.5, 1.6, .5): person(x + rng.normal(0, .06), -5.15, 2.9, math.pi + rng.normal(0, .3), arms=rng.random())
    corto = layout == 'corto'; zone = [(-9.0, 1.2, 13.4, 15.5, 22), (5.5, 13.5, 13.3, 15.8, 18)] if corto else [(-3.8, 9.5, 19.65, 20.15, 15), (-6.6, 5.2, 6.4, 7.4, 0), (-10.0, -5.8, 16.0, 17.4, 10), (2.0, 7.4, 8.6, 11.0, 14)]
    spots = []
    for x0, x1, y0, y1, n in zone:
        t = 0
        while n and t < 400:
            t += 1; p = (rng.uniform(x0, x1), rng.uniform(y0, y1))
            if min([math.dist(p, q) for q in spots] + [9]) > .62 and math.dist(p, P['mulberry']) > .8 and math.dist(p, P['thuja']) > 2.3: spots.append(p); n -= 1; person(*p, float(gz(*p)), math.pi + rng.normal(0, .5) if p[1] > 12.5 else rng.normal(0, .5), arms=rng.random() ** 2)
    if corto:                                                                       # gazebo della porchetta
        x, y = 9.6, 17.6; z = 2.6; [tube([(x + a, y + b, z), (x + a, y + b, z + 2.1)], .04, white, 6) for a in (-1.4, 1.4) for b in (-1.1, 1.1)]
        for i in range(8): u0, u1 = -1.5 + i * .375, -1.5 + (i + 1) * .375; mesh('gaz', [(x + u0, y - 1.25, z + 2.1), (x + u1, y - 1.25, z + 2.1), (x + u1 * .15, y, z + 2.9), (x + u0 * .15, y, z + 2.9)], [[0, 1, 2, 3]], red if i % 2 else white); mesh('gaz', [(x + u0, y + 1.25, z + 2.1), (x + u1, y + 1.25, z + 2.1), (x + u1 * .15, y, z + 2.9), (x + u0 * .15, y, z + 2.9)], [[3, 2, 1, 0]], red if i % 2 else white)
        for s in (-1, 1): mesh('gaz', [(x + s * 1.5, y - 1.25, z + 2.1), (x + s * 1.5, y + 1.25, z + 2.1), (x + s * .2, y, z + 2.9)], [[0, 1, 2]], white)
        box(x - 1.3, x + 1.3, y - 1.35, y - 1.0, z, z + .95, red); label('PORCHETTA', (x, y - 1.36, z + .5), .36, white, (math.pi / 2, 0, 0))

def lights(when):
    if when == 'giorno': world(hexc('#a9c6ee'), .85); sun(44, 222, 3.9, (1, .93, .82), 1.0)
    elif when == 'tramonto': world(hexc('#8f8fc4'), .62); sun(17, 262, 5.2, (1, .56, .27), 1.6)
    elif when == 'coperto': world(hexc('#dfe6f2'), 1.35); sun(50, 200, .8, (1, .97, .93), 25)
    else:
        world(hexc('#33457a'), .36); sun(52, 150, .42, (.62, .74, 1), 2)
        for x, y in ((-15.2, -9.0), (-15.2, 1.0), (-14.9, 11.5), (-7.4, 15.4), (3.6, 19.5), (15.8, 16.5), (15.8, 5.5), (15.9, -6.0), (8.0, -14.5), (-6.5, -14.5)):
            z = float(gz(x, y)); tube([(x, y, z), (x, y, z + 3.3)], .045, mat('lampione', (.03, .03, .03), .5), 6); ball((x, y, z + 3.4), .17, mat('globo', hexc('#ffd59a'), emit=14)); lamp((x, y, z + 3.1), 330, hexc('#ffc27a'), .2)
        for i in range(24): q = i / 23; ball((-8.0 + 9.8 * q, -5.62, 4.35 - .3 * abs(math.sin(q * 12.6))), .05, mat('lucina', hexc('#ffdf9c'), emit=20), sub=1)
        for x in (-6, -3, 0): lamp((x, -5.9, 3.9), 40, hexc('#ffcf8a'), .1)
        for x in (-3, 1.7): lamp((x, -5.2, 2.3), 70, hexc('#fff0d0'), .1)

# pose delle 8 foto (camera, punto guardato, fov verticale) nella nostra pianta
PHOTOS = {1: ((-7.6, -9.0, 1.6), (9, -6.6, 1.35)), 2: ((-9.9, -8.6, 1.6), (-10.6, 12, 2.6)), 3: ((-8.6, -9.6, 1.6), (9, -7.0, 1.0)), 4: ((-5.4, 9.2, 4.1), (6, 7.2, 2.0)),
          5: ((-3.4, 11.4, 4.2), (18, 14.0, 2.9)), 6: ((-9.3, 8.2, 4.0), (-10.4, -12, .3)), 7: ((9.3, 7.0, 4.0), (12.2, -14, -.4)), 8: ((-1.5, 9.8, 4.1), (-.5, 22, 3.4))}

def main():
    a = sys.argv[1:]; layout, when, race, tex, out = a[0], a[1], a[2] == '1', a[3], a[4]; W = int(a[5]) if len(a) > 5 else 800; smp = int(a[6]) if len(a) > 6 else 24; th = int(a[7]) if len(a) > 7 else 0; modes = (a[8] if len(a) > 8 else 'bg').split(',')
    global WARM; WARM = {'notte': 7, 'tramonto': 2.5}.get(when, 0)
    reset(); g = ground(tex, race); house(); surroundings(race, layout)
    if race: race_dress(layout)
    lights(when); setup(smp, th, exposure={'notte': .85, 'tramonto': .45, 'coperto': .2}.get(when, 0.05)); s = bpy.context.scene
    for m in modes:
        if m.startswith('foto'):
            if not bpy.data.objects.get('valle'): match_extras()
            n = int(m[4:]); p, q = PHOTOS[n]; cam = bpy.data.cameras.new('f'); cam.sensor_fit = 'VERTICAL'; cam.angle = math.radians(66); o = bpy.data.objects.new('f', cam); o.location = p; o.rotation_euler = (Vector(q) - Vector(p)).to_track_quat('-Z', 'Y').to_euler(); s.collection.objects.link(o); s.camera = o; s.render.resolution_x = int(W * .75); s.render.resolution_y = W; render(f'{out}_{n}.png'); continue
        camera_ortho(M['view'], W, W * 3 // 4)
        if m == 'bg': render(f'{out}_bg.png')
        elif m == 'mask':                                                           # sagoma di cio' che copre le auto
            fg = set(FG); em = bpy.data.materials.new('flat')
            s.cycles.use_denoising = False; s.cycles.samples = 16; s.cycles.max_bounces = 0; hid = []
            for o in bpy.data.objects:
                if o.type in ('MESH', 'FONT') and o not in fg: o.is_holdout = True; hid.append(o)
            render(f'{out}_mask.png', alpha=True)
            for o in hid: o.is_holdout = False
            s.cycles.use_denoising = True; s.cycles.samples = smp; s.cycles.max_bounces = 5
        elif m == 'shade':                                                          # quanta luce arriva a terra (per scurire le auto all'ombra)
            for o in FG: o.visible_camera = False
            g.data.materials[0] = mat('gesso', (.5, .5, .5), 1); s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; s.view_settings.exposure = -1; s.cycles.samples = 12; s.render.resolution_percentage = 50; render(f'{out}_shade.png')

if __name__ == '__main__': main()
