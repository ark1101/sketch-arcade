// Working out a trench before it's dug: how far the spade will go, where the
// stream will run once it's there, and what the next wave will touch. Nothing
// here changes the tide. It runs the real rules (tide.js) on copies, so a plan
// can't promise anything the sea won't do.
import { GW, CELL, WAVE_TICKS, idx } from './beach.js'
import { dig, step, pathLength, MAX_POINTS, WET } from './tide.js'
import { simplify } from './codec.js'

export const MIN_TRENCH = 6 // pixels; anything shorter is a slip of the hand
export const cost = (p) => Math.max(4, pathLength(p))

// A line cut off where the spade runs out.
export function within(points, left) {
  const out = [points[0]]
  for (let i = 1; i < points.length && left > 0; i++) {
    const [ax, ay] = points[i - 1],
      [bx, by] = points[i]
    const d = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2)
    const k = d > left ? left / d : 1
    out.push([ax + (bx - ax) * k, ay + (by - ay) * k])
    left -= d
  }
  return out
}

// A stroke, or a row of bends set with the keys, as a trench the share code
// takes: whole pixels, only the points that turn it, and no longer than what's
// left of the spade. Null if there's too little of it to dig.
export function trench(points, left) {
  let p = within(simplify(points, 1.2).slice(0, MAX_POINTS), left).map(([x, y]) => [Math.round(x), Math.round(y)])
  // Rounding can nudge it a hair over what's left: draw the end back a little.
  while (p.length > 1 && cost(p) > left + 0.5) {
    const [ax, ay] = p[p.length - 2],
      [bx, by] = p[p.length - 1]
    const d = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2)
    const back = cost(p) - left + 1
    p = p.slice(0, -1)
    if (d > back + 1) p.push([Math.round(ax + ((bx - ax) * (d - back)) / d), Math.round(ay + ((by - ay) * (d - back)) / d)])
  }
  return p.length > 1 && pathLength(p) >= MIN_TRENCH ? p : null
}

// Where a spot is, from the castle, in steps of the arrow keys: for the ones
// who hear the beach rather than see it.
export const STEP = 4
export function whereabouts(b, [x, y]) {
  const box = b.castleBox
  const dx = x < box.x0 * CELL ? x - box.x0 * CELL : x > (box.x1 + 1) * CELL ? x - (box.x1 + 1) * CELL : 0,
    dy = y < box.y0 * CELL ? y - box.y0 * CELL : y > (box.y1 + 1) * CELL ? y - (box.y1 + 1) * CELL : 0
  if (!dx && !dy) return 'on the castle'
  const say = (d, less, more) => (d ? Math.max(1, Math.round(Math.abs(d) / STEP)) + ' ' + (d < 0 ? less : more) : '')
  return [say(dx, 'left', 'right'), say(dy, 'up', 'down')].filter(Boolean).join(' and ') + ' from the castle'
}

// ---------- which way trouble comes from ----------

export const SIDES = ['front', 'back', 'left', 'right']
// The four cells next to one, with the side of the castle each is on: the
// front faces the sea.
const ROUND = [
  [0, 1, 'front'],
  [0, -1, 'back'],
  [-1, 0, 'left'],
  [1, 0, 'right'],
]

// How many cells of the castle's outside stand next to a marked cell, by side.
export function touches(b, castle, mask) {
  const hit = { front: 0, back: 0, left: 0, right: 0 }
  const box = b.castleBox
  for (let y = box.y0; y <= box.y1; y++)
    for (let x = box.x0; x <= box.x1; x++) {
      if (castle[idx(x, y)] <= 0) continue
      for (const [dx, dy, side] of ROUND) {
        const j = idx(x + dx, y + dy)
        if (castle[j] <= 0 && mask[j]) hit[side]++
      }
    }
  return hit
}
export const sidesHit = (hit) => SIDES.filter((s) => hit[s])

// ---------- where the stream will run ----------

// The stream alone, for as long as one wave lasts, with the trenches dug and
// the sea held at low tide. `run(n)` moves it on n ticks, so a page can do a
// little at a time. `cells` are the ones it has wetted so far, and `hit` counts
// the castle's cells it has eaten into, by side.
export function foresee(b, t, drafts) {
  const N = t.water.length
  const low = b.tide[t.wave].low
  const calm = { ...b, tide: b.tide.map(() => ({ low, peak: low, surges: [low, low, low] })) }
  const s = { ...t, events: [], paths: t.paths.slice() }
  for (const k of ['height', 'water', 'castle', 'fx', 'fy', 'wet', 'trench', 'heap']) s[k] = t[k].slice()
  for (const k of ['sea', 'queue', 'cols', 'dW']) s[k] = null
  const fits = dig(calm, s, drafts)
  const start = s.castle.slice()
  const salt = new Uint8Array(N) // where the sea has been: that's the wave's business
  const f = {
    cells: new Uint8Array(N), // wetted by the stream, not by the sea
    fx: s.fx,
    fy: s.fy,
    hit: { front: 0, back: 0, left: 0, right: 0 },
    left: fits ? WAVE_TICKS : 0,
    run(n) {
      for (; n > 0 && f.left > 0; n--, f.left--) {
        step(calm, s)
        for (let i = 0; i < N; i++) if (s.sea[i]) salt[i] = 1
        // Every tick, and the most it comes to: water that eats at the castle
        // and then drains away has still eaten at it.
        const now = eaten(b, start, s, salt)
        for (const side of SIDES) f.hit[side] = Math.max(f.hit[side], now[side])
      }
      for (let i = 0; i < N; i++) f.cells[i] |= s.water[i] > WET && !salt[i] ? 1 : 0
      return f.left <= 0
    },
  }
  return f
}

// The sides on which the castle has lost sand to fresh water standing by it.
function eaten(b, castle, s, salt) {
  const hit = { front: 0, back: 0, left: 0, right: 0 }
  const box = b.castleBox
  for (let y = box.y0; y <= box.y1; y++)
    for (let x = box.x0; x <= box.x1; x++) {
      const i = idx(x, y)
      if (s.castle[i] > castle[i] - 0.02) continue
      for (const [dx, dy, side] of ROUND) {
        const j = idx(x + dx, y + dy)
        if (castle[j] <= 0 && s.water[j] > WET && !salt[j]) hit[side]++
      }
    }
  return hit
}

// ---------- in words ----------

const list = (names) => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1])

const NAME = { front: 'front', back: 'back', left: 'left side', right: 'right side' }
const named = (sides) => list(sides.map((s) => NAME[s]))

// Whether a wave that gets to these cells will be leaning on a wall. Walls wear
// down, so one that stops the wave now may not stop all three surges.
export function leansOn(heap, reach) {
  for (let i = GW; i < heap.length - GW; i++) if (heap[i] > 0 && !reach[i] && (reach[i - 1] || reach[i + 1] || reach[i - GW] || reach[i + GW])) return true
  return false
}

// How a plan looks, in two short lines: { wave, stream }, each { ok, text }.
// `stream` is null until its forecast is done.
export function outlook(wave, waveHit, stream, leaning = false) {
  const w = sidesHit(waveHit)
  // A wall that gives, or a castle that crumbles on three sides, lets it further in.
  const least = leaning || w.length > 2 ? 'at least ' : ''
  const out = {
    wave: { ok: !w.length, text: w.length ? `Wave ${wave} reaches ${least}the ${named(w)}` : `Wave ${wave} stays off${leaning ? ', if your walls hold' : ' the castle'}` },
    stream: null,
  }
  if (stream && stream.left <= 0) {
    const s = sidesHit(stream.hit)
    out.stream = { ok: !s.length, text: s.length ? `The stream eats into the ${named(s)}` : 'The stream misses the castle' }
  }
  return out
}
