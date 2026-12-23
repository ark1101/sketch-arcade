// Lamplighter's sounds: soft footsteps, the hiss of a lamp catching, filtered
// noise for the wind and rain, and a music box at dawn.
import { UI, cuePlayer, newBest, noise, setSound, unlock } from '../../../arcade/lib/mixer.js'
export { setSound, unlock }

const good = [
  { notes: [784, 1047, 1319, 1175, 1047, 1568], wave: 'sine', len: 0.2, gap: 0.13, vol: 0.029, hold: 4 },
  { notes: [262, 0, 392, 0, 330, [262, 392]], wave: 'triangle', len: 0.2, gap: 0.13, vol: 0.017, hold: 4 },
]
const cues = {
  ...UI,
  start: { notes: [784, 523], wave: 'sine', len: 0.24, gap: 0.16, vol: 0.031, hold: 2 },
  step: { notes: [196], wave: 'triangle', len: 0.05, vol: 0.04, to: 0.7 },
  nope: { notes: [165], wave: 'square', len: 0.09, vol: 0.029 },
  light: [
    { notes: [784, 1175], wave: 'triangle', len: 0.08, vol: 0.037, hold: 2.5 },
    (at) => noise({ len: 0.16, vol: 0.021, type: 'highpass', freq: 5000, to: 2500, q: 0.5, at }),
  ],
  // Every lamp at once: a peal of bells.
  all: [
    { notes: [1047, 1319, 1568, 2093, 1568, [2093, 1319]], wave: 'sine', len: 0.13, gap: 0.09, vol: 0.031, hold: 6 },
    { notes: [523, 0, 392, 0, 523], wave: 'triangle', len: 0.2, gap: 0.09, vol: 0.02, hold: 4 },
  ],
  shield: { notes: [523, 392], wave: 'square', len: 0.07, vol: 0.031 },
  good,
  okay: { notes: [784, 1047, 988], wave: 'sine', len: 0.2, gap: 0.14, vol: 0.032, hold: 2.5 },
  bad: { notes: [622, 523, 392], wave: 'triangle', len: 0.22, gap: 0.17, vol: 0.045, hold: 2 },
  best: newBest(good, 0.85),
}
export const sound = cuePlayer(cues)

export const gust = () => noise({ len: 0.45, vol: 0.093, freq: 500, to: 2600, q: 0.7 })
export const snuff = () => noise({ len: 0.18, vol: 0.034, type: 'highpass', freq: 2400, to: 900, q: 0.5 })
export const rain = () => noise({ len: 0.5, vol: 0.016, type: 'highpass', freq: 3000, to: 4000, q: 0.3 })
