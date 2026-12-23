// The camera. A step says what must be in the picture, and this finds the place to stand for any window, from a
// phone to a wall.
import * as THREE from 'three'
const eye = new THREE.Vector3(),
  RAD = Math.PI / 180

/**
 * Where the picture is free of words, as shares of the window: x, y, w, h. `roof` (0 to 1) keeps a tall thing below
 * the word in the wall of a narrow window, and in a low window it leaves room for the words above that thing.
 */
export function freeSpace(width, height, roof = 0) {
  const a = width / height,
    up = roof * Math.max(0, 74 / height - 0.112)
  // a phone: words below
  const below = roof * Math.max(0.09, 96 / height - 0.02)
  if (a < 0.85) return { x: 0, y: 0.02 + below, w: 1, h: 0.6 - below }
  if (a < 1.25) return { x: 0.3, y: up, w: 0.7, h: 0.92 - up } // a tablet or a square window
  return {
    x: Math.min(0.44, 0.36 + (a - 1.25) * 0.12),
    y: up,
    w: 1 - Math.min(0.44, 0.36 + (a - 1.25) * 0.12),
    h: 1 - up,
  }
}

/**
 * Where a word stands in the wall: its left edge, its right edge and its middle as shares of the
 * window, and `low`, the pixel where its letters end.
 */
export function wallWord(width, height) {
  const narrow = width < height * 0.85,
    left = narrow ? 0.055 : Math.max(0.06, 0.5 - (0.95 * height) / width) - 0.004,
    wide = narrow ? 0.345 : Math.min(0.3, (0.54 * height) / width),
    y = narrow ? 0.085 : Math.min(0.285, 0.364 - 64 / height)
  return { place: [left, left + wide, y], low: y * height + wide * width * 0.235 }
}

/**
 * Where the letters of the title stand on the stone at the start, in pixels: the left edge of the T, the top of the
 * B, and how wide "Taking" is. Measured in 9 windows, and right to about 5 pixels.
 */
export function stoneWord(width, height) {
  const f = freeSpace(width, height),
    k = Math.min((f.h * height) / 0.84, (f.w * width) / 0.95),
    d = height / (2 * Math.tan(12 * RAD) * k),
    size = (k * d) / (d - 0.38)
  return {
    left: (f.x + f.w / 2) * width - 0.389 * size,
    top: (f.y + f.h / 2) * height - 0.272 * size,
    wide: 0.625 * size,
  }
}

/**
 * v: turn (degrees to the right), lift (degrees above), x y z (what to look at), wide
 * and tall (how much of the world must fit).
 */
export function frame(cam, width, height, v) {
  const f = freeSpace(width, height, v.roof),
    T = Math.tan((cam.fov * RAD) / 2),
    aspect = width / height,
    d = Math.max(v.tall / (2 * T * f.h), v.wide / (2 * T * aspect * f.w)),
    a = v.turn * RAD,
    e = v.lift * RAD
  eye.set(v.x + Math.sin(a) * Math.cos(e) * d, v.y + Math.sin(e) * d, v.z + Math.cos(a) * Math.cos(e) * d)
  cam.position.copy(eye)
  cam.lookAt(v.x, v.y, v.z)
  cam.aspect = aspect
  const cx = f.x + f.w / 2,
    cy = f.y + f.h / 2
  cam.setViewOffset(width, height, (0.5 - cx) * width, (0.5 - cy) * height, width, height)
  cam.near = Math.max(0.05, d * 0.04)
  cam.far = d + 14
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld(true)
}
