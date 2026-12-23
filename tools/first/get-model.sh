#!/bin/sh
# Gets TripoSG, the model that turns 1 picture into a solid shape. It needs about 8 GB on the disk.
# It is MIT, but parts of its code come from Tencent, under licenses that leave out the European Union. See NOTICE.
#
# Usage:  sh tools/first/get-model.sh
# Writes: work/first/TripoSG (the code) and work/first/model (the weights)
# Needs:  git, and pip install -r tools/first/requirements.txt
set -e
cd "$(dirname "$0")/../.."
PY=${PYTHON:-python3}
mkdir -p work/first
cd work/first

if [ ! -d TripoSG ]; then
  git clone -q https://github.com/VAST-AI-Research/TripoSG
  git -C TripoSG checkout -q fc5c40990181e2a756c4e0b1c2f4d6b5202faf8c
fi

# TripoSG is from 2025. Newer versions of diffusers no longer have this LayerNorm, but PyTorch has the same.
$PY - <<'PYTHON'
from pathlib import Path

for file, old, new in (
    (
        'TripoSG/triposg/models/autoencoders/autoencoder_kl_triposg.py',
        'import FP32LayerNorm, LayerNorm\n',
        'import FP32LayerNorm\nfrom torch.nn import LayerNorm\n',
    ),
    (
        'TripoSG/triposg/models/transformers/triposg_transformer.py',
        '    FP32LayerNorm,\n    LayerNorm,\n)\n',
        '    FP32LayerNorm,\n)\nfrom torch.nn import LayerNorm\n',
    ),
):
    text = Path(file).read_text()
    if new not in text:
        assert old in text, file
        Path(file).write_text(text.replace(old, new))
PYTHON

$PY -c "from huggingface_hub import snapshot_download as get; get('VAST-AI/TripoSG', local_dir='model')"
echo "TripoSG is ready in work/first"
