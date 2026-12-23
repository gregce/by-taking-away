# Joins pictures into 1 sheet, so that many can be looked at together.
#
# Usage:  python tools/sheet.py <out.jpg> <columns> <width of each> <picture>...

import sys
from PIL import Image

out, cols, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
ims = [Image.open(p).convert('RGB') for p in sys.argv[4:]]
ims = [i.resize((w, round(i.height * w / i.width)), Image.LANCZOS) for i in ims]
rows = [ims[k : k + cols] for k in range(0, len(ims), cols)]
sheet = Image.new('RGB', (w * cols, sum(max(i.height for i in r) for r in rows)), (20, 20, 20))
y = 0
for r in rows:
    for c, i in enumerate(r):
        sheet.paste(i, (c * w, y))
    y += max(i.height for i in r)
sheet.save(out, quality=88)
