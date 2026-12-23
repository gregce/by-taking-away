# 6 things that nobody asked for, carved from the same block as the sitting cat: a second tail, a fifth leg,
# an umbrella, a door, a signpost and a top hat, in the order in which they are knocked off.
# Each blends into the cat with a rough fillet. A rough break splits it into a scar that stays and 1 to 3 parts
# that fall. The door also leaves 3 lumps, which crumble to chips on the way down.
# `side` is 1 on a broken face. `part` says which part a point belongs to.
#
# Usage:  python tools/extras.py [key], then node tools/extras-fall.mjs, then node tools/pack.mjs extras
# Reads:  work/sit.npz
# Writes: work/raw/extras-shape.* and work/extras-bodies.json
import json, sys, numpy as np, scipy.ndimage as nd, scipy.spatial as sp, manifold3d as m3
from skimage import measure
from finish import W, field, bake
from raw import save

z = np.load(f'{W}/sit.npz')
cat_at = field(z)
only = sys.argv[1:]
A = lambda *v: np.array(v, float)
unit = lambda v: v / np.linalg.norm(v)


def noise(p, seed, cell):  # soft noise with bumps about `cell` wide, spread about 1
    n = 40
    g = nd.gaussian_filter(np.random.default_rng(seed).normal(size=(n,) * 3), 0.7, mode='wrap')
    g /= g.std()
    return nd.map_coordinates(g, (p / cell).reshape(-1, 3).T, order=1, mode='grid-wrap').reshape(p.shape[:-1])


def blows(p, seed, cell, lean):  # flat facets, each the mark of 1 blow
    r = np.random.default_rng(seed)
    q = p.reshape(-1, 3)
    lo, hi = q.min(0), q.max(0)
    s = r.uniform(lo, hi, (int(np.prod((hi - lo) / cell)) + 8, 3))
    b = r.normal(size=s.shape) * lean
    k = sp.cKDTree(s).query(q, workers=4)[1]
    return (((q - s[k]) * b[k]).sum(1) + r.uniform(-0.5, 0.5, len(s))[k] * cell * lean).reshape(p.shape[:-1])


# Simple shapes as distances. p = points, all others in world units.
def smin(a, b, k):
    t = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * t - k * t * (1 - t)


def box(p, half, r=0.0):
    q = np.abs(p) - (np.array(half) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r


def rod(p, a, b, ra, rb):
    d = b - a
    t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)


def disc(p, r, half, e=0.002):
    q = np.stack([np.hypot(p[..., 0], p[..., 2]) - r + e, np.abs(p[..., 1]) - half + e], -1)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - e


# rows: right, up, toward the reader
def frame(up, face):
    y = unit(up)
    x = unit(np.cross(y, face))
    return np.stack([x, y, np.cross(x, y)])


# rows, turned to the right by deg
def turned(deg):
    a = np.radians(deg)
    return np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]])


def curve(points, n):  # a smooth line through points
    from scipy.interpolate import CubicSpline

    p = np.array(points)
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.6)]
    return CubicSpline(t, p)(np.linspace(0, t[-1], n))


def tail(p):
    c = curve(
        [
            (0.09, 0.075, -0.21),
            (0.21, 0.055, -0.20),
            (0.315, 0.095, -0.14),
            (0.340, 0.21, -0.09),
            (0.300, 0.33, -0.06),
            (0.275, 0.44, -0.04),
            (0.300, 0.545, -0.02),
            (0.360, 0.575, -0.01),
            (0.395, 0.535, 0.0),
            (0.375, 0.488, 0.005),
        ],
        260,
    )
    d, k = sp.cKDTree(c).query(p.reshape(-1, 3), workers=4)
    t = k / 259
    r = 0.037 - 0.013 * t**1.4
    return (d - r).reshape(p.shape[:-1])


def leg(p):
    """A front leg with its paw, held out as if to shake hands."""
    # to the side, along the leg, to the toes
    out = unit(A(-0.90, -0.22, 0.32))
    top = A(-0.040, 0.470, 0.105)
    toes = A(0, 0.62, 0.78)
    toes = unit(toes - out * (toes @ out))
    R = np.stack([np.cross(toes, out), out, toes])
    q = (p - top) @ R.T
    d = smin(
        rod(q, A(0, 0, 0), A(0, 0.16, -0.004), 0.046, 0.034),
        rod(q, A(0, 0.16, -0.004), A(0, 0.285, 0), 0.033, 0.029),
        0.02,
    )
    e = A(0.038, 0.030, 0.050)
    d = smin(d, (np.linalg.norm((q - A(0, 0.290, 0.026)) / e, axis=-1) - 1) * 0.034, 0.022)
    for x, z in ((-0.029, 0.062), (-0.0100, 0.073), (0.0100, 0.073), (0.029, 0.062)):
        d = smin(d, np.linalg.norm((q - A(x, 0.299, z)) / A(1, 1.12, 1.25), axis=-1) - 0.0148, 0.0050)
    return d


def smax(a, b, k):
    return -smin(-a, -b, k)


UMB = (A(0.135, 0.60, -0.01), A(0.272, 1.115, -0.075))


def umbrella(p):
    a, b = UMB
    R = frame(b - a, A(0.34, 0, 0.94))
    L = np.linalg.norm(b - a)
    q = (p - a) @ R.T
    r = np.hypot(q[..., 0], q[..., 2])
    th = np.arctan2(q[..., 0], q[..., 2]) + 0.2
    size, high = 0.166, 0.092
    s = 1 - 0.18 * np.abs(np.sin(4 * th)) ** 1.35
    e = r / (size * s)
    f = q[..., 1] - (L - 0.022 - high * (0.28 * e + 0.72 * e**2.2))
    slope = np.sqrt(1 + (high / size * (0.28 + 1.58 * e**1.2)) ** 2)
    skin = smax(np.abs(f + 0.0055) / slope - 0.0055, (e - 1) * size * 0.8, 0.004)
    rod_ = rod(q, A(0, -0.05, 0), A(0, L, 0), 0.0140, 0.0118)
    knob = rod(q, A(0, L - 0.02, 0), A(0, L + 0.026, 0), 0.011, 0.0045)
    collar = disc(q - A(0, L - 0.075, 0), 0.021, 0.009)
    return smin(np.minimum(smin(skin, knob, 0.008), collar), rod_, 0.010)


# middle, turned to the right, how far open, half the opening
DOOR = (A(0.050, 0.562, 0.277), 6.0, 44.0)
DW, DH = 0.056, 0.088


def door(p):
    """The frame, the leaf, the opening, and the places as the leaf and the frame see them."""
    at, yaw, open_ = DOOR
    q = (p - at) @ turned(yaw).T
    w, h = DW, DH
    d = box(q - A(0, 0, -0.05), (w + 0.013, h + 0.013, 0.062), 0.002)
    lip = box(q, (w + 0.005, h + 0.005, 0.0045))
    d = np.maximum(d, -np.maximum(lip, -box(q, (w + 0.0005, h + 0.0005, 1))))
    hole = box(q - A(0, -0.003, 0), (w - 0.003, h - 0.003, 0.15))
    head = box(q - A(0, h + 0.016, -0.02), (w + 0.021, 0.0070, 0.031), 0.002)
    step = box(q - A(0, -h - 0.016, -0.012), (w + 0.021, 0.0080, 0.034), 0.002)
    d = np.minimum(d, np.minimum(head, step))
    # the leaf hangs on its left edge
    l = (q - A(-w + 0.004, -0.003, -0.002)) @ turned(-open_).T
    l[..., 0] -= w - 0.004
    lw, lh = w - 0.005, h - 0.0055
    leaf = box(l, (lw, lh, 0.0066), 0.001)
    for y, hh in ((lh * 0.47, 0.036), (-lh * 0.50, 0.0315)):
        for x in (-1, 1):
            c = l - A(x * lw * 0.475, y, 0)
            rim = box(c, (0.0185, hh, 1.0))
            raise_ = box(c, (0.0110, hh - 0.0075, 1.0))
            leaf = np.maximum(leaf, -np.maximum(np.maximum(rim, -raise_), 0.0033 - np.abs(l[..., 2])))
    knob = np.linalg.norm((l - A(lw - 0.0120, -0.004, 0.0148)) / A(1, 1, 0.8), axis=-1) - 0.0078
    knob = np.minimum(knob, rod(l, A(lw - 0.0120, -0.004, 0), A(lw - 0.0120, -0.004, 0.014), 0.0036, 0.0036))
    leaf = np.minimum(leaf, knob)
    hinge = box(q - A(-w + 0.001, -0.003, -0.010), (0.0065, h - 0.004, 0.0135), 0.001)
    return d, np.minimum(leaf, hinge), hole, l, q


HAT = (A(0.050, 0.972, 0.192), unit(A(0.135, 1, 0.05)))


def hat(p):
    """The collar that joins it to the head, and the hat itself."""
    at, up = HAT
    q = (p - at) @ frame(up, A(0, 0, 1)).T
    y = q[..., 1]
    r = np.hypot(q[..., 0], q[..., 2])
    wide = 0.0475 + 0.0115 * np.clip((y - 0.045) / 0.10, 0, 1) ** 1.6 + 0.003 * np.clip((0.045 - y) / 0.045, 0, 1)
    crown = smax(r - wide, np.abs(y - 0.072) - 0.072, 0.004)
    band = np.maximum(np.maximum(r - wide - 0.0042, 0.015 - y), y - 0.040)
    bend = 0.013 * (q[..., 0] / 0.08) ** 2 - 0.006 * (q[..., 2] / 0.08) ** 2
    brim = disc(q - np.stack([0 * y, 0.006 + bend, 0 * y], -1), 0.0815, 0.0062, 0.003)
    dent = np.linalg.norm((q - A(0, 0.147, 0)) / A(1, 0.34, 1), axis=-1) - 0.041
    collar = smax(r - 0.049 - 0.12 * np.clip(-y - 0.012, 0, 0.03), np.abs(y + 0.028) - 0.034, 0.004)
    return collar, smin(np.minimum(np.maximum(crown, -dent * 0.34), band), brim, 0.006), q


# height on the post, way (1 = to the right), turn, half length
POST = (A(-0.080, 0.54, -0.02), A(-0.325, 1.165, -0.01))
ARMS = [(0.93, -1, 2.0, 0.080), (0.755, 1, 36.0, 0.078), (0.58, -1, -8.0, 0.070)]


def sign(p):
    a, b = POST
    L = np.linalg.norm(b - a)
    R = frame(b - a, A(0.2, 0, 1))
    q = (p - a) @ R.T
    d = box(q - A(0, L / 2 - 0.03, 0), (0.0125, L / 2 + 0.03, 0.0125), 0.002)
    cap = q - A(0, L + 0.004, 0)
    d = np.minimum(
        d,
        np.maximum(
            np.abs(cap[..., 1]) - 0.012,
            (np.abs(cap[..., [0, 2]]).max(-1) - 0.019 + np.maximum(cap[..., 1], 0) * 1.4) * 0.6,
        ),
    )
    for t, way, deg, half in ARMS:
        g = (q - A(0, t * L, 0)) @ turned(deg).T
        g = g @ np.array(
            [[np.cos(0.07 * way), np.sin(0.07 * way), 0], [-np.sin(0.07 * way), np.cos(0.07 * way), 0], [0, 0, 1]]
        )
        x = g[..., 0] * way - 0.024
        tip = (x + np.abs(g[..., 1]) * 0.95 - half) * 0.72
        board = np.maximum.reduce(
            [np.abs(g[..., 1]) - 0.0255, -half * 0.92 - x, tip, np.abs(g[..., 2] - 0.014) - 0.0085]
        )
        inner = np.maximum.reduce([np.abs(g[..., 1]) - 0.0195, -half * 0.92 + 0.006 - x, tip + 0.006])
        board = np.maximum(board, -np.maximum(inner, 0.0195 - g[..., 2]))
        d = np.minimum(d, board)
    return d


at_post = lambda t: POST[0] + (POST[1] - POST[0]) * t
plane = lambda at, n: lambda p: (p - at) @ unit(n)
# key, shape, box, cell of the grid, width of the fillet, height of the break, chisel facets (cell, lean), the cuts
# that make the parts, faces
JOBS = {
    'tail': dict(
        f=tail,
        lo=(0.05, -0.004, -0.29),
        hi=(0.45, 0.63, 0.07),
        h=0.0021,
        k=0.045,
        c=0.011,
        cut=(0.021, 0.16),
        split=[plane(A(0.335, 0.185, -0.10), A(-0.1, 1, 0.3)), plane(A(0.278, 0.435, -0.04), A(0.1, 1, 0.25))],
        eps=0.0010,
        mark=0.42,
    ),
    'leg': dict(
        f=leg,
        lo=(-0.45, 0.20, 0.0),
        hi=(0.02, 0.64, 0.40),
        h=0.0021,
        k=0.050,
        c=0.011,
        cut=(0.020, 0.12),
        split=[plane(A(-0.200, 0.430, 0.162), A(-0.9, -0.2, 0.3))],
        eps=0.0010,
        mark=0.42,
    ),
    'umbrella': dict(
        f=umbrella,
        lo=(0.05, 0.52, -0.29),
        hi=(0.47, 1.17, 0.13),
        h=0.0021,
        k=0.040,
        c=0.011,
        cut=(0.022, 0.10),
        split=[plane(A(0.225, 0.94, -0.054), A(0.25, 1, -0.12))],
        eps=0.0009,
        mark=0.4,
    ),
    'door': dict(
        f=door,
        lo=(-0.10, 0.39, 0.13),
        hi=(0.20, 0.725, 0.39),
        h=0.0015,
        k=0.036,
        c=0.0034,
        cut=(0.020, 0.055),
        split=['leaf', 'slab', plane(A(0.05, 0.600, 0.25), A(0.12, -1, 0.1)), plane(A(0.055, 0.5, 0.24), A(1, 0.3, 0))],
        eps=0.0009,
        mark=0.3,
    ),
    'sign': dict(
        f=sign,
        lo=(-0.50, 0.45, -0.16),
        hi=(0.02, 1.22, 0.12),
        h=0.0019,
        k=0.045,
        c=0.011,
        cut=(0.018, 0.06),
        split=[plane(at_post(0.45), POST[1] - POST[0]), plane(at_post(0.845), POST[1] - POST[0] + A(0.12, 0, 0.1))],
        eps=0.0008,
        mark=0.4,
    ),
    'hat': dict(
        f=hat,
        lo=(-0.06, 0.87, 0.07),
        hi=(0.17, 1.16, 0.31),
        h=0.0017,
        k=0.022,
        c=0.0090,
        cut=(0.020, 0.09),
        split=[],
        eps=0.0008,
        mark=0.30,
    ),
}


def grid(lo, hi, h):
    n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1
    return np.stack(np.meshgrid(*[lo[k] + np.arange(n[k]) * h for k in range(3)], indexing='ij'), -1)


def solid(F, lo, h, eps):
    F = F.astype(np.float64).copy()
    F[[0, -1]] = F[:, [0, -1]] = F[:, :, [0, -1]] = h
    v, f, _, _ = measure.marching_cubes(F, 0.0)
    s = m3.Manifold(m3.Mesh((v * h + lo).astype(np.float32), f.astype(np.uint32)))
    if s.volume() < 0:
        s = m3.Manifold(m3.Mesh((v * h + lo).astype(np.float32), f[:, ::-1].copy().astype(np.uint32)))
    return s.simplify(eps)


def arrays(s):
    m = s.to_mesh()
    return np.asarray(m.vert_properties)[:, :3].astype(np.float64), np.asarray(m.tri_verts).astype(np.int64)


def total(parts):
    s = m3.Manifold()
    [s := s + p for p in parts]
    return s


def finish(s, breaks, skin_at, whole, part):
    """Splits the points along the broken edge, so that the edge stays sharp, and bakes normals and shade."""
    v, f = arrays(s)
    mid = v[f].mean(1)
    broken = breaks(mid) < np.abs(skin_at(mid))
    key = f + len(v) * broken[:, None]
    u, f = np.unique(key, return_inverse=True)
    f = f.reshape(-1, 3)
    side = (u >= len(v)).astype(np.float32)
    p = v[u % len(v)]
    fn = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    n = np.zeros_like(p)
    [np.add.at(n, f[:, k], fn) for k in range(3)]
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    e = np.eye(3) * 0.0013
    g = np.stack([skin_at(p + d) - skin_at(p - d) for d in e], -1)
    g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-12
    q = (side < 0.5) & ((g * n).sum(1) > 0.3)
    n[q] = g[q]
    ao, th = bake(whole, p.astype(np.float32), n.astype(np.float32), 0.0)
    return dict(p=p, n=n, f=f, shade=np.stack([ao, th], 1), side=side, part=np.full(len(p), part))


def body(s, near):  # for the fall: mass, inertia, points on the skin, and a coarse distance field
    import trimesh

    v, f = arrays(s)
    t = trimesh.Trimesh(v, f, process=False)
    c = t.center_mass
    k = [int(np.linalg.norm(v - c, axis=1).argmax())]
    d = np.full(len(v), 9.0)
    for _ in range(109):
        d = np.minimum(d, np.linalg.norm(v - v[k[-1]], axis=1))
        k.append(int(d.argmax()))
    h = 0.007
    lo = v.min(0) - 3 * h
    G = grid(lo, v.max(0) + 3 * h, h)
    tree = sp.cKDTree(np.vstack([v, v[f].mean(1)]))
    far = tree.query(G.reshape(-1, 3), workers=4)[0].reshape(G.shape[:-1])
    inside = near(G)
    return dict(
        at=c.tolist(),
        volume=float(t.volume),
        inertia=(t.moment_inertia).tolist(),
        points=np.round(v[k] - c, 5).tolist(),
        lo=lo.tolist(),
        h=h,
        dim=list(G.shape[:3]),
        d=np.round(np.where(inside, -far, far), 4).ravel().tolist(),
    )


def neck(key, G, i, more):
    """Where the door and the hat hang on the cat: 1 inside a small uneven oval, more than 1 outside it."""
    if key == 'door':
        x, y = more[..., 0] / 0.045, (more[..., 1] + 0.006) / 0.064
    else:
        x, y = more[..., 0] / 0.042, more[..., 2] / 0.038
    a = np.arctan2(y, x)
    return np.maximum(
        np.hypot(x, y) * (1 + 0.10 * np.sin(2 * a + 1.0) + 0.09 * np.sin(3 * a + 2.4) + 0.05 * np.sin(5 * a))
        + 0.035 * noise(G, 21 + i, 0.016),
        0,
    )


def make(key, i, first):
    j = JOBS[key]
    lo, h = np.array(j['lo'], float), j['h']
    G = grid(lo, j['hi'], h)
    C = cat_at(G)
    E = j['f'](G)
    cell, lean = j['cut']
    k = j['k']
    small = key in ('door', 'hat')
    free = None
    if key == 'door':
        E, free, hole, _, near = E
    if key == 'hat':
        E, free, near = E
    # the marks of the chisel, deeper at the joint
    cuts_ = blows(G, 31 + i, cell, lean)
    grain = 0.0003 * noise(G, 7 + i, 0.014)
    rough_ = lambda d, joint: (
        d + nd.gaussian_filter(cuts_ * (1 + joint * np.exp(-np.maximum(C, 0) / 0.025)), 1.0) * j['mark'] + grain
    )
    E = rough_(E, 1.2 if small else 2.2)
    F = smin(E, C + 0.004, k)
    F = np.maximum.reduce([F, E - k * 1.02, -0.022 - C])
    # the opening goes down to a thin wall over the chest, which the page paints as a dark room
    if key == 'door':
        F = np.maximum(F, -np.maximum(hole, 0.0100 - C))
        free = rough_(free, 0)
    # the brim keeps clear of the ears
    if key == 'hat':
        free = np.maximum(rough_(free, 0), 0.007 - C)
        F = np.maximum.reduce(
            [F, near[..., 1] - 0.005, np.minimum(np.hypot(near[..., 0], near[..., 2]) - 0.060, -0.010 - near[..., 1])]
        )
    if small:
        F = np.minimum(F, free)
    F = nd.gaussian_filter(F, 0.5)
    look = lambda f: (
        lambda q: nd.map_coordinates(f, ((q - lo) / h).reshape(-1, 3).T, order=1, mode='nearest').reshape(q.shape[:-1])
    )
    skin = look(F)
    # The breaks: 1 close to the cat, the others where the thing falls apart.
    rough = (
        nd.gaussian_filter(blows(G, 5 + i, 0.030, 0.15), 1.0)
        + 0.0013 * noise(G, 1 + i, 0.020)
        + 0.0005 * noise(G, 3 + i, 0.008)
    )
    B = C - j['c'] - np.clip(rough, -0.005, 0.007)
    # few flat breaks, and an edge that runs out into the skin
    if small:
        r = neck(key, G, i, near)
        flat = nd.gaussian_filter(blows(G, 5 + i, 0.040, 0.16), 1.0) + 0.0004 * noise(G, 3 + i, 0.010)
        B = C - np.clip(
            1.3 * j['c']
            - (0.0045 + 1.3 * j['c']) * (r / 1.3) ** 1.7
            + np.clip(flat, -0.0026, 0.0026) * np.clip(1.5 - 1.2 * r, 0, 1),
            -0.0045,
            j['c'] + 0.0010,
        )
    S = solid(F, lo, h, j['eps'])
    base = solid(B, lo, h, j['eps'])
    cuts = [B]
    sides = [[-B]]
    loose = (S - base).decompose()
    scar = S ^ base ^ solid(r - 1.3, lo, h, j['eps']) if small else S ^ base
    loose.sort(key=lambda s: -s.volume())
    body_ = loose[0]
    bits = sorted(scar.decompose(), key=lambda s: -s.volume())
    scar = total(bits[:1] if small else [p for p in bits if p.volume() > 2e-6])
    parts = [body_]
    for n, split in enumerate(j['split']):
        # the leaf breaks off at its hinge
        if split == 'leaf':
            _, leaf, _, l, _ = door(G)
            D = np.maximum(leaf - 0.0030, -(DW - 0.0115) - l[..., 0]) + rough * 0.05
        # the frame comes off as a slab with an open hole, the stone behind it is 1 more lump
        elif split == 'slab':
            D = (
                -0.0100
                + 0.0130 * np.clip(0.5 - hole / 0.004, 0, 1)
                - near[..., 2]
                + np.clip(rough, -0.006, 0.004) * 0.4
            )
        else:
            D = split(G) + rough * 0.8
        cuts.append(D)
        K = solid(D, lo, h, j['eps'])
        big = parts.index(max(parts, key=lambda s: s.volume())) if n == 0 else len(parts) - 1
        s = parts.pop(big)
        near_, away = s ^ K, s - K
        parts += [near_, away]
        was = sides.pop(big)
        sides += [was + [D], was + [-D]]
    clean = []
    for s in parts:
        bits = sorted(s.decompose(), key=lambda b: -b.volume())
        clean.append(total([b for b in bits if b.volume() > 2e-8]))
    fields = [look(np.abs(f)) for f in cuts]
    breaks = lambda q: np.minimum.reduce([f(q) for f in fields])
    inbox = lambda q: ((q > lo + h) & (q < np.array(j['hi']) - h)).all(-1)
    left = look(np.minimum(np.maximum(F, B), C))
    scarred = lambda q: np.where(inbox(q), left(q), cat_at(q))
    alone = [(lambda q, f=look(np.maximum.reduce([F] + c)): np.where(inbox(q), f(q), 0.05)) for c in sides]
    out = [finish(scar, breaks, skin, scarred, i)] + [
        finish(s, breaks, skin, alone[n], first + n) for n, s in enumerate(clean)
    ]
    # the wall at the back of the opening is told apart, so that the page can paint a dark room there
    if key == 'door':
        for o in out[2:]:
            p = o['p']
            o['side'][(o['side'] < 0.5) & (np.abs(cat_at(p) - 0.0100) < 0.0022) & (door(p)[2] < 0.0012)] = 0.25
    bodies = []
    for s in clean:
        solid_in = lambda g, s=s: inside(s, g)
        bodies.append(body(s, solid_in))
    print(
        key,
        'faces',
        [len(o['f']) for o in out],
        'volume',
        [round(s.volume(), 5) for s in [scar] + clean],
        'left out',
        round(sum(p.volume() for p in loose[1:]), 6),
        flush=True,
    )
    mid = body_.bounding_box()
    joint = np.average(arrays(scar)[0], axis=0)
    e = np.eye(3) * 0.02
    deep = unit(np.array([cat_at((joint - d)[None])[0] - cat_at((joint + d)[None])[0] for d in e]))
    return out, dict(
        deep=deep.tolist(), key=key, parts=len(clean), first=first, joint=joint.tolist(), box=list(mid), bodies=bodies
    )


def inside(s, G):
    """Which points of a grid lie in a solid, from slices of it."""
    import trimesh
    from trimesh.ray.ray_pyembree import RayMeshIntersector

    v, f = arrays(s)
    t = trimesh.Trimesh(v, f, process=False)
    return RayMeshIntersector(t).contains_points(G.reshape(-1, 3)).reshape(G.shape[:-1])


if __name__ == '__main__':
    all_, info, first = [], [], len(JOBS)  # parts 0 to 5 are the scars, the loose parts come after them
    for i, key in enumerate(JOBS):
        if only and key not in only:
            continue
        out, one = make(key, i, first)
        first += one['parts']
        all_ += out
        info.append(one)
    at = np.cumsum([0] + [len(o['p']) for o in all_])
    J = lambda k: np.concatenate([o[k] for o in all_])
    save(
        'extras-shape',
        {
            'all': {
                'index': np.concatenate([o['f'] + a for o, a in zip(all_, at)]),
                'position': (J('p'), 'pos16'),
                'normal': (J('n'), 'oct8'),
                'shade': (J('shade'), 'unorm8'),
                'side': (J('side'), 'unorm8'),
                'part': (J('part'), 'u8'),
            }
        },
        {},
    )
    h = 0.01
    lo = A(-0.30, -0.02, -0.40)
    G = grid(lo, A(0.30, 1.06, 0.40), h)
    cat = dict(lo=lo.tolist(), h=h, dim=list(G.shape[:3]), d=np.round(cat_at(G), 4).ravel().tolist())
    json.dump(
        {'cat': cat, 'extras': info, 'door': dict(at=DOOR[0].tolist(), turn=turned(DOOR[1]).tolist(), half=[DW, DH])},
        open(f'{W}/extras-bodies.json', 'w'),
    )
    print('faces', sum(len(o['f']) for o in all_), 'points', at[-1])
