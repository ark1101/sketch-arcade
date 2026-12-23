// Ant Trail's sounds: ticks for crumbs, a bonk for the beetle, quick little
// tunes for quick little legs, and filtered noise for the rain.
import { UI, cuePlayer, newBest, noise, setSound, unlock } from '../../../arcade/lib/mixer.js'
export { setSound, unlock }

const good = [
  { notes: [659, 784, 988, 784, 988, 1319, 1568], wave: 'triangle', len: 0.07, vol: 0.045, hold: 4 },
  { notes: [165, 0, 247, 0, 330, 0, [330, 494]], wave: 'triangle', len: 0.07, vol: 0.036, hold: 4 },
]
const cues = {
  ...UI,
  go: { notes: [523, 659, 784], wave: 'triangle', len: 0.07, vol: 0.055, hold: 1.6 },
  found: { notes: [659, 784, 988], wave: 'triangle', len: 0.08, vol: 0.045, hold: 1.6 },
  first: { notes: [784, 988, 1319, 1568], wave: 'triangle', len: 0.08, vol: 0.05, hold: 2.5 },
  supper: { notes: [988, 1319, 988, 1319, 1976], wave: 'triangle', len: 0.06, vol: 0.045, hold: 2.5 },
  drip: { notes: [1760, 1175], wave: 'sine', len: 0.05, vol: 0.03 },
  crumb: { notes: [1568], wave: 'sine', len: 0.04, vol: 0.018 },
  bonk: { notes: [180, 140], wave: 'square', len: 0.06, vol: 0.035 },
  good,
  okay: { notes: [659, 784, 740], wave: 'triangle', len: 0.1, vol: 0.05, hold: 2.5 },
  bad: { notes: [440, 349, 294, 220], wave: 'sawtooth', len: 0.12, vol: 0.061, hold: 2 },
  best: newBest(good, 0.6),
}
export const sound = cuePlayer(cues)

export const rain = () => noise({ len: 3, vol: 0.011, type: 'highpass', freq: 3000, to: 2000, q: 0.5, attack: 0.4 })
export const thunder = () => noise({ len: 1.6, vol: 0.25, type: 'lowpass', freq: 300, to: 60 })
