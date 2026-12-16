// Packs a fight's input log into a share link. The code starts with "2~" (the
// second version of Firebreak, where the crew digs while the fire burns);
// links from the old two-phase version don't, and are refused rather than
// replayed wrongly. Each entry is a header, the ticks since the last entry
// times three plus its kind (mark, unmark, drop), then the cell as a step from
// the last cell, since a stroke's cells sit side by side. Numbers are
// varints: five bits per character plus a "more" bit, signed ones
// zigzag-coded.
import { HEAD } from './fire.js'

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
export const PREFIX = '2~'
// The longest code the hi-score board takes.
export const MAX_CODE = 8000

function uvar(z) {
  let out = ''
  do {
    const bits = z & 31
    z = Math.floor(z / 32)
    out += ABC[bits | (z ? 32 : 0)]
  } while (z)
  return out
}
const svar = (v) => uvar(v >= 0 ? v * 2 : -v * 2 - 1)

export function encodeLog(log) {
  let out = PREFIX,
    t = HEAD,
    c = 0
  for (const [tick, kind, cell] of log) {
    out += uvar((tick - t) * 3 + kind) + svar(cell - c)
    t = tick
    c = cell
  }
  return out
}

export function decodeLog(code) {
  code = String(code ?? '')
  if (!code.startsWith(PREFIX) || code.length > MAX_CODE) return null
  const v = [...code.slice(PREFIX.length)].map((ch) => ABC.indexOf(ch))
  if (v.some((x) => x < 0)) return null
  let i = 0
  const next = () => {
    let z = 0,
      mul = 1
    for (;;) {
      if (i >= v.length || mul > 32 ** 4) return null
      const x = v[i++]
      z += (x & 31) * mul
      mul *= 32
      if (!(x & 32)) return z
    }
  }
  const log = []
  let t = HEAD,
    c = 0
  while (i < v.length) {
    const h = next(),
      d = next()
    if (h == null || d == null) return null
    const kind = h % 3
    t += (h - kind) / 3
    c += d & 1 ? -(d + 1) / 2 : d / 2
    log.push([t, kind, c])
  }
  return log
}
