// The sound of the studio. Every sound is a recording of a real thing, e.g. a chisel on
// stone. Who recorded what stands in licences.txt.
// They lie together in 1 file, which tools/sounds.py writes. It is only fetched when somebody turns the sound on.
const mix = (a, b, t) => a + (b - a) * t,
  clamp = (v) => Math.min(1, Math.max(0, v)),
  VOICES = 24,
  EDGE = 0.06

export class Sound {
  constructor() {
    this.context = null
    this.playing = false
    this.voices = []
    this.heard = {}
    this.want = {}
    this.beds = {}
  }

  /**
   * Call it from a click or a key, because a browser allows no sound before that. Says false
   * when it was turned off again in the meantime.
   */
  async on() {
    this.context ??= new (window.AudioContext ?? window.webkitAudioContext)({ latencyHint: 'interactive' })
    const c = this.context
    this.playing = true
    if (c.state !== 'running') c.resume()
    await this.load()
    if (!this.playing) return false
    this.glide(this.out.gain, 1, 0.15)
    return true
  }
  async off() {
    if (!this.playing) return
    this.playing = false
    if (this.out) this.glide(this.out.gain, 0, 0.08)
    await new Promise((ok) => setTimeout(ok, 450))
    if (!this.playing) await this.context.suspend()
  }

  /** Fetches the recordings and unpacks them, once. When that fails, the next call tries again. */
  load() {
    return (this.loading ??= this.read().catch((e) => {
      this.loading = null
      throw e
    }))
  }
  async read() {
    const c = this.context,
      res = await fetch(`${import.meta.env.BASE_URL}assets/sound.bin`)
    if (!res.ok) throw new Error(`The sound did not load (${res.status})`)
    const file = await res.arrayBuffer(),
      long = new DataView(file).getUint32(0, true),
      list = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, long))),
      open = ([at, bytes]) => c.decodeAudioData(file.slice(4 + long + at, 4 + long + at + bytes))
    const takes = {},
      beds = {},
      answer = open(list.answer)
    await Promise.all([
      ...Object.entries(list.takes).map(async ([name, all]) => {
        takes[name] = await Promise.all(
          all.map(async (one) => {
            const buffer = await open(one)
            return { buffer, loud: one[2], from: this.start(buffer), peak: one[3] ?? 0 }
          }),
        )
      }),
      ...Object.entries(list.beds).map(async ([name, one]) => {
        beds[name] = { buffer: this.round(await open(one), one[3]), loud: one[2], air: !!one[4] }
      }),
    ])
    this.takes = takes
    this.build(beds, await answer)
  }
  /** Where the blow starts. Every browser leaves another short silence in front of an MP3. */
  start(b) {
    const d = b.getChannelData(0)
    let top = 0,
      i = 0
    for (const v of d) top = Math.max(top, Math.abs(v))
    while (i < d.length && Math.abs(d[i]) < top * 0.03) i++
    return Math.max(0, i / b.sampleRate - 0.003)
  }
  /** Lets the end of a long recording run into its start, so that it can go round for ever. */
  round(b, over) {
    const skip = Math.round(EDGE * b.sampleRate),
      o = Math.round(over * b.sampleRate),
      n = b.length - 2 * skip - o,
      out = this.context.createBuffer(b.numberOfChannels, n, b.sampleRate)
    for (let k = 0; k < b.numberOfChannels; k++) {
      const from = b.getChannelData(k).subarray(skip),
        to = out.getChannelData(k)
      to.set(from.subarray(0, n))
      for (let i = 0; i < o; i++) {
        const u = i / o
        to[i] = from[i] * Math.sqrt(u) + from[n + i] * Math.sqrt(1 - u)
      }
    }
    return out
  }

  /** All sounds stand in the same room, and only a very loud moment is held back a little. */
  build(beds, answer) {
    const c = this.context,
      gain = (v, to) => {
        const g = c.createGain()
        g.gain.value = v
        if (to) g.connect(to)
        return g
      }
    this.out = gain(0, c.destination)
    const cap = c.createDynamicsCompressor()
    cap.threshold.value = -9
    cap.knee.value = 6
    cap.ratio.value = 14
    cap.attack.value = 0.002
    cap.release.value = 0.18
    const trim = gain(10 ** (-CAP / 20), this.out)
    cap.connect(trim)
    this.bus = gain(1, cap)
    const walls = c.createConvolver()
    walls.buffer = answer
    walls.connect(gain(ROOM, this.bus))
    this.send = gain(1, walls)
    for (const [name, { buffer, loud, air }] of Object.entries(beds)) {
      const s = c.createBufferSource(),
        g = gain(0, air ? this.out : this.bus)
      if (!air) g.connect(this.send)
      s.buffer = buffer
      s.loop = true
      s.connect(g)
      s.start(0, Math.random() * buffer.duration * 0.5)
      this.beds[name] = { gain: g.gain, loud }
      if (this.want[name]) g.gain.setTargetAtTime(this.want[name] * loud, c.currentTime, 0.4)
    }
  }
  glide(param, to, slow, at = this.context.currentTime) {
    param.cancelScheduledValues(at)
    param.setTargetAtTime(to, at, slow)
  }

  /**
   * Plays 1 take of a sound, and never the same take twice in a row. `loud` and `dull` go from 0 to 1, `pan` from
   * -1 (left) to 1 (right), and with a `pitch` below 1 the thing is bigger. `at` is a second of the context. With
   * `peak` the loudest moment comes that many seconds later.
   */
  play(name, { loud = 1, pitch = 1, pan = 0, dull = 0, at = 0, peak = 0 } = {}) {
    const takes = this.takes?.[name]
    if (!this.playing || !takes || loud < 0.01) return
    const c = this.context,
      heard = (this.heard[name] ??= []),
      fresh = takes.filter((x) => !heard.includes(x)),
      take = fresh[Math.floor(Math.random() * fresh.length)]
    heard.push(take)
    if (heard.length > takes.length / 2) heard.shift()
    const t = Math.max(at + (peak ? Math.max(0, peak - take.peak / pitch) : 0), c.currentTime),
      level = loud * take.loud
    this.voices = this.voices.filter((v) => v.end > t)
    if (this.voices.length >= VOICES) {
      const low = this.voices.reduce((a, b) => (a.level < b.level ? a : b))
      if (low.level >= level) return
      this.glide(low.gain.gain, 0, 0.012, t)
      low.source.stop(t + 0.08)
      this.voices.splice(this.voices.indexOf(low), 1)
    }
    const source = c.createBufferSource(),
      gain = c.createGain(),
      side = c.createStereoPanner()
    source.buffer = take.buffer
    source.playbackRate.value = pitch * mix(0.965, 1.035, Math.random())
    gain.gain.value = level * mix(0.84, 1.12, Math.random())
    side.pan.value = Math.min(1, Math.max(-1, pan)) * 0.65
    let from = source
    if (dull > 0.02) {
      const f = c.createBiquadFilter()
      f.type = 'lowpass'
      f.Q.value = 0.4
      f.frequency.value = 16000 * 0.12 ** clamp(dull)
      source.connect(f)
      from = f
    }
    from.connect(gain).connect(side)
    side.connect(this.bus)
    side.connect(this.send)
    source.start(t, take.from)
    source.onended = () => side.disconnect()
    this.voices.push({ source, gain, level, end: t + (take.buffer.duration - take.from) / source.playbackRate.value })
  }
  /**
   * Lets a long sound, e.g. the chalk, be heard as loud as `amount` says, from 0 to 1. `slow` is how slowly it
   * follows, in seconds. Call it as often as you like.
   */
  bed(name, amount, slow = 0.05, at) {
    amount = clamp(amount)
    const was = this.want[name] ?? 0
    if (amount === was || (amount > 0 && Math.abs(amount - was) < 0.01)) return
    this.want[name] = amount
    const b = this.beds[name]
    if (b) this.glide(b.gain, amount * b.loud, slow, at)
  }
}
/** What the browser adds to everything behind its own limiter, in dB. It follows from the numbers in build(). */
const CAP = 3.9
/** How much the room answers. */
const ROOM = 0.9
