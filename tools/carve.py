# Step 3 of the shapes. Cuts the block around a cat into pieces that fit together exactly: big slabs,
# chunks and thin flakes. What is left when every piece has gone is the cat itself. Nothing is modeled twice.
#
# Usage:  python tools/carve.py <sit|lie> [slabs chunks flakes]
# Reads:  work/<name>.npz
# Writes: work/<name>-cut.pkl, and work/<name>-label.*, which says for every place in the block which piece holds it
import sys, os, pickle, time, numpy as np, scipy.ndimage as nd, scipy.spatial as sp, manifold3d as m3
from skimage import measure

W = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'work')
name = sys.argv[1]
want = [int(a) for a in sys.argv[2:5]] or {'sit': [26, 80, 260], 'lie': [26, 70, 210]}[name]
rng = np.random.default_rng({'sit': 5, 'lie': 11}[name])
T = time.time()
say = lambda *a: print(f'{time.time() - T:6.1f}s', *a, flush=True)
z = np.load(f'{W}/{name}.npz')
d0, h0, o0 = z['d'], float(z['h']), z['o']
box = {'sit': ((-0.39, 0.0, -0.39), (0.39, 1.3, 0.39)), 'lie': ((-0.65, 0.0, -0.39), (0.65, 0.78, 0.39))}[name]
lo, hi = map(np.array, box)
# 1. The distance field on a coarser grid that covers the block and a bit more.
H = 0.0085
org = lo - 6 * H
dim = np.ceil((hi - lo) / H).astype(int) + 13
G = np.stack(np.meshgrid(*[org[k] + np.arange(dim[k]) * H for k in range(3)], indexing='ij'), -1).astype(np.float32)
q = (G - o0) / h0
c = np.clip(q, 0, np.array(d0.shape) - 1.001)
D = nd.map_coordinates(d0, c.reshape(-1, 3).T, order=1).reshape(dim) + np.linalg.norm(q - c, axis=-1) * h0
say('field', D.shape, round(float(D.min()), 3))


def mesh(field):
    v, f, _, _ = measure.marching_cubes(field, 0.0)
    return v * H + org, f


def solid(v, f):
    s = m3.Manifold(m3.Mesh(np.asarray(v, np.float32), np.asarray(f, np.uint32)))
    if s.status() != m3.Error.NoError:
        raise SystemExit(f'not a solid: {s.status()}')
    return s


def facets(level, count, bite, soft):
    """A rough hull around the cat at distance `level`: each patch is flattened to the plane of its nearest seed, as if by 1 blow."""
    S = nd.gaussian_filter(D, soft)
    g = np.stack(np.gradient(S, H), -1)
    band = np.abs(S - level) < H * 0.8
    pts = G[band]
    pick = pts[rng.integers(len(pts))][None]
    dist = np.full(len(pts), 1e9)
    for _ in range(count - 1):
        dist = np.minimum(
            dist, np.linalg.norm(pts - pick[-1], axis=1) * rng.uniform(0.75, 1.25, len(pts)).astype(np.float32)
        )
        pick = np.vstack([pick, pts[dist.argmax()]])
    at = lambda a, p: nd.map_coordinates(a, ((p - org) / H).T, order=1)
    n = np.stack([at(g[..., k], pick) for k in range(3)], -1)
    L = np.linalg.norm(n, axis=1, keepdims=True)
    n = np.where(
        L > 0.2,
        n / np.maximum(L, 1e-6),
        (pick - G[D < 0].mean(0)) / np.linalg.norm(pick - G[D < 0].mean(0), axis=1, keepdims=True),
    )
    n += rng.normal(size=n.shape) * 0.10
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    near = S < level + 0.16
    out = np.full(D.shape, 0.2, np.float32)
    p = G[near]
    _, k = sp.cKDTree(pick).query(p, workers=4)
    plane = ((p - pick[k]) * n[k]).sum(1) - bite * rng.uniform(-0.5, 1.0, len(pick))[k]
    # never deeper than the cat plus a thin skin
    out[near] = plane
    out = np.maximum(out, S - level - bite * 3.2)
    return np.minimum(out, D - level * 0.30)


def grow(level, count, bite, soft):
    F = facets(level, count, bite, soft)
    F = nd.gaussian_filter(F, 0.55)
    lab, k = nd.label(F < 0)
    size = nd.sum(F < 0, lab, range(1, k + 1))
    F[(lab != 1 + int(np.argmax(size))) & (F < 0)] = H
    return F


big = grow(0.105, 46, 0.020, 2.2) if want[0] else None
say('big hull')
small = grow(0.034, 420, 0.0075, 0.8)
say('small hull')
if big is not None:
    small = np.maximum(small, big + H * 0.6)
ground = lo[1] - G[..., 1]  # both hulls and the cat stand on the ground of the block
cat = np.maximum(D + 0.0012, -1)
parts = {}
for key, F in (('big', big), ('small', small), ('cat', cat)):
    F = np.maximum(F, ground + 0.0004).astype(np.float64)
    F[[0, -1]] = F[:, [0, -1]] = F[:, :, [0, -1]] = H
    v, f = mesh(F)
    parts[key] = solid(v, f)
    n0 = len(f)
    parts[key] = parts[key].simplify({'big': 0.0045, 'small': 0.0021, 'cat': 0.0026}[key])
    say(key, n0, 'faces, then', parts[key].num_tri(), 'volume', round(parts[key].volume(), 4))
parts_field = {'big': big, 'small': small, 'cat': cat}
block = m3.Manifold.cube(list((hi - lo).astype(float))).translate(list(lo.astype(float)))
parts['cat'] = parts['cat'] ^ block
parts['small'] = parts['small'] ^ block
parts['big'] = parts['big'] ^ block


def cells(shell, count):
    """Cuts a shell into Voronoi cells. The seeds spread evenly over the shell, denser at the side that a reader sees."""
    mm = shell.to_mesh()
    v = np.asarray(mm.vert_properties)[:, :3]
    f = np.asarray(mm.tri_verts)
    a = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    w = np.linalg.norm(a, axis=1)
    t = rng.choice(len(f), count * 30, p=w / w.sum())
    b = rng.dirichlet([1, 1, 1], len(t))
    p = (v[f[t]] * b[..., None]).sum(1)
    pick = [0]
    dist = np.full(len(p), 1e9)
    for _ in range(count - 1):
        dist = np.minimum(dist, np.linalg.norm(p - p[pick[-1]], axis=1))
        pick.append(int((dist * rng.uniform(0.6, 1.4, len(p))).argmax()))
    s = p[pick]
    out = []
    tree = sp.cKDTree(s)
    for i in range(count):
        near = tree.query(s[i], min(count, 26))[1][1:]
        r = float(np.linalg.norm(hi - lo))
        c = m3.Manifold.cube([r * 2] * 3, True).translate([float(x) for x in s[i]])
        for j in near:
            e = s[j] - s[i]
            L = np.linalg.norm(e)
            if L > 1e-6:
                e = -e / L
                m = (s[i] + s[j]) / 2
                c = c.trim_by_plane([float(x) for x in e], float(e @ m))
        got = shell ^ c
        for part in got.decompose():
            if part.volume() > 2e-7:
                out.append((part, i))
    return out, tree


groups, label = [], np.full(D[::2, ::2, ::2].shape, -1, np.int16)
P2 = G[::2, ::2, ::2]
inside = ((P2 > lo) & (P2 < hi)).all(-1)
fields = [parts_field[k][::2, ::2, ::2] for k in ('big', 'small', 'cat')]
label[inside & (fields[2] <= 0)] = -2
for kind, (outer, inner, count) in enumerate(
    [(block, parts['big'], want[0]), (parts['big'], parts['small'], want[1]), (parts['small'], parts['cat'], want[2])]
):
    shell = outer - inner
    got, tree = cells(shell, count)
    vol = sum(p.volume() for p, _ in got)
    m = inside & (fields[kind] > 0) & ((fields[kind - 1] <= 0) if kind else True)
    near = tree.query(P2[m])[1]
    mid = np.array([np.asarray(p.to_mesh().vert_properties)[:, :3].mean(0) for p, _ in got])
    own = np.array([i for _, i in got])
    dist = np.linalg.norm(P2[m][:, None] - mid[None], axis=-1) + 9.0 * (own[None] != near[:, None])
    label[m] = len(groups) + dist.argmin(1)
    say(['slabs', 'chunks', 'flakes'][kind], len(got), 'volume', round(vol, 4), 'of', round(shell.volume(), 4))
    groups += [(kind, p) for p, _ in got]
pickle.dump(
    {
        'groups': [
            (
                k,
                np.asarray(p.to_mesh().vert_properties)[:, :3].copy(),
                np.asarray(p.to_mesh().tri_verts).copy(),
                p.volume(),
            )
            for k, p in groups
        ],
        'lo': lo,
        'hi': hi,
    },
    open(f'{W}/{name}-cut.pkl', 'wb'),
)
label.tofile(f'{W}/{name}-label.bin')
import json

json.dump({'dim': label.shape, 'org': (org).tolist(), 'h': H * 2}, open(f'{W}/{name}-label.json', 'w'))
say('cut', len(groups), 'pieces, faces', sum(len(np.asarray(p.to_mesh().tri_verts)) for _, p in groups))
