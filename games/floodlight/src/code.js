// Arcade runs as share codes, for the hi-score board: the difficulty, the
// upgrades carried, and every attempt's input log (a continue is a fresh
// attempt at the same area), packed into bits and written in URL-safe base64.
//
//   version 4 · hard 1 · mag 2 · reload 1 · plates 2 · flash 1 · sight 1
//   attempts (n), then for each: entries (n), then for each entry:
//     ticks since the last entry (n) · duck flips 1 · flash 1 · shots (n),
//     then each shot: x 9 · y 8
//
// (n) is a varint: five bits at a time, low first, each with a "more" bit.
import { AW, AH } from './pixel.js'

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const VERSION = 1
// Generous ceilings, so a hand-made code can't ask the server for a huge replay.
export const MAX_ATTEMPTS = 40
const MAX_ENTRIES = 20000
const MAX_SHOTS = 8
const onScreen = (v, size) => Math.max(0, Math.min(size - 1, Math.round(v)))

function writer() {
  const bits = []
  const w = {
    put(v, n) {
      for (let i = 0; i < n; i++) bits.push((v >> i) & 1)
    },
    num(v) {
      do {
        w.put(v & 31, 5)
        v = Math.floor(v / 32)
        w.put(v ? 1 : 0, 1)
      } while (v)
    },
    text() {
      let s = ''
      for (let i = 0; i < bits.length; i += 6) {
        let c = 0
        for (let j = 0; j < 6; j++) c |= (bits[i + j] || 0) << j
        s += B64[c]
      }
      return s
    },
  }
  return w
}

function reader(text) {
  const bits = []
  for (const ch of text) {
    const c = B64.indexOf(ch)
    if (c < 0) throw new Error('bad character')
    for (let j = 0; j < 6; j++) bits.push((c >> j) & 1)
  }
  let at = 0
  const r = {
    get(n) {
      if (at + n > bits.length) throw new Error('too short')
      let v = 0
      for (let i = 0; i < n; i++) v |= bits[at++] << i
      return v
    },
    num() {
      let v = 0,
        scale = 1
      for (let k = 0; k < 7; k++) {
        v += r.get(5) * scale
        scale *= 32
        if (!r.get(1)) return v
      }
      throw new Error('number too long')
    },
    // Only zero padding may follow the last field.
    end() {
      if (bits.length - at >= 6 || bits.slice(at).some(Boolean)) throw new Error('trailing data')
    },
  }
  return r
}

// { mode: 'normal' | 'hard', up: { mag, reload, plates, flash, sight }, attempts: [log, ...] }
export function encodeRun({ mode, up = {}, attempts }) {
  const w = writer()
  w.put(VERSION, 4)
  w.put(mode === 'hard' ? 1 : 0, 1)
  w.put(up.mag || 0, 2)
  w.put(up.reload || 0, 1)
  w.put(up.plates || 0, 2)
  w.put(up.flash || 0, 1)
  w.put(up.sight || 0, 1)
  w.num(attempts.length)
  for (const log of attempts) {
    w.num(log.length)
    let last = 0,
      duck = false
    for (const [tick, entry] of log) {
      w.num(tick - last)
      last = tick
      const flip = 'duck' in entry && entry.duck !== duck
      if (flip) duck = entry.duck
      w.put(flip ? 1 : 0, 1)
      w.put(entry.flash ? 1 : 0, 1)
      const shots = entry.shots || []
      w.num(shots.length)
      // The sim puts every shot on the screen, so a replay of these lands the same.
      for (const [x, y] of shots) {
        w.put(onScreen(x, AW), 9)
        w.put(onScreen(y, AH), 8)
      }
    }
  }
  return w.text()
}

// The run a code describes, or null if it isn't one this page could have made.
export function decodeRun(text) {
  try {
    const r = reader(text)
    if (r.get(4) !== VERSION) return null
    const mode = r.get(1) ? 'hard' : 'normal'
    const up = { mag: r.get(2), reload: r.get(1), plates: r.get(2), flash: r.get(1), sight: r.get(1) }
    const n = r.num()
    if (n < 1 || n > MAX_ATTEMPTS) return null
    const attempts = []
    let total = 0
    for (let a = 0; a < n; a++) {
      const len = r.num()
      total += len
      if (total > MAX_ENTRIES) return null
      const log = []
      let tick = 0,
        duck = false
      for (let i = 0; i < len; i++) {
        const dt = r.num()
        if (dt < 1) return null
        tick += dt
        const entry = {}
        if (r.get(1)) entry.duck = duck = !duck
        if (r.get(1)) entry.flash = true
        const k = r.num()
        if (k > MAX_SHOTS) return null
        if (k) {
          entry.shots = []
          for (let s = 0; s < k; s++) {
            const x = r.get(9),
              y = r.get(8)
            if (x >= AW || y >= AH) return null
            entry.shots.push([x, y])
          }
        }
        // The recorder never writes an empty entry.
        if (!Object.keys(entry).length) return null
        log.push([tick, entry])
      }
      attempts.push(log)
    }
    r.end()
    return { mode, up, attempts }
  } catch {
    return null
  }
}
