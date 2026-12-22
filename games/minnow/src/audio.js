// Minnow's sounds, all heard under water: round bubbly notes that bend, a
// chime when a fish gets home, and a snap for the predators.
import { UI, cuePlayer, newBest, noise, setSound, unlock } from '../../../arcade/lib/mixer.js'
export { setSound, unlock }

const good = [
  { notes: [523, 659, 784, 1047, 880, 1047, 1319], wave: 'sine', len: 0.12, gap: 0.09, vol: 0.037, to: 1.05, hold: 3 },
  { notes: [131, 0, 196, 0, 175, 0, [131, 196]], wave: 'triangle', len: 0.12, gap: 0.09, vol: 0.037, hold: 3 },
]
const cues = {
  ...UI,
  go: { notes: [523, 784], wave: 'sine', len: 0.1, vol: 0.046, to: 1.1, hold: 1.5 },
  pause: { notes: [659, 784, 988], wave: 'triangle', len: 0.09, vol: 0.045, hold: 1.6 },
  join: { notes: [880, 1175], wave: 'sine', len: 0.07, vol: 0.036, to: 1.15 },
  home: { notes: [1047, 1319, 1568], wave: 'triangle', len: 0.08, vol: 0.037, hold: 2 },
  spot: { notes: [220, 233], wave: 'square', len: 0.08, vol: 0.03 },
  snap: [
    { notes: [160, 90], wave: 'square', len: 0.06, vol: 0.04, to: 0.7 },
    (at) => noise({ len: 0.05, vol: 0.05, type: 'highpass', freq: 2500, to: 1200, at }),
  ],
  good,
  okay: { notes: [523, 659, 587], wave: 'sine', len: 0.13, vol: 0.039, to: 1.05, hold: 2.5 },
  bad: { notes: [330, 262, 196], wave: 'triangle', len: 0.2, vol: 0.054, to: 0.8, hold: 1.8 },
  best: newBest(good, 0.7),
}
export const sound = cuePlayer(cues)

// A lunge through the water.
export const swoosh = () => noise({ len: 0.35, vol: 0.087, freq: 600, to: 2400, q: 0.8 })
export const bubble = () => noise({ len: 0.12, vol: 0.12, freq: 1400, to: 3000, q: 4 })
