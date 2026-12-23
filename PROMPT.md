# The prompt

This is one prompt for an essay like [By Taking Away](https://www.gregceccarelli.com/writing/by-taking-away). I typed one long request, and later a lot of short ones. Claude put them together here, with what it learned on the way. So your first version can start with everything that I had to ask for later.

**What it takes:** [Claude Code](https://claude.com/claude-code) (I used it with Claude Opus 5.6), a night, and a lot of tokens. Mine started 153 more agents. Paid by the token, a run like that costs several hundred US dollars, so use a Claude plan, or set a low limit in the prompt. For a 3D shape like my cat you also need an account with an image AI, e.g. [Replicate](https://replicate.com) at 5 cents a picture, and about 10 GB of free disk.

1. Open Claude Code in an empty folder.
2. Copy the prompt below. The **[square brackets]** hold my own essay as an example. Put yours in their place.
3. Paste it, and answer when it asks.

```text
Make a visual essay: one web page that people read by scrolling, where the pictures carry as much
weight as the words.

WHAT IT IS ABOUT
- The idea: [Making software used to be like laying bricks. Now it is like carving stone: you
  say what you want, a whole block appears, and you take away what should not be there.]
- The one thing to look at, from the first step to the last: [a marble cat]
- The story, in order: [How software was made in 2006, 2016 and 2022. Then every year from 2023
  to today, as the AI took on bigger jobs. Then how the new way works, where the AI gets it
  wrong, and what is still my job.]
- My own experience: [the folders of my two projects, my notes, and my messages to AI agents.
  Take reference points from them. The essay is not about my projects, so don't go into their
  details.]
- The title: [By Taking Away]
- The name under the title, and the date below it: [Greg Ceccarelli, December 2026]
- The look: [a sculptor's studio with one big window, from a gray morning to a golden evening]
- The folder to build it in: [this one]
- The address where I will publish it:
  [https://www.gregceccarelli.com/writing/by-taking-away]
- When you may ask me: [once, after the storyboards: the title, the first lines and the story.
  After that, build without more questions.]
- The most you may use for it: [one night and 150 agents]. Tell me before you go over it, and
  ask me before you pay for anything.

HOW IT SHOULD FEEL
- Go all out. I want a real 3D scene with real light and real materials, drawn live while I
  scroll. Put a photo of the real thing next to everything you draw. Where your own code still
  looks fake, use a good library, a model or a recording whose license allows it, and tell me
  which.
- The story is alive. In every step something happens in the picture that the words alone could
  not show.
- It works forward and backward. Whoever scrolls back sees it all undone, just as cleanly.
- 90% of people understand it the first time, also people who have never written a program.

THE WORDS
- Few of them: 800 at most, in 24 to 34 steps, with one to three short sentences in each. Cut
  every sentence that only describes the picture.
- Words that a 12 year old knows. No jargon, no slogans, no big last line, and no lists of three
  just because they sound good.
- The words and the picture fit at every moment. The words name the thing, and the picture shows
  how it happens. If the words say wall, I see a wall.
- Show the comparison. Don't explain it.
- Every fact, number and quote is true and has its source in short notes at the end. When I ask
  "what does this refer to?", you can answer at once. Quote me exactly or not at all.
- Offer me three to five choices for the first lines, and say which one you would take. When I
  give you a line, take it as it is.

THE PICTURE
- One world, one light, one calm camera, no cuts. The main thing stays in view, also between two
  steps, and the words never cover it.
- What falls, lands. Nothing hangs in the air when the reader stops.
- Letters that are part of the picture appear whole. No piece of a letter shows before its time.
- It fits every window from 320 x 568 to 3440 x 1440, also a phone on its side. Without 3D
  there is a still picture for each step.

THE SOUND
- Off until the reader asks for it.
- Recordings of real things, each with a license that allows it. Sounds made up by code sound
  cheap. Thank the makers in one line on the page, and keep the list with their names and
  licenses in a file behind that line.
- A small chip sounds small, a big block sounds heavy, and no two hits in a row sound the same.

THE CONTROLS
- Every button, box and label is centered and has room around it. Zoom in and look before you
  show me.
- Page Down, the space bar and a clicker for slides go from one line to the next. In the notes
  they scroll as usual. Every control also works by keyboard, and a screen reader gets the whole
  story.
- Small hints stay out of the way of the title and the name.

THE START
- The first thing on the screen is the page's own background. Then come the words, then a still
  picture, and then the 3D. Nothing flashes and nothing jumps while it loads, also on a slow
  connection.

THE COMPUTER
- The page draws only while something moves. What moves by itself, like water or leaves, comes
  softly to rest soon after the last touch. Then the page draws nothing, so no fan spins up.
  That goes for your own test servers and browsers too: stop them when you are done.

THE LINK
- A picture for shared links that makes people want to open it, with the title in it, and the
  tags that X, LinkedIn and others read. Give that picture a new file name each time it changes,
  because these sites keep the old one for days. Keep the address of the page in one place, so
  that I can change it.

HOW TO WORK
1. Read my material first. Look up every fact, and keep the source. If my idea or my story is
   not quite true, tell me before you build, and say how you would put it.
2. Write at least three different storyboards in plain words: for each step what I read, and
   what changes in the picture. Let readers with different backgrounds judge them, and build the
   story from the best parts.
3. Build the main thing, its material and the light first, and look at one step, large and
   small. Go on only when that step is as good as you can make it.
4. Then build the rest in parts that don't depend on each other, with several agents at once if
   you can. Commit at logical points, in a new git repository in that folder.
5. Let agents who did not build it check it. Some try to break it. Others know nothing about it:
   they read the page once, retell it, and name every line that they didn't understand.
6. Write, review and check it on my computer as you build. Publish nothing until I say so.
7. Keep an eye on the free space of my disk. Clean up what you made and no longer need, and
   nothing else.
8. Report to me here in the terminal, in plain text: what I will read and see, step by step. I
   don't need screenshots.

AN ESSAY THAT WAS MADE THIS WAY is "By Taking Away". Use what fits my idea, and leave the rest.
- All of the code and every step are at https://github.com/gregce/by-taking-away, e.g. how one
  drawing of a cat became a solid 3D shape. Read docs/HOW-IT-WAS-MADE.md and
  docs/HOW-THE-PAGE-WORKS.md there before you build.

BEFORE YOU SAY IT IS DONE, measure these on the built page and give me the numbers. Before you
trust a test, show that it can fail.
- Every line of words against the picture behind it, once the line stands still: at least 7 to
  1, and 4.5 to 1 for small labels in the picture.
- Flashes: never more than three in a second, also when somebody scrolls fast.
- The start: with a slow connection, with a file missing, without 3D, and in the middle of the
  story.
- Small phone, tablet, laptop and big screen, in Chrome, Safari and Firefox. Fast, slow and
  backward. By keyboard, and with less motion switched on.
- What the computer does when nobody touches the page: nothing.
- What you did not test. Say it openly.
```

## Does it work?

Claude tested it on another idea. A fresh agent got only the first version of this prompt, with an essay about the tides in the brackets. It worked alone and without sound, and in 32 minutes it built the first 6 of 26 steps:

<table>
<tr>
<td width="50%"><img src="docs/readme/test-1.jpg" alt="The first step of the test: a wooden boat floats beside a harbor wall. The words say that by this time tomorrow it will have travelled 28,500 kilometers" /></td>
<td width="50%"><img src="docs/readme/test-4.jpg" alt="The fourth step of the test: the water is gone, the wall stands bare, and the boat lies in the mud" /></td>
</tr>
</table>

A second agent then checked the page. The words were good, the facts were right, and the page ran cleanly forward and backward. But the seaweed looked like strips of paper, the boat slipped out of view on a phone between two steps, and the agent said only at the end that the idea was not quite true. The prompt above has a line for each of these now.

Nobody has made a whole essay with it yet. If you do, [show me](https://github.com/gregce/by-taking-away/issues).

## The changes that are already in it

Some of these rules come from a moment when something wasn't right. This is what happened, and what the prompt says because of it.

| What happened | What the prompt asks for now |
|---|---|
| The first lines compared software with a wall, but the picture showed a cat | The words and the picture fit at every moment |
| I read a line on Microsoft and didn't know what it meant | Every fact has its source, and the answer comes at once |
| Claude wanted to name the Windows that Microsoft started over, and called it Vista. At that time its name was Longhorn | The same: every name is looked up |
| The opening said "There's not much to see", right before a page full of things to see | Three to five choices, and a favorite |
| The second line wasn't how I would say it, so I wrote it myself: "Now it's more like sculpting" | A line that I give is taken as it is |
| The boxes that look like a chat field had their arrow off center | Every control is centered, and somebody looks at it zoomed in |
| The sound was made by code, and it wasn't good | Recordings of real things |
| The page talked about licenses | One line of thanks, and the list behind it |
| My fan was spinning. Other programs were the reason, but a page like this can do it too | The page rests when nothing moves, and so do the test servers |
| The bottoms of a "g" and a "y" showed before their word was carved | Letters appear whole |
| The plain text version of the page flashed before the animation started | Nothing flashes while the page loads |
| The hint to scroll sat too close to my name, and the date was missing | A date below the name, and hints that stay out of the way |
| The picture of the shared link didn't show on X. X itself was down that day, but the tags could be better too | The tags that every site reads, and a new file name for each new picture |
| I asked for a preview, and it started on a sheet of pictures | Plain text in the terminal |

The pictures of the cats came from two more prompts, which went to an image AI. They stand in [How it was made](docs/HOW-IT-WAS-MADE.md#1-the-drawings).

You may use this prompt for anything, also for work that you sell.
