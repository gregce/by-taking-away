# Carving on too long. Makes 8 stages of the sitting cat with the same triangles: the finished cat first, a
# pebble last. Each stage is a level set of a distance field that is blurred more and pushed inwards more, and it
# stands lower: the stone wears away from below too, so the table cuts it off a bit higher each time. The gaps
# between the legs then close by themselves, because they go down under the table. The points walk down the slope
# of the field to the next stage.
#
# Usage:  python tools/wear.py, then node tools/pack.mjs wear
# Reads:  work/sit.npz
# Writes: work/raw/wear.*
import numpy as np, scipy.ndimage as nd, scipy.sparse as ss, fast_simplification as fs
from skimage import measure
from finish import bake, field, W
from raw import save

H, LO, HI, STEPS, UNDER = 0.004, np.array([-0.38, -0.10, -0.42]), np.array([0.38, 1.06, 0.42]), 20, 0.10
SINK = [0, 0.045, 0.13, 0.255, 0.325, 0.345, 0.345, 0.345]  # how high in the stone the table cuts each stage
LEFT = [1, 0.89, 0.755, 0.595, 0.45, 0.29]  # the share of the volume that is left. The last 2 follow from their shape

z = dict(np.load(f'{W}/sit.npz'))
full = float(z['volume'])
h0, o0 = float(z['h']), z['o']
exact = field(z)
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def rod(x, line, thick):  # a bent rod that gets thinner
    best = np.full(x.shape[:-1], 9.0, np.float32)
    line = np.array(line, np.float32)
    thick = np.broadcast_to(np.array(thick, np.float32), len(line))
    for a, b, r, s in zip(line, line[1:], thick, thick[1:]):
        u = b - a
        c = np.clip((x - a) @ u / (u @ u), 0, 1)
        best = np.minimum(best, np.linalg.norm(x - a - c[..., None] * u, axis=-1) - (r + (s - r) * c))
    return best


def ball(x, at, r, lean=0.0):
    q = x - np.array(at, np.float32)
    c, s = np.cos(lean), np.sin(lean)
    q = np.stack([q[..., 0] * c + q[..., 1] * s, q[..., 1] * c - q[..., 0] * s, q[..., 2]], -1)
    a = np.linalg.norm(q / np.array(r), axis=-1)
    return (a * (a - 1) / (np.linalg.norm(q / np.array(r) ** 2, axis=-1) + 1e-6)).astype(np.float32)


dim = np.round((HI - LO) / H).astype(int) + 1
G = np.stack(np.meshgrid(*[LO[k] + np.arange(dim[k]) * H for k in range(3)], indexing='ij'), -1).astype(np.float32)
Y = G[..., 1]
D = np.concatenate([exact(g) for g in np.array_split(G, 12)]).astype(np.float32)
share = lambda f, floor: ((f < 0) & (Y >= floor)).sum() * H**3 / full
signed = lambda m: ((nd.distance_transform_edt(~m) - nd.distance_transform_edt(m)) * H).astype(np.float32)

# The tail wears flat on the table, and its tip slides down the leg. t = 0 is the finished cat, 1 and 2 are the next
# stages.
TAIL = np.array(
    [
        (-0.17, 0.04, -0.24),
        (-0.20, 0.035, -0.18),
        (-0.195, 0.035, -0.10),
        (-0.185, 0.035, -0.04),
        (-0.17, 0.035, 0.03),
        (-0.15, 0.035, 0.09),
        (-0.12, 0.045, 0.135),
        (-0.08, 0.07, 0.17),
        (-0.05, 0.11, 0.19),
        (-0.022, 0.145, 0.187),
        (0, 0.175, 0.172),
    ]
)


def tail(x, t):
    b = TAIL.copy()
    b[:, 1] -= 0.012 * t + 0.066 * t * np.clip((np.arange(11) - 5) / 5, 0, 1)
    return rod(x, b, max(0.026 - 0.013 * t, 0.004))


leg = rod(G, [(0.01, 0.40, 0.10), (0.015, 0.20, 0.115), (0.018, 0.11, 0.118), (0.03, 0.03, 0.16)], 0.030)
d = rod(G, TAIL, 0.0)
# the cat without its tail
bare = np.maximum(D, np.minimum(0.042 - d, (leg - d + 0.026) * 0.5))
del d, leg

# A round skull without ears. 2 round ears that get shorter stand on it.
skull = smax(signed(bare < -0.055) - 0.055, ball(G, (0.048, 0.765, 0.165), (0.121, 0.160, 0.175)), 0.02)
round_ = smax(bare, np.where(Y > 0.7, skull, -1), 0.012)
del skull
ears = lambda line, thick: np.minimum(
    *[rod(G, [(0.048 + side * a, b, c) for a, b, c in line], thick) for side in (-1, 1)]
)
blur = lambda f, b: nd.gaussian_filter(f, b / H)
# The low lump with its weight at the back, and a small bump to one side where the head was.
lump = smin(
    ball(G, (0.012, 0.435, -0.035), (0.220, 0.195, 0.235)), ball(G, (0.074, 0.615, 0.080), (0.090, 0.110, 0.10)), 0.13
)
F = [
    blur(
        smax(smin(round_, ears([(0.070, 0.865, 0.180), (0.101, 0.939, 0.200)], [0.045, 0.026]), 0.03), D - 0.014, 0.01),
        0.007,
    ),
    blur(smin(round_, ears([(0.060, 0.850, 0.175), (0.090, 0.884, 0.187)], [0.040, 0.034]), 0.02), 0.012),
    blur(round_, 0.018),
    blur(round_, 0.040) * 0.35 + lump * 0.65,
    ball(G, (0.02, SINK[5] + 0.125, -0.02), (0.198, 0.160, 0.208)),
]
del lump, round_, bare
for k, f in enumerate(F):  # push the surface inwards until the right share of the stone is left
    a, b = -0.06, 0.15
    for _ in range(20):
        m = (a + b) / 2
        if share(f + m, SINK[k + 1]) > LEFT[k + 1]:
            a = m
        else:
            b = m
    F[k] = (f + m).astype(np.float32)
    print('stage', k + 1, 'pushed', round(m, 4), 'left', round(share(F[k], SINK[k + 1]), 3), flush=True)
F += [
    ball(G, (0.025, SINK[6] + 0.086, 0.0), (0.162, 0.090, 0.138), 0.10),
    ball(G, (0.035, SINK[7] + 0.034, 0.02), (0.066, 0.036, 0.050), 0.07),
]
print('egg', share(F[5], SINK[6]), 'pebble', share(F[6], SINK[7]))
del G, Y

v, f, _, _ = measure.marching_cubes(z['d'], 0.0)
p, f = fs.simplify((v * h0 + o0).astype(np.float32), f.astype(np.int32), target_count=33000, agg=4)
p = p.astype(np.float64)
n = len(p)
e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
A = ss.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
A = ((A + A.T) > 0).astype(float)
A = ss.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
at = lambda a, x: nd.map_coordinates(a, ((x - LO) / H).reshape(-1, 3).T, order=1, mode='nearest').reshape(x.shape[:-1])


def slope(fn, x, e=H):
    return np.stack([(fn(x + d) - fn(x - d)) / (2 * e) for d in np.eye(3) * e], -1)


def solid(k, t):  # the stone between stage k and k + 1
    a, b = F[k - 1] if k else D, F[k]

    def fn(x):
        r = at(a, x) * (1 - t) + at(b, x) * t
        return smin(r, tail(x, k + t), 0.001 + 0.014 * min(k + t, 1)) if k < 2 else r

    return fn


normal = unit(
    np.stack(
        [nd.map_coordinates(g, ((p - o0) / h0).T, order=1) for g in np.gradient(nd.gaussian_filter(z['d'], 0.7))], -1
    )
).astype(np.float32)
P, N, S = [p.copy()], [normal], [np.stack(bake(exact, p.astype(np.float32), normal), 1)]
for k in range(len(F)):
    for i in range(STEPS):
        fn = solid(k, (i + 1) / STEPS)
        ease = min(1.0, (k * STEPS + i) / STEPS)
        # The small head gives its points back to the lump at the end of stage 4, or a tip stays on top of it.
        for _ in range(3 if k < 3 else 70 if k == 3 and i == STEPS - 1 else 10):
            g = unit(slope(fn, p))
            m = (A @ p - p) * (0.35 if k < 3 else 0.8) * ease
            m -= (m * g).sum(1, keepdims=True) * g
            p = p + m
            for _ in range(2):
                g = slope(fn, p)
                v = fn(p)[:, None] * g / np.maximum((g * g).sum(1, keepdims=True), 0.15)
                v *= np.minimum(1, 0.012 / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-9))
                p = p - v
    for _ in range(12):
        g = slope(fn, p)
        v = fn(p)[:, None] * g / np.maximum((g * g).sum(1, keepdims=True), 0.3)
        p = p - v * 0.8
    nn = unit(slope(fn, p, H * 1.5)).astype(np.float32)
    floor = SINK[k + 1]
    far = np.abs(fn(p)) * (p[:, 1] > floor)
    s = np.stack(bake(fn, p.astype(np.float32), nn, floor), 1)
    print(
        'stage',
        k + 1,
        'points off the surface',
        int((far > 0.003).sum()),
        'worst',
        round(float(far.max()), 4),
        flush=True,
    )
    # what lies deep under the table is nearly all the same, and packs well
    q = p.copy()
    low = q[:, 1] < floor - UNDER
    q[low, 1] = floor - UNDER
    s[low] = s[low].mean(0) if low.any() else 0
    under = p[:, 1] < floor
    nn[under] = unit(np.maximum(nn[under], [-1, 1e-4, -1]))
    s[under, 0] = 0.5
    nn[low] = np.round(nn[low] * 3) / 3
    P.append(q)
    N.append(nn)
    S.append(s)


def mix(P, x):  # the same blend as in wear.js
    x = min(x * (len(P) - 1), len(P) - 1 - 1e-9)
    i = int(x)
    t = x - i
    a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
    m0 = (c - b) if i == 0 else (c - a) / 2
    m1 = (c - b) if i + 2 >= len(P) else (d - b) / 2
    return b + (m0 + (3 * (c - b) - 2 * m0 - m1 + (m0 + m1 - 2 * (c - b)) * t) * t) * t


def vol(x):
    p = mix(P, x) - [0, mix(SINK, x), 0]
    p[:, 1] = np.maximum(p[:, 1], 0)
    return float(np.einsum('ij,ij->i', p[f[:, 0]], np.cross(p[f[:, 1]], p[f[:, 2]])).sum() / 6)


V = np.array([vol(i / 28) for i in range(29)])
print('volume of the finished cat', round(V[0], 4))
V /= V[0]
print('left', np.round(V, 4).tolist(), 'falls', bool((np.diff(V) < 0).all()))

out, boxes = {'index': f}, []
# places in 13 bits for the finished cat and in fewer for the small stones, as small whole numbers, because they
# pack better
for k in range(len(P)):
    top = [8191, 4095, 4095, 4095, 4095, 2047, 2047, 1023][k]
    lo = P[k].min(0)
    size = float((P[k].max(0) - lo).max())
    boxes.append([*lo.tolist(), size / top])
    out[f'p{k}'], out[f'n{k}'], out[f's{k}'] = (
        (np.round((P[k] - lo) / size * top), 'u16'),
        (N[k], 'oct8'),
        (np.round(S[k] * 63), 'u8'),
    )
save('wear', {'wear': out}, {'stages': len(P), 'boxes': boxes, 'sink': SINK})
