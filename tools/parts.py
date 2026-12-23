# Cuts the sitting cat into 3 stones with the rough faces of a broken statue: the front paws, the head, and the
# body that is left. It also makes 1 rough brick.
# `side` is 1 on a broken face and 0 on the skin of the cat. All stand where they belong in the cat. The brick
# stands at its own middle.
#
# Usage:  python tools/parts.py, then node tools/pack.mjs parts
# Reads:  work/sit.npz
# Writes: work/raw/parts.*
import numpy as np, scipy.ndimage as nd, scipy.spatial as sp, manifold3d as m3
from skimage import measure
from finish import W, field, bake
from raw import save

z = np.load(f'{W}/sit.npz')
cat_at = field(z)


def noise(p, seed, cell):  # soft noise with bumps about `cell` wide, spread about 1
    n = 40
    g = nd.gaussian_filter(np.random.default_rng(seed).normal(size=(n,) * 3), 0.7, mode='wrap')
    g /= g.std()
    return nd.map_coordinates(g, (p / cell).reshape(-1, 3).T, order=2, mode='grid-wrap').reshape(p.shape[:-1])


def blows(p, seed, cell, lean):  # flat facets, each the mark of 1 blow
    r = np.random.default_rng(seed)
    lo, hi = p.reshape(-1, 3).min(0), p.reshape(-1, 3).max(0)
    s = r.uniform(lo, hi, (int(np.prod((hi - lo) / cell)) + 8, 3))
    b = r.normal(size=s.shape) * lean
    k = sp.cKDTree(s).query(p.reshape(-1, 3), workers=4)[1]
    return (((p.reshape(-1, 3) - s[k]) * b[k]).sum(1) + r.uniform(-0.5, 0.5, len(s))[k] * cell * lean).reshape(
        p.shape[:-1]
    )


def grid(lo, hi, h):
    n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1
    return np.stack(np.meshgrid(*[lo[k] + np.arange(n[k]) * h for k in range(3)], indexing='ij'), -1)


def solid(F, lo, h, eps):
    F = F.copy()
    F[[0, -1]] = F[:, [0, -1]] = F[:, :, [0, -1]] = h
    v, f, _, _ = measure.marching_cubes(F, 0.0)
    s = m3.Manifold(m3.Mesh((v * h + lo).astype(np.float32), f.astype(np.uint32)))
    if s.volume() < 0:
        s = m3.Manifold(m3.Mesh((v * h + lo).astype(np.float32), f[:, ::-1].copy().astype(np.uint32)))
    return s.simplify(eps)


def arrays(s):
    m = s.to_mesh()
    return np.asarray(m.vert_properties)[:, :3].astype(np.float64), np.asarray(m.tri_verts).astype(np.int64)


def slope(at, p, e=0.0016):
    n = np.stack([at(p + d) - at(p - d) for d in np.eye(3) * e], -1)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)


def finish(name, s, cut_at, skin_at, floor):
    """Splits the points along the broken edge, so that the edge stays sharp, and bakes normals and shade."""
    v, f = arrays(s)
    mid = v[f].mean(1)
    broken = np.abs(cut_at(mid)) < np.abs(skin_at(mid)) if skin_at else np.ones(len(f), bool)
    key = f + len(v) * broken[:, None]
    u, f = np.unique(key, return_inverse=True)
    f = f.reshape(-1, 3)
    side = (u >= len(v)).astype(np.float32)
    p = v[u % len(v)]
    fn = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    n = np.zeros_like(p)
    [np.add.at(n, f[:, k], fn) for k in range(3)]
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    if skin_at:
        q = side < 0.5
        n[q] = slope(skin_at, p[q])
    whole = (lambda q: np.maximum(skin_at(q), cut_at(q) * 0.7)) if skin_at else cut_at
    ao, th = bake(whole, p.astype(np.float32), n.astype(np.float32), floor)
    print(
        name,
        'volume',
        round(s.volume(), 6),
        'faces',
        len(f),
        'points',
        len(p),
        'broken',
        round(float(broken.mean()), 2),
        'box',
        p.min(0).round(3),
        p.max(0).round(3),
        flush=True,
    )
    return {
        'index': f,
        'position': (p, 'pos16'),
        'normal': (n, 'oct8'),
        'shade': (np.stack([ao, th], 1), 'unorm8'),
        'side': (side, 'unorm8'),
    }


def piece(name, lo, hi, h, want, base, wall, rough, seat, floor, eps, chips=1.3):
    """Keeps the part of the cat where base(points) < c and wall(points) < 0. It looks for the c that gives the volume we want."""
    lo = np.array(lo, float)
    G = grid(lo, hi, h)
    S = cat_at(G)
    cell, lean, bump = rough
    R = nd.gaussian_filter(blows(G, 5, cell, lean), 1.2) + bump * (
        noise(G, 1, cell * 0.8) * 0.5 + noise(G, 2, cell * 0.34) * 0.3 + noise(G, 3, cell * 0.13) * 0.16
    )
    # the edge has lost some chips
    R = R + bump * chips * np.clip(noise(G, 4, cell * 0.45) - 0.5, 0, 1.5) * np.clip(1 + S / 0.012, 0, 1)
    B = base(G) + R
    side = wall(G) + R * 0.4 if wall else -1.0
    cat = solid(S, lo, h, eps[0])
    a, b = -0.2, 0.5

    def keep(c, e):
        got = cat ^ solid(np.maximum(B - c, side), lo, h, e)
        return max(got.decompose(), key=lambda s: -np.linalg.norm(np.mean(arrays(s)[0], 0) - seat))

    for _ in range(14):
        c = (a + b) / 2
        a, b = (c, b) if keep(c, 0.002).volume() < want else (a, c)
    F = np.maximum(B - c, side)
    at = lambda q: nd.map_coordinates(F, ((q - lo) / h).reshape(-1, 3).T, order=1, mode='nearest').reshape(q.shape[:-1])
    return at, finish(name, keep(c, eps[1]), at, cat_at, floor)


def tail(p):  # the way to the end of the tail, which leans on the left leg
    a, b = np.array([-0.06, 0.10, 0.19]), np.array([0.004, 0.172, 0.174])
    t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * (b - a), axis=-1)


# a break through both front legs that leans to the reader
legs = lambda p: (
    (p[..., 1] - 0.12 + (p[..., 2] - 0.115) * 0.50 + (p[..., 0] - 0.06) * 0.10) * 0.88
    - 0.08 * np.clip((0.085 - p[..., 1]) / 0.03, 0, 1)
)
# free of the hind paws and of the tail
behind = lambda p: np.maximum.reduce([0.052 - p[..., 2], -0.028 - p[..., 0], 0.033 - tail(p)])


# a round break under the chin, so that a stump of the neck stays on
def neck(p):
    r2 = (p[..., 0] - 0.045) ** 2 + (p[..., 2] - 0.115) ** 2
    return 0.105 * np.tanh(r2 * 62.0) - p[..., 1] + 0.60


paw_at, paw = piece(
    'paw',
    (-0.07, -0.012, 0.03),
    (0.20, 0.30, 0.26),
    0.0016,
    0.0016,
    legs,
    behind,
    (0.034, 0.13, 0.0016),
    (0.06, 0.04, 0.15),
    0.0,
    (0.00022, 0.0004),
    0.5,
)
head_at, head = piece(
    'head',
    (-0.13, 0.56, -0.20),
    (0.22, 1.02, 0.36),
    0.0026,
    0.0127,
    neck,
    None,
    (0.080, 0.15, 0.0040),
    (0.045, 0.87, 0.165),
    -1.0,
    (0.00030, 0.0005),
)
out = {'paw': paw, 'head': head}

# The body: all that the other 2 leave. Its broken faces are the other side of theirs, so the 3 stones fit without a
# gap.
lo, h = np.array([-0.32, -0.012, -0.43]), 0.0030
G = grid(lo, (0.33, 1.02, 0.43), h)
left = lambda p: np.maximum(-paw_at(p), -head_at(p))
body = solid(np.maximum(cat_at(G), left(G)), lo, h, 0.0007)
out['body'] = finish('body', max(body.decompose(), key=lambda s: s.volume()), left, cat_at, 0.0)

# The brick: a small box of stone with worn, chipped edges.
size = np.array([0.09, 0.04, 0.0544])
h = 0.0009
lo = -size / 2 - 0.006
G = grid(lo, -lo, h)
q = np.abs(G) - size / 2
F = np.maximum.reduce(
    [
        q[..., 0],
        q[..., 1],
        q[..., 2],
        (q[..., 0] + q[..., 1]) * 0.71 + 0.0016,
        (q[..., 1] + q[..., 2]) * 0.71 + 0.0016,
        (q[..., 0] + q[..., 2]) * 0.71 + 0.0016,
        q.sum(-1) * 0.577 + 0.0028,
    ]
)
edge = np.clip(1 + (np.sort(q, -1)[..., 1]) / 0.007, 0, 1)
F = (
    F
    + 0.00035 * noise(G, 11, 0.016)
    + 0.00016 * noise(G, 12, 0.005)
    + 0.0030 * edge * np.clip(noise(G, 13, 0.010) - 0.55, 0, 1.4)
    + 0.0004
)
F = nd.gaussian_filter(F, 0.6)
at = lambda p: nd.map_coordinates(F, ((p - lo) / h).reshape(-1, 3).T, order=1, mode='nearest').reshape(p.shape[:-1])
out['brick'] = finish('brick', solid(F, lo, h, 0.00022), at, None, -size[1] / 2)
save('parts', out, {'brick': size.tolist()})
