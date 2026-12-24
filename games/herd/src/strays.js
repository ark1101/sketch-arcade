// Who's gone off on their own? Only for pointing them out: the flock's rules
// (flock.js) know nothing of it. Two sheep are together when they're close, and
// not on either side of a fence with ground between them.
import { fenceY } from './field.js'
import { beyond } from './flock.js'

const APART = 44, // farther than this from every other sheep in a group is on their own
  ACROSS = 24, // the same, with a fence between
  FEW = 5 // more than this many isn't a stray, it's half the flock

const side = (field, s) => field.fences.reduce((n, f) => n + (s.y < fenceY(f, s.x) ? 1 : 0), 0)

// The numbers of the sheep to point at.
export function strays(field, herd) {
  const out = herd.sheep.map((s, i) => ({ s, i, side: side(field, s) })).filter(({ s }) => !s.penned)
  const home = herd.sheep.length - out.length
  // Most are in: whoever's left is worth pointing at.
  if (home >= herd.sheep.length / 2) return out.length <= FEW ? out.map((o) => o.i) : []
  const groups = []
  const left = new Set(out)
  for (const first of out) {
    if (!left.delete(first)) continue
    const group = [first]
    for (const a of group)
      for (const b of left)
        if (Math.hypot(a.s.x - b.s.x, a.s.y - b.s.y) < (a.side === b.side ? APART : ACROSS)) {
          left.delete(b)
          group.push(b)
        }
    groups.push(group)
  }
  groups.sort((a, b) => b.length - a.length)
  const alone = groups.slice(1).flat()
  return alone.length <= FEW ? alone.map((o) => o.i).sort((a, b) => a - b) : []
}

// How many are through the gate the flock is making for.
export const through = (field, herd) => {
  const f = field.fences[herd.gate]
  return f ? herd.sheep.filter((s) => s.penned || beyond(f, s)).length : herd.sheep.filter((s) => s.penned).length
}
