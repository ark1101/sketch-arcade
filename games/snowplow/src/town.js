// The town: streets between 7 x 9 intersections, 32 art pixels apart, with
// blocks of houses between them. Everything here is built from the day's seed.
import { rng, int, pick } from './rng.js'
import { specialOn } from '../../../arcade/specials.js'

export const NX = 7
export const NY = 9
export const NODES = NX * NY
export const GAP = 32
export const MARGIN = 24
export const AW = 240
export const AH = 304

export const nodeIdx = (i, j) => j * NX + i
export const nodeXY = (n) => [MARGIN + (n % NX) * GAP, MARGIN + Math.floor(n / NX) * GAP]

// Streets: the east-west ones first (6 per row), then north-south (7 per gap).
const H = (NX - 1) * NY
export const EDGES = H + NX * (NY - 1)
export const horizontal = (e) => e < H
export function edgeEnds(e) {
  if (e < H) {
    const j = Math.floor(e / (NX - 1)),
      i = e % (NX - 1)
    return [nodeIdx(i, j), nodeIdx(i + 1, j)]
  }
  const k = e - H
  const j = Math.floor(k / NX),
    i = k % NX
  return [nodeIdx(i, j), nodeIdx(i, j + 1)]
}
export function edgeBetween(a, b) {
  const ai = a % NX,
    aj = Math.floor(a / NX),
    bi = b % NX,
    bj = Math.floor(b / NX)
  if (aj === bj && Math.abs(ai - bi) === 1) return aj * (NX - 1) + Math.min(ai, bi)
  if (ai === bi && Math.abs(aj - bj) === 1) return H + Math.min(aj, bj) * NX + ai
  return -1
}

// Directions in order: north, east, south, west.
export const STEPS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
]
export const DIR_NAMES = ['north', 'east', 'south', 'west']
export function neighbour(n, d) {
  const i = (n % NX) + STEPS[d][0],
    j = Math.floor(n / NX) + STEPS[d][1]
  return i >= 0 && j >= 0 && i < NX && j < NY ? nodeIdx(i, j) : -1
}
export function dirBetween(a, b) {
  for (let d = 0; d < 4; d++) if (neighbour(a, d) === b) return d
  return -1
}

// Blocks sit between four intersections: 6 x 8 of them. Each holds four lots
// in a pinwheel, one facing each of its streets: 0 north, 1 east, 2 south, 3 west.
export const BX = NX - 1
export const BY = NY - 1
export const BLOCKS = BX * BY
export function blockEdges(b) {
  const i = b % BX,
    j = Math.floor(b / BX)
  return [
    edgeBetween(nodeIdx(i, j), nodeIdx(i + 1, j)),
    edgeBetween(nodeIdx(i + 1, j), nodeIdx(i + 1, j + 1)),
    edgeBetween(nodeIdx(i, j + 1), nodeIdx(i + 1, j + 1)),
    edgeBetween(nodeIdx(i, j), nodeIdx(i, j + 1)),
  ]
}
// Corners of a block: 0 top-left, 1 top-right, 2 bottom-right, 3 bottom-left.
export const blockCorner = (b, k) => nodeIdx((b % BX) + (k === 1 || k === 2 ? 1 : 0), Math.floor(b / BX) + (k >= 2 ? 1 : 0))

export const LOT_EMPTY = 0
export const LOT_HOUSE = 1
export const LOT_TREES = 2
export const LOT_SNOWMAN = 3

const AVENUES = ['Alder', 'Birch', 'Cedar', 'Dogwood', 'Elm', 'Fir', 'Gum', 'Hazel', 'Ivy', 'Juniper', 'Larch', 'Maple']
const NUMBERED = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th']
const TOWNS = ['Little Drift', 'Pinecrest', 'Hollow Ford', 'North Bend', 'Frostburg', 'Kettle Falls', 'Snowmass', 'Bramble Junction', 'Mill Creek', 'Cold Spring', 'Wren Hollow', 'Icefield']
const JOBS = ['Nurse', 'Baker', 'Vet', 'Doctor', 'Paramedic', 'Milkman', 'Mail carrier', 'Mechanic']

// East-west streets are numbered from the north, north-south ones named.
export const streetName = (e) => (horizontal(e) ? NUMBERED[Math.floor(e / (NX - 1))] + ' St' : AVENUES[(e - H) % NX] + ' Ave')

function connected(open) {
  const seen = new Uint8Array(NODES)
  const stack = [0]
  seen[0] = 1
  while (stack.length) {
    const n = stack.pop()
    for (let d = 0; d < 4; d++) {
      const m = neighbour(n, d)
      if (m < 0 || seen[m] || !open[edgeBetween(n, m)]) continue
      seen[m] = 1
      stack.push(m)
    }
  }
  return seen.every(Boolean)
}
const degree = (open, n) => [0, 1, 2, 3].filter((d) => neighbour(n, d) >= 0 && open[edgeBetween(n, neighbour(n, d))]).length

// Fewest streets between two intersections, through the streets `ok` allows.
export function hops(open, from, ok = () => true) {
  const dist = new Int16Array(NODES).fill(-1),
    prev = new Int16Array(NODES).fill(-1)
  dist[from] = 0
  const queue = [from]
  for (let q = 0; q < queue.length; q++) {
    const n = queue[q]
    for (let d = 0; d < 4; d++) {
      const m = neighbour(n, d)
      if (m < 0 || dist[m] >= 0) continue
      const e = edgeBetween(n, m)
      if (!open[e] || !ok(e)) continue
      dist[m] = dist[n] + 1
      prev[m] = n
      queue.push(m)
    }
  }
  return { dist, prev }
}
export function pathTo(prev, from, to) {
  if (from !== to && prev[to] < 0) return null
  const out = [to]
  while (out[0] !== from) out.unshift(prev[out[0]])
  return out
}

export function makeTown(seed) {
  let town = null
  for (let attempt = 0; attempt < 24 && !town; attempt++) town = build(seed, attempt)
  town ??= build(seed, -1)
  if (specialOn('snowplow', seed)) {
    // Salt Saturday: heavier snow all night, and a load of grit for the
    // first SALT streets the plow clears.
    town.salt = SALT
    town.fall = town.fall.map((x) => Math.min(4, x + 1))
  }
  if (hasCall(seed)) town.call = callFor(town, seed)
  return town
}
export const SALT = 6

// From this night on (and in every practice town), the depot radios in at 5:30:
// a tree has come down across the bus's way, or an ambulance needs a street
// opened by a set time. Nights before it never have a call, so their runs
// replay unchanged. The call has its own random numbers, so the town is
// otherwise the same.
export const CALL_FROM = '2027-01-01'
export const CALL_AT = 90
export const RESCUE_BY = 140
export const hasCall = (seed) => !/^\d{4}-\d{2}-\d{2}$/.test(seed) || seed >= CALL_FROM

function callFor(town, seed) {
  const r = rng('snowplow:call:' + seed)
  const early = new Set(town.early.map((x) => x.edge))
  const way = pathTo(hops(town.open, town.garage).prev, town.garage, town.school)
  const busWay = new Set(way.slice(1).map((n, i) => edgeBetween(way[i], n)))
  const trees = () => {
    // The town stays in one piece, and the bus's way round isn't much longer.
    // Best is a street by the garage or the school, where every way there meets,
    // that the bus has no equally short way round.
    const ok = []
    const steps = [...busWay]
    for (const [i, e] of steps.entries()) {
      if (early.has(e)) continue
      const open = town.open.slice()
      open[e] = 0
      if (!connected(open)) continue
      const extra = hops(open, town.garage).dist[town.school] - (way.length - 1)
      if (extra <= 4) ok.push({ edge: e, extra, end: Math.min(i, steps.length - 1 - i) })
    }
    const longer = ok.filter((x) => x.extra > 0)
    const best = longer.length ? longer : ok
    const near = Math.min(...best.map((x) => x.end))
    return best.filter((x) => x.end === near)
  }
  const rescues = () => {
    const from = hops(town.open, town.depot).dist
    const blocks = new Set(town.early.map((x) => x.lot >> 2))
    const out = []
    for (let b = 0; b < BLOCKS; b++) {
      if (blocks.has(b)) continue // its tag would sit on theirs
      blockEdges(b).forEach((e, k) => {
        if (town.lots[b * 4 + k] !== LOT_HOUSE || early.has(e) || busWay.has(e)) return
        const [a, z] = edgeEnds(e)
        if (Math.min(from[a], from[z]) >= 5) out.push({ edge: e, lot: b * 4 + k })
      })
    }
    return out
  }
  const tree = r() < 0.5
  let list = tree ? trees() : rescues()
  const kind = list.length ? (tree ? 'tree' : 'rescue') : tree ? 'rescue' : 'tree'
  if (!list.length) list = tree ? rescues() : trees()
  if (!list.length) return null
  const x = pick(r, list)
  return kind === 'tree' ? { kind, at: CALL_AT, edge: x.edge } : { kind, at: CALL_AT, edge: x.edge, lot: x.lot, by: RESCUE_BY }
}

function build(seed, attempt) {
  const r = rng('snowplow:' + seed + (attempt > 0 ? ':' + attempt : ''))
  const open = new Uint8Array(EDGES).fill(1)
  // Close a few streets (parks, dead ends) while the town stays in one piece.
  const closures = attempt < 0 ? 0 : int(r, 9, 15)
  for (let k = 0, tries = 0; k < closures && tries < 300; tries++) {
    const e = int(r, 0, EDGES - 1)
    if (!open[e]) continue
    open[e] = 0
    const [a, b] = edgeEnds(e)
    if (!connected(open) || degree(open, a) < 2 || degree(open, b) < 2) open[e] = 1
    else k++
  }

  // Special blocks: the plow depot on the south edge, the bus garage up north,
  // the school well away from it, and the gas station in between.
  const bi = (b) => b % BX,
    bj = (b) => Math.floor(b / BX)
  const used = new Set()
  const take = (want) => {
    let list = [...Array(BLOCKS).keys()].filter((b) => !used.has(b) && want(b))
    if (!list.length) list = [...Array(BLOCKS).keys()].filter((b) => !used.has(b))
    const b = pick(r, list)
    for (let x = 0; x < BLOCKS; x++) if (Math.abs(bi(x) - bi(b)) <= 1 && Math.abs(bj(x) - bj(b)) <= 1) used.add(x)
    return b
  }
  const depotBlock = take((b) => bj(b) === BY - 1 && (bi(b) <= 1 || bi(b) >= BX - 2))
  const garageBlock = take((b) => bj(b) <= 1)
  const schoolBlock = take((b) => bj(b) >= 3 && bj(b) <= 6 && Math.abs(bi(b) - bi(garageBlock)) >= 2)
  const gasBlock = take((b) => bj(b) >= 2 && bj(b) <= 6)
  const depot = blockCorner(depotBlock, bi(depotBlock) <= 1 ? 3 : 2)
  const garage = blockCorner(garageBlock, int(r, 2, 3))
  const school = blockCorner(schoolBlock, int(r, 0, 1))
  const gas = blockCorner(gasBlock, int(r, 0, 3))
  const specials = { [depotBlock]: 'depot', [garageBlock]: 'garage', [schoolBlock]: 'school', [gasBlock]: 'gas' }

  // Lots: mostly houses, some trees, now and then a snowman.
  const lots = new Uint8Array(BLOCKS * 4)
  const looks = new Uint8Array(BLOCKS * 4)
  for (let b = 0; b < BLOCKS; b++) {
    if (specials[b]) continue
    const park = r() < 0.07
    for (let k = 0; k < 4; k++) {
      const v = r()
      lots[b * 4 + k] = park ? LOT_TREES : v < 0.74 ? LOT_HOUSE : v < 0.94 ? LOT_TREES : LOT_SNOWMAN
      looks[b * 4 + k] = int(r, 0, 255)
    }
  }
  // A house needs its street; one facing a closed street becomes trees.
  const houses = new Uint8Array(EDGES)
  for (let b = 0; b < BLOCKS; b++) {
    const es = blockEdges(b)
    for (let k = 0; k < 4; k++) {
      if (lots[b * 4 + k] !== LOT_HOUSE) continue
      if (!open[es[k]]) lots[b * 4 + k] = LOT_TREES
      else houses[es[k]]++
    }
  }

  // Snow already down, deeper where it drifts.
  const depth = new Uint8Array(EDGES)
  for (let e = 0; e < EDGES; e++) depth[e] = open[e] ? int(r, 16, 22) + (r() < 0.13 ? 12 : 0) : 0

  // Snow still to fall, in centimetres per ten minutes from 4:00 to 7:00.
  const storm = pick(r, ['easing', 'building', 'steady', 'squalls'])
  const fall = []
  for (let k = 0; k < 18; k++) {
    const x = k / 17
    const level = storm === 'easing' ? 1.7 - 1.4 * x : storm === 'building' ? 0.4 + 1.3 * x : storm === 'steady' ? 1 : k % 6 < 2 ? 1.9 : 0.4
    fall.push(Math.max(0, Math.min(3, Math.floor(level + r()))))
  }

  // Early shifts: three people who need their street open by a set time.
  const from = hops(open, depot).dist
  const early = []
  const taken = new Set()
  for (const by of [60, 90, 120]) {
    const lo = Math.ceil((by * 0.3) / 4),
      hi = Math.floor((by * 0.72) / 4)
    const options = []
    for (let b = 0; b < BLOCKS; b++) {
      const es = blockEdges(b)
      for (let k = 0; k < 4; k++) {
        if (lots[b * 4 + k] !== LOT_HOUSE || taken.has(es[k])) continue
        const [a, z] = edgeEnds(es[k])
        const d = Math.min(from[a], from[z])
        if (d >= lo && d <= hi) options.push({ lot: b * 4 + k, edge: es[k] })
      }
    }
    if (!options.length) return null
    const o = pick(r, options)
    taken.add(o.edge)
    early.push({ ...o, by, job: pick(r, JOBS) })
  }

  const bus = hops(open, garage).dist[school]
  if (bus < 5 && attempt >= 0) return null

  return {
    seed: String(seed),
    name: pick(r, TOWNS),
    open,
    lots,
    looks,
    houses,
    depth,
    fall,
    storm,
    tank: int(r, 13, 16),
    depot,
    garage,
    school,
    gas,
    specials,
    early,
  }
}
