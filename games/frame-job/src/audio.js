// Frame Job's sounds: sly little minor-key tunes, soft steps and sharp alarms.
import { UI, cuePlayer, newBest, noise, setSound, unlock } from '../../../arcade/lib/mixer.js'
export { setSound, unlock }

const escape = [
  { notes: [587, 698, 880, 1047, [880, 1175]], wave: 'triangle', len: 0.11, vol: 0.036, hold: 4 },
  { notes: [147, 0, 220, 0, [147, 175]], wave: 'triangle', len: 0.11, vol: 0.029, hold: 4 },
]
const caught = [
  { notes: [220, 165, 110], wave: 'sawtooth', len: 0.18, vol: 0.048, hold: 1.8 },
  // The shutter coming down.
  (at) => noise({ len: 0.3, vol: 0.2, type: 'lowpass', freq: 700, to: 90, at: at + 0.32 }),
]
const cues = {
  ...UI,
  go: { notes: [165, 196, 233, 247], wave: 'triangle', len: 0.09, vol: 0.05, hold: 2 },
  step: { notes: [140], wave: 'sine', len: 0.06, vol: 0.053, to: 0.36 },
  grab: { notes: [988, 1319], wave: 'triangle', len: 0.1, vol: 0.042, hold: 1.8 },
  key: { notes: [1568, 2093, 1568], wave: 'triangle', len: 0.06, vol: 0.035 },
  hmm: { notes: [392, 466], wave: 'square', len: 0.09, vol: 0.027 },
  spot: { notes: [740, 740, 740], wave: 'square', len: 0.07, vol: 0.034 },
  pause: { notes: [523, 392], wave: 'triangle', len: 0.09, vol: 0.053, hold: 1.6 },
  escape,
  caught,
  // The night as a whole.
  good: escape,
  okay: { notes: [587, 698, 659], wave: 'triangle', len: 0.12, vol: 0.05, hold: 2.5 },
  bad: caught,
  best: newBest(escape, 0.6),
}
export const sound = cuePlayer(cues)
