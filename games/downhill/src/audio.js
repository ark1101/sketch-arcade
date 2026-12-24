// Downhill Line's sounds: start beeps, gate dings and a race-day fanfare, and
// filtered noise for wind, skids, falls and the crowd.
import { UI, cuePlayer, newBest, noise, setSound, unlock } from '../../../arcade/lib/mixer.js'
export { setSound, unlock }

const good = [
  { notes: [523, 523, 523, [698, 880]], wave: 'pulse', len: 0.12, vol: 0.027, hold: 5 },
  { notes: [131, 131, 131, 175], wave: 'triangle', len: 0.12, vol: 0.045, hold: 5 },
]
const cues = {
  ...UI,
  beep: { notes: [660], wave: 'square', len: 0.14, vol: 0.033 },
  go: { notes: [990], wave: 'square', len: 0.4, vol: 0.03 },
  gate: { notes: [1047, 1319], wave: 'triangle', len: 0.07, vol: 0.052, hold: 1.6 },
  miss: { notes: [220, 175], wave: 'square', len: 0.11, vol: 0.033 },
  ahead: { notes: [784, 988, 1319], wave: 'triangle', len: 0.08, vol: 0.045, hold: 2 },
  behind: { notes: [784, 659], wave: 'triangle', len: 0.11, vol: 0.04, hold: 2 },
  split: { notes: [784, 988], wave: 'triangle', len: 0.09, vol: 0.04, hold: 2 },
  good,
  okay: { notes: [523, 523, 587], wave: 'pulse', len: 0.12, vol: 0.05, hold: 2.5 },
  bad: { notes: [349, 311, 262], wave: 'sawtooth', len: 0.18, vol: 0.056, hold: 1.8 },
  best: newBest(good, 0.5),
}
export const sound = cuePlayer(cues)

export const whoosh = () => noise({ len: 0.7, vol: 0.091, freq: 300, to: 2400, q: 0.8 })
export const scrape = () => noise({ len: 0.25, vol: 0.023, type: 'highpass', freq: 2500, to: 1800, q: 0.7 })
// A gate pole knocked aside.
export const clack = () => noise({ len: 0.06, vol: 0.12, freq: 1900, to: 900, q: 2.5, attack: 0.002 })
export const thud = () => noise({ len: 0.35, vol: 0.42, type: 'lowpass', freq: 500, to: 120 })
export const cheer = () => noise({ len: 1.6, vol: 0.05, freq: 900, to: 1400, q: 0.5, attack: 0.2 })
