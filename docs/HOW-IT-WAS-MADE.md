# How it was made

This is the long version of the story in the [README](../README.md#how-it-was-made): every step, the exact prompts and numbers, and what didn't work. How the finished page works in the browser is in [HOW-THE-PAGE-WORKS.md](HOW-THE-PAGE-WORKS.md).

| Step | From | To | With | Where it ran |
|---|---|---|---|---|
| [0. The words](#0-the-words) | My request and my own material | A story in 33 steps | Claude Opus 5.6 in Claude Code | The cloud |
| [1. The drawings](#1-the-drawings) | Two prompts | Two pictures of a marble cat | Nano Banana 2.1 | The cloud |
| [2. The solid cats](#2-the-solid-cats) | The two pictures | Two solid shapes | rembg, TripoSG | My Mac |
| [3. The stone](#3-the-stone) | The two shapes | 701 stones that fit together, and their falls | Python, Node.js | My Mac |
| [4. Everything else on the stage](#4-everything-else-on-the-stage) | Mostly the sitting cat | Bricks, chalk, chips, a top hat | Python, Node.js, Blender's physics | My Mac |
| [5. The light and the materials](#5-the-light-and-the-materials) | The shapes | The picture | three.js, with shaders written for this page | Your browser |
| [6. The sound](#6-the-sound) | 63 recordings | One file of 3 MB | Python, LAME | My Mac |
| [7. The picture for shared links](#7-the-picture-for-shared-links) | The shapes | `public/share.jpg` | Blender | My Mac |
| [8. The checks](#8-the-checks) | The page | Numbers, and readers who didn't get it | Playwright, more agents | My Mac |

## Who did what

I asked, chose, and said what wasn't right. [The prompt](../PROMPT.md) holds all of that. Claude Opus 5.6 did the building in [Claude Code](https://claude.com/claude-code) 2.1.354: one main session, and 153 more agents in 15 rounds, which it started by itself. (One small helper that read two web pages ran on Claude Haiku 5.5.)

| Agents | What they did |
|---|---|
| Research | Looked for the facts of each year and their sources, and for what the new way looks like in my own messages and projects |
| Storyboards | Wrote four versions of the story. Readers with three different backgrounds judged them |
| Builders | Made the set pieces, e.g. the bricks, the chalk and the hollow back, up to ten at the same time |
| Sound | Looked for recordings of real things, compared them with an AI that can hear, and chose the takes |
| Reviewers | Tried to break the page: phones, slow connections, fast scrolling, keyboards, flashing lights, wrong facts |
| Fresh readers | Read the page once without knowing anything about it, retold it, and named each line that they didn't understand |

It ran on a MacBook Pro with an M4 Pro (12 processor cores, 16 graphics cores) and 48 GB of memory, on macOS 15.7.9. All of it happened on December 22, 2026, New York time:

| When | What |
|---|---|
| 12:35 a.m. | I typed the first request |
| 2:43 a.m. | The story ran from its first word to its last |
| 6:32 a.m. | The night's work ended |
| 8:57 a.m. | I began to say what should change, e.g. the first lines and the sound |
| 1:20 p.m. | The page was live |
| 1:58 p.m. | The last change was in |

The things that were bought one by one came to less than one US dollar: the pictures, and an AI that listened to sounds. Claude Code comes on top, and that is most of the cost.

## 0. The words

The agents read my notes, my earlier essays, and the messages that I had typed to AI agents while I built two programs. They looked up each fact about the years since 2006, and kept the source. The notes at the end of the page name them all.

Then came four storyboards in plain words, without a line of code, beside a first one by the main session. The story on the page was put together from the best parts of all of them. After that I named what I didn't like, e.g. the first lines. The rules for the words are in [the prompt](../PROMPT.md).

## 1. The drawings

An image AI drew the cat: Google's Nano Banana 2.1 on [Replicate](https://replicate.com), called through [treg](https://treg.to), for 5 US cents a picture. It drew three sitting cats, one lying cat, and two pictures for the mood: a sculptor's studio, and marble that is half carved. Those two are not on the page.

<table>
<tr>
<td width="50%"><img src="drawings/cat-sitting.jpg" alt="A drawing of a white marble cat that sits, on a white background" /></td>
<td width="50%"><img src="drawings/cat-lying.jpg" alt="A drawing of a white marble cat that lies down with its eyes closed, on a white background" /></td>
</tr>
</table>

The sitting cat, square, 2K:

> Studio photograph of a complete full-body marble sculpture of a sitting domestic cat, modern classical style, elegant and slightly simplified: smooth flowing back line, round haunches, slender front legs close together, tail curled around the feet, alert upright ears, serene face looking slightly to the side. White marble, soft satin finish. Three-quarter front view, camera at mid height, whole figure visible with generous margin, flat even lighting with very soft shading, isolated on a pure white seamless background, no base, no pedestal, no text.

The lying cat, square, 2K:

> Studio photograph of a complete full-body marble sculpture of a domestic cat lying down, modern classical style, elegant and slightly simplified: the cat rests on its belly with its front paws stretched forward side by side, head up and calm, eyes closed, alert upright ears, smooth flowing back line, round haunches, tail curled along its side to the front paws. White marble, soft satin finish. Three-quarter front view, camera at mid height, whole figure visible with generous margin, flat even lighting with very soft shading, isolated on a pure white seamless background, no base, no pedestal, no text.

Three things in these prompts matter for the next step: the whole figure is in the picture, the light is flat, and the background is white.

**What didn't work:** the first six pictures came from another service. They were paid for, but they could not be downloaded.

## 2. The solid cats

[TripoSG](https://github.com/VAST-AI-Research/TripoSG) looks at one picture and works out the whole shape, also the back that nobody has drawn. Its makers give it away under the MIT license, but parts of its code come from Tencent and have terms of their own (see [NOTICE](../NOTICE)). It ran on the graphics chip of my Mac, in about 4 minutes for each cat.

<p align="center"><img src="readme/step-2.jpg" width="440" alt="The sitting cat as a solid shape in plain white clay" /></p>

To make the cats again, run this. The packages take about 1.5 GB, and the model takes about 8 GB.

```sh
python3.13 -m venv work/first/env && . work/first/env/bin/activate
pip install -r tools/first/requirements.txt
sh tools/first/get-model.sh

python tools/first/cut.py docs/drawings/cat-lying.jpg work/first/lying-cut.png
python tools/first/shape.py work/first/lying-cut.png work/first/lying.npz
python tools/first/shape.py docs/drawings/cat-sitting-cut.png work/first/sitting.npz
```

- `cut.py` cuts the figure out of its white background with [rembg](https://github.com/danielgatis/rembg). The sitting cat was cut out by an earlier version of it, so that picture is here as it was used: `docs/drawings/cat-sitting-cut.png`.
- `shape.py` runs TripoSG with seed 1, 50 steps and guidance 7. TripoSG builds its surface with a program that needs an NVIDIA card, so this file reads the surface itself, on a grid of 384 cells a side.
- Two seeds were compared for the sitting cat. Blender drew both results in clay from six sides (`tools/clay.py`), and seed 1 won: its stone was cleaner, and its tail closed the shape.

Run again on the same Mac, both cats came out the same, to the last cell.

**What didn't work:** the public demos of TRELLIS.2 and TripoSG on Hugging Face refused the job or broke off. That is why it ran on my own Mac.

## 3. The stone

The cat was never modeled inside a block. It is the other way around: the tools take a block, take the cat out of it, and cut what is left into stones. So when the last stone has fallen, what stands there is the cat, to the last point.

<p align="center"><img src="readme/step-3.jpg" width="560" alt="The white cat in the middle, with the stones of its block pulled apart around it" /></p>

| Tool | What it does |
|---|---|
| `cats.py` | Cleans both cats, and gives them the same volume of stone, because they are the same cat |
| `finish.py` | Makes two levels of detail, and works out how much of the sky each point sees and how thick the stone is behind it |
| `carve.py` | Cuts the block into big slabs, chunks and thin flakes: 382 stones around the sitting cat, 319 around the lying one |
| `pieces.py` | Breaks their faces, so that they look split and not sawn, and still fit their neighbors |
| `packpieces.py` | Puts them into the page's format |
| `fall.mjs` | Lets them fall one after the other. Each is a stiff body that touches the table, the floor and the stones below it. It is about 450 lines of code, and no game engine |
| `pack.mjs` | Packs it all small with [meshoptimizer](https://github.com/zeux/meshoptimizer) |

They stand on open source: [NumPy](https://numpy.org), [SciPy](https://scipy.org), [scikit-image](https://scikit-image.org) for surfaces, [Manifold](https://github.com/elalish/manifold) for cutting solids, [trimesh](https://trimesh.org) with [Embree](https://www.embree.org) for rays, and [fast-simplification](https://github.com/pyvista/fast-simplification).

## 4. Everything else on the stage

All of it is made by code, and most of it from the sitting cat. Nobody drew anything by hand, and nothing comes from a library of 3D models.

| Thing | Tool | How |
|---|---|---|
| The cat of 465 clay bricks, and four small ones | `bricks.py` | Lays bricks in courses wherever the cat is. Their collapse is Blender's rigid body physics. It doesn't always give the same fall, so the tool takes the best of several |
| The chalk plan and the 365 tally marks | `chalk.py` | Looks at the sitting cat from the front and from the side, and at the lying cat. It finds their edges, and pulls hand planned strokes onto them |
| The tail, the leg, the umbrella, the door, the signpost and the hat | `extras.py`, `extras-fall.mjs` | Grown out of the cat's own stone, with a rough break where each comes off. At least 1,200 falls are tried for each, and the best one is kept |
| The cat with no back | `back.py` | A thin shell of the same cat, with a broken rim and sticks that hold it |
| The 51 small cats | `fronts.py` | One whole cat, and three thin fronts that each broke in their own way |
| The 6,323 little stones | `heaps.py` | One for each message. Each is laid on those before it |
| The cat that is worn to a pebble | `wear.py` | Eight stages of the same surface, blurred and pushed inward more each time |
| The paws, the head, the rough brick | `parts.py` | The paws and the head are broken off the same cat. The brick is a small box of stone with chipped edges |
| The ghost inside the stone | `field.py` | The cat as a small 3D picture of distances, which the shader walks through |

`sh tools/shapes.sh` makes all of it again. It needs `work/first/sitting.npz` and `work/first/lying.npz` from step 2, or from [the release](https://github.com/gregce/by-taking-away/releases/tag/raw-material). Run in a fresh copy of this repository, it made every file again, the same to the last byte. Only the four small brick cats can fall in another way from time to time.

## 5. The light and the materials

Your browser draws the picture as often as your screen can show it, e.g. 60 times a second, while something moves. [three.js](https://threejs.org) 0.188 draws it, and the small decoder of meshoptimizer unpacks the shapes. There is no other library in the page. The materials are shaders written for this page, i.e. small programs that run on the graphics chip. Only three short functions in them, which make random numbers, are by somebody else, David Hoskins (see [NOTICE](../NOTICE)):

- **The marble** has no photograph on it. The shader computes the veins, the chisel marks and the polish, and light goes a little way into the stone where it is thin, e.g. in the ears.
- **The bricks, the chalk and the plaster dust** are computed too.
- **The wall, the floor and the wood** are the three photographs on the page: `grey_plaster`, `concrete_floor_02` and `old_planks_02` by Rob Tuytel, from [Poly Haven](https://polyhaven.com). They are free to use (CC0).
- **One window** lights the room, from a gray morning to a golden evening. The page works out its soft shadows.
- **The years on the wall** are cut into it by the shader of the wall.

## 6. The sound

The first sounds were made up by code. They sounded like it, and I said so. Now every sound is a recording of a real thing: 63 recordings by 31 people.

| Where from | How many |
|---|---|
| [Freesound](https://freesound.org), most of them through the open collection [freesound-laion-640k](https://huggingface.co/datasets/benjamin-paine/freesound-laion-640k), and some through [FSD50K](https://zenodo.org/records/4060432) and others | 58 |
| The [Internet Archive](https://archive.org): a night in Virginia, a morning in Lisbon, an old floor | 3 |
| [Wikimedia Commons](https://commons.wikimedia.org): a copy of a stone age mill | 1 |
| [Sounds of Changes](https://www.soundsofchanges.eu): a wheelwright who polishes wood | 1 |

The chisel is a real one, recorded in the stonemasons' workshop of York Minster. An AI that can hear, `google/gemini-decision-1`, listened to the candidates and helped to sort them. It listened about 2,000 times, for 16 US cents. Then Python cut and cleaned them, and `tools/sounds.py` packed 100 takes with [LAME](https://lame.sourceforge.io) into one file of 3 MB. The page fetches it only when you turn the sound on.

[`public/licences.txt`](../public/licences.txt) names every recording and who made it.

## 7. The picture for shared links

<p align="center"><img src="readme/hero.jpg" width="640" alt="A cat whose left half is laid from bricks and whose right half is carved from marble" /></p>

This is the only picture that Blender drew for the page: `tools/share.py` builds the scene through Blender's Python module, and its renderer Cycles draws it with real light, at 2400 by 1260 points and with up to 320 samples for each. Then `tools/share.mjs` opens it in a browser and sets the title in the letters of the page.

## 8. The checks

`npm run check` builds the page and runs the first three.

| Tool | What it asks |
|---|---|
| `start.mjs` | Does the page start cleanly, also with a slow connection, with a missing file, without 3D, or in the middle of the story? |
| `contrast.mjs` | Can every line be read against the picture behind it? Texts need 7 to 1, small labels 4.5 to 1 |
| `flash.mjs` | Does anything flash more than three times in a second? |
| `walk.mjs`, `live.mjs` | What does a reader see in each step, and on the way between them? |

[Vite](https://vite.dev) builds the page, [Playwright](https://playwright.dev) opens it in a real browser for these checks, and [ffmpeg](https://ffmpeg.org) packs the films of the README. All Python packages are listed in `tools/requirements.txt` and `tools/first/requirements.txt`.

More agents did the rest. They read the page in many sizes, by keyboard and with less motion, checked each fact against its source, and tried to break it.

**What nobody has tested:** a real phone in the hand, a real screen reader, and a certified test for flashing light. No person but me read it before it went live.

## Was Blender used?

Yes, for four things. It was never opened as an app, and nobody modeled anything in it. Small Python programs used it as a module (`bpy` 5.3.1):

1. It drew the picture for shared links, which is also the big picture at the top of the README.
2. It drew the cat in clay and the cat between its stones, the pictures in steps 2 and 3 on this page.
3. Its physics let the brick cats collapse.
4. It drew the first two versions of the cat in clay, so that the better one could be chosen.

No part of Blender is in the page, only what it worked out: how the bricks fall (`public/assets/bricks.bin`) and the picture for shared links. You don't need Blender to run the page or to change its words.
