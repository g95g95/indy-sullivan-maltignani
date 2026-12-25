"""Sprite delle monoposto (5 livree x 48 angoli) e dei meccanici, in un solo render.
uso: python sprites.py <output.png> [campioni] [thread]"""
import sys, os, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
from mathutils import Matrix, Vector
import kit
from kit import *
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); M = json.load(open(f'{ROOT}/map/map.json'))
CELL, COLS, ANG, GAME_W = 128, 16, 48, 1600
LIV = [('#d01c1c', '#f7f3e8', '1'), ('#f2b90f', '#17171c', '2'), ('#1c55c4', '#f7f3e8', '3'), ('#1f9a4a', '#f4df4a', '4'), ('#eeeae0', '#e2601a', '5')]

def loft(secs, m, n=14):
    """sezioni (x, y0, semilarghezza, z basso, z alto)"""
    V = []; w = np.linspace(0, 2 * math.pi, n, endpoint=False); se = lambda c: np.sign(c) * np.abs(c) ** .62
    for x, y, hw, z0, z1 in secs: V.append(np.c_[np.full(n, x), y + hw * se(np.cos(w)), (z0 + z1) / 2 + (z1 - z0) / 2 * se(np.sin(w))])
    F = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(len(secs) - 1) for j in range(n)] + [list(range(n))[::-1], [(len(secs) - 1) * n + j for j in range(n)]]
    return mesh('scocca', np.concatenate(V), F, m, smooth=True)

def indycar(c1, c2, num):
    before = set(bpy.data.objects); a = mat('liv' + c1, hexc(c1), .28, coat=1); b = mat('liv2' + c2 + c1, hexc(c2), .3, coat=1); k = mat('pneus', hexc('#141416'), .8); r = mat('cerchio', hexc('#c9ccd0'), .3, .9); bk = mat('carbonio', hexc('#1c1d20'), .45); inkc = hexc('#141416') if sum(hexc(c2)) > 1 else hexc('#ffffff'); ink = mat('num' + c2, inkc, .5)
    loft([(1.06, 0, .05, .13, .2), (.9, 0, .085, .11, .27), (.55, 0, .13, .1, .36), (.25, 0, .18, .09, .43), (-.05, 0, .21, .09, .45), (-.4, 0, .19, .09, .48), (-.72, 0, .11, .12, .4), (-.86, 0, .06, .16, .3)], a)
    loft([(.62, 0, .045, .3, .37), (.3, 0, .065, .34, .455), (.17, 0, .08, .4, .475)], b)
    for s in (-1, 1):
        loft([(.2, s * .3, .05, .08, .24), (.08, s * .31, .13, .08, .33), (-.35, s * .3, .13, .08, .32), (-.68, s * .22, .07, .1, .24)], a); box(-.4, .02, s * .3 - .07, s * .3 + .07, .322, .332, b)
    loft([(-.12, 0, .06, .42, .6), (-.2, 0, .085, .4, .66), (-.45, 0, .06, .4, .56), (-.75, 0, .025, .3, .42)], b); ball((.06, 0, .47), .125, mat('abitacolo', (.01, .01, .01), .6), scale=(1.4, .95, .35)); ball((.0, 0, .56), .095, b); box(.05, .1, -.06, .06, .54, .59, mat('visiera', (.01, .01, .015), .1))
    # ali
    box(.9, 1.1, -.44, .44, .1, .125, a); box(.86, .93, -.43, .43, .15, .17, b); [box(.84, 1.12, s * .445 - .012, s * .445 + .012, .07, .22, b) for s in (-1, 1)]
    box(-1.08, -.86, -.4, .4, .56, .585, a); box(-1.12, -1.05, -.4, .4, .6, .64, b); [box(-1.13, -.82, s * .41 - .012, s * .41 + .012, .36, .68, b) for s in (-1, 1)]; box(-1.0, -.92, -.03, .03, .25, .56, bk)
    # ruote e bracci
    for x, w, q in ((.62, .15, .2), (-.66, .21, .225)):
        for s in (-1, 1):
            y = s * .39; tube([(x, y - w / 2, q), (x, y - w / 2 + .02, q), (x, y + w / 2 - .02, q), (x, y + w / 2, q)], [q * .88, q, q, q * .88], k, 22); tube([(x, y + s * w * .5, q), (x, y + s * (w * .5 + .012), q)], q * .52, r, 14)
            [tube([(x + d, s * .1, .24), (x, s * .32, q)], .012, bk, 5) for d in (-.13, .13)]
    label(num, (-.97, 0, .59), .2, ink, (0, 0, -math.pi / 2), extrude=.002); label(num, (.5, 0, .385), .17, ink if sum(hexc(c1)) < .001 else mat('numn', hexc('#ffffff') if c1 != '#eeeae0' and c1 != '#f2b90f' else hexc('#141416'), .5), (0, math.radians(14), -math.pi / 2), extrude=.002)
    new = [o for o in bpy.data.objects if o not in before]                          # un'unica mesh per auto: i 48 angoli sono istanze
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in new]; bpy.context.view_layer.objects.active = new[0]; bpy.ops.object.convert(target='MESH'); bpy.ops.object.join(); return [bpy.context.view_layer.objects.active]

def main():
    out = sys.argv[1]; smp = int(sys.argv[2]) if len(sys.argv) > 2 else 24; th = int(sys.argv[3]) if len(sys.argv) > 3 else 0
    reset(); V = M['view']; cell = CELL * V['width_m'] / GAME_W; e = math.radians(V['elev_deg']); up = Vector((0, math.sin(e), math.cos(e))); rows = len(LIV) * (ANG // COLS) + 1
    org = lambda c, r: Vector(((c - (COLS - 1) / 2) * cell, 0, 0)) + up * (((rows - 1) / 2 - r) * cell); col = bpy.context.scene.collection
    def place(objs, T):
        for o in objs:
            q = o.copy(); q.matrix_world = T @ o.matrix_world; col.objects.link(q)
    bpy.context.view_layer.update()
    for i, l in enumerate(LIV):
        objs = indycar(*l); bpy.context.view_layer.update()
        for f in range(ANG): place(objs, Matrix.Translation(org(f % COLS, i * (ANG // COLS) + f // COLS)) @ Matrix.Rotation(2 * math.pi * f / ANG, 4, 'Z'))
        for o in objs: bpy.data.objects.remove(o)
    # meccanici: 0-3 in piedi, 4-7 accucciati al cambio gomme, 8 bandiera, 9 rifornimento
    for c in range(8):
        a = math.pi if c % 4 < 2 else 0; b4 = set(bpy.data.objects); person(0, 0, 0, a + (.5 if c % 2 else -.5), '#e2601a' if c % 2 else '#d01c1c', '#2b2b33', arms=(.1, .9, .3, 1)[c % 4] if c < 4 else .0, s=1.0 if c < 4 else .86); new = [o for o in bpy.data.objects if o not in b4]; bpy.context.view_layer.update(); T = Matrix.Translation(org(c, rows - 1)) @ (Matrix.Diagonal((1, 1, .68, 1)) if c >= 4 else Matrix.Identity(4))
        for o in new: o.matrix_world = T @ o.matrix_world
    sc = mat('presa', (.5, .5, .5), 1); dy = cell / math.sin(e) / 2
    for r in range(rows):
        p = org(0, r); q = mesh('piano', [(p.x - cell / 2, p.y - dy, p.z), (-p.x + cell / 2, p.y - dy, p.z), (-p.x + cell / 2, p.y + dy, p.z), (p.x - cell / 2, p.y + dy, p.z)], [[0, 1, 2, 3]], sc); q.is_shadow_catcher = True; q.visible_shadow = False
    world(hexc('#a9c6ee'), .95); sun(44, 222, 4.2, (1, .94, .85), 1.0); setup(smp, th, exposure=.1); c = bpy.context.scene.cycles; c.max_bounces = 3
    bpy.context.scene.render.resolution_percentage = int(os.environ.get('PCT', 100)); W, Hh = COLS * CELL, rows * CELL; cam = camera_ortho({'elev_deg': V['elev_deg'], 'center': [0, 0, 0], 'width_m': cell * max(COLS, rows)}, W, Hh); render(out, alpha=True)
main()
