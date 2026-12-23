# The picture for shared links: a cat whose left half is laid from bricks and whose right half is carved from
# marble. Blender's Cycles draws it with real light. The title comes from tools/share.mjs.
#
# Usage:  python tools/share.py [width] [samples] [key=value ...], then node tools/share.mjs
#         python tools/share.py 800 24        shows a draft in a few seconds. The keys and their values stand in A
# Reads:  work/sit.ply (from python tools/ply.py work sit 400000), work/sit.npz and work/raw/sit-stone.*
# Writes: work/share.png
import bpy, json, math, os, sys, time, numpy as np, scipy.ndimage as nd, trimesh
from mathutils import Vector, Euler
from chip import use_graphics_chip
from scipy.spatial import ConvexHull

W = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'work') + '/'
out = W + 'share.png'
WIDE = int(sys.argv[1]) if len(sys.argv) > 1 else 2400
SAMPLES = int(sys.argv[2]) if len(sys.argv) > 2 else 320
A = dict(
    seam=0.024,
    view=0.535,
    aim_z=0.797,
    at=0.668,
    turn=-3.0,
    high=0.03,
    dist=2.8,
    sss=0.16,
    key=12,
    warm=8.5,
    rim=9,
    fill=0.9,
    back=18,
    wall=1.25,
    dof=10.0,
    chips=150,
    exposure=0.0,
    chisel=1,
    rough=1,
    gpu=1,
    brick=0.42,
    bricks=1,
    ragged=0.3,
    scatter=42,
    stay=0.66,
    eye=1,
    slit=1.0,
    vx=2.2,
    vy=9.1,
    vz=4.4,
    rough_=0.42,
    vein=0.95,
    kx=0.02,
    ky=-1.0,
    kz=2.35,
    ks=0.34,
)
for a in sys.argv[3:]:
    k, v = a.split('=')
    assert k in A, k
    A[k] = float(v)
a = type('A', (), A)
t0 = time.time()
say = lambda *x: print(f'{time.time() - t0:5.1f}s', *x, flush=True)
rng = np.random.default_rng(5)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
put = S.collection.objects.link
S.render.engine = 'CYCLES'
C = S.cycles
C.device = 'CPU'
if a.gpu:
    use_graphics_chip(S)
C.samples = SAMPLES
C.use_adaptive_sampling = True
C.adaptive_threshold = 0.015
C.use_denoising = True
C.max_bounces = 7
C.diffuse_bounces = 4
C.glossy_bounces = 3
C.transmission_bounces = 2
C.sample_clamp_indirect = 6
S.render.resolution_x = WIDE
S.render.resolution_y = round(WIDE * 630 / 1200)
S.render.resolution_percentage = 100
S.view_settings.view_transform = 'AgX'
S.view_settings.look = 'AgX - Medium High Contrast'
S.view_settings.exposure = a.exposure
# from the model, where y is up, to Blender, where z is up
to = lambda v: np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def lay(K):
    """Bricks over the sitting cat, course by course: center x y z, length, height, depth, row from the front, course. They are cut where the cat ends,
    and each front brick lies as high as the skin does there, so the face can still be read."""
    z = np.load(W + 'sit.npz')
    D, H, O = z['d'], float(z['h']), z['o']
    L, T, B = 0.09 * K, 0.04 * K, 0.0544 * K
    GAP = 0.0042 * K
    P, R, PITCH = L + GAP, B + GAP, T + GAP
    xs = O[0] + np.arange(D.shape[0]) * H
    zs = O[2] + np.arange(D.shape[2]) * H
    out = []
    mid = 0.045
    for k in range(int(1.03 / PITCH)):
        y0 = k * PITCH
        j = np.clip(((np.array([y0 + 0.15 * T, y0 + 0.85 * T]) - O[1]) / H).round().astype(int), 0, D.shape[1] - 1)
        M = D[:, j[0] : j[1] + 1, :].mean(1)
        IN = M < 0.0
        lab, n = nd.label(IN)  # e.g. 2 ears, or 2 legs and a tail
        for c in range(1, n + 1):
            G = lab == c
            wide = G.sum(1) * H > 0.3 * B
            q, m = nd.label(wide)
            for s in range(1, m + 1):
                i = np.where(q == s)[0]
                a, b = xs[i[0]] - H / 2, xs[i[-1]] + H / 2
                if b - a < 0.22 * L:
                    continue
                off = mid + (k % 2) * P / 2
                first = int(np.floor((a - off) / P))
                cuts = (
                    [a]
                    + [off + t * P for t in range(first + 1, first + 40) if a + 0.2 * L < off + t * P < b - 0.2 * L]
                    + [b]
                )
                for u, w in zip(cuts, cuts[1:]):
                    col = (xs >= u) & (xs <= w)
                    g = G[col]
                    g = g[g.any(1)]
                    if not len(g):
                        continue
                    front = np.percentile([zs[np.where(r)[0][-1]] for r in g], 88) + H / 2 + 0.0015
                    back = np.percentile([zs[np.where(r)[0][0]] for r in g], 38) - H / 2
                    rows = max(1, int(np.ceil((front - back) / R - 0.35)))
                    for r in range(rows):
                        out.append(((u + w) / 2, y0 + T / 2, front - B / 2 - r * R, w - u - GAP, T, B, r, k))
    b = np.array(out)
    say(len(b), 'bricks')
    return b, L, T, B


# ---- materials
def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    l = m.node_tree.links
    b = n['Principled BSDF']

    def add(kind, **k):
        x = n.new('ShaderNode' + kind)
        for q, v in k.items():
            if hasattr(x, q) and q not in ('Scale',):
                setattr(x, q, v)
            else:
                x.inputs[q].default_value = v
        return x

    def ramp(src, *stops):
        r = n.new('ShaderNodeValToRGB')
        e = r.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for i, (p, c) in enumerate(stops):
            e[i].position = p
            e[i].color = (*c, 1) if isinstance(c, tuple) else (c, c, c, 1)
        l.new(src, r.inputs[0])
        return r.outputs[0]

    def mix(f, x, y, kind='MIX'):
        q = n.new('ShaderNodeMix')
        q.data_type = 'RGBA'
        q.blend_type = kind
        for i, v in ((0, f), (6, x), (7, y)):
            if isinstance(v, (int, float)):
                q.inputs[i].default_value = v
            elif isinstance(v, tuple):
                q.inputs[i].default_value = (*v, 1)
            else:
                l.new(v, q.inputs[i])
        return q.outputs[2]

    return m, b, l, add, ramp, mix


def marble(name, rough):
    m, b, l, add, ramp, mix = material(name)
    co = add('TexCoord').outputs['Object']
    mv = add('Mapping')
    mv.inputs['Location'].default_value = (a.vx, a.vy, a.vz)
    l.new(co, mv.inputs[0])
    co = mv.outputs[0]
    big = add('TexNoise', Scale=2.6, Detail=9.0, Roughness=0.62, Distortion=0.9)
    l.new(co, big.inputs['Vector'])
    cloud = ramp(big.outputs[0], (0.30, (0.62, 0.61, 0.60)), (0.52, (0.86, 0.85, 0.83)), (0.75, (0.90, 0.89, 0.865)))
    v1 = add('TexNoise', Scale=1.9, Detail=7.0, Roughness=0.56, Distortion=2.4)
    l.new(co, v1.inputs['Vector'])
    vein = ramp(v1.outputs[0], (0.478, 0.0), (0.497, 1.0), (0.503, 1.0), (0.525, 0.0))
    v2 = add('TexNoise', Scale=5.4, Detail=6.0, Roughness=0.6, Distortion=1.7)
    l.new(co, v2.inputs['Vector'])
    fine = ramp(v2.outputs[0], (0.487, 0.0), (0.499, 0.55), (0.511, 0.0))
    c = mix(ramp(vein, (0.0, 0.0), (1.0, a.vein)), cloud, (0.40, 0.41, 0.43))
    c = mix(ramp(fine, (0.0, 0.0), (1.0, a.vein * 0.8)), c, (0.52, 0.52, 0.53))
    c = c if rough else mix(add('Attribute', attribute_name='dark').outputs['Fac'], c, (0.020, 0.015, 0.012))
    l.new(c, b.inputs['Base Color'])
    b.inputs['Specular IOR Level'].default_value = 0.5
    if a.sss:
        b.inputs['Subsurface Weight'].default_value = a.sss * (0.6 if rough else 1)
        b.inputs['Subsurface Radius'].default_value = (1.0, 0.92, 0.80)
        b.inputs['Subsurface Scale'].default_value = 0.012
    grain = add('TexNoise', Scale=150.0 if rough else 90.0, Detail=6.0, Roughness=0.7)
    l.new(co, grain.inputs['Vector'])
    if rough:
        b.inputs['Roughness'].default_value = 0.82
        w = add('TexWave', Scale=26.0, Distortion=2.2, Detail=3.0)
        w.inputs['Detail Scale'].default_value = 1.4
        r = add('Mapping')
        r.inputs['Rotation'].default_value = (0.4, 0.9, 0.5)
        l.new(co, r.inputs[0])
        l.new(r.outputs[0], w.inputs['Vector'])
        lump = add('TexNoise', Scale=30.0, Detail=8.0, Roughness=0.68)
        l.new(co, lump.inputs['Vector'])
        h = mix(0.86, w.outputs['Color'], lump.outputs[0])
        h = mix(0.25, h, grain.outputs[0])
        bump = add('Bump', Strength=0.95, Distance=0.0045)
    else:
        l.new(ramp(big.outputs[0], (0.3, a.rough_ + 0.06), (0.7, a.rough_ - 0.06)), b.inputs['Roughness'])
        h = grain.outputs[0]
        bump = add('Bump', Strength=0.10, Distance=0.0012)
    l.new(h, bump.inputs['Height'])
    l.new(bump.outputs[0], b.inputs['Normal'])
    return m


def clay():
    m, b, l, add, ramp, mix = material('clay')
    tone = add('Attribute', attribute_name='tone').outputs['Fac']
    own = add('Attribute', attribute_name='own').outputs['Vector']
    base = ramp(
        tone,
        (0.0, (0.200, 0.052, 0.026)),
        (0.22, (0.330, 0.092, 0.042)),
        (0.5, (0.440, 0.135, 0.060)),
        (0.78, (0.520, 0.190, 0.090)),
        (1.0, (0.60, 0.285, 0.150)),
    )
    n1 = add('TexNoise', Scale=36.0, Detail=8.0, Roughness=0.7)
    l.new(own, n1.inputs['Vector'])
    c = mix(ramp(n1.outputs[0], (0.35, 0.75), (0.62, 0.0)), base, (0.150, 0.042, 0.022))
    n2 = add('TexNoise', Scale=120.0, Detail=4.0, Roughness=0.75)
    l.new(own, n2.inputs['Vector'])
    c = mix(ramp(n2.outputs[0], (0.60, 0.0), (0.70, 0.55)), c, (0.68, 0.45, 0.31))
    n3 = add('TexNoise', Scale=15.0, Detail=9.0, Roughness=0.72)
    l.new(own, n3.inputs['Vector'])
    c = mix(ramp(n3.outputs[0], (0.57, 0.0), (0.74, 0.42)), c, (0.70, 0.62, 0.55))
    l.new(c, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.88
    b.inputs['Specular IOR Level'].default_value = 0.3
    h = mix(0.5, n1.outputs[0], n2.outputs[0])
    bump = add('Bump', Strength=0.8, Distance=0.0022)
    l.new(h, bump.inputs['Height'])
    l.new(bump.outputs[0], b.inputs['Normal'])
    return m


def plain(name, color, rough, metal=0.0, bump=0.0, scale=60.0):
    m, b, l, add, ramp, mix = material(name)
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if bump:
        co = add('TexCoord').outputs['Object']
        n = add('TexNoise', Scale=scale, Detail=8.0, Roughness=0.7)
        l.new(co, n.inputs['Vector'])
        q = add('Bump', Strength=bump, Distance=0.003)
        l.new(n.outputs[0], q.inputs['Height'])
        l.new(q.outputs[0], b.inputs['Normal'])
    return m


SMOOTH, ROUGH, CLAY = marble('smooth', 0), marble('rough', 1), clay()


def mesh(name, v, f, mats, smooth=False, index=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.tolist(), [], f.tolist() if hasattr(f, 'tolist') else f)
    [me.materials.append(m) for m in mats]
    me.polygons.foreach_set('use_smooth', np.full(len(me.polygons), smooth))
    if index is not None:
        me.polygons.foreach_set('material_index', index)
    me.update()
    o = bpy.data.objects.new(name, me)
    put(o)
    return o


# ---- the cat: the same body all through, marble on the right, mortar under the bricks on the left
bpy.ops.wm.ply_import(filepath=W + 'sit.ply')
o = bpy.context.object
me = o.data
n = len(me.vertices)
v = np.empty(n * 3, 'f')
me.vertices.foreach_get('co', v)
v = v.reshape(-1, 3)
f = np.empty(len(me.loops), 'i')
me.loops.foreach_get('vertex_index', f)
f = f.reshape(-1, 3)
nr = np.empty(n * 3, 'f')
me.vertices.foreach_get('normal', nr)
nr = nr.reshape(-1, 3)
bpy.data.objects.remove(o)


# An eye for the marble half: an almond with 2 lids and a slit, cut into the skin. The skin is made finer there
# first.
def finer(v, f, box):
    c = v[f].mean(1)
    hit = np.where(
        (c[:, 0] > box[0]) & (c[:, 0] < box[1]) & (c[:, 1] > box[2]) & (c[:, 1] < box[3]) & (c[:, 2] > 0.02)
    )[0]
    v2, f2 = trimesh.remesh.subdivide(v, f, face_index=hit)
    return np.asarray(v2), np.asarray(f2)


if a.eye:
    for _ in range(3):
        v, f = finer(v, f, (0.066, 0.152, 0.822, 0.884))
    v, f = finer(v, f, (0.0, 0.06, 0.755, 0.815))
    nr = np.array(trimesh.Trimesh(v, f, process=False).vertex_normals)
    nr = nr if (nr * (v - v.mean(0))).sum(1).mean() > 0 else -nr
    f = f.astype('i')
    n = len(v)
    cx, cy, tilt, wa, up, dn = 0.1085, 0.8505, math.radians(19), 0.0315, 0.0128, 0.0098
    dx, dy = v[:, 0] - cx, v[:, 1] - cy
    q1 = dx * math.cos(tilt) + dy * math.sin(tilt)
    q2 = -dx * math.sin(tilt) + dy * math.cos(tilt)
    t = np.clip(1 - (q1 / wa) ** 2, 0, 1)
    lid_u, lid_d = up * t**0.85, -dn * t**0.75
    inside = np.minimum(lid_u - q2, q2 - lid_d)
    inside = np.where(np.abs(q1) < wa, inside, -np.hypot(np.abs(q1) - wa, q2))
    face = (v[:, 2] > 0.02) & (np.abs(dx) < 0.06) & (np.abs(dy) < 0.05)
    bulge = np.clip(1 - (q1 / (wa * 0.95)) ** 2 - (q2 / 0.0145) ** 2, 0, 1) ** 0.5
    ball = np.where(
        inside > 0, -0.0062 * np.clip(inside / 0.0022, 0, 1) + 0.0068 * bulge * np.clip(inside / 0.003, 0, 1), 0
    )
    ridge = np.where(inside <= 0, 0.0026 * np.exp(-(((inside + 0.0022) / 0.0024) ** 2)), 0)
    crease = np.where(q2 > 0, -0.0020 * np.exp(-(((inside + 0.0088) / 0.0016) ** 2)), 0) * np.clip(t * 2, 0, 1)
    slit = (
        -0.0042
        * np.clip(1 - np.abs(q1 + 0.001) / (0.0032 * np.sqrt(np.clip(1 - (q2 / 0.0098) ** 2, 0, 1)) + 1e-6), 0, 1)
        ** 0.6
        * (inside > 0.0012)
    )
    v = v + nr * ((ball + ridge + crease + slit * a.slit) * face)[:, None]
    nr = np.array(trimesh.Trimesh(v, f, process=False).vertex_normals)
seam = lambda y: a.seam + 0.010 * np.sin(y * 21.0) + 0.006 * np.sin(y * 57.0 + 1.0)  # where the bricks end, by height
left = v[f].mean(1)
soft = lambda q: np.clip(q, 0, 1) ** 2 * (3 - 2 * np.clip(q, 0, 1))
x, y = v[:, 0], v[:, 1]
front = v[:, 2] > 0
# the eye of the brick half
gap = (
    soft((0.0125 - np.abs(y - 0.851)) / 0.004)
    * soft((x + 0.070) / 0.006)
    * soft((0.004 - x) / 0.008)
    * front
    * (a.bricks > 0)
)
w = v - nr * (0.013 * np.clip((seam(y) - 0.006 - x) / 0.016, 0, 1) + 0.030 * gap)[:, None]
dark = np.maximum(soft((seam(y) - 0.030 - x) / 0.012), soft(gap * 1.6)) * (a.bricks > 0)
# behind the bricks there is no body, so nothing of it looks out where a brick is missing. Only the eye keeps its
# dark ground
f = f[~((x < seam(y) - 0.050) & (np.abs(y - 0.851) > 0.022))[f].any(1)] if a.bricks else f
CAT = mesh('cat', to(w), f, [SMOOTH], True)
q = CAT.data.attributes.new('dark', 'FLOAT', 'POINT')
q.data.foreach_set('value', dark.astype('f'))
say('the cat')


# ---- the bricks
def box(size, bevel):  # a brick with worn edges, as 24 corners and 26 faces
    q = np.array([[sx, sy, sz] for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)], float) * size / 2
    pts = []
    ids = {}
    for i, c in enumerate(q):
        for ax in range(3):
            p = c.copy()
            s = np.sign(c)
            [p.__setitem__(k, c[k] - s[k] * bevel) for k in range(3) if k != ax]
            ids[i, ax] = len(pts)
            pts.append(p)
    pts = np.array(pts)
    return pts, [list(map(int, h)) for h in faces_of(pts)]


def faces_of(p):
    h = ConvexHull(p)
    groups = {}
    for s, e in zip(h.simplices, h.equations):
        groups.setdefault(tuple(np.round(e, 4)), set()).update(s)
    res = []
    for e, ids in groups.items():
        ids = list(ids)
        c = p[ids].mean(0)
        nrm = np.array(e[:3])
        u = p[ids[0]] - c
        u /= np.linalg.norm(u)
        w_ = np.cross(nrm, u)
        res.append([ids[k] for k in np.argsort([math.atan2((p[i] - c) @ w_, (p[i] - c) @ u) for i in ids])])
    return res


B, LONG, TALL, DEEP = lay(a.brick)
far = B[:, 0] - seam(B[:, 1])
keep = far < 0.002 + rng.normal(size=len(B)) * 0.005
front, courses = B[:, 6] == 0, np.unique(B[:, 7])[np.argsort([-B[B[:, 7] == c, 1].mean() for c in np.unique(B[:, 7])])]
end = B[:, 0] + B[:, 3] / 2 - seam(B[:, 1])
# the edge beside the marble is ragged, but every course reaches the marble, so there is no dark gap between them
for c in courses:
    i = np.where(front & (B[:, 7] == c))[0]
    i = i[np.argsort(far[i])]
    on = [k for k in i if keep[k]]
    if len(on) > 1 and rng.random() < a.ragged and end[on[-2]] > -0.020:
        keep[on[-1]] = False
        on = on[:-1]
    if on and end[on[-1]] < -0.020 and len(i) > len(on) and far[i[len(on)]] < 0.06:
        keep[i[len(on)]] = True
EYE = np.array([-0.024, 0.851])
b0, b1 = B[:, 0] - B[:, 3] / 2, B[:, 0] + B[:, 3] / 2
hole = (np.abs(B[:, 1] - EYE[1]) < TALL * 0.56) & (b1 > EYE[0] - 0.012) & (b0 < EYE[0] + 0.012) & (B[:, 6] < 4)
keep &= ~hole
say('the hole for the eye', int(hole.sum()), 'bricks')
# Some bricks are still on their way. Each comes nearly level, at the height of its own empty place, so the eye sees
# where it belongs. The stone on the other side flies without any order
# course from the top, how far to the left, higher, nearer, turned
COMING = [
    (2, 0.095, 0.010, 0.02, -0.05),
    (4, 0.195, 0.006, 0.04, 0.07),
    (6, 0.050, 0.000, 0.01, -0.02),
    (10, 0.100, 0.004, 0.02, 0.05),
    (13, 0.045, 0.001, 0.01, -0.03),
    (15, 0.135, 0.008, 0.03, 0.07),
    (19, 0.072, 0.003, 0.02, -0.04),
]
air = []
for n, away, up, near, turn in COMING:
    i = np.where(keep & (B[:, 7] == courses[n]))[0]
    q = B[i[np.argmin(B[i, 0] - B[i, 3] / 2)]].copy()
    gone = keep & (B[:, 7] == courses[n]) & (np.abs(B[:, 0] - q[0]) < LONG * 0.5)
    keep &= ~gone
    air.append((q[0] - away, q[1] + up, max(q[2], 0.02) + near, turn))
    say('course', n, 'gives', int(gone.sum()), 'bricks')
B = B[keep]


def bricks(rows, name):
    V, F, tone, own = [], [], [], []
    k = 0
    shapes = {}
    for x, y, zz, lo, ta, de, R in rows:
        key = round(lo, 4)
        if key not in shapes:
            shapes[key] = box(np.array([key, ta, de]), 0.0010)
        p, fc = shapes[key]
        p = p + rng.normal(size=p.shape) * 0.0002
        g = (
            np.array(R)
            if R is not None
            else np.array(Euler((rng.normal() * 0.010, rng.normal() * 0.012, rng.normal() * 0.008)).to_matrix())
        )
        q = p @ g.T + (x, y, zz)
        V.append(to(q))
        F += [[i + k for i in h] for h in fc]
        t = np.clip(rng.beta(2.2, 2.2), 0, 1)
        tone += [t] * len(p)
        own.append(p + rng.random(3) * 40)
        k += len(p)
    o = mesh(name, np.concatenate(V), F, [CLAY])
    q = o.data.attributes.new('tone', 'FLOAT', 'POINT')
    q.data.foreach_set('value', np.array(tone, 'f'))
    q = o.data.attributes.new('own', 'FLOAT_VECTOR', 'POINT')
    q.data.foreach_set('vector', np.concatenate(own).astype('f').ravel())
    return o


jit = rng.normal(size=(len(B), 3)) * (0.0003, 0.0002, 0.0009)
if a.bricks:
    bricks([(b[0] + j[0], b[1] + j[1], b[2] + j[2], b[3], b[4], b[5], None) for b, j in zip(B, jit)], 'laid')
    say(len(B), 'bricks')

# the bricks that are on their way
if a.bricks:
    bricks(
        [(x, y, zz, LONG, TALL, DEEP, Euler((turn * 0.6, turn * 2.2, turn)).to_matrix()) for x, y, zz, turn in air],
        'air',
    )

# ---- the rest of the block: the essay's own pieces of stone, as they lie around the cat
doc = json.load(open(W + 'raw/sit-stone.json'))
raw = open(W + 'raw/sit-stone.bin', 'rb').read()
q = doc['meshes']['pieces']
at_ = q['attributes']
g = lambda k, t: np.frombuffer(raw, t, at_[k]['count'] * at_[k]['size'], at_[k]['at']).reshape(-1, at_[k]['size'])
PV = g('position', np.uint16)[:, :3] / 65535 * at_['position']['scale'] + at_['position']['offset']
PW = g('piece', np.uint16)[:, 0].astype(int)
PI = np.frombuffer(raw, np.uint32, q['index']['count'], q['index']['at']).reshape(-1, 3)
PM = np.array(doc['meta']['pieces'])
if a.rough:
    c = PM[:, 1:4]
    stays = (
        (PM[:, 0] >= 1)
        & (c[:, 1] < a.stay - 0.35 * np.clip(0.16 - c[:, 0], 0, 1))
        & (c[:, 0] > seam(c[:, 1]) + 0.022)
        & ~((PM[:, 0] == 1) & (c[:, 1] > a.stay - 0.14))
    )
    fi = PI[stays[PW[PI[:, 0]]]]
    used, inv = np.unique(fi, return_inverse=True)
    mesh('rest', to(PV[used]), inv.reshape(-1, 3), [ROUGH])
    say(int(stays.sum()), 'pieces stay')

# ---- chips and dust that fly off where the chisel stands
rng = np.random.default_rng(int(a.scatter))  # another number gives another scatter
HIT = np.array([0.152, 0.700, 0.165])
WAY = np.array([0.60, 0.58, 0.42])
WAY = WAY / np.linalg.norm(WAY)
small = [i for i in np.where((PM[:, 0] == 2) & (PM[:, 5] > 0.012) & (PM[:, 5] < 0.05))[0]]
shards = {}


def shard(i):
    if i not in shards:
        fi = PI[PW[PI[:, 0]] == i]
        used, inv = np.unique(fi, return_inverse=True)
        v = PV[used] - PV[used].mean(0)
        shards[i] = (v / np.linalg.norm(v, axis=1).max(), inv.reshape(-1, 3))
    return shards[i]


V, F, k = [], [], 0
for i in range(int(a.chips)):
    r = min(0.024, 0.0022 * rng.pareto(1.2) + 0.0024)
    u = rng.normal(size=3) * (0.50, 0.50, 0.45) + (0.95, 0.40, 0.30)
    u /= np.linalg.norm(u)
    far_ = abs(rng.normal()) * 0.27 + 0.03
    at_c = HIT + u * far_ + (0, -0.5 * far_**2, 0)
    along = (at_c - HIT) @ WAY
    off = np.linalg.norm(at_c - HIT - WAY * along)
    if (
        (at_c[0] < 0.185 and at_c[1] > 0.69 and far_ > 0.02)
        or (along > 0.035 and off < 0.034 + r)
        or (r > 0.006 and at_c[1] > 0.90 and at_c[0] < 0.30)
    ):
        continue
    p, fc = shard(small[rng.integers(len(small))])
    p = p * r @ np.array(Euler(tuple(rng.uniform(0, 6.28, 3))).to_matrix()).T
    V.append(to(p + at_c))
    F.append(fc + k)
    k += len(p)
if a.chips:
    mesh('chips', np.concatenate(V), np.concatenate(F), [ROUGH])
V, F, k = [], [], 0
for i in range(int(a.chips * 9)):
    u = rng.normal(size=3) * (0.6, 0.6, 0.5) + (0.85, 0.4, 0.3)
    u /= np.linalg.norm(u)
    p = rng.normal(size=(4, 3)) * rng.uniform(0.0003, 0.0011)
    far_ = abs(rng.normal()) * 0.22
    if (HIT + u * far_)[0] < 0.180 and (HIT + u * far_)[1] > 0.70:
        continue
    V.append(to(p + HIT + u * far_ + (0, -0.35 * far_**2, 0)))
    F += [[k, k + 1, k + 2], [k, k + 2, k + 3], [k, k + 3, k + 1], [k + 1, k + 3, k + 2]]
    k += 4
if a.chips:
    mesh('dust', np.concatenate(V), F, [ROUGH])

# ---- the chisel
if a.chisel:
    STEEL = plain('steel', (0.36, 0.35, 0.34), 0.33, 1.0, 0.25, 300.0)
    rings = []
    N = 8
    for s, wx, wy in (
        (0, 0.0165, 0.0006),
        (0.004, 0.0166, 0.0013),
        (0.045, 0.0150, 0.0060),
        (0.075, 0.0118, 0.0112),
        (0.10, 0.0112, 0.0112),
        (0.365, 0.0112, 0.0112),
        (0.373, 0.0128, 0.0128),
        (0.380, 0.0136, 0.0132),
        (0.383, 0.0118, 0.0114),
    ):
        ang = (np.arange(N) + 0.5) / N * 2 * np.pi
        k_ = 1 / np.cos(np.pi / N)
        rings.append(
            np.stack(
                [np.clip(np.cos(ang) * k_ * wx, -wx, wx), np.clip(np.sin(ang) * k_ * wy, -wy, wy), np.full(N, s)], 1
            )
        )
    v_ = np.concatenate(rings)
    m_ = len(rings)
    f_ = [
        [i * N + j, i * N + (j + 1) % N, (i + 1) * N + (j + 1) % N, (i + 1) * N + j]
        for i in range(m_ - 1)
        for j in range(N)
    ] + [list(range(N))[::-1], [(m_ - 1) * N + j for j in range(N)]]
    c = mesh('chisel', v_, f_, [STEEL])
    way = Vector(to(WAY)).normalized()
    c.rotation_mode = 'QUATERNION'
    c.rotation_quaternion = way.to_track_quat('Z', 'Y') @ Euler((0, 0, 0.5)).to_quaternion()
    c.location = Vector(to(HIT)) - way * 0.004
    b_ = c.modifiers.new('b', 'BEVEL')
    b_.width = 0.0008
    b_.segments = 2

# ---- the wall
WALL = plain('wall', (0.030, 0.0265, 0.024), 0.92, 0.0, 0.55, 7.0)
mesh(
    'wall',
    np.array([[-6, a.wall, -3], [6, a.wall, -3], [6, a.wall, 5], [-6, a.wall, 5]], float),
    [[0, 1, 2, 3]],
    [WALL],
)


# ---- light
def area(at, aim, sx, sy, power, color, spread=70):
    q = bpy.data.lights.new('l', 'AREA')
    q.shape = 'RECTANGLE'
    q.size = sx
    q.size_y = sy
    q.energy = power
    q.color = color
    q.spread = math.radians(spread)
    x = bpy.data.objects.new('l', q)
    put(x)
    x.location = at
    x.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    return x


head = (0.05, -0.05, 0.80)
# daylight from above. It draws the eye, the nose and the mouth
area((a.kx, a.ky, a.kz), head, a.ks, a.ks, a.key, (1.0, 0.97, 0.93))
area((-1.55, -0.70, 1.05), head, 0.45, 1.0, a.warm, (1.0, 0.66, 0.42))  # a warm light from the left, along the bricks
area((-0.80, 0.95, 1.55), head, 0.35, 0.9, a.rim, (1.0, 0.76, 0.56))
area((1.25, 0.75, 1.15), head, 0.30, 0.9, a.rim * 0.9, (0.80, 0.89, 1.0))
area((0.4, -2.7, 0.7), head, 1.6, 1.2, a.fill, (0.96, 0.97, 1.0))
sp = bpy.data.lights.new('s', 'SPOT')
sp.energy = a.back
sp.spot_size = math.radians(64)
sp.spot_blend = 1.0
sp.color = (1.0, 0.74, 0.54)
so = bpy.data.objects.new('s', sp)
put(so)
so.location = (0.10, 0.55, 1.65)
so.rotation_euler = (Vector((0.12, a.wall, 0.86)) - Vector((0.10, 0.55, 1.65))).to_track_quat('-Z', 'Y').to_euler()
wd = bpy.data.worlds.new('w')
S.world = wd
wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs[0].default_value = (0.020, 0.019, 0.020, 1)

# ---- the camera: `view` is how much of the height it sees, `at` is where the head stands across the picture
cam = bpy.data.cameras.new('c')
co = bpy.data.objects.new('c', cam)
put(co)
S.camera = co
cam.sensor_width = 36
full = a.view * 1200 / 630
cam.lens = 36 * a.dist / full
th = math.radians(a.turn)
aim = Vector((0.045, -0.05, a.aim_z))
cv = aim + Vector((math.sin(th) * a.dist, -math.cos(th) * a.dist, a.high * a.dist))
co.location = cv
co.rotation_euler = (aim - cv).to_track_quat('-Z', 'Y').to_euler()
cam.shift_x = 0.5 - a.at
cam.dof.use_dof = a.dof > 0
cam.dof.focus_distance = a.dist - 0.16
cam.dof.aperture_fstop = max(0.1, a.dof)
S.render.image_settings.file_format = 'PNG'
S.render.image_settings.color_depth = '16'
S.render.filepath = out
say('render')
bpy.ops.render.render(write_still=True)
say('done')
