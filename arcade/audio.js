// Synthesized sound for the arcade floor: short effects, and the jukebox's
// chiptunes. The shared desk (lib/mixer.js) does the rest: the volume, waiting
// for the first tap, and resting while the page is away.
import { tone as voice, noise as hiss, loop, ready, setSound, isOn, unlock } from './lib/mixer.js'
export { unlock, setSound as setEnabled, isOn as isEnabled }

// `at` is seconds from now. Notes on the floor ring on a little, and the whole
// lot is turned down to sit with the games.
const LOUD = 0.5
const tone = (freq, at, len, { vol = 0.08, ...opts }) => voice({ freq, at, len: len * 1.4, wave: 'square', vol: vol * LOUD, ...opts })
const noise = (at, len, vol = 0.06, hi = false) => hiss({ at, len, vol: vol * LOUD, type: hi ? 'highpass' : 'lowpass', freq: hi ? 5000 : 12000, attack: 0.002 })

const SFX = {
  select: (t, n = 0) => tone(440 * 2 ** ((n % 8) / 12), t, 0.06, { wave: 'square', vol: 0.05 }),
  hover: (t) => tone(1320, t, 0.025, { wave: 'triangle', vol: 0.025 }),
  coin: (t) => {
    tone(1568, t, 0.07, { wave: 'square', vol: 0.06 })
    tone(2093, t + 0.07, 0.22, { wave: 'square', vol: 0.06 })
  },
  start: (t) => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.07, 0.12, { wave: 'square', vol: 0.06 })),
  reject: (t) => {
    tone(196, t, 0.18, { wave: 'sawtooth', vol: 0.05, to: 98 })
    noise(t + 0.2, 0.08, 0.08)
    tone(1568, t + 0.38, 0.06, { wave: 'square', vol: 0.04 })
  },
  token: (t) => {
    tone(1319, t, 0.05, { wave: 'square', vol: 0.05 })
    tone(1976, t + 0.05, 0.16, { wave: 'square', vol: 0.05 })
  },
  daily: (t) => {
    for (let i = 0; i < 3; i++) {
      tone(1568, t + i * 0.16, 0.06, { wave: 'square', vol: 0.05 })
      tone(2093, t + i * 0.16 + 0.06, 0.12, { wave: 'square', vol: 0.05 })
    }
  },
  motor: (t) => {
    for (let i = 0; i < 4; i++) tone(110, t + i * 0.05, 0.04, { wave: 'sawtooth', vol: 0.025 })
  },
  grab: (t) => {
    noise(t, 0.05, 0.07)
    tone(330, t, 0.06, { wave: 'square', vol: 0.04 })
  },
  win: (t) => [784, 988, 1175, 1568, 1175, 1568].forEach((f, i) => tone(f, t + i * 0.09, 0.14, { wave: 'square', vol: 0.06 })),
  slip: (t) => tone(392, t, 0.35, { wave: 'triangle', vol: 0.07, to: 147 }),
  meow: (t) => {
    tone(620, t, 0.12, { wave: 'triangle', vol: 0.06, to: 900 })
    tone(900, t + 0.12, 0.2, { wave: 'triangle', vol: 0.05, to: 520 })
  },
  buzz: (t) => {
    for (let i = 0; i < 5; i++) tone(120, t + i * 0.05, 0.03, { wave: 'sawtooth', vol: 0.03 })
  },
  zoom: (t) => tone(220, t, 0.7, { wave: 'triangle', vol: 0.05, to: 1760 }),
  // The counter bell: a bright strike with a long, slightly detuned ring.
  ding: (t) => {
    tone(2637, t, 0.9, { wave: 'sine', vol: 0.045 })
    tone(2650, t, 0.7, { wave: 'sine', vol: 0.026 })
    tone(5274, t, 0.25, { wave: 'sine', vol: 0.013 })
  },
  // The ticket printer chattering, n tickets long.
  print: (t, n = 4) => {
    for (let i = 0; i < Math.min(n, 16); i++) {
      noise(t + i * 0.07, 0.03, 0.05, true)
      tone(180, t + i * 0.07, 0.03, { wave: 'square', vol: 0.02 })
    }
  },
  // Trying something on.
  poof: (t) => {
    noise(t, 0.12, 0.05)
    tone(660, t, 0.12, { wave: 'triangle', vol: 0.04, to: 1320 })
  },
}

export function sfx(name, arg) {
  if (ready()) SFX[name]?.(0.01, arg)
}

// ---------- the jukebox ----------

const N = (s) => (s == null ? null : 440 * 2 ** ((s - 9) / 12)) // semitones from C4
export const SONGS = [
  {
    name: 'Neon Carpet',
    bpm: 132,
    bass: [0, null, 0, 7, 5, null, 5, 3, 0, null, 0, 7, 10, null, 7, 5],
    lead: [12, 15, 19, 15, 17, 15, 12, null, 10, 12, 15, 12, 10, 7, 10, null],
  },
  {
    name: 'Token Shuffle',
    bpm: 118,
    bass: [-5, null, 2, null, 0, null, 2, -1, -5, null, 2, null, 4, 2, 0, -1],
    lead: [14, null, 12, 14, 16, null, 19, 16, 14, 12, 9, null, 11, 12, 14, null],
  },
  {
    name: 'Last Credit',
    bpm: 96,
    bass: [-3, null, -3, null, 2, null, 0, null, -5, null, -5, null, 0, null, -1, null],
    lead: [9, 12, 16, 12, 14, 12, 9, 7, 7, 11, 14, 11, 12, 11, 7, 4],
  },
  // Bought at the prize counter.
  {
    name: 'Bonus Round',
    prize: 'bonus',
    bpm: 144,
    bass: [2, null, 2, 9, 7, null, 5, null, 0, null, 0, 7, 5, null, 4, null],
    lead: [14, 17, 21, 17, 19, null, 21, 24, 12, 16, 19, 16, 17, 16, 14, null],
  },
]

let seq = null
export function playSong(index) {
  unlock()
  stopSong()
  const song = SONGS[index % SONGS.length]
  const len = 60 / song.bpm / 2
  const music = { bus: 'music' }
  const stop = loop((n, when) => {
    const b = song.bass[n % 16],
      l = song.lead[n % 16]
    if (b != null) voice({ ...music, when, freq: N(b - 12), len: len * 2, vol: 0.05 })
    if (l != null) voice({ ...music, when, freq: N(l), len: len * 1.2, vol: 0.016, wave: 'square' })
    if (n % 4 === 0) hiss({ ...music, when, len: 0.05, vol: 0.016, type: 'lowpass', freq: 12000, attack: 0.002 })
    if (n % 4 === 2) hiss({ ...music, when, len: 0.03, vol: 0.01, type: 'highpass', freq: 5000, attack: 0.002 })
    return len
  })
  seq = { stop, index }
}
export function stopSong() {
  seq?.stop()
  seq = null
}
export const playingSong = () => (seq ? seq.index : null)
