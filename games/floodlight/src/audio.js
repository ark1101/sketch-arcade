// Floodlight's sounds: gunfire, ricochets, the radio, alarms, and a low synth
// loop that plays while a raid is on.
import { UI, cuePlayer, newBest, tone, noise, loop, setSound, unlock } from '../../../arcade/lib/mixer.js'
export { setSound, unlock }

const win = [
  { notes: [523, 659, 784, 1047, 784, 1047, 1319], wave: 'pulse', len: 0.12, vol: 0.023, hold: 4 },
  { notes: [131, 0, 196, 0, 131, 0, [131, 196]], wave: 'triangle', len: 0.12, vol: 0.046, hold: 4 },
]
const cues = {
  ui: { notes: [660], wave: 'triangle', len: 0.05, vol: 0.033 },
  back: { notes: [440, 330], wave: 'triangle', len: 0.06, vol: 0.03 },
  radio: { notes: [1320, 990], wave: 'square', len: 0.035, vol: 0.015 },
  contact: { notes: [880, 0, 880], wave: 'square', len: 0.08, vol: 0.027 },
  empty: { notes: [1800], wave: 'square', len: 0.02, vol: 0.025 },
  loot: { notes: [1319, 1568, 2093], wave: 'triangle', len: 0.06, vol: 0.03, hold: 1.5 },
  bonus: { notes: [784, 1047], wave: 'triangle', len: 0.08, vol: 0.04, hold: 1.5 },
  scav: { notes: [330, 247], wave: 'sawtooth', len: 0.12, vol: 0.037 },
  // The last moment to duck.
  lock: { notes: [1175, 1480], wave: 'square', len: 0.045, vol: 0.02 },
  boss: { notes: [196, 0, 196, 0, 196], wave: 'sawtooth', len: 0.15, vol: 0.059 },
  brace: { notes: [220, 262, 311, 370], wave: 'sawtooth', len: 0.09, vol: 0.039 },
  clear: { notes: [523, 659, 784, 1047], wave: 'triangle', len: 0.1, vol: 0.05, hold: 2.5 },
  win,
  fail: { notes: [392, 330, 262, 196], wave: 'sawtooth', len: 0.18, vol: 0.056, hold: 1.8 },
  best: newBest(win, 0.7),
  buy: { notes: [988, 1319, 1760], wave: 'triangle', len: 0.07, vol: 0.035, hold: 1.8 },
  open: { notes: [440, 660], wave: 'sine', len: 0.11, vol: 0.035, hold: 1.5 },
  tick: UI.tick,
  combo: { notes: [1047, 1319, 1568], wave: 'square', len: 0.045, vol: 0.021 },
  star: { notes: [1568, 2093], wave: 'triangle', len: 0.09, vol: 0.033, hold: 2.5 },
  shot: [
    (at) => noise({ len: 0.1, vol: 0.088, type: 'lowpass', freq: 3000, to: 300, attack: 0.002, at }),
    (at) => tone({ freq: 140, to: 60, len: 0.07, vol: 0.037, wave: 'square', at }),
  ],
  enemyShot: (at) => noise({ len: 0.12, vol: 0.073, freq: 1800, to: 500, q: 1.2, attack: 0.004, at }),
  ricochet: (at) => tone({ freq: 2400 + Math.random() * 1200, to: 900, len: 0.12, vol: 0.02, wave: 'sine', at }),
  hit: (at) => noise({ len: 0.05, vol: 0.05, type: 'highpass', freq: 2000, to: 1200, attack: 0.002, at }),
  thud: (at) => noise({ len: 0.06, vol: 0.03, type: 'lowpass', freq: 700, to: 200, attack: 0.002, at }),
  ping: (at) => tone({ freq: 3200, to: 2600, len: 0.09, vol: 0.025, at }),
  down: [
    (at) => noise({ len: 0.18, vol: 0.082, type: 'lowpass', freq: 900, to: 120, attack: 0.01, at }),
    (at) => tone({ freq: 220, to: 110, len: 0.12, vol: 0.041, at }),
  ],
  pop: [
    (at) => noise({ len: 0.35, vol: 0.11, type: 'lowpass', freq: 1800, to: 100, attack: 0.004, at }),
    (at) => tone({ freq: 90, to: 40, len: 0.25, vol: 0.055, wave: 'sine', at }),
  ],
  boom: [
    (at) => noise({ len: 0.9, vol: 0.15, type: 'lowpass', freq: 1200, to: 60, attack: 0.006, at }),
    (at) => tone({ freq: 70, to: 30, len: 0.6, vol: 0.073, wave: 'sine', at }),
  ],
  hurt: [
    (at) => noise({ len: 0.25, vol: 0.17, type: 'lowpass', freq: 800, to: 100, attack: 0.006, at }),
    (at) => tone({ freq: 110, to: 55, len: 0.3, vol: 0.071, wave: 'sawtooth', at }),
  ],
  reload: [
    (at) => tone({ freq: 900, to: 700, len: 0.03, vol: 0.03, wave: 'square', at }),
    (at) => tone({ freq: 500, to: 300, len: 0.04, vol: 0.035, wave: 'square', at: at + 0.08 }),
  ],
  duck: (at) => noise({ len: 0.12, vol: 0.054, freq: 500, to: 1500, q: 0.7, at }),
  launch: (at) => noise({ len: 0.5, vol: 0.07, freq: 400, to: 2400, q: 0.6, at }),
  flash: [
    (at) => noise({ len: 0.6, vol: 0.053, type: 'highpass', freq: 600, to: 3000, attack: 0.004, at }),
    (at) => tone({ freq: 3400, to: 3300, len: 0.9, vol: 0.008, wave: 'sine', at: at + 0.1 }),
  ],
}
export const sound = cuePlayer(cues, 'ui')

// ---------- the loop ----------

// A minor bassline with a ticking hi-hat and the odd arpeggio. Faster and
// brighter for bosses.
let stop = null,
  mood = 'raid'
const BASS = {
  raid: [55, 55, 65.4, 55, 49, 49, 58.3, 49],
  boss: [41.2, 41.2, 49, 41.2, 46.2, 46.2, 55, 61.7],
  calm: [55, 0, 65.4, 0, 49, 0, 43.7, 0],
}
const BEAT = { raid: 0.14, boss: 0.115, calm: 0.24 }
export function startMusic(kind = 'raid') {
  mood = kind
  stop ??= loop(step)
}
export function setMood(kind) {
  mood = kind
}
export function stopMusic() {
  stop?.()
  stop = null
}
const music = { bus: 'music' }
function step(n, when) {
  const beat = BEAT[mood] || BEAT.raid
  const line = BASS[mood] || BASS.raid
  const f = line[Math.floor(n / 2) % line.length]
  if (f && n % 2 === 0) tone({ ...music, when, freq: f, len: beat * 1.8, vol: 0.05, wave: 'sawtooth', attack: 0.01, filter: { type: 'lowpass', freq: mood === 'boss' ? 900 : 500, to: 140 } })
  if (mood !== 'calm') {
    noise({ ...music, when, len: 0.04, vol: n % 4 === 2 ? 0.02 : 0.008, type: 'highpass', freq: 7000, attack: 0.001 })
    if (n % 16 === 8) tone({ ...music, when, freq: 120, to: 40, len: 0.18, vol: 0.08, wave: 'sine', attack: 0.002 })
  }
  if (n % 32 >= 24 && n % 2 === 0 && f) tone({ ...music, when, freq: f * 8 * [1, 1.2, 1.5, 2][(n / 2) % 4], len: beat, vol: 0.008, wave: 'square' })
  return beat
}
