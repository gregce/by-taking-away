# Cuts the figure out of a picture with a white background.
#
# Usage:  python tools/first/cut.py docs/drawings/cat-sitting.jpg work/first/sitting-cut.png
# Writes: the figure alone, 1024 points wide, with a clear background
# Needs:  pip install -r tools/first/requirements.txt
import sys
from PIL import Image
from rembg import new_session, remove

picture = Image.open(sys.argv[1]).convert('RGB').resize((1024, 1024), Image.LANCZOS)
figure = remove(picture, session=new_session('isnet-general-use'))
figure.save(sys.argv[2])
print('the figure fills', figure.split()[3].point(lambda v: 255 if v > 128 else 0).getbbox())
