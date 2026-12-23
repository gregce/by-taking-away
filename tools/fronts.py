# The 51 small cats: a whole one, 3 thin fronts that each broke in their own way, with 1 stick, a picture of the
# fine face, and the place of every cat.
#
# Usage:  python tools/fronts.py, then node tools/pack.mjs fronts
#         python tools/fronts.py --check      prints the table, the count and the sizes from public/assets/fronts.bin
# Reads:  work/sit.npz
# Writes: work/raw/fronts.*
import json, os, struct, sys, numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# size of a cat, way to the next one, rows from the front, where the reader stands
SIZE, DX, DZ, ROWS, FACE, FAR = 0.20, 0.186, 0.208, (6, 7, 8, 9, 8, 7, 6), 16.0, 3.2
LOOK = (-0.11, 0.695, 0.31)  # the window of the face picture: left, bottom, size
FALL, TURN = 0.16, 0.20  # the share of the whole time that 1 cat needs to come, and to turn


# 1. The places. The rows lie across the reader's view, and every cat looks at the reader.
def places():
    a = np.radians(FACE)
    right, near = np.array([np.cos(a), -np.sin(a)]), np.array([np.sin(a), np.cos(a)])
    out = []
    for r, n in enumerate(ROWS):
        for k in range(n):
            u, v = (k - (n - 1) / 2) * DX, (3 - r) * DZ
            x, z = right * u + near * v
            to = near * FAR - [x, z]
            out.append([r, k, u, v, x, z, np.arctan2(to[0], to[1])])
    return np.array(out)


def links(p):
    d = np.hypot(*(p[:, None, 4:6] - p[None, :, 4:6]).transpose(2, 0, 1))
    return (d < 0.26) & (d > 0)


def pick(p):  # 16 whole cats. Of many draws the one that is even over the table, but has no rhythm.
    near, best = links(p), (1e9, None)
    rng = np.random.default_rng(51)
    r, u, v = p[:, 0], p[:, 2], p[:, 3]
    for _ in range(60000):
        w = np.zeros(51, bool)
        w[rng.choice(51, 16, replace=False)] = True
        rows = np.array([w[r == i].sum() for i in range(7)])
        if rows.min() < 1 or rows.max() > 4 or not 1 <= rows[0] <= 2:
            continue
        touch = (near & w[:, None] & w[None]).sum(1)
        beat = sum(w[i] and w[i + 2] and r[i] == r[i + 2] for i in range(49)) + sum(
            w[i] and w[i + 3] and r[i] == r[i + 3] for i in range(48)
        )
        bare = (~w & ((near & w[None]).sum(1) == 0)).sum()  # a cat with no whole one near it
        score = (
            abs(u[w].mean()) * 20
            + abs(v[w].mean()) * 20
            + max(0, touch.max() - 1) * 3
            + abs(touch.sum() / 2 - 5)
            + beat * 0.8
            + max(0, bare - 5)
            + np.abs(np.diff(rows)).min() * 0.5
        )
        if score < best[0]:
            best = (score, w)
    return ~best[1]


# which of the 3 breaks each hollow cat has: 1, 2 or 3, about the same number of each, and 2 neighbors differ
def mix(p, hollow):
    near, h, rng, best = links(p), np.where(hollow)[0], np.random.default_rng(3), (1e9, None)
    far = near | (links_far(p) & (p[:, None, 0] == p[None, :, 0]))
    for _ in range(300):
        w = np.zeros(51, int)
        w[h] = rng.permutation(np.arange(35) % 3) + 1
        for _ in range(6):
            for i in rng.permutation(h):
                w[i] = 1 + np.argmin(
                    [
                        (near[i] & (w == k)).sum() * 6
                        + (far[i] & (w == k)).sum()
                        + (w[h] == k).sum() * 0.3
                        + rng.random() * 0.2
                        for k in (1, 2, 3)
                    ]
                )
        same = w[:, None] == w[None]
        score = (
            (near & same & hollow[:, None] & hollow[None]).sum() * 6
            + (far & same & hollow[:, None] & hollow[None]).sum()
            + np.ptp(np.bincount(w)[1:]) * 2
        )
        if score < best[0]:
            best = (score, w)
    return best[1]


def links_far(p):
    d = np.hypot(*(p[:, None, 4:6] - p[None, :, 4:6]).transpose(2, 0, 1))
    return (d < 2.1 * DX) & (d > 0)


def table():
    p = places()
    hollow = mix(p, pick(p))
    rng = np.random.default_rng(7)
    come = rng.permutation(51) / 50.0
    wave = p[:, 2] * 0.55 - p[:, 3]
    wave = (wave - wave.min()) / np.ptp(wave)
    # The rain begins loosely at the front, so that no place is late by chance.
    come = np.argsort(np.argsort(come - p[:, 3] * 0.25)) / 50.0
    return [
        [round(float(x), 5) for x in (q[4], q[5], q[6], int(h), c * (1 - FALL), w * (1 - TURN))]
        for q, h, c, w in zip(p, hollow, come, wave)
    ]


# 2. The shapes, in the space of the big cat (1.0 tall).
def build():
    import scipy.ndimage as nd, trimesh, fast_simplification as fs
    from scipy.spatial import cKDTree
    from skimage import measure
    from raw import save
    from finish import W, field, bake

    Z = dict(np.load(f'{W}/sit.npz'))
    D = nd.gaussian_filter(Z['d'], 0.8)[::2, ::2, ::2]
    H, O = float(Z['h']) * 2, Z['o'].astype(float)
    cat = field({'d': D, 'h': H, 'o': O})
    fine = field(Z)
    grid = np.stack(np.meshgrid(*[np.arange(k) for k in D.shape], indexing='ij'), -1) * H + O
    ys = np.linspace(-0.1, 1.1, 600)
    k = 1 + 1.6 * np.clip((ys - 0.60) / 0.14, 0, 1) ** 2
    far = np.cumsum(k) * (ys[1] - ys[0])

    def slim(p, f, count):  # the head counts more than the body, so it is made larger while points are taken away
        g = lambda y: np.interp(y, ys, k)
        q = np.stack([p[:, 0] * g(p[:, 1]), np.interp(p[:, 1], ys, far), p[:, 2] * g(p[:, 1])], 1).astype(np.float32)
        for step in (40000, 12000, count):
            if len(f) > step:
                q, f = fs.simplify(q.astype(np.float32), f, target_count=step, agg=7)
        y = np.interp(q[:, 1], far, ys)
        return np.stack([q[:, 0] / g(y), y, q[:, 2] / g(y)], 1), f

    def slope(d, p, soft=1.0):
        n = np.stack(
            [
                nd.map_coordinates(x, ((p - O) / H).T, order=1, mode='nearest')
                for x in np.gradient(nd.gaussian_filter(d, soft))
            ],
            -1,
        )
        return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)

    G = [nd.gaussian_filter(g, 0.9) for g in np.gradient(nd.gaussian_filter(Z['d'], 0.9))]
    cell = float(Z['h'])

    # the exact normals of the big cat
    def skin(p):
        n = np.stack([nd.map_coordinates(g, ((p - O) / cell).T, order=1, mode='nearest') for g in G], -1)
        return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)

    def mesh(d):
        p, f, _, _ = measure.marching_cubes(d, 0.0)
        return p * H + O, f[:, ::-1]

    def right_way(p, f, n):
        a = p[f]
        c = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0])
        return f if (c * n[f].sum(1)).sum() > 0 else f[:, ::-1]

    # deep: how far a point of the break lies behind the rim
    def pack(p, f, n, s, part, deep=0.0):
        return {
            'index': f,
            'position': (p, 'pos16'),
            'normal': (n, 'oct8'),
            'shade': (np.column_stack([s[0], s[1], part, np.zeros(len(p)) + deep]), 'unorm8'),
        }

    # The fine face, seen from the front: its normal and how deep a point lies below its surroundings. 2,500
    # triangles have no room for eyes.
    m = 64
    X, Y = np.meshgrid(LOOK[0] + (np.arange(m) + 0.5) / m * LOOK[2], LOOK[1] + (np.arange(m) + 0.5) / m * LOOK[2])
    zs = np.arange(Z['d'].shape[2]) * cell + Z['o'][2]
    ray = fine(np.stack(np.broadcast_arrays(X[..., None], Y[..., None], zs), -1))
    hit = (ray < 0).any(-1)
    far_ = np.where(hit, zs[len(zs) - 1 - np.argmax(ray[..., ::-1] < 0, -1)], np.nan)
    pf = np.stack([X, Y, np.nan_to_num(far_)], -1).reshape(-1, 3)
    nf = skin(pf)
    blur = lambda s: nd.gaussian_filter(np.nan_to_num(far_), s) / np.maximum(nd.gaussian_filter(hit * 1.0, s), 0.02)
    pit = np.where(hit, np.clip((blur(4.0) - blur(0.8)) / 0.010, 0, 1), 0) * (nd.gaussian_filter(hit * 1.0, 4.0) > 0.93)
    face = {
        'position': (
            np.stack([nf[:, 0] * 0.5 + 0.5, nf[:, 1] * 0.5 + 0.5, np.clip(pit.ravel(), 0, 1), hit.ravel()], 1),
            'unorm8',
        )
    }
    print('deepest places of the face', np.sort(pit.ravel())[-5:].round(2))

    base = np.maximum(D, 0.0004 - grid[..., 1])
    p0, f0 = mesh(base)
    whole = {}
    for name, count in (('whole', 2500), ('wholeShadow', 700)):
        p, f = slim(p0, f0, count)
        n = skin(p)
        f = right_way(p, f, n)
        whole[name] = pack(p, f, n, bake(fine, p.astype(np.float32), n.astype(np.float32)), np.zeros(len(p)))

    # What a reader in front can see must stay, also a bit from the side and from above.
    p, n = Z['p'][::5].astype(float), Z['n'][::5].astype(float)
    m = trimesh.Trimesh(p0, f0, process=False)
    keep = np.zeros(len(p), bool)
    for a in (-24, -12, 0, 12, 24):
        for up in (6, 16, 23):
            e = np.radians(up)
            v = np.array([np.sin(np.radians(a)) * np.cos(e), np.sin(e), np.cos(np.radians(a)) * np.cos(e)])
            i = np.where((n @ v > 0) & ~keep)[0]
            keep[i[~m.ray.intersects_any(p[i] + n[i] * 0.012, np.tile(v, (len(i), 1)))]] = True
    x, y, z = np.moveaxis(grid, -1, 0)
    tri = lambda x: np.abs(x - np.floor(x) - 0.5) * 2
    blob = lambda c, w: np.exp(-sum(((a - b) / k) ** 2 for a, b, k in zip((x, y, z), c, w)))
    near = np.abs(D) < 0.10
    e0 = np.full(D.shape, 0.3)
    e0[near] = cKDTree(p[keep]).query(grid[near])[0]
    e0 = nd.gaussian_filter(e0, 1.0)
    # Flat blows on the inside: every cell of the wall has its own depth and tilt.
    q = grid / 0.085
    o = np.floor(q - 0.5)
    one = np.full(D.shape, 9.0)
    t = np.zeros(D.shape)
    for j in np.ndindex(2, 2, 2):
        c = o + j
        h = (
            np.modf(
                np.abs(
                    np.sin(c @ np.array([[127.1, 269.5, 113.5], [311.7, 183.3, 271.9], [74.7, 246.1, 124.6]]))
                    * 43758.5453
                )
            )[0]
            - 0.5
        )
        v = q - c - 0.5 - h * 0.6
        d = (v * v).sum(-1)
        b = d < one
        one[b] = d[b]
        t[b] = (h[..., 0] * 0.014 + (v * h[..., ::-1]).sum(-1) * 0.022)[b]
    # open below, but never through the top of a paw
    t = np.clip(0.036 + t, 0.024, 0.052)
    deep = D + t
    side = np.stack([-nd.distance_transform_edt(D[:, j] < 0) * H for j in range(D.shape[1])], 1) + t
    deep = np.where(y < 0.07, np.maximum(np.minimum(deep, side), D + 0.024), deep)
    # 3 ways to break: open down to the hip, a high shoulder left standing, and a head that lost only a piece. Below
    # 0 stone is left, above 0 it is gone.
    WAYS = [
        (
            0.0,
            0.075 * blob((0.02, 0.68, -0.10), (0.075, 0.12, 0.10))
            + 0.03 * blob((-0.10, 0.22, -0.2), (0.09, 0.12, 0.2)),
        ),
        (
            0.37,
            0.060 * blob((0.06, 0.68, -0.10), (0.07, 0.10, 0.10))
            - 0.34 * blob((-0.115, 0.47, -0.20), (0.075, 0.16, 0.22))
            + 0.03 * blob((0.12, 0.3, -0.2), (0.08, 0.1, 0.2)),
        ),
        (
            0.71,
            0.070 * blob((0.00, 0.69, -0.08), (0.07, 0.10, 0.10))
            - 0.34 * blob((0.11, 0.88, 0.08), (0.085, 0.10, 0.16))
            - 0.30 * blob((0.17, 0.22, -0.24), (0.09, 0.14, 0.2)),
        ),
    ]
    hollow = {}
    for way_, (off, bite) in enumerate(WAYS, 1):
        rag = (
            tri(x * 2.1 + y * 3.4 + z * 1.3 + 0.4 * tri(y * 5.1 - z * 3.0 + off) + off) * 0.030
            + tri(x * 6.1 - y * 8.3 + z * 4.7 + off * 2.3) * 0.020
        )
        # 1 opening from the head to the table, and the ears stay whole
        e = (
            e0
            - 0.006
            - rag * np.clip(y * 8, 0.3, 1) * (1 - 0.6 * np.exp(-(((y - 0.68) / 0.10) ** 2)))
            + bite
            - 0.07 * np.clip((y - 0.90) / 0.04, 0, 1)
        )
        # Small holes beside the big one would show from the front, so they close.
        lab, _ = nd.label((e > -0.006) & (np.abs(D) < 0.010), np.ones((3, 3, 3)))
        size = np.bincount(lab.ravel())
        size[0] = 0
        e[
            nd.binary_dilation((lab > 0) & (lab != np.argmax(size)), iterations=5)
            & ~nd.binary_dilation(lab == np.argmax(size), iterations=2)
        ] = -0.03
        print('holes', np.sort(size)[::-1][:5])
        lab, _ = nd.label(np.maximum(D, e) < 0)
        front = lab == 1 + np.argmax(np.bincount(lab.ravel())[1:])
        e = np.where(front | (np.maximum(D, e) >= 0), e, 0.01)
        shell = np.maximum.reduce([D, -deep, e])
        shell = np.maximum(nd.gaussian_filter(np.clip(shell, -0.05, 0.05), 0.55), 0.0004 - y)
        lab, _ = nd.label(shell < 0)
        size = np.bincount(lab.ravel())[1:]
        shell[(lab > 0) & (lab != 1 + np.argmax(size))] = 0.004
        print('loose bits', np.sort(size)[::-1][:5])
        p0, f0 = mesh(shell)
        at = field({'d': shell, 'h': H, 'o': O})
        for name, count in ((f'hollow{way_}', 3300), (f'hollowShadow{way_}', 1100)):
            p, f = slim(p0, f0, count)
            n = slope(shell, p, 0.6)
            f = right_way(p, f, n)
            mid = p[f].mean(1)
            c = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
            c /= np.linalg.norm(c, axis=1, keepdims=True) + 1e-9
            out = (np.abs(cat(p))[f].max(1) < 0.012) & ((c * slope(D, mid)).sum(1) > 0.55)
            # Only the opening itself is broken stone. A few lost triangles on the front would give the trick away.
            T = trimesh.Trimesh(p, f, process=False)
            lost = trimesh.graph.connected_components(
                T.face_adjacency[(~out)[T.face_adjacency].all(1)], nodes=np.where(~out)[0]
            )
            big = max(lost, key=len)
            out[:] = True
            out[big] = False
            print(name, 'lost triangles', sum(map(len, lost)) - len(big))
            i, a = np.unique(f[out], return_inverse=True)
            j, b = np.unique(f[~out], return_inverse=True)
            P, F = np.vstack([p[i], p[j]]), np.vstack([a.reshape(-1, 3), b.reshape(-1, 3) + len(i)])
            ni = skin(p[i])
            nj = np.zeros_like(p)
            np.add.at(nj, f[~out], c[~out][:, None])
            nj = nj[j]
            nj /= np.linalg.norm(nj, axis=1, keepdims=True) + 1e-9
            so, sj = (
                bake(fine, p[i].astype(np.float32), ni.astype(np.float32)),
                bake(at, p[j].astype(np.float32), nj.astype(np.float32)),
            )
            part = np.r_[np.zeros(len(i)), np.full(len(j), 0.5)]
            N = np.vstack([ni, nj])
            S = [np.r_[so[k], sj[k]] for k in (0, 1)]
            rim = p[np.intersect1d(i, j)]
            deep_ = np.r_[np.zeros(len(i)), np.clip(cKDTree(rim).query(p[j])[0] / 0.15, 0, 1)]
            # The stick: 6 sides, a bit crooked, from the stone behind the chest to the table. It stands free behind
            # the cat.
            A, B = np.array([0.035, 0.50, 0.14]), np.array([-0.01, 0.0, -0.27])
            ray = trimesh.Trimesh(p, f, process=False)
            way = (A - B) / np.linalg.norm(A - B)
            hit = ray.ray.intersects_location([B + way * 0.10], [way], multiple_hits=False)[0]
            A = hit[0] - way * 0.010 if len(hit) else A
            L = A - B
            s = np.cross(way, [1.0, 0, 0])
            s /= np.linalg.norm(s)
            u = np.cross(way, s)
            R = []
            for g in np.linspace(0, 1, 6):
                r = 0.0245 * (1 - 0.16 * g) * (1 + 0.10 * np.sin(g * 11))
                th = np.arange(6) / 6 * 2 * np.pi
                R.append(
                    B + L * g + u * 0.012 * np.sin(g * 3.1) + (np.cos(th)[:, None] * s + np.sin(th)[:, None] * u) * r
                )
            R[0][:, 1] = 0.0004
            w = np.vstack(R)
            wn = w - np.repeat([r.mean(0) for r in R], 6, 0)
            wn /= np.linalg.norm(wn, axis=1, keepdims=True)
            wf = np.array(
                [[g * 6 + v, g * 6 + (v + 1) % 6, g * 6 + 6 + v] for g in range(5) for v in range(6)]
                + [[g * 6 + (v + 1) % 6, g * 6 + 6 + (v + 1) % 6, g * 6 + 6 + v] for g in range(5) for v in range(6)]
            )
            wf = right_way(w, wf, wn)
            ws = bake(at, w.astype(np.float32), wn.astype(np.float32))
            hollow[name] = pack(
                np.vstack([P, w]),
                np.vstack([F, wf + len(P)]),
                np.vstack([N, wn]),
                [np.r_[S[0], ws[0]], np.r_[S[1], np.ones(len(w))]],
                np.r_[part, np.ones(len(w))],
                np.r_[deep_, np.zeros(len(w))],
            )
            print(name, 'outside', out.sum(), 'inside', (~out).sum(), 'stick', len(wf), 'top of the stick', A.round(3))
    save(
        'fronts',
        {**whole, **hollow, 'face': face},
        {'size': SIZE, 'look': LOOK, 'fall': FALL, 'turn': TURN, 'stick': round(float(A[1]), 4), 'cats': table()},
    )


# 3. The review in the terminal. It reads the file that the page loads, not the numbers above.
def check():
    path = f'{ROOT}/public/assets/fronts.bin'
    raw = open(path, 'rb').read()
    doc = json.loads(raw[8 : 8 + struct.unpack('<I', raw[4:8])[0]])
    m, c = doc['meta'], np.array(doc['meta']['cats'])
    hollow = c[:, 3] > 0.5
    gone = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
    a = np.radians(FACE)
    u, v = c[:, 0] * np.cos(a) - c[:, 1] * np.sin(a), c[:, 0] * np.sin(a) + c[:, 1] * np.cos(a)
    tris = {k: x['index']['count'] // 3 for k, x in doc['meshes'].items() if 'index' in x}
    bad = []

    def say(ok, text):
        print('  ok  ' if ok else ' MISS ', text)
        ok or bad.append(text)

    def show(title, sign):
        print(f'\n  {title}')
        for z in sorted(set(v.round(3))):  # the back row first, as the reader sees it
            line = [' '] * 61
            for i in np.where(v.round(3) == z)[0]:
                line[30 + int(round(u[i] / DX * 6))] = sign(i)
            print('   ' + ''.join(line).rstrip())

    turned = lambda i, t: gone(np.clip((t - c[i, 5]) / m['turn'], 0, 1))
    for t in (0, 0.3, 0.6, 1):
        show(
            f'about = {t}   v looks at the reader, / is turning, 1, 2 and 3 are the 3 kinds of hollow back, # is a whole back',
            lambda i: (
                'v' if turned(i, t) < 0.02 else '/' if turned(i, t) < 0.98 else str(int(c[i, 3])) if hollow[i] else '#'
            ),
        )
    d = np.hypot(c[:, None, 0] - c[None, :, 0], c[:, None, 1] - c[None, :, 1]) + np.eye(len(c)) * 9
    r = 0.3392 * m['size']
    print()
    say(len(c) == 51, f'{len(c)} cats')
    say(hollow.sum() == 35, f'{hollow.sum()} hollow')
    say((~hollow).sum() == 16, f'{(~hollow).sum()} whole')
    say(d.min() > 2 * r, f'the nearest 2 stand {d.min():.3f} apart, and a cat needs {2 * r:.3f} to turn')
    say(
        np.hypot(c[:, 0], c[:, 1]).max() + r <= 0.86,
        f"the outermost cat reaches {np.hypot(c[:, 0], c[:, 1]).max() + r:.3f} of the table's 0.860",
    )
    kinds = np.bincount(c[:, 3].astype(int), minlength=4)
    same = sum(hollow[i] and c[i, 3] == c[k, 3] and d[i, k] < 0.26 for i in range(len(c)) for k in range(i))
    say(kinds[1:].min() >= 10, f'the 3 kinds of break: {kinds[1]}, {kinds[2]} and {kinds[3]} cats')
    say(same <= 3, f'{same} pairs of neighbors with the same break')
    most = max(tris[f'hollow{k}'] for k in (1, 2, 3))
    say(tris['whole'] <= 2500, f'{tris["whole"]} triangles in a whole cat')
    say(most <= 3500, f'{most} triangles at most in a hollow cat with its stick')
    say(len(raw) < 160e3, f'{len(raw) / 1000:.0f} KB packed')
    add = lambda end: kinds[0] * tris['whole' + end] + sum(kinds[k] * tris[f'hollow{end}{k}'] for k in (1, 2, 3))
    print(f'       {add("")} triangles in the picture, {add("Shadow")} at most in 1 shadow')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(check()) if '--check' in sys.argv else build()
