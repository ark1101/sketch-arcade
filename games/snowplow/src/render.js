// Draws one frame of the town: the snowy ground, whichever streets are plowed
// by the moment shown, the plow and the bus, night light, falling snow and the
// planning overlays.
import { R, drawText, textWidth, clamp, lerp, rgb } from './pixel.js'
import { PAL, edgeRect, lotXY, plowSprite, busSprite, glow, lamps, house } from './paint.js'
import { AW, AH, EDGES, NODES, nodeXY, edgeEnds, horizontal, neighbour, edgeBetween, STEPS } from './town.js'
import { snowAt, clock } from './plow.js'

const LAMPS = lamps()
let lampGlow = null,
  winGlow = null,
  headGlow = null,
  beaconGlow = null
let flakes = [],
  spray = [],
  smoke = [],
  floats = []

export function resetEffects() {
  spray = []
  smoke = []
  floats = []
}

export function floatText(x, y, text, color = '#ffffff') {
  floats.push({ x, y, text, color, life: 1.4 })
}

const center = (n) => nodeXY(n)

// Where the plow is at minute T of a run, and which streets it has cleared.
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

function nightTint(T) {
  const keys = [
    [0, '#7d8ac0'],
    [150, '#94a0d0'],
    [180, '#d2c9e2'],
    [200, '#f4e9e4'],
  ]
  let i = 0
  while (i < keys.length - 2 && T > keys[i + 1][0]) i++
  const [t0, c0] = keys[i],
    [t1, c1] = keys[i + 1]
  const k = clamp((T - t0) / (t1 - t0), 0, 1)
  const a = rgb(c0),
    b = rgb(c1)
  return `rgb(${a.map((v, j) => Math.round(lerp(v, b[j], k))).join(',')})`
}

export function updateEffects(dt, view) {
  const rate = view.town.fall[clamp(Math.floor(view.T / 10), 0, 17)] ?? 1
  const want = view.reduced ? 0 : 30 + rate * 28
  while (flakes.length < want)
    flakes.push({ x: Math.random() * (AW + 40) - 20, y: Math.random() * AH, v: 10 + Math.random() * 16, s: Math.random() < 0.18 ? 2 : 1, p: Math.random() * 6 })
  if (flakes.length > want) flakes.length = want
  const wind = 6 + rate * 3
  for (const f of flakes) {
    f.y += f.v * dt
    f.x += (wind + Math.sin(f.p + f.y * 0.05) * 4) * dt * (f.s === 2 ? 1.3 : 1)
    if (f.y > AH + 2 || f.x > AW + 4) {
      f.y = -2
      f.x = Math.random() * (AW + 40) - 40
    }
  }
  // Snow thrown off the blade while the plow is clearing fresh snow.
  const p = view.plow
  if (p && p.moving && p.fresh && !view.reduced) {
    const [sx, sy] = STEPS[p.d]
    for (let k = 0; k < 3; k++) {
      const side = Math.random() < 0.5 ? -1 : 1
      spray.push({
        x: p.pos[0] + sx * 5 + -sy * side * 3,
        y: p.pos[1] + sy * 5 + sx * side * 3,
        vx: -sy * side * (12 + Math.random() * 18) + sx * 6,
        vy: sx * side * (12 + Math.random() * 18) + sy * 6 - 6,
        life: 0.35 + Math.random() * 0.2,
      })
    }
  }
  for (const s of spray) {
    s.x += s.vx * dt
    s.y += s.vy * dt
    s.vy += 30 * dt
    s.life -= dt
  }
  spray = spray.filter((s) => s.life > 0)
  // Chimney smoke from houses with their lights on.
  if (view.lit && !view.reduced) {
    for (const lot of view.lit) {
      if (Math.random() > dt * 0.7) continue
      const [x, y] = lotXY(lot)
      const chim = (view.town.looks[lot] >> 3) & 1 ? 7 : 2
      smoke.push({ x: x + chim + 0.5, y: y + 1, life: 1.6 })
    }
  }
  for (const s of smoke) {
    s.y -= 5 * dt
    s.x += 2.5 * dt
    s.life -= dt
  }
  smoke = smoke.filter((s) => s.life > 0).slice(-160)
  for (const f of floats) {
    f.y -= 9 * dt
    f.life -= dt
  }
  floats = floats.filter((f) => f.life > 0)
}

export function draw(g, view) {
  const { town, ground, plowed, dust, T, now } = view
  lampGlow ??= glow(16)
  winGlow ??= glow(7)
  headGlow ??= glow(14, '255,244,214')
  beaconGlow ??= glow(12, '255,170,60')

  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.drawImage(ground, 0, 0)

  // Cleared streets, and the one the plow is clearing right now.
  const st = view.plow
  if (st) {
    const nodeDone = new Uint8Array(NODES)
    for (let e = 0; e < EDGES; e++) {
      if (st.last[e] < 0) continue
      const [x, y, w, h] = edgeRect(e)
      g.drawImage(plowed, x, y, w, h, x, y, w, h)
      for (const n of edgeEnds(e)) nodeDone[n] = 1
    }
    if (st.moving && st.cur >= 0) {
      const m = view.run.moves[st.cur]
      nodeDone[m.from] = 1
      const [x, y, w, h] = edgeRect(m.e)
      const [px, py] = st.pos
      let rx = x,
        ry = y,
        rw = w,
        rh = h
      if (horizontal(m.e)) {
        if (m.d === 1) rw = clamp(Math.round(px - x), 0, w)
        else {
          rx = clamp(Math.round(px), x, x + w)
          rw = x + w - rx
        }
      } else if (m.d === 2) rh = clamp(Math.round(py - y), 0, h)
      else {
        ry = clamp(Math.round(py), y, y + h)
        rh = y + h - ry
      }
      if (rw > 0 && rh > 0) g.drawImage(plowed, rx, ry, rw, rh, rx, ry, rw, rh)
    }
    const curEdge = st.moving && st.cur >= 0 ? view.run.moves[st.cur].e : -1
    for (let n = 0; n < NODES; n++) {
      if (!nodeDone[n]) continue
      const [x, y] = nodeXY(n)
      g.drawImage(plowed, x - 4, y - 4, 8, 8, x - 4, y - 4, 8, 8)
      // Banks across the sides no cleared street leads out of.
      for (let d = 0; d < 4; d++) {
        const m = neighbour(n, d)
        const e = m >= 0 ? edgeBetween(n, m) : -1
        if (e >= 0 && (st.last[e] >= 0 || e === curEdge)) continue
        const [bx, by, bw, bh] = [
          [x - 4, y - 4, 8, 1],
          [x + 3, y - 4, 1, 8],
          [x - 4, y + 3, 8, 1],
          [x - 4, y - 4, 1, 8],
        ][d]
        R(g, bx, by, bw, bh, PAL.bank)
      }
    }
    // Fresh snow settling on the cleared roads, but not on salted ones: those
    // get a scatter of grit instead.
    const salted = new Set()
    if (town.salt) for (const m of view.run.moves) if (m.salted && m.t1 <= T) salted.add(m.e)
    const now = snowAt(town, T)
    for (let e = 0; e < EDGES; e++) {
      if (st.last[e] < 0) continue
      if (salted.has(e)) {
        const [x, y, w, h] = edgeRect(e)
        for (let k = 0; k < (w * h) / 5; k++) {
          const sx = x + 1 + ((k * 7 + e * 3) % Math.max(1, w - 2)),
            sy = y + 1 + ((k * 5 + e * 11) % Math.max(1, h - 2))
          R(g, sx, sy, 1, 1, k % 3 ? 'rgba(196, 150, 110, 0.7)' : 'rgba(240, 228, 214, 0.8)')
        }
        continue
      }
      const depth = now - snowAt(town, st.last[e])
      const level = depth < 3 ? -1 : depth < 6 ? 0 : depth < 10 ? 1 : 2
      if (level < 0) continue
      const [x, y, w, h] = edgeRect(e)
      g.drawImage(dust[level], x + 1, y + 1, w - 2, h - 2, x + 1, y + 1, w - 2, h - 2)
    }
  }

  // Lit houses: windows on, drawn over the dark ones.
  if (view.lit) {
    for (const lot of view.lit) {
      const [x, y] = lotXY(lot)
      g.drawImage(house(town.looks[lot], true), x, y + 1)
    }
  }

  // The bus.
  if (view.bus) {
    const b = view.bus
    const [x, y] = b.pos
    const img = busSprite(b.d)
    g.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height / 2 + (b.stuck ? Math.round(Math.sin(now * 30)) : 0)))
  }
  // The plow.
  if (st && view.showPlow) {
    const blink = Math.floor(now * 4) % 2 === 0
    const img = plowSprite(st.d, blink)
    g.drawImage(img, Math.round(st.pos[0] - img.width / 2), Math.round(st.pos[1] - img.height / 2))
  }
  g.fillStyle = PAL.sparkle
  for (const s of spray) g.fillRect(Math.round(s.x), Math.round(s.y), 1, 1)

  // Night.
  g.globalCompositeOperation = 'multiply'
  g.fillStyle = nightTint(T)
  g.fillRect(0, 0, AW, AH)

  // Light.
  g.globalCompositeOperation = 'lighter'
  const dark = clamp(1 - (T - 160) / 40, 0, 1)
  if (dark > 0) {
    g.globalAlpha = 0.2 * dark
    for (const [x, y] of LAMPS) g.drawImage(lampGlow, x - 16, y - 16)
    if (view.lit) {
      g.globalAlpha = 0.32 * dark
      for (const lot of view.lit) {
        const [x, y] = lotXY(lot)
        g.drawImage(winGlow, x - 2, y)
      }
    }
  }
  if (st && view.showPlow) {
    const [sx, sy] = STEPS[st.d]
    g.globalAlpha = 0.45 * Math.max(0.3, dark)
    g.drawImage(headGlow, st.pos[0] + sx * 12 - 14, st.pos[1] + sy * 12 - 14)
    if (Math.floor(now * 4) % 2 === 0) {
      g.globalAlpha = 0.55
      g.drawImage(beaconGlow, st.pos[0] - 12, st.pos[1] - 12)
    }
  }
  if (view.bus) {
    const [sx, sy] = STEPS[view.bus.d]
    g.globalAlpha = 0.4
    g.drawImage(headGlow, view.bus.pos[0] + sx * 12 - 14, view.bus.pos[1] + sy * 12 - 14)
  }
  g.globalAlpha = 1
  g.globalCompositeOperation = 'source-over'

  // Lamp heads and lit window panes stay bright through the night tint.
  for (const [x, y] of LAMPS) {
    R(g, x + 3, y - 5, 2, 1, '#2b2f40')
    R(g, x + 3, y - 4, 2, 1, dark > 0 ? PAL.litHot : '#c9cbd4')
  }
  if (view.lit) {
    for (const lot of view.lit) {
      const [x, y] = lotXY(lot)
      R(g, x + 1, y + 7, 2, 2, PAL.lit)
      R(g, x + 7, y + 7, 2, 2, PAL.lit)
      R(g, x + 1, y + 7, 1, 1, PAL.litHot)
      R(g, x + 7, y + 7, 1, 1, PAL.litHot)
    }
  }
  for (const s of smoke) {
    g.globalAlpha = clamp(s.life / 1.6, 0, 1) * 0.5
    R(g, Math.round(s.x), Math.round(s.y), 1, 1, '#c8cbd8')
  }
  g.globalAlpha = 1

  if (view.overlays) overlays(g, view)

  // Falling snow over everything.
  for (const f of flakes) {
    g.globalAlpha = f.s === 2 ? 0.95 : 0.7
    R(g, Math.round(f.x), Math.round(f.y), f.s, f.s, '#ffffff')
  }
  g.globalAlpha = 1

  for (const f of floats) {
    g.globalAlpha = clamp(f.life * 1.5, 0, 1)
    drawText(g, f.text, f.x, f.y, f.color, { outline: '#141625', center: true })
  }
  g.globalAlpha = 1
}

// A dashed line along street centres, marching toward the plow's next move.
function dashes(g, nodes, color, phase, { width = 2, on = 4, off = 3, from = 0 } = {}) {
  let k = from
  for (let i = 1; i < nodes.length; i++) {
    const [ax, ay] = center(nodes[i - 1]),
      [bx, by] = center(nodes[i])
    const steps = Math.abs(bx - ax) + Math.abs(by - ay)
    const sx = Math.sign(bx - ax),
      sy = Math.sign(by - ay)
    for (let s = 0; s < steps; s++, k++) {
      if ((((k - phase) % (on + off)) + on + off) % (on + off) >= on) continue
      const x = ax + sx * s,
        y = ay + sy * s
      if (sx) R(g, x, y - (width >> 1), 1, width, color)
      else R(g, x - (width >> 1), y, width, 1, color)
    }
  }
  return k
}

function overlays(g, view) {
  const { town, now } = view
  const phase = Math.floor(now * 12)

  // The bus's way to school through cleared streets.
  if (view.busLine) dashes(g, view.busLine, '#ffd24a', phase, { width: 1, on: 2, off: 2 })

  // The planned route, fresh snow in orange, streets already cleared paler.
  if (view.route) {
    const r = view.route
    let k = 0
    for (let i = 0; i < r.moves.length; i++) {
      const m = r.moves[i]
      if (view.routeFrom != null && i < view.routeFrom) continue
      k = dashes(g, [m.from, m.to], m.fresh ? '#ff9b3d' : '#f6d7b0', phase, { from: k })
    }
    // Clock flags where the route passes each hour.
    for (const m of r.moves) {
      if (view.routeFrom != null) break
      for (const hr of [60, 120]) {
        if (m.t0 < hr && m.t1 >= hr) {
          const [x, y] = center(m.to)
          tag(g, clock(hr), x, y - 12, '#2a1a0c', '#ff9b3d')
        }
      }
    }
  }
  if (view.ghost && view.ghost.nodes.length > 1) {
    dashes(g, view.ghost.nodes, 'rgba(255,240,220,0.75)', phase, { width: 1, on: 2, off: 2 })
    const [x, y] = center(view.ghost.nodes[view.ghost.nodes.length - 1])
    tag(g, view.ghost.label, x, y - 12, view.ghost.bad ? '#ffb0a0' : '#ffffff', '#2a2d40')
  }

  // The plow's end of the route: a pulsing ring to drag from.
  if (view.head != null) {
    const [x, y] = center(view.head)
    const r = 6 + Math.round((Math.sin(now * 5) + 1) * 1)
    ring(g, x, y, r, '#ff9b3d')
  }
  if (view.cursor != null) {
    const [x, y] = center(view.cursor)
    ring(g, x, y, 5, view.cursorBad ? '#ff7a6a' : '#ffffff')
  }

  // Early shifts: who needs out, and by when.
  for (let i = 0; i < town.early.length; i++) {
    const x = town.early[i]
    const [hx, hy] = lotXY(x.lot)
    const state = view.early?.[i] ?? 'wait'
    const col = state === 'ok' ? '#9ff0a8' : state === 'late' ? '#ff8f80' : '#ffffff'
    const bg = state === 'ok' ? '#1f4a2c' : state === 'late' ? '#5a1f1f' : '#2a2d40'
    tag(g, clock(x.by), hx + 5, hy - 5, col, bg)
  }

  if (view.label) {
    const w = textWidth(view.label.text) + 8
    const x = Math.round(AW / 2 - w / 2)
    R(g, x, 6, w, 11, '#141625')
    R(g, x + 1, 7, w - 2, 9, view.label.bg || '#2a2d40')
    drawText(g, view.label.text, AW / 2, 9, view.label.color || '#ffffff', { center: true })
  }
}

function tag(g, text, x, y, color, bg) {
  const w = textWidth(text) + 4
  const left = Math.round(x - w / 2)
  R(g, left, y - 1, w, 7, bg)
  R(g, left + 1, y + 6, w - 2, 1, '#141625')
  drawText(g, text, x, y, color, { center: true })
}

function ring(g, cx, cy, r, color) {
  g.fillStyle = color
  const n = Math.max(16, r * 8)
  const seen = new Set()
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2
    const x = Math.round(cx + Math.cos(a) * r),
      y = Math.round(cy + Math.sin(a) * r)
    const key = x * 1000 + y
    if (seen.has(key)) continue
    seen.add(key)
    g.fillRect(x, y, 1, 1)
  }
}

export { center, LAMPS }
