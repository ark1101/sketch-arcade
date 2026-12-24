// Snowplow's sounds: warm tones for the town, bells for the bus and a good
// night's work, and filtered noise for the blade.
import { UI, cuePlayer, newBest, noise, setSound, unlock } from '../../../arcade/lib/mixer.js'
export { setSound, unlock }

// Sleigh bells, shaken on each beat.
const sleigh = (at) => {
  for (let i = 0; i < 6; i++) noise({ len: 0.07, vol: 0.02, type: 'highpass', freq: 7000, q: 3, attack: 0.003, at: at + i * 0.13 })
}
const good = [
  { notes: [784, 784, 988, 784, 1175, [784, 988]], wave: 'triangle', len: 0.14, gap: 0.13, vol: 0.034, hold: 4 },
  { notes: [196, 0, 247, 0, 294, 196], wave: 'triangle', len: 0.14, gap: 0.13, vol: 0.034, hold: 4 },
  sleigh,
]
const cues = {
  ...UI,
  step: { notes: [660], wave: 'triangle', len: 0.045, vol: 0.033 },
  go: { notes: [196, 262, 330], wave: 'triangle', len: 0.1, vol: 0.05, hold: 1.8 },
  home: { notes: [988, 1319], wave: 'triangle', len: 0.07, vol: 0.034, hold: 1.5 },
  early: { notes: [784, 988, 1175, 1568], wave: 'triangle', len: 0.08, vol: 0.04, hold: 2.5 },
  fuel: { notes: [392, 523, 659], wave: 'sine', len: 0.12, vol: 0.043, hold: 1.5 },
  radio: { notes: [1319, 0, 1319, 988], wave: 'square', len: 0.07, vol: 0.02 },
  horn: { notes: [[349, 440], [349, 440]], wave: 'square', len: 0.17, vol: 0.018 },
  bell: { notes: [1047, 1047, 1047], wave: 'sine', len: 0.2, vol: 0.04, hold: 2 },
  good,
  okay: { notes: [784, 988, 880], wave: 'triangle', len: 0.13, vol: 0.046, hold: 2.5 },
  bad: { notes: [330, 262, 196], wave: 'sawtooth', len: 0.18, vol: 0.055, hold: 1.8 },
  best: newBest(good, 0.8),
}
export const sound = cuePlayer(cues)

export const scrape = () => noise({ len: 0.35, vol: 0.08, freq: 500, to: 1400, q: 0.7 })
export const whoosh = () => noise({ len: 0.7, vol: 0.1, freq: 300, to: 2400, q: 0.8 })
