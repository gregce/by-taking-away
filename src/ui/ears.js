// The sound button, and what is heard when. The sound is off until somebody asks for it.
import { Sound } from '../sound.js'
const clamp = (v) => Math.min(1, Math.max(0, v)),
  mix = (a, b, t) => a + (b - a) * t,
  luck = (a, b) => mix(a, b, Math.random()),
  size = (volume) => (volume > 0.004 ? 'large' : volume > 0.0005 ? 'middle' : 'small'),
  LOW = -0.15
const LOUD = { small: 0.4, middle: 0.7, large: 1 }

export class Ears {
  constructor(button, stage) {
    this.sound = new Sound()
    this.on = false
    this.button = button
    this.last = {}
    this.off = []
    this.down = []
    this.rain = 0
    this.then = 0
    this.blows = 5
    stage.on((what, m) => this.on && this.hear(what, m))
    button.hidden = false
    button.addEventListener('click', (e) => {
      if (e.detail) button.blur()
      this.turn(!this.on)
    })
    document.addEventListener('visibilitychange', () => {
      if (this.on) document.hidden ? this.sound.off() : this.sound.on().catch(() => {})
    })
  }
  /** When the recordings do not come, the button goes back to off, and the next press tries again. */
  async turn(on) {
    this.on = on
    this.button.setAttribute('aria-pressed', on)
    if (!on) return this.sound.off()
    try {
      if (await this.sound.on()) this.taps(3, 0.27, 0.1, 0.6)
    } catch (e) {
      console.warn(e)
      this.on = false
      this.button.setAttribute('aria-pressed', false)
      this.sound.off()
    }
  }
  /** A few light blows of the chisel, never quite even. */
  taps(n, gap, pan, loud, t = this.now()) {
    for (let k = 0; k < n; k++)
      this.sound.play('chisel', {
        loud: loud * luck(0.6, 1),
        pan,
        pitch: 1.04,
        dull: 0.12,
        at: t + 0.02 + gap * (k + luck(-0.14, 0.14)),
      })
  }
  now() {
    return this.sound.context?.currentTime ?? 0
  }
  /** A sculptor strikes evenly a few times, and then looks. This is how long until the next blow. */
  beat() {
    if (--this.blows > 0) return luck(0.22, 0.27)
    this.blows = Math.round(luck(4, 7))
    return luck(0.42, 0.65)
  }
  /**
   * Whether it is time for another sound of this kind. So 50 bricks in a second
   * stay bricks, and do not turn into noise.
   */
  due(what, gap, t) {
    if (t - (this.last[what] ?? -9) < gap) return false
    this.last[what] = t
    return true
  }

  hear(what, m, t = this.now()) {
    const s = this.sound,
      play = (name, o) => s.play(name, { at: t, ...o })
    if (what === 'hit')
      this.off.push(m) // a stone breaks off
    else if (what === 'settle')
      this.down.push(m) // it comes to rest, on the table or on the floor
    else if (what === 'picture') {
      this.stones(t)
      this.air(m, t)
    } else if (what === 'land')
      play('block', { pan: 0.1 }) // the big block
    // a word is cut into the wall
    else if (what === 'word') this.taps(5, 0.2, innerWidth > innerHeight ? -0.45 : -0.2, 0.42, t)
    // Italian words are cut into the block
    else if (what === 'letters') {
      this.cut = (this.cut ?? 0) + m
      if (this.cut > 0.03 && this.due('tap', luck(0.19, 0.27), t)) {
        this.cut = 0
        play('chisel', { loud: luck(0.3, 0.55), pan: 0.15, dull: 0.1 })
      }
    } else if (what === 'draw') s.bed('chalk', m, 0.03, t)
    else if (what === 'wipe') s.bed('rub', m * 0.35, 0.06, t)
    // a day is ticked off
    else if (what === 'stroke') {
      if (this.due('stroke', luck(0.2, 0.25), t))
        play('stroke', { loud: luck(0.5, 1), pan: 0.1, pitch: luck(0.95, 1.08) })
    } else if (what === 'brick') {
      if (this.due('brick', luck(0.12, 0.24), t))
        play('brick', { loud: luck(0.35, 0.9), pan: luck(-0.05, 0.35), pitch: luck(0.94, 1.08) })
    } else if (what === 'pull') play('slide', { pan: 0.2 })
    else if (what === 'collapse')
      play('collapse', { loud: m.big ? 1 : 0.55, pitch: m.big ? 0.96 : 1.1, pan: 0.1, peak: m.big ? 1.45 : 1.3 })
    else if (what === 'tumble') {
      if (this.due('tumble', luck(0.05, 0.13), t))
        play('brick', { loud: Math.min(1, 0.5 + m.n * 0.06), pan: luck(-0.3, 0.5), pitch: luck(0.8, 1), dull: 0.15 })
    } else if (what === 'put') {
      play(m.on === 'stone' ? 'floor middle' : 'table middle', {
        loud: mix(0.3, 0.6, m.size),
        pan: m.x,
        pitch: mix(1.15, 0.82, m.size),
        dull: 0.3,
      })
      if (m.on === 'stone') play('table middle', { loud: 0.4 * m.size, pan: m.x, pitch: 0.8, dull: 0.3 })
    }
    // a thing that nobody asked for breaks off, and bumps onto the table
    else if (what === 'knock') {
      play('chisel', { loud: 0.8, pan: m.x })
      play('crack', { loud: 0.6, pan: m.x })
    } else if (what === 'bump')
      play('table middle', { loud: clamp(0.25 + m.force / 4), pan: m.x, pitch: mix(1.1, 0.9, clamp(m.force / 3)) })
    else if (what === 'cat') {
      if (this.due('cat', luck(0.08, 0.16), t))
        play('floor middle', { loud: luck(0.25, 0.5), pan: luck(-0.4, 0.6), pitch: luck(1, 1.15), dull: 0.2 })
    } else if (what === 'sticks') play('sticks', { pan: 0.1 })
    else if (what === 'pour') this.pour = m
    else if (what === 'rub') s.bed('rub', m, 0.06, t)
  }
  /**
   * Of all the stones that break off or come down in 1 picture, only the biggest are heard
   * one by one. The small ones are a trickle.
   */
  stones(t) {
    const { off, down } = this,
      play = (name, o) => this.sound.play(name, { at: t, ...o }),
      most = (list) => list.reduce((a, b) => (b.volume > a.volume ? b : a)),
      dt = Math.min(0.1, Math.max(0, t - this.then))
    this.then = t
    this.off = []
    this.down = []
    // A big piece is always heard, but when many of them come at once, 1 has to speak for the others.
    const heard = (kind, k) =>
        k === 'large' && this.due(kind + k, luck(0.3, 0.45), t) ? k : k === 'large' ? 'middle' : k,
      soon = (kind, k) => k === 'large' || this.due(kind, k === 'middle' ? luck(0.13, 0.24) : luck(0.18, 0.34), t)
    if (off.length) {
      const m = most(off),
        k = heard('crack', size(m.volume))
      if (t - (this.last.tap ?? -9) > (this.next ?? 0)) {
        this.last.tap = t
        this.next = this.beat()
        play('chisel', { loud: LOUD[k] * luck(0.7, 1), pan: m.x })
      }
      if (soon('crack', k))
        play(k === 'large' ? 'crack large' : 'crack', {
          loud: LOUD[k],
          pan: m.x,
          pitch: k === 'small' ? 1.25 : 1,
          at: t + 0.004,
        })
    }
    for (const kind of ['table', 'floor']) {
      const list = down.filter((m) => m.y < LOW === (kind === 'floor'))
      if (!list.length) continue
      const m = most(list),
        k = heard(kind, size(m.volume))
      if (soon(kind, k))
        play(`${kind} ${k}`, {
          loud: clamp(LOUD[k] * mix(0.6, 1.1, clamp(m.size * 1.3))),
          pan: m.x,
          pitch: mix(1.1, 0.92, clamp(m.size * 1.3)),
          dull: kind === 'floor' ? 0.15 : 0,
        })
    }
    this.rain = this.rain * Math.exp(-dt / 0.35) + off.length + down.length
    this.sound.bed('trickle', Math.max(this.pour ?? 0, this.rain > 4 ? this.rain / 60 : 0), 0.07, t)
  }
  /** Birds in the morning, crickets at night, and always the quiet of the room. */
  air(v, t) {
    const night = clamp(clamp(v.moon) * v.dark + clamp((v.day - 1) / 0.12) * 0.8),
      morning = (1 - night) * (1 - v.dark) * clamp(1.15 - v.day * 3)
    this.sound.bed('room', 1, 1, t)
    this.sound.bed('night', night, 0.8, t)
    this.sound.bed('day', morning, 1.4, t)
  }
}
