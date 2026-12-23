// Tide Moat's sounds: a crunch for the spade, filtered noise for the surf, a
// thud when part of the castle slumps, and a steel pan down the beach.
import { UI, cuePlayer, newBest, noise, setSound, unlock } from '../../../arcade/lib/mixer.js'
export { setSound, unlock }

const good = [
  { notes: [523, 659, 0, 784, 0, 880, [784, 1047]], wave: 'sine', len: 0.18, gap: 0.1, vol: 0.029, hold: 3 },
  { notes: [1046, 1318, 0, 1568, 0, 1760, 2094], wave: 'sine', len: 0.09, gap: 0.1, vol: 0.012, hold: 3 },
  { notes: [131, 0, 0, 196, 0, 0, 131], wave: 'triangle', len: 0.14, gap: 0.1, vol: 0.029, hold: 3 },
]
const cues = {
  ...UI,
  go: { notes: [523, 784], wave: 'sine', len: 0.12, vol: 0.04, hold: 1.8 },
  pause: { notes: [659, 784, 988], wave: 'triangle', len: 0.09, vol: 0.045, hold: 1.6 },
  slump: [
    { notes: [150, 110], wave: 'square', len: 0.08, vol: 0.041, to: 0.8 },
    (at) => noise({ len: 0.22, vol: 0.14, type: 'lowpass', freq: 600, to: 120, at }),
  ],
  // Water thumping a wall, water coming over it, and a tower going down.
  thump: [{ notes: [98], wave: 'sine', len: 0.16, vol: 0.09, to: 0.6 }, (at) => noise({ len: 0.4, vol: 0.09, freq: 1500, to: 500, q: 0.6, at })],
  over: [{ notes: [330, 262], wave: 'triangle', len: 0.1, vol: 0.05 }, (at) => noise({ len: 0.7, vol: 0.12, type: 'lowpass', freq: 2600, to: 300, at })],
  tower: [
    { notes: [131, 98, 65], wave: 'square', len: 0.12, vol: 0.045, to: 0.7, hold: 2 },
    (at) => noise({ len: 0.8, vol: 0.2, type: 'lowpass', freq: 900, to: 90, at }),
  ],
  held: { notes: [659, 784, 988, 1319], wave: 'triangle', len: 0.09, vol: 0.045, hold: 2.4 },
  pin: { notes: [660], wave: 'triangle', len: 0.05, vol: 0.03 },
  good,
  okay: { notes: [523, 659, 587], wave: 'sine', len: 0.15, vol: 0.037, hold: 2.5 },
  bad: { notes: [392, 330, 262], wave: 'triangle', len: 0.2, vol: 0.05, to: 0.9, hold: 2 },
  best: newBest(good, 0.75),
}
export const sound = cuePlayer(cues)

// A wave rushing up the sand, and a spadeful of sand.
export const surf = (big = 1) => noise({ len: 1.6, vol: 0.058 * big, type: 'lowpass', freq: 900, to: 2400, q: 0.7, attack: 0.3 })
export const wash = () => noise({ len: 1.2, vol: 0.03, freq: 1800, to: 700, q: 0.6, at: 0.1, attack: 0.2 })
export const crunch = (k = 1) => {
  noise({ len: 0.09, vol: 0.1 * k, freq: 2200, to: 1200, q: 1.5 })
  noise({ len: 0.12, vol: 0.08 * k, type: 'lowpass', freq: 500, to: 200, at: 0.05 })
}
