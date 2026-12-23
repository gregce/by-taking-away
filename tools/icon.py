# Draws the small icon of the browser tab from the cat's own head.
#
# Usage:  python tools/icon.py
# Reads:  work/sit.npz
# Writes: public/icon.svg, and public/icon-180.png for phones
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw
from skimage import measure

R = Path(__file__).resolve().parent.parent
cat = np.load(R / 'work/sit.npz')
d, h, o = cat['d'], float(cat['h']), cat['o']
depth = d.min(axis=2)  # below 0 is the cat's shadow on the wall behind it, x by y
line = max(measure.find_contours(np.pad(depth, 3, constant_values=1.0), 0), key=len)
p = np.stack([(line[:, 0] - 3) * h + o[0], (line[:, 1] - 3) * h + o[1]], 1)
head = p[p[:, 1] > 0.72]
mid = (head[:, 0].min() + head[:, 0].max()) / 2
s = 21 / np.ptp(head[:, 0])
q = np.stack([16 + (p[:, 0] - mid) * s, 5.6 + (p[:, 1].max() - p[:, 1]) * s], 1)
q = measure.approximate_polygon(q, 0.035)
path = 'M' + 'L'.join(f'{a:.2f} {min(b, 40):.2f}' for a, b in q) + 'z'
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><clipPath id="c"><rect width="32" height="32" rx="7"/></clipPath><g clip-path="url(#c)"><path fill="#262522" d="M0 0h32v32H0z"/><path fill="#f3efe7" d="{path}"/></g></svg>\n'
(R / 'public/icon.svg').write_text(svg)
big = Image.new('RGB', (720, 720), '#262522')
ImageDraw.Draw(big).polygon([(a * 22.5, b * 22.5) for a, b in q], fill='#f3efe7')
big.resize((180, 180), Image.LANCZOS).save(R / 'public/icon-180.png', optimize=True)
print(len(svg), 'bytes', len(q), 'points')
