// Everything that happens in the words while they stand still: lines that come, messages that type themselves, a
// text that is carved.
// Each thing depends only on how far the reader has come in its step (0 to 1), so it runs both ways.
const clamp = (v) => Math.min(1, Math.max(0, v)),
  pair = (s) => s.trim().split(/\s+/).map(Number)
const ARROW = '<svg viewBox="-22 -22 44 44" aria-hidden="true"><path d="M0 8.1V-7.3M-6.9-.7 0-7.6 6.9-.7"/></svg>'

/** A line that is typed letter by letter. The whole text is always in the page for a screen reader. */
class Typed {
  constructor(el) {
    this.el = el
    this.text = el.textContent.trim()
    const plan = el.dataset.type ?? el.parentElement.dataset.type ?? ''
    this.hit = Number(el.dataset.hit ?? 9)
    this.plan = plan.includes(':')
      ? plan
          .trim()
          .split(/\s+/)
          .map((p) => p.split(':').map(Number))
      : plan
        ? [
            [pair(plan)[0], 0],
            [pair(plan)[1], this.text.length],
          ]
        : [[0, 0]]
    el.innerHTML =
      '<span class="said-text"></span><span class="done" aria-hidden="true"></span><i class="caret"></i><span class="rest" aria-hidden="true"></span>'
    ;[this.full, this.done, , this.rest] = el.children
    this.full.textContent = this.rest.textContent = this.text
    this.at = -1
  }
  set(u, here) {
    const p = this.plan
    let k = 0
    while (k < p.length - 1 && u >= p[k + 1][0]) k++
    const [a, n] = p[k],
      [b, m] = p[Math.min(p.length - 1, k + 1)],
      c = Math.min(this.text.length, Math.round(u < p[0][0] ? 0 : b > a ? n + (m - n) * clamp((u - a) / (b - a)) : n))
    if (c !== this.at) {
      this.at = c
      this.done.textContent = this.text.slice(0, c)
      this.rest.textContent = this.text.slice(c)
    }
    const l = this.el.classList
    l.toggle('begun', c > 0)
    l.toggle('writing', here && u >= p[0][0] - 0.02 && u < Math.min(1, this.hit))
    l.toggle('sent', u >= this.hit)
  }
}

/**
 * The last box. What is typed there is taken away again, and then the box stays empty. It runs
 * by the clock, once each time the box comes.
 */
class Wish {
  constructor(el) {
    this.el = el
    this.wish = el.dataset.wish
    this.from = Number(el.parentElement.dataset.on)
    el.innerHTML = '<span class="done"></span><i class="caret"></i>'
    this.done = el.firstElementChild
  }
  set(u, here) {
    const on = here && u >= this.from
    if (on === this.on) return
    this.on = on
    this.el.classList.toggle('writing', on)
    clearTimeout(this.timer)
    this.done.textContent = ''
    if (on && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.timer = setTimeout(() => this.type(1), 1200)
  }
  type(n) {
    const c = this.done.textContent.length + n,
      end = c === (n > 0 ? this.wish.length : 0)
    this.done.textContent = this.wish.slice(0, c)
    if (!end || n > 0) this.timer = setTimeout(() => this.type(end ? -1 : n), end ? 1800 : n > 0 ? 150 : 120)
  }
}

/** A long text of which only a few words stay. The others fall, and those that stay come together. */
class Carved {
  constructor(el) {
    this.el = el
    this.cut = Number(el.dataset.cut)
    this.on = null
    const keep = el.querySelector('b').textContent.trim().split(/\s+/),
      [before, , after] = [...el.childNodes].map((n) => n.textContent)
    let k = 0
    const word = (w, stay) => {
      const s = document.createElement('span')
      s.textContent = w
      s.className = stay ? 'stay' : 'chip'
      if (!stay) {
        const r = ((k * 7919 + 13) % 101) / 101,
          q = ((k * 104729 + 5) % 97) / 97
        const wait = (k * 0.009 + r * 0.55).toFixed(2)
        s.style.cssText = `--turn: ${(r - 0.5) * 150}deg; --side: ${(q - 0.5) * 7}rem; --wait: ${wait}s`
        k++
      }
      return s
    }
    // 1 text for a screen reader, and many words for the eye
    const full = document.createElement('span'),
      all = document.createElement('span')
    full.className = 'said-text'
    full.textContent = el.textContent
    all.className = 'all'
    all.setAttribute('aria-hidden', 'true')
    el.textContent = ''
    el.append(full, all)
    for (const w of before.trim().split(/\s+/)) all.append(word(w), ' ')
    const kept = document.createElement('span')
    kept.className = 'kept'
    this.stay = keep.map((w) => {
      const s = word(w, true)
      kept.append(s, ' ')
      return s
    })
    all.append(kept, ' ')
    for (const w of after.trim().split(/\s+/)) all.append(word(w), ' ')
  }
  /**
   * Where the words that stay will meet, larger: at the start of the text, and on a
   * narrow window at its end, below the picture.
   */
  measure(low) {
    const css = getComputedStyle(this.el),
      big = parseFloat(css.getPropertyValue('--big')) || 1.7,
      size = parseFloat(css.fontSize),
      top = low ? this.el.offsetHeight - size * big * 1.5 : size * 0.3
    let x = 0
    this.el.meet = top
    for (const s of this.stay) {
      s.style.setProperty('--dx', `${x - s.offsetLeft}px`)
      s.style.setProperty('--dy', `${top - s.offsetTop}px`)
      x += s.offsetWidth * big + size * 0.3 * big
    }
  }
  set(u) {
    const on = u >= this.cut
    if (on !== this.on) {
      this.on = on
      this.el.classList.toggle('cut', on)
    }
  }
}

/** 19 checks that can only say yes. A tap on them draws them again. */
class Ticks {
  constructor(el, n = 19) {
    this.el = el
    this.plan = pair(el.dataset.draw)
    const rnd = (k) => ((k * 7919 + 31) % 101) / 101 - 0.5
    const tick = (k) => {
      const from = `${3.6 + rnd(k)} ${12.6 + rnd(k + 3) * 2}`,
        low = `${9 + rnd(k + 5)} ${19 + rnd(k + 7)}`,
        to = `${20.4 + rnd(k + 11) * 2} ${4.4 + rnd(k + 13) * 3}`
      return `<svg style="--k: ${k}" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M${from} L${low} L${to}"/></svg>`
    }
    el.innerHTML = Array.from({ length: n }, (_, k) => tick(k)).join('')
    this.marks = [...el.children]
    el.addEventListener('click', (e) => {
      if (e.detail) el.blur()
      const one = e.target.closest('svg') ?? this.marks[Math.floor(Math.random() * n)]
      one.classList.remove('again')
      void one.getBoundingClientRect()
      one.classList.add('again')
    })
  }
  set(u) {
    const [a, b] = this.plan,
      n = Math.round(clamp((u - a) / (b - a)) * this.marks.length)
    if (n !== this.n) {
      this.n = n
      this.marks.forEach((m, i) => m.classList.toggle('drawn', i < n))
    }
  }
}

export class Words {
  /**
   * go(i, u, used) scrolls to a place in step i. used: the reader is there already, so a
   * button that was pressed before means: go on.
   */
  constructor(sections, go) {
    this.steps = sections.map((s, i) => {
      const all = (q) => [...s.querySelectorAll(q)],
        parts = [
          ...all('.typed').map((e) => (e.dataset.wish ? new Wish(e) : new Typed(e))),
          ...all('.carved').map((e) => new Carved(e)),
          ...all('.ticks').map((e) => new Ticks(e)),
        ]
      for (const e of all('.ask button')) e.innerHTML = ARROW
      for (const e of all('[data-go]')) {
        const at = Number(e.dataset.go),
          b = e.matches('button') ? e : e.querySelector('button')
        b.addEventListener('click', (e) => {
          if (e.detail) b.blur()
          go(i, at, this.steps[i].u > at - 0.01)
        })
      }
      return {
        parts,
        on: all('[data-on]').map((e) => [e, Number(e.dataset.on)]),
        send: all('[data-send]').map((e) => [e, Number(e.dataset.send)]),
        gone: all('[data-gone]').map((e) => [e, Number(e.dataset.gone)]),
        u: -1,
      }
    })
  }
  measure(low) {
    for (const s of this.steps) for (const p of s.parts) p.measure?.(low)
  }
  set(pos) {
    for (const [i, s] of this.steps.entries()) {
      const u = clamp((pos - i) * 2),
        here = pos > i - 0.3 && pos < i + 0.8
      if (u === s.u && here === s.here) continue
      s.u = u
      s.here = here
      for (const p of s.parts) p.set(u, here)
      for (const [e, at] of s.on) e.classList.toggle('on', u >= at)
      for (const [e, at] of s.send) e.classList.toggle('sent', u >= at)
      for (const [e, at] of s.gone) e.classList.toggle('gone', u >= at)
    }
  }
}
