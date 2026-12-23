# Writes arrays for tools/pack.mjs: work/raw/<name>.json says what is in work/raw/<name>.bin.
#
#     save('sit', {'cat': {'index': faces, 'position': (points, 'pos16'), 'normal': (normals, 'oct8'),
#                          'shade': (sky_and_thickness, 'unorm8')}}, meta={...})
#
# The kinds:
#   pos16            3 floats kept to 16 bits over the mesh's own box
#   oct8             a direction in 2 signed bytes
#   unorm8           1 to 4 values from 0 to 1 in 8 bits
#   u8, u16, u32     whole numbers as they are
#   f16, f32         floats
import json, os, numpy as np

RAW = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'work', 'raw')


def octa(n):
    n = n / (np.abs(n).sum(1, keepdims=True) + 1e-9)
    x, y, z = n.T
    s = lambda v: np.where(v >= 0, 1.0, -1.0)
    a = np.where(z < 0, (1 - np.abs(y)) * s(x), x)
    b = np.where(z < 0, (1 - np.abs(x)) * s(y), y)
    return np.round(np.stack([a, b], 1) * 127).astype(np.int8)


def save(name, meshes, meta=None):
    os.makedirs(RAW, exist_ok=True)
    out, at, doc = [], 0, {'meta': meta or {}, 'meshes': {}}

    def put(a):
        nonlocal at
        b = np.ascontiguousarray(a).tobytes()
        b += b'\0' * (-len(b) % 4)
        out.append(b)
        at += len(b)
        return at - len(b)

    for mesh, parts in meshes.items():
        m = doc['meshes'][mesh] = {'attributes': {}}
        for key, v in parts.items():
            if key == 'index':
                a = np.asarray(v).astype(np.uint32).ravel()
                m['index'] = {'at': put(a), 'count': int(a.size)}
                continue
            a, kind = v
            a = np.asarray(a)
            a = a[:, None] if a.ndim == 1 else a
            e = {'kind': kind, 'count': int(a.shape[0])}
            if kind == 'pos16':
                lo = a.min(0)
                size = float((a.max(0) - lo).max()) or 1.0
                e['offset'], e['scale'] = lo.astype(float).tolist(), size
                a = np.concatenate([np.round((a - lo) / size * 65535), np.zeros((len(a), 1))], 1).astype(np.uint16)
            elif kind == 'oct8':
                a = octa(a)
            elif kind == 'unorm8':
                a = np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
            else:
                a = a.astype(
                    {'u8': np.uint8, 'u16': np.uint16, 'u32': np.uint32, 'f16': np.float16, 'f32': np.float32}[kind]
                )
            if a.itemsize * a.shape[1] % 4:  # each vertex takes a multiple of 4 bytes
                a = np.concatenate([a, np.zeros((len(a), (4 - a.itemsize * a.shape[1] % 4) // a.itemsize), a.dtype)], 1)
            e['size'], e['at'] = int(a.shape[1]), put(a)
            m['attributes'][key] = e
    open(f'{RAW}/{name}.bin', 'wb').write(b''.join(out))
    json.dump(doc, open(f'{RAW}/{name}.json', 'w'))
    print('raw', name, round(at / 1e6, 2), 'MB')
