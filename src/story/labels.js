// The small words that stand beside things in the picture.
import { Vector3 } from 'three'
import { FLOOR } from '../stage.js'
const at = (x, y, z) => new Vector3(x, y, z),
  soft = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }

/**
 * What each stone stands for: the time that a person needs for the longest job
 * that AI got right about half the time.
 */
// the last number says how much of the thing is there when its words come
const STONES = [
  ['brick', 'a 40-second job', at(0.72, 0.05, 0.14)],
  ['paw', 'a 4-minute job', at(0.16, 0.07, 0.3), 0.45],
  ['head', 'a 40-minute job', at(0.17, 0.84, 0.06), 0.45],
  ['whole', 'a 6-hour job', at(0.25, 0.4, 0), 0.35],
]
const YEAR = { brick: 3, paw: 4, head: 5, whole: 6 } // the word on the wall that each stone belongs to
// where the paws lie before they are put in
const PAW = at(0.52, 0.15, 0.44),
  WORK = 'if a person did it'
// all these words stand at 1 place, so the reader sees the time grow. On a phone it is beside the head
const WALL = at(0.6, 0.56, 0),
  HIGH = at(0.31, 0.93, 0)
// the same when the camera is close to a small stone
const WALL_NEAR = at(0.6, 0.38, 0.1),
  HIGH_NEAR = at(0.36, 0.46, 0.1)

export function labels(v, stage) {
  const list = [],
    phone = !stage.wide
  // The stones. Only the newest one says how big a job it stands for.
  const last = STONES.filter(([key]) => v[key] > 0.5 && (v.outline > 0.4 || key === 'whole') && v.stone < 0.5).pop()
  if (last) {
    // so a time never stands beside the wrong year
    const [key, long, place, after = 0.75] = last,
      way = v.carry * v.carry * (3 - 2 * v.carry),
      { k, on } = stage.word,
      mine = k === YEAR[key] ? on : 0
    list.push({
      id: 'time',
      html: `<b>${long}</b>${WORK}`,
      at: key === 'paw' && v.carry > 0 ? place.clone().lerp(PAW, way) : place,
      text: (phone ? HIGH : WALL).clone().lerp(phone ? HIGH_NEAR : WALL_NEAR, 1 - soft(0.86, 1.55, v.tall)),
      on: soft(after, after + 0.25, v[key]) * (1 - v.dark) * mine,
      line: phone && key === 'whole' ? 0 : phone && key === 'paw' ? way : 1,
    })
  }
  if (v.stone > 0.5 && v.outline > 0.02)
    list.push({
      id: 'block',
      html: `<b>about a week’s work</b>${WORK}`,
      at: at(phone ? 0.27 : 0.02, phone ? 1.375 : 1.335, 0),
      on: soft(0.3, 0.9, v.outline) * (1 - v.dark),
    })
  // The heaps of messages.
  if (v.heaps > 0.3 && stage.props.heaps) {
    const on = soft(0.5, 0.7, v.heaps) * soft(17, 21.5, v.lift)
    for (const { name, count, at: top } of stage.props.heaps.heapTops())
      list.push({
        id: name,
        big: true,
        html: `<b>${count.toLocaleString('en-US')}</b>${name === 'look' ? 'just looking' : 'everything else'}`,
        at: top.multiplyScalar(FLOOR.size).add(at(FLOOR.x, FLOOR.y + 0.05, FLOOR.z)),
        on,
      })
  }
  return list
}
