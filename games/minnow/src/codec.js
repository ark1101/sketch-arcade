// Packs a swim's input log into a share link. The code starts with "2~" (the
// second version of Minnow, where you steer live); links from the drawn-path
// version don't, and are refused rather than swum wrongly. Each entry is a
// header, the ticks since the last entry times three plus its kind (0: swim
// to a point, 1: hover, 2: dart), and for a swim, how far the point moved from
// the last one. Numbers are varints: five bits per character plus a "more"
// bit, signed ones zigzag-coded.
import { STOP, DART } from './swim.js'

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
export const PREFIX = '2~'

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
    t = 0,
    x = 0,
    y = 0
  for (const e of log) {
    const kind = e[1] === STOP ? 1 : e[1] === DART ? 2 : 0
    out += uvar((e[0] - t) * 3 + kind)
    t = e[0]
    if (!kind) {
      out += svar(e[1] - x) + svar(e[2] - y)
      x = e[1]
      y = e[2]
    }
  }
  return out
}

export function decodeLog(code) {
  code = String(code || '')
  if (!code.startsWith(PREFIX) || code.length > 8000) return null
  const v = [...code.slice(PREFIX.length)].map((c) => ABC.indexOf(c))
  if (v.some((c) => c < 0)) return null
  let i = 0
  const next = () => {
    let z = 0,
      mul = 1
    for (;;) {
      if (i >= v.length || mul > 32 ** 4) return null
      const c = v[i++]
      z += (c & 31) * mul
      mul *= 32
      if (!(c & 32)) return z
    }
  }
  const snext = () => {
    const z = next()
    return z == null ? null : z & 1 ? -(z + 1) / 2 : z / 2
  }
  const log = []
  let t = 0,
    x = 0,
    y = 0
  while (i < v.length) {
    const h = next()
    if (h == null) return null
    const kind = h % 3
    t += (h - kind) / 3
    if (kind === 1) log.push([t, STOP])
    else if (kind === 2) log.push([t, DART])
    else {
      const dx = snext(),
        dy = snext()
      if (dx == null || dy == null) return null
      x += dx
      y += dy
      log.push([t, x, y])
    }
  }
  return log
}
