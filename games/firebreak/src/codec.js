// Packs the dug cells of both phases into a share link. Each phase is sorted,
// stored as gaps between cells, and each gap written in URL-safe base64 with
// five bits per character and a "more" bit, so a straight break costs about
// one character a cell. A dot separates the phases, and is left out when the
// second phase dug nothing, so a link never ends in punctuation.
import { N } from './land.js'

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

function packPhase(cells) {
  let out = '',
    prev = -1
  for (const c of [...new Set(cells)].sort((a, b) => a - b)) {
    let gap = c - prev - 1
    prev = c
    do {
      const bits = gap & 31
      gap >>>= 5
      out += ABC[bits | (gap ? 32 : 0)]
    } while (gap)
  }
  return out
}

function unpackPhase(text) {
  const cells = []
  let prev = -1,
    gap = 0,
    shift = 0
  for (const ch of text) {
    const v = ABC.indexOf(ch)
    if (v < 0) return null
    gap |= (v & 31) << shift
    shift += 5
    if (v & 32) {
      if (shift > 15) return null
      continue
    }
    prev += gap + 1
    if (prev >= N) return null
    cells.push(prev)
    gap = 0
    shift = 0
  }
  return shift ? null : cells
}

export function encodeDigs(digs1, digs2) {
  const b = packPhase(digs2)
  return packPhase(digs1) + (b ? '.' + b : '')
}

export function decodeDigs(code) {
  const parts = String(code || '').split('.')
  if (parts.length > 2) return null
  const a = unpackPhase(parts[0]),
    b = unpackPhase(parts[1] || '')
  return a && b ? [a, b] : null
}
