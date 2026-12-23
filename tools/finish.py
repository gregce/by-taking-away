# Step 2 of the shapes. The finished cats for the page: 2 levels of detail each, with exact normals,
# baked shade and baked thickness.
# shade.x = how much of the sky a point sees with the ground under it (1 = all).
# shade.y = how thick the stone is behind it (0 to 1 over 0.12).
#
# Usage:  python tools/finish.py
# Reads:  work/sit.npz and work/lie.npz
# Writes: work/raw/sit.* and work/raw/lie.*
import numpy as np, scipy.ndimage as nd, fast_simplification as fs, os
from concurrent.futures import ThreadPoolExecutor
from raw import save

W = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'work')


def field(z):
    d, h, o = z['d'], float(z['h']), z['o']

    def at(p):  # distance at world points; outside the box it grows with the way to the box
        q = (p - o) / h
        c = np.clip(q, 0, np.array(d.shape) - 1.001)
        return (
            nd.map_coordinates(d, c.reshape(-1, 3).T, order=1).reshape(q.shape[:-1])
            + np.linalg.norm(q - c, axis=-1) * h
        )

    return at


def sphere(n):
    i = np.arange(n) + 0.5
    y = 1 - 2 * i / n
    a = np.pi * (1 + 5**0.5) * i
    r = np.sqrt(1 - y * y)
    return np.stack([np.cos(a) * r, y, np.sin(a) * r], 1).astype(np.float32)


def bake(at, p, n, floor=0.0):
    dirs = sphere(64)
    scene = lambda q: np.minimum(at(q), q[..., 1] - floor)

    def one(v):
        c = n @ v
        k = c > 0.05
        s = np.zeros(len(p), np.float32)
        if k.any():
            q, open_ = p[k] + n[k] * 0.004, np.ones(k.sum(), np.float32)
            t = 0.012
            for _ in range(16):
                r = scene(q + v * t)
                open_ = np.minimum(open_, np.clip(0.5 + 5 * r / t, 0, 1))
                t += max(0.012, t * 0.32)
                if t > 0.8:
                    break
            s[k] = open_ * c[k]
        return s, np.where(k, c, 0)

    with ThreadPoolExecutor(6) as pool:
        r = list(pool.map(one, dirs))
    ao = sum(a for a, _ in r) / (sum(b for _, b in r) + 1e-6)
    th = np.zeros(len(p), np.float32)
    for tilt in sphere(14):
        v = -n + 0.55 * tilt
        v /= np.linalg.norm(v, axis=1, keepdims=True)
        t, live = np.full(len(p), 0.004, np.float32), np.ones(len(p), bool)
        for _ in range(26):
            r = at(p + v * t[:, None])
            live &= r < 0
            t = np.where(live, t + np.maximum(0.004, -r), t)
        th += np.minimum(t, 0.12) / 14
    return np.clip(ao, 0, 1), np.clip(th / 0.12, 0, 1)


def lod(z, count):
    p, f = fs.simplify(z['p'], z['f'], target_count=count, agg=4)
    d, h, o = z['d'], float(z['h']), z['o']
    s = nd.gaussian_filter(d, 0.7)
    n = np.stack([nd.map_coordinates(g, ((p - o) / h).T, order=1) for g in np.gradient(s)], -1)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    return p.astype(np.float32), f, n.astype(np.float32)


if __name__ == '__main__':
    for name in ('sit', 'lie'):
        z = dict(np.load(f'{W}/{name}.npz'))
        at = field(z)
        out = {}
        for level, count in (('high', 130000), ('low', 36000)):
            p, f, n = lod(z, count)
            ao, th = bake(at, p, n)
            out[level] = {
                'index': f,
                'position': (p, 'pos16'),
                'normal': (n, 'oct8'),
                'shade': (np.stack([ao, th], 1), 'unorm8'),
            }
            print(name, level, len(p), 'shade', np.round([ao.min(), ao.mean(), th.mean()], 2), flush=True)
        save(name, out, {'volume': float(z['volume'])})
