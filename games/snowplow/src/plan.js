// Reading a plan: how a street looks at a given minute, who gets out in time,
// what the bus still needs, and, once the night's over, what would have scored
// more. Nothing in here decides anything: plow.js has the rules, and this only
// asks them. No browser needed.
import { EDGES, neighbour, edgeBetween, pathTo, NODES, hops } from './town.js'
import { CLEAR, DEEP, END, HOME_POINTS, EARLY_POINTS, BUS_POINTS, RESCUE_POINTS, fallen, rescued } from './plow.js'

// ---------- how a street looks ----------

// One look for every street, so the picture never lies about the minutes: the
// four cleared looks take 2, the buried one 6, and the rest 4.
export const LOOK = { snow: 0, deeper: 1, buried: 2, clear: 3, dusted: 4, dusty: 5, salted: 6, refilled: 7 }
export function lookOf(depth, plowed, salted = false) {
  if (salted) return LOOK.salted
  if (depth >= DEEP) return LOOK.buried
  if (!plowed) return depth < CLEAR ? LOOK.dusty : depth < 24 ? LOOK.snow : LOOK.deeper
  return depth < 3 ? LOOK.clear : depth < 6 ? LOOK.dusted : depth < CLEAR ? LOOK.dusty : LOOK.refilled
}
export const minutesFor = (look) => (look === LOOK.buried ? 6 : look >= LOOK.clear && look <= LOOK.salted ? 2 : 4)

// ---------- early shifts ----------

// How each early shift is doing: 'ok' or 'late' once their street is cleared,
// and 'gone' if their time has passed with the snow still there. `t` is the
// minute to look from, `spare` how many minutes they had left (or were late by).
export function shifts(town, run, t = run.t) {
  return town.early.map((x) => {
    const at = run.firstAt[x.edge]
    const cleared = at >= 0 && at <= t
    if (cleared) return { ...x, at, state: at <= x.by ? 'ok' : 'late', spare: x.by - at }
    return { ...x, at: null, state: t > x.by ? 'gone' : 'wait', spare: x.by - t }
  })
}

// The street the ambulance needs, told the same way, or null if none was called.
export function rescueNow(town, run, t = run.t) {
  if (town.call?.kind !== 'rescue') return null
  return shifts({ early: [town.call] }, run, t)[0]
}

// ---------- the bus ----------

// The way to school with the fewest streets still to clear, and which they are.
export function busNeeds(town, run, t = Infinity) {
  const done = (e) => run.firstAt[e] >= 0 && run.firstAt[e] <= t
  const cost = new Int16Array(NODES).fill(9999),
    prev = new Int16Array(NODES).fill(-1),
    seen = new Uint8Array(NODES)
  cost[town.garage] = 0
  for (;;) {
    let n = -1
    for (let i = 0; i < NODES; i++) if (!seen[i] && cost[i] < 9999 && (n < 0 || cost[i] < cost[n])) n = i
    if (n < 0) break
    seen[n] = 1
    for (let d = 0; d < 4; d++) {
      const m = neighbour(n, d)
      if (m < 0 || seen[m]) continue
      const e = edgeBetween(n, m)
      if (!town.open[e] || fallen(town, e)) continue
      // A street to clear outweighs any distance; between equals, the shorter way.
      const c = cost[n] + (done(e) ? 1 : 100)
      if (c < cost[m]) {
        cost[m] = c
        prev[m] = n
      }
    }
  }
  const path = pathTo(prev, town.garage, town.school) || [town.garage]
  const left = []
  for (let i = 1; i < path.length; i++) {
    const e = edgeBetween(path[i - 1], path[i])
    if (!done(e)) left.push(e)
  }
  return { path, left }
}

// ---------- the route line ----------

// Whether a tank gets the plow from here to the gas station.
export function reachesGas(town, run) {
  const d = hops(town.open, run.at, (e) => !fallen(town, e, run.t)).dist[town.gas]
  return d >= 0 && d <= run.fuel
}

// How many moves of a route to keep to be back at corner `n`, the last time the
// plow was there, or -1 if it never is.
export function keepTo(run, n, depot) {
  for (let i = run.moves.length - 1; i >= 0; i--) if (run.moves[i].to === n) return i + 1
  return n === depot ? 0 : -1
}

// The route as points, driving on the right, so going up a street and back down
// it draws two lines, not one. Each move gets its own piece: [[x, y], …].
const RIGHT = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]
const AHEAD = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
]
export function laneLines(moves, xy, side = 2) {
  const corner = (n, a, b) => {
    const [x, y] = xy(n)
    if (a === b) return [x + RIGHT[a][0] * side, y + RIGHT[a][1] * side]
    // Where the two lanes cross.
    return [x + (RIGHT[a][0] + RIGHT[b][0]) * side, y + (RIGHT[a][1] + RIGHT[b][1]) * side]
  }
  return moves.map((m, i) => {
    const before = moves[i - 1],
      after = moves[i + 1]
    const from = before ? before.d : m.d,
      to = after ? after.d : m.d
    const turnedBack = before && (before.d + 2) % 4 === m.d,
      turnsBack = after && (m.d + 2) % 4 === after.d
    const [fx, fy] = xy(m.from),
      [tx, ty] = xy(m.to)
    const r = RIGHT[m.d],
      a = AHEAD[m.d]
    const start = turnedBack ? [fx + (r[0] - a[0]) * side, fy + (r[1] - a[1]) * side] : corner(m.from, from, m.d)
    const line = [start]
    if (!after) line.push([tx, ty].map((v, k) => v + r[k] * side))
    else if (turnsBack) line.push([tx + (r[0] + a[0]) * side, ty + (r[1] + a[1]) * side], [tx + (a[0] - r[0]) * side, ty + (a[1] - r[1]) * side])
    else line.push(corner(m.to, m.d, to))
    return line
  })
}

// ---------- afterwards ----------

// What would have scored more, the biggest thing first:
// { kind: 'bus', streets, points } | { kind: 'early', x, by, points } |
// { kind: 'missed', x, points } | { kind: 'time', minutes, streets } | { kind: 'again', streets, of }
export function couldHave(town, run) {
  const out = []
  const { left } = busNeeds(town, run)
  if (left.length) out.push({ kind: 'bus', streets: left.length, edges: left, points: BUS_POINTS })
  if (rescued(town, run) === false) out.push({ kind: 'rescue', x: rescueNow(town, run, END), points: RESCUE_POINTS })
  const missed = shifts(town, run, END).filter((x) => x.state !== 'ok')
  const near = missed.filter((x) => x.state === 'late').sort((a, b) => b.spare - a.spare)
  if (near.length) out.push({ kind: 'early', x: near[0], by: -near[0].spare, points: EARLY_POINTS })
  else if (missed.length) out.push({ kind: 'missed', x: missed[0], points: EARLY_POINTS })
  // Time the plow stood still. Snowed-in streets take four minutes or more.
  const minutes = END - run.t
  const streets = Math.min(Math.floor(minutes / 5), run.fuel)
  if (streets >= 2) out.push({ kind: 'time', minutes, streets })
  const again = run.moves.filter((m) => !m.fresh).length
  if (again >= 4 && again * 5 >= run.moves.length) out.push({ kind: 'again', streets: again, of: run.moves.length })
  return out
}

// What the streets on a stretch of route are worth, for the label by the cursor.
export function gainOf(town, before, after) {
  let n = 0
  for (let e = 0; e < EDGES; e++) if (after.firstAt[e] >= 0 && before.firstAt[e] < 0) n += town.houses[e] * HOME_POINTS
  for (const x of town.early) if (before.firstAt[x.edge] < 0 && after.firstAt[x.edge] >= 0 && after.firstAt[x.edge] <= x.by) n += EARLY_POINTS
  if (rescued(town, after) && !rescued(town, before)) n += RESCUE_POINTS
  return n
}
