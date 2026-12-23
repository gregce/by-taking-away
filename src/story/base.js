// Everything that the stage can show, and its value before the story starts.
export const BASE = {
  // the camera: from where, at what, how much must fit, and whether a tall block
  // must stay below the word in the wall
  turn: 14,
  lift: 9,
  x: 0,
  y: 0.5,
  z: 0,
  wide: 1.95,
  tall: 1.75,
  roof: 0,
  // the room. day: 0 = gray morning, 1 = gold, 1.2 = blue dusk. moon: 1 = in the dark the moon shines on the wall.
  // year: 0 = none, else an index of YEARS that is cut into the wall
  day: 0.02,
  dark: 0,
  moon: 0,
  dust: 0.1,
  year: 0,
  // the raw block, the title in its face, has it landed, which rest of the fall is next, the rubble swept away, the
  // turn of the table in degrees. quick: 1 = the fall runs fast both ways, and the clock sweeps its rubble away
  stone: 1,
  title: 1,
  land: 1,
  fall: 0,
  sweep: 0,
  quick: 0,
  table: 0,
  // the marble cat inside it, how far its surface is worked, and the second stone with the lying cat
  cat: 1,
  finish: 1,
  front: 0,
  tip: 0,
  lie: 0,
  lieFall: 0,
  // the clay bricks. away: the fallen ones go
  built: 0,
  small: 0,
  smallAt: 0,
  ghosts: 0,
  ghostPick: 0,
  bricksFall: 0,
  away: 0,
  pull: 0,
  // the idea inside the stone. sharp: 0 = a cloud, 1 = a cat
  ghost: 0,
  sharp: 0,
  // stones to scale. carry: 1 = the paws still lie beside the cat
  outline: 0,
  brick: 0,
  paw: 0,
  carry: 0,
  head: 0,
  headOver: 0,
  whole: 0,
  // chalk on the wall. tally: how much bigger the strokes of the days are
  plan: 0,
  planLying: 0,
  days: 0,
  tally: 1,
  erase: 0,
  // the things that nobody asked for. knock: how many of them are knocked off. only: 1 = just the fifth leg is there
  extras: 0,
  knock: 0,
  only: 0,
  // sticks: 0 = the ones that fell out of the back are gone. hurry: 1 = the last chips of the heaps land at once,
  // because the reader goes on. swept: 1 = the heaps are gone
  hollow: 0,
  mend: 0,
  sticks: 1,
  fronts: 0,
  about: 0,
  heaps: 0,
  hurry: 0,
  swept: 0,
  wear: 0,
  grains: 1,
  beam: 0.8,
}
/**
 * These run by the clock once the scroll has set them off, so nothing hangs in the air when
 * the reader stops. Seconds for the way there.
 */
export const CLOCKS = {
  land: 0.5,
  bricksFall: 3,
  pull: 1,
  fronts: 2,
  about: 2.2,
  brick: 1.3,
  paw: 1.5,
  head: 1.6,
  whole: 1.4,
  extras: 1.6,
  heaps: 3.6,
  mend: 4,
  tip: 1.9,
}
