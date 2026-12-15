// Seeds and a small random number generator. Every area plays out the same
// way from the same inputs, so a run can be replayed exactly.

export function hashString(text) {
  // FNV-1a, 32 bit.
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

// mulberry32: tiny, fast and identical in every browser.
export function rng(seed) {
  let a = hashString(String(seed))
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const pick = (r, list) => list[Math.floor(r() * list.length)]
