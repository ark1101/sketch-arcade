// Herd's sounds: a whistle, a bark, a bleat, a country tune for a full pen,
// and filtered noise for the wind.
import { UI, cuePlayer, newBest, noise, setSound, unlock } from '../../../arcade/lib/mixer.js'
export { setSound, unlock }

const good = [
  { notes: [587, 740, 880, 740, 988, 880, [740, 1175]], wave: 'triangle', len: 0.1, vol: 0.039, hold: 4 },
  { notes: [147, 0, 220, 0, 196, 0, 147], wave: 'triangle', len: 0.1, vol: 0.039, hold: 4 },
]
// Twelve notes up a country scale, one for each sheep penned.
const SCALE = [587, 659, 740, 880, 988, 1175, 1319, 1480, 1760, 1976, 2349, 2637]
const pens = Object.fromEntries(SCALE.map((n, i) => ['pen' + (i + 1), { notes: [n * 0.75, n], wave: 'triangle', len: 0.07, vol: 0.045 - i * 0.0015, hold: 1.8 }]))
const cues = {
  ...UI,
  ...pens,
  pen: pens.pen1,
  step: { notes: [880, 1109], wave: 'triangle', len: 0.04, vol: 0.022 },
  clock: { notes: [1319], wave: 'square', len: 0.03, vol: 0.02 },
  last: { notes: [1760, 1760], wave: 'square', len: 0.04, vol: 0.026 },
  whistle: { notes: [1480, 1975], wave: 'sine', len: 0.14, vol: 0.037, to: 1.04 },
  bark: { notes: [280, 210], wave: 'square', len: 0.07, vol: 0.032, to: 0.8 },
  baa: { notes: [370, 349, 330, 311], wave: 'sawtooth', len: 0.08, vol: 0.025 },
  gate: { notes: [523, 659, 784], wave: 'triangle', len: 0.09, vol: 0.043, hold: 2 },
  good,
  okay: { notes: [587, 740, 659], wave: 'triangle', len: 0.12, vol: 0.05, hold: 2.5 },
  bad: { notes: [294, 262, 220, 196], wave: 'sawtooth', len: 0.14, vol: 0.056, hold: 2 },
  best: newBest(good, 0.75),
}
export const sound = cuePlayer(cues)

export const whoosh = () => noise({ len: 0.7, vol: 0.1, freq: 300, to: 2400, q: 0.8 })
