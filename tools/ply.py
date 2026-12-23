# Writes a cat as a PLY file, thinned out, for a look in Blender. share.py needs these files too.
#
# Usage:  python tools/ply.py work <sit|lie> <faces>
# Reads:  work/<name>.npz
# Writes: work/<name>.ply
import sys, numpy as np, trimesh, fast_simplification as fs

w, n, k = sys.argv[1], sys.argv[2], int(sys.argv[3])
z = np.load(f'{w}/{n}.npz')
p, f = z['p'], z['f']
if len(f) > k:
    p, f = fs.simplify(p, f, target_count=k)
trimesh.Trimesh(p, f, process=False).export(f'{w}/{n}.ply')
print(n, len(f))
