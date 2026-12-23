# Step 1 of the shapes. Cleans the 2 raw cats and puts both on 1 scale. For each it writes a true
# distance field (negative inside) and a dense closed mesh with exact normals.
# World units: the sitting cat is 1.0 tall, y is up, the ground is y = 0, and the cat stands over x = z = 0.
# Both cats hold the same volume of stone, because they are the same cat.
#
# Usage:  python tools/cats.py work/first work
# Reads:  sitting.npz and lying.npz in the first folder
# Writes: sit.npz and lie.npz in the second
import sys, numpy as np, scipy.ndimage as nd
from concurrent.futures import ThreadPoolExecutor
from skimage import measure

raw, out = sys.argv[1], sys.argv[2]


def largest(mask):
    lab, n = nd.label(mask)
    if n < 2:
        return mask
    return lab == (1 + int(np.argmax(np.bincount(lab.ravel())[1:])))


def distance(v):
    """Distance to the zero surface of v, in cells. Near the surface it uses the slope of v, so it stays exact there."""
    inside = v < 0
    far = np.where(inside, -nd.distance_transform_edt(inside) + 0.5, nd.distance_transform_edt(~inside) - 0.5)
    g = np.sqrt(sum(d * d for d in np.gradient(nd.gaussian_filter(v, 0.6)))) + 1e-6
    near = np.clip(v / g, -3, 3)
    w = np.clip(np.abs(far) - 1.2, 0, 1)
    return ((1 - w) * near + w * far).astype(np.float32)


def load(name):
    z = np.load(f'{raw}/{name}.npz')
    v = np.clip(z['v'].astype(np.float32), -6, 6)
    h = 2 * float(z['bound']) / v.shape[0]
    i = np.argwhere(v < 0)
    lo = np.maximum(i.min(0) - 30, 0)
    hi = np.minimum(i.max(0) + 31, v.shape)
    v = v[lo[0] : hi[0], lo[1] : hi[1], lo[2] : hi[2]]
    v = nd.gaussian_filter(v, 0.8)
    # 1 body, no bubbles
    keep = largest(v < 0)
    v = np.where((v < 0) & ~keep, 0.5, v)
    air = largest(v > 0)
    v[(v > 0) & ~air] = -0.5
    # fills pits narrower than 2 * k cells, e.g. specks on the face
    d = distance(v)
    k = 3.2
    c = distance(nd.gaussian_filter(distance(d - k) + k, 0.8))
    w = np.clip((d - c - 0.35) / 0.9, 0, 1)
    w = nd.gaussian_filter(w * w * (3 - 2 * w), 1.0)
    return distance(nd.gaussian_filter((1 - w) * d + w * c, 0.5)), h


def finish(name, d, h):
    i = np.argwhere(d < 0)
    a, b = i.min(0), i.max(0) + 1
    mid = (a + b) / 2
    v, f, _, _ = measure.marching_cubes(d, 0.0)
    o = np.array([-mid[0] * h, 0, -mid[2] * h], np.float32) + 0.5 * h
    o[1] = -v[:, 1].min() * h
    g = np.stack([nd.map_coordinates(x, v.T, order=1) for x in np.gradient(nd.gaussian_filter(d, 0.7))], -1)
    n = g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9)
    p = v * h + o
    t = p[f[:200]]
    if np.einsum('ij,ij->i', np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), n[f[:200, 0]]).sum() < 0:
        f = f[:, ::-1]
    vol = float((d < 0).sum() * h**3)
    np.savez(
        f'{out}/{name}.npz',
        d=(d * h).astype(np.float32),
        h=h,
        o=o,
        p=p.astype(np.float32),
        n=n.astype(np.float32),
        f=f.astype(np.int32).copy(),
        volume=vol,
    )
    print(
        name,
        'cells',
        d.shape,
        'cell',
        round(h, 5),
        'size',
        np.round(p.max(0) - p.min(0), 3),
        'volume',
        round(vol, 4),
        'faces',
        len(f),
        flush=True,
    )


with ThreadPoolExecutor(2) as pool:
    (sit, hs), (lie, hl) = pool.map(load, ('sitting', 'lying'))
i = np.argwhere(sit < 0)
hs /= (i[:, 1].max() - i[:, 1].min() + 1) * hs
hl = (((sit < 0).sum() * hs**3) / (lie < 0).sum()) ** (1 / 3)
with ThreadPoolExecutor(2) as pool:
    list(pool.map(lambda a: finish(*a), (('sit', sit, hs), ('lie', lie, hl))))
