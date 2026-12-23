#!/bin/sh
# Makes every shape of the page again: from the 2 raw cats to the packed files in public/assets/.
#
# Usage:  sh tools/shapes.sh
# Reads:  work/first/sitting.npz and work/first/lying.npz. The release on GitHub holds them, and
#         tools/first/shape.py makes them from the drawings.
# Needs:  npm install, and pip install -r tools/requirements.txt with Python 3.13
set -e
cd "$(dirname "$0")/.."
PY=${PYTHON:-python3}
mkdir -p work/raw

step() {
  echo "== $*"
  "$@"
}

# 1 and 2. Clean the 2 cats, put them on 1 scale, and make the versions that the page draws.
step $PY tools/cats.py work/first work
step $PY tools/finish.py

# 3 to 6. Cut the block around each cat, break the pieces, and let them fall. Both cats at the same time.
stone() {
  step $PY tools/carve.py "$1" && step $PY tools/pieces.py "$1" && step $PY tools/packpieces.py "$1" && step node tools/fall.mjs "$1"
}
stone sit &
sit=$!
stone lie &
lie=$!
wait $sit
wait $lie

# 7. The other things on the stage. Each needs only the finished cats.
for thing in parts back fronts wear heaps chalk bricks extras; do
  step $PY tools/$thing.py
done
step node tools/extras-fall.mjs

# 8. Pack all of it small.
step node tools/pack.mjs sit lie sit-stone lie-stone sit-fall lie-fall parts back fronts wear heaps chalk bricks extras
step $PY tools/field.py
step $PY tools/icon.py

# 9. The sitting cat as a PLY file, which tools/share.py and tools/clay.py read.
step $PY tools/ply.py work sit 400000
