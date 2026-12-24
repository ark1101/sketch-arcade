// Draws one frame of the town. What only changes now and then (the ground, how
// deep each street is, which homes are lit, how light it's getting) is kept on
// a canvas of its own and repainted when it does; the plow, the bus, the snow
// and the planning overlays go on top of it every frame.
import { R, BIG, makeCanvas, ctx2d, drawText, textWidth, clamp, lerp } from './pixel.js'
import { PAL, NIGHT, DAWN, SIDES, edgeRect, blockXY, lotXY, pathRect, chimneyXY, plowSprite, busSprite, building, cornerSign, signCorners, paintGround, paintStreets, glow, lamps, house } from './paint.js'
import { AW, AH, EDGES, NODES, BLOCKS, nodeXY, horizontal, neighbour, edgeBetween, blockEdges, STEPS, LOT_HOUSE } from './town.js'
import { snowAt, clock } from './plow.js'
import { LOOK, lookOf, laneLines } from './plan.js'

const LAMPS = lamps()
export const center = (n) => nodeXY(n)

// Each lot's street, for lighting houses as their street is cleared.
const lotEdge = new Int16Array(BLOCKS * 4)
for (let b = 0; b < BLOCKS; b++) blockEdges(b).forEach((e, k) => (lotEdge[b * 4 + k] = e))

// ---------- where everything is at minute T ----------

// Where the plow is at minute T of a run, and when it last cleared each street.
export function plowAt(town, run, T) {
  const last = new Int16Array(EDGES).fill(-1)
  let pos = center(town.depot),
    d = 0,
    moving = false,
    cur = -1,
    frac = 0,
    fueling = false
  for (let i = 0; i < run.moves.length; i++) {
    const m = run.moves[i]
    if (m.t1 <= T) {
      last[m.e] = m.t1
      pos = center(m.to)
      d = m.d
      if (T < m.t1 + m.refuel) fueling = true
      continue
    }
    if (m.t0 <= T) {
      const a = center(m.from),
        b = center(m.to)
      frac = (T - m.t0) / (m.t1 - m.t0)
      pos = [lerp(a[0], b[0], frac), lerp(a[1], b[1], frac)]
      d = m.d
      moving = true
      cur = i
    }
    break
  }
  if (!run.moves.length) d = 0
  return { pos, d, moving, cur, frac, last, fueling }
}

// How each street looks at minute T, or -1 where it's closed.
export function looksAt(town, run, last, T) {
  const fallen = snowAt(town, T)
  const out = new Int8Array(EDGES)
  for (let e = 0; e < EDGES; e++) {
    const at = last[e]
    const salted = !!run.saltAt && run.saltAt[e] >= 0 && run.saltAt[e] <= T
    out[e] = town.open[e] ? lookOf(at < 0 ? town.depth[e] + fallen : fallen - snowAt(town, at), at >= 0, salted) : -1
  }
  return out
}

// How far the night has turned to morning, in eighths: it starts at 5:45.
export const dawnAt = (T) => Math.round(clamp((T - 105) / 75, 0, 1) * 8) / 8

// ---------- the parts that keep still ----------

// Everything painted for one town. The morning's half waits until it's needed.
export function scenery(town) {
  const half = (p) => {
    let ground = null
    const streets = []
    return { p, ground: () => (ground ??= paintGround(town, p)), streets: (look) => (streets[look] ??= paintStreets(town, p, look)) }
  }
  const base = makeCanvas(AW, AH),
    spare = makeCanvas(AW, AH)
  return { town, night: half(NIGHT), dawn: half(DAWN), base, g: ctx2d(base), spare, sg: ctx2d(spare), key: '' }
}

const cut = (g, img, x, y, w, h) => w > 0 && h > 0 && g.drawImage(img, x, y, w, h, x, y, w, h)
let signs = null

function compose(g, art, half, looks, st, open, curEdge) {
  const { town } = art
  const { p } = half
  g.drawImage(half.ground(), 0, 0)
  for (let e = 0; e < EDGES; e++) if (looks[e] >= 0) cut(g, half.streets(looks[e]), ...edgeRect(e))
  // Corners the plow has been through, as clear as the clearest street there.
  for (let n = 0; n < NODES; n++) {
    let best = 9
    const done = [0, 1, 2, 3].map((d) => {
      const m = neighbour(n, d)
      const e = m >= 0 ? edgeBetween(n, m) : -1
      if (e < 0 || (st.last[e] < 0 && e !== curEdge)) return false
      const look = e === curEdge ? LOOK.clear : looks[e]
      best = Math.min(best, look >= LOOK.clear ? look : LOOK.refilled)
      return true
    })
    // The one it's heading for isn't clear until it gets there.
    if (best === 9 || (curEdge >= 0 && n === st.heading && !done.some((v, d) => v && edgeBetween(n, neighbour(n, d)) !== curEdge))) continue
    const [x, y] = nodeXY(n)
    cut(g, half.streets(best), x - 4, y - 4, 8, 8)
    done.forEach((v, d) => {
      if (v) return
      const [bx, by, bw, bh] = SIDES[d]
      R(g, x + bx, y + by, bw, bh, p.bank)
    })
  }
  signs ??= Object.fromEntries(['gas', 'garage', 'school'].map((k) => [k, cornerSign(k)]))
  for (const [kind, n] of signCorners(town)) g.drawImage(signs[kind], nodeXY(n)[0] - 6, nodeXY(n)[1] - 6)
  if (open) for (const b in town.specials) if (town.specials[b] === 'school') g.drawImage(building('school', true), blockXY(b)[0], blockXY(b)[1] + 1)
  // Homes dug out: the path to the road cleared, the lights on. Whoever has an
  // early shift is up already.
  const up = new Set(town.early.map((x) => x.lot))
  for (let lot = 0; lot < BLOCKS * 4; lot++) {
    if (town.lots[lot] !== LOT_HOUSE) continue
    const e = lotEdge[lot]
    const out = st.last[e] >= 0
    if (!out && !up.has(lot)) continue
    const [x, y] = lotXY(lot)
    if (out) R(g, ...pathRect(lot), p.asphalt)
    // The windows' light on the snow outside.
    R(g, x, y + 10, 4, 1, '#d9a860')
    R(g, x + 6, y + 10, 4, 1, '#d9a860')
    g.drawImage(house(p, town.looks[lot], true), x, y)
  }
}

function paintBase(art, st, looks, dawn, open, curEdge) {
  const key = looks.join('') + '|' + dawn + '|' + open + '|' + curEdge
  if (art.key === key) return
  art.key = key
  compose(art.g, art, art.night, looks, st, open, curEdge)
  if (dawn) {
    compose(art.sg, art, art.dawn, looks, st, open, curEdge)
    art.g.globalAlpha = dawn
    art.g.drawImage(art.spare, 0, 0)
  }
  art.g.globalAlpha = 1
  // Street lamps, until it's light.
  if (dawn < 0.7)
    for (const [x, y] of LAMPS) {
      R(art.g, x + 4, y - 7, 2, 1, PAL.ink)
      R(art.g, x + 4, y - 6, 2, 2, PAL.litHot)
    }
}

// ---------- what drifts, flies and floats ----------

export const newEffects = () => ({ flakes: [], bits: [], smoke: [], floats: [] })
export function resetEffects(fx) {
  fx.bits = []
  fx.smoke = []
  fx.floats = []
}
export function floatText(fx, x, y, text, color = '#ffffff', big = false) {
  fx.floats.push({ x: clamp(x, 14, AW - 14), y: Math.max(12, y), text, color, big, life: big ? 2 : 1.4 })
}
// A handful of bits thrown up from a point: confetti, sparks or snow.
export function burst(fx, x, y, colors, n = 14, speed = 34) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5,
      v = speed * (0.5 + Math.random() * 0.7)
    fx.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 16, life: 0.6 + Math.random() * 0.5, color: colors[i % colors.length], s: Math.random() < 0.4 ? 2 : 1 })
  }
}

export function updateEffects(fx, dt, view) {
  const rate = view.town.fall[clamp(Math.floor(view.T / 10), 0, 17)] ?? 1
  const want = view.reduced ? 0 : view.planning ? 26 : 34 + rate * 22
  while (fx.flakes.length < want) fx.flakes.push({ x: Math.random() * (AW + 40) - 20, y: Math.random() * AH, v: 9 + Math.random() * 14, s: Math.random() < 0.18 ? 2 : 1, p: Math.random() * 6 })
  if (fx.flakes.length > want) fx.flakes.length = want
  const wind = 6 + rate * 3
  for (const f of fx.flakes) {
    f.y += f.v * dt
    f.x += (wind + Math.sin(f.p + f.y * 0.05) * 4) * dt * (f.s === 2 ? 1.3 : 1)
    if (f.y > AH + 2 || f.x > AW + 4) {
      f.y = -2
      f.x = Math.random() * (AW + 40) - 40
    }
  }
  if (view.reduced) fx.bits = []
  else {
    // Snow off the blade: a plume to the right, where a real plow throws it.
    const st = view.plow
    if (st && st.moving && st.fresh) {
      const [ax, ay] = STEPS[st.d]
      const rx = -ay,
        ry = ax
      for (let k = 0; k < 4; k++) {
        const v = 16 + Math.random() * 26,
          across = Math.random() * 5
        fx.bits.push({
          x: st.pos[0] + ax * 7 + rx * across,
          y: st.pos[1] + ay * 7 + ry * across,
          vx: rx * v + ax * (4 + Math.random() * 14),
          vy: ry * v + ay * (4 + Math.random() * 14) - 9,
          life: 0.3 + Math.random() * 0.35,
          color: k % 3 ? '#ffffff' : '#a9bcf0',
          s: Math.random() < 0.35 ? 2 : 1,
        })
      }
    }
    // Chimneys, once people are up.
    if (!view.planning)
      for (let lot = 0; lot < BLOCKS * 4; lot++) {
        if (st.last[lotEdge[lot]] < 0 || view.town.lots[lot] !== LOT_HOUSE || Math.random() > dt * 0.8) continue
        const [x, y] = chimneyXY(lot, view.town.looks[lot])
        fx.smoke.push({ x: x + 0.5, y: y - 1, life: 1.8 })
      }
  }
  for (const s of fx.bits) {
    s.x += s.vx * dt
    s.y += s.vy * dt
    s.vy += 44 * dt
    s.life -= dt
  }
  for (const s of fx.smoke) {
    s.y -= 5 * dt
    s.x += 2.5 * dt
    s.life -= dt
  }
  for (const f of fx.floats) {
    f.y -= (f.big ? 7 : 9) * dt
    f.life -= dt
  }
  fx.bits = fx.bits.filter((s) => s.life > 0).slice(-400)
  fx.smoke = fx.smoke.filter((s) => s.life > 0).slice(-120)
  fx.floats = fx.floats.filter((f) => f.life > 0)
}

// ---------- a frame ----------

let beaconGlow = null
export function draw(g, view) {
  const { art, town, T, now, fx } = view
  const st = view.plow
  const move = st.moving && st.cur >= 0 ? view.run.moves[st.cur] : null
  const looks = looksAt(town, view.run, st.last, T)
  const dawn = dawnAt(T)
  st.heading = move ? move.to : -1
  paintBase(art, st, looks, dawn, !!view.schoolOpen, move ? move.e : -1)

  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.drawImage(art.base, 0, 0)

  // The street the plow is clearing right now, up to the blade.
  if (move) {
    const [x, y, w, h] = edgeRect(move.e)
    const [px, py] = st.pos.map(Math.round)
    const done = [
      [x, clamp(py - 6, y, y + h), w, 0],
      [x, y, clamp(px + 6 - x, 0, w), h],
      [x, y, w, clamp(py + 6 - y, 0, h)],
      [clamp(px - 6, x, x + w), y, 0, h],
    ][move.d]
    if (move.d === 0) done[3] = y + h - done[1]
    if (move.d === 3) done[2] = x + w - done[0]
    const to = nodeXY(move.to)
    const near = Math.abs(px - to[0]) + Math.abs(py - to[1]) < 9
    for (const [half, a] of [
      [art.night, 1],
      [art.dawn, dawn],
    ]) {
      if (!a) continue
      g.globalAlpha = a
      cut(g, half.streets(LOOK.clear), ...done)
      if (near) cut(g, half.streets(LOOK.clear), to[0] - 4, to[1] - 4, 8, 8)
    }
    g.globalAlpha = 1
  }

  const under = view.overlays
  if (under) streetsWanted(g, view)
  if (view.call?.kind === 'tree') treeDown(g, view.call.edge)
  if (under && view.busNeed) busDots(g, view)
  if (under && view.route) routeLine(g, view)
  if (under && view.ghost) ghostLine(g, view)

  if (fx) for (const s of fx.bits) R(g, Math.round(s.x), Math.round(s.y), s.s, s.s, s.color)
  if (view.bus) {
    const b = view.bus
    const img = busSprite(b.d)
    beam(g, b.pos, b.d, dawn)
    g.drawImage(img, Math.round(b.pos[0] - img.width / 2), Math.round(b.pos[1] - img.height / 2) + (b.stuck && !view.reduced ? Math.round(Math.sin(now * 30)) : 0))
  }
  if (view.showPlow) {
    const blink = view.reduced || Math.floor(now * 3) % 2 === 0
    beaconGlow ??= glow(13, '#ffab33')
    if (blink) {
      g.globalAlpha = 0.4
      g.drawImage(beaconGlow, Math.round(st.pos[0]) - 13, Math.round(st.pos[1]) - 13)
      g.globalAlpha = 1
    }
    beam(g, st.pos, st.d, dawn)
    if (under && view.head != null) headRing(g, view)
    const img = plowSprite(st.d, blink)
    g.drawImage(img, Math.round(st.pos[0] - img.width / 2), Math.round(st.pos[1] - img.height / 2))
  }

  if (fx) {
    for (const s of fx.smoke) {
      g.globalAlpha = clamp(s.life / 1.8, 0, 1) * 0.55
      R(g, Math.round(s.x), Math.round(s.y), s.life < 1 ? 2 : 1, 1, '#dfe6fa')
    }
    // Falling snow, under anything there is to read.
    for (const f of fx.flakes) {
      g.globalAlpha = f.s === 2 ? 0.9 : 0.6
      R(g, Math.round(f.x), Math.round(f.y), f.s, f.s, '#ffffff')
    }
    g.globalAlpha = 1
  }

  if (under) labels(g, view)

  if (fx)
    for (const f of fx.floats) {
      g.globalAlpha = clamp(f.life * 2, 0, 1)
      if (f.big) bigText(g, f.text, f.x, f.y, f.color, true)
      else drawText(g, f.text, f.x, f.y, f.color, { outline: PAL.ink, center: true })
    }
  g.globalAlpha = 1
}

// Headlights: a cone of dithered light on the snow ahead.
function beam(g, [x, y], d, dawn) {
  if (dawn >= 0.8) return
  const [ax, ay] = STEPS[d]
  g.globalAlpha = 0.45
  for (let k = 0; k < 13; k++) {
    const half = 3 + (k >> 2)
    for (let s = -half; s < half; s++) {
      if ((k + s) & 1 || (k > 8 && k & 1)) continue
      R(g, Math.round(x + ax * (9 + k) - ay * s), Math.round(y + ay * (9 + k) + ax * s), 1, 1, PAL.litHot)
    }
  }
  g.globalAlpha = 1
}

// ---------- letters ----------

const bigCache = new Map()
export const bigWidth = (s) => [...s].reduce((w, ch) => w + (BIG[ch] || BIG['?'])[0].length + 1, -1)
function bigImage(s, color, outline) {
  const key = s + color + outline
  let c = bigCache.get(key)
  if (c) return c
  c = makeCanvas(bigWidth(s) + 2, 9)
  const g = ctx2d(c)
  const plot = (fill, spots) => {
    let x = 1
    for (const ch of s) {
      const art = BIG[ch] || BIG['?']
      art.forEach((row, y) => [...row].forEach((v, i) => v === '#' && spots.forEach(([dx, dy]) => R(g, x + i + dx, 1 + y + dy, 1, 1, fill))))
      x += art[0].length + 1
    }
  }
  if (outline) plot(PAL.ink, [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]])
  plot(color, [[0, 0]])
  if (bigCache.size > 200) bigCache.clear()
  bigCache.set(key, c)
  return c
}
function bigText(g, s, cx, y, color, outline = false) {
  const img = bigImage(s, color, outline)
  g.drawImage(img, Math.round(cx - img.width / 2), Math.round(y) - 1)
}

// ---------- the plan, drawn on the town ----------

// The streets with an early shift on them, marked along both curbs until
// they're cleared.
function streetsWanted(g, view) {
  const call = view.call?.shift
  const wanted = call ? [...view.town.early, call] : view.town.early
  wanted.forEach((x, i) => {
    const state = (view.shifts[i] ?? call).state
    if (state === 'ok' || state === 'late') return
    const [ex, ey, w, h] = edgeRect(x.edge)
    const color = state === 'gone' ? '#c4524a' : x === call ? '#ff5a4a' : PAL.amber
    const flat = horizontal(x.edge)
    for (let k = 0; k < 24; k += 4) {
      R(g, flat ? ex + k : ex, flat ? ey : ey + k, flat ? 3 : 2, flat ? 2 : 3, color)
      R(g, flat ? ex + k : ex + w - 2, flat ? ey + h - 2 : ey + k, flat ? 3 : 2, flat ? 2 : 3, color)
    }
  })
}

// The tree across a street: its trunk from curb to curb, snow on the branches,
// and a cone either side.
const TREE = ['....g.g.g...', '..gGgGwGgGg.', '.gGwGGgGGwGg', 'tttttttGGGgG', 'TTTTTTTgGGGg', '.gGGgGGwGGg.', '..gGwGgGgGg.', '....g.g.g...']
const CONE = ['.o.', '.w.', 'ooo']
function treeDown(g, e) {
  const [x, y, w, h] = edgeRect(e)
  const cx = Math.round(x + w / 2),
    cy = Math.round(y + h / 2)
  const ink = { g: '#17402f', G: '#2f7a4f', w: '#eef4ff', t: '#a9713f', T: '#6b4222', o: PAL.orange }
  const flat = horizontal(e)
  // Lying across: up and down on an east-west street, sideways on the others.
  const put = (art, ox, oy, turn) => {
    const dot = (i, j, dx, dy, c) => (turn ? R(g, ox + j + dy, oy + i + dx, 1, 1, c) : R(g, ox + i + dx, oy + j + dy, 1, 1, c))
    const each = (f) => art.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && f(i, j, ch)))
    each((i, j) => [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy]) => dot(i, j, dx, dy, PAL.ink)))
    each((i, j, ch) => dot(i, j, 0, 0, ink[ch]))
  }
  if (flat) put(TREE, cx - 4, cy - 6, true)
  else put(TREE, cx - 6, cy - 4, false)
  for (const k of [-10, 8]) put(CONE, flat ? cx + k : cx - 1, flat ? cy - 1 : cy + k, false)
}

// The bus's way to school. The dots run once it's clear all the way.
function busDots(g, view) {
  const { path, left } = view.busNeed
  const todo = new Set(left)
  const off = left.length ? 4 : Math.floor(view.now * 8) % 8
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = center(path[i - 1]),
      [bx, by] = center(path[i])
    const sx = Math.sign(bx - ax),
      sy = Math.sign(by - ay)
    const e = edgeBetween(path[i - 1], path[i])
    for (let k = off; k < 32; k += 8) {
      const x = ax + sx * k,
        y = ay + sy * k
      R(g, x - 2, y - 2, 4, 4, todo.has(e) ? '#8a5a00' : PAL.ink)
      R(g, x - 1, y - 1, 2, 2, PAL.yellow)
    }
  }
}

const FRESH = [PAL.orange, '#a9500c'],
  AGAIN = ['#ffd9a8', '#87684f']
function routeLine(g, view) {
  const { moves } = view.route
  const lines = (view.route.lanes ??= laneLines(moves, center))
  const from = view.routeFrom ?? 0
  const phase = Math.floor(view.now * 14)
  let at = 0
  for (let i = from; i < moves.length; i++) {
    const [hot, dim] = moves[i].fresh ? FRESH : AGAIN
    for (let k = 1; k < lines[i].length; k++) at = dashes(g, lines[i][k - 1], lines[i][k], hot, dim, at, phase)
  }
  if (!view.reduced) return
  // With nothing moving, arrowheads halfway along say which way it runs.
  for (let i = from; i < moves.length; i++) {
    const [a, b] = [lines[i][0], lines[i][1]]
    arrow(g, Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2), moves[i].d, '#ffffff')
  }
}
// A two-pixel line whose bright dashes run the way it's driven.
function dashes(g, [ax, ay], [bx, by], hot, dim, at, phase) {
  const len = Math.abs(bx - ax) + Math.abs(by - ay)
  const sx = Math.sign(bx - ax),
    sy = Math.sign(by - ay)
  R(g, Math.min(ax, bx) - 1, Math.min(ay, by) - 1, Math.abs(bx - ax) + 2, Math.abs(by - ay) + 2, dim)
  const ON = 5,
    GAP = 8
  for (let k = -((((at - phase) % GAP) + GAP) % GAP); k < len; k += GAP) {
    const s = Math.max(0, k),
      e = Math.min(len, k + ON)
    if (e <= s) continue
    const x0 = ax + sx * s,
      y0 = ay + sy * s,
      x1 = ax + sx * e,
      y1 = ay + sy * e
    R(g, Math.min(x0, x1) - 1, Math.min(y0, y1) - 1, Math.max(2, Math.abs(x1 - x0)), Math.max(2, Math.abs(y1 - y0)), hot)
  }
  return at + len
}
const ARROW = ['.##.', '####']
function arrow(g, x, y, d, color) {
  ARROW.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch !== '#') return
      const a = i - 2,
        b = j - 1
      const [dx, dy] = [
        [a, b],
        [-b - 1, a],
        [a, -b - 1],
        [b, a],
      ][d]
      R(g, x + dx, y + dy, 1, 1, color)
    }),
  )
}

function ghostLine(g, view) {
  const { nodes } = view.ghost
  const off = Math.floor(view.now * 10) % 6
  for (let i = 1; i < nodes.length; i++) {
    const [ax, ay] = center(nodes[i - 1]),
      [bx, by] = center(nodes[i])
    for (let k = off; k < 32; k += 6) {
      const x = ax + Math.sign(bx - ax) * k,
        y = ay + Math.sign(by - ay) * k
      R(g, x - 2, y - 2, 4, 4, '#7a3a12')
      R(g, x - 1, y - 1, 2, 2, PAL.orange)
    }
  }
}

// The end of the route: a ring to drag from, with arrows down the open streets
// until the first one's drawn.
function headRing(g, view) {
  const [x, y] = center(view.head)
  const beat = Math.floor(view.now * 3) % 2
  ring(g, x, y, 12 + beat, PAL.ink)
  ring(g, x, y, 11 + beat, PAL.orange)
  if (view.route.moves.length) return
  for (let d = 0; d < 4; d++) {
    const m = neighbour(view.head, d)
    if (m < 0 || !view.town.open[edgeBetween(view.head, m)]) continue
    const [ax, ay] = STEPS[d]
    for (const [k, c] of [[17, PAL.ink], [16, PAL.orange]]) {
      const px = x + ax * (k + beat * 2),
        py = y + ay * (k + beat * 2)
      const size = c === PAL.ink ? 4 : 3
      for (let j = 0; j < size; j++) {
        const half = size - j
        if (ax) R(g, px + ax * j - (ax < 0 ? 1 : 0), py - half, 1, half * 2, c)
        else R(g, px - half, py + ay * j - (ay < 0 ? 1 : 0), half * 2, 1, c)
      }
    }
  }
}

// Words and times, above everything else.
function labels(g, view) {
  const { town, now } = view
  const call = view.call?.shift
  const tags = call ? [...town.early, call] : town.early
  tags.forEach((x, i) => {
    const s = view.shifts[i] ?? call
    const [bx, by] = blockXY(x.lot >> 2)
    const [hx] = lotXY(x.lot)
    const top = (x.lot & 3) < 2
    const y = top ? by + 13 : by
    const [back, ink] = {
      wait: s === call ? [Math.floor(now * 3) % 2 && !view.reduced ? '#ffffff' : '#ffd9d3', '#c4241a'] : view.hurry?.[i] && Math.floor(now * 4) % 2 ? [PAL.amber, PAL.ink] : ['#fff3c4', PAL.ink],
      ok: ['#177a43', '#ffffff'],
      late: ['#d8362b', '#ffffff'],
      gone: ['#7a2430', '#ffc9bd'],
    }[s.state]
    const text = s.state === 'late' ? '+' + -s.spare : clock(x.by)
    const shake = view.shake?.[i] ? Math.round(Math.sin(now * 40)) : 0
    plate(g, bx + 12 + shake, y, text, back, ink, 25)
    // A pointer to whose tag it is.
    const px = hx + 4 + shake
    for (let k = 0; k < 3; k++) {
      const py = top ? y - 1 - k : y + 11 + k
      R(g, px - 2 + k, py, 6 - k * 2, 1, PAL.ink)
      if (k < 2) R(g, px - 1 + k, py, 4 - k * 2, 1, back)
    }
    if (s.state === 'ok') tick(g, bx + 21, y - 3)
  })
  if (view.cursor != null) {
    const [x, y] = center(view.cursor)
    ring(g, x, y, 7, PAL.ink)
    ring(g, x, y, 6, view.cursorBad ? '#ff7a6a' : '#ffffff')
  }
  if (view.chip) {
    const [x, y] = center(view.chip.at)
    const h = view.chip.note ? 19 : 11
    const w = Math.max(bigWidth(view.chip.text), view.chip.note ? textWidth(view.chip.note) : 0) + 6
    const cx = clamp(x, w / 2 + 2, AW - w / 2 - 2)
    const cy = y - 16 - h < 2 ? y + 16 : y - 16 - h
    R(g, Math.round(cx - w / 2) - 1, cy - 1, w + 2, h + 2, PAL.ink)
    R(g, Math.round(cx - w / 2), cy, w, h, view.chip.bad ? '#d8362b' : '#2b3566')
    bigText(g, view.chip.text, cx, cy + 2, '#ffffff')
    if (view.chip.note) drawText(g, view.chip.note, cx, cy + 12, view.chip.bad ? '#ffe0d8' : PAL.lit, { center: true })
  }
  if (view.label) plate(g, AW / 2, 5, view.label.text, view.label.bg || '#2b3566', view.label.color || '#ffffff')
}

function plate(g, cx, y, text, back, ink, wide = 0) {
  const w = Math.max(wide, bigWidth(text) + 6)
  const x = Math.round(cx - w / 2)
  R(g, x, y, w, 11, PAL.ink)
  R(g, x + 1, y + 1, w - 2, 9, back)
  bigText(g, text, cx, y + 2, ink)
}
const TICK = ['.....#.', '....##.', '.#.##..', '.###...', '..#....']
function tick(g, x, y) {
  R(g, x - 1, y - 1, 9, 7, PAL.ink)
  R(g, x, y, 7, 5, '#7cf5c4')
  TICK.forEach((row, j) => [...row].forEach((ch, i) => ch === '#' && R(g, x + i, y + j, 1, 1, PAL.ink)))
}

const rings = new Map()
function ring(g, cx, cy, r, color) {
  if (!rings.has(r)) {
    // Around the middle of the street, which falls between two pixels.
    const spots = []
    for (let y = -r - 1; y <= r; y++)
      for (let x = -r - 1; x <= r; x++) {
        const far = Math.hypot(x + 0.5, y + 0.5)
        if (far > r - 0.4 && far <= r + 0.6) spots.push([x, y])
      }
    rings.set(r, spots)
  }
  for (const [x, y] of rings.get(r)) R(g, cx + x, cy + y, 1, 1, color)
}
