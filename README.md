<p align="center">
  <img src="public/icon.svg" width="112" alt="The head of a marble cat" />
</p>

<h1 align="center">By Taking Away</h1>

<p align="center"><b>A visual essay by Greg Ceccarelli about why making software now feels like carving stone.<br />You read it by scrolling.</b></p>

<p align="center">
  <a href="https://www.gregceccarelli.com/writing/by-taking-away">
    <img src="https://img.shields.io/badge/Read_the_essay-in_your_browser-B4593C?style=for-the-badge" alt="Read the essay in your browser" />
  </a>
  <a href="PROMPT.md">
    <img src="https://img.shields.io/badge/Use_the_prompt-to_make_your_own-2A2724?style=for-the-badge" alt="Use the prompt to make your own" />
  </a>
  <a href="#how-it-was-made">
    <img src="https://img.shields.io/badge/How_it_was_made-2A2724?style=for-the-badge" alt="How it was made" />
  </a>
</p>

<p align="center">
  <a href="https://github.com/gregce/by-taking-away/actions/workflows/build.yml"><img src="https://img.shields.io/github/actions/workflow/status/gregce/by-taking-away/build.yml?style=flat-square&label=build" alt="Build" /></a>
  <a href="https://claude.com/claude-code"><img src="https://img.shields.io/badge/built_with-Claude_Code_and_Opus_5.6-B4593C?style=flat-square" alt="Built with Claude Code and Opus 5.6" /></a>
  <a href="https://threejs.org"><img src="https://img.shields.io/badge/three.js-0.188-2A2724?style=flat-square" alt="three.js 0.188" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache_2.0-2A2724?style=flat-square" alt="License: Apache 2.0" /></a>
</p>

---

We used to build software brick by brick. Now it's more like sculpting. I say what I want, a whole block appears, and then I look at it and take away what shouldn't be there. This essay shows that with a cat.

I described it in Claude Code, and AI agents built it in one night. It isn't a video. Your browser draws every picture while you scroll. This repository holds all of it: the page, the tools that made the shapes, and [the prompt](PROMPT.md), so you can make your own.

<p align="center">
  <a href="https://www.gregceccarelli.com/writing/by-taking-away">
    <img src="docs/readme/hero.jpg" alt="By Taking Away, by Greg Ceccarelli: a cat whose left half is laid from bricks and whose right half is carved from marble" width="960" />
  </a>
</p>

<p align="center"><a href="https://www.gregceccarelli.com/writing/by-taking-away"><strong>Read it at gregceccarelli.com →</strong></a></p>

## What happens in the essay

<table>
<tr>
<td width="50%" valign="top">
  <a href="https://www.gregceccarelli.com/writing/by-taking-away#y2006"><img src="docs/readme/bricks.webp" alt="A chalk plan of a cat, a cat of bricks that grows course by course, and its collapse" width="100%" /></a>
  <h3>1. First you add</h3>
  It is 2006. The cat is planned down to its toes and laid brick by brick. That takes a year. Then the customer sees it: "Could it be lying down?"
</td>
<td width="50%" valign="top">
  <a href="https://www.gregceccarelli.com/writing/by-taking-away#say-it"><img src="docs/readme/stone.webp" alt="A glowing cat inside a block of marble, and the stones that fall away until the cat stands free" width="100%" /></a>
  <h3>2. Then you say what you want</h3>
  The more exactly you say it, the clearer the cat inside the block. Then 382 stones fall away, and the cat stands free.
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <a href="https://www.gregceccarelli.com/writing/by-taking-away#lazy"><img src="docs/readme/extras.webp" alt="A marble cat with a top hat, an umbrella, a signpost, a door, a fifth leg and a second tail, which fall off one by one" width="100%" /></a>
  <h3>3. You take away what's too much</h3>
  An umbrella, a door, a fifth leg. The AI adds what nobody asked for, and you knock it off again.
</td>
<td width="50%" valign="top">
  <a href="https://www.gregceccarelli.com/writing/by-taking-away#stop"><img src="docs/readme/undo.webp" alt="A marble cat that wears down to a pebble, and comes back" width="100%" /></a>
  <h3>4. And you can go back</h3>
  One cut too many, and the cat is a pebble. In marble that would be the end. In software there's undo.
</td>
</tr>
</table>

## How it was made

<p align="center">
  <img src="docs/readme/step-1.jpg" width="18%" alt="A drawing of a white marble cat" />
  <img src="docs/readme/step-2.jpg" width="18%" alt="The same cat as a solid shape in clay" />
  <img src="docs/readme/step-3.jpg" width="18%" alt="The cat in the middle of the stones of its block" />
  <img src="docs/readme/step-4.jpg" width="18%" alt="Stones that fall from a block of marble" />
  <img src="docs/readme/step-5.jpg" width="18%" alt="The finished cat of polished marble in evening light" />
</p>

1. **A drawing.** An image AI draws the cat.
2. **A solid shape.** A second AI works out what the cat looks like from all the other sides.
3. **A block.** A Python program puts a block of stone around the cat and cuts the block into pieces.
4. **A fall.** Another small program lets the pieces drop, one after the other.
5. **The page.** Your browser adds the marble and the light while you scroll.

I typed what I wanted and said what I didn't like. Claude did the rest: it looked up the facts, wrote the storyboards and the code, ran every tool below, and had its work checked by agents that knew nothing about it.

| What | The details |
|---|---|
| **Agent** | [Claude Code](https://claude.com/claude-code) 2.1.354 with Claude Opus 5.6: one main session, and 153 more agents that it started |
| **Machine** | MacBook Pro with an M4 Pro (12 processor cores, 16 graphics cores), 48 GB of memory, macOS 15.7.9 |
| **Time** | I typed the first request at 12:35 a.m. New York time on December 22, 2026. At 2:43 a.m. you could scroll through the whole story, and at 6:32 a.m. the night's work was done. With my changes in it, the page went online at 1:20 p.m. |
| **Cost** | Less than one US dollar for the drawings of the cat and for an AI that helped to pick the sounds. Claude Code comes on top, and that is most of the cost: 153 agents worked for a night |

The long version, with the exact picture prompts and what went wrong, is in [`docs/HOW-IT-WAS-MADE.md`](docs/HOW-IT-WAS-MADE.md).

### Short answers

- **Was Blender used?** Yes, for four things, but nobody ever opened it. Small Python programs ran it. It drew the big picture at the top of this page. It drew pictures 2 and 3 above. Its physics let the brick cats collapse. And it drew the first two versions of the cat in clay, so that the better one could be picked. The essay itself has no Blender in it.
- **Are the 3D models from a library?** No. Both cats, the one that sits and the one that lies down, came out of steps 1 and 2. Everything else, from the stones to the top hat, is made by code in [`tools/`](tools) and [`src/`](src).
- **Is the marble a photo?** No. Your graphics chip works it out: the veins, the chisel marks, and the light that shines through the ears. Only the wall, the floor and the wood are photos.
- **Are the sounds real?** Yes. They are 63 recordings by 31 people. The chisel is from the stonemasons' workshop of York Minster.
- **Did AI write the words?** Yes, nearly all of them, from my own notes, essays and messages. I named the lines that weren't right, picked the opening, and wrote one line myself. The five messages that the notes quote are mine, word for word. The facts have their sources at the end of the essay.

### The tools

**In the cloud**

- Claude Opus 5.6, the model behind Claude Code, wrote all of the code.
- Nano Banana 2.1, an image AI on [Replicate](https://replicate.com), drew both cats, for 5 cents a picture.
- Gemini, an AI that can hear, listened to the sounds that were found and helped to pick the best. Claude called it and the image AI through [treg](https://treg.to).

**On my Mac**

- [rembg](https://github.com/danielgatis/rembg) cut the cats out of their white background.
- [TripoSG](https://github.com/VAST-AI-Research/TripoSG) turned each drawing into a solid shape, in about 4 minutes. [PyTorch](https://pytorch.org) ran it on the graphics chip.
- [NumPy](https://numpy.org), [SciPy](https://scipy.org), [scikit-image](https://scikit-image.org), [Manifold](https://github.com/elalish/manifold) and [trimesh](https://trimesh.org) cut the stones and made the bricks, the chalk and the hat. Embree, fast-simplification, Pillow and soundfile helped.
- [Blender](https://www.blender.org) 5.3 did the four things above.
- [Node.js](https://nodejs.org) worked out how each stone falls, with about 450 lines of code written for it.
- [meshoptimizer](https://github.com/zeux/meshoptimizer) made the shapes small enough for the web, and [LAME](https://lame.sourceforge.io) did the same for the sounds.
- [Vite](https://vite.dev) builds the page. [Playwright](https://playwright.dev) opened it in a real browser to check it, and [ffmpeg](https://ffmpeg.org) made the films above.

**In your browser**

- [three.js](https://threejs.org) draws it all, live, with shaders written for this page, i.e. small programs for your graphics chip. A small part of meshoptimizer unpacks the shapes. There is no game engine.

### Everything you see and hear

- **The cats, their drawings, the stones, the bricks and the hat** were made with the tools above. Apache 2.0.
- **The wall, the floor and the wood** are three photos by Rob Tuytel from [Poly Haven](https://polyhaven.com), free for any use (CC0).
- **The fonts** are [Eczar](https://github.com/rosettatype/eczar) and [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), free to use (OFL 1.1).
- **The sounds** come from 63 recordings. 58 are free for any use, and 5 ask for the maker's name (CC BY). [`licences.txt`](public/licences.txt) names them all.
- **The words and the big picture at the top** were made for this essay. © Greg Ceccarelli, all rights reserved.

## Make your own

[**`PROMPT.md`**](PROMPT.md) is one prompt for Claude Code. It holds everything I asked for that night and the next day, and what Claude learned on the way. Open Claude Code in an empty folder, put your own idea in the place of mine, and paste it. [This is what came out](PROMPT.md#does-it-work) when a fresh agent tried it with another idea.

It takes a night and a lot of tokens. Paid by the token, a run like mine costs several hundred US dollars, so use a Claude plan, or set a limit in the prompt.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
git clone https://github.com/gregce/by-taking-away
cd by-taking-away
npm install
npm run dev
```

Then open http://localhost:5180.

| To change | Look in |
|---|---|
| The words and the notes | `index.html` |
| What the picture shows in each step | `src/story/steps.js` |
| How the words look | `src/styles.css` |
| The marble, the bricks, the light | `src/engine/` and `src/props/` |
| The shapes and the sounds | `tools/`. Each file says at its top how to run it |

`npm run build` writes the finished page to `dist/`, and any web host can serve it. Tell the build where the page will live, and a shared link shows its picture: `SITE=https://example.com/my-essay npm run build`. To look at that build before you publish it, give the preview the same address: `SITE=https://example.com/my-essay npm run preview`.

[How the page works](docs/HOW-THE-PAGE-WORKS.md) explains the code. If something is wrong or could be better, [tell me or fix it](CONTRIBUTING.md).

## License

Everything here is under the [Apache License 2.0](LICENSE), with two exceptions. The words of the essay and the big picture at the top are mine, all rights reserved. The photos, the fonts, the sounds and the libraries keep the licenses of the people who made them. [`NOTICE`](NOTICE) names them all.

So you may copy this page, change it, and sell what you make with it. When you publish it:

1. Put your own words and your own big picture in the place of mine. The cats, the stones and the bricks may stay.
2. Keep [`licences.txt`](public/licences.txt) on your site, with a link to it. It holds the credits that other people ask for.
3. If you pass the code on, keep `LICENSE` and `NOTICE` with it, and say what you changed.

<p align="center">Made by <a href="https://github.com/gregce">gregce</a>, who also makes <a href="https://tortie.sh">Tortie</a> and <a href="https://specstory.com/runstory">RunStory</a>.<br /><i>What's left is the cat.</i></p>
