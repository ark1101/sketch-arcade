// Small synthesized sounds: a crunch for the spade, filtered noise for the
// surf, a thud when part of the castle slumps. Nothing plays until the player
// has touched the page.
let ctx = null,
  enabled = false,
  noiseBuf = null
const cues = {
  tick: { notes: [880], wave: 'triangle', len: 0.04, vol: 0.03 },
  undo: { notes: [440, 330], wave: 'triangle', len: 0.06, vol: 0.03 },
  nope: { notes: [196], wave: 'square', len: 0.07, vol: 0.025 },
  go: { notes: [523, 784], wave: 'triangle', len: 0.08, vol: 0.035 },
  pause: { notes: [659, 784, 988], wave: 'triangle', len: 0.08, vol: 0.04 },
  slump: { notes: [150, 110], wave: 'square', len: 0.07, vol: 0.03 },
  good: { notes: [523, 659, 784, 1047, 1319], wave: 'triangle', len: 0.1, vol: 0.04 },
  okay: { notes: [523, 659, 587], wave: 'triangle', len: 0.12, vol: 0.035 },
  bad: { notes: [330, 262, 196], wave: 'sawtooth', len: 0.16, vol: 0.035 },
}
export function setSound(on) {
  enabled = on
  if (on) unlock()
}
export function unlock() {
  if (!enabled) return
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  } catch {
    enabled = false
  }
}
const ready = () => enabled && ctx && ctx.state === 'running'

export function sound(name) {
  if (!ready()) return
  const cue = cues[name] || cues.tick
  cue.notes.forEach((f, i) => {
    const t = ctx.currentTime + i * cue.len * 0.9
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    osc.type = cue.wave
    osc.frequency.setValueAtTime(f, t)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(cue.vol, t + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + cue.len)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + cue.len + 0.02)
  })
}

// Filtered white noise: `type` and `freq` shape it, `to` sweeps the filter.
function noise({ len, vol, type = 'bandpass', freq = 1000, to = freq, q = 1, at = 0 }) {
  if (!ready()) return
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
  gain.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, len / 4))
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len)
  src.connect(filter).connect(gain).connect(ctx.destination)
  src.start(t, Math.random())
  src.stop(t + len + 0.05)
}

// A wave rushing up the sand, and a spadeful of sand.
export const surf = (big = 1) => noise({ len: 1.6, vol: 0.05 * big, type: 'lowpass', freq: 900, to: 2400, q: 0.7 })
export const wash = () => noise({ len: 1.2, vol: 0.03, type: 'bandpass', freq: 1800, to: 700, q: 0.6, at: 0.1 })
export const crunch = () => {
  noise({ len: 0.09, vol: 0.06, type: 'bandpass', freq: 2200, to: 1200, q: 1.5 })
  noise({ len: 0.12, vol: 0.04, type: 'lowpass', freq: 500, to: 200, q: 1, at: 0.05 })
}
