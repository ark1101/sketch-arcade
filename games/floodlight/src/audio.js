// Synthesized sound: gunfire, ricochets, the radio, alarms, and a low synth
// loop that plays while a raid is on. Nothing plays until the player has
// touched the page.
let ctx = null,
  enabled = false,
  noiseBuf = null,
  master = null
const cues = {
  ui: { notes: [660], wave: 'triangle', len: 0.04, vol: 0.03 },
  back: { notes: [440, 330], wave: 'triangle', len: 0.05, vol: 0.03 },
  radio: { notes: [1320, 990], wave: 'square', len: 0.03, vol: 0.012 },
  contact: { notes: [880, 0, 880], wave: 'square', len: 0.07, vol: 0.025 },
  empty: { notes: [1800], wave: 'square', len: 0.015, vol: 0.02 },
  loot: { notes: [1319, 1568, 2093], wave: 'triangle', len: 0.05, vol: 0.03 },
  bonus: { notes: [784, 1047], wave: 'triangle', len: 0.07, vol: 0.03 },
  scav: { notes: [330, 247], wave: 'sawtooth', len: 0.12, vol: 0.03 },
  boss: { notes: [196, 0, 196, 0, 196], wave: 'sawtooth', len: 0.14, vol: 0.035 },
  brace: { notes: [220, 262, 311, 370], wave: 'sawtooth', len: 0.09, vol: 0.025 },
  clear: { notes: [523, 659, 784, 1047], wave: 'triangle', len: 0.1, vol: 0.04 },
  win: { notes: [523, 659, 784, 1047, 784, 1047, 1319], wave: 'triangle', len: 0.12, vol: 0.04 },
  fail: { notes: [392, 330, 262, 196], wave: 'sawtooth', len: 0.18, vol: 0.035 },
  buy: { notes: [988, 1319, 1760], wave: 'triangle', len: 0.06, vol: 0.035 },
  open: { notes: [440, 660], wave: 'sine', len: 0.1, vol: 0.03 },
  tick: { notes: [1200], wave: 'square', len: 0.02, vol: 0.015 },
  combo: { notes: [1047, 1319, 1568], wave: 'square', len: 0.04, vol: 0.02 },
  star: { notes: [1568, 2093], wave: 'triangle', len: 0.08, vol: 0.03 },
}
export function setSound(on) {
  enabled = on
  if (on) unlock()
  else stopMusic()
}
export function unlock() {
  if (!enabled) return
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)()
      master = ctx.createGain()
      master.gain.value = 0.9
      master.connect(ctx.destination)
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  } catch {
    enabled = false
  }
}
const ready = () => enabled && ctx && ctx.state === 'running'

function tone(f, t, len, vol, wave, to = f) {
  const osc = ctx.createOscillator(),
    gain = ctx.createGain()
  osc.type = wave
  osc.frequency.setValueAtTime(f, t)
  if (to !== f) osc.frequency.exponentialRampToValueAtTime(to, t + len)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len)
  osc.connect(gain).connect(master)
  osc.start(t)
  osc.stop(t + len + 0.02)
}

export function sound(name) {
  if (!ready()) return
  if (SFX[name]) return SFX[name]()
  const cue = cues[name] || cues.ui
  cue.notes.forEach((f, i) => {
    if (f) tone(f, ctx.currentTime + i * cue.len * 0.9, cue.len, cue.vol, cue.wave)
  })
}

// Filtered white noise: `type` and `freq` shape it, `to` sweeps the filter.
function noise({ len, vol, type = 'bandpass', freq = 1000, to = freq, q = 1, at = 0 }) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  const t = ctx.currentTime + at
  const src = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain()
  src.buffer = noiseBuf
  filter.type = type
  filter.Q.value = q
  filter.frequency.setValueAtTime(freq, t)
  filter.frequency.exponentialRampToValueAtTime(to, t + len)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.01, len / 4))
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len)
  src.connect(filter).connect(gain).connect(master)
  src.start(t, Math.random())
  src.stop(t + len + 0.05)
}

const SFX = {
  shot: () => {
    noise({ len: 0.09, vol: 0.12, type: 'lowpass', freq: 3000, to: 300 })
    tone(140, ctx.currentTime, 0.06, 0.05, 'square', 60)
  },
  enemyShot: () => noise({ len: 0.12, vol: 0.06, type: 'bandpass', freq: 1800, to: 500, q: 1.2 }),
  ricochet: () => tone(2400 + Math.random() * 1200, ctx.currentTime, 0.12, 0.02, 'sine', 900),
  hit: () => noise({ len: 0.05, vol: 0.07, type: 'highpass', freq: 2000, to: 1200 }),
  ping: () => tone(3200, ctx.currentTime, 0.08, 0.02, 'triangle', 2600),
  down: () => {
    noise({ len: 0.18, vol: 0.06, type: 'lowpass', freq: 900, to: 120 })
    tone(220, ctx.currentTime, 0.12, 0.03, 'triangle', 110)
  },
  pop: () => {
    noise({ len: 0.35, vol: 0.12, type: 'lowpass', freq: 1800, to: 100 })
    tone(90, ctx.currentTime, 0.25, 0.06, 'sine', 40)
  },
  boom: () => {
    noise({ len: 0.9, vol: 0.2, type: 'lowpass', freq: 1200, to: 60 })
    tone(70, ctx.currentTime, 0.6, 0.1, 'sine', 30)
  },
  hurt: () => {
    noise({ len: 0.25, vol: 0.14, type: 'lowpass', freq: 800, to: 100 })
    tone(110, ctx.currentTime, 0.3, 0.06, 'sawtooth', 55)
  },
  reload: () => {
    tone(900, ctx.currentTime, 0.03, 0.03, 'square', 700)
    tone(500, ctx.currentTime + 0.08, 0.04, 0.035, 'square', 300)
  },
  duck: () => noise({ len: 0.12, vol: 0.03, type: 'bandpass', freq: 500, to: 1500, q: 0.7 }),
  launch: () => noise({ len: 0.5, vol: 0.06, type: 'bandpass', freq: 400, to: 2400, q: 0.6 }),
  flash: () => {
    noise({ len: 0.6, vol: 0.18, type: 'highpass', freq: 600, to: 3000 })
    tone(3400, ctx.currentTime + 0.1, 0.9, 0.02, 'sine', 3300)
  },
}

// ---------- the loop ----------

// A minor bassline with a ticking hi-hat and the odd arpeggio, scheduled a
// little ahead of time. Faster and brighter for bosses.
let musicTimer = null,
  nextNote = 0,
  stepN = 0,
  mood = 'raid'
const BASS = {
  raid: [55, 55, 65.4, 55, 49, 49, 58.3, 49],
  boss: [41.2, 41.2, 49, 41.2, 46.2, 46.2, 55, 61.7],
  calm: [55, 0, 65.4, 0, 49, 0, 43.7, 0],
}
export function startMusic(kind = 'raid') {
  mood = kind
  if (!ready() || musicTimer) return
  nextNote = ctx.currentTime + 0.05
  stepN = 0
  musicTimer = setInterval(schedule, 60)
}
export function setMood(kind) {
  mood = kind
}
export function stopMusic() {
  clearInterval(musicTimer)
  musicTimer = null
}
function schedule() {
  if (!ready()) return
  const beat = mood === 'boss' ? 0.115 : mood === 'calm' ? 0.24 : 0.14
  while (nextNote < ctx.currentTime + 0.2) {
    const t = nextNote
    const line = BASS[mood] || BASS.raid
    const f = line[Math.floor(stepN / 2) % line.length]
    if (f && stepN % 2 === 0) bassAt(f, t, beat * 1.8)
    if (mood !== 'calm') hatAt(t, stepN % 4 === 2 ? 0.02 : 0.008)
    if (mood !== 'calm' && stepN % 16 === 8) kickAt(t)
    if (stepN % 32 >= 24 && stepN % 2 === 0 && f) arpAt(f * 8 * [1, 1.2, 1.5, 2][(stepN / 2) % 4], t, beat)
    nextNote += beat
    stepN++
  }
}
function bassAt(f, t, len) {
  const osc = ctx.createOscillator(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(f, t)
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(mood === 'boss' ? 900 : 500, t)
  filter.frequency.exponentialRampToValueAtTime(140, t + len)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(0.05, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len)
  osc.connect(filter).connect(gain).connect(master)
  osc.start(t)
  osc.stop(t + len + 0.02)
}
function hatAt(t, vol) {
  if (!noiseBuf) return noise({ len: 0.01, vol: 0.0002, at: t - ctx.currentTime })
  const src = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain()
  src.buffer = noiseBuf
  filter.type = 'highpass'
  filter.frequency.value = 7000
  gain.gain.setValueAtTime(vol, t)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04)
  src.connect(filter).connect(gain).connect(master)
  src.start(t, Math.random())
  src.stop(t + 0.05)
}
function kickAt(t) {
  const osc = ctx.createOscillator(),
    gain = ctx.createGain()
  osc.frequency.setValueAtTime(120, t)
  osc.frequency.exponentialRampToValueAtTime(40, t + 0.15)
  gain.gain.setValueAtTime(0.08, t)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
  osc.connect(gain).connect(master)
  osc.start(t)
  osc.stop(t + 0.2)
}
function arpAt(f, t, len) {
  const osc = ctx.createOscillator(),
    gain = ctx.createGain()
  osc.type = 'square'
  osc.frequency.setValueAtTime(f, t)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(0.008, t + 0.005)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len)
  osc.connect(gain).connect(master)
  osc.start(t)
  osc.stop(t + len + 0.02)
}
