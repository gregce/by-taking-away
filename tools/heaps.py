# The 2 heaps of chips: 1 chip for each of the 6,323 messages. Every chip is laid on the chips before it, in the
# order of the stream, so any first part of the stream is a heap that stands by itself.
#
# Usage:  python tools/heaps.py, then node tools/pack.mjs heaps
# Writes: work/raw/heaps.*
import numpy as np, trimesh
from scipy.spatial import ConvexHull
from trimesh.ray.ray_pyembree import RayMeshIntersector
from raw import save

rng = np.random.default_rng(6323)
HEAPS = [('look', 3277), ('rest', 3046)]
# right and toward a reader who stands at 20 degrees: side by side, so that the eye sees about half
SEEN = [(0.27, 0.13), (-0.27, 0.13)]
a = np.radians(20)
AXIS = np.array([[r * np.cos(a) + f * np.sin(a), -r * np.sin(a) + f * np.cos(a)] for r, f in SEEN])
SIDE, HIGH, SMALL, BIG = 0.86, 0.22, 0.0180, 0.0320
CELL = 0.0014


# 5 flakes: a flat broken side below, a crooked ridge above, thin at 1 end. All have the same volume.
def flake(corners, ridge, tall, thin):
    t = np.sort(rng.uniform(-0.28, 0.28, corners) + np.arange(corners)) / corners * 2 * np.pi
    r = rng.uniform(0.40, 0.52, corners)
    low = np.stack([r * np.cos(t), rng.uniform(-0.05, 0.05, corners), r * np.sin(t) * thin], 1)
    u = np.linspace(-0.24, 0.20, ridge)
    top = np.stack(
        [
            u + rng.uniform(-0.05, 0.05, ridge),
            tall * rng.uniform(0.75, 1.1, ridge) * np.linspace(1, 0.5, ridge),
            rng.uniform(-0.17, 0.17, ridge) * thin,
        ],
        1,
    )
    m = trimesh.Trimesh(*(lambda p: (p, ConvexHull(p).simplices))(np.concatenate([low, top])))
    m = trimesh.convex.convex_hull(m)
    m.apply_translation(-m.center_mass)
    return m


flakes = [
    flake(5, 3, 0.46, 0.80),
    flake(6, 3, 0.36, 0.72),
    flake(4, 3, 0.52, 0.86),
    flake(6, 4, 0.44, 0.62),
    flake(5, 4, 0.32, 0.92),
]
mean = np.mean([m.volume for m in flakes])
for m in flakes:
    m.apply_scale((mean / m.volume) ** (1 / 3))
wide = np.mean([np.ptp(m.vertices, axis=0).max() for m in flakes])
for m in flakes:
    m.apply_scale(1 / wide)  # so that a size is the way across a chip
print(
    'across',
    [round(float(np.ptp(m.vertices, axis=0).max()), 2) for m in flakes],
    'faces',
    [len(m.faces) for m in flakes],
)


def matrix(q):
    x, y, z, w = q
    return np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ]
    )


def times(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array(
        [
            aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz,
        ]
    )


def about(axis, t):
    axis = np.asarray(axis, float)
    return np.append(axis / (np.linalg.norm(axis) + 1e-9) * np.sin(t / 2), np.cos(t / 2))


def pack_turn(q):  # 3 bytes, and the turn that they really mean
    q = q / np.linalg.norm(q) * (1 if q[3] >= 0 else -1)
    b = np.round((q[:3] * 0.5 + 0.5) * 255).astype(int)
    v = b / 255 * 2 - 1
    w = np.sqrt(max(0, 1 - v @ v))
    q = np.append(v, w)
    return b, q / np.linalg.norm(q)


n = sum(c for _, c in HEAPS)
label = rng.permutation(np.repeat(np.arange(len(HEAPS)), [c for _, c in HEAPS]))
size_no = np.zeros(n, int)
# the same mix of 16 sizes in every heap
for h, (_, c) in enumerate(HEAPS):
    size_no[label == h] = rng.permutation(np.floor(np.arange(c) * 16 / c).astype(int))
G = int(2 * SIDE / CELL) + 1
H = np.zeros((G, G))
line = np.arange(G) * CELL - SIDE
R = 5


def level(x, z):
    i, j = int(round((x + SIDE) / CELL)), int(round((z + SIDE) / CELL))
    return H[max(i - R, 0) : i + R + 1, max(j - R, 0) : j + R + 1].mean()


REACH = np.array([0.23 * (c / 3277) ** (1 / 3) for _, c in HEAPS])
seen = np.zeros(len(HEAPS), int)


def nearest(x, z):
    return int(np.argmin(np.hypot(AXIS[:, 0] - x, AXIS[:, 1] - z) / REACH))


ways = [(np.cos(t), np.sin(t)) for t in np.arange(12) * np.pi / 6]
STEP = 0.013

where, turns, at, rot, scale = (
    np.zeros((n, 3), int),
    np.zeros((n, 3), int),
    np.zeros((n, 3)),
    np.zeros((n, 3, 3)),
    SMALL + (BIG - SMALL) * size_no / 15,
)
for i in range(n):
    # the first chips of a heap lie loose on the wood, side by side
    h = label[i]
    c = AXIS[h]
    wide = max(0, 1 - seen[h] / 60)
    seen[h] += 1
    x, z = c + rng.normal(0, 0.021 * (1 - wide) + REACH[h] * 0.27 * wide, 2)
    hold = np.tan(np.radians(33 if label[i] else 31)) * rng.uniform(0.86, 1.12)
    stray = rng.random() < 0.022
    run = rng.exponential(0.030) + 0.012 if stray else 0
    for _ in range(90):  # roll down until the slope is gentle enough
        here = level(x, z)
        far, k = 0, 0
        for reach in (3, 2, 1):
            drops = [here - level(x + u * STEP * reach, z + v * STEP * reach) for u, v in ways]
            k = int(np.argmax(drops))
            if drops[k] > (hold if not stray else 0.12) * STEP * reach:
                far = STEP
                break
        if far:
            x += ways[k][0] * far
            z += ways[k][1] * far
            continue
        if run > 0:
            d = np.array([x, z]) - c
            d /= np.linalg.norm(d) + 1e-9
            t = np.array([x, z]) + d * run
            run = 0
            if np.hypot(*t) < 0.80 and nearest(*t) == h:
                x, z = t
            continue
        break
    e = 0.012
    gx, gz = (level(x + e, z) - level(x - e, z)) / (2 * e), (level(x, z + e) - level(x, z - e)) / (2 * e)
    up = np.array([-gx, 1, -gz])
    lean = about(np.cross([0, 1, 0], up) + 1e-9, np.arctan(np.hypot(gx, gz)))
    m = flakes[i % 5]
    V = m.vertices * scale[i]
    N = m.face_normals
    D = np.einsum('ij,ij->i', N, V[m.faces[:, 0]])
    best = None
    for _ in range(16):
        px, pz = np.array([x, z]) + rng.normal(0, 0.0045, 2)
        ix, iz = [int(round((p + SIDE) / (2 * SIDE) * 2047)) for p in (px, pz)]
        px, pz = ix / 2047 * 2 * SIDE - SIDE, iz / 2047 * 2 * SIDE - SIDE
        q = times(about([0, 1, 0], rng.uniform(0, 2 * np.pi)), about([1, 0, 0], np.pi if rng.random() < 0.3 else 0))
        q = times(about([rng.normal(), 0, rng.normal()], abs(rng.normal(0, 0.16))), times(lean, q))
        b, q = pack_turn(q)
        M = matrix(q)
        W, F = V @ M.T, N @ M.T
        lo, hi = W.min(0), W.max(0)
        i0, i1 = int(np.ceil((px + lo[0] + SIDE) / CELL)), int((px + hi[0] + SIDE) / CELL)
        j0, j1 = int(np.ceil((pz + lo[2] + SIDE) / CELL)), int((pz + hi[2] + SIDE) / CELL)
        X, Z = np.meshgrid(line[i0 : i1 + 1] - px, line[j0 : j1 + 1] - pz, indexing='ij')
        steep = np.where(np.abs(F[:, 1]) < 1e-4, 1e-4, F[:, 1])
        P = (D[:, None, None] - F[:, 0, None, None] * X - F[:, 2, None, None] * Z) / steep[:, None, None]
        top = P[steep > 0].min(0)
        bot = P[steep < 0].max(0)
        on = top > bot
        old = H[i0 : i1 + 1, j0 : j1 + 1]
        if on.sum() < 6:
            continue
        y = max((old - bot)[on].max(), -lo[1])
        gap = (y + bot - old)[on].mean()
        s = y + gap * 0.9
        if best is None or s < best[0]:
            best = (s, y, ix, iz, px, pz, b, M, i0, i1, j0, j1, top, on)
    _, y, ix, iz, px, pz, b, M, i0, i1, j0, j1, top, on = best
    iy = int(np.ceil(y / HIGH * 1023 - 0.3))
    y = iy / 1023 * HIGH
    old = H[i0 : i1 + 1, j0 : j1 + 1]
    old[on] = np.maximum(old[on], (top + y)[on])
    where[i] = ix, iz, iy
    turns[i] = b
    at[i] = px, y, pz
    rot[i] = M
    if i % 1000 == 0:
        print(i, flush=True)

# How open each chip lies at the end: rays from its middle to the sky, against all other chips.
V = np.concatenate([(flakes[i % 5].vertices * scale[i]) @ rot[i].T + at[i] for i in range(n)])
start = np.cumsum([0] + [len(flakes[i % 5].vertices) for i in range(n)])
F = np.concatenate([flakes[i % 5].faces + start[i] for i in range(n)])
ray = RayMeshIntersector(trimesh.Trimesh(V, F, process=False))
K = 96
k = np.arange(K) + 0.5
y = np.sqrt(1 - k / K * 0.97)
t = k * 2.39996
d = np.stack([np.sqrt(1 - y * y) * np.cos(t), y, np.sqrt(1 - y * y) * np.sin(t)], 1)
O = (at[:, None] + d[None] * scale[:, None, None] * 0.62).reshape(-1, 3)
open_ = 1 - ray.intersects_any(O, np.tile(d, (n, 1))).reshape(n, K).mean(1)
print('open', np.percentile(open_, [5, 25, 50, 75, 95]).round(2), 'lowest point', V[:, 1].min())

print(
    'chips nearer to another heap',
    sum(nearest(*at[i, [0, 2]]) != label[i] for i in range(n)),
    'farthest out',
    np.hypot(at[:, 0], at[:, 2]).max().round(3),
)
tops, area = [], CELL * CELL
X, Z = np.meshgrid(line, line, indexing='ij')
near = np.argmin([np.hypot(X - c[0], Z - c[1]) / m[1] ** (1 / 3) for c, m in zip(AXIS, HEAPS)], 0)
for h, (name, count) in enumerate(HEAPS):
    me = at[label == h]
    r = np.hypot(*(me[:, [0, 2]] - AXIS[h]).T)
    top = H[near == h].max()
    vol = H[near == h].sum() * area
    tops.append(
        {
            'name': name,
            'count': count,
            'at': [round(float(v), 4) for v in (AXIS[h][0], top, AXIS[h][1])],
            'reach': round(float(np.percentile(r, 95)), 3),
        }
    )
    print(
        name,
        count,
        'top',
        round(top, 3),
        'slope',
        round(
            float(
                np.degrees(
                    np.arctan(
                        np.polyfit(
                            np.hypot(X - AXIS[h][0], Z - AXIS[h][1])[(near == h) & (H > 0.02) & (H < top * 0.85)],
                            H[(near == h) & (H > 0.02) & (H < top * 0.85)],
                            1,
                        )[0]
                    )
                )
            ),
            1,
        ),
        'reach',
        tops[-1]['reach'],
        'volume of 1 chip',
        round(vol / count * 1e6, 2),
        'mean size',
        scale[label == h].mean().round(5),
    )
o = np.concatenate([[0], np.cumsum([len(m.vertices) for m in flakes])])
word = where[:, 0] | where[:, 1] << 11 | where[:, 2] << 22
low = size_no | np.round(np.clip(open_, 0, 1) * 15).astype(int) << 4
save(
    'heaps',
    {
        'flakes': {
            'index': np.concatenate([m.faces + o[i] for i, m in enumerate(flakes)]),
            'position': (np.concatenate([m.vertices for m in flakes]), 'f32'),
            'kind': (np.repeat(np.arange(5), [len(m.vertices) for m in flakes]), 'u8'),
        },
        'chips': {'where': (word.astype(np.uint32), 'u32'), 'turn': (np.concatenate([turns, low[:, None]], 1), 'u8')},
    },
    meta={'heaps': tops, 'side': SIDE, 'high': HIGH, 'small': SMALL, 'big': BIG},
)
