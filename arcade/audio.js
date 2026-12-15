// Synthesized sound for the arcade: short effects, and a tiny sequencer that
// plays the jukebox's chiptunes. Nothing sounds until the visitor acts.
let ctx = null,
  sfxGain = null,
  musicGain = null,
  enabled = true

function audio() {
  if (ctx) return ctx
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  ctx = new AC()
  sfxGain = ctx.createGain()
  sfxGain.gain.value = 0.5
  sfxGain.connect(ctx.destination)
  musicGain = ctx.createGain()
  musicGain.gain.value = 0.32
  musicGain.connect(ctx.destination)
  return ctx
}
export function unlock() {
  const a = audio()
  if (a && a.state === 'suspended') a.resume()
}
export function setEnabled(on) {
  enabled = on
  if (sfxGain) sfxGain.gain.value = on ? 0.5 : 0
}
export const isEnabled = () => enabled

function tone(freq, start, len, { wave = 'square', vol = 0.08, to = null, out = sfxGain } = {}) {
  const o = ctx.createOscillator(),
    g = ctx.createGain()
  o.type = wave
  o.frequency.setValueAtTime(freq, start)
  if (to) o.frequency.exponentialRampToValueAtTime(to, start + len)
  g.gain.setValueAtTime(0, start)
  g.gain.linearRampToValueAtTime(vol, start + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0008, start + len)
  o.connect(g)
  g.connect(out)
  o.start(start)
  o.stop(start + len + 0.02)
}
function noise(start, len, vol = 0.06, out = sfxGain, hi = false) {
  const n = Math.max(1, Math.floor(ctx.sampleRate * len))
  const buf = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n)
  const s = ctx.createBufferSource()
  s.buffer = buf
  const g = ctx.createGain()
  g.gain.value = vol
  if (hi) {
    const f = ctx.createBiquadFilter()
    f.type = 'highpass'
    f.frequency.value = 5000
    s.connect(f)
    f.connect(g)
  } else s.connect(g)
  g.connect(out)
  s.start(start)
}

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
    tone(2637, t, 0.9, { wave: 'sine', vol: 0.07 })
    tone(2650, t, 0.7, { wave: 'sine', vol: 0.04 })
    tone(5274, t, 0.25, { wave: 'sine', vol: 0.02 })
  },
  // The ticket printer chattering, n tickets long.
  print: (t, n = 4) => {
    for (let i = 0; i < Math.min(n, 16); i++) {
      noise(t + i * 0.07, 0.03, 0.05, sfxGain, true)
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
  if (!enabled) return
  const a = audio()
  if (!a || a.state !== 'running') return
  SFX[name]?.(a.currentTime + 0.01, arg)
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
  const a = audio()
  if (!a) return
  unlock()
  stopSong()
  const song = SONGS[index % SONGS.length]
  const step = 60 / song.bpm / 2
  let next = a.currentTime + 0.05,
    i = 0
  const timer = setInterval(() => {
    while (next < a.currentTime + 0.25) {
      const b = song.bass[i % 16],
        l = song.lead[i % 16]
      if (b != null) tone(N(b - 12), next, step * 1.6, { wave: 'triangle', vol: 0.16, out: musicGain })
      if (l != null) tone(N(l), next, step * 0.9, { wave: 'square', vol: 0.05, out: musicGain })
      if (i % 4 === 0) noise(next, 0.05, 0.05, musicGain)
      if (i % 4 === 2) noise(next, 0.03, 0.03, musicGain, true)
      next += step
      i++
    }
  }, 40)
  seq = { timer, index }
}
export function stopSong() {
  if (seq) clearInterval(seq.timer)
  seq = null
}
export const playingSong = () => (seq ? seq.index : null)
