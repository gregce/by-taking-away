// Starts the page: finds the steps in the HTML, follows the scroll and keeps the
// words and the stage in step with it.
import { Stage } from './stage.js'
import { Timeline } from './story/timeline.js'
import { BASE } from './story/base.js'
import { STEPS, NEEDS } from './story/steps.js'
import { labels } from './story/labels.js'
import { Words } from './ui/words.js'
import { Labels } from './ui/labels.js'
import { Turn } from './ui/turn.js'
import { Keys } from './ui/keys.js'
import { Ears } from './ui/ears.js'
import { wallWord, stoneWord } from './engine/view.js'

const calm = matchMedia('(prefers-reduced-motion: reduce)'),
  root = document.documentElement,
  params = new URLSearchParams(location.search)
const sections = STEPS.map((s) => document.getElementById(s.id)),
  blocks = sections.map((s) => s.querySelector('.words')),
  line = new Timeline(STEPS, BASE),
  now = {}
const main = document.querySelector('main'),
  canvas = document.getElementById('stage'),
  small = Math.min(innerWidth, innerHeight) < 600 || navigator.maxTouchPoints > 1
const keys = new Keys(sections, line, calm, () => tiny()),
  words = new Words(sections, (i, u, used) => (used ? keys.next(1) : keys.go(line.place(i, u)))),
  tags = new Labels(document.getElementById('labels')),
  turn = new Turn(canvas, wake)
for (const [i, w] of blocks.entries()) {
  const k = line.read(i + 0.45, {}).year
  w.classList.toggle('dated', k > 0.5)
  w.classList.toggle('word', k > 7)
}
let stage = null,
  goal = 0,
  place = 0,
  last = 0,
  asleep = true,
  size = { w: 0, h: 0 },
  opened = 0

// the height of the window when the bar of a phone's browser is away
const tall = document.getElementById('tall'),
  letters = tall.lastElementChild,
  most = () => Math.max(innerHeight, tall.firstElementChild.offsetHeight)
function measure() {
  const all = tall.offsetHeight,
    w = root.clientWidth,
    h = most(),
    narrow = w < h * 0.85
  main.style.setProperty('--low', `${wallWord(w, h).low.toFixed(1)}px`)
  line.measure(
    sections.map((s, i) => {
      const top = s.offsetTop
      return [top, top + s.offsetHeight - all * (i === sections.length - 1 ? 1 : 0.46)]
    }),
    narrow,
  )
  for (const b of blocks) fit(b, all, narrow)
  const t = blocks[0]
  t.style.setProperty('--foot', `${all - t.offsetTop - t.offsetHeight}px`)
  words.measure(narrow)
  tags.measure()
  letters.was = letters.offsetWidth
  for (const b of blocks) {
    const kids = [...b.children].filter((e) => !e.matches('h1, h2, .alt, .picture')),
      long = b.querySelector('.carved')
    b.rise = (b.offsetHeight - kids[0].offsetTop + h - all) / h
    b.after = long && (b.offsetHeight - long.offsetTop - long.meet + h - all) / h
  }
}
/**
 * Measures, and says whether some words still do not fit, e.g. with very large letters in a
 * low window. Then all words run down the page.
 */
function fits() {
  measure()
  const all = tall.offsetHeight
  return !blocks.some(
    (b) =>
      b.offsetTop + b.offsetHeight > all + 12 ||
      b.offsetTop + [...b.children].find((e) => !e.matches('h1, h2, .alt, .picture')).offsetTop < -12,
  )
}
/**
 * When a window is too low for the words of a step, they get a little smaller. If
 * that is not enough, they start higher.
 */
function fit(b, all, narrow) {
  const dated = !narrow && b.classList.contains('dated'),
    room = all * (narrow ? 0.63 : dated ? 0.692 : 0.92)
  b.style.marginTop = ''
  b.style.removeProperty('--fit')
  for (let f = 0.95; f > 0.59 && b.offsetHeight > room; f -= 0.05) b.style.setProperty('--fit', f.toFixed(2))
  const over = b.offsetHeight - parseFloat(getComputedStyle(b).minHeight)
  if (over > 1 && !dated) b.style.marginTop = `${(-over / (narrow ? 1 : 2)).toFixed(1)}px`
}
function resize() {
  const w = root.clientWidth,
    h = most()
  if (w === size.w && h === size.h) return
  const was = spot
  keys.stop()
  size = { w, h }
  crowded = false
  flat(tiny())
  if (!tiny() && !fits()) {
    crowded = true
    flat(true)
  }
  if (was) {
    scrollTo({ top: back(was), behavior: 'instant' })
    spot = was
    if (!tiny()) place = goal = line.position(scrollY)
  }
  if (root.classList.contains('slow')) letter()
  if (tiny()) return
  if (stage) {
    restart()
    stage.resize(w, h, ratio())
    wake()
  } else raise()
}
/**
 * Where the reader is in the story, and the way back there after the window has
 * changed, e.g. when a phone is turned.
 */
let spot = null
const notes = document.getElementById('notes')
function here() {
  const y = scrollY,
    n = notes.offsetTop
  if (y < 4) return null
  if (y > n - innerHeight / 2) return { notes: (y - n) / notes.offsetHeight }
  if (!root.classList.contains('flat')) return line.find(y)
  let i = 0
  while (i < sections.length - 1 && sections[i + 1].offsetTop < y + innerHeight / 3) i++
  return { i, u: 0.5 }
}
function back(s) {
  return s.notes !== undefined
    ? notes.offsetTop + s.notes * notes.offsetHeight
    : tiny()
      ? sections[s.moving && s.u > 0.5 ? s.i + 1 : s.i].offsetTop
      : line.back(s)
}
let sharp = 1
const ratio = () => Math.min(devicePixelRatio || 1, small ? 1.75 : 2) * sharp

/** The words come and go with the scroll, all at the same place. They are fully clear while they stand still. */
function clear(pos) {
  for (const [i, w] of blocks.entries()) {
    const far = pos < i ? i - pos : Math.max(0, pos - i - 0.5),
      o = Math.max(0, 1 - far / 0.21),
      key = o.toFixed(3)
    if (w.seen === key) continue
    w.seen = key
    // nobody could see where the focus is
    if (o === 0 && !w.classList.contains('off') && w.contains(document.activeElement)) document.activeElement.blur()
    w.style.opacity = key
    w.style.pointerEvents = o < 0.6 ? 'none' : ''
    w.classList.toggle('off', o === 0)
    w.style.transform =
      o < 1 && !calm.matches ? `translateY(${((pos < i ? 1 : -1) * (1 - o) * 1.4).toFixed(2)}rem)` : ''
  }
  // on a narrow window the shade reaches as high as the words
  words.set(pos)
  const i = Math.min(STEPS.length - 1, Math.floor(pos + 0.25)),
    b = blocks[i],
    rise = ((b.after && pos - i > 0.27 ? b.after : b.rise) / 0.72).toFixed(3)
  main.classList.toggle('high', !!STEPS[i].high)
  if (rise !== main.rise) {
    main.rise = rise
    main.style.setProperty('--rise', rise)
  }
}

function tick(ms) {
  if (tiny()) {
    asleep = true
    return
  }
  const took = Math.max(0.001, (ms - last) / 1000 || 0.016),
    dt = Math.min(0.05, took)
  last = ms
  goal = line.position(scrollY)
  const jump = Math.abs(goal - place) > 2.5
  place = calm.matches
    ? Math.floor(goal) + (goal % 1 < 0.5 ? goal % 1 : 0.5)
    : jump
      ? goal - Math.sign(goal - place) * 2.5
      : place + (goal - place) * (1 - Math.exp(-dt * 9))
  if (Math.abs(goal - place) < 0.0004) place = goal
  clear(goal)
  near(goal)
  root.classList.toggle('begun', goal > 0.7)
  const v = line.read(place, now),
    free = !!STEPS[Math.floor(place)].free && place % 1 < 0.6
  if (stage.cutting < 1) {
    opened += dt
    stage.cutting = calm.matches || place > 0.2 ? 1 : Math.min(1, Math.max(0, (opened - 0.7) / 2.6))
  }
  const turning = turn.step(dt, free)
  stage.turned = turn.angle
  canvas.classList.toggle('free', free)
  const busy = stage.show(v, dt)
  stage.draw()
  tags.show(labels(stage.values, stage), stage.camera, size.w, size.h)
  watch(took)
  if (busy || turning || place !== goal || stage.cutting < 1 || motes() || stage.light.pending)
    requestAnimationFrame(tick)
  else asleep = true
}
const motes = () => !calm.matches && !document.hidden && performance.now() - touched < 45000
let touched = performance.now()
function wake() {
  touched = performance.now()
  run()
}
function run() {
  if (asleep && stage?.ready) {
    asleep = false
    last = performance.now()
    requestAnimationFrame(tick)
  }
}

/**
 * Loads what the next few steps need. What did not come is asked for again
 * after 4 seconds, then after 8, and so on.
 */
const asked = {}
function near(pos) {
  for (const [name, first] of Object.entries(NEEDS)) {
    const a = (asked[name] ??= { wait: 4000 })
    if (a.busy || pos <= STEPS.findIndex((s) => s.id === first) - 5) continue
    a.busy = true
    stage.load(name).then((ok) => {
      if (ok) return run()
      setTimeout(() => {
        a.busy = false
        run()
      }, a.wait)
      a.wait *= 2
    })
  }
}

/**
 * If the computer is slow, the shadows trail a little, and then the picture gets a little softer, until the page
 * runs well. When all goes well for some seconds, it gets sharp again. Where a softer picture is no faster it stays
 * sharp, e.g. on a phone that saves its battery and draws only 30 pictures a second.
 */
const pace = {}
function restart() {
  Object.assign(pace, { n: 0, sum: 0, lit: 0, well: 0, fails: 0, rose: false, first: 0, off: false })
  sharp = 1
  if (stage) stage.light.budget = stage.light.stale.length
}
function sharpen(to) {
  sharp = to
  stage.resize(size.w, size.h, ratio())
}
function watch(took) {
  if (document.hidden || pace.off || took > 0.4) return
  pace.sum += took
  if (stage.light.drew) {
    stage.light.drew = false
    pace.lit++
  }
  if (++pace.n < 50) return
  const mean = pace.sum / pace.n,
    l = stage.light,
    n = l.stale.length,
    soft = sharp < 1 || l.budget < n,
    lit = pace.lit > 25
  pace.n = pace.sum = pace.lit = 0
  if (mean < 0.021) {
    if (soft && pace.fails < 2 && ++pace.well > 8) {
      pace.well = 0
      pace.rose = true
      if (sharp < 1) sharpen(sharp > 0.8 ? 1 : sharp / 0.82)
      else l.budget = n
    }
    return
  }
  pace.well = 0
  if (pace.rose) {
    pace.rose = false
    pace.fails++
  }
  if (lit && l.budget > Math.max(2, n / 3)) l.budget = Math.max(2, Math.ceil(l.budget / 1.7))
  else if (sharp < 0.7 && mean > pace.first * 0.93) {
    restart()
    pace.off = true
    sharpen(1)
  } else if (sharp > 0.5) {
    if (sharp === 1) pace.first = mean
    sharpen(Math.max(0.5, sharp * 0.82))
  }
}

/** For the picture tools: go to a step, and make a still picture of it with everything at rest, and always sharp. */
function tools() {
  const index = (id) => (typeof id === 'number' ? id : STEPS.findIndex((s) => s.id === id)),
    jump = (id, u = 0.5) => {
      const i = index(id),
        a = line.from[i],
        b = line.to[i]
      scrollTo({ top: u <= 1 ? a + (b - a) * u : b + ((line.from[i + 1] ?? b) - b) * (u - 1), behavior: 'instant' })
    }
  const still = async (id, u) => {
    root.classList.add('still')
    pace.off = true
    if (sharp < 1) sharpen(1)
    await Promise.all(Object.keys(NEEDS).map((k) => stage.load(k)))
    jump(id, u)
    await new Promise((r) => requestAnimationFrame(r))
    const c = stage.calm
    stage.calm = stage.still = true
    stage.cutting = 1
    goal = place = line.position(scrollY)
    clear(goal)
    for (let k = 0; k < 2; k++) {
      stage.show(line.read(place, now), 0)
      stage.draw()
    }
    tags.show(labels(stage.values, stage), stage.camera, size.w, size.h)
    stage.calm = c
    stage.still = false
    await new Promise((r) => setTimeout(r, 40))
  }
  return { stage, line, STEPS, now, wake, go: jump, still, turn }
}

/**
 * Without WebGL, or when a window is too small for the stage or for the words, the words run down the
 * page, each with a still picture of its moment.
 */
let broken = false,
  crowded = false
const tiny = () => broken || crowded || root.clientWidth < 280 || most() < 320
function flat(on) {
  root.classList.toggle('flat', on)
  if (on) seen()
  if (on && !blocks[0].querySelector('.picture'))
    for (const [i, w] of blocks.entries()) {
      const e = new Image(1000, 800)
      e.className = 'picture'
      e.alt = ''
      e.loading = 'lazy'
      e.src = `${import.meta.env.BASE_URL}stills/${STEPS[i].id}.webp`
      e.onerror = () => e.remove()
      w.prepend(e)
    }
}
/** There can be no stage. From here on the words run down the page, and the reader stays at the same step. */
function plain(why) {
  console.warn(why)
  const was = here()
  broken = true
  flat(true)
  if (was) scrollTo({ top: back(was), behavior: 'instant' })
}

/** The words show, once they stand at their place in their own letters. */
const seen = () => root.classList.remove('early', 'late')
/**
 * When the picture takes long to come, the title and the years stand as plain
 * letters where the picture will have them.
 */
function late() {
  if (!stage?.ready && !tiny()) {
    letter()
    root.classList.add('slow')
  }
}
function letter() {
  const { w, h } = size,
    stone = stoneWord(w, h),
    [l, r, y] = wallWord(w, h).place,
    g = document.createElement('canvas').getContext('2d')
  g.font = "600 100px 'Eczar Variable'"
  // base: from the top of a line to the foot of its letters
  const ink = (t) => g.measureText(t),
    B = ink('B'),
    base = 0.43 + (B.fontBoundingBoxAscent - B.fontBoundingBoxDescent) / 200,
    over = Math.max(ink('Taking').actualBoundingBoxLeft, ink('Away').actualBoundingBoxLeft)
  for (const b of blocks) {
    const e = b.querySelector('h1, h2')
    if (!e) continue
    const t = e.textContent,
      year = /\d/.test(t),
      wide = (r - l) * w * (year ? 1 : 1.18)
    let px,
      x = l * w,
      foot
    if (e.matches('h1')) {
      px = (stone.wide * 100) / (ink('Taking').actualBoundingBoxRight + over)
      x = stone.left + (over * px) / 100
      foot = stone.top + (B.actualBoundingBoxAscent * px) / 100
    } else {
      px = wide * Math.min(100 / ink(t).width, year ? 0.456 : 0.372)
      foot = y * h + 0.154 * wide - (year ? 0 : 0.17 * px)
    }
    for (const [k, v] of [
      ['--size', px],
      ['--x', x],
      ['--y', foot - base * px - b.offsetTop],
    ])
      e.style.setProperty(k, `${v.toFixed(1)}px`)
  }
}

function start() {
  // this script came late, and the words were already running down the page
  if (root.classList.contains('flat')) spot = here()
  resize()
  if (!tiny()) clear(line.position(scrollY))
  addEventListener(
    'scroll',
    () => {
      spot = here()
      root.classList.toggle('reading', !!spot?.notes || scrollY > notes.offsetTop - 70)
      if (!stage?.ready && !tiny()) clear(line.position(scrollY))
      wake()
    },
    { passive: true },
  )
  addEventListener('resize', resize)
  document.fonts?.ready.then(() => {
    size.w = 0
    resize()
    seen()
  })
  setTimeout(seen, 1500)
  setTimeout(late, Math.max(0, 2500 - performance.now()))
  for (const e of ['pointermove', 'keydown', 'touchstart']) addEventListener(e, wake, { passive: true })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && stage?.ready && sharp < 1) {
      restart()
      sharpen(1)
    }
    wake()
  })
  addEventListener('focusin', (e) => {
    if (tiny()) return
    const i = blocks.findIndex((w) => w.contains(e.target))
    if (i >= 0 && (Math.floor(line.position(scrollY)) !== i || blocks[i].classList.contains('off')))
      scrollTo({ top: line.place(i, 0.1), behavior: 'instant' })
  })
  // what the search of the browser found
  document.addEventListener('selectionchange', () => {
    const s = getSelection()
    if (tiny() || !s || s.isCollapsed) return
    const i = blocks.findIndex((w) => w.contains(s.anchorNode) && w.contains(s.focusNode))
    if (i >= 0 && blocks[i].classList.contains('off')) scrollTo({ top: line.place(i, 0.97), behavior: 'instant' })
  })
  // the reader has set the letters larger or wider
  new ResizeObserver(() => {
    if (letters.offsetWidth !== letters.was) {
      size.w = 0
      resize()
    }
  }).observe(letters)
}
/** Builds the stage, once, and shows it. */
let raised = false
async function raise() {
  if (raised) return
  raised = true
  restart()
  try {
    stage = new Stage(canvas, { quality: params.get('q') ?? (small ? 'low' : 'high'), calm: calm.matches })
    await stage.start()
  } catch (e) {
    return plain(e)
  }
  stage.on((what) => {
    if (what === 'land' && !calm.matches) {
      const w = blocks[Math.floor(place)]?.children ?? []
      for (const e of w) {
        e.classList.remove('jump')
        void e.offsetWidth
        e.classList.add('jump')
      }
    }
  })
  canvas.addEventListener('webglcontextrestored', () => {
    stage.light.dirty = true
    wake()
  })
  new Ears(document.getElementById('sound'), stage)
  // after a reload in the middle of the story nothing falls once more
  stage.resize(size.w, size.h, ratio())
  place = goal = line.position(scrollY)
  const c = stage.calm
  stage.calm = c || place > 0.5
  stage.show(line.read(place, now), 0)
  stage.calm = c
  stage.draw()
  root.classList.add('ready')
  seen()
  setTimeout(() => root.classList.remove('slow'), 1000)
  requestAnimationFrame(() => {
    size.w = 0
    resize()
  })
  window.essay = tools()
  asleep = true
  wake()
}
start()
