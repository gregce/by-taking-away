// Small words that stand beside things in the picture, each with a thin line to its thing. They are real text, so
// everybody can read them at any size.
import { Vector3 } from 'three'
const p = new Vector3(),
  NS = 'http://www.w3.org/2000/svg'

export class Labels {
  constructor(parent) {
    this.box = document.createElement('div')
    this.box.className = 'labels'
    this.box.setAttribute('aria-hidden', 'true')
    this.lines = document.createElementNS(NS, 'svg')
    this.box.append(this.lines)
    parent.append(this.box)
    this.items = new Map()
  }
  /**
   * list: [{ id, html, at, text, on, line, big }]. `at` is the thing in the world. With `text`, another place
   * in the world, the words begin there and a line runs to the thing; without it they stand above the
   * thing. `line` says how strong that line is. What is not in the list goes away.
   */
  show(list, camera, width, height) {
    const seen = new Set(),
      rows = [],
      to = (v) => {
        p.copy(v).project(camera)
        return [(p.x * 0.5 + 0.5) * width, (0.5 - p.y * 0.5) * height]
      }
    for (const { id, html, at, text, on = 1, line = 1, big = false } of list) {
      let e = this.items.get(id)
      if (!e) {
        e = document.createElement('div')
        e.className = `label${big ? ' big' : ''}`
        this.box.append(e)
        this.items.set(id, e)
        e.shown = ''
        if (text) {
          e.line = document.createElementNS(NS, 'path')
          this.lines.append(e.line)
        }
      }
      if (e.text !== html) {
        e.innerHTML = html
        e.text = html
        e.wide = 0
      }
      seen.add(id)
      if (!e.wide) {
        e.style.visibility = 'hidden'
        e.wide = e.offsetWidth
        e.tall = e.offsetHeight
      }
      const [tx, ty] = to(at)
      let [x, y] = text ? to(text) : [tx, ty]
      if (text) y -= e.tall / 2
      else {
        x -= e.wide / 2
        y -= e.tall
      }
      const rim = Math.max(14, width * 0.02)
      x = Math.min(width - e.wide - rim, Math.max(rim, x))
      y = Math.min(height - e.tall - 10, Math.max(12, y))
      rows.push({ e, x, y, tx, ty, on, line, big, rim })
    }
    // 2 big words side by side never touch. In a small window they stand further apart than their things.
    const [a, b] = rows.filter((r) => r.big).sort((p, q) => p.x - q.x),
      close = b ? a.x + a.e.wide + 18 - b.x : 0
    if (close > 0) {
      a.x = Math.max(a.rim, a.x - close / 2)
      b.x = Math.min(width - b.e.wide - b.rim, a.x + a.e.wide + 18)
      a.x = Math.max(a.rim, b.x - a.e.wide - 18)
    }
    // the left one lies on top, and its shade ends where the words of the right one begin
    if (b) a.e.style.setProperty('--gap', `${Math.round(b.x - a.x - a.e.wide)}px`)
    for (const { e, x, y, tx, ty, on, line } of rows) {
      const say = `${on.toFixed(2)} ${line.toFixed(2)} ${x.toFixed(1)} ${y.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`
      if (say === e.shown) continue
      e.shown = say
      e.style.opacity = on
      e.style.visibility = on > 0.01 ? 'visible' : 'hidden'
      e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
      if (e.line) {
        const lx = Math.min(x + e.wide + 6, Math.max(x - 9, tx)),
          ly = Math.min(y + e.tall + 5, Math.max(y + 4, ty)),
          far = Math.hypot(lx - tx, ly - ty)
        e.line.setAttribute('d', far > 26 ? `M${lx.toFixed(1)} ${ly.toFixed(1)}L${tx.toFixed(1)} ${ty.toFixed(1)}` : '')
        e.line.style.opacity = on * line * 0.8
      }
    }
    for (const [id, e] of this.items)
      if (!seen.has(id) && e.shown) {
        e.shown = ''
        e.style.visibility = 'hidden'
        e.style.opacity = 0
        if (e.line) e.line.style.opacity = 0
      }
  }
  /** After a change of the window or the letters every label is measured again. */
  measure() {
    for (const e of this.items.values()) e.wide = 0
  }
}
