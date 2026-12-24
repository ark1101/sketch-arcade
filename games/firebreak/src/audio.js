// Firebreak's sounds: bugle calls for the crew, and filtered noise for the
// shovel, the wind, the water and the fire.
import { UI, cuePlayer, newBest, noise, ready, setSound, unlock } from '../../../arcade/lib/mixer.js'
export { setSound, unlock }

const good = [
  { notes: [392, 523, 659, 523, 659, [523, 784]], wave: 'pulse', len: 0.12, vol: 0.03, hold: 4 },
  { notes: [131, 0, 0, 196, 0, 131], wave: 'triangle', len: 0.12, vol: 0.05, hold: 4 },
]
const cues = {
  ...UI,
  go: { notes: [262, 392, 523], wave: 'pulse', len: 0.09, vol: 0.053, hold: 1.8 },
  cabin: { notes: [622, 466, 622, 466], wave: 'square', len: 0.1, vol: 0.025 },
  turn: { notes: [523, 392, 523], wave: 'triangle', len: 0.11, vol: 0.05, hold: 1.5 },
  good,
  okay: { notes: [392, 523, 440], wave: 'pulse', len: 0.13, vol: 0.05, hold: 2.5 },
  bad: [
    { notes: [392, 330, 262], wave: 'pulse', len: 0.2, vol: 0.034, hold: 2 },
    { notes: [98, 0, 65], wave: 'triangle', len: 0.2, vol: 0.056, hold: 2 },
  ],
  best: newBest(good, 0.7),
}
export const sound = cuePlayer(cues)

export const dig = () => noise({ len: 0.08, vol: 0.19, type: 'lowpass', freq: 900, to: 300 })
export const whoosh = () => noise({ len: 0.7, vol: 0.093, freq: 300, to: 2400, q: 0.8 })
export const thunder = () => {
  noise({ len: 0.18, vol: 0.085, type: 'highpass', freq: 2000, to: 800 })
  noise({ len: 1.8, vol: 0.21, type: 'lowpass', freq: 500, to: 60, at: 0.05 })
}
// A crackle now and then, busier the more is burning.
export function crackle(burning, dt) {
  if (!ready() || !burning) return
  const rate = Math.min(26, 2 + burning * 0.25)
  if (Math.random() < rate * dt) noise({ len: 0.03 + Math.random() * 0.05, vol: 0.03 + Math.random() * 0.04, type: 'highpass', freq: 1500 + Math.random() * 2500 })
  if (Math.random() < Math.min(4, burning * 0.05) * dt) noise({ len: 0.5, vol: 0.04, type: 'lowpass', freq: 260, to: 140 })
}
// The tanker coming in, passing over and going.
export const engines = () => {
  noise({ len: 1.5, vol: 0.09, type: 'lowpass', freq: 130, to: 420 })
  noise({ len: 1.6, vol: 0.09, type: 'lowpass', freq: 420, to: 110, at: 1.45 })
}
// Water hitting the ground from the air.
export const splash = () => {
  noise({ len: 0.25, vol: 0.057, type: 'highpass', freq: 3000, to: 1200 })
  noise({ len: 1.1, vol: 0.099, type: 'lowpass', freq: 1600, to: 180, at: 0.04 })
}
