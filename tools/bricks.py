# The cats of clay bricks: 1 big cat laid course by course over the sitting cat, and 4 small ones.
# Each brick has its home (center, turn), its size, its order, the shade of its 6 sides, and its path when all
# falls apart. Blender's rigid body physics works out that fall.
#
# Usage:  python tools/bricks.py, then node tools/pack.mjs bricks
#         python tools/bricks.py --again      works out the fall of the big cat again too. Else it takes the kept one
#         python tools/bricks.py --still      leaves the falls out, for a quick look at the bricks
#         python tools/bricks.py --show       draws the bricks as text in the terminal, from the last work/raw/bricks.*
#                                             Add pull=1 fall=.16 for 1 moment, cat=4 for 1 cat large, play=1 for a film
# Reads:  work/sit.npz
# Writes: work/raw/bricks.* and work/bricks-fall.npz
import json, multiprocessing, os, sys, time, numpy as np, scipy.ndimage as nd, trimesh
from raw import save

W = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'work')
z = np.load(f'{W}/sit.npz')
D, H, O = z['d'], float(z['h']), z['o']
# a full brick and the mortar
L, T, B = 0.09, 0.04, 0.0544
GAP = 0.0016
PITCH = T + GAP
T0 = time.time()
say = lambda *a: print(f'{time.time() - T0:6.1f}s', *a, flush=True)
rng = np.random.default_rng(12)


def slice_at(y0, scale):  # what the cat covers in 1 course, as a map over x and z
    ys = (y0 + T * np.array([0.2, 0.5, 0.8])) / scale
    ks = np.clip(np.round((ys - O[1]) / H).astype(int), 0, D.shape[1] - 1)
    return D[:, ks, :].mean(1) * scale


def cut_row(a, b, late, inside):
    """Fills a to b with full bricks and half bricks. `late` rows start with a half, so the joints of 2 courses never meet."""
    P = L + GAP
    m = round((b - a) / P * 2)
    if m < 1:
        return [((a + b) / 2, P / 2 - GAP)] if b - a > 0.3 * P else []
    cuts = [1] if m == 1 or (late and not (inside and m % 2 == 0)) else []
    m -= sum(cuts)
    cuts += [2] * (m // 2) + [1] * (m % 2)
    at = (a + b) / 2 - sum(cuts) * P / 4
    out = []
    for c in cuts:
        out.append((at + c * P / 4, c * P / 2 - GAP))
        at += c * P / 2
    return out


def course(k, scale):
    """The bricks of course k: (x, z, long side, turned)."""
    S = slice_at(k * PITCH, scale)
    h = H * scale
    o = O * scale
    lab, n = nd.label(S < 0)
    out = []
    for c in range(1, n + 1):
        m = lab == c
        area = m.sum() * h * h
        if area < 0.35 * L * B:
            continue
        xs, zs = np.where(m)
        wide = np.ptp(xs) * h
        turned = wide < 0.078 or (k % 5 == 3 and wide > 0.2 and k * PITCH < 0.66 * scale)
        # M: along the brick, across the rows
        M = m.T if turned else m
        axis = 0 if turned else 2
        rows = zs if not turned else xs
        lo, hi = rows.min() * h, (rows.max() + 1) * h
        R = B + GAP
        count = max(1, round((hi - lo) / R))
        start = (lo + hi) / 2 - count * R / 2
        for r in range(count):
            a, b = start + r * R, start + (r + 1) * R
            band = M[:, max(0, int(a / h)) : max(1, int(b / h))]
            full = band.mean(1) > 0.45
            q, w = nd.label(full)
            at = a + R / 2 + o[axis]
            off = o[0 if not turned else 2]
            for s in range(1, w + 1):
                i = np.where(q == s)[0]
                for x, long in cut_row(i.min() * h + off, (i.max() + 1) * h + off, (k + r) % 2, 0 < r < count - 1):
                    out.append((at, x, long, 1) if turned else (x, at, long, 0))
    return out


def cat(scale, courses, extra=(), skip=lambda k, b: False):
    rows = [[b for b in course(k, scale) if not skip(k, b)] for k in range(courses)]
    for k, x, zz, long, turned, *r in extra:
        while len(rows) <= k:
            rows.append([])
        rows[k].append((x, zz, long, turned, *r))
    return rows


def lay(rows, sloppy=1.0):
    """Real places: a bit uneven, from the ground up, in each course from the back to the front."""
    out = []
    for k, row in enumerate(rows):
        for b in sorted(row, key=lambda b: b[1] + b[0] * 0.02):
            x, zz, long, turned, tall, yaw, deep, taper, up = (*b, *(T, 0.0, B, 0.0, 0.0)[len(b) - 4 :])
            j = rng.normal(size=3) * sloppy
            out.append(
                (
                    x + j[0] * 0.0006,
                    k * PITCH + tall / 2 + up,
                    zz + j[1] * 0.0010,
                    turned * np.pi / 2 + yaw + np.clip(j[2], -2, 2) * 0.009,
                    long,
                    tall,
                    deep,
                    taper,
                )
            )
    return np.array(out)


P2 = (L + GAP) / 2
HALF = P2 - GAP
ROW = B + GAP


def line(k, zz, halves, mid=0.0, late=0, tall=T):  # a row of so many half bricks, set around `mid`
    return [(k, x + mid, zz, long, 0, tall) for x, long in cut_row(-halves * P2 / 2, halves * P2 / 2, late, False)]


def pair(k, x, zz, long, turned=0, tall=T, mid=0.0, yaw=0.0, deep=B, taper=0.0, up=0.0):
    return [
        (k, mid - x, zz, long, turned, tall, -yaw, deep, taper, up),
        (k, mid + x, zz, long, turned, tall, yaw, deep, taper, up),
    ]


def stack(k, *rows):
    return [b for i, (zz, halves) in enumerate(rows) for b in line(k, zz, halves, 0.0, (k + i) % 2)]


def block(k, mid, *r):
    return [b for i, (zz, halves) in enumerate(r) for b in line(k, zz, halves, mid, (k + i) % 2)]


def turned(row, x, zz, a):  # the same bricks around another place, looking another way
    c, s = np.cos(a), np.sin(a)
    full = [(*b, *(T, 0.0, B, 0.0, 0.0)[len(b) - 5 :]) for b in row]
    return [
        (k, x + p * c + q * s, zz - p * s + q * c, long, t, tall, yaw + a, deep, taper, up)
        for k, p, q, long, t, tall, yaw, deep, taper, up in full
    ]


# bricks on a circle, each looks outward. Angle 0 is the side of the reader
def ring(k, x, zz, r, angles, long=HALF, deep=0.042):
    return [(k, x - r * np.sin(a), zz + r * np.cos(a), long, 0, T, -a, deep) for a in angles]


def tail(way, *more):  # bricks on the ground along a bent line
    return [(0, x, zz, long, 0, T, yaw) for x, zz, yaw, long in way] + list(more)


def big_head(m=0.052, z0=0.293):
    """The head of the big cat by hand: a chin, 2 cheeks, a nose between 2 shaded eyes, a brow set back, and ears cut to a point."""
    r = [z0 - i * ROW for i in range(5)]
    one = lambda k, zz, long, deep=B, turned=0, tall=T, taper=0.0: [(k, m, zz, long, turned, tall, 0.0, deep, taper)]
    out = [*one(17, r[0] - 0.012, L), *line(17, r[1], 4, m, 1), *line(17, r[2], 4, m), *line(17, r[3], 3, m, 1)]
    out += [
        *pair(18, P2 / 2, r[0], HALF, mid=m),
        *line(18, r[1], 3, m),
        *pair(18, 2 * P2, r[1], HALF, mid=m),
        *line(18, r[2], 5, m, 1),
        *line(18, r[3], 4, m),
    ]
    out += [
        *one(19, 0.264, L, 0.036, 1),
        *pair(19, 2 * P2, r[1], HALF, mid=m),
        *pair(19, 0.0435, 0.2195, 0.048, mid=m, deep=0.020),
        *line(19, r[2], 5, m),
        *line(19, r[3], 4, m, 1),
    ]
    out += [
        *one(20, r[1] - 0.0075, HALF, B - 0.015),
        *pair(20, 1.5 * P2, r[1] - 0.0075, L, mid=m, deep=B - 0.015),
        *line(20, r[2], 6, m),
        *line(20, r[3], 4, m),
    ]
    out += [*one(21, r[2] + 0.024, 0.082), *one(21, r[2] - 0.033, 0.082), *line(21, r[3] - 0.004, 3, m, 1)]
    for k, x, long, tall, deep, taper in (
        (21, 0.088, 0.098, T, 0.052, 0.15),
        (22, 0.094, 0.081, T, 0.044, 0.30),
        (23, 0.101, 0.056, T, 0.034, 0.80),
    ):
        out += pair(k, x, r[2] + 0.016, long, tall=tall, mid=m, deep=deep, taper=taper)
    return out


def small_cats():
    # 1: a pile. A brick for a head, 2 chips for ears.
    a = [
        (0, -0.036, -0.040, L, 0, T, 0.10),
        (0, 0.052, -0.034, L, 1, T, -0.06),
        (0, 0.004, 0.030, L, 0, T, -0.05),
        (1, 0.010, -0.030, L, 0, T, 0.07),
        (1, 0.004, 0.028, L, 0, T, -0.12),
        (2, -0.004, 0.006, L, 1, T, 0.10),
        (3, 0.006, 0.024, L, 0, T, -0.07),
        (4, -0.030, 0.022, 0.0235, 0, T, 0.05),
        (4, 0.042, 0.018, 0.0235, 0, T, -0.12),
    ]
    # 2: a body, a neck, a head, a tail.
    b = [
        *stack(0, (-0.085, 4), (-0.029, 4)),
        *pair(0, 0.034, 0.045, L, 1),
        *stack(1, (-0.085, 3), (-0.029, 4)),
        *pair(1, 0.032, 0.040, L, 1),
        *pair(2, 0.030, -0.044, L, 1),
        *line(2, 0.030, 2),
        *line(3, -0.030, 2),
        *line(3, 0.026, 3),
        (4, 0, 0.010, L, 1),
        *stack(5, (-0.006, 3), (0.050, 3)),
        *stack(6, (-0.006, 3), (0.050, 3)),
        *pair(7, 0.052, 0.016, 0.030, taper=0.5),
        *tail([(0.121, -0.030, 1.50, L), (0.108, 0.058, -1.95, L)]),
    ]
    # 3: legs, haunches, a back that slopes, a nose. The ears are too small.
    c = [
        *stack(0, (-0.112, 4), (-0.056, 5), (0, 4)),
        *pair(0, 0.035, 0.077, L, 1),
        *stack(1, (-0.112, 4), (-0.056, 5), (0, 4)),
        *pair(1, 0.035, 0.070, L, 1),
        *stack(2, (-0.112, 3), (-0.056, 4), (0, 4)),
        *pair(2, 0.035, 0.070, L, 1),
        *stack(3, (-0.112, 2), (-0.056, 3), (0, 3), (0.056, 3)),
        *stack(4, (-0.056, 3), (0, 3), (0.056, 3)),
        *stack(5, (-0.040, 2), (0.016, 3), (0.070, 2)),
        *stack(6, (-0.012, 2), (0.044, 2)),
        *stack(7, (0, 3), (0.056, 3), (0.112, 1)),
        *stack(8, (0, 3), (0.056, 3)),
        *pair(9, 0.054, 0.022, 0.026, tall=0.018, deep=0.03, taper=0.55),
        *tail([(0.145, -0.045, 1.55, L), (0.134, 0.046, -1.88, L)]),
    ]
    # 4: it lies down. A round haunch at the left, a back that dips, 2 long front paws at the right, a tail around
    # the haunch, and a sleepy head that looks round at the reader.
    # the cheeks and a wide muzzle
    face = [
        *line(4, -0.028, 3),
        *pair(4, P2 / 2, 0.028, HALF),
        *pair(4, 0.0655, 0.028, 0.038),
        *pair(4, P2 / 2, 0.0685, HALF, deep=0.025),
        # a short nose between 2 cheeks
        *stack(5, (-0.028, 4)),
        (5, 0, 0.0360, 0.070, 1, T, 0.0, 0.027, 0.0),
        *pair(5, 0.0735, 0.028, 0.037),
        # the eyes: a low dark line under a heavy lid
        *pair(5, 0.0346, 0.0120, 0.0385, tall=0.0145, deep=0.018),
        *pair(5, 0.0346, 0.0300, 0.0385, tall=0.0245, deep=0.030, up=0.0155),
        *line(6, -0.028, 4, 0.0, 1),
        *pair(6, P2, 0.026, L, deep=0.050),
        *pair(7, 0.058, -0.004, 0.064, tall=0.042, deep=0.040, taper=0.78),
    ]
    hx, hz = -0.085, 0.025
    fill = [(k, hx, 0.0540, 0.060, 0, T, 0.0, 0.049) for k in range(3)]
    d = [
        *ring(0, hx, hz, 0.093, (-1.2, -0.6, 0, 0.6, 1.2)),
        *ring(1, hx, hz, 0.093, (-0.9, -0.3, 0.3, 0.9)),
        *ring(2, hx, hz, 0.086, (-0.68, 0, 0.68)),
        *ring(3, hx, hz + 0.004, 0.062, (-1.05, 0, 1.05)),
        *fill,
        *line(0, -0.056, 5, -0.010, 1),
        (0, -0.157, -0.0585, HALF, 0, T, 0.70, 0.042),
        *line(0, 0, 6, -0.033),
        (0, 0.0685, 0.056, 0.0705, 0),
        *line(1, -0.056, 5, -0.010),
        (1, -0.157, -0.0585, HALF, 0, T, 0.70, 0.042),
        *line(1, 0, 7, -0.010, 1),
        (1, 0.0625, 0.056, 0.0835, 0),
        *line(2, -0.056, 5, 0.012, 1),
        *line(2, 0, 6, 0.0),
        *line(2, 0.056, 3, 0.0695, 1),
        *line(3, -0.0555, 2, hx),
        *line(3, 0.000, 3, hx, 1),
        *block(3, 0.094, (-0.050, 2), (0.006, 2), (0.062, 2)),
        *line(0, -0.040, 4, 0.1975, 1),
        *line(0, 0.046, 4, 0.1975),
        *turned(face, 0.100, 0.014, 0.42),
        *tail([(x, zz, yaw, L) for _, x, zz, _, _, _, yaw, _ in ring(0, hx, hz, 0.144, (1.75, 1.0, 0.25, -0.50))]),
    ]
    return [lay(cat(1.0, 0, x), 0.8) for x in (a, b, c, d)]


def boxes(b):
    return [
        trimesh.creation.box(
            extents=(q[4], q[5], q[6]),
            transform=trimesh.transformations.compose_matrix(angles=(0, q[3], 0), translate=q[:3]),
        )
        for q in b
    ]


def shade(b):
    """How open each side is at its 4 corners: first with only the bricks that lie there before it, then with all."""
    disc = trimesh.creation.cylinder(
        radius=0.86, height=0.1, transform=trimesh.transformations.rotation_matrix(np.pi / 2, (1, 0, 0))
    )
    disc.apply_translation((0, -0.0505, 0))
    mesh = boxes(b)
    out = np.zeros((len(b), 2, 6, 4))
    rays = 96
    u = (np.arange(rays) + 0.5) / rays
    t = np.arange(rays) * 2.39996
    ball = np.stack([np.sqrt(u) * np.cos(t), np.sqrt(u) * np.sin(t), np.sqrt(1 - u)], 1)
    P, N, who = [], [], []
    for i, q in enumerate(b):
        c, s = np.cos(q[3]), np.sin(q[3])
        R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
        half = q[4:7] / 2
        for f in range(6):
            ax, sg = f // 2, f % 2 * 2 - 1
            for k in range(4):
                p = np.zeros(3)
                p[ax] = sg * (half[ax] + 0.0009)
                p[(ax + 1) % 3] = (k % 2 * 2 - 1) * half[(ax + 1) % 3] * 0.72
                p[(ax + 2) % 3] = (k // 2 * 2 - 1) * half[(ax + 2) % 3] * 0.72
                P.append(R @ p + q[:3])
                n = np.zeros(3)
                n[ax] = sg
                N.append(R @ n)
                who.append((i, f, k))
    P, N, who = map(np.array, (P, N, who))
    a = np.where(np.abs(N[:, 1:2]) > 0.9, [[1.0, 0, 0]], [[0, 1.0, 0]])
    U = np.cross(a, N)
    U /= np.linalg.norm(U, axis=1, keepdims=True)
    V = np.cross(N, U)

    def see(m, sel):
        d = (
            ball[None, :, :1] * U[sel][:, None]
            + ball[None, :, 1:2] * V[sel][:, None]
            + ball[None, :, 2:] * N[sel][:, None]
        ).reshape(-1, 3)
        o = np.repeat(P[sel], rays, 0)
        far = np.full(len(d), 9.0)
        # a wall 0.3 away takes no light
        loc, ray, _ = m.ray.intersects_location(o, d, multiple_hits=False)
        far[ray] = np.linalg.norm(loc - o[ray], axis=1)
        return np.clip(far / 0.30, 0, 1).reshape(-1, rays).mean(1) ** 0.8

    full = trimesh.util.concatenate(mesh + [disc])
    for i in range(len(b)):
        near = [mesh[j] for j in range(i) if np.abs(b[j, :3] - b[i, :3]).max() < 0.4]
        sel = np.where(who[:, 0] == i)[0]
        out[i, 0] = see(trimesh.util.concatenate(near + [disc]), sel).reshape(6, 4)
    out[:, 1] = see(full, np.arange(len(P))).reshape(-1, 6, 4)
    return out


ANGLES = [-79, -36, -5, 54]  # the 4 small cats stand on a circle around the middle of the table
TURNS = [-37, -20, -3.5, -9]  # and each looks a bit outward, but the last one shows its side
PULLED = (-0.035, 1, 0.070)  # the 1 brick that somebody pulls out of the 3rd cat: its left front leg, 1 course up
FPS, KEYS, EVERY = 60, 26, 7  # the fall: 26 places for each brick, 8 or 9 in a second


def apart(b):
    """The same bricks, some a hair smaller, so that no 2 of them overlap when the fall begins."""
    q = b.copy()
    q[:, [4, 6]] -= 0.0012
    q[:, 5] += GAP - 0.0002
    ax = np.stack([np.c_[np.cos(q[:, 3]), -np.sin(q[:, 3])], np.c_[np.sin(q[:, 3]), np.cos(q[:, 3])]], 1)
    C = q[:, [0, 2]]
    low, high = q[:, 1] - q[:, 5] / 2, q[:, 1] + q[:, 5] / 2
    for _ in range(60):
        hits = 0
        for i in range(len(q)):
            for j in np.where(
                (np.abs(C - C[i]).max(1) < 0.11) & (np.minimum(high, high[i]) - np.maximum(low, low[i]) > 0.003)
            )[0]:
                if j <= i:
                    continue
                h = q[:, [4, 6]] / 2
                room = max(
                    abs((C[j] - C[i]) @ e) - np.abs(ax[i] @ e) @ h[i] - np.abs(ax[j] @ e) @ h[j]
                    for e in (*ax[i], *ax[j])
                )
                if room < 0:
                    hits += 1
                    q[[i, j], 4] -= 0.0016
                    q[[i, j], 6] -= 0.0010
        if not hits:
            break
    return q


def blender():
    """Blender as a Python module. It adds its own folders to the search path. A worker process inherits them, and there
    they would hide the real module, so they go first."""
    sys.path[:] = [p for p in sys.path if f'{os.sep}bpy{os.sep}' not in p]
    import bpy, mathutils

    return bpy, mathutils


def fall(b, plan, lies=None):
    """Lets the bricks fall in Blender's rigid bodies, 10 times life size because the engine dislikes small things. `plan` says when each brick lets go."""
    bpy, mathutils = blender()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    S = 10.0
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.gravity = (0, 0, -9.8 * S * 0.6)
    bpy.ops.rigidbody.world_add()
    w = sc.rigidbody_world
    w.substeps_per_frame = 12
    w.solver_iterations = 40
    end = w.point_cache.frame_end = sc.frame_end = KEYS * EVERY + 2

    def body(o, kind, rub):
        bpy.context.view_layer.objects.active = o
        bpy.ops.rigidbody.object_add()
        r = o.rigid_body
        r.type = kind
        r.friction = rub
        r.restitution = 0.04
        r.use_margin = True
        r.collision_margin = 0.004
        r.use_deactivation = False
        return r

    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=0.86 * S, depth=0.115 * S, location=(0, 0, -0.0575 * S))
    body(bpy.context.object, 'PASSIVE', 4.0).collision_shape = 'CONVEX_HULL'
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -0.52 * S))
    bpy.context.object.scale = (9 * S, 9 * S, 0.2 * S)
    body(bpy.context.object, 'PASSIVE', 6.0).collision_shape = 'BOX'
    me = bpy.data.meshes.new('b')
    t = trimesh.creation.box(extents=(1, 1, 1))
    me.from_pydata(t.vertices.tolist(), [], t.faces.tolist())
    obs = []
    free, slip, buckle, wait, tip = plan(b)
    for i, q in enumerate(apart(b)):
        o = bpy.data.objects.new('b', me)
        sc.collection.objects.link(o)
        o.scale = (q[4] * S, q[6] * S, q[5] * S)
        at = mathutils.Vector((q[0] * S, -q[2] * S, q[1] * S))
        o.location = at
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = mathutils.Quaternion((0, 0, 1), q[3])
        o.select_set(True)
        r = body(o, 'ACTIVE', float(slip[i]))
        r.collision_shape = 'BOX'
        r.mass = q[4] * q[5] * q[6] / 0.000196
        r.linear_damping = DAMP if lies else 0.12
        r.angular_damping = 0.40 if lies else 0.25
        obs.append(o)
        f0 = int(free[i])
        if lies and i == lies[0]:  # the brick that was pulled out lies on the table and stays there
            p = lies[1]
            r.type = 'PASSIVE'
            o.location = (p[0] * S, -p[2] * S, p[1] * S)
            o.rotation_quaternion = (p[6], p[3], -p[5], p[4])
            continue
        r.kinematic = True
        r.keyframe_insert('kinematic', frame=1)
        r.kinematic = False
        r.keyframe_insert('kinematic', frame=f0)
        way = mathutils.Vector((buckle[i, 0], -buckle[i, 2], buckle[i, 1])) * S
        foot, axis = (mathutils.Vector((v[0], -v[2], v[1])) for v in tip[i])
        foot, home, f1 = foot * S, o.rotation_quaternion.copy(), int(wait[i])
        for f in range(1, f0 + 1):
            e = (max(0, f - f1) / (f0 - f1)) ** 2
            m = mathutils.Quaternion(axis, axis.length * e) if axis.length else mathutils.Quaternion()
            o.location = foot + m @ (at - foot) + way * e + mathutils.Vector((0, 0, f % 2 * 0.0004))
            o.keyframe_insert('location', frame=f)
            # a tiny shake keeps the engine from putting a waiting brick to sleep
            if axis.length:
                o.rotation_quaternion = m @ home
                o.keyframe_insert('rotation_quaternion', frame=f)
    out = np.zeros((len(b), KEYS, 7))
    for f in range(1, end):
        sc.frame_set(f)
        if (f - 1) % EVERY == 0 and (f - 1) // EVERY < KEYS:
            for i, o in enumerate(obs):
                p, r, _ = o.matrix_world.decompose()
                out[i, (f - 1) // EVERY] = (p.x / S, p.z / S, -p.y / S, r.x, r.z, -r.y, r.w)
    for k in range(1, KEYS):
        flip = (out[:, k, 3:] * out[:, k - 1, 3:]).sum(1) < 0
        out[flip, k, 3:] *= -1
        still = (np.linalg.norm(out[:, k, :3] - out[:, k - 1, :3], axis=1) < 0.0022) & (
            np.abs(out[:, k, 3:] - out[:, k - 1, 3:]).max(1) < 0.016
        )
        out[still, k] = out[still, k - 1]
    return out


def pull(q, step):
    """The way of the 1 brick, 49 places: it slides out over the brick below, tips over its edge, puts its nose on the table, and lies down a bit to the left, so that the gap stays free. `step` is the brick below."""
    f = np.array([-np.cos(q[3]), 0, np.sin(q[3])])
    f *= np.sign(f[2])
    l, t = q[4] / 2, q[5] / 2
    top = step[1] + step[5] / 2
    edge = (step[:3] - q[:3]) @ f + step[4] / 2
    go = np.linspace(0, 1, 49)
    out = []
    # how steep it is when the nose lands, and when the tail slides off the edge
    a1 = np.arcsin(top / (l + 0.012))
    a2 = np.arcsin(top / (2 * l))
    for p in go:
        part = lambda a, b, e=1.0: np.clip((p - a) / (b - a), 0, 1) ** e
        c = part(0.60, 1.0)
        c = c * c * (3 - 2 * c)
        twist = -0.61 * c
        if p < 0.56:
            s, y, a = (edge + 0.004) * part(0, 0.56, 1.5), q[1] + (top + t - q[1]) * part(0, 0.3), 0.0
        elif p < 0.70:
            a = a1 * part(0.56, 0.70, 1.7)
            d = -0.004 - 0.008 * part(0.56, 0.70)
            s, y = edge - d * np.cos(a) + t * np.sin(a), top + d * np.sin(a) + t * np.cos(a)
        else:
            if p < 0.82:
                a = a1 + (a2 - a1) * part(0.70, 0.82)
                nose = edge + top / np.tan(a)
            else:
                a = a2 * (1 - part(0.82, 0.91, 1.8))
                e = 1 - (1 - part(0.82, 1)) ** 2
                nose = edge + top / np.tan(a2) + 0.060 * e
            s, y = nose - l * np.cos(a) + t * np.sin(a), l * np.sin(a) + t * np.cos(a)
        R = trimesh.transformations
        turn = R.quaternion_multiply(
            R.quaternion_about_axis(twist, (0, 1, 0)),
            R.quaternion_multiply(
                R.quaternion_about_axis(a, np.cross((0, 1, 0), f)), R.quaternion_about_axis(q[3], (0, 1, 0))
            ),
        )
        out.append([q[0] + f[0] * s - f[2] * 0.062 * c, y, q[2] + f[2] * s + f[0] * 0.062 * c, *turn[[1, 2, 3, 0]]])
    return np.array(out)


def lean(b, mid, out, grow, tall):
    """Where a stack goes when it gives way: it opens a little to all sides, more at the top than at the foot."""
    x, zz, up = b[:, 0] - mid[0], b[:, 2] - mid[1], b[:, 1] / tall
    r = np.hypot(x, zz) + 0.05
    a = out * np.clip(up, 0, 1.2) ** 1.3 / r + grow * up
    return np.c_[x * a, np.zeros(len(b)), zz * a]


def big_plan(b):
    """The front legs buckle, the chest and the head tip forward over them, and the haunches slump last. Says when each brick lets go, how rough it is, and how it moves until then."""
    x, y, zz = b[:, :3].T
    legs = (y < 7 * PITCH) & (zz > 0.075) & (x > -0.05)
    free = 6 + np.clip((0.16 - zz) / 0.40, 0, 1) * 62 + np.clip(y - 0.3, 0, 1) * 8
    free = np.maximum(free, 15)
    free[legs] = 14
    way = np.zeros((len(b), 3))
    bend = np.sin(np.clip(y / PITCH / 7.5, 0, 1) * np.pi)[legs]
    way[legs, 0] = np.sign(x[legs] - 0.06) * 0.030 * bend
    way[legs, 2] = 0.060 * bend
    back = free > 30
    way[back] = (lean(b, (0.03, -0.09), 0.075, 0.32, 0.6) * np.minimum(1, (free - 20) / 40)[:, None])[back]
    return free, np.interp(zz, (-0.05, 0.12), (0.08, 0.62)), way, np.ones(len(b)), np.zeros((len(b), 2, 3))


START = [92, 36, 5, 58]  # when each small cat begins to give way: the 3rd, then the 2nd, the 4th and the 1st


def small_plan(b, hand):
    """The 3rd cat sags over the gap where its brick is missing and slides off to the left, and 2 of its bricks roll against the lying cat. Then the others go down 1 after the other, away from it."""
    n = len(b)
    mids = [np.array([0.51 * np.sin(a), 0, 0.51 * np.cos(a)]) for a in np.radians(ANGLES)]
    who = np.argmin(
        [np.hypot(b[:, 0] - m[0], b[:, 2] - m[2]) - (0.12 if c == 3 else 0) for c, m in enumerate(mids)], axis=0
    )
    free, wait, way, tip = np.zeros(n), np.zeros(n), np.zeros((n, 3)), np.zeros((n, 2, 3))
    flat = np.array([1, 0, 1])
    unit = lambda v: v * flat / np.linalg.norm(v * flat)
    for c in range(4):
        m = who == c
        wait[m] = START[c]
        free[m] = START[c] + (24 if c == 2 else 18)
        # it turns over the line from the leg that still stands to the haunch behind the gap, so nothing below is in
        # its way
        if c == 2:
            t = np.radians(TURNS[2])
            R = np.array([[np.cos(t), 0, np.sin(t)], [0, 1, 0], [-np.sin(t), 0, np.cos(t)]])
            foot, back = (
                b[hand, :3] * flat + R @ (np.array(v) - [PULLED[0], 0, PULLED[2]])
                for v in ((0.050, 2 * PITCH, 0.100), (-0.090, 2 * PITCH, 0.020))
            )
            up = m & (b[:, 1] > 2 * PITCH)
            axis = back - foot
            way[up] = R @ np.array(SLIP)
            tip[up, 0] = foot
            tip[up, 1] = axis / np.linalg.norm(axis) * np.radians(-SAG)
            legs = who == 3
            aim = b[legs, :3][b[legs, 0].argmin()]
            to = unit(aim - mids[2])
            side = np.where(m & (b[:, 1] > 4 * PITCH) & (b[:, 1] < 8 * PITCH))[0]
            two = side[np.argsort(-(b[side, :3] @ to))[:2]]
            tip[two] = 0
            way[two] = to * 0.024
            free[two] = START[2] + 11
        # the haunch goes first, where it was hit, then the back, and the head turns over the shoulder last
        elif c == 3:
            head = b[m & (b[:, 1] > 4 * PITCH), :3].mean(0) * flat
            away = unit(head - b[m, :3].mean(0))
            along = b[:, :3] @ away
            free[m] = START[3] + 10 + 14 * np.clip((along - along[m].min()) / 0.30, 0, 1)[m]
            way[m] = lean(b[m], (b[m, 0].mean(), b[m, 2].mean()), *WIDE, 0.3)
            up = m & (b[:, 1] > 3 * PITCH) & (np.abs((b[:, :3] - head) @ away) < 0.13)
            free[up] = START[3] + 22 + (b[up, 1] / PITCH - 3) * 1.5
            way[up] = 0
            over = unit(away * 0.9 - unit(mids[3]) * 0.55)
            tip[up, 0] = head + over * 0.06 + [0, 3 * PITCH, 0]
            tip[up, 1] = np.cross((0, 1, 0), over) * np.radians(TURN4)
        else:
            off = unit(mids[c] - mids[2])
            up = m & (b[:, 1] > PITCH)
            tip[up, 0] = mids[c] + off * 0.09 + [0, PITCH, 0]
            tip[up, 1] = np.cross((0, 1, 0), off) * np.radians(12)
            way[m] = lean(b[m], mids[c][[0, 2]], *OPEN, 0.3)
    return free, np.full(n, RUB), way, wait, tip


# how rough the small bricks are
RUB, OPEN, WIDE, SLIP, SAG, DAMP, TURN4 = 0.10, (0.04, 0.35), (0.05, 0.5), (-0.06, 0, -0.08), 6, 0.6, 8


def lit_from_above(b, path):
    """How much of the sky each brick sees at each moment of the fall, so the heap is dark between its bricks."""
    n, u = 32, (np.arange(32) + 0.5) / 32
    t = np.arange(n) * 2.39996
    d = np.stack([np.sqrt(u) * np.cos(t), np.sqrt(1 - u), np.sqrt(u) * np.sin(t)], 1)
    out = np.ones(path.shape[:2])
    base = trimesh.creation.box(extents=(1, 1, 1))
    for k in range(path.shape[1]):
        R = trimesh.transformations
        M = np.array([R.quaternion_matrix(q[[3, 0, 1, 2]]) for q in path[:, k, 3:]])[:, :3, :3]
        V = np.einsum('nij,nvj->nvi', M, base.vertices[None] * b[:, None, 4:7]) + path[:, k, None, :3]
        m = trimesh.Trimesh(
            V.reshape(-1, 3), (base.faces[None] + np.arange(len(b))[:, None, None] * 8).reshape(-1, 3), process=False
        )
        o = path[:, k, :3] + np.array([0, 1, 0]) * (np.ptp(V[:, :, 1], axis=1) * 0.5)[:, None]
        hit = m.ray.intersects_first(np.repeat(o + [0, 0.001, 0], n, 0), np.tile(d, (len(b), 1)))
        out[:, k] = (hit < 0).reshape(-1, n).mean(1)
    return out


def one_fall(job):
    """1 fall of the small cats, in a process of its own. Each try has bricks that are a little more or less rough."""
    global RUB
    b, hand, end, i = job
    RUB = 0.09 + 0.0006 * i
    return fall(b, lambda b: small_plan(b, hand), (hand, end))


def off_table(p):
    return int(((np.hypot(p[..., 0], p[..., 2]) > 0.87) | (p[..., 1] < 0)).any(1).sum())


def restless(p):
    return int((np.linalg.norm(p[:, -1, :3] - p[:, -2, :3], axis=1) > 0.004).sum())


def calmest(b, plan=None, lies=None, tries=2):
    """Blender does not always give the same fall, so this takes the best of a few: a low heap that has come to rest on the table.
    For the small cats no brick should leave the table at any moment, jump up, or cover the brick that was pulled out."""
    if lies:
        with multiprocessing.get_context('spawn').Pool(6) as pool:
            many = pool.map(one_fall, [(b, *lies, i) for i in range(tries)], 1)

        def bad(p):
            return (
                restless(p)
                + 12 * off_table(p)
                + 3 * (np.hypot(p[:, -1, 0], p[:, -1, 2]) > 0.80).sum()
                + 400 * max(0, p[:, -1, 1].max() - 0.062)
                + 1500 * max(0, p[..., 1].max() - b[:, 1].max() - 0.02)
                + 6 * (np.linalg.norm(p[:, -1, :3] - lies[1][:3], axis=1) < 0.085).sum()
            )
    else:
        many = [fall(b, plan) for _ in range(tries)]

        def bad(p):
            return restless(p) + 60 * p[:, :, 1].max() + 0.5 * (p[:, -1, 1] < -0.06).sum()

    best = min(many, key=bad)
    say(
        'the calmest fall',
        sorted(round(float(bad(p)), 1) for p in many),
        'bricks that leave the table',
        off_table(best),
        'highest at the end',
        best[:, -1, 1].max().round(3),
        'still moving',
        restless(best),
    )
    return best, lit_from_above(b, best), heap_top(b, best)


def kept(big):
    """The fall of the big cat, worked out once and kept in work/bricks-fall.npz. Say --again after a change to the bricks."""
    file = f'{W}/bricks-fall.npz'
    if os.path.exists(file) and '--again' not in sys.argv:
        z = np.load(file)
        if z['path'].shape == (len(big), KEYS, 7):
            return z['path'], z['sky'], z['heap']
    f = calmest(big, big_plan)
    np.savez(file, path=f[0], sky=f[1], heap=f[2])
    return f


def ghost_places(big, laid):
    """4 places for the next brick, chosen by eye so that they stand apart for a reader at 10 to 30 degrees. The first is a real brick at the front edge, which is laid soon after."""
    pick = min(range(laid + 1, laid + 40), key=lambda i: np.hypot(big[i, 0] - 0.05, big[i, 2] - 0.20))
    at = lambda x, k, zz, turned: [x, k * PITCH + T / 2, zz, turned * np.pi / 2, L, T, B, 0]
    return np.array([big[pick], at(-0.120, 12, -0.115, 0), at(0.045, 12, -0.225, 0), at(0.203, 8, -0.055, 1)]), pick


def heap_top(b, path):
    """How far the heap must sink until its highest corner is under the surface that it lies on."""
    q = path[:, -1]
    up = np.abs(np.array([trimesh.transformations.quaternion_matrix(r[[3, 0, 1, 2]])[1, :3] for r in q[:, 3:]]))
    top = q[:, 1] + (up * b[:, 4:7]).sum(1) / 2
    top[q[:, 1] < -0.06] += 0.42
    return float(top.max() + 0.004)


def show(words):
    """Draws the small cats as text, from the place where the reader of the page stands. In a terminal with colors each letter holds 2 points of clay, else each letter says which side of a brick is seen.
    Words: pull=1 fall=.1,.2,.3 (1 picture for each), cat=4 (only that cat, large), turn=16 (smallAt), a=16 h=.9 d=3.4 y=.25 (the reader), wide=118, plain=1 (no colors), play=1 (a film)."""
    raw, doc = open(f'{W}/raw/bricks.bin', 'rb').read(), json.load(open(f'{W}/raw/bricks.json'))
    m = doc['meta']
    n0, n1, R = m['counts'][0], sum(m['counts']), m['range']
    Q = trimesh.transformations.quaternion_matrix
    mats = lambda v: np.array([Q(r[[6, 3, 4, 5]])[:3, :3] for r in v])

    def get(mesh, key, kind):
        a = doc['meshes'][mesh]['attributes'][key]
        return np.frombuffer(raw, kind, a['count'] * a['size'], a['at']).reshape(-1, a['size']).astype(float)

    home = get('bricks', 'home', np.uint16)[n0:n1]
    half = get('bricks', 'size', np.uint16)[n0:n1, :3] / 120000
    at = home[:, :3] / 65535 * 2 * R - R
    yaw = home[:, 3] / 65535 * 8 - 4
    hand, who = m['pulled'] - n0, np.repeat(range(4), m['counts'][1:])
    p = get('paths', 'at', np.uint16).reshape(-1, KEYS, 4)[n0:n1, :, :3] * R / 2048 - R
    q = get('paths', 'turn', np.uint8).reshape(-1, KEYS, 4)[n0:n1] / 127 - 1
    way = np.concatenate([p, q], 2)
    still = np.c_[at, np.zeros(len(at)), np.sin(yaw / 2), np.zeros(len(at)), np.cos(yaw / 2)]
    v = {'a': 16.0, 'h': 0.9, 'd': 3.4, 'y': 0.25, 'turn': 16.0, 'cat': 0.0, 'wide': 0.0, 'plain': 0.0, 'play': 0.0}
    v.update({k: float(x) for k, x in (w.split('=') for w in words) if k in v})
    lists = {k: [float(x) for x in t.split(',')] for k, t in (w.split('=') for w in words) if k in ('pull', 'fall')}
    color = not v['plain'] and (sys.stdout.isatty() or v['play'])
    wide = int(v['wide'] or 118)
    own = who == v['cat'] - 1 if v['cat'] else np.ones(len(at), bool)
    end = way[:, -1]
    low = end[:, 1] + (np.abs(mats(end)[:, 1]) * half).sum(1) + 0.004 + 0.42 * (end[:, 1] < -0.06)
    c, s = np.cos(np.radians(v['turn'])), np.sin(np.radians(v['turn']))
    spin = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])

    # the same rules as in the shader of src/props/bricks.js, but straight lines between 2 places
    def pose(pull, fall):
        o = still.copy()
        k = min(fall / 0.75, 1) * (KEYS - 1)
        i = min(int(k), KEYS - 2)
        if fall > 0:
            o = way[:, i] * (1 - k + i) + way[:, i + 1] * (k - i)
            g = np.clip((fall - 0.75) / 0.2, 0, 1)
            o[:, 1] -= low * g * (g + 1) / 2
        elif pull > 0:
            o[hand] = m['pull'][round(pull * 48)]
        return o

    eye = np.array([np.sin(np.radians(v['a'])) * v['d'], v['h'], np.cos(np.radians(v['a'])) * v['d']])
    mid = (
        spin @ at[own].mean(0)
        if v['cat']
        else np.array([0.09, 0.118, 0])
        @ [
            [np.cos(np.radians(v['a'])), 0, -np.sin(np.radians(v['a']))],
            [0, 1, 0],
            [np.sin(np.radians(v['a'])), 0, np.cos(np.radians(v['a']))],
        ]
    )
    front = mid - eye
    front /= np.linalg.norm(front)
    right = np.cross(front, (0, 1, 0))
    right /= np.linalg.norm(right)
    over = np.cross(right, front)
    reach = (0.31 if v['cat'] else 0.71) / v['d']
    step = 2 * reach / wide
    fine = 1 if color else 4
    tall = int((0.24 if v['cat'] else 0.36) / v['d'] / step) * 2
    rows = tall if color else tall // 2 * fine
    ys = (0.5 - (np.arange(rows) + 0.5) / rows) * tall * step
    xs = (np.arange(wide) + 0.5) * step - reach

    def draw(o):
        M = spin @ mats(o)
        C = o[:, :3] @ spin.T
        ray = front + xs[None, :, None] * right + ys[:, None, None] * over
        best, id_, kind = np.full(ray.shape[:2], 9.0), np.full(ray.shape[:2], -1), np.zeros(ray.shape[:2], int)
        for i in np.where(own)[0]:
            r = ray @ M[i] + 1e-9
            e = (eye - C[i]) @ M[i]
            t = -(np.sign(r) * half[i] + e) / r
            ax = t.argmax(2)
            near = t.max(2)
            away = ((np.sign(r) * half[i] - e) / r).min(2)
            hit = (near < away) & (near < best)
            n = -np.sign(np.take_along_axis(r, ax[..., None], 2)[..., 0])[..., None] * M[i].T[ax]
            best[hit], id_[hit] = near[hit], i
            kind[hit] = np.where(n[..., 1] > 0.6, 1, np.where(np.abs(n @ right) > 0.62, 3, 2))[hit]
        room = max(3, int(0.075 / v['d'] / step))
        dark = (id_ >= 0) & ((best - nd.grey_opening(best, (1, room)) > 0.035) | (half[id_, 2] < 0.0105))
        return id_, kind, dark, best

    # where the brick is before somebody pulls it out
    whole = draw(still)
    leg = whole[0] == hand

    def text(o, stands=True):
        id_, kind, dark, best = draw(o)
        lines = []
        if stands:
            dark |= leg & (id_ != hand) & (best > whole[3] + 0.03 / v['d'])
        clip = lambda y: y[: np.max(np.where((id_ >= 0).any(1))[0], initial=0) // (2 if color else fine) + 1]
        if color:
            side = np.array([0, 1.12, 0.84, 0.52])[kind]
            joint = (id_ != np.roll(id_, 1, 1)) | (id_ != np.roll(id_, 1, 0))
            tone = side * np.where(joint, 0.66, 1) * np.where(dark, 0.16, 1)
            rgb = (
                np.where(
                    (id_ == hand)[..., None],
                    (214, 84, 48),
                    np.array([(198, 158, 124), (190, 142, 108), (208, 176, 140)])[id_ % 3],
                )
                * tone[..., None]
            )
            rgb = np.where((id_ < 0)[..., None], (44, 44, 46), rgb).clip(0, 255).astype(int)
            for a, b in clip(list(zip(rgb[::2], rgb[1::2]))):
                lines.append(
                    ''.join(f'\x1b[38;2;{x[0]};{x[1]};{x[2]};48;2;{y[0]};{y[1]};{y[2]}m\u2580' for x, y in zip(a, b))
                    + '\x1b[0m'
                )
        else:
            mark = np.array(list(' =#+'))[kind]
            mark[(np.roll(id_, 1, 1) != id_) & (id_ >= 0) & (kind == 2)] = '|'
            mark[dark] = '.'
            mark[id_ == hand] = '@'
            for r in range(0, len(mark) - fine + 1, fine):
                cell = mark[r : r + fine]
                low1 = cell[fine // 2]
                lines.append(
                    ''.join(
                        '.' if (cell[:, x] == '.').sum() >= 1 and low1[x] != '@' else low1[x] for x in range(wide)
                    ).rstrip()
                )
            lines = clip(lines)
            while lines and not lines[0]:
                lines.pop(0)
        row = [' '] * (wide + 20)
        for c in range(4):
            if own[who == c].any():
                g = spin @ at[who == c].mean(0) - eye
                x = int(((g @ right) / (g @ front) + reach) / step)
                word = f'cat {c + 1}' + (', lying' if c == 3 else '')
                row[max(0, x - len(word) // 2) : x - len(word) // 2 + len(word)] = word
        return '\n'.join(lines + [''.join(row).rstrip()])

    if v['play']:
        for pull, fall in (
            [(x, 0) for x in np.linspace(0, 1, 30)] + [(1, 0)] * 12 + [(1, x) for x in np.linspace(0.005, 1, 110)]
        ):
            print(f'\x1b[H\x1b[2J{text(pose(pull, fall), fall == 0)}\npull {pull:.2f}  fall {fall:.2f}', flush=True)
            time.sleep(0.03)
        return
    print(
        'The brick that is pulled out is red.'
        if color
        else '= top of a brick   # front   | joint   + side   . a hole or an eye   @ the brick that is pulled out'
    )
    jobs = (
        [(x, y) for x in lists.get('pull', [1.0]) for y in lists.get('fall', [0.0])]
        if lists
        else [(0, 0), (0.5, 0), (1, 0)] + [(1, x) for x in (0.1, 0.16, 0.24, 0.32, 0.4, 0.5, 0.75, 0.9)]
    )
    for pull, fall in jobs:
        print(f'\npull = {pull:g}, fall = {fall:g}')
        print(text(pose(pull, fall), fall == 0))


if __name__ == '__main__':
    if '--show' in sys.argv:
        show([w for w in sys.argv if '=' in w])
        sys.exit()
    way = [
        (-0.222, -0.137, -1.76, L),
        (-0.236, -0.043, -1.58, L),
        (-0.223, 0.051, -1.27, L),
        (-0.180, 0.134, -0.90, L),
        (-0.108, 0.194, -0.50, L),
    ]
    legs = [*pair(0, 0.043, 0.173, L, 1, mid=0.061), *pair(0, 0.043, 0.104, HALF, 1, mid=0.061)] + [
        c for k in range(1, 7) for c in pair(k, 0.043 - 0.001 * k, 0.118 + 0.004 * (k % 2), L, 1, mid=0.061 - 0.001 * k)
    ]

    def skip(k, b):  # the tail and the neck are laid by hand
        x, zz = b[:2]
        return (
            (k == 0 and x < -0.165)
            or (k < 4 and x < -0.05 and zz > 0.06)
            or (0 < k < 4 and x < -0.07 and zz > 0.16)
            or (k < 7 and zz > 0.075 and x > -0.05)
            or (k == 16 and (abs(x - 0.052) > 0.10 or zz > 0.235))
            or (k == 15 and (abs(x - 0.052) > 0.125 or zz > 0.262))
        )

    rows = cat(1.0, 17, [*big_head(), *tail(way), *legs], skip)
    big = lay(rows)
    say(
        [len(r) for r in rows],
        len(big),
        'full',
        (big[:, 4] > 0.08).sum(),
        'volume',
        (big[:, 4] * big[:, 5] * big[:, 6]).sum(),
    )
    small = small_cats()
    say('small', [(len(c), round(float((c[:, 1] + c[:, 5] / 2).max()), 3), np.ptp(c[:, 0]).round(3)) for c in small])
    near = lambda x, k, zz: int(np.argmin(np.abs(small[2][:, :3] - [x, k * PITCH + T / 2, zz]).sum(1)))
    hand, under = near(*PULLED), near(-0.035, 0, 0.077)
    for c, a, turn in zip(small, np.radians(ANGLES), np.radians(TURNS)):
        px, pz = c[:, 0] - c[:, 0].mean(), c[:, 2] - c[:, 2].mean()
        c[:, 0], c[:, 2] = (
            0.51 * np.sin(a) + px * np.cos(turn) + pz * np.sin(turn),
            0.51 * np.cos(a) - px * np.sin(turn) + pz * np.cos(turn),
        )
        c[:, 3] += turn
    # the thin bricks in the eyes stay dark, so the face reads from far away
    all4 = np.concatenate(small)
    b = np.concatenate([big, all4])
    open_ = np.concatenate([shade(big), shade(all4)])
    open_[b[:, 6] < 0.021] *= 0.12
    say('shade', open_.mean((0, 1, 3)).round(2))
    first = sum(map(len, small[:2]))
    hand, under = first + hand, first + under
    way1 = pull(all4[hand], all4[under])
    say('pull', all4[hand, :3].round(3), 'to', way1[-1, :3].round(3))
    if '--still' in sys.argv:
        falls = [
            (
                q := np.tile(np.c_[c[:, :3], np.zeros((len(c), 3)), np.ones(len(c))][:, None], (1, KEYS, 1)),
                lit_from_above(c, q),
                heap_top(c, q),
            )
            for c in (big, all4)
        ]
    else:
        falls = [kept(big), calmest(all4, None, (hand, way1[-1]), 48)]
    path, sky = (np.concatenate(v) for v in list(zip(*falls))[:2])
    heap = [float(f[2]) for f in falls]
    # the 4 ghosts stand at the end of the table of bricks
    spots, pick = ghost_places(big, int(0.62 * (len(big) + 11)))
    say('ghosts', spots.round(2).tolist())
    b = np.concatenate([b, spots])
    open_ = np.concatenate([open_, np.ones((4, 2, 6, 4))])
    # small whole numbers pack best
    R = 1.5
    to16 = lambda v, r: np.round((np.clip(v, -r, r) + r) / (2 * r) * 65535).astype(np.uint16)
    at = to16(path[..., :3], R) // 16
    turn = np.round((path[..., 3:] + 1) * 127).clip(0, 254)
    dim = np.round(sky * 7)
    save(
        'bricks',
        {
            'bricks': {
                'home': (np.c_[to16(b[:, :3], R), to16(b[:, 3:4], 4.0)], 'u16'),
                'size': (np.c_[b[:, 4:8] * 60000], 'u16'),
                'shade': (open_.reshape(-1, 4), 'unorm8'),
            },
            'paths': {'at': (np.c_[at.reshape(-1, 3), dim.reshape(-1, 1)], 'u16'), 'turn': (turn.reshape(-1, 4), 'u8')},
        },
        {
            'counts': [len(big), *map(len, small)],
            'keys': KEYS,
            'range': R,
            'pick': int(pick),
            'angles': ANGLES,
            'heap': heap,
            'pulled': len(big) + hand,
            'pull': way1.round(4).tolist(),
        },
    )
