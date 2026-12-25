"""Mattoncini per costruire la scena in Blender via bpy: mesh da numpy, materiali, vegetazione."""
import bpy, math
import numpy as np
from mathutils import Matrix, Vector

rng = np.random.default_rng(11)
FG = []            # oggetti che possono coprire le auto (chiome, casa, siepi a sud...)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    FG.clear(); _m.clear()

# ---------------------------------------------------------------- materiali
_m = {}
def mat(name, col=(.8, .8, .8), rough=.7, metal=0, emit=0, build=None, coat=0, trans=0):
    if name in _m: return _m[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree; b = n.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    if emit: b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = emit
    if build: build(n, b)
    _m[name] = m; return m

def hexc(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)

def ramp(n, stops, fac):
    r = n.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
    while len(e) < len(stops): e.new(.5)
    for q, (p, c) in zip(e, stops): q.position = p; q.color = (*c, 1)
    n.links.new(fac, r.inputs[0]); return r.outputs[0]

def leafmat(name, cols, rough=.6):
    """colore casuale per ogni foglia (isola di mesh)"""
    def f(n, b):
        g = n.nodes.new('ShaderNodeNewGeometry'); k = [hexc(c) for c in cols]
        n.links.new(ramp(n, [(i / max(1, len(k) - 1), c) for i, c in enumerate(k)], g.outputs['Random Per Island']), b.inputs['Base Color'])
    return mat(name, rough=rough, build=f)

def noisemat(name, c1, c2, scale=4, rough=.85, bump=.2, detail=6):
    def f(n, b):
        t = n.nodes.new('ShaderNodeTexCoord'); x = n.nodes.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail
        n.links.new(t.outputs['Object'], x.inputs['Vector'])
        n.links.new(ramp(n, [(.35, hexc(c1)), (.65, hexc(c2))], x.outputs[0]), b.inputs['Base Color'])
        if bump:
            u = n.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .02
            n.links.new(x.outputs[0], u.inputs['Height']); n.links.new(u.outputs[0], b.inputs['Normal'])
    return mat(name, rough=rough, build=f)

def brickmat(name, stain=False):
    """cortina gialla della casa; a nord con gli aloni viola lasciati dal rampicante"""
    def f(n, b):
        uv = n.nodes.new('ShaderNodeUVMap'); k = n.nodes.new('ShaderNodeTexBrick')
        k.inputs['Color1'].default_value = (*hexc('#d9b26c'), 1); k.inputs['Color2'].default_value = (*hexc('#c79a58'), 1); k.inputs['Mortar'].default_value = (*hexc('#6d5a3c'), 1)
        k.inputs['Scale'].default_value = 1; k.inputs['Brick Width'].default_value = .27; k.inputs['Row Height'].default_value = .09; k.inputs['Mortar Size'].default_value = .008
        n.links.new(uv.outputs[0], k.inputs['Vector']); out = k.outputs[0]
        if stain:
            x = n.nodes.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = .7; x.inputs['Detail'].default_value = 5; n.links.new(uv.outputs[0], x.inputs['Vector'])
            q = n.nodes.new('ShaderNodeMix'); q.data_type = 'RGBA'; q.inputs[7].default_value = (*hexc('#8f5a68'), 1)
            r = ramp(n, [(.53, (0, 0, 0)), (.6, (.75, .75, .75))], x.outputs[0]); n.links.new(r, q.inputs[0]); n.links.new(out, q.inputs[6]); out = q.outputs[2]
        n.links.new(out, b.inputs['Base Color'])
    return mat(name, rough=.8, build=f)

# ---------------------------------------------------------------- mesh
def mesh(name, v, f, m=None, uv=None, smooth=False, fg=True):
    v = np.asarray(v, np.float32); me = bpy.data.meshes.new(name)
    if isinstance(f, np.ndarray):
        k = f.shape[1]; me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel())
        me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel().astype(np.int32))
        me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, k, dtype=np.int32))
        me.update(calc_edges=True)
    else: me.from_pydata(v.tolist(), [], f); me.update()
    if uv is not None: me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(uv, np.float32).ravel())
    me.polygons.foreach_set('use_smooth', np.full(len(me.polygons), bool(smooth)))
    if m: me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if fg: FG.append(o)
    return o

CUBE = np.array([[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]], np.float32)
CF = np.array([[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])
def box(x0, x1, y0, y1, z0, z1, m, fg=True, name='box', rot=0, pivot=None):
    v = CUBE * [x1 - x0, y1 - y0, z1 - z0] + [x0, y0, z0]; uv = []
    for i, f in enumerate(CF):
        ax = (0, 1) if i < 2 else ((0, 2) if i in (2, 4) else (1, 2)); uv += [v[j][list(ax)] for j in f]
    if rot: v = rotz(v, rot, pivot or ((x0 + x1) / 2, (y0 + y1) / 2))
    return mesh(name, v, CF, m, uv, fg=fg)

def rotz(v, a, c):
    s, k = math.sin(a), math.cos(a); p = v - [c[0], c[1], 0]
    return np.c_[p[:, 0] * k - p[:, 1] * s + c[0], p[:, 0] * s + p[:, 1] * k + c[1], p[:, 2]]

def boxes(items, m, fg=True, name='boxes'):
    """tante scatole in un'unica mesh: (cx,cy,z0, lx,ly,lz, rot)"""
    V, F = [], []
    for i, (cx, cy, z, lx, ly, lz, r) in enumerate(items):
        V.append(rotz(CUBE * [lx, ly, lz] + [cx - lx / 2, cy - ly / 2, z], r, (cx, cy))); F.append(CF + 8 * i)
    return mesh(name, np.concatenate(V), np.concatenate(F), m, fg=fg)

def tube(pts, r, m, n=8, fg=True, name='tube', cap=True):
    pts = np.asarray(pts, float); r = np.broadcast_to(np.asarray(r, float), (len(pts),)); V = []
    t = np.gradient(pts, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-9
    up = np.array([0, 0, 1.]) if abs(t[0][2]) < .9 else np.array([1., 0, 0])
    a = np.cross(t[0], up); a /= np.linalg.norm(a)
    for p, d, q in zip(pts, t, r):
        a = a - d * a.dot(d); a /= np.linalg.norm(a) + 1e-9; b = np.cross(d, a); w = np.linspace(0, 2 * math.pi, n, endpoint=False)
        V.append(p + q * (np.cos(w)[:, None] * a + np.sin(w)[:, None] * b))
    V = np.concatenate(V); F = []
    for i in range(len(pts) - 1):
        for j in range(n): F.append([i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j])
    if cap: F += [list(range(n))[::-1], [(len(pts) - 1) * n + j for j in range(n)]]
    return mesh(name, V, F, m, smooth=True, fg=fg)

def cyl(x, y, z0, z1, r, m, r2=None, n=20, fg=True): return tube([(x, y, z0), (x, y, z1)], [r, r if r2 is None else r2], m, n, fg)

def ball(c, r, m, fg=True, sub=2, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=c); o = bpy.context.object; o.scale = scale
    o.data.materials.append(m); o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool))
    if fg: FG.append(o)
    return o

def torus(c, R, r, m, fg=True, rot=(0, 0, 0), seg=20):
    bpy.ops.mesh.primitive_torus_add(location=c, rotation=rot, major_radius=R, minor_radius=r, major_segments=seg, minor_segments=8); o = bpy.context.object
    o.data.materials.append(m); o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool))
    if fg: FG.append(o)
    return o

def inst(o, c, rot=0, scale=1, m=None, fg=True):
    q = bpy.data.objects.new(o.name, o.data); q.location = c; q.rotation_euler = (0, 0, rot); q.scale = (scale,) * 3
    bpy.context.scene.collection.objects.link(q)
    if m: q.material_slots[0].link = 'OBJECT'; q.material_slots[0].material = m
    if fg: FG.append(q)
    return q

def label(s, c, size, m, rot=(0, 0, 0), fg=True, extrude=.01, align='CENTER'):
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = s; cu.size = size; cu.align_x = align; cu.align_y = 'CENTER'; cu.extrude = extrude
    try: cu.font = bpy.data.fonts.load('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', check_existing=True)
    except Exception: pass
    o = bpy.data.objects.new('t', cu); o.location = c; o.rotation_euler = rot; cu.materials.append(m); bpy.context.scene.collection.objects.link(o)
    if fg: FG.append(o)
    return o

# ---------------------------------------------------------------- vegetazione
def leaves(p, size, m, aspect=.5, flat=0., name='leaves', fg=True, normals=None):
    """una foglia (quad) per punto; flat=1 le tiene orizzontali"""
    p = np.asarray(p, float); n = len(p)
    d = rng.standard_normal((n, 3)); d[:, 2] *= (1 - flat); d /= np.linalg.norm(d, axis=1)[:, None]
    e = rng.standard_normal((n, 3)) if normals is None else np.cross(normals + rng.standard_normal((n, 3)) * .5, d)
    if normals is None: e[:, 2] *= (1 - flat); e -= d * (e * d).sum(1)[:, None]
    e /= np.linalg.norm(e, axis=1)[:, None] + 1e-9
    s = size * rng.uniform(.6, 1.35, n)[:, None]; a, b = d * s, e * s * aspect
    v = np.stack([p - a, p + b, p + a, p - b], 1).reshape(-1, 3)
    return mesh(name, v, np.arange(4 * n).reshape(-1, 4), m, fg=fg)

def ellipsoid(c, r, n, shell=.75, lump=.18):
    d = rng.standard_normal((n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]
    ph = rng.random(6) * 6.28
    k = 1 + lump * (np.sin(5 * d[:, 0] + ph[0]) * np.sin(4 * d[:, 1] + ph[1]) + .7 * np.sin(7 * d[:, 2] + 3 * d[:, 0] + ph[2]))
    q = d * (rng.uniform(shell, 1, n) ** .5 * k)[:, None] * np.asarray(r)
    return q + np.asarray(c)

BARK = lambda: noisemat('bark', '#4a3c30', '#6d5d4d', 9)
BARKG = lambda: noisemat('barkgrey', '#5d554b', '#8b8175', 9)

def cedar(x, y, z, h, R, cols, n=34000, tiers=9):
    tube([(x, y, z), (x + .1, y, z + h * .5), (x, y, z + h)], [.24, .15, .03], BARK()); P = []
    for t in range(tiers):
        f = t / (tiers - 1); zz = z + h * (.24 + .74 * f); L = R * (1 - f) ** .8 * rng.uniform(.85, 1.1) + .3; k = 7 if f < .6 else 5; a0 = rng.random() * 6
        for b in range(k):
            a = a0 + b * 2 * math.pi / k + rng.normal(0, .16); l = L * rng.uniform(.75, 1.1); u = np.linspace(0, 1, 7)
            pts = np.c_[x + np.cos(a) * u * l, y + np.sin(a) * u * l, zz + .10 * l * np.sin(u * 2.6) - .13 * l * u ** 2]
            tube(pts, np.linspace(.05, .012, 7), BARK(), 5)
            q = int(n * l / (R * tiers * 3.7)); w = rng.random(q) ** .75; c = np.array([np.interp(w, u, pts[:, i]) for i in range(3)]).T
            wid = .30 * l * np.sin(np.clip(w * 1.02, 0, 1) * math.pi) ** .7 + .07; s = rng.uniform(-1, 1, q) * wid
            c += np.c_[-np.sin(a) * s, np.cos(a) * s, -np.abs(s) * .22 + rng.normal(0, .045, q)]; P.append(c)
    leaves(np.concatenate(P), .10, leafmat('cedar' + cols[0], cols), .28, .55, 'cedro')

def umbrella_pine(x, y, z, h, R):
    tube([(x, y, z), (x + .25, y, z + h * .35), (x - .1, y + .1, z + h * .8)], [.3, .24, .14], BARK())
    P = []
    for i in range(17):
        a, r = rng.random() * 6.28, R * math.sqrt(rng.random()) * .8; c = (x + r * math.cos(a), y + r * math.sin(a), z + h * .86 + .8 * (1 - (r / R) ** 2))
        tube([(x, y, z + h * .55), ((x + c[0]) / 2, (y + c[1]) / 2, z + h * .68), c], [.09, .06, .02], BARK(), 5); P.append(ellipsoid(c, (R * .38, R * .38, R * .2), 3000, .6))
    leaves(np.concatenate(P), .13, leafmat('pine', ['#2e4a1c', '#46682a', '#6b8a37']), .16)

def thuja(x, y, z, h, R, n=36000):
    u = rng.random(n) ** 1.5; a = rng.random(n) * 6.28; r = R * (1 - u) ** .72 * (1 + .1 * np.sin(a * 6 + u * 9) + .07 * np.sin(a * 13)) * rng.uniform(.86, 1.03, n)
    p = np.c_[x + r * np.cos(a), y + r * np.sin(a), z + .1 + u * h]; leaves(p, .15, leafmat('thuja', ['#3f3a18', '#5d4f22', '#7b6430', '#54602a']), .45)
    tube([(x, y, z), (x, y, z + h * .9)], [R * .72, .05], mat('dark', (.02, .025, .01)), 12)

def bush(x, y, z, r, cols, n=9000, size=.12, aspect=.42, name='bush'):
    m = leafmat(name + cols[0], cols, .45); c = (x, y, z + r[2] * .85)
    leaves(ellipsoid(c, r, n), size, m, aspect); ball(c, .82, mat('dark', (.02, .025, .01)), scale=r)

def hedge(p0, p1, w, h, z, cols, dens=900, size=.11, fg=True, jag=.12):
    p0, p1 = np.array(p0, float), np.array(p1, float); L = np.linalg.norm(p1 - p0); d = (p1 - p0) / L; nrm = np.array([-d[1], d[0]])
    n = int(L * (2 * h + w) * dens / 1.0); s = rng.random(n) * (2 * h + w); t = rng.random(n) * L; j = rng.normal(0, .035, n) - rng.random(n) * .05
    wob = jag * (np.sin(t * 2.1) * .5 + np.sin(t * 5.3 + 1) * .3 + rng.random(n) * .4)
    side = np.where(s < h, -w / 2 - j, np.where(s < h + w, s - h - w / 2, w / 2 + j)); zz = np.where(s < h, s, np.where(s < h + w, h + j + wob, s - h - w))
    xy = p0 + d * t[:, None] + nrm * side[:, None]; zg = z(xy[:, 0], xy[:, 1]) if callable(z) else z
    leaves(np.c_[xy, zz + zg], size, leafmat('hedge' + cols[0], cols, .45), .42, name='siepe', fg=fg)
    k = max(2, int(L / 1.0)); a = math.atan2(d[1], d[0]); it = []
    for i in range(k):
        c = p0 + d * (i + .5) * L / k; g = z(c[0], c[1]) if callable(z) else z; it.append((c[0], c[1], g - .1, L / k + .02, w * .84, h * .95, a))
    boxes(it, mat('dark', (.02, .025, .01)), fg=fg, name='anima')

def bare_tree(x, y, z, h, R, bud='#a8a03a', twigs=1.0, droop=.5, maxd=5):
    segs = []; tips = []
    def grow(p, d, L, r, k):
        q = [p]; 
        for i in range(3):
            d = d + rng.normal(0, .16, 3) - np.array([0, 0, droop * .16 * max(0, k - 1)]); d /= np.linalg.norm(d); p = p + d * L / 3; q.append(p)
        segs.append((q, r)); 
        if k >= maxd - 2: tips.extend(q[1:])
        if k >= maxd: return
        for i in range(3 if k < 2 else int(2 + rng.random() * 1.4 * twigs)):
            e = d + rng.normal(0, .62, 3) + np.array([0, 0, .12 if k < 2 else 0]); s = math.hypot(p[0] - x, p[1] - y)
            if s > R * .75: e[:2] -= (p[:2] - [x, y]) / s * .7
            grow(p, e / np.linalg.norm(e), L * rng.uniform(.62, .85), r * .6, k + 1)
    b = np.array([x, y, z], float)
    grow(b, np.array([.08, 0, 1.]), h * .36, h * .055, 0)
    V, F, o = [], [], 0
    for q, r in segs:
        q = np.array(q); rr = r * np.linspace(1, .72, len(q)); t = np.gradient(q, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; n = 6 if r > .03 else 4
        a = np.cross(t, [.3, .5, .81]); a /= np.linalg.norm(a, axis=1)[:, None]; c = np.cross(t, a); w = np.linspace(0, 6.2832, n, endpoint=False)
        for i in range(len(q)): V.append(q[i] + rr[i] * (np.cos(w)[:, None] * a[i] + np.sin(w)[:, None] * c[i]))
        for i in range(len(q) - 1):
            for j in range(n): F.append([o + i * n + j, o + i * n + (j + 1) % n, o + (i + 1) * n + (j + 1) % n, o + (i + 1) * n + j])
        o += len(q) * n
    mesh('ramo', np.concatenate(V), np.array(F), BARKG(), smooth=True)
    tips = np.array(tips)
    if bud: leaves(np.repeat(tips, 2, 0) + rng.normal(0, .05, (2 * len(tips), 3)), .055, leafmat('bud' + bud, [bud, '#8b9a3c']), .6)
    return tips

def grass_blades(x, y, z, r, n, L, cols, name='pampas'):
    a = rng.random(n) * 6.28; k = rng.uniform(.25, 1, n); hh = L * rng.uniform(.6, 1, n); u = np.linspace(0, 1, 5); V = []
    for q in u:
        rr = r * k * q ** 1.4 + .1; zz = z + hh * (1.7 * q - 1.15 * q * q * k); wd = .016 * (1 - q * .85)
        c = np.c_[x + rr * np.cos(a), y + rr * np.sin(a), zz]; s = np.c_[-np.sin(a), np.cos(a), np.zeros(n)] * wd; V += [c - s, c + s]
    V = np.stack(V, 1).reshape(-1, 3); b = np.arange(n)[:, None] * 10
    F = np.concatenate([b + [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(4)]); mesh(name, V, F, leafmat(name + cols[0], cols))

def person(x, y, z, a=0, shirt=None, pants=None, arms=0, fg=True, s=1.0):
    shirt = shirt or rng.choice(['#d8342b', '#f2c230', '#2f6db5', '#f4f1e8', '#3c8a4e', '#e8762c', '#7a3f8c', '#2b2b33']); pants = pants or rng.choice(['#2c3a55', '#4a4a4a', '#7c6a50', '#1f1f24'])
    c, k = math.cos(a), math.sin(a); P = lambda u, v, w: (x + (u * c - v * k) * s, y + (u * k + v * c) * s, z + w * s)
    ms, mp = mat('sh' + shirt, hexc(shirt), .8), mat('pa' + pants, hexc(pants), .8); sk = mat('skin', hexc('#d9a382'), .6); hr = mat('hair' + str(rng.integers(3)), hexc(rng.choice(['#3a2a1c', '#6b4a2a', '#a9a39a'])), .8)
    for q in (-.09, .09): tube([P(q, 0, 0), P(q, 0, .8)], [.07, .09], mp, 7, fg)
    tube([P(0, 0, .75), P(0, 0, 1.1), P(0, 0, 1.42)], [.17, .19, .13], ms, 9, fg)
    for q in (-1, 1):
        e = P(q * .32, .16, 1.05 + arms * .55); h = P(q * (.24 + .12 * arms), .3, 1.0 + arms * .95); tube([P(q * .17, 0, 1.38), e, h], [.055, .05, .04], ms, 6, fg); ball(h, .05 * s, sk, fg, 1)
    ball(P(0, 0, 1.6), .125 * s, sk, fg); ball(P(0, -.03, 1.65), .125 * s, hr, fg)

# ---------------------------------------------------------------- render
def camera_ortho(V, W, H):
    e = math.radians(V['elev_deg']); c = Vector(V['center']); cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = V['width_m']; cam.clip_end = 500
    o = bpy.data.objects.new('cam', cam); o.location = c + Vector((0, -math.cos(e), math.sin(e))) * 80; o.rotation_euler = (math.pi / 2 - e, 0, 0)
    s = bpy.context.scene; s.collection.objects.link(o); s.camera = o; s.render.resolution_x = W; s.render.resolution_y = H; return o

def setup(samples, threads=0, look='AgX - Medium High Contrast', exposure=0):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles; c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = .03
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.max_bounces = 5; c.diffuse_bounces = 3; c.transparent_max_bounces = 8; s.render.use_persistent_data = True
    if threads: s.render.threads_mode = 'FIXED'; s.render.threads = threads
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = look; s.view_settings.exposure = exposure

def world(col, strength):
    w = bpy.data.worlds.new('w'); w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = (*col, 1); b.inputs[1].default_value = strength; bpy.context.scene.world = w; return w

def sun(elev, az, strength, col, angle=1.2):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = strength; l.color = col; l.angle = math.radians(angle); o = bpy.data.objects.new('sun', l)
    e, a = math.radians(elev), math.radians(az); d = Vector((math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e)))   # az da nord in senso orario
    o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); return o

def lamp(c, power, col, r=.15):
    l = bpy.data.lights.new('l', 'POINT'); l.energy = power; l.color = col; l.shadow_soft_size = r; o = bpy.data.objects.new('l', l); o.location = c; bpy.context.scene.collection.objects.link(o)

def render(path, fmt='PNG', alpha=False):
    s = bpy.context.scene; s.render.filepath = path; s.render.image_settings.file_format = fmt; s.render.image_settings.color_mode = 'RGBA' if alpha else 'RGB'; s.render.film_transparent = alpha
    bpy.ops.render.render(write_still=True)
