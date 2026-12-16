// Packs a run's input log into a share link: the version mark "2~", then for
// each entry its tick gap and command together in one varint (five bits a
// character plus a "more" bit). Links from the old drawn-line Downhill don't
// start with the mark, and are refused rather than skied wrongly.
import { STANCE, BRAKE } from './ski.js'

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
export const PREFIX = '2~'
const KINDS = STANCE + BRAKE + 1

function varint(z) {
  let out = ''
  do {
    const bits = z & 31
    z = Math.floor(z / 32)
    out += ABC[bits | (z ? 32 : 0)]
  } while (z)
  return out
}

export function encodeLog(log) {
  let out = PREFIX,
    t = 0
  for (const [tick, c] of log) {
    out += varint((tick - t) * KINDS + c)
    t = tick
  }
  return out
}

export function decodeLog(code) {
  if (typeof code !== 'string' || !code.startsWith(PREFIX) || code.length > 8000) return null
  const log = []
  let t = 0,
    z = 0,
    shift = 1
  for (const ch of code.slice(PREFIX.length)) {
    const v = ABC.indexOf(ch)
    if (v < 0) return null
    z += (v & 31) * shift
    shift *= 32
    if (v & 32) {
      if (shift > 2 ** 25) return null
      continue
    }
    t += Math.floor(z / KINDS)
    log.push([t, z % KINDS])
    z = 0
    shift = 1
  }
  return shift === 1 ? log : null
}
