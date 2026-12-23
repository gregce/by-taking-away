// The light of 1 day, from a gray morning (0) over noon (.45) to the last gold
// (1) and the blue dusk after it (1.2).
import { Color } from 'three'
const c = (h, g) => new Color(h).multiplyScalar(g),
  DAY = [
    [0, c('#e4e9ee', 1.6), c('#a8b1ba', 0.58), c('#7f7a72', 0.3), 1.04, 1.45, 0.24],
    [0.25, c('#f3f2ee', 2.05), c('#aeb4b9', 0.62), c('#8a8278', 0.32), 1.02, 1.75, 0.38],
    [0.5, c('#fff6ea', 2.45), c('#b2b5b7', 0.62), c('#928779', 0.34), 1.0, 1.3, 0.46],
    [0.75, c('#ffe9cc', 2.6), c('#a9abaf', 0.58), c('#958470', 0.34), 1.0, 0.9, 0.54],
    [0.9, c('#ffd8a8', 2.7), c('#9b9da5', 0.54), c('#957a60', 0.35), 1.0, 0.6, 0.6],
    [1, c('#ffc890', 2.75), c('#90939d', 0.5), c('#94704f', 0.36), 1.0, 0.4, 0.64],
    [1.1, c('#d9a7a0', 1.05), c('#7d8aa6', 0.46), c('#5d5560', 0.26), 1.0, 0.2, 0.16],
    [1.2, c('#7f97bd', 0.62), c('#64789c', 0.42), c('#3c4152', 0.2), 1.0, 0.2, 0.03],
  ]
const mix = (a, b, t) => a + (b - a) * t
// so weak that nothing on the table can be seen, but its window on the wall can
const MOON = c('#a9bfe6', 0.006),
  GLOW = 60,
  light_ = (c) => c.r * 0.3 + c.g * 0.55 + c.b * 0.15
/**
 * dark: 1 = the light is out. moon: 0 to 1 = then the moon comes out and shines through the
 * window, and from 1 on it wanders over the wall.
 */
export function setDay(day, light, room, dark = 0, moon = 0) {
  let k = 0
  while (k < DAY.length - 2 && day > DAY[k + 1][0]) k++
  const a = DAY[k],
    b = DAY[k + 1],
    t = Math.min(1, Math.max(0, (day - a[0]) / (b[0] - a[0]))),
    u = light.uniforms,
    w = room.wall.material.uniforms
  const out = Math.min(1, dark),
    left = (1 - out) ** 1.6,
    night = Math.min(1, moon) * out,
    own = moon > 0 ? left : 1
  u.uSun.value.copy(a[1]).lerp(b[1], t).multiplyScalar(own)
  u.uSky.value.copy(a[2]).lerp(b[2], t).multiplyScalar(own)
  u.uBounce.value.copy(a[3]).lerp(b[3], t).multiplyScalar(own)
  u.uExposure.value = mix(a[4], b[4], t) * (moon > 0 ? 1 : left)
  let x = mix(a[5], b[5], t),
    y = 1.62 - Math.max(0, day - 0.4) * 0.55,
    gain = mix(a[6], b[6], t)
  if (night > 0) {
    const pane = light_(u.uSun.value) * gain * (1 - night) + light_(MOON) * GLOW * night,
      go = out > 0.999 ? 1 : night
    u.uSun.value.lerp(MOON, night)
    gain = pane / Math.max(1e-6, light_(u.uSun.value))
    x = mix(x, -0.42 + 0.9 * Math.max(0, moon - 1), go)
    y = mix(y, 1.36, go)
  }
  w.uPatch.value.x = x
  w.uPatch.value.y = y
  w.uPatchGain.value = gain
  w.uPatchSoft.value = 0.16 - 0.08 * Math.min(1, day)
}
