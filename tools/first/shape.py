# Turns 1 cut out picture into a solid shape with TripoSG, on the graphics chip of a Mac or on an NVIDIA card.
# The result is a volume of 384 cells a side that is negative inside the shape.
#
# Usage:  python tools/first/shape.py work/first/sitting-cut.png work/first/sitting.npz [seed] [steps] [guidance]
# Needs:  sh tools/first/get-model.sh first. It takes about 4 minutes on an M4 Pro
# Writes: the volume, and beside it a .ply file for a look
import sys, time, types
from pathlib import Path
import numpy as np, torch, trimesh
from PIL import Image
from scipy.ndimage import binary_dilation, maximum_filter, minimum_filter, zoom
from skimage import measure

FIRST = Path(__file__).resolve().parent.parent.parent / 'work' / 'first'
sys.path.insert(0, str(FIRST / 'TripoSG'))
# TripoSG builds its surface with diso, which needs an NVIDIA card. This file reads the surface itself.
sys.modules['diso'] = types.SimpleNamespace(DiffDMC=None)
import triposg.pipelines.pipeline_triposg as pipeline

# the loader wants these to be there first
import triposg.models.autoencoders.autoencoder_kl_triposg
import triposg.models.transformers.triposg_transformer
import triposg.schedulers.scheduling_rectified_flow

picture, out = Path(sys.argv[1]), Path(sys.argv[2])
seed = int(sys.argv[3]) if len(sys.argv) > 3 else 1
steps = int(sys.argv[4]) if len(sys.argv) > 4 else 50
guidance = float(sys.argv[5]) if len(sys.argv) > 5 else 7.0
chip = 'mps' if torch.backends.mps.is_available() else 'cuda' if torch.cuda.is_available() else 'cpu'
COARSE, FINE, BOUND = 96, 384, 1.005
start = time.time()
say = lambda *words: print(f'{time.time() - start:6.1f}s', *words, flush=True)


def ask(vae, latents, points, chunk=60000):
    """How far each point is from the surface, as the model sees it. Inside the shape it is negative."""
    out = []
    for i in range(0, len(points), chunk):
        p = torch.from_numpy(points[i : i + chunk]).to(chip, torch.float32)[None]
        out.append(vae.decode(latents, sampled_points=p).sample.float().reshape(-1).cpu().numpy())
    return np.concatenate(out)


def surface(latents, vae, bounds=None, octree_depth=None, **rest):
    """Asks on a coarse grid first, and then again on a fine one, but only near the surface."""
    vae, latents = vae.to(chip, torch.float32), latents.to(torch.float32)
    at = np.linspace(-BOUND, BOUND, COARSE, dtype=np.float32)
    grid = np.stack(np.meshgrid(at, at, at, indexing='ij'), -1).reshape(-1, 3)
    coarse = ask(vae, latents, grid).reshape(COARSE, COARSE, COARSE)
    say('coarse grid,', round(float((coarse < 0).mean()) * 100, 1), 'percent is inside the shape')

    near = binary_dilation((maximum_filter(coarse, 3) > 0) & (minimum_filter(coarse, 3) < 0), iterations=1)
    k = FINE // COARSE
    volume = zoom(coarse, k, order=1, grid_mode=True, mode='nearest')
    near = near.repeat(k, 0).repeat(k, 1).repeat(k, 2)
    at = (np.arange(FINE, dtype=np.float32) + 0.5) / FINE * 2 * BOUND - BOUND
    i = np.argwhere(near)
    say('fine grid,', len(i), 'points')
    volume[near] = ask(vae, latents, np.stack([at[i[:, 0]], at[i[:, 1]], at[i[:, 2]]], -1))
    np.savez_compressed(out, v=volume.astype(np.float16), bound=BOUND)

    points, faces, _, _ = measure.marching_cubes(volume, 0.0)
    points = (points + 0.5) / FINE * 2 * BOUND - BOUND
    say('surface,', len(faces), 'triangles')
    return [(points.astype(np.float32), faces[:, ::-1].copy())]


pipeline.flash_extract_geometry = surface
model = pipeline.TripoSGPipeline.from_pretrained(FIRST / 'model', torch_dtype=torch.float16).to(chip)
say('the model is ready on', chip)

# The figure fills 80 percent of a white square, as in the pictures that the model has learned from.
figure = Image.open(picture).convert('RGBA')
y, x = np.where(np.array(figure)[..., 3] > 20)
figure = figure.crop((x.min(), y.min(), x.max() + 1, y.max() + 1))
side = int(max(figure.size) / 0.8)
square = Image.new('RGBA', (side, side), (255, 255, 255, 255))
square.alpha_composite(figure, ((side - figure.size[0]) // 2, (side - figure.size[1]) // 2))
square = square.convert('RGB').resize((1024, 1024), Image.LANCZOS)

points, faces = model(
    image=square,
    generator=torch.Generator('cpu').manual_seed(seed),
    num_inference_steps=steps,
    guidance_scale=guidance,
).samples[0]
parts = trimesh.Trimesh(points, faces, process=False).split(only_watertight=False)
body = max(parts, key=lambda part: len(part.faces))
body.export(out.with_suffix('.ply'))
say('done,', len(parts), 'part(s), closed' if body.is_watertight else 'part(s), with holes')
