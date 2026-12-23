# Contributing

Thank you for looking. This is a finished essay and not a growing product, so a few kinds of help fit best.

| You want to | Do this |
|---|---|
| Report something that is wrong, e.g. a fact, a broken picture or a line that can't be read | [Open an issue](https://github.com/gregce/by-taking-away/issues). For a broken picture, name your device and your browser |
| Fix a bug in the page or in a tool | Send a pull request |
| Change the words or the story | Open an issue first. It's a personal story, so I'd rather change its words myself |
| Make your own essay | Start from [the prompt](PROMPT.md), or copy this repository and put your words and your picture in the place of mine |

## Before you send a pull request

```sh
npm run format
npm run build
npm run check
```

The first line lays out the JavaScript and the CSS. The second has to end without an error. The third starts the page in many ways, and looks for lines that can't be read and for flashes. It takes about 3 minutes, and it needs a computer with a graphics chip and Chromium, which `npx playwright install chromium` fetches once. If you can't run it, say so in the pull request.

For a Python tool, run `ruff format tools` too ([Ruff](https://docs.astral.sh/ruff/)).

To change a shape or a sound, you need [the raw material](docs/HOW-THE-PAGE-WORKS.md#the-raw-material) first.

With your pull request you agree that your change is under the [Apache License 2.0](LICENSE), like the rest of the code.
