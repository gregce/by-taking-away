# Step 4 of the shapes. Gives the cut pieces a broken surface that fits its neighbors, and exact normals.
#
# Usage:  python tools/pieces.py <sit|lie>
# Reads:  work/<name>.npz and work/<name>-cut.pkl
# Writes: work/<name>-pieces.npz
import sys, os, time, pickle, numpy as np, scipy.ndimage as nd

W = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'work')
name = sys.argv[1]
T = time.time()
say = lambda *a: print(f'{time.time() - T:6.1f}s', *a, flush=True)
cut = pickle.load(open(f'{W}/{name}-cut.pkl', 'rb'))
lo, hi = cut['lo'], cut['hi']
z = np.load(f'{W}/{name}.npz')
D, H, O = z['d'], float(z['h']), z['o']
seed = {'sit': 3, 'lie': 9}[name]


def lattice(seed, cells):
    g = np.random.default_rng(seed).normal(size=(cells + 6,) * 3 + (3,))
    g = nd.gaussian_filter(g, (0.75, 0.75, 0.75, 0))
    return (g / g.std()).astype(np.float32)


OCT = [
    (lattice(seed, 5), 5, 0.020),
    (lattice(seed + 1, 13), 13, 0.0085),
    (lattice(seed + 2, 34), 34, 0.0036),
    (lattice(seed + 3, 80), 80, 0.0014),
]


def catd(p):
    q = (p - O) / H
    c = np.clip(q, 0, np.array(D.shape) - 1.001)
    return nd.map_coordinates(D, c.T, order=1) + np.linalg.norm(q - c, axis=1) * H


def bend(p):
    """The same small push for every mesh at the same place, so neighbors still fit. It fades to nothing at the cat and at the ground."""
    out = np.zeros_like(p)
    size = (hi - lo).max() + 0.3
    for g, cells, amp in OCT:
        q = (p - (lo - 0.15)) / size * cells + 2
        out += (
            np.stack(
                [nd.map_coordinates(g[..., k], q.T, order=2, mode='nearest', prefilter=False) for k in range(3)], -1
            )
            * amp
        )
    # a sawn block: its own faces stay nearly flat
    far = np.clip((catd(p) - 0.001) / 0.05, 0, 1)
    skin = np.minimum.reduce([p[:, 0] - lo[0], hi[0] - p[:, 0], hi[1] - p[:, 1], p[:, 2] - lo[2], hi[2] - p[:, 2]])
    out *= (far * (0.32 + 0.68 * np.clip(skin / 0.05, 0, 1)))[:, None]
    out[:, 1] *= np.clip((p[:, 1] - lo[1]) / 0.03, 0, 1)
    return p + out


def split(v, f, most):
    """Splits long edges in the middle until none is longer than `most`. An edge is cut the same way in every piece, so borders match."""
    for _ in range(9):
        e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
        L = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
        u, inv = np.unique(e, axis=0, return_inverse=True)
        Lu = np.zeros(len(u))
        Lu[inv] = L
        long = Lu > most
        if not long.any():
            break
        mid = np.full(len(u), -1)
        mid[long] = len(v) + np.arange(long.sum())
        v = np.vstack([v, (v[u[long, 0]] + v[u[long, 1]]) / 2])
        n = len(f)
        m = np.stack([mid[inv[:n]], mid[inv[n : 2 * n]], mid[inv[2 * n :]]], 1)
        a, b, c = f.T
        ab, bc, ca = m.T
        k = (m >= 0).sum(1)
        out = [f[k == 0]]
        s = k == 3
        out += [np.stack(t, 1)[s] for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))]
        for r in range(3):  # rotate so that the cut edges come first
            A, B, C = f[:, r], f[:, (r + 1) % 3], f[:, (r + 2) % 3]
            x, y, w = m[:, r], m[:, (r + 1) % 3], m[:, (r + 2) % 3]
            s = (k == 1) & (x >= 0)
            out += [np.stack((A, x, C), 1)[s], np.stack((x, B, C), 1)[s]]
            s = (k == 2) & (w < 0)
            out += [np.stack((x, B, y), 1)[s], np.stack((A, x, y), 1)[s], np.stack((A, y, C), 1)[s]]
        f = np.concatenate(out)
    return v, f


V, N, F, SIDE, PIECE, info, at = [], [], [], [], [], [], 0
for i, (kind, v, f, vol) in enumerate(cut['groups']):
    v = v.astype(np.float64)
    u, inv = np.unique(np.round(v / 1e-5).astype(np.int64), axis=0, return_inverse=True)
    v = u * 1e-5
    f = inv.ravel()[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    v, f = split(v, f, [0.062, 0.048, 0.05][kind])
    flat = v
    w = bend(v)
    a, b, c = w[f[:, 0]], w[f[:, 1]], w[f[:, 2]]
    fn = np.cross(b - a, c - a)
    area = np.linalg.norm(fn, axis=1)
    fn /= area[:, None] + 1e-12
    # Corners: a point keeps 1 normal for each smooth patch, so broken edges stay sharp (36 degrees) and faces are
    # soft.
    ang = np.cos(np.radians(36))
    tri = np.arange(len(f)).repeat(3)
    vert = f.ravel()
    order = np.argsort(vert, kind='stable')
    vs, ts = vert[order], tri[order]
    start = np.searchsorted(vs, np.arange(len(w) + 1))
    new = np.zeros(len(vert), np.int64)
    P, Q, R = [], [], []
    for p in range(len(w)):
        t = ts[start[p] : start[p + 1]]
        slot = order[start[p] : start[p + 1]]
        left = list(range(len(t)))
        while left:
            grp = [left.pop(0)]
            k = 0
            while k < len(grp):
                near = [j for j in left if fn[t[grp[k]]] @ fn[t[j]] > ang]
                grp += near
                left = [j for j in left if j not in near]
                k += 1
            n = (fn[t[grp]] * area[t[grp]][:, None]).sum(0)
            n /= np.linalg.norm(n) + 1e-12
            new[slot[grp]] = at + len(P)
            P.append(w[p])
            Q.append(n)
            q = flat[p]
            on = min(q[0] - lo[0], hi[0] - q[0], hi[1] - q[1], q[2] - lo[2], hi[2] - q[2])
            m = fn[t[grp]].mean(0)
            R.append(1.0 if on < 1e-3 and max(abs(m[0]), abs(m[1]), abs(m[2])) > 0.8 else 0.0)
    V.append(np.array(P))
    N.append(np.array(Q))
    SIDE.append(np.array(R))
    PIECE.append(np.full(len(P), i))
    F.append(new.reshape(-1, 3))
    at += len(P)
    vol2 = float(np.einsum('ij,ij->i', a, np.cross(b, c)).sum() / 6)
    cen = ((a + b + c) / 4 * np.einsum('ij,ij->i', a, np.cross(b, c))[:, None] / 6).sum(0) / vol2
    info.append((kind, *cen, vol2, area.sum() / 2))
V, N, SIDE, PIECE, F = map(np.concatenate, (V, N, SIDE, PIECE, F))
info = np.array(info)
say(
    len(info),
    'pieces',
    len(F),
    'faces',
    len(V),
    'points; volume',
    [round(float(info[info[:, 0] == k, 4].sum()), 4) for k in range(3)],
)
np.savez(
    f'{W}/{name}-pieces.npz',
    v=V.astype(np.float32),
    n=N.astype(np.float32),
    side=SIDE.astype(np.float32),
    piece=PIECE.astype(np.int32),
    f=F.astype(np.int32),
    info=info.astype(np.float32),
    lo=lo,
    hi=hi,
)
