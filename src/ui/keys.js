// Page Down, Page Up and the space bar go from line to line. With the steps of a whole window that a browser takes by
// itself, many short lines would come and go between 2 presses. A stop is a moment where 1 more thing has been said
// and shown. All other keys stay with the browser.
const pair = (s) => s.trim().split(/\s+/).map(Number),
  END = 0.97

export class Keys {
  /**
   * sections: the steps. line: the timeline. calm.matches: no gliding. off():
   * true while the words run down the page.
   */
  constructor(sections, line, calm, off) {
    Object.assign(this, { line, calm, off, run: null })
    this.stops = sections.map((s, i) =>
      i
        ? s.dataset.stops
          ? pair(s.dataset.stops)
          : [...[...s.querySelectorAll('[data-on]')].map((e) => Number(e.dataset.on) - 0.02), END]
        : [0],
    )
    addEventListener('keydown', (e) => this.press(e))
    for (const what of ['wheel', 'touchstart', 'pointerdown'])
      addEventListener(
        what,
        (e) => {
          // a touchpad sends its last small pushes for a second longer
          if (what !== 'wheel' || Math.abs(e.deltaY) > 4) this.stop()
        },
        { passive: true },
      )
  }
  stop() {
    this.run = null
  }
  press(e) {
    const space = e.key === ' ',
      way = e.key === 'PageDown' || (space && !e.shiftKey) ? 1 : e.key === 'PageUp' || space ? -1 : 0
    if (!way) {
      if (/^(Arrow|Home|End)/.test(e.key)) this.stop()
      return
    }
    if (
      this.off() ||
      e.defaultPrevented ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      (space && e.target.closest?.('button, a, summary, input'))
    )
      return
    if ((e.repeat && this.run) || this.next(way) || this.run) e.preventDefault()
  }
  /** Goes to the next stop, or with -1 to the last one. Returns false in the notes, where there are none. */
  next(way) {
    const y = this.run ? this.run.to : scrollY,
      all = this.stops.flatMap((s, i) => s.map((u) => this.line.place(i, u))),
      last = all[all.length - 1]
    const to =
      way > 0 ? all.find((p) => p > y + 2) : y > last + innerHeight ? undefined : all.filter((p) => p < y - 2).pop()
    if (to === undefined) return false
    this.go(to)
    return true
  }
  /**
   * Glides to a scroll place, slowly enough to see what happens on the way. A second press goes on with the speed
   * of the first one. Whatever else the reader does ends it.
   */
  go(to) {
    if (this.calm.matches) return scrollTo({ top: to, behavior: 'instant' })
    const from = scrollY,
      way = to - from,
      far = Math.abs(way),
      long = 1000 * Math.min(2.2, 0.35 + far / innerHeight / 1.1),
      push = Math.max(-3 * far, Math.min(3 * far, (this.run?.speed ?? 0) * long)),
      run = (this.run = { to, speed: 0 })
    let first = null,
      set = from,
      was = 0
    const frame = (ms) => {
      if (this.run !== run) return
      if (Math.abs(scrollY - set) > 6) return this.stop()
      first ??= ms
      const t = Math.min(1, (ms - first) / long),
        at = from + way * t * t * (3 - 2 * t) + push * t * (1 - t) ** 2
      if (ms > was && was) run.speed = (at - set) / (ms - was)
      was = ms
      set = at
      scrollTo({ top: set, behavior: 'instant' })
      if (t < 1) requestAnimationFrame(frame)
      else this.stop()
    }
    requestAnimationFrame(frame)
  }
}
