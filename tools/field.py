# The 2 cats as small 3D pictures of distance, for the ghost inside the stone (src/props/ghost.js), and the head
# of the sitting cat once more in finer cells, with the face cut deeper so that it can still be read through the
# stone. The lying cat stands on its end here, where it is before the block tips over to the right (+x).
# The file: a JSON line with the sizes, then the 2 volumes (x runs fastest). Each cell is stored as its error
# against a guess from its neighbors, packed with zlib.
#
# Usage:  python tools/field.py
# Reads:  work/sit.npz and work/lie.npz
# Writes: public/assets/field.bin
import os, json, zlib, numpy as np, scipy.ndimage as nd

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# near and far: the distances that 0 and 255 stand for
BODY = dict(lo=[-0.33, 0.0, -0.37], hi=[0.42, 1.24, 0.37], dim=[58, 96, 58], near=-0.10, far=0.14)
HEAD = dict(lo=[-0.13, 0.72, 0.03], hi=[0.23, 1.03, 0.37], dim=[52, 48, 50], near=-0.03, far=0.04)
EYES = [[-0.018, 0.850], [0.099, 0.854]]  # x and y of the eyes


def cells(b):
    axes = [b['lo'][k] + (np.arange(b['dim'][k]) + 0.5) * (b['hi'][k] - b['lo'][k]) / b['dim'][k] for k in range(3)]
    return np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3)


def load(name):
    z = np.load(f'{HERE}/work/{name}.npz')
    return z['d'], float(z['h']), z['o']


def read(d, h, o, p):
    q = (p - o) / h
    c = np.clip(q, 0, np.array(d.shape) - 1.001)
    return nd.map_coordinates(d, c.T, order=1) + np.linalg.norm(q - c, axis=1) * h


def store(v, b):
    return (
        np.clip(np.round((v - b['near']) / (b['far'] - b['near']) * 255), 0, 255)
        .astype(np.int16)
        .reshape(b['dim'])
        .transpose(2, 1, 0)
    )


def body(name, p):
    d, h, o = load(name)
    return store(read(nd.gaussian_filter(d, 0.35 * 0.0133 / h), h, o, p), BODY)


def head():
    d, h, o = load('sit')
    a = np.maximum(np.floor((np.array(HEAD['lo']) - 0.06 - o) / h).astype(int), 0)
    b = np.ceil((np.array(HEAD['hi']) + 0.06 - o) / h).astype(int)
    # every hollow of the face deeper
    d = d[a[0] : b[0], a[1] : b[1], a[2] : b[2]].astype(np.float32)
    o = o + a * h
    d = d + 0.8 * (d - nd.gaussian_filter(d, 0.011 / h))
    x, y, z = [o[k] + np.arange(d.shape[k]).reshape([-1 if i == k else 1 for i in range(3)]) * h for k in range(3)]
    smooth = nd.gaussian_filter(d, 0.010 / h)
    for i, (ex, ey) in enumerate(EYES):  # an open eye: an almond cut into the head, with a flat ball in it
        way = 1 if i else -1
        row = smooth[int((ex - o[0]) / h), int((ey - o[1]) / h)]
        ez = o[2] + np.nonzero(row < 0)[0].max() * h
        # the outer corner is higher and further back
        u = (x - ex) * way
        v = (y - ey) - u * 0.30
        w = z - ez + u * 0.35
        almond = lambda a, b, c: (np.sqrt((u / a) ** 2 + (v / b) ** 2 + (w / c) ** 2) - 1) * b
        cut = almond(0.034, 0.026, 0.017)
        ball = np.maximum(np.sqrt(u**2 + v**2 + (w + 0.031) ** 2) - 0.036, almond(0.023, 0.0165, 0.03))
        d = np.minimum(np.maximum(d, -cut), ball)
    return store(read(nd.gaussian_filter(d, 0.9), h, o, cells(HEAD)), HEAD)


P = cells(BODY)
# the block 0.78 x 1.3 x 0.78, turned a quarter
parts = [body('sit', P), head()]


def guess(v):  # what is left after the differences along x, y and z
    for a in range(3):
        v = np.diff(v, axis=a, prepend=0)
    return (v & 255).astype(np.uint8)


packed = [zlib.compress(guess(v).tobytes(), 9) for v in parts]
body_ = zlib.compress(b''.join(guess(v).tobytes() for v in parts), 9)
head_ = json.dumps({'body': BODY, 'head': HEAD}).encode() + b'\n'
open(f'{HERE}/public/assets/field.bin', 'wb').write(head_ + body_)
print('bytes', len(head_) + len(body_), [len(p) for p in packed])
