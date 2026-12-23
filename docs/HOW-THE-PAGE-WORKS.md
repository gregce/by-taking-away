# How the page works

One real 3D scene stays behind the words. The scroll moves time in it, forwards and back. This page is for people who want to change something. The story of how all of it was made is in [HOW-IT-WAS-MADE.md](HOW-IT-WAS-MADE.md).

## The world

| What | Where |
|---|---|
| Up | +y. The top of the turntable is y = 0, its radius is 0.86, the floor is y = -0.42, the wall is z = -2.6 |
| The cat | 1.0 tall, stands at the origin, looks to +z. Its volume is 0.0887 |
| The block | 0.78 wide and deep, 1.3 tall, around the cat |
| The reader | In front (+z), between 7 and 24 degrees to the right, a bit above the table. The words stand on the left 45 percent of a wide window, or at the bottom of a phone |
| The light | One window at the left (-x), soft shadows, a gray morning that turns to gold in the evening |

## The story

- `index.html` holds the words, one `<section class="step">` for each of the 33 steps. A step holds its words still for `--hold` of scroll, and then there is a gap in which the picture moves on.
- `src/story/steps.js` says what the picture shows in each step, and `src/story/base.js` lists every value with its meaning. A value stays until a later step changes it. Under `phone` stands what is different in a narrow window, i.e. one whose width is less than 0.85 of its height.
- Most values follow the scroll. Those in `CLOCKS` run by the clock once the scroll has set them off, e.g. a falling brick, so nothing hangs in the air when the reader stops. The fall of the stone does the same, and it runs back much faster than forward. In a hurry all its stones fly at once and are smaller in the air, because big stones that pass one after the other at that speed would flash.
- Things that follow each other wait for each other, e.g. the block that closes, tips over and breaks. So a fast reader sees the same order, and so does one who scrolls back.
- The years and the chapter words are cut into the wall by the shader of the wall. `wallWord` in `src/engine/view.js` says where they stand, and the page's own words begin below them.
- The camera finds its own place. A step says what must be in the picture (`wide` and `tall`), and `freeSpace` in `src/engine/view.js` says which part of the window is free of words. With `roof: 1` it also stays below the word on the wall.
- Page Down, Page Up and the space bar go from stop to stop (`src/ui/keys.js`), and a clicker for slides does the same. A stop is just before each line that comes later in a step, and at the end of the step. `data-stops` on a step in `index.html` sets other places.

## Every window

| Window | What happens |
|---|---|
| Wide | The words stand at the left, the picture at the right. On a big screen both grow |
| Narrow, e.g. a phone | The words stand at the bottom, with a shade behind them that is as high as they are |
| Low, e.g. a phone held sideways | The words of a long step get a little smaller, until they fit |
| Under 320 points high or 280 wide, or no WebGL, or no JavaScript, or letters that the reader has set so large that the words don't fit | A flat page, i.e. the words run down the page, each with a still picture or with its description |

## When something is slow or missing

| What | What the reader gets |
|---|---|
| The script is still on its way | The dark ground. After 2.5 seconds the first words, and after 6 seconds, or when the script fails, the flat page |
| The first stone is still on its way | The words of each step, which follow the scroll. After 2.5 seconds the title and the years too, as plain letters where the picture will have them |
| One of the first files fails | The flat page, at the same step |
| A later part fails, e.g. the bricks | The page without that part. It asks again after 4 seconds, then after 8, and so on |
| The computer is slow | Shadows that trail a little, then a softer picture. It gets sharp again when all goes well for some seconds |
| Nobody touches the page for 45 seconds | A still picture. The page draws nothing until somebody moves |

The words come up once, in their own letters and at their final place, and nothing moves when the picture comes. `node tools/start.mjs` checks that.

With reduced motion the picture jumps from rest to rest. A screen reader gets the words, the chapter words as headings, and for each step a short text on the picture, which also names the numbers that stand in it. When a step leaves the screen, the focus lets go of its button, and the next Tab goes on from there.

## The sound

The sound is off until the reader presses the button. Only then does the page fetch `public/assets/sound.bin` (3 MB).

| What | Where |
|---|---|
| What happens in the picture, e.g. a stone that comes to rest | `tell` in `src/stage.js` |
| What is heard then, how loud, and how often at most | `src/ui/ears.js` |
| How it is played: another take each time, a little higher or lower, and all of it in one room | `src/sound.js` |
| How loud each sound is next to the others | `TAKES` and `BEDS` in `tools/sounds.py` |

- Every sound is a recording of a real thing. Some lie on top of each other, e.g. a stone on wood and a knock on a table. `public/licences.txt` names them all with the people who made them.
- When 50 stones break off at once, only the biggest are heard one by one. The small ones become a trickle. So the sculptor keeps an even beat, and a crowd never turns into noise.
- Birds sing in the morning light and crickets at night. In between there is only the quiet of the room.
- When the file does not come, the button goes back to off. When another tab comes to the front, the sound stops.

`python tools/sounds.py work/sounds` packs the recordings again. The folder holds one WAV file for each take, and the [raw material](#the-raw-material) has them all. It needs the Python packages of the next sections and the program `lame`, which makes the MP3 files (`brew install lame` on a Mac). The file in this repository comes from LAME 3.100. Another version gives other bytes.

## A prop

A prop is one thing on the stage, in `src/props/<name>.js`:

    export default class Bricks {
      static async make({ light, renderer, camera, room, scene }) { ... return new Bricks(...) }   // loads its own shapes
      group                                                                                       // a THREE.Group
      set(values) { ... }                                                                         // shows exactly what these numbers say
    }

- Everything a prop shows is a function of the numbers in `set`. It keeps no other state, because the reader scrolls both ways and jumps. The bricks are the exception. They remember how far each brick has come, `dt` moves them on, and their `set` returns true while one is still on its way. `values.clock` (seconds) is only for very small idle motion.
- Every lit surface is made with `surface(light, {...})` of `src/engine/materials.js`, so all things share one light and one set of shadows. Fill `Surface s` and write `outColor = vec4(finish(lit(s), gl_FragCoord.xy), 1.);`. Look at `marble.js` and `stone.js` for examples.
- A thing that throws a shadow has `mesh.userData.depth` (a material that writes only depth, see `depthMaterial`) and is added with `light.add(mesh)`. After it moves, set `light.dirty = true`. Do not set it when nothing moved, because then the page rests and the computer stays cool.
- No post-processing, no extra passes over the whole screen, no libraries beyond three.js and the decoder of meshoptimizer.

## The raw material

The folder `work/` is not in git. The page itself needs only `public/`. To change a shape or a sound you need what it was made from: the two raw cats, and the 100 pieces of sound that were cut from the 63 recordings. They are too big for the repository, so they are in [a release](https://github.com/gregce/by-taking-away/releases/tag/raw-material) (73 MB):

```sh
curl -fL --create-dirs -o work/raw-material.zip https://github.com/gregce/by-taking-away/releases/download/raw-material/raw-material.zip
unzip work/raw-material.zip -d work
```

## Shapes

Python tools make shapes, `tools/raw.py` stores them in `work/raw/`, `node tools/pack.mjs <name>` packs them to `public/assets/<name>.bin`, and `loadPack` with `toGeometry` in `src/engine/assets.js` reads them. Each tool says at its top what it does, how to run it, what it reads and what it writes.

You need the raw material and Python 3.13. This makes all shapes, in the right order, in 10 to 15 minutes:

```sh
python3.13 -m venv work/env && . work/env/bin/activate
pip install -r tools/requirements.txt
sh tools/shapes.sh
```

To make only one, clean the two raw cats once, because most shapes are made from them, and then run its tool:

```sh
python tools/cats.py work/first work
python tools/wear.py && node tools/pack.mjs wear
```

## Tools

The tools that take pictures need Chromium from Playwright (`npx playwright install chromium`) and a computer with a graphics chip.

| Command | What it does |
|---|---|
| `npm run check` | Builds the page into `work/check`, starts the servers, runs `start.mjs`, `contrast.mjs` and `flash.mjs`, and stops the servers. Run it after a change of the words or the picture |
| `npm run stills [step,step]` | Makes the still pictures again, one for each step. The page shows them where a browser can't draw in 3D, or where the window is very small |

To run one tool by itself, start its server first, with `npx vite --config tools/still.config.js`. That server never reloads by itself. The tools read the page from there, or from the address in `BASE`.

| Tool | What it does |
|---|---|
| `node tools/walk.mjs <folder> 1440x810 [step,step:.5]` | A still picture of each step, or of a place in it from 0 to 1 |
| `node tools/live.mjs <folder> 1440x810 <step:part> <step:part> <seconds> <pictures>` | Scrolls as a reader does, forward or back, and takes pictures on the way |
| `node tools/contrast.mjs [1440x810,390x844] [step,step]` | Measures every line of words against the picture behind it. Texts need 7 to 1, small words beside the picture 4.5 to 1 |
| `node tools/flash.mjs [seconds forward] [seconds back] [first step] [last step]` | Scrolls through the story and counts how often a large part of the picture turns bright and dark within a second. More than 3 times can hurt people with epilepsy (WCAG 2.3.1). It is not a certified test |
| `node tools/start.mjs [address] [case,case]` | Opens the built page in 11 ways, e.g. with a late script, without 3D or in the middle of the story, and says when each line shows and whether it jumps after that. Run `npm run build` and `npx vite preview --port 5184` first |
| `node tools/film.mjs <out.webp> <width> <pictures a second> <part>...` | Films a part of the page, one exact picture at a time. The films in the README come from it. It needs ffmpeg with libwebp |
| `python tools/share.py`, then `node tools/share.mjs` | Run `sh tools/shapes.sh` first. Draws the picture for shared links, `public/share.jpg`, with Blender's Cycles, and writes the title over it. The build gives it a name that changes with its content, e.g. `share-d1230bf8.jpg`, because X and other apps keep a picture by its address for days. `python tools/share.py 800 24` draws a draft into `work/share.png` in a few seconds |
| `python tools/sheet.py <file.jpg> <columns> <width> <pictures>` | Puts pictures on one sheet |
| `python tools/icon.py` | Makes the icon from the cat's own head |
| `python tools/clay.py <shape.ply> <out.png>` | Draws a shape in clay with Blender, from six sides. `tools/ply.py` writes such a file from a cat |

`tools/fall.mjs` and `tools/extras-fall.mjs` work out how the stones and the extras fall, with one rigid body for each piece.

## Looking at it

`npm run dev`, then `http://localhost:5180/look.html?prop=<name>&cat=0&t=noon&a=20&h=1.05&d=4.6&y=.45&s=.17&r=0`. The other values in the address go to `set`, and some props show nothing without them. Use e.g. `prop=bricks&built=1`, `prop=chalk&plan=1`, `prop=heaps&heaps=1`, `prop=parts&outline=1&head=1&paw=1` or `prop=ghost&amount=1&sharp=1&stone=9`. `a` is the reader's angle, `h` the height, `d` the distance, `y` the height that the camera looks at, `s` the shift to the right, `t` the time of day (morning, noon, gold), `cat=0` hides the marble cat, `stone=9` shows the closed block, and `stone=9&time=16.6` the falling pieces at that second.

`node tools/shot.mjs work/shots 1200x750 'bricks=/look.html?prop=bricks&cat=0&built=1'` takes pictures of one or more addresses. Keep the quotes. It reads from http://localhost:5180, i.e. from `npm run dev`.
