# The hollow back: the inside of a thin shell of the sitting cat, its broken rim, and the sticks that hold it.
# The outside is not stored. The page cuts it out of the finished cat with the same edge function, so the front
# stays the same to the last point.
#
# Usage:  python tools/back.py, then node tools/pack.mjs back
# Reads:  work/sit.npz
# Writes: work/raw/back.*
import multiprocessing as mp, numpy as np, scipy.ndimage as nd, trimesh, fast_simplification as fs
from scipy.spatial import cKDTree
from skimage import measure
from raw import save
from finish import W, field, bake

TRIES = 64  # raise it for a longer search
Z = dict(np.load(f'{W}/sit.npz'))
D, H, O = Z['d'], float(Z['h']), Z['o'].astype(float)
cat = field(Z)


# 1. What a reader in front sees must stay. The edge starts a little behind that, and wanders.
def seen():
    p, n = Z['p'][::3].astype(float), Z['n'][::3].astype(float)
    m = trimesh.Trimesh(Z['p'], Z['f'], process=False)
    keep = p[:, 1] > 0.86
    for a in range(-20, 40, 10):
        for y in (0.15, 0.7, 1.15):
            v = np.array([np.sin(np.radians(a)) * 4.4, y, np.cos(np.radians(a)) * 4.4]) - p
            v /= np.linalg.norm(v, axis=1, keepdims=True)
            k = np.where((np.einsum('ij,ij->i', n, v) > -0.02) & ~keep)[0]
            keep[k[~m.ray.intersects_any(p[k] + n[k] * 0.003, v[k])]] = True
    return p[keep]


LO, STEP, SIZE, FAR = np.array([-0.25, -0.02, -0.36]), 0.0125, np.array([40, 84, 58]), 0.17


def base():
    g = np.stack(np.meshgrid(*[np.arange(k) for k in SIZE], indexing='ij'), -1) * STEP + LO
    # opens the narrow place at the shoulders
    d = cKDTree(seen()).query(g.reshape(-1, 3))[0].reshape(SIZE)
    d = nd.gaussian_filter(d, 0.8) - 0.012
    d *= 1 + 1.6 * np.exp(-(((g - [0.02, 0.68, -0.05]) / 0.07) ** 2).sum(-1))
    return np.round(np.clip(d / FAR, 0, 1) * 255).astype(np.uint8)


def one_hole():  # small holes beside the big one look like worms, so they close
    a = np.argwhere(np.abs(D) < H * 1.2)
    p = a * H + O
    e = edge(p) > 0
    v = np.zeros(D.shape, bool)
    v[tuple(a[e].T)] = True
    lab, n = nd.label(v, np.ones((3, 3, 3)))
    size = np.bincount(lab.ravel())
    size[0] = 0
    small = p[e][lab[tuple(a[e].T)] != np.argmax(size)]
    print('holes', np.sort(size)[::-1][:5])
    at = (
        np.unique(np.vstack([np.floor((small - LO) / STEP).astype(int) + k for k in np.ndindex(2, 2, 2)]), axis=0)
        if len(small)
        else np.zeros((0, 3), int)
    )
    BASE[tuple(at.T)] = 0


tri = lambda x: np.abs(x - np.floor(x) - 0.5) * 2


def rag(p):  # the same lines stand in src/props/back.js
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    a = tri(x * 1.9 + y * 3.1 + z * 1.3 + 0.35 * tri(y * 5.3 - z * 3.7))
    b = tri(x * 7.3 - y * 8.9 + z * 5.1 + 0.5 * tri(y * 13.1 + x * 4.0))
    c = tri(x * 21.0 + y * 27.0 - z * 17.0)
    return a * 0.034 + b * 0.022 * tri(y * 2.3 + x * 1.1 + 0.2) + c * 0.004


def edge(p):  # below 0 the stone stands, above 0 it is gone
    q = ((p - LO) / STEP).reshape(-1, 3).T
    e = (
        nd.map_coordinates(BASE.astype(float), q, order=1, mode='nearest').reshape(p.shape[:-1]) / 255 * FAR
        - 0.006
        - rag(p)
    )
    return np.maximum(e, gap(p))


def gap(p):  # the stone stands up from the table here, on the wedge. Also in back.js
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    k = np.clip((0.125 - np.abs(x - 0.045)) / 0.085, 0, 1)
    return np.minimum(0.0200 * k * k * (3 - 2 * k) - 0.002 + 0.004 * k * tri(x * 23.0) - y, -0.19 - z)


def thick(p):  # 0.014 to 0.034, in flat blows: every cell of the wall is a small plane with its own tilt
    out = np.zeros(p.shape[:-1])
    for size, deep, lean in ((0.052, 0.010, 0.20), (0.030, 0.004, 0.13)):
        x = p / size
        o = np.floor(x - 0.5)
        one = np.full(out.shape, 9.0)
        far = np.zeros(out.shape)
        for k in np.ndindex(2, 2, 2):
            c = o + k
            h = np.modf(
                np.sin(c @ np.array([[127.1, 269.5, 113.5], [311.7, 183.3, 271.9], [74.7, 246.1, 124.6]])) * 43758.5453
            )[0]
            v = x - c - 0.5 - h * 0.32
            d = (v * v).sum(-1)
            m = d < one
            one[m] = d[m]
            far[m] = (h[..., 0] * deep / 2 + (v * h[..., ::-1]).sum(-1) * lean * size)[m]
        out += far
    return np.clip(0.0235 + out, 0.014, 0.034)


def clip(p, f, v):  # keeps the part of a mesh where v < 0
    s = v < 0
    k = s[f].sum(1)
    out = [f[k == 3]]
    new, at = [], {}

    def cut(a, b):
        key = (min(a, b), max(a, b))
        if key not in at:
            t = v[a] / (v[a] - v[b])
            at[key] = len(p) + len(new)
            new.append(p[a] + (p[b] - p[a]) * t)
        return at[key]

    for t in f[(k > 0) & (k < 3)]:
        while s[t[0]] == s[t[1]] or (s[t].sum() == 1) != s[t[0]]:
            t = np.roll(t, 1)
        a, b, c = t  # a stands alone on its side
        if s[a]:
            out.append([[a, cut(a, b), cut(a, c)]])
        else:
            x, y = cut(a, b), cut(a, c)
            out.append([[x, b, c], [x, c, y]])
    p = np.vstack([p, np.array(new).reshape(-1, 3)])
    f = np.vstack(out)
    u, i = np.unique(f, return_inverse=True)
    return p[u], i.reshape(-1, 3)


def shell():
    g = np.stack(np.meshgrid(*[np.arange(k) for k in D.shape], indexing='ij'), -1) * H + O
    near = D < 0.012
    e, t = np.full(D.shape, -1.0), np.full(D.shape, 0.025)
    e[near], t[near] = edge(g[near]), thick(g[near])
    deep = nd.gaussian_filter(D, 1.2) + t
    for j in range(int((0.075 - O[1]) / H)):  # open below: near the table only the way to the side counts
        side = t[:, j] - nd.distance_transform_edt(D[:, j] < 0) * H
        w = np.clip((0.075 - (j * H + O[1])) / 0.02, 0, 1)
        deep[:, j] = np.minimum(deep[:, j], deep[:, j] * (1 - w) + side * w)
    hole = deep < 0
    lab, n = nd.label(hole | ((e > 0) & (D < 0)))
    keep = lab == 1 + np.argmax(np.bincount(lab.ravel())[1:])
    deep[hole & ~keep] = 0.002
    stone = np.maximum(e, -deep)
    w = nd.gaussian_filter(np.clip(stone, -0.03, 0.03), 0.6)
    w[:, 0] = w[:, 1]
    p, f, _, _ = measure.marching_cubes(w, 0.0)
    p = p * H + O
    p, f = clip(p, f, cat(p) - 0.0002)
    p, f = clip(p, f, 0.0002 - p[:, 1])
    solid = np.maximum(D, w)
    at = field({'d': solid, 'h': H, 'o': O})
    p, f = fs.simplify(p.astype(np.float32), f, target_count=37000, agg=3)
    n = np.stack([nd.map_coordinates(x, ((p - O) / H).T, order=1) for x in np.gradient(nd.gaussian_filter(w, 0.5))], -1)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    a = p[f]
    k = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0])
    f = f if (k * n[f[:, 0]]).sum() > 0 else f[:, ::-1]
    return p, f, n, at


def back_of(p):  # how far a point can slide back until the stone of the full cat ends
    z = p[:, 2].copy()
    live = np.ones(len(p), bool)
    for _ in range(300):
        q = p.copy()
        q[:, 2] = z - 0.003
        live &= cat(q) < -0.004
        z[live] -= 0.003
        if not live.any():
            break
    return z


# 2. The sticks. Each goes from wall to wall (or to the table) through a point. Its ends are cut to the wall, .005
# deep into the stone.
class Wall:
    def __init__(self, p, f):
        self.m = trimesh.Trimesh(p, f, process=False)

    def way(self, p, d):  # how far it is to the stone or the table
        p, d = np.atleast_2d(p).astype(float), np.atleast_2d(d).astype(float)
        d = np.broadcast_to(d, p.shape)
        t = np.full(len(p), 9.0)
        x, r, _ = self.m.ray.intersects_location(p, d, multiple_hits=False)
        t[r] = np.linalg.norm(x - p[r], axis=1)
        down = d[:, 1] < -1e-3
        t[down] = np.minimum(t[down], p[down, 1] / -d[down, 1])
        return t


def rod(wall, a, b, r, seed, flat=0.8, bend=0.015, sides=9, rings=22, taper=0.8, knots=1.0):
    rng = np.random.default_rng(seed)
    L = np.linalg.norm(b - a)
    w = (b - a) / L
    s = np.cross(w, [0, 0, 1.0] if abs(w[2]) < 0.8 else [1.0, 0, 0])
    s /= np.linalg.norm(s)
    u = np.cross(w, s)
    ph = rng.uniform(0, 6.28, 4)
    th = np.arange(sides + 1) / sides * 2 * np.pi
    P, N, U, C = [], [], [], []
    for i in range(rings + 1):
        t = i / rings
        still = min(1, t * 6, (1 - t) * 6)
        off = (
            (
                s * np.sin(t * np.pi) * np.cos(ph[0])
                + u * np.sin(t * 2 * np.pi) * 0.5 * np.cos(ph[1])
                + u * np.sin(t * np.pi) * np.sin(ph[0])
                + (s * np.sin(t * 13 + ph[2]) * 0.16 + u * np.sin(t * 17 + ph[3]) * 0.12) * still
            )
            * bend
            * min(1, L / 0.35)
        )
        R = (
            r
            * (1 + (taper - 1) * t)
            * (
                1
                + knots
                * (
                    0.07 * np.sin(t * 9 + ph[2])
                    + 0.04 * np.sin(t * 23 + ph[1])
                    + 0.20 * np.exp(-(((t - 0.3 - 0.1 * ph[3] / 2) / 0.025) ** 2))
                )
            )
        )
        ring = R * (1 + 0.10 * np.cos(th * 3 + ph[3] + t * 1.5))
        mid = a + w * L * t + off
        C.append([*mid, R * (1 + flat) / 2])
        P.append(mid + np.outer(np.cos(th) * ring, s) + np.outer(np.sin(th) * ring * flat, u))
        n = np.outer(np.cos(th) * flat, s) + np.outer(np.sin(th), u)
        N.append(n / np.linalg.norm(n, axis=1, keepdims=True))
        U.append(np.stack([np.full(sides + 1, t * L), th / (2 * np.pi)], 1))
    gaps = []
    for i, out in ((0, -w), (rings, w)):  # scribe the ends: every point of the last ring goes on to the stone
        q = P[i] - out * 0.055
        t = wall.way(q, out)
        m = wall.way(P[i][:-1].mean(0) - out * 0.055, out)[0]
        t = np.where(np.abs(t - m) > 0.03, m, t)
        P[i] = q + out * (t[:, None] + 0.005)
        P[i][:, 1] = np.maximum(P[i][:, 1], 0.0004)
        gaps.append(m - 0.055)
    k = sides + 1
    F = [[i * k + j, i * k + j + 1, (i + 1) * k + j] for i in range(rings) for j in range(sides)] + [
        [i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j] for i in range(rings) for j in range(sides)
    ]
    P, N, U = np.vstack(P), np.vstack(N), np.vstack(U)
    F = np.array(F)
    ends = []
    for ring, out in ((0, -w), (rings, w)):
        o = len(P)
        q = P[ring * k : (ring + 1) * k]
        ends.append(q)
        P = np.vstack([P, q, q[:-1].mean(0)[None]])
        N = np.vstack([N, np.tile(out, (k + 1, 1))])
        U = np.vstack([U, np.full((k + 1, 2), -1.0)])
        F = np.vstack([F, [[o + j, o + j + 1, o + k] for j in range(sides)]])
    return fixed(P, F, N, U), np.array(C), ends


def fixed(P, F, N, U):
    a = P[F]
    bad = np.einsum('ij,ij->i', np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]), N[F].sum(1)) < 0
    F = F.copy()
    F[bad] = F[bad][:, ::-1]
    return P, F, N, U


# a split wedge: 2 halves that part at the thick end, each a bit uneven
def split(c, along, up, L, tall, wide, tip=0.12, seed=1, halves=2, crack=0.006):
    along, up = np.array(along, float), np.array(up, float)
    along /= np.linalg.norm(along)
    up -= along * (up @ along)
    up /= np.linalg.norm(up)
    s = np.cross(along, up)
    rng = np.random.default_rng(seed)
    out = []
    n = 7
    for h in range(halves):
        z0, z1 = (-1, 1) if halves == 1 else ((-1, 0.12) if h == 0 else (0.12, 1))
        g = []
        for i in range(n + 1):
            x = i / n
            open_ = crack * max(0, 1 - x / 0.55) ** 1.4 * (0 if halves == 1 else (-1 if h == 0 else 1))
            top = tall * (1 + (tip - 1) * x) * (1 + (0.03 if h else -0.05) * (1 - x))
            j = rng.uniform(-1, 1, 6) * 0.0007
            zs = [z0 * wide / 2, z1 * wide / 2]
            k = 0 if halves == 1 else (1 if h == 0 else 0)
            zs[k] += open_
            g.append(
                [
                    c
                    + along * (x * L + (0 if i else (0.004 * h + j[4] * 3)))
                    + s * (zs[a] + j[a] * 1.4)
                    + up * (b * top + (j[2 + a] if b else 0))
                    for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))
                ]
            )
        g = np.array(g)
        P, N, U, F = [], [], [], []
        mid = g.mean((0, 1))

        def quad(q, uv):
            m = np.cross(q[1] - q[0], q[2] - q[0])
            m /= np.linalg.norm(m) + 1e-12
            m = m if m @ (np.mean(q, 0) - mid) > 0 else -m
            o = len(P)
            P.extend(q)
            N.extend([m] * 4)
            U.extend(uv)
            F.extend([[o, o + 1, o + 2], [o, o + 2, o + 3]])

        for i in range(n):
            for a in range(4):
                b = (a + 1) % 4
                quad(
                    [g[i, a], g[i, b], g[i + 1, b], g[i + 1, a]],
                    [
                        [i / n * L, a * 0.23 + h * 0.4],
                        [i / n * L, a * 0.23 + 0.2 + h * 0.4],
                        [(i + 1) / n * L, a * 0.23 + 0.2 + h * 0.4],
                        [(i + 1) / n * L, a * 0.23 + h * 0.4],
                    ],
                )
        quad(list(g[0]), [[-1, -1]] * 4)
        quad(list(g[n]), [[-1, -1]] * 4)
        out.append(fixed(np.array(P), np.array(F), np.array(N), np.array(U)))
    return join(out)


def join(parts):
    o, F = 0, []
    for p in parts:
        F.append(p[1] + o)
        o += len(p[0])
    return (
        np.vstack([p[0] for p in parts]),
        np.vstack(F),
        np.vstack([p[2] for p in parts]),
        np.vstack([p[3] for p in parts]),
    )


def dab(wall, tip, out, r, seed):  # a dab of plaster around the end of a stick, pressed on the wall
    rng = np.random.default_rng(seed)
    k = 14
    th = np.arange(k) / k * 2 * np.pi
    s = np.cross(out, [0.3, 0.5, 0.8])
    s /= np.linalg.norm(s)
    u = np.cross(out, s)
    ph = rng.uniform(0, 6.28, 3)
    lump = 1 + 0.20 * np.sin(th * 2 + ph[0]) + 0.13 * np.sin(th * 3 + ph[1]) + 0.08 * np.sin(th * 5 + ph[2])
    P = []
    for big, up in ((0.85, 0.017), (1.25, 0.0135), (1.55, 0.008), (1.85, 0.003), (2.0, -0.004)):
        q = (
            tip
            + np.outer(np.cos(th) * r * big * (lump if big > 1 else 1), s)
            + np.outer(np.sin(th) * r * big * (lump if big > 1 else 1), u)
        )
        t = wall.way(q - out * 0.05, out)
        t = np.where(np.abs(t - 0.05) > 0.016, 0.05, t)
        P.append(q + out * (t - 0.05 - up * (0.8 + 0.3 * lump))[:, None])
    P = np.vstack(P)
    F = np.array(
        [
            f
            for i in range(4)
            for j in range(k)
            for f in (
                [i * k + j, i * k + (j + 1) % k, (i + 1) * k + j],
                [i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j],
            )
        ]
    )
    a = P[F]
    g = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0])
    N = np.zeros_like(P)
    for c in range(3):
        np.add.at(N, F[:, c], g)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
    N = N if (N[2 * k : 3 * k] @ -out).mean() > 0 else -N
    return fixed(P, F, N, np.zeros((len(P), 2)))


def tube(path, r, sides=6):
    path = np.array(path)
    T = np.gradient(path, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    up = np.cross(T[0], [0.3, 0.2, 0.9])
    up /= np.linalg.norm(up)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    th = np.arange(sides + 1) / sides * 2 * np.pi
    P, N, U = [], [], []
    for c, t, l in zip(path, T, L):
        up = up - t * (up @ t)
        up /= np.linalg.norm(up)
        s = np.cross(t, up)
        n = np.outer(np.cos(th), up) + np.outer(np.sin(th), s)
        N.append(n)
        P.append(c + n * r)
        U.append(np.stack([np.full(sides + 1, l), th / (2 * np.pi)], 1))
    k = sides + 1
    F = [[i * k + j, i * k + j + 1, (i + 1) * k + j] for i in range(len(path) - 1) for j in range(sides)] + [
        [i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j] for i in range(len(path) - 1) for j in range(sides)
    ]
    return fixed(np.vstack(P), np.array(F), np.vstack(N), np.vstack(U))


# A point inside, the way, the radius, how flat. 0 is the long post, 1 the cross bar with the string, 6 the short
# one at the shoulders.
STICKS = [
    ((0.0, 0.40, -0.025), (0.05, 1, 0.56), 0.0145, 0.8),
    ((0.0, 0.47, -0.032), (1, 0.17, 0.05), 0.0115, 0.6),
    ((0.03, 0.30, -0.115), (-0.55, 1, 0.10), 0.0100, 0.9),
    ((-0.01, 0.22, -0.135), (1, -0.20, 0.1), 0.0105, 0.7),
    ((0.02, 0.26, -0.085), (0.42, 1, 0.36), 0.0110, 0.95),
    ((-0.05, 0.17, -0.09), (-0.42, 1, 0.30), 0.0090, 0.7),
    ((0.01, 0.62, -0.05), (-1, 0.42, 0.25), 0.0085, 0.9),
    ((0.0, 0.11, -0.16), (0.75, 1, 0.5), 0.0085, 0.7),
]


def props(wall):
    out, info, lines, tips = [], [], [], []
    OPEN = cKDTree(Z['p'][::2][edge(Z['p'][::2].astype(float)) > 0])
    for i, (c, w, r, flat) in enumerate(STICKS):
        c, w0 = np.array(c, float), np.array(w, float)
        w0 /= np.linalg.norm(w0)
        rng = np.random.default_rng(i)
        best = None
        for k in range(900):  # the first way near the wish whose 2 ends meet sound stone, away from the broken edge
            w = w0 + rng.normal(size=3) * 0.0006 * k
            w /= np.linalg.norm(w)
            o = c + rng.normal(size=3) * 0.00006 * k
            ta, tb = wall.way(np.array([o, o]), np.array([-w, w]))
            a, b = o - w * ta, o + w * tb
            if max(ta, tb) > 2 or not all(q[2] > -0.25 if q[1] < 0.002 else OPEN.query(q)[0] > 0.045 for q in (a, b)):
                continue
            s = np.cross(w, [0.3, 0.5, 0.8])
            s /= np.linalg.norm(s)
            u = np.cross(w, s)
            th = np.arange(12) / 12 * 6.283
            ring = o + 1.1 * r * (np.outer(np.cos(th), s) + np.outer(np.sin(th), u))
            far = max(np.abs(wall.way(ring + (q - o) - d * 0.05, d) - 0.05).max() for q, d in ((a, -w), (b, w)))
            if far < 0.022:
                best = a, b, w
                break
        if best is None:
            raise SystemExit(f'stick {i} finds no hold')
        a, b, w = best
        m, line, ends = rod(wall, a, b, r, i + 3, flat)
        out.append((*m, 0))
        info.append((a + b) / 2)
        lines.append(line)
        tips.append((a, b, w, r))
        gap_ = [float(max(0, (wall.way(q[:-1] - o * 0.04, o) - 0.04).max())) for q, o in ((ends[0], -w), (ends[1], w))]
        print(
            'stick',
            i,
            'try',
            k,
            np.round(a, 3),
            np.round(b, 3),
            'long',
            round(np.linalg.norm(b - a), 3),
            'gap',
            np.round(gap_, 4),
        )
        if max(gap_) > 0.002:
            raise SystemExit(f'stick {i} hangs in the air')
    return out, info, lines, tips


# 3. How they come out: a small stiff body simulation against the stone, the table and the sticks that lie there. A
# hand pulls each stick out by its upper end, and then it falls. Of many tries the one with the best rest is kept.
G, DT, FPS = 6.5, 1 / 240, 30
ORDER = [6, 4, 1, 5, 2, 3, 7, 0, 8]
# how much of the weight the hand carries until the stick is out of the shell
HOLD = {6: 1, 1: 1, 3: 1, 0: 0.7, 7: 0.7}


def spin(q, v):
    u = q[:3]
    return v + 2 * np.cross(u, np.cross(u, v) + q[3] * v)


def fall(at, line, rest, rng, hold):
    x = line[:, :3].mean(0)
    c, rad = line[:, :3] - x, line[:, 3]
    pick = np.linspace(0, len(c) - 1, 12).astype(int)
    c, rad = c[pick], rad[pick]
    L = np.linalg.norm(c[-1] - c[0])
    iI = 12 / L**2 if L > 0.15 else 12 / 0.15**2
    q, v, w = np.array([0, 0, 0, 1.0]), np.zeros(3), np.zeros(3)
    first = at(c + x)
    hand = c[-1] * rng.uniform(0.0 if hold == 1 else -0.8, 0.8)
    side = rng.uniform(-0.5, 0.5)
    goal = np.array([side, rng.uniform(0, 0.25) if hold == 1 else 0, -1.0]) * rng.uniform(0.7, 1.1)
    twist = rng.uniform(-1.6, 1.6) * (1 if L < 0.4 else 3)
    keys = [(*x, *q)]
    out = False
    quiet = 0
    stop = -rng.uniform(0.38, 0.52)
    others = np.vstack(rest) if rest else None
    for n in range(1, int((2.6 if L < 0.4 else 3.4) / DT)):
        p = np.array([spin(q, k) for k in c])
        P = p + x
        free = P[:, 2].max() < -0.30
        out = out or x[2] < stop
        v[1] -= G * DT * (1 if out or free else 1 - hold)
        if not out:
            h = spin(q, hand)
            f = np.clip((goal - v - np.cross(w, h)) * 14, -11, 11) * DT
            f[1] *= 1 if hold == 1 and not free else 0
            v += f
            w += np.cross(h, f) * iI * 0.5
            w[1] += twist * DT * 2
        elif P[:, 1].max() > 0.12:
            w[1] += twist * DT * 2
        need = np.minimum(rad, first + n * DT * 0.06)
        d = at(P)
        hits = []
        for i in np.where(d < need)[0]:
            e = 0.003
            g = np.array([at((P[i] + k)[None])[0] - at((P[i] - k)[None])[0] for k in np.eye(3) * e])
            l = np.linalg.norm(g)
            if l > 1e-6:
                hits.append((i, g / l, need[i] - d[i]))
        for i in np.where(P[:, 1] < rad)[0]:
            hits.append((i, np.array([0, 1.0, 0]), rad[i] - P[i, 1]))
        if others is not None and P[:, 1].min() < 0.06:
            for i in range(len(P)):
                k = P[i] - others[:, :3]
                m = np.linalg.norm(k, axis=1)
                j = np.argmin(m - others[:, 3])
                if m[j] < rad[i] + others[j, 3]:
                    hits.append((i, k[j] / (m[j] + 1e-9), min(0.01, rad[i] + others[j, 3] - m[j])))
        for i, nn, deep in hits:
            a = p[i]
            u = v + np.cross(w, a)
            vn = u @ nn
            cn = np.cross(a, nn)
            jn = max(0, (min(1.2, deep * 14) - vn) / (1 + cn @ cn * iI)) * 0.8
            t = u - nn * vn
            tl = np.linalg.norm(t) + 1e-9
            t /= tl
            ct = np.cross(a, t)
            jt = min(tl / (1 + ct @ ct * iI), jn * 0.42)
            J = nn * jn - t * jt
            v += J
            w += np.cross(a, J) * iI
        if hits:
            v *= 1 - (1.5 if not free else 3.5) * DT
            w *= 1 - (2 if not free else 7) * DT
        l = np.linalg.norm(w)
        w *= min(1, 9 / (l + 1e-9))
        x = x + v * DT
        q = q + 0.5 * DT * np.r_[w * q[3] + np.cross(w, q[:3]), -w @ q[:3]]
        q /= np.linalg.norm(q)
        if n % round(1 / DT / FPS) == 0:
            keys.append((*x, *q))
        quiet = quiet + 1 if out and np.linalg.norm(v) < 0.03 and np.linalg.norm(w) < 0.15 else 0
        if quiet > 14:
            break
    P = np.array([spin(q, k) for k in c]) + x
    r = np.hypot(P[:, 0], P[:, 2])
    lift = P[:, 1].max()
    near = 9 if others is None else min(np.linalg.norm(P[:, None, :3] - others[None, :, :3], axis=-1).min(), 9)
    bad = (
        60 * max(0, r.max() - (0.79 if L < 0.9 else 0.97))
        + 25 * max(0, abs(x[0]) - 0.30)
        + 30 * max(0, np.abs(P[:, 0]).max() - max(0.40, L / 2 + 0.06))
        + 40 * max(0, P[:, 2].max() + 0.37)
        + 40 * max(0, lift - 0.035)
        + 20 * max(0, 0.035 - near)
        + 0.5 * len(keys) / FPS
        + 4 * max(0, max(k[1] for k in keys) - keys[0][1] - 0.02)
        + (3 if quiet <= 14 else 0)
        + 2 * max(0, 0.5 + x[2])
    )
    return bad, np.array(keys), np.c_[P, rad]


def one(seed):
    return fall(*JOB[:3], np.random.default_rng(seed), JOB[3])


def tries(at, line, rest, i):
    global JOB
    JOB = at, line, rest, HOLD.get(i, 0)
    with mp.get_context('fork').Pool(8) as pool:
        return pool.map(one, range(i * 1000, i * 1000 + TRIES * (16 if i == 0 else 1)))


def shove(c):  # the wedge is pulled straight out along the table and stops
    t = np.arange(0, 26) / FPS
    go = 0.30 * (1 - (1 - np.clip(t / 0.8, 0, 1)) ** 2.4)
    a = 0.55 * np.clip(t / 0.8, 0, 1) ** 1.5
    return np.stack(
        [c[0] + go * 0.55, np.full(len(t), c[1]), c[2] - go * 0.62, 0 * a, np.sin(a / 2), 0 * a, np.cos(a / 2)], 1
    )


if __name__ == '__main__':
    BASE = base()
    one_hole()
    one_hole()
    p, f, n, at = shell()
    print('shell', len(f), p.min(0), p.max(0))
    ao, th = bake(at, p + n * 0.001, n)
    wall = Wall(p, f)
    sticks, info, lines, tips = props(wall)
    # The knot: string around the post and the cross bar, with a loose end.
    wa, wb = tips[0][2], tips[1][2]
    q = np.cross(wa, wb)
    q /= np.linalg.norm(q)
    near = lambda i, j: lines[i][
        np.argmin(np.linalg.norm(lines[i][:, None, :3] - lines[j][None, :, :3], axis=-1).min(1)), :3
    ]
    x = np.linalg.solve(np.stack([wa, -wb, q], 1), tips[1][0] - tips[0][0])
    mid = (near(0, 1) + near(1, 0)) / 2
    gap_ = abs(x[2]) / 2
    print('crossing', mid, 'gap', gap_)
    q = q if q[2] < 0 else -q
    t = np.linspace(0, 1, 170)
    lash = []
    RS = 0.0040
    for k, d in enumerate(((wa + wb) / np.linalg.norm(wa + wb), (wa - wb) / np.linalg.norm(wa - wb))):
        e = np.cross(q, d)
        g = t * 2 * np.pi * 3.5
        lash.append(
            mid
            + np.outer(np.cos(g) * (gap_ + 0.0185), q)
            + np.outer(np.sin(g) * 0.0215, e)
            + np.outer((t - 0.5) * 0.024, d)
        )
    s0 = lash[1][-1]
    u = np.linspace(0, 1, 70)[1:, None]
    hang = s0 + np.hstack(
        [
            -0.046 * np.sin(u * 2.2) + 0.010 * np.sin(u * 11) * u,
            0.012 * np.sin(u * 3.1) - 0.235 * u**1.3,
            -0.075 * np.sin(u * 1.7) + 0.010 * np.sin(u * 8) * u,
        ]
    )
    parts, ids = [*sticks], list(range(8))
    loose = np.zeros(sum(len(k[0]) for k in sticks))
    for path, free in ((lash[0], 0), (np.vstack([lash[1], hang]), 69)):
        m = tube(path, RS)
        parts.append((*m, 1))
        ids.append(1)
        k = np.zeros(len(path))
        k[len(path) - free :] = np.arange(free) / max(free - 1, 1)
        loose = np.r_[loose, np.repeat(k, 7)]
    # Plaster on 7 ends stays on the wall. 3 thin shims sit beside ends and go with their stick.
    for i, end in ((0, 1), (1, 0), (2, 1), (3, 1), (4, 1), (5, 1), (6, 0)):
        a, b, w, r = tips[i]
        tip, out = (a, -w) if end == 0 else (b, w)
        parts.append((*dab(wall, tip, out, r, i + 20), 2))
        ids.append(9)
    for i, end, way in ((1, 1, (0, 1, 0)), (3, 0, (0, 1, 0)), (6, 1, (0, 1, 0.3))):
        a, b, w, r = tips[i]
        tip, out = (a, -w) if end == 0 else (b, w)
        up = np.array(way, float)
        up -= out * (up @ out)
        up /= np.linalg.norm(up)
        go = out - up * 0.10
        parts.append((*split(tip - out * 0.040 + up * (r * 0.92), go, up, 0.052, 0.0095, 0.017, 0.2, i, 1), 0))
        ids.append(i)
    c = np.array([0.047, 0.0004, -0.306])
    along = np.array([-0.42, 0, 0.907])
    parts.append((*split(c, along, (0, 1, 0), 0.104, 0.027, 0.038, 0.10, 5, crack=0.0026), 0))
    ids.append(8)
    top = c + np.array([-0.007, 0.0245, 0.010])
    parts.append((*split(top, (-0.22, -0.225, 0.97), (0.05, 1, 0.2), 0.066, 0.0045, 0.024, 0.5, 8, 1), 0))
    ids.append(8)
    info.append(c + along * 0.04)
    rest, tracks, starts, clock = [], {}, {}, 0.0
    for i in ORDER[:-1]:
        best = min(tries(at, lines[i], rest, i), key=lambda k: k[0])
        tracks[i] = best[1]
        rest.append(best[2])
        info[i] = tracks[i][0, :3]
        print(
            'fall',
            i,
            'bad',
            round(best[0], 2),
            'seconds',
            round(len(best[1]) / FPS, 2),
            'lies at',
            np.round(best[1][-1, :3], 2),
            'ends',
            np.round(best[2][[0, -1], :3], 2).tolist(),
            'highest',
            round(best[1][:, 1].max() - best[1][0, 1], 3),
            flush=True,
        )
    tracks[8] = shove(info[8])
    span = {i: len(tracks[i]) / FPS for i in ORDER}
    for i in ORDER:
        starts[i] = clock
        clock += 0.30 + 0.22 * span[i]
    end = max(starts[i] + span[i] for i in ORDER)
    print('all', round(end, 2), 'seconds')
    keys, meta = [], []
    for i in range(9):
        meta.append([*np.round(info[i], 4).tolist(), round(starts[i], 3), len(keys), len(tracks[i])])
        keys += tracks[i].tolist()
    keys = np.array(keys)
    P, N, U, F, I, K, o = [], [], [], [], [], [], 0
    for (pp, ff, nn, uu, kind), i in zip(parts, ids):
        P.append(pp)
        N.append(nn)
        U.append(uu)
        F.append(ff + o)
        I.append(np.full(len(pp), i))
        K.append(np.full(len(pp), kind))
        o += len(pp)
    # nothing may look out through the finished skin
    P, N, U, F, I, K = map(np.concatenate, (P, N, U, F, I, K))
    loose = np.r_[loose, np.zeros(len(P) - len(loose))]
    far = cat(P)
    k = (I != 8) & (P[:, 1] > 0.02) & (far > -0.004)
    g = np.stack([cat(P + e) - cat(P - e) for e in np.eye(3) * 0.003], 1)
    g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-9
    P[k] -= (g * (far + 0.004)[:, None])[k]
    print('pulled in', k.sum(), 'most', far[k].max(initial=0))
    wo, _ = bake(at, P + N * 0.002, N)
    print('wood', len(F))
    save(
        'back',
        {
            'wall': {
                'index': f,
                'position': (p, 'pos16'),
                'normal': (n, 'oct8'),
                'shade': (np.stack([ao, th], 1), 'unorm8'),
                'slide': (((p[:, 2] - back_of(p)) / 0.7), 'unorm8'),
            },
            'props': {
                'index': F,
                'position': (P, 'pos16'),
                'normal': (N, 'oct8'),
                'grain': (U, 'f16'),
                'part': (np.stack([I, K, np.round(wo * 255), np.round(loose * 255)], 1), 'u8'),
            },
            'path': {
                'at': (np.round(keys[:, :3] * 8192) / 8192, 'f32'),
                'turn': (np.round(keys[:, 3:] * 4096) / 4096, 'f32'),
            },
            'edge': {'far': (BASE.transpose(2, 1, 0).reshape(-1, 4), 'u8')},
        },
        {
            'low': LO.tolist(),
            'step': STEP,
            'size': SIZE.tolist(),
            'far': FAR,
            'sticks': meta,
            'end': round(end, 3),
            'fps': FPS,
            'knot': np.round(mid, 3).tolist(),
        },
    )
