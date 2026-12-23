# Step 5 of the shapes. Puts the pieces into the page's format.
#
# Usage:  python tools/packpieces.py <sit|lie>
# Reads:  work/<name>-pieces.npz
# Writes: work/raw/<name>-stone.*, and work/<name>-bodies.json for the fall
import sys, os, numpy as np
from raw import save

W = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'work')
name = sys.argv[1]
z = np.load(f'{W}/{name}-pieces.npz')
info = z['info']
save(
    f'{name}-stone',
    {
        'pieces': {
            'index': z['f'],
            'position': (z['v'], 'pos16'),
            'normal': (z['n'], 'oct8'),
            'side': (z['side'], 'unorm8'),
            'piece': (z['piece'], 'u16'),
        }
    },
    {
        'pieces': [
            [int(r[0]), *[round(float(x), 5) for x in r[1:4]], round(float(r[4]), 8), round(float(r[5]), 6)]
            for r in info
        ],
        'box': [z['lo'].tolist(), z['hi'].tolist()],
    },
)

# For tools/fall.mjs: the corners of each piece that can touch the ground.
import json

v, piece = z['v'], z['piece']
d = np.array([[x, y, w] for x in (-1, 0, 1) for y in (-1, 0, 1) for w in (-1, 0, 1) if x or y or w], float)
d /= np.linalg.norm(d, axis=1, keepdims=True)
out = []
for i in range(len(info)):
    p = v[piece == i] - info[i, 1:4]
    k = np.unique((p @ d.T).argmax(0))
    e = p.max(0) - p.min(0)
    out.append(
        {
            'kind': int(info[i, 0]),
            'at': info[i, 1:4].tolist(),
            'volume': float(info[i, 4]),
            'size': e.tolist(),
            'top': float(p[:, 1].max() + info[i, 2]),
            'corners': np.round(p[k], 5).tolist(),
        }
    )
json.dump(out, open(f'{W}/{name}-bodies.json', 'w'))
print('bodies', len(out), 'corners', sum(len(o['corners']) for o in out))
