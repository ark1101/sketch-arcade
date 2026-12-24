// The arcade's sound desk. Every cue on a page, the hub's and the games' alike,
// goes through here:
//
//   voice -> sfx or music bus -> master (the volume) -> limiter -> speakers
//
// There is one AudioContext per page. It is made on the first tap or key press,
// never before (browsers insist, and nobody likes a page that starts beeping),
// and it rests while the page is hidden or the sound is off. Where there is no
// Web Audio at all, every call here simply does nothing.
import { read, write } from './store.js'

// ---------- the setting: one volume for the whole arcade ----------

export const LEVELS = ['full', 'quiet', 'off']
const GAIN = { full: 1, quiet: 0.32, off: 0 } // quiet sounds about half as loud

export const nextLevel = (level) => LEVELS[(LEVELS.indexOf(level) + 1) % LEVELS.length]

// `arcade:volume` holds the level. `arcade:sound` is the on/off switch from
// before there were levels; it's still written, so a page kept open (or
// offline) from back then follows along. When the two disagree, such a page
// was the last to speak, so its on or off wins.
export function levelFrom(volume, sound) {
  if (sound === false) return 'off'
  const level = LEVELS.includes(volume) ? volume : 'full'
  return sound === true && level === 'off' ? 'full' : level
}

let before = null // a game's own switch from before the shared one (see honour)
const saved = () => levelFrom(read('arcade:volume'), read('arcade:sound') ?? (before ? read(before) : null))
let level = saved()
const listeners = new Set()

export const getLevel = () => level
// Calls back whenever the level changes, here or in another tab.
export const onLevel = (fn) => listeners.add(fn)

function apply(next) {
  if (next === level) return
  level = next
  if (level !== 'off') unlock()
  if (ctx) {
    master.gain.setTargetAtTime(GAIN[level], ctx.currentTime, 0.015)
    // Let the fade finish, then rest.
    if (level === 'off') setTimeout(rest, 120)
  }
  for (const fn of listeners) fn(level)
}
export function setLevel(next) {
  if (!LEVELS.includes(next)) return
  write('arcade:volume', next)
  write('arcade:sound', next !== 'off')
  apply(next)
}
export const cycleLevel = () => setLevel(nextLevel(level))

// The on/off form of the same setting.
export const setSound = (on) => (on ? level === 'off' && setLevel('full') : setLevel('off'))
export const isOn = () => level !== 'off'

// Games used to keep a switch each (`herd:sound`). Someone who turned one off
// back then, and hasn't touched the shared one since, still has it off.
export function honour(old) {
  before = old
  if (read('arcade:volume') == null && read('arcade:sound') == null) apply(saved())
}

// ---------- the context ----------

let ctx = null,
  master = null,
  noiseBuf = null,
  wakeUntil = 0
const buses = {}

function build() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext
  if (!AC) return false
  const c = new AC()
  const limiter = c.createDynamicsCompressor()
  // Browsers follow a compressor with a fixed lift; with these numbers it's
  // about 7 dB, and the loudest pile-up still lands below clipping.
  limiter.threshold.value = -14
  limiter.knee.value = 8
  limiter.ratio.value = 12
  limiter.attack.value = 0.002
  limiter.release.value = 0.15
  master = c.createGain()
  master.gain.value = GAIN[level]
  master.connect(limiter)
  limiter.connect(c.destination)
  for (const name of ['sfx', 'music']) {
    buses[name] = c.createGain()
    buses[name].connect(master)
  }
  // Two seconds of white noise, shared by every hiss, thud and crackle.
  noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
  const d = noiseBuf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  ctx = c
  return true
}

const hidden = () => !!globalThis.document?.hidden
const quietly = (promise) => promise?.catch?.(() => {})

// Starts the sound. Safe to call at any time: before the first gesture, or
// with the sound off, it does nothing. Phones also stop a context behind our
// back (a call, Siri, another app), so every gesture checks it's still going.
export function unlock() {
  if (level === 'off' || hidden() || globalThis.navigator?.userActivation?.hasBeenActive === false) return
  try {
    if (!ctx && !build()) return
    if (ctx.state === 'running') return
    // Cues left waiting by a start that never happened are old news by now.
    if (performance.now() > wakeUntil) for (const v of voices.sfx) v.free()
    // It takes a moment to start; cues asked for meanwhile wait for it, so the
    // very first tap is heard too.
    wakeUntil = performance.now() + 600
    quietly(ctx.resume())
  } catch {
    /* no sound to be had: play on in silence */
  }
}

// Hidden, or turned off: stop the clock, and save the battery.
function rest() {
  if (!ctx || (level !== 'off' && !hidden())) return
  wakeUntil = 0
  try {
    quietly(ctx.suspend())
  } catch {
    /* already closed */
  }
}
function back() {
  if (hidden()) return rest()
  if (!ctx || level === 'off') return
  try {
    if (ctx.state !== 'running') quietly(ctx.resume())
  } catch {
    /* the next tap tries again */
  }
}

if (globalThis.document && globalThis.addEventListener) {
  // Which events count as "the visitor acted" differs between browsers, so
  // listen to all of them, ahead of the page's own handlers.
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, unlock, { capture: true, passive: true })
  document.addEventListener('visibilitychange', back)
  addEventListener('pageshow', (e) => {
    // Coming back with the Back button: another page may have changed the level.
    if (e.persisted) apply(saved())
    back()
  })
  addEventListener('storage', (e) => {
    if (e.key == null || e.key === 'arcade:volume' || e.key === 'arcade:sound') apply(saved())
  })
}

export const ready = () => !!ctx && level !== 'off' && (ctx.state === 'running' || performance.now() < wakeUntil)

// ---------- voices ----------

// The most that may sound (or be waiting to) at once, per bus. Past that, the
// voice closest to its end makes room.
export const CAP = { sfx: 32, music: 20 }
const voices = { sfx: new Set(), music: new Set() }
export const voiceCount = () => voices.sfx.size + voices.music.size

function retire(set, v) {
  set.delete(v)
  const t = ctx.currentTime
  if (v.start > t) return v.free()
  if (!v.env.gain.cancelAndHoldAtTime) return v.src.stop(t)
  v.env.gain.cancelAndHoldAtTime(t)
  v.env.gain.setTargetAtTime(0, t, 0.005)
  v.src.stop(t + 0.04)
}

// Wires source -> (filter) -> envelope -> bus, and unplugs it all afterwards.
// The envelope is a quick rise and a long natural fall, both exponential.
function voice(src, { bus, t, len, vol, attack, filter }) {
  const set = voices[bus]
  if (set.size >= CAP[bus]) retire(set, [...set].reduce((a, b) => (b.end < a.end ? b : a)))
  const env = ctx.createGain()
  const nodes = [src, env]
  env.gain.value = 0 // or a source that starts a hair early clicks at full gain
  env.gain.setValueAtTime(vol / 400, t)
  env.gain.exponentialRampToValueAtTime(vol, t + attack)
  env.gain.exponentialRampToValueAtTime(vol / 400, t + len)
  if (filter) {
    const f = ctx.createBiquadFilter()
    f.type = filter.type
    f.Q.value = filter.q ?? 1
    f.frequency.setValueAtTime(filter.freq, t)
    if (filter.to) f.frequency.exponentialRampToValueAtTime(filter.to, t + len)
    src.connect(f)
    f.connect(env)
    nodes.push(f)
  } else src.connect(env)
  env.connect(buses[bus])
  const v = { src, env, start: t, end: t + len }
  v.free = () => {
    set.delete(v)
    for (const n of nodes) n.disconnect()
  }
  src.onended = v.free
  set.add(v)
  return v
}

// A thin 25% pulse, the reedy lead of the old consoles.
let pulse = null
function setWave(osc, wave) {
  if (wave !== 'pulse') return void (osc.type = wave)
  if (pulse?.ctx !== ctx) {
    const n = 24
    const real = new Float32Array(n),
      imag = new Float32Array(n)
    for (let i = 1; i < n; i++) real[i] = (Math.sin(i * Math.PI * 0.25) * 2) / (i * Math.PI)
    pulse = { ctx, wave: ctx.createPeriodicWave(real, imag) }
  }
  osc.setPeriodicWave(pulse.wave)
}

// One note. `to` slides the pitch; `at` is seconds from now, or give the
// exact `when` on the context's clock.
export function tone({ freq, to, len, vol, wave = 'triangle', at = 0, when, attack = 0.006, bus = 'sfx', filter }) {
  if (!ready()) return
  const t = when ?? ctx.currentTime + at
  const osc = ctx.createOscillator()
  setWave(osc, wave)
  osc.frequency.setValueAtTime(freq, t)
  if (to && to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + len)
  voice(osc, { bus, t, len, vol, attack: Math.min(attack, len / 3), filter })
  osc.start(t)
  osc.stop(t + len + 0.02)
}

// Filtered white noise: `type` and `freq` shape it, `to` sweeps the filter.
export function noise({ len, vol, type = 'bandpass', freq = 1000, to, q = 1, at = 0, when, attack = 0.02, bus = 'sfx' }) {
  if (!ready()) return
  const t = when ?? ctx.currentTime + at
  const src = ctx.createBufferSource()
  src.buffer = noiseBuf
  src.loop = true
  voice(src, { bus, t, len, vol, attack: Math.min(attack, len / 4), filter: { type, freq, to, q } })
  src.start(t, Math.random() * 1.9)
  src.stop(t + len + 0.02)
}

// ---------- cues and tunes ----------

// A cue is a few notes in a row: { notes, wave, len, vol }. A note is a pitch
// in Hz, 0 for a rest, or [a, b] for a chord. Optional:
//   gap    seconds from one note to the next (0.9 of len)
//   hold   the last note rings this many times longer
//   to     every note slides to this multiple of its pitch
//   after  seconds to wait before the first note
// A list plays its parts together, for a tune over a bass; a part can also be
// a function of the seconds to wait, for a hiss or a thud along with them.
export function play(cue, at = 0) {
  if (!ready()) return
  const t0 = ctx.currentTime + at
  for (const part of [cue].flat()) {
    if (typeof part === 'function') {
      part(at)
      continue
    }
    const { notes, wave, len, vol, gap = len * 0.9, hold = 1, to = 1, after = 0 } = part
    notes.forEach((note, i) => {
      const long = i === notes.length - 1 ? len * hold : len
      for (const f of [note].flat()) if (f) tone({ freq: f, to: f * to, len: long, vol, wave, when: t0 + after + i * gap })
    })
  }
}

// The interface sounds every game shares.
export const UI = {
  tick: { notes: [880], wave: 'triangle', len: 0.05, vol: 0.03 },
  undo: { notes: [440, 330], wave: 'triangle', len: 0.07, vol: 0.03 },
  nope: { notes: [196], wave: 'square', len: 0.09, vol: 0.025 },
}

// A new best, whatever the game: its own happy tune, then the same twinkle
// everywhere, so it's known for what it is on every machine.
export const newBest = (good, after) => [good, { notes: [1568, 2093, 2637, 3136], wave: 'pulse', len: 0.07, vol: 0.02, hold: 5, after }].flat()

// A game's `sound(name)`: plays the cue of that name. The same cue asked for
// several times at once (three sheep through the gate together) comes out as a
// quick run rather than one loud clump, and only the first few of them.
const SPACING = 0.045
export function cuePlayer(cues, fallback = 'tick') {
  const last = new Map()
  const sound = (name) => {
    if (!ready()) return
    const t = ctx.currentTime
    const at = Math.max(0, (last.get(name) ?? -1) + SPACING - t)
    if (at > SPACING * 3.5) return
    last.set(name, t + at)
    play(cues[name] || cues[fallback], at)
  }
  sound.names = Object.keys(cues)
  return sound
}

// A tune: calls `step(n, when)` a little ahead of time for each step, which
// answers how many seconds the step lasts. Stops when you call what it
// returns. It keeps its place while the sound is off or the page is away.
export function loop(step) {
  let next = 0,
    n = 0
  const run = () => {
    if (!ready()) return
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05
    while (next < ctx.currentTime + 0.25) next += step(n++, next)
  }
  const timer = setInterval(run, 50)
  run()
  return () => {
    clearInterval(timer)
    for (const v of voices.music) retire(voices.music, v)
  }
}
