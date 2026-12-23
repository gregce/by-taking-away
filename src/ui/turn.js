// Lets the reader turn the table: drag sideways, or use the left and right arrow keys. Up
// and down stays with the page's own scroll.
export class Turn {
  constructor(area, wake) {
    this.angle = 0
    this.speed = 0
    this.on = false
    this.held = false
    let x = 0,
      t = 0
    area.addEventListener('pointerdown', (e) => {
      if (!this.on || e.button) return
      this.held = true
      x = e.clientX
      t = e.timeStamp
      this.speed = 0
      area.setPointerCapture?.(e.pointerId)
      area.classList.add('held')
    })
    area.addEventListener('pointermove', (e) => {
      if (!this.held) return
      const d = (e.clientX - x) * 0.42,
        dt = Math.max(8, e.timeStamp - t)
      x = e.clientX
      t = e.timeStamp
      this.angle += d
      this.speed = this.speed * 0.6 + (d / dt) * 1000 * 0.4
      this.used = true
      wake()
    })
    const end = () => {
      this.held = false
      area.classList.remove('held')
      wake()
    }
    area.addEventListener('pointerup', end)
    area.addEventListener('pointercancel', end)
    addEventListener('keydown', (e) => {
      if (!this.on || e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.preventDefault()
      this.speed = Math.max(-150, Math.min(150, this.speed + (e.key === 'ArrowLeft' ? -75 : 75)))
      this.used = true
      wake()
    })
  }
  /**
   * Called for every picture. Away from the steps that allow it, the table comes back to
   * its place. Returns true while it moves.
   */
  step(dt, on) {
    this.on = on
    if (this.held) return true
    if (on) {
      this.angle += this.speed * dt
      this.speed *= Math.exp(-dt * 2.6)
      if (Math.abs(this.speed) < 0.5) this.speed = 0
      return this.speed !== 0
    }
    this.speed = 0
    if (!this.angle) return false
    this.angle = ((((this.angle + 180) % 360) + 360) % 360) - 180
    this.angle *= Math.exp(-dt * 4)
    if (Math.abs(this.angle) < 0.05) this.angle = 0
    return this.angle !== 0
  }
}
