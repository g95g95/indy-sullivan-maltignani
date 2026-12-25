"""Modelli 3D in Blender a colori piatti, poi ridotti a pixel art: auto (48 angoli), casa, jeep.
uso: python modelli.py <cartella>   ->  auto.png (codici colore), casa.png, jeep.png"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
from mathutils import Matrix, Vector
from PIL import Image
from track import M, K, E
OUT = sys.argv[1]; SS = 6; CELL, COLS, ANG = 28, 12, 48; LIGHT = Vector((.45, -.35, .82)).normalized()
_m = {}

def lin(c): return tuple((x / 255 / 12.92 if x <= 10 else ((x / 255 + .055) / 1.055) ** 2.4) for x in c)
def flat(cols):
    """emissione a 1-3 toni netti secondo la luce: scuro, medio, chiaro"""
    cols = tuple(map(tuple, cols))
    if cols in _m: return _m[cols]
    m = bpy.data.materials.new('m'); m.use_nodes = True; n = m.node_tree; n.nodes.clear(); o = n.nodes.new('ShaderNodeOutputMaterial'); e = n.nodes.new('ShaderNodeEmission'); n.links.new(e.outputs[0], o.inputs[0])
    if len(cols) == 1: e.inputs[0].default_value = (*lin(cols[0]), 1)
    else:
        g = n.nodes.new('ShaderNodeNewGeometry'); d = n.nodes.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; d.inputs[1].default_value = LIGHT; n.links.new(g.outputs['True Normal'], d.inputs[0]); r = n.nodes.new('ShaderNodeValToRGB'); r.color_ramp.interpolation = 'CONSTANT'; el = r.color_ramp.elements; el.new(.5)
        for q, p, c in zip(el, (0, .25, .72), cols): q.position = p; q.color = (*lin(c), 1)
        n.links.new(d.outputs['Value'], r.inputs[0]); n.links.new(r.outputs[0], e.inputs[0])
    _m[cols] = m; return m
def mesh(v, f, m):
    me = bpy.data.meshes.new('q'); me.from_pydata([tuple(map(float, p)) for p in v], [], f); me.update(); me.materials.append(m); o = bpy.data.objects.new('q', me); bpy.context.scene.collection.objects.link(o); return o
def box(x0, x1, y0, y1, z0, z1, m, tx=1, ty=1):
    """scatola; tx,ty restringono la faccia x1 (musi, cofani)"""
    c = (y0 + y1) / 2; h = (y1 - y0) / 2 * tx; zt = z0 + (z1 - z0) * ty
    return mesh([(x0, y0, z0), (x1, c - h, z0), (x1, c + h, z0), (x0, y1, z0), (x0, y0, z1), (x1, c - h, zt), (x1, c + h, zt), (x0, y1, z1)], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m)
def wheel(x, y, r, w, m, h):
    a = np.linspace(0, 2 * math.pi, 14, endpoint=False); V = [(x + r * math.cos(t), y + s * w / 2, r + r * math.sin(t)) for s in (-1, 1) for t in a]; n = 14
    mesh(V, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))], m); s = 1 if y > 0 else -1; mesh([(x + d, y + s * (w / 2 + .01), r + e) for d, e in ((-r * .4, -r * .4), (r * .4, -r * .4), (r * .4, r * .4), (-r * .4, r * .4))], [(0, 1, 2, 3)], h)
def ball(x, y, z, r, m): bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=(x, y, z)); o = bpy.context.object; o.data.materials.append(m)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); _m.clear()
def shoot(path, w, h, center=(0, 0, 0)):
    """camera del gioco, un raggio per punto, colori esatti"""
    s = bpy.context.scene; cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(w, h) / K; cam.clip_end = 900; o = bpy.data.objects.new('c', cam); o.location = Vector(center) + Vector((0, -math.cos(E), math.sin(E))) * 300; o.rotation_euler = (math.pi / 2 - E, 0, 0); s.collection.objects.link(o); s.camera = o
    r = s.render; r.engine = 'CYCLES'; s.cycles.samples = 1; s.cycles.use_denoising = False; s.cycles.use_adaptive_sampling = False; s.cycles.pixel_filter_type = 'BOX'; s.cycles.filter_width = .01; s.cycles.max_bounces = 0; r.resolution_x = w * SS; r.resolution_y = h * SS; r.film_transparent = True; r.dither_intensity = 0
    s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.filepath = path; bpy.ops.render.render(write_still=True)
def pixels(path, w, h, cover=.42):
    """ogni pixel prende il colore piu' frequente nel suo quadratino: bordi netti, niente sfumature"""
    a = np.array(Image.open(path).convert('RGBA')).reshape(h, SS, w, SS, 4).transpose(0, 2, 1, 3, 4).reshape(h, w, SS * SS, 4); k = (a[..., 0].astype(int) << 16) | (a[..., 1].astype(int) << 8) | a[..., 2]; on = a[..., 3] > 127; o = np.zeros((h, w, 4), np.uint8)
    for j, i in zip(*np.where(on.mean(-1) >= cover)):
        v, c = np.unique(k[j, i][on[j, i]], return_counts=True); q = int(v[c.argmax()]); o[j, i] = (q >> 16, q >> 8 & 255, q & 255, 255)
    Image.fromarray(o).save(path)

# codici: R = parte (1 carrozzeria, 2 secondo colore, 3 gomme, 4 casco, 5 ombra), G = tono 0/1/2; i colori veri li mette arte.py
code = lambda p: [(p * 40, t * 100, 0) for t in (0, 1, 2)]
def racecar():
    A, B, T, H = (flat(code(p)) for p in (1, 2, 3, 4)); hub = flat([(3 * 40, 200, 0)])
    box(-1.35, .95, -.34, .34, .12, .5, A); box(.95, 1.8, -.34, .34, .12, .48, A, .4, .5); box(-.85, .4, -.8, -.34, .1, .44, A); box(-.85, .4, .34, .8, .1, .44, A); box(-.85, -.3, -.82, -.5, .44, .46, B); box(-.85, -.3, .5, .82, .44, .46, B)
    box(-.35, -1.35, -.2, .2, .48, .86, A, .6, .7); box(.55, 1.5, -.12, .12, .47, .53, B, .7, .75)
    box(-.2, .5, -.24, .24, .5, .53, flat([(120, 0, 0)])); ball(.02, 0, .74, .25, H)
    box(1.5, 1.88, -.95, .95, .14, .24, A); box(1.5, 1.9, -.98, -.84, .14, .4, B); box(1.5, 1.9, .84, .98, .14, .4, B)
    box(-1.9, -1.45, -.88, .88, .82, .94, A); box(-1.92, -1.42, -.92, -.8, .4, 1.0, B); box(-1.92, -1.42, .8, .92, .4, 1.0, B)
    for x, r, w in ((1.08, .36, .38), (-1.12, .43, .46)): wheel(x, -.86, r, w, T, hub); wheel(x, .86, r, w, T, hub)
def cars():
    reset(); racecar(); src = [o for o in bpy.data.objects]; bpy.context.view_layer.update(); cell = CELL / K; up = Vector((0, math.sin(E), math.cos(E))); rows = ANG // COLS; col = bpy.context.scene.collection; sh = flat([(200, 0, 0)])
    for f in range(ANG):
        p = Vector(((f % COLS - (COLS - 1) / 2) * cell, 0, 0)) + up * (((rows - 1) / 2 - f // COLS) * cell); R = Matrix.Rotation(2 * math.pi * f / ANG, 4, 'Z')
        for o in src: q = o.copy(); q.matrix_world = Matrix.Translation(p) @ R @ o.matrix_world; col.objects.link(q)
        c = [(-1.8, -.9), (1.8, -.9), (1.8, .9), (-1.8, .9)]; v = [p + R @ Vector((x, y, 0)) + Vector((.32, -.2, .02)) for x, y in c]; mesh(v, [(0, 1, 2, 3)], sh)
    for o in src: bpy.data.objects.remove(o)
    shoot(f'{OUT}/auto.png', CELL * COLS, CELL * rows); pixels(f'{OUT}/auto.png', CELL * COLS, CELL * rows, .5)

def house():
    reset(); H = M['house']; s = H['scale']; x0, x1 = (v * s for v in H['x']); y0, y1 = (v * s for v in H['y']); z1, ze, ov = H['floor1_z'] * s, H['eave_z'] * s, H['overhang'] * s; F = lambda *c: flat([c])
    stucco, brick, brick2, green, brown, glass, white, dark = F(156, 148, 140), F(255, 208, 88), F(228, 168, 52), F(84, 132, 24), F(140, 64, 24), F(36, 44, 84), F(255, 255, 255), F(36, 36, 36)
    box(x0 + .5, x1 - .5, y0 + .35, y1, 0, z1, stucco); box(x0, x1, y0, y1, z1, z1 + .4, green); box(x0, x1, y0, y1, z1 + .4, ze - .55, brick); box(x0, x1, y0, y1, ze - .55, ze, green)
    for i in range(0, 9): z = z1 + .55 + i * .32; z < ze - .7 and box(x0 - .01, x1 + .01, y0 - .02, y0, z, z + .13, brick2)
    for c in (-4.0, -1.0, 3.2, 5.4): box(c - .85, c + .85, y0 - .06, y0, z1 + .55, ze - .7, brown); box(c - .5, c + .5, y0 - .1, y0, z1 + .8, ze - 1.0, glass)
    yb = y0 + .35                                                                   # piano terra: qui c'e' l'officina
    for a, b in ((-6.2, -3.7), (-2.8, -.3), (.6, 3.1)): box(a, b, yb - .06, yb, 0, 2.5, dark); box(a + .2, b - .2, yb - .1, yb, 2.0, 2.4, white)
    box(4.4, 5.5, yb - .06, yb, 1.1, 2.3, brown)
    # balcone con ringhiera a doghe
    by, bx = y0 - 1.5, x0 - 1.2; box(bx, 2.2, by, y0, z1 - .3, z1, green); box(bx, 2.2, by - .02, by + .05, z1, z1 + .22, brown); box(bx, 2.2, by - .02, by + .05, z1 + .95, z1 + 1.15, brown); n = int((2.2 - bx) / .4)
    for i in range(n): x = bx + i * .4; box(x, x + .2, by, by + .05, z1, z1 + 1, white)
    # tetto a padiglione, file di coppi a due colori
    a, b, c, d = x0 - ov, x1 + ov, y0 - ov, y1 + ov; hy = (d - c) / 2; cy = (c + d) / 2; rh = 1.7 * s; r0, r1 = a + hy, b - hy; rows = 13; box(a, b, c, d, ze - .06, ze + .1, F(100, 40, 24))
    P = {'S': ((a, c), (b, c), (r1, cy), (r0, cy)), 'N': ((b, d), (a, d), (r0, cy), (r1, cy)), 'W': ((a, d), (a, c), (r0, cy), (r0, cy)), 'E': ((b, c), (b, d), (r1, cy), (r1, cy))}; C = {'S': ((232, 92, 40), (200, 64, 28)), 'N': ((255, 132, 72), (232, 100, 48)), 'W': ((176, 52, 28), (144, 40, 24)), 'E': ((255, 148, 88), (240, 112, 56))}
    for k, (p, q, r, t) in P.items():
        for i in range(rows):
            f0, f1 = i / rows, (i + 1) / rows; L = lambda u, v, f: (u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f, ze + .12 + rh * f); mesh([L(p, t, f0), L(q, r, f0), L(q, r, f1), L(p, t, f1)], [(0, 1, 2, 3)], F(*C[k][i % 2]))
    box(r0, r1, cy - .16, cy + .16, ze + rh, ze + rh + .3, F(255, 172, 120)); box(3.2, 4.2, 1.2, 2.1, ze + .8, ze + 2.7, brick); box(3.0, 4.4, 1.0, 2.3, ze + 2.7, ze + 3.0, F(120, 112, 108))
    p = lambda x, f, h: (x, c + (cy - c) * f - h * .3, ze + .12 + rh * f + h)              # pannelli solari sulla falda sud, due file
    for f0, f1, n in ((.09, .46, 6), (.51, .88, 4)):
        w = 1.6; X = -n * w / 2; mesh([p(X - .1, f0 - .02, .12), p(-X + .1, f0 - .02, .12), p(-X + .1, f1 + .02, .12), p(X - .1, f1 + .02, .12)], [(0, 1, 2, 3)], F(208, 216, 232))
        for i in range(n):
            for j in range(2):
                a0 = f0 + (f1 - f0) * j / 2; a1 = f0 + (f1 - f0) * (j + 1) / 2 - .035; u0, u1 = X + i * w + .02, X + i * w + w - .2; mesh([p(u0, a0, .16), p(u1, a0, .16), p(u1, a1, .16), p(u0, a1, .16)], [(0, 1, 2, 3)], F(*((20, 36, 108), (32, 56, 148))[(i + j) % 2]))
            u = X + i * w + .3; g = f1 - .06; mesh([p(u, g - .14, .2), p(u + .3, g - .14, .2), p(u + .8, g, .2), p(u + .5, g, .2)], [(0, 1, 2, 3)], F(132, 180, 255))
    shoot(f'{OUT}/casa.png', 128, 112, (0, 0, 3)); pixels(f'{OUT}/casa.png', 128, 112)
def jeep():                                                                        # la jeep rossa sotto la tettoia, muso a sud-est
    reset(); r = flat([(140, 0, 0), (208, 0, 0), (255, 60, 40)]); g = flat([(36, 44, 84), (60, 84, 160), (152, 168, 255)]); t = flat([(24, 24, 24)]); k = flat([(60, 60, 60)])
    box(-1.7, 1.7, -.85, .85, .45, 1.05, r); box(-1.6, .75, -.78, .78, 1.05, 1.6, g); box(-1.55, .6, -.76, .76, 1.6, 1.72, r); box(-1.75, 1.75, -.87, .87, .4, .55, k)
    for x in (-1.1, 1.1): wheel(x, -.8, .42, .3, t, k); wheel(x, .8, .42, .3, t, k)
    for o in list(bpy.data.objects): o.matrix_world = Matrix.Rotation(math.radians(-22), 4, 'Z') @ Matrix.Scale(1.25, 4) @ o.matrix_world
    shoot(f'{OUT}/jeep.png', 32, 24, (0, 0, .8)); pixels(f'{OUT}/jeep.png', 32, 24)
cars(); house(); jeep()
