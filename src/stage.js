// The stage: the room, the block, the cat, the props and the camera. show(values)
// makes the picture that the values describe.
import * as THREE from 'three'
import { Light } from './engine/light.js'
import { Room } from './engine/room.js'
import { Stone, lettering } from './engine/stone.js'
import { Fall } from './engine/fall.js'
import { loadPack, toGeometry } from './engine/assets.js'
import { marbleMaterial } from './engine/marble.js'
import { depthMaterial } from './engine/materials.js'
import { frame, wallWord } from './engine/view.js'
import { setDay } from './engine/day.js'
import { CLOCKS } from './story/base.js'

const modules = import.meta.glob('./props/*.js'),
  RAD = Math.PI / 180,
  focus = new THREE.Vector3(),
  spot = new THREE.Vector3(),
  way = new THREE.Quaternion(),
  clamp = (v) => Math.min(1, Math.max(0, v))
/** Where the heaps of messages lie: on the floor, in front of the table. */
export const FLOOR = { x: 0.15, y: -0.42, z: 1.75, size: 1.25 }

/**
 * The second of a fall that is shown. It runs in real time to the rest that the story asks for, so no stone
 * ever hangs in the air. When it is far behind it runs faster: `rush` says how many seconds it may be
 * behind. On the way back, and without a rush, it runs much faster still, so the stone is whole again
 * before the words of an earlier step come. `own` says how far each stone is on its own way. No stone flies
 * much faster than it fell, so in a hurry they all fly at once and not one heap after the other. `haste`
 * goes to 1 then, and they are a little smaller in the air. Both keep the picture from flashing when a
 * reader rushes through. tools/flash.mjs measures that.
 */
class Playhead {
  constructor() {
    this.t = 0
    this.own = null
    this.flying = false
    this.speed = this.haste = 0
  }
  /** At once at a second, with every stone where it belongs. */
  jump(t, fall) {
    if (this.t === t && !this.flying) return
    this.t = t
    this.flying = false
    this.speed = this.haste = 0
    if (fall) this.own = fall.own(t, this.own ?? undefined)
  }
  step(goal, dt, calm, fall, rush) {
    if (goal === this.t && !this.flying) {
      this.speed = 0
      return false
    }
    if (calm) {
      this.jump(goal, fall)
      return true
    }
    const { starts, fps } = fall,
      d = goal - this.t,
      far = Math.abs(d),
      hurry = d < 0 || !rush,
      pace = hurry ? Math.max(12, far / 0.35) : Math.max(1, far / rush) + Math.max(0, far - 9) / 0.35,
      next = far <= pace * dt ? goal : this.t + Math.sign(d) * pace * dt
    this.own ??= new Float32Array(starts.length)
    this.flying = false
    this.speed = pace
    this.back = d < 0
    this.haste = pace > 5 ? Math.min(1, this.haste + dt * 8) : Math.max(0, this.haste - dt * 4)
    for (let i = 0; i < starts.length; i++) {
      const all = (starts[i][1] - 1) / fps,
        want = Math.min(all, Math.max(0, next - starts[i][0])),
        left = want - this.own[i],
        most = dt * (hurry ? Math.max(4, all / 0.7) : Math.max(2, all / 1.2))
      if (Math.abs(left) > most) {
        this.own[i] += Math.sign(left) * most
        this.flying = true
      } else this.own[i] = want
    }
    // the last moment waits until every stone is there
    this.t = next === goal && this.flying ? goal - Math.sign(d) * 0.001 : next
    return true
  }
}

/** The things that nobody asked for leave in this order. The messages in index.html are written for it. */
const LEAVE = ['sign', 'umbrella', 'door', 'leg', 'tail', 'hat'],
  ALMOST = 'leg'

export class Stage {
  constructor(canvas, { quality = 'high', calm = false } = {}) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      preserveDrawingBuffer: !!window.keepPicture,
    })
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    this.renderer.setClearColor(0x1d1c1a)
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(24, 1, 0.1, 40)
    this.light = new Light(quality)
    this.quality = quality
    this.calm = calm
    this.props = {}
    this.waiting = {}
    this.clock = 0
    this.heads = { sit: new Playhead(), lie: new Playhead() }
    this.runs = {}
    this.listeners = []
    this.spin = new THREE.Group()
    this.scene.add(this.spin)
    this.shake = 0
    this.cutting = 0
  }
  /** What the first screen needs. */
  async start() {
    const [room] = await Promise.all([
      Room.make(this.light),
      this.stone('sit'),
      document.fonts?.load("600 100px 'Eczar Variable'").catch(() => {}),
    ])
    this.room = room
    this.scene.add(room)
    this.titles = [
      lettering(['By', 'Taking', 'Away'], { y: 0.8, wide: 0.335 }),
      lettering(['per forza', 'di levare'], { y: 0.78, wide: 0.345, gap: 0.92 }),
    ]
    await this.prepare(this.scene)
    this.ready = true
  }
  /** Lets the graphics chip get a new thing ready before it is shown, so the page never has to wait for it. */
  prepare(o) {
    return Promise.race([
      this.renderer.compileAsync(o, this.camera, this.scene),
      new Promise((ok) => setTimeout(ok, 8000)),
    ]).catch(() => {})
  }
  figure(mesh, uniforms) {
    const g = toGeometry(mesh),
      m = new THREE.Mesh(g, marbleMaterial(this.light, g, uniforms))
    m.frustumCulled = false
    m.userData.depth = depthMaterial(g)
    this.light.add(m)
    return m
  }
  async stone(name) {
    const [p, f] = await Promise.all([loadPack(`${name}-stone`), loadPack(`${name}-fall`)]),
      s = new Stone(this.light, p, toGeometry(p.meshes.pieces))
    s.fall = new Fall(s, f)
    this.light.add(s)
    this.scene.add(s)
    ;(this.stones ??= {})[name] = s
    return s
  }
  /** Loads a prop or the second cat when the story gets near it. Asking twice is free. */
  load(name) {
    return (this.waiting[name] ??= (async () => {
      if (name === 'room') await this.room.furnish()
      else if (name === 'cat') {
        const cat = this.figure((await loadPack('sit')).meshes[this.quality === 'high' ? 'high' : 'low'])
        cat.visible = false
        this.spin.add(cat)
        await this.prepare(cat)
        this.cat = cat
      } else if (name === 'lie') {
        const [c] = await Promise.all([loadPack('lie'), this.stone('lie')])
        this.lying = this.figure(c.meshes[this.quality === 'high' ? 'high' : 'low'])
        this.lying.visible = false
        this.stones.lie.visible = false
        this.spin.add(this.lying)
      } else {
        const { default: Prop } = await modules[`./props/${name}.js`](),
          p = await Prop.make({
            light: this.light,
            renderer: this.renderer,
            camera: this.camera,
            room: this.room,
            scene: this.scene,
          })
        const low = name === 'heaps' || name === 'fronts'
        if (low) {
          p.group.position.set(FLOOR.x, FLOOR.y, FLOOR.z)
          p.group.scale.setScalar(FLOOR.size)
        }
        p.group.visible = false
        ;(p.rides === false || low ? this.scene : this.spin).add(p.group)
        await this.prepare(p.group)
        this.props[name] = p
      }
      return name
    })().catch((e) => {
      delete this.waiting[name]
      console.warn(name, e)
    }))
  }
  resize(width, height, ratio) {
    this.yearPlace = wallWord(width, height).place
    this.width = width
    this.height = height
    this.wide = width > height * 0.85
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
  }

  /** Runs a value by the clock to where the story wants it, 0 or 1, and says where it is now. */
  run(key, goal, dt, seconds = CLOCKS[key] ?? 1) {
    const now = this.runs[key] ?? goal
    goal = clamp(goal)
    if (now === goal) return (this.runs[key] = goal)
    if (this.calm) return (this.runs[key] = goal)
    this.busy = true
    const d = goal - now,
      step = ((d > 0 ? 1 : 1.7) * dt) / seconds
    return (this.runs[key] = Math.abs(d) <= step ? goal : now + Math.sign(d) * step)
  }

  /** Shows the values. Returns true while something still moves by itself. */
  show(v, dt) {
    const { light, room, stones, props, heads } = this,
      sit = stones.sit,
      fall = sit.fall,
      rests = fall.rests
    this.clock += dt
    this.busy = false
    const B = props.bricks,
      R = {}
    // on the way back to a heap that has already gone, the bricks that stand lift off. They don't fall
    if (v.bricksFall > 0.5 && v.away > 0.99 && B?.end && !this.runs.bricksFall) this.lifting = true
    if (v.bricksFall < 0.5 || !B?.end) this.lifting = false
    if (!B?.end) this.runs.bricksFall = Math.round(v.bricksFall) // with no brick there, nothing has to fall
    // nobody sees them now, and on the way back they lie there
    if (v.swept >= 1) this.runs.heaps = Math.round(v.heaps)
    if (v.hollow < 0.5) this.runs.mend = Math.round(v.mend) // the same for the hole in the back
    // where the story shows no block, none can be on its way
    const bare = v.stone < 0.5
    if (bare) {
      heads.lie.jump(0, stones.lie?.fall)
      this.runs.tip = 0
    }
    // what isn't done when the reader goes on is done fast
    for (const k in CLOCKS)
      R[k] =
        k === 'bricksFall' && this.lifting
          ? 0
          : this.run(
              k,
              k === 'tip' ? this.tips(v) : Math.round(v[k]),
              k === 'heaps' && (v.hurry > 0.5 || v.heaps < 0.5) ? dt * 7 : k === 'mend' && v.swept > 0 ? dt * 3 : dt,
            )
    if (this.lifting || (!bare && R.tip !== Math.round(v.tip))) this.busy = true
    // 1. The room, the day and the camera. A heavy landing shakes the camera a little.
    setDay(v.day, light, room, v.dark, v.moon)
    room.dust = v.dust
    if (R.land === 1 && this.landed === false) {
      this.shake = 1
      this.tell('land')
    }
    this.landed = R.land === 1
    const spun = v.table + (this.turned ?? 0)
    if (this.shake > 0.001 && !this.calm) {
      this.shake *= Math.exp(-dt * 5.5)
      this.busy = true
    } else this.shake = 0
    const jolt = this.shake * Math.sin(this.clock * 46) * 0.012
    frame(this.camera, this.width, this.height, jolt ? { ...v, y: v.y + jolt } : v)
    this.wall(v.year, dt)
    room.year(this.word.k, this.word.on, this.camera, this.yearPlace)
    this.spin.rotation.y = spun * RAD
    room.top.rotation.y = spun * RAD
    if (this.spun !== spun) {
      this.spun = spun
      light.dirty = true
    }
    // 2. The first block. fall counts rests, so 2 means: everything up to the second pause has come off.
    const quick = v.quick > 0.5,
      lie = R.tip >= 1 && (v.lie > 0.5 || heads.lie.t > 0),
      goal = R.tip > 0 ? 0 : rests[Math.max(0, Math.min(rests.length - 1, Math.round(v.fall)))],
      was = heads.sit.t
    if (bare && !quick) {
      heads.sit.jump(goal, fall)
      this.runs.gone = 1
    }
    this.busy = heads.sit.step(goal, dt, this.calm, fall, quick ? 0 : 2.4) || this.busy
    const t = heads.sit.t
    if (!lie) this.listen(fall, was, t)
    // on the way back through "Undo" the block comes apart by the clock, and then its stones are swept away. Where
    // nobody sees them they lie already
    const gone = quick ? this.run('gone', bare && t >= rests[5] ? 1 : 0, dt, 0.7) : v.sweep,
      late = quick && bare && gone < 1
    const word = v.title < 0 ? 1 : 0,
      cut = Math.abs(v.title)
    sit.letters(cut > 0.001 ? this.titles[word] : null, Math.min(cut, word ? 1 : this.cutting))
    this.see(sit, (!bare || late) && !lie && R.land > 0)
    if (sit.visible) {
      fall.set(heads.sit, gone)
      sit.table = spun
      this.tip(sit, R.tip)
    }
    const hollow = v.hollow > 0.5 && !!props.back
    if (this.cat) {
      this.see(this.cat, v.cat > 0.5 && v.wear <= 0 && !hollow && !lie && (!sit.visible || t > 0))
      this.finish(this.cat, v)
    }
    if (props.extras) this.order ??= LEAVE.map((k) => props.extras.meta.extras.findIndex((e) => e.key === k))
    // 3. The second block, with the lying cat.
    if (this.lying) {
      const f = stones.lie.fall,
        goal2 = lie ? f.rests[Math.max(0, Math.min(f.rests.length - 1, Math.round(v.lieFall)))] : 0,
        was2 = heads.lie.t
      this.busy = heads.lie.step(goal2, dt, this.calm || !this.met, f, 0.6) || this.busy
      this.met = true
      if (lie) this.listen(f, was2, heads.lie.t)
      this.see(stones.lie, lie)
      this.see(this.lying, lie && heads.lie.t > 0)
      if (lie) {
        f.set(heads.lie, v.sweep)
        stones.lie.table = spun
        this.finish(this.lying, v)
      }
    }
    // 4. The props.
    const T = {
        ...v,
        ...R,
        clock: this.clock,
        fallTime: lie ? heads.lie.t : t,
        haste: lie ? heads.lie.speed : heads.sit.speed,
      },
      knock = this.knocks(v, dt)
    const P = {
      bricks: v.built + v.small + v.ghosts + v.ghostPick > 0 || !!props.bricks?.moving || props.bricks?.end > 0,
      ghost: v.ghost > 0,
      parts: v.outline + v.brick + R.paw + R.head + R.whole > 0,
      chalk: v.plan + v.planLying + v.days > 0 && v.erase < 1,
      wear: v.wear > 0,
      extras: R.extras > 0,
      back: hollow,
      heaps: R.heaps > 0 && v.swept < 1,
      fronts: R.fronts > 0,
      dust: true,
    }
    const say = {
      bricks: () => {
        const fall = 0.75 * R.bricksFall + 0.25 * Math.min(v.away, R.bricksFall)
        return {
          ...T,
          ...(this.lifting && { built: 0, small: 0 }),
          fall,
          dt: v.dark > 0.9 || fall >= 1 ? 0 : this.lifting ? dt * 2.5 : dt,
          calm: this.calm,
        }
      },
      ghost: () => ({ ...T, amount: v.ghost }),
      parts: () => ({ ...T, over: v.stone > 0.5 ? 1 : 0 }),
      chalk: () => ({ ...T, lying: v.planLying }),
      wear: () => T,
      heaps: () => ({ heaps: R.heaps, swept: v.swept }),
      extras: () => ({ extras: 1, grow: R.extras, off: knock, finish: v.finish }),
      fronts: () => ({ fronts: R.fronts, about: R.about }),
      back: () => ({ hollow: 1, mend: R.mend, finish: 1, props: v.sticks }),
      dust: () => ({ ...T, fall: T.fallTime, amount: v.grains, cat: lie ? 'lie' : 'sit' }),
    }
    for (const k in P)
      if (props[k]) {
        const on = P[k]
        this.see(props[k].group, on)
        if (on) {
          if (props[k].set(say[k]()) === true) this.busy = true
        }
      }
    if (props.extras && P.extras) this.only(props.extras, v.only > 0.5)
    if (props.bricks?.landed && P.bricks) this.tell('brick', props.bricks.landed)
    if (props.ghost && P.ghost) {
      props.ghost.group.rotation.copy(sit.rotation)
      props.ghost.group.position.copy(sit.position)
    }
    if (v.fronts + R.fronts > 0 || (v.swept < 1 && v.heaps + R.heaps > 0))
      light.aim(focus.set(FLOOR.x * 0.6, FLOOR.y + 0.35, FLOOR.z * 0.55), 2.0)
    else light.aim(focus.set(0.1, 0.24, 0.1), 1.62)
    if (this.listeners.length && dt > 0) this.murmur(v, R, dt)
    this.values = T
    return this.busy
  }
  /**
   * Where the block that tips over has to go. It waits until its own stone is closed, and
   * on the way back until the lying one is.
   */
  tips(v) {
    const { sit, lie } = this.heads
    return v.stone < 0.5 || sit.t > 0 ? 0 : lie.t > 0 ? 1 : Math.round(v.tip)
  }
  /**
   * The sounds of everything that is not a stone which breaks off: the rasp and the chalk while they move, and each
   * thing when it touches down. `picture` comes last, once for every picture.
   */
  murmur(v, R, dt) {
    const w = this.before ?? v,
      r = this.beforeR ?? R,
      { bricks, fronts } = this.props,
      more = (k) => Math.max(0, v[k] - w[k]),
      past = (k, at) => r[k] < at && R[k] >= at,
      between = (list, a, b) => list.reduce((n, t) => n + (t > a && t <= b), 0)
    const pace = (this.pace ??= {}),
      slow = (key, goal, speed) => {
        const now = pace[key] ?? 0
        pace[key] = now + (Math.min(1, goal) - now) * Math.min(1, dt * speed)
        return pace[key] < 0.02 ? 0 : pace[key]
      }
    this.tell(
      'rub',
      slow(
        'rub',
        (Math.abs(v.front - w.front) * 1.2 +
          Math.abs(v.wear - w.wear) * 2.4 +
          (R.mend > 0.84 ? Math.abs(R.mend - r.mend) * 3 : 0)) /
          dt,
        9,
      ),
    )
    this.tell('draw', slow('draw', ((more('plan') + more('planLying') + more('outline')) * 2.5) / dt, 16))
    this.tell('wipe', slow('wipe', (more('erase') * 1.6) / dt, 9))
    const days = Math.floor(v.days) - Math.floor(w.days)
    if (days > 0) this.tell('stroke', days)
    if (v.title < 0 && v.title < w.title) this.tell('letters', w.title - v.title)
    if (R.bricksFall > r.bricksFall && bricks && !this.lifting) {
      const big = bricks.wasBig,
        n = between(bricks.downs(big), 0.75 * r.bricksFall, 0.75 * R.bricksFall)
      if (r.bricksFall === 0) this.tell('collapse', { big })
      if (n) this.tell('tumble', { n, big })
    }
    if (r.pull === 0 && R.pull > 0) this.tell('pull')
    if (past('pull', 0.86)) this.tell('put', { x: 0.3, size: 0.1 })
    if (past('brick', 0.72)) this.tell('put', { x: 0.25, size: 0.15 })
    if (past('paw', 0.72) || (w.carry > 0.06 && v.carry <= 0.06 && R.paw > 0.9))
      this.tell('put', { x: v.carry > 0.5 ? 0.4 : 0.1, size: 0.4 })
    if (past('head', 0.72)) this.tell('put', { x: 0.1, size: 0.6, on: 'stone' })
    if (past('whole', 0.6)) this.tell('put', { x: 0.1, size: 1, on: 'stone' })
    if (R.fronts > r.fronts && fronts) {
      const n = between(fronts.downs, r.fronts, R.fronts)
      if (n) this.tell('cat', n)
    }
    if (past('mend', 0.07)) this.tell('sticks')
    this.tell('pour', R.heaps > r.heaps ? 1 : 0)
    if (R.tip >= 0.86 && r.tip < 0.86) this.tell('land')
    this.before = { ...v }
    this.beforeR = { ...R }
    this.tell('picture', v)
  }
  /** In 2025 nobody has asked for more than a cat, and only the fifth leg comes along. */
  only(p, on) {
    if (on) {
      const n = p.now.length,
        one = this.order[LEAVE.indexOf(ALMOST)]
      p.places.forEach((m, i) => (i < n ? i : p.meta.parts[i - n].of) !== one && m.makeScale(0, 0, 0))
    } else if (this.alone) p.now.fill(null)
    if (this.alone !== on) {
      this.alone = on
      this.light.dirty = true
    }
  }
  /** The word on the wall. The wall heals first, and then the next word is cut. */
  wall(k, dt) {
    const w = (this.word ??= { k, on: k ? 1 : 0 })
    if (this.calm) {
      w.k = k
      w.on = k ? 1 : 0
      return
    }
    if (w.k !== k) {
      w.on -= dt / 0.16
      this.busy = true
      if (w.on <= 0) {
        w.k = k
        w.on = 0
        if (k) this.tell('word')
      }
    } else if (k && w.on < 1) {
      w.on = Math.min(1, w.on + dt / 0.8)
      this.busy = true
    }
  }
  /**
   * How far each of the things that nobody asked for has fallen. Each one takes its own time. While they fade away
   * none of them flies back, and where nobody sees them they are at once where the story wants them.
   */
  knocks(v, dt) {
    const p = this.props.extras
    if (!p) return []
    const s = p.falls(),
      none = !this.runs.extras,
      fading = v.extras < 0.5
    return s.map((seconds, i) => {
      const at = this.order?.indexOf(i) ?? i,
        want = v.knock > at + 0.5 ? 1 : 0,
        was = this.runs[`off${i}`] ?? want,
        now = none ? (this.runs[`off${i}`] = want) : fading && want < was ? was : this.run(`off${i}`, want, dt, seconds)
      if (now > was && this.listeners.length) {
        const x = p.spots()[i].lies.x
        if (was === 0) this.tell('knock', { x })
        for (const [t, force] of p.knocks()[i])
          if (t > was * seconds && t <= now * seconds) this.tell('bump', { x, force })
      }
      return now
    })
  }
  /**
   * Tips the closed block over its right edge onto its side, slowly past the balance and
   * then fast, with a small knock at the end.
   */
  tip(stone, v) {
    if (this.tipped === v) return
    this.tipped = v
    const a =
        v < 0.55
          ? 0.5 * (v / 0.55) ** 2 * 0.62
          : v < 0.86
            ? 0.31 + 0.69 * ((v - 0.55) / 0.31) ** 1.8
            : 1 - 0.035 * Math.sin(((v - 0.86) / 0.14) * Math.PI) * (1 - (v - 0.86) / 0.14),
      r = (a * Math.PI) / 2,
      half = 0.39
    stone.rotation.z = -r
    stone.position.set(half - half * Math.cos(r) - 1.04 * v ** 1.4, half * Math.sin(r), 0)
    this.light.dirty = true
  }
  see(o, on) {
    if (o.visible !== on) {
      o.visible = on
      this.light.dirty = true
    }
  }
  /**
   * finish: 0 = the point of the chisel, 1 = polished. front: 0 to 1, how far the polish has come down from the
   * face to the back; the rest waits at the tooth chisel.
   */
  finish(cat, v) {
    const u = cat.material.uniforms
    u.uFinish.value = v.finish * 3
    const on = v.front > 0 && v.front < 1
    u.uFront.value.set(0, on ? 0.55 : 0, on ? 0.83 : 0, 1.15 - 1.75 * v.front)
    u.uFinishBehind.value = 1.2
  }

  /** Tells the page when a stone breaks off or lands, for the sound. */
  on(listener) {
    this.listeners.push(listener)
  }
  tell(what, more) {
    for (const l of this.listeners) l(what, more)
  }
  listen(fall, from, to) {
    if (!this.listeners.length || to <= from || to - from > 0.5) return
    for (let i = 0; i < fall.starts.length; i++) {
      const [t0, n] = fall.starts[i],
        end = t0 + (n - 1) / fall.fps,
        off = t0 > from && t0 <= to,
        rest = end > from && end <= to
      if (!off && !rest) continue
      const [, x, y, , volume, size] = fall.stone.info[i]
      if (off) this.tell('hit', { x, y, volume, size })
      if (rest) {
        fall.sample(i, end, spot, way)
        this.tell('settle', { x: spot.x, y: spot.y, volume, size })
      }
    }
  }
  draw() {
    this.light.uniforms.uTime.value = this.clock % 1
    this.scene.updateMatrixWorld()
    this.light.render(this.renderer, this.still)
    this.renderer.render(this.scene, this.camera)
  }
}
