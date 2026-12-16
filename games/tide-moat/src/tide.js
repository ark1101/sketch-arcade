// The tide at 30 ticks a second. Water sits on a grid of sand cells and runs
// to whichever neighbours have a lower water surface, a fraction of the
// difference each tick. The sea rows follow the tide; the stream pours in at
// the top. Water standing against the castle washes its sand away.
//
// Only + - * / and sqrt, so a game replays exactly from its trenches.
import { GW, GH, CELL, SEA_ROWS, WAVES, WAVE_TICKS, DIG, WALL, carve, idx, PARTS, seaColumns } from './beach.js'

export const TPS = 30
export const MAX_POINTS = 160
export const MAX_LINES = 24
export const SPADE = [150, 80, 80, 80] // pixels of trench you can dig before each wave
export const FLOW = 0.2 // share of a level difference that moves in a tick
export const SOAK = 0.0006 // water the sand drinks per tick
export const WASH = 0.012 // castle sand washed away per tick per hand of water against it
export const WEAR = 0.006 // the same for a wall of heaped sand
export const WET = 0.02 // thinner than this and a cell counts as dry

export function newTide(b) {
  const N = GW * GH
  const t = {
    tick: 0, // ticks of tide so far
    wave: 0, // the wave running now, or next
    height: new Float64Array(N), // ground + castle + walls - trenches
    water: new Float64Array(N),
    castle: Float64Array.from(b.castle),
    fx: new Float32Array(N), // net flow to the right, for drawing
    fy: new Float32Array(N), // net flow down
    wet: new Float32Array(N), // how recently the sand was under water, for drawing
    trench: new Uint8Array(N),
    heap: new Float64Array(N), // sand heaped into walls, in hands (two heaps at most)
    paths: [], // every trench dug, in order
    dug: 0, // pixels of trench dug
    spade: SPADE[0],
    washed: 0,
    total: 0,
    events: [],
  }
  for (let i = 0; i < N; i++) t.total += b.castle[i]
  rebuild(b, t)
  settle(b, t)
  return t
}

function rebuild(b, t) {
  const N = GW * GH
  for (let i = 0; i < N; i++) {
    let h = b.ground[i] + t.castle[i]
    if (t.trench[i]) h -= DIG
    else h += t.heap[i]
    t.height[i] = h
  }
}

export const pathLength = (p) => {
  let n = 0
  for (let i = 1; i < p.length; i++) {
    const dx = p[i][0] - p[i - 1][0],
      dy = p[i][1] - p[i - 1][1]
    n += Math.sqrt(dx * dx + dy * dy)
  }
  return n
}

// Dig the trenches drawn at a pause. Each path must fit what's left of the spade.
export function dig(b, t, paths) {
  for (const p of paths) {
    const n = Math.max(4, pathLength(p))
    if (n > t.spade - t.dug + 0.5) return false
    t.dug += n
    t.paths.push(p)
    const { trench, wall } = carve(b, [p])
    for (let i = 0; i < trench.length; i++) {
      if (trench[i]) {
        t.trench[i] = 1
        t.heap[i] = 0
      } else if (wall[i] && !t.trench[i]) t.heap[i] = Math.min(2 * WALL, t.heap[i] + WALL)
    }
  }
  rebuild(b, t)
  return true
}

// The beach as it would be with some more trenches dug: for drawing a plan
// before it's dug, and for the forecast line.
export function preview(b, t, paths) {
  const p = { trench: t.trench.slice(), heap: t.heap.slice(), height: null }
  for (const path of paths) {
    const { trench, wall } = carve(b, [path])
    for (let i = 0; i < trench.length; i++) {
      if (trench[i]) {
        p.trench[i] = 1
        p.heap[i] = 0
      } else if (wall[i] && !p.trench[i]) p.heap[i] = Math.min(2 * WALL, p.heap[i] + WALL)
    }
  }
  const N = GW * GH
  p.height = new Float64Array(N)
  for (let i = 0; i < N; i++) p.height[i] = b.ground[i] + t.castle[i] + (p.trench[i] ? -DIG : p.heap[i])
  return p
}

// Every cell the sea can reach at a level: where a wave's biggest surge comes
// to. On a storm day the level is higher toward one side (see seaColumns).
export function flood(height, level, b = null) {
  const N = GW * GH
  const cs = b ? seaColumns(b, level) : null
  const lv = (j) => (cs ? cs[j % GW] : level)
  const seen = new Uint8Array(N),
    queue = new Int32Array(N)
  let qa = 0,
    qb = 0
  for (let i = (GH - SEA_ROWS) * GW; i < N; i++) if (height[i] < lv(i)) (seen[i] = 1), (queue[qb++] = i)
  while (qa < qb) {
    const i = queue[qa++],
      x = i % GW
    for (const j of [x > 0 ? i - 1 : -1, x < GW - 1 ? i + 1 : -1, i - GW, i + GW])
      if (j >= 0 && j < N && !seen[j] && height[j] < lv(j)) (seen[j] = 1), (queue[qb++] = j)
  }
  return seen
}

// The sea's level at a tick of a wave: three surges on the rising tide.
export function seaLevel(b, wave, k) {
  const w = b.tide[wave]
  const SET = WAVE_TICKS / 3
  const s = Math.floor(k / SET),
    u = (k - s * SET) / SET // 0..1 through this surge
  const top = w.surges[Math.min(2, s)]
  // Rush in over the first third, ebb away over the rest.
  const f = u < 0.3 ? u / 0.3 : 1 - (u - 0.3) / 0.7
  const e = f * f * (3 - 2 * f)
  return w.low + (top - w.low) * e
}

// The water for one tick, with the sea at a level. Sand only washes away
// once the tide is running.
function water(b, t, sea, washing) {
  const N = GW * GH
  const { height: H, water: W, fx, fy } = t
  // The sea runs up the beach to its level wherever it can get, so a wave comes
  // over a wall only when it's higher than the wall.
  const seaCells = t.sea || (t.sea = new Uint8Array(N))
  const queue = t.queue || (t.queue = new Int32Array(N))
  // The sea's level in each column: the same everywhere but on a storm day.
  const cs = seaColumns(b, sea, t.cols || (t.cols = new Float64Array(GW)))
  seaCells.fill(0)
  let qa = 0,
    qb = 0
  for (let i = (GH - SEA_ROWS) * GW; i < N; i++)
    if (H[i] < cs[i % GW]) {
      seaCells[i] = 1
      queue[qb++] = i
    } else W[i] = 0
  while (qa < qb) {
    const i = queue[qa++]
    const x = i % GW
    if (x > 0 && !seaCells[i - 1] && H[i - 1] < cs[x - 1]) (seaCells[i - 1] = 1), (queue[qb++] = i - 1)
    if (x < GW - 1 && !seaCells[i + 1] && H[i + 1] < cs[x + 1]) (seaCells[i + 1] = 1), (queue[qb++] = i + 1)
    if (i >= GW && !seaCells[i - GW] && H[i - GW] < cs[x]) (seaCells[i - GW] = 1), (queue[qb++] = i - GW)
    if (i < N - GW && !seaCells[i + GW] && H[i + GW] < cs[x]) (seaCells[i + GW] = 1), (queue[qb++] = i + GW)
  }
  for (let q = 0; q < qb; q++) {
    const i = queue[q]
    W[i] = cs[i % GW] - H[i]
  }
  t.seaLevel = sea
  // The stream.
  const [sx] = b.source
  W[idx(sx, 0)] += b.flow * 0.5
  W[idx(sx - 1, 0)] += b.flow * 0.25
  W[idx(sx + 1, 0)] += b.flow * 0.25

  // Flow: each wet cell sends water to lower neighbours, never more than it has.
  const dW = t.dW || (t.dW = new Float64Array(N))
  dW.fill(0)
  fx.fill(0)
  fy.fill(0)
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x
      const w = W[i]
      if (w <= 0) continue
      const L = H[i] + w
      let l = 0,
        rr = 0,
        u = 0,
        d = 0
      if (x > 0) l = L - H[i - 1] - W[i - 1]
      if (x < GW - 1) rr = L - H[i + 1] - W[i + 1]
      if (y > 0) u = L - H[i - GW] - W[i - GW]
      if (y < GH - 1) d = L - H[i + GW] - W[i + GW]
      l = l > 0 ? l * FLOW : 0
      rr = rr > 0 ? rr * FLOW : 0
      u = u > 0 ? u * FLOW : 0
      d = d > 0 ? d * FLOW : 0
      let out = l + rr + u + d
      if (!out) continue
      if (out > w) {
        const s = w / out
        l *= s
        rr *= s
        u *= s
        d *= s
        out = w
      }
      dW[i] -= out
      if (l) dW[i - 1] += l
      if (rr) dW[i + 1] += rr
      if (u) dW[i - GW] += u
      if (d) dW[i + GW] += d
      fx[i] += rr - l
      fy[i] += d - u
    }
  for (let i = 0; i < N; i++) {
    let w = W[i] + dW[i]
    if (!seaCells[i]) w = w > SOAK ? w - SOAK : 0
    W[i] = w
    t.wet[i] = w > WET ? 1 : t.wet[i] * 0.997
  }

  if (!washing) return
  // Water against the castle washes it away, a little faster where it's
  // moving. Walls are sand too, and wear down the same way, only slower.
  const C = t.castle,
    P = t.heap
  let changed = false
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x
      const castle = C[i] > 0
      if (!castle && P[i] <= 0) continue
      const top = H[i],
        floor = top - (castle ? C[i] : P[i])
      let wash = 0
      const near = (j) => {
        if (W[j] <= WET || C[j] > 0) return
        const level = H[j] + W[j]
        const depth = (level < top ? level : top) - floor
        if (depth <= 0) return
        const v = fx[j] * fx[j] + fy[j] * fy[j]
        wash += depth * (1 + 6 * Math.sqrt(v))
      }
      if (x > 0) near(i - 1)
      if (x < GW - 1) near(i + 1)
      if (y > 0) near(i - GW)
      if (y < GH - 1) near(i + GW)
      if (W[i] > WET) wash += W[i] * 1.5
      if (!wash) continue
      if (castle) {
        let loss = wash * WASH
        if (loss > C[i]) loss = C[i]
        C[i] -= loss
        H[i] -= loss
        t.washed += loss
        if (C[i] < 0.25) {
          t.washed += C[i]
          H[i] -= C[i]
          C[i] = 0
          changed = true
          t.events.push({ type: 'slump', x: x * CELL + 2, y: y * CELL + 2 })
        }
      } else {
        let loss = wash * WEAR
        if (loss > P[i] || P[i] - loss < 0.1) loss = P[i]
        P[i] -= loss
        H[i] -= loss
      }
    }
  if (changed) t.events.push({ type: 'breach' })
}

// Before the first wave: the sea at low tide and the stream running down the
// beach, stopped a little short of the castle so the plan starts dry.
function settle(b, t) {
  const stop = b.castleBox.y0 - 7
  for (let k = 0; k < 400; k++) {
    water(b, t, b.tide[0].low, false)
    let front = 0
    for (let y = stop; y >= 0 && !front; y--)
      for (let x = 0; x < GW; x++)
        if (t.water[idx(x, y)] > WET) {
          front = y
          break
        }
    if (front >= stop) break
  }
  t.wet.fill(0)
}

// One tick. Returns 'wave' when a wave ends (a pause), 'done' after the last.
export function step(b, t) {
  water(b, t, seaLevel(b, t.wave, t.tick - t.wave * WAVE_TICKS), true)
  t.tick++
  if (t.tick >= (t.wave + 1) * WAVE_TICKS) {
    t.wave++
    if (t.wave >= WAVES) return 'done'
    t.spade += SPADE[t.wave]
    return 'wave'
  }
  return null
}

// How much of the castle still stands, 0..100.
export const standing = (t) => (t.total ? (100 * (t.total - t.washed)) / t.total : 0)
export const scoreOf = (t) => Math.max(0, Math.min(100, Math.round(standing(t))))

// How much of each part stands, 0..1.
export function partsLeft(b, t) {
  const have = new Float64Array(PARTS.length),
    had = new Float64Array(PARTS.length)
  for (let i = 0; i < t.castle.length; i++) {
    const p = b.part[i]
    if (p < 0) continue
    had[p] += b.castle[i]
    have[p] += t.castle[i]
  }
  return [...had].map((h, p) => (h ? have[p] / h : 0))
}

export function validStep(paths) {
  return (
    Array.isArray(paths) &&
    paths.length <= MAX_LINES &&
    paths.every(
      (p) =>
        Array.isArray(p) &&
        p.length >= 2 &&
        p.length <= MAX_POINTS &&
        p.every((q) => Array.isArray(q) && q.length === 2 && q.every((v) => Number.isInteger(v) && v >= 0 && v <= 304)),
    )
  )
}

// Play a whole tide from the trenches dug before each wave. Returns null if
// the trenches don't fit the spade.
export function play(b, steps) {
  if (!Array.isArray(steps) || steps.length > WAVES || !steps.every(validStep)) return null
  const t = newTide(b)
  const stops = []
  let k = 0
  if (!dig(b, t, steps[0] || [])) return null
  for (;;) {
    const why = step(b, t)
    if (!why) continue
    stops.push({ tick: t.tick, why })
    if (why === 'done') break
    k++
    if (k >= steps.length) return { tide: t, stops, finished: false, score: scoreOf(t) }
    if (!dig(b, t, steps[k])) return null
  }
  return { tide: t, stops, finished: true, score: scoreOf(t), parts: partsLeft(b, t) }
}
