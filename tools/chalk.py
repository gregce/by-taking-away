# The chalk drawings on the wall: an architect's plan of the sitting cat, 1 line around the lying cat, and
# 365 tally marks. It looks at both cats from straight ahead, finds their edges and folds, and pulls each hand
# planned stroke onto them.
# points = x, y and the moment (0 to 1) at which the chalk is there. pen = pressure, group (0 plan, 1 lying,
# 2 days), 1 at a stroke's first point, kind (0 the hand, 1 a help line, 2 shade). dust = a blurred picture of the chalk.
#
# Usage:  python tools/chalk.py [preview.png], then node tools/pack.mjs chalk
# Reads:  work/sit.npz and work/lie.npz
# Writes: work/raw/chalk.*
import os, sys, numpy as np, scipy.ndimage as nd, trimesh
from scipy.interpolate import CubicSpline
from skimage.graph import route_through_array
from trimesh.ray.ray_pyembree import RayMeshIntersector
from raw import save

W = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'work')
PX = 1000
rnd = np.random.default_rng(4)
VIEWS = {
    'front': ('sit', (0, 0, -1), (1, 0, 0), (-0.3, 0.3, -0.03, 1.03)),
    'side': ('sit', (1, 0, 0), (0, 0, 1), (-0.4, 0.4, -0.03, 1.03)),
    'lie': ('lie', (0, 0, -1), (1, 0, 0), (-0.6, 0.6, -0.03, 0.63)),
}


def look(name):
    """Depth and normals of a cat from far away, and from them how much a line belongs at each pixel."""
    cat, d, x, (a, b, lo, hi) = VIEWS[name]
    z = np.load(f'{W}/{cat}.npz')
    p, f, n = z['p'], z['f'], z['n']
    d, x = np.array(d, float), np.array(x, float)
    U, V = np.meshgrid(np.arange(a, b, 1 / PX) + 0.5 / PX, np.arange(hi, lo, -1 / PX) - 0.5 / PX)
    o = U[..., None] * x + V[..., None] * np.array([0, 1, 0]) - d * 3
    at, ray, tri = RayMeshIntersector(trimesh.Trimesh(p, f, process=False)).intersects_location(
        o.reshape(-1, 3), np.tile(d, (U.size, 1)), multiple_hits=False
    )
    D, N = np.full(U.size, 3.6), np.zeros((U.size, 3))
    D[ray] = at @ d + 3
    t = f[tri]
    q = (n[t] * trimesh.triangles.points_to_barycentric(p[t], at)[..., None]).sum(1)
    q /= np.linalg.norm(q, axis=1, keepdims=True)
    N[ray] = np.stack([q @ x, q[:, 1], -(q @ d)], 1)
    D, N = D.reshape(U.shape), N.reshape(*U.shape, 3)
    body = D < 3.5
    g = nd.gaussian_filter(D, 1.2)
    jump = np.clip((np.hypot(nd.sobel(g, 0), nd.sobel(g, 1)) - 0.02) * 10, 0, 1)
    M = nd.gaussian_filter(N, (3, 3, 0))
    fold = np.clip((np.gradient(M[..., 1], axis=0) - np.gradient(M[..., 0], axis=1)) * 25, 0, 1) * nd.binary_erosion(
        body, iterations=5
    )
    line = nd.gaussian_filter(np.maximum(jump, fold * 0.8), 1.5)
    return {'box': (a, hi), 'cost': 1 / (0.02 + line), 'normal': N, 'body': body}


def soft(p, wide):
    """Takes the pixel steps out of a line and keeps its ends and its round turns."""
    if len(p) < 5:
        return p

    def g(q):
        e = 6 * wide
        k = (
            np.concatenate([2 * q[0] - q[1 : e + 1][::-1], q, 2 * q[-1] - q[-e - 1 : -1][::-1]])
            if len(q) > e + 1
            else np.pad(q, ((e, e), (0, 0)), 'reflect', reflect_type='odd')
        )
        return nd.gaussian_filter1d(k, wide, axis=0)[e:-e]

    s = g(p)
    return s + g(p - s)


def even(p, step):
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    m = max(2, int(s[-1] / step) + 1)
    t = np.linspace(0, s[-1], m)
    return np.stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])], 1)


def trace(view, marks, wide=17):
    """The line through these marks that stays on the edges. A mark with a third value is a corner."""
    (a, hi), out, run = view['box'], [], []
    cost, R = view['cost'], 13
    dy, dx = np.mgrid[-R : R + 1, -R : R + 1]
    off = np.hypot(dx, dy)

    def to(m):  # the nearest good pixel, because the marks are read by eye
        i, j = int((hi - m[1]) * PX), int((m[0] - a) * PX)
        i, j = np.clip(i, R, cost.shape[0] - R - 1), np.clip(j, R, cost.shape[1] - R - 1)
        k = np.unravel_index(
            (np.minimum(cost[i - R : i + R + 1, j - R : j + R + 1], 12) + off * 0.12).argmin(), off.shape
        )
        return i + k[0] - R, j + k[1] - R

    for m, k in zip(marks, marks[1:]):
        r, _ = route_through_array(cost, to(m), to(k), fully_connected=True, geometric=True)
        run += [(a + (c + 0.5) / PX, hi - (y + 0.5) / PX) for y, c in r][1 if run else 0 :]
        if len(k) > 2:
            out.append(soft(even(np.array(run), 0.001), wide))
            run = [run[-1]]
    if len(run) > 1:
        out.append(soft(even(np.array(run), 0.001), wide))
    return even(np.concatenate([out[0]] + [o[1:] for o in out[1:]]), 0.007)


def free(marks):
    m = np.array(marks, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(m, axis=0), axis=1))]
    return even(CubicSpline(s, m)(np.linspace(0, s[-1], 200)), 0.007)


def clean(marks):
    """1 calm curve through a few marks. A mark with a third value is a corner, where the curve starts anew."""
    out, run = [], []
    for m in marks:
        run.append(m[:2])
        if len(m) > 2 or m is marks[-1]:
            p = np.array(run, float)
            s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.7)]
            q = even(CubicSpline(s, p, bc_type='natural')(np.linspace(0, s[-1], 1200)), 0.001)
            out.append(soft(q, 10)[1 if out else 0 :])
            run = [m[:2]]
    return even(np.concatenate(out), 0.007)


def rule(x0, y0, x1, y1, shake=0.0008):
    """A line along a ruler, with the small shake of a hand."""
    a, b = np.array([x0, y0]), np.array([x1, y1])
    n = np.linalg.norm(b - a)
    m = max(3, int(n / 0.06))
    t = np.linspace(0, 1, m)
    w = nd.gaussian_filter1d(rnd.normal(size=m + 8), 2)[4:-4] * shake * 2.5
    side = np.array([a[1] - b[1], b[0] - a[0]]) / n
    return a + (b - a) * t[:, None] + side * w[:, None]


def hatch(view, light, level, step=0.013, slope=1.15, least=0.034):
    """Slanted lines where the light does not reach."""
    N, body = view['normal'], view['body']
    a, hi = view['box']
    s = nd.gaussian_filter(np.where(body, N @ (np.array(light) / np.linalg.norm(light)), 1.0), 5)
    dark = nd.binary_erosion(body, iterations=9) & (s < level)
    d = np.array([1, slope]) / np.hypot(1, slope)
    out = []
    h, w = body.shape
    for c in np.arange(-slope * w / PX - 0.1, h / PX + 0.1, step * np.hypot(1, slope)):
        t = np.arange(0, 1.8, 0.001)
        x, y = t * d[0], c + t * d[1]
        i, j = h - 1 - (y * PX).astype(int), (x * PX).astype(int)
        ok = (i >= 0) & (i < h) & (j < w)
        on = np.zeros(len(t), bool)
        on[ok] = dark[i[ok], j[ok]]
        on = nd.binary_closing(on, iterations=6)
        e = np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0]))
        for k0, k1 in zip(e[::2], e[1::2]):
            if (k1 - k0) * 0.001 > least:
                j0, j1 = rnd.uniform(0, 0.006, 2)
                q = lambda v: (a + v * d[0], hi - h / PX + c + v * d[1])
                out.append(rule(*q(k1 * 0.001 - 1e-3 + j1), *q(k0 * 0.001 - j0), 0.0005))
    return out


front, side, lie = (look(k) for k in VIEWS)
FRONT = [  # (how, pressure, marks), in the order in which a hand would draw them
    (trace, 1, [(0.045, 0.938), (0.006, 0.940), (-0.078, 0.999), (-0.103, 0.95), (-0.095, 0.868), (-0.056, 0.752)]),
    (trace, 1, [(0.035, 0.938), (0.075, 0.937), (0.172, 1.001), (0.194, 0.955), (0.178, 0.86), (0.153, 0.765)]),
    (trace, 0.8, [(-0.082, 0.975), (-0.082, 0.868, 1), (-0.05, 0.902), (-0.016, 0.927)]),
    (trace, 0.7, [(0.177, 0.975), (0.146, 0.955), (0.101, 0.925, 1), (0.15, 0.902), (0.173, 0.868)]),
    (trace, 0.95, [(-0.05, 0.855), (-0.018, 0.834), (0.01, 0.832), (0.022, 0.803), (0.047, 0.783)]),
    (trace, 0.95, [(0.134, 0.857), (0.1, 0.84), (0.078, 0.822), (0.047, 0.783)]),
    (free, 0.6, [(-0.046, 0.858), (-0.03, 0.863), (-0.01, 0.859), (0.006, 0.846)]),
    (free, 0.6, [(0.13, 0.861), (0.112, 0.864), (0.094, 0.856), (0.083, 0.842)]),
    (free, 0.7, [(0.026, 0.799), (0.037, 0.805), (0.048, 0.8065), (0.059, 0.805), (0.07, 0.798)]),
    (trace, 0.9, [(0.047, 0.783), (0.046, 0.760, 1), (0.01, 0.750), (-0.015, 0.763), (-0.032, 0.782)]),
    (trace, 0.8, [(0.046, 0.760), (0.07, 0.752), (0.096, 0.759), (0.113, 0.774)]),
    (trace, 0.8, [(-0.053, 0.748), (0, 0.722), (0.05, 0.716), (0.1, 0.73), (0.15, 0.762)]),
    (
        trace,
        1,
        [
            (-0.056, 0.752),
            (-0.082, 0.69),
            (-0.081, 0.62),
            (-0.077, 0.53),
            (-0.06, 0.43),
            (-0.058, 0.37),
            (-0.017, 0.168),
        ],
    ),
    (
        trace,
        1,
        [(0.153, 0.765), (0.178, 0.66), (0.179, 0.55), (0.166, 0.43), (0.166, 0.38), (0.15, 0.25), (0.127, 0.07)],
    ),
    (trace, 1, [(-0.081, 0.62), (-0.14, 0.485), (-0.162, 0.34), (-0.172, 0.2), (-0.149, 0.088)]),
    (trace, 1, [(0.167, 0.378), (0.205, 0.345), (0.223, 0.25), (0.2, 0.13), (0.16, 0.063)]),
    (trace, 0.85, [(-0.158, 0.33), (-0.105, 0.40), (-0.062, 0.355), (-0.052, 0.30)]),
    (
        clean,
        0.62,
        [
            (0.060, 0.52),
            (0.079, 0.46),
            (0.086, 0.385),
            (0.081, 0.30),
            (0.077, 0.2),
            (0.070, 0.118),
            (0.058, 0.094),
            (0.046, 0.118),
            (0.040, 0.24),
            (0.036, 0.37),
        ],
    ),
    (
        trace,
        1,
        [
            (-0.013, 0.168),
            (-0.05, 0.147),
            (-0.1, 0.085),
            (-0.15, 0.070),
            (-0.2, 0.069),
            (-0.224, 0.035),
            (-0.19, 0.003),
            (-0.11, 0.022),
            (-0.06, 0.055),
            (-0.013, 0.104),
        ],
    ),
    (free, 0.75, [(-0.013, 0.168), (0.004, 0.181), (0.016, 0.189), (0.03, 0.188), (0.038, 0.176), (0.037, 0.160)]),
    (trace, 0.85, [(-0.004, 0.066), (-0.04, 0.062), (-0.056, 0.035), (-0.045, 0.016)]),
    (
        trace,
        0.95,
        [
            (-0.002, 0.017),
            (-0.007, 0.045),
            (0.012, 0.071),
            (0.028, 0.071),
            (0.05, 0.080),
            (0.074, 0.067),
            (0.1, 0.080),
            (0.126, 0.068),
            (0.15, 0.067),
            (0.164, 0.035),
            (0.147, 0.008),
        ],
    ),
    (free, 0.7, [(0.029, 0.069), (0.032, 0.048), (0.034, 0.026)]),
    (free, 0.85, [(0.074, 0.066), (0.077, 0.043), (0.079, 0.018)]),
    (free, 0.7, [(0.127, 0.067), (0.132, 0.048), (0.130, 0.026)]),
]
SIDE = [
    (
        trace,
        1,
        [
            (0.155, 0.92),
            (0.112, 0.88),
            (0.072, 0.80),
            (0.052, 0.762),
            (0, 0.705),
            (-0.1, 0.676),
            (-0.2, 0.611),
            (-0.29, 0.47),
            (-0.326, 0.3),
            (-0.324, 0.15),
            (-0.334, 0.08),
            (-0.283, 0.003),
            (-0.15, 0.002),
            (0, 0.008),
            (0.1, 0.018),
            (0.17, 0.043),
            (0.205, 0.09),
            (0.213, 0.125),
            (0.19, 0.168),
            (0.16, 0.197),
        ],
    ),
    (
        trace,
        1,
        [
            (0.155, 0.92),
            (0.215, 0.999),
            (0.236, 0.99),
            (0.237, 0.94),
            (0.255, 0.92),
            (0.30, 0.87),
            (0.332, 0.81),
            (0.322, 0.785),
            (0.305, 0.755),
            (0.298, 0.738),
            (0.25, 0.722),
            (0.246, 0.68),
            (0.265, 0.58),
            (0.262, 0.54),
            (0.2, 0.42),
            (0.166, 0.36),
            (0.161, 0.197),
            (0.188, 0.169),
            (0.211, 0.135),
        ],
    ),
    (free, 0.8, [(0.222, 0.972), (0.2125, 0.935), (0.2095, 0.90), (0.2115, 0.862)]),
    (trace, 0.6, [(0.237, 0.925), (0.216, 0.915), (0.2135, 0.87)]),
    (trace, 0.95, [(0.267, 0.857), (0.292, 0.846), (0.326, 0.795)]),
    (trace, 0.8, [(0.274, 0.775), (0.283, 0.755), (0.305, 0.755)]),
    (trace, 0.5, [(0.08, 0.766), (0.11, 0.764), (0.17, 0.73), (0.25, 0.722)]),
    (trace, 0.75, [(0.018, 0.645), (0.038, 0.58), (0.045, 0.45), (0.047, 0.36)]),
    (
        trace,
        1,
        [(-0.165, 0.28), (-0.12, 0.365), (-0.05, 0.40), (0.02, 0.37), (0.079, 0.25), (0.055, 0.15), (0.004, 0.078)],
    ),
    (trace, 0.85, [(0.066, 0.168), (0.079, 0.072)]),
    (
        trace,
        0.95,
        [(-0.305, 0.135), (-0.27, 0.103), (-0.18, 0.077), (0, 0.07), (0.08, 0.071), (0.14, 0.087), (0.172, 0.118)],
    ),
    (trace, 0.95, [(0.203, 0.08), (0.232, 0.045), (0.2, 0.013), (0.11, 0.014)]),
]
LYING = [
    (
        clean,
        1,
        [
            (-0.375, 0.306),
            (-0.30, 0.344),
            (-0.225, 0.355),
            (-0.165, 0.315),
            (-0.134, 0.24),
            (-0.139, 0.17, 1),
            (-0.115, 0.19),
            (-0.083, 0.204),
            (-0.055, 0.178),
            (-0.082, 0.122),
            (-0.15, 0.066),
            (-0.25, 0.046),
            (-0.36, 0.045),
            (-0.46, 0.055),
            (-0.528, 0.088),
            (-0.549, 0.138),
            (-0.508, 0.215),
            (-0.40, 0.325),
            (-0.30, 0.37),
            (-0.205, 0.383),
            (-0.11, 0.364),
            (-0.02, 0.342),
            (0.029, 0.378),
            (0.057, 0.465),
            (0.080, 0.542),
            (0.112, 0.587, 1),
            (0.145, 0.562),
            (0.176, 0.532),
            (0.206, 0.532),
            (0.238, 0.562),
            (0.266, 0.585, 1),
            (0.271, 0.548),
            (0.265, 0.505, 1),
            (0.293, 0.482),
            (0.311, 0.444),
            (0.316, 0.408),
            (0.329, 0.372),
            (0.309, 0.338),
            (0.268, 0.297, 1),
            (0.280, 0.245),
            (0.279, 0.19),
            (0.264, 0.137, 1),
            (0.36, 0.121),
            (0.455, 0.105),
            (0.482, 0.107),
            (0.516, 0.109),
            (0.545, 0.086),
            (0.549, 0.055),
            (0.528, 0.031),
            (0.46, 0.024),
            (0.25, 0.012),
            (0, 0.004),
            (-0.2, 0.001),
            (-0.33, 0.002),
            (-0.41, 0.016),
            (-0.452, 0.048),
        ],
    ),
    (clean, 0.72, [(-0.497, 0.168), (-0.468, 0.137), (-0.36, 0.126), (-0.255, 0.121), (-0.18, 0.137), (-0.139, 0.17)]),
    (clean, 0.8, [(0.196, 0.434), (0.219, 0.418), (0.250, 0.412), (0.281, 0.421)]),
    (clean, 0.7, [(0.247, 0.357), (0.257, 0.343), (0.281, 0.338), (0.309, 0.338)]),
    (clean, 0.6, [(0.326, 0.384), (0.315, 0.384), (0.308, 0.377)]),
    (clean, 0.7, [(0.110, 0.562), (0.101, 0.525), (0.106, 0.492), (0.118, 0.466)]),
    (clean, 0.5, [(0.110, 0.496), (0.135, 0.511), (0.172, 0.517)]),
    (clean, 0.5, [(0.128, 0.324), (0.165, 0.309), (0.215, 0.297), (0.262, 0.295)]),
    (clean, 0.62, [(0.022, 0.188), (0.034, 0.154), (0.066, 0.137), (0.115, 0.133), (0.17, 0.139), (0.225, 0.143)]),
    (clean, 0.7, [(0.503, 0.030), (0.500, 0.046), (0.508, 0.062)]),
    (clean, 0.7, [(0.526, 0.032), (0.524, 0.047), (0.531, 0.061)]),
]
AF, AS = np.array([-0.72, 0]), np.array([0.66, 0])  # where the 2 views stand


def draw(view, plan, at):
    return [((h(view, m, *r) if h is trace else h(m, *r)) + at, w, 'hand') for h, w, m, *r in plan]


F, S = draw(front, FRONT, AF), draw(side, SIDE, AS)

# The help lines. The back of the cat gives the compass its circle.
L = [(rule(-1.25, 0, 1.22, 0), 0.7, 'help'), (rule(1.17, -0.0035, -1.21, -0.003), 0.4, 'help')]
L += [(rule(-1.13, y, 1.13, y), w, 'help') for y, w in ((1.0, 0.34), (0.75, 0.24), (0.40, 0.24))]
for c, a, b in ((AF[0], -0.26, 0.26), (AS[0], -0.36, 0.36)):  # courses of brick, 0.1 high
    L += [(rule(c + a, y / 10, c + b, y / 10), 0.15, 'help') for y in range(1, 10) if y not in (4,)]
    for y in range(10):
        L += [
            (rule(x + c, y / 10 + 0.1, x + c, y / 10), 0.13, 'help')
            for x in np.arange(-0.4 + 0.1 * (y % 2), 0.45, 0.2)
            if a <= x <= b
        ]
L += [
    (rule(AF[0] + 0.045, 1.075, AF[0] + 0.045, -0.05), 0.3, 'help'),
    (rule(-1.17, -0.035, -1.17, 1.035), 0.42, 'help'),
]
L += [
    (rule(-1.17 - (0.022 if i % 5 else 0.04), i / 20, -1.17 + (0.012 if i % 5 else 0.022), i / 20), 0.4, 'help')
    for i in range(21)
]
for a, b in ((AF[0] - 0.224, AF[0] + 0.223), (AS[0] - 0.333, AS[0] + 0.332)):
    L += (
        [(rule(a - 0.02, -0.062, b + 0.02, -0.062), 0.36, 'help')]
        + [(rule(x - 0.012, -0.075, x + 0.012, -0.049), 0.42, 'help') for x in (a, b)]
        + [(rule(x, -0.015, x, -0.08), 0.26, 'help') for x in (a, b)]
    )
back = S[0][0]
back = back[(back[:, 1] > 0.3) & (back[:, 1] < 0.66) & (back[:, 0] < AS[0] - 0.1)]
q = np.linalg.lstsq(np.c_[2 * back, np.ones(len(back))], (back**2).sum(1), rcond=None)[0]
mid, r = q[:2], np.sqrt(q[2] + (q[:2] ** 2).sum())
ang = np.radians(np.linspace(62, 212, 90))
L += [
    (mid + r * np.stack([np.cos(ang), np.sin(ang)], 1), 0.42, 'help'),
    (rule(mid[0] - 0.018, mid[1], mid[0] + 0.018, mid[1]), 0.45, 'help'),
    (rule(mid[0], mid[1] + 0.018, mid[0], mid[1] - 0.018), 0.45, 'help'),
    (rule(*mid, *(mid + r * np.array([np.cos(2.45), np.sin(2.45)]))), 0.2, 'help'),
]
H = [
    (p + at, 0.3, 'hatch')
    for v, at, l, k in ((front, AF, (-0.75, 0.35, 0.5), 0.22), (side, AS, (-0.55, 0.5, 0.62), 0.16))
    for p in hatch(v, l, k)
    if v is front or p[:, 1].max() < 0.72
]


# A place in time for each stroke: the help lines, then the front, then the side while the shade fills in.
def clock(strokes, t0, t1, lift):
    n = [np.linalg.norm(np.diff(p, axis=0), axis=1).sum() for p, *_ in strokes]
    e = np.cumsum([x**0.8 + lift for x in n])
    return [(t0 + (t1 - t0) * (b - x**0.8 - lift) / e[-1], t0 + (t1 - t0) * (b - lift) / e[-1]) for b, x in zip(e, n)]


def press(p, w, kind):
    """How hard the hand presses: hard at the start, in the big turns and on the way down, light on straight runs, and almost nothing where it lifts."""
    n = np.linalg.norm(np.diff(p, axis=0), axis=1)
    s = np.r_[0, np.cumsum(n)]
    long = s[-1]
    u = s / long
    if kind == 'help':
        return np.full(len(p), w)
    if kind == 'hatch':
        return w * (1.15 - 0.85 * u)
    t = np.gradient(p, axis=0)
    a = np.unwrap(np.arctan2(t[:, 1], t[:, 0]))
    far = max(1.5, 0.035 / 0.007)
    bend = nd.gaussian_filter1d(
        np.minimum(np.abs(np.gradient(nd.gaussian_filter1d(a, 2))) / 0.007, 14), far, mode='nearest'
    )
    bend = bend / (bend + 3.2)
    down = nd.gaussian_filter1d(-t[:, 1] / np.maximum(np.hypot(*t.T), 1e-9), far, mode='nearest')
    slow = nd.gaussian_filter1d(rnd.normal(size=len(p) + 200), 16)[100:-100] * 6
    v = 0.36 + 0.52 * bend + 0.13 * down + 0.05 * np.clip(slow, -1.5, 1.5)
    v += 0.42 * np.exp(-((s / min(0.05, long * 0.25)) ** 2)) * min(1, long / 0.12)
    lift = np.clip((1 - u) / max(0.10, min(0.25, 0.02 / long)), 0, 1)
    return w * np.clip(v, 0.2, 1) * (0.22 + 0.78 * lift**0.8)


points, pens = [], []


def corners(strokes, times):
    """Cuts a stroke at its sharp corners, because a ribbon cannot fold."""
    for (p, w, kind), (a, b) in zip(strokes, times):
        w = press(p, w, kind)
        d = np.diff(p, axis=0)
        n = np.linalg.norm(d, axis=1)
        u = d / n[:, None]
        s = np.r_[0, np.cumsum(n)] / n.sum()
        cut = [0, *(np.flatnonzero((u[1:] * u[:-1]).sum(1) < 0.72) + 1), len(p) - 1]
        for i, j in zip(cut, cut[1:]):
            yield (p[i : j + 1], w[i : j + 1], kind), (a + (b - a) * s[i], a + (b - a) * s[j])


def put(strokes, times, group):
    for (p, w, kind), (a, b) in corners(strokes, times):
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
        s /= s[-1]
        points.append(np.c_[p, a + (b - a) * s])
        pens.append(
            np.c_[
                np.clip(w, 0, 1) * 255,
                np.full(len(p), group),
                np.arange(len(p)) == 0,
                np.full(len(p), {'hand': 0, 'help': 1, 'hatch': 2}[kind]),
            ]
        )


put(L, clock(L, 0, 0.34, 0.02), 0)
put(F, clock(F, 0.26, 0.66, 0.03), 0)
put(S, clock(S, 0.56, 0.95, 0.03), 0)
half = [h for h in H if h[0][0, 0] < 0], [h for h in H if h[0][0, 0] >= 0]
for h, a, b in ((half[0], 0.60, 0.80), (half[1], 0.82, 1)):
    put(h, clock(h, a, b, 0.01), 0)
G = [(p * 1.6, w, k) for p, w, k in draw(lie, LYING, 0)]
put(
    [(rule(-1.06, -0.006, 1.04, -0.006), 0.55, 'help'), (rule(1.0, -0.011, -1.03, -0.010), 0.3, 'help')],
    [(0, 0.035), (0.035, 0.06)],
    1,
)
put(G[:1], [(0.04, 0.84)], 1)
put(G[1:], clock(G[1:], 0.85, 0.95, 0.04), 1)
B = [
    (p * 1.6, 0.3, 'hatch')
    for p in hatch(lie, (-0.55, 0.62, 0.5), 0.10, 0.0095, 1.15, 0.03)
    if p[:, 1].max() < 0.295 and p[:, 0].max() < 0.45
]
put(B, clock(B, 0.93, 1, 0.01), 1)
for i in range(365):  # 3 rows of 25 groups; the fifth mark goes across
    g, k = divmod(i, 5)
    x, y = -1.15 + (g % 25) * 0.0935, 1.268 - (g // 25) * 0.084
    j = rnd.normal(size=4) * 0.0016
    m = (
        (x + k * 0.015 + j[0], y + 0.058 + j[1], x + k * 0.015 + j[2] * 0.8 - 0.001, y + j[3])
        if k < 4
        else (x - 0.013 + j[0], y + 0.015 + j[1], x + 0.059 + j[2], y + 0.045 + j[3])
    )
    put([(rule(*m, 0.0002), 0.44, 'help')], [(i / 365, (i + 0.8) / 365)], 2)
P, Q = np.concatenate(points), np.concatenate(pens).round().astype(int)

# The dust picture: how much chalk lies where, for the haze and for the wipe.
GW, GH, BOX = 96, 64, (-1.5, -0.25, 3.0, 1.8)
dust = np.zeros((GH, GW, 4))
for g in range(3):
    im = np.zeros((GH * 4, GW * 4))
    for p, w in ((p, q[:, 0]) for p, q in zip(points, pens) if q[0, 1] == g):
        e = even(p[:, :2], 0.004)
        i, j = ((e[:, 1] - BOX[1]) / BOX[3] * GH * 4).astype(int), ((e[:, 0] - BOX[0]) / BOX[2] * GW * 4).astype(int)
        np.add.at(im, (i, j), w.mean() / 255)
    im = nd.gaussian_filter(im, 11) + 0.6 * nd.gaussian_filter(im, 26)
    im = im.reshape(GH, 4, GW, 4).mean((1, 3))
    dust[..., g] = im / im.max()
save(
    'chalk',
    {
        'lines': {'point': (P, 'pos16'), 'pen': (Q, 'u8')},
        'dust': {'grain': (np.round(dust.reshape(-1, 4) * 255), 'u8')},
    },
    {'dust': [GW, GH, *BOX]},
)
print('strokes', int(Q[:, 2].sum()), 'points', len(P), 'hatch', len(H), 'circle', mid.round(3), round(float(r), 3))

if len(sys.argv) > 1:  # a quick look without the page
    from PIL import Image, ImageDraw

    K = 1600
    sheet = Image.new('L', (int(2.5 * K), int(2.75 * K)), 45)
    d = ImageDraw.Draw(sheet)
    for p, q in zip(points, pens):
        up = {0: 0.15, 1: 1.45, 2: 0.15}[int(q[0, 1])]
        xy = [((x + 1.25) * K, (2.75 - y - up) * K) for x, y, _ in p]
        for a, b, w in zip(xy, xy[1:], q[:, 0] / 255):
            d.line([a, b], fill=int(45 + 200 * min(1, w * 1.1)), width=max(1, int(2 + w * 12)))
            d.ellipse([b[0] - w * 6, b[1] - w * 6, b[0] + w * 6, b[1] + w * 6], fill=int(45 + 200 * min(1, w * 1.1)))
    sheet.resize((sheet.width // 2, sheet.height // 2), Image.LANCZOS).save(sys.argv[1])
