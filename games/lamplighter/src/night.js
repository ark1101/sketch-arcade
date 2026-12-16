// The night, a turn at a time. Each turn she takes one step (or waits), and
// lights every lamp within reach of her pole: the one she's at and the four
// beside her. Then the world takes its turn: the gusts that were shown blow
// in from the edge, putting out every lit lamp in their way until they hit a
// house or her (she shields what's behind her), and on Wet Wednesday the
// showers douse whatever they're over. Every lamp still burning then adds one
// to the night's glow.
//
// The whole run is its moves, one letter a turn: n, e, s, w, or z to wait.
// No DOM here: the hi-score server replays runs with it too.
import { NIGHT, DIRS, idx, isStreet, gustsFor, reach, rainCells } from './town.js'

export const MOVES = 'neswz'
export const validLog = (log) => typeof log === 'string' && log.length <= NIGHT && /^[neswz]*$/.test(log)

export function newNight(town) {
  return { t: 0, x: town.start[0], y: town.start[1], lit: new Uint8Array(town.lamps.length), glow: 0, best: 0, log: '' }
}

export function canMove(town, st, m) {
  if (m === 'z') return true
  const d = DIRS[m]
  return !!d && isStreet(town, st.x + d[0], st.y + d[1])
}

// Lamps within her pole's reach from (x, y).
export function inReach(town, x, y) {
  const out = []
  town.lamps.forEach(([lx, ly], i) => {
    if (Math.abs(lx - x) + Math.abs(ly - y) <= 1) out.push(i)
  })
  return out
}

// What the coming world turn would do if she stood at (x, y): the lamps it
// puts out, and where each gust stops.
export function threat(town, st, x = st.x, y = st.y, lit = st.lit) {
  const t = st.t + 1
  const out = new Set(),
    gusts = []
  for (const g of gustsFor(town, t)) {
    const r = reach(town, g, [x, y])
    const hits = []
    for (const [cx, cy] of r.cells) {
      const i = town.lampAt[idx(cx, cy)]
      if (i >= 0 && lit[i]) {
        out.add(i)
        hits.push(i)
      }
    }
    gusts.push({ ...g, ...r, hits })
  }
  const rain = rainCells(town, t)
  for (const [cx, cy] of rain) {
    const i = town.lampAt[idx(cx, cy)]
    if (i >= 0 && lit[i] && !(cx === x && cy === y)) out.add(i)
  }
  return { out: [...out], gusts, rain }
}

// One turn. Returns what happened, for the animations, or null if the move
// isn't allowed (into a wall, or after dawn).
export function step(town, st, m) {
  if (st.t >= NIGHT || !MOVES.includes(m) || !canMove(town, st, m)) return null
  const from = [st.x, st.y]
  if (m !== 'z') {
    st.x += DIRS[m][0]
    st.y += DIRS[m][1]
  }
  const lit = []
  for (const i of inReach(town, st.x, st.y))
    if (!st.lit[i]) {
      st.lit[i] = 1
      lit.push(i)
    }
  const { out, gusts, rain } = threat(town, st)
  for (const i of out) st.lit[i] = 0
  st.t++
  const glow = st.lit.reduce((a, b) => a + b, 0)
  st.glow += glow
  st.best = Math.max(st.best, glow)
  st.log += m
  return { m, from, to: [st.x, st.y], lit, out, gusts, rain, glow }
}

// Plays a whole log from dusk. Null if any move is impossible.
export function play(town, log, upTo = Infinity) {
  if (!validLog(log)) return null
  const st = newNight(town)
  for (const m of log.slice(0, upTo)) if (!step(town, st, m)) return null
  return score(town, st)
}

export function score(town, st) {
  const burning = st.lit.reduce((a, b) => a + b, 0)
  return { night: st, score: st.glow, glow: st.glow, burning, best: st.best, of: town.lamps.length, finished: st.t === NIGHT, used: st.log.length }
}

// The clock for the start of turn t: dusk is 6 PM.
export function clockAt(t) {
  const mins = 18 * 60 + t * 20
  const h24 = Math.floor(mins / 60) % 24,
    m = mins % 60
  const h = h24 % 12 || 12
  return h + ':' + String(m).padStart(2, '0') + (h24 >= 12 ? ' PM' : ' AM')
}
