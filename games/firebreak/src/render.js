// Draws one frame of the valley: ground, scorch and trenches, then trees,
// cabins and flames row by row so nearer things overlap farther ones, then
// smoke, dusk light and the fire's glow, and the planning overlays on top.
import { COLS, ROWS, N, GRASS, BRUSH, FOREST, CABIN, WATER, DIRS, BURNS, idx } from './land.js'
import { FUEL } from './fire.js'
import { T, AW, AH, R, h3, drawText, textWidth, clamp } from './pixel.js'
import { PAL, pine, snag, cabin, flame, FLAME_SIZES, scorch, dugTile, glow, puff } from './paint.js'

const smoke = []
const embers = []
const streaks = []

// Where each cell is at time t: 0 untouched, 1 burning, 2 burnt; and how far
// through its burn it is.
function cellAt(fire, i, t) {
  const a = fire.start[i]
  if (a < 0 || a > t) return [0, 0]
  const b = fire.out[i]
  if (b >= 0 && b <= t) return [2, t - b]
  return [1, (t - a) / FUEL[fire.valley.land[i]].D]
}

const intensity = (f) => (f < 0.12 ? f / 0.12 : f > 0.6 ? Math.max(0.25, 1 - ((f - 0.6) / 0.4) * 0.75) : 1)

export function resetEffects() {
  smoke.length = 0
  embers.length = 0
}

// Particles move on real time, not simulation ticks.
export function updateEffects(dt, view) {
  const { fire, t, wind, playing } = view
  const [wx, wy] = DIRS[wind.dir]
  const wl = Math.hypot(wx, wy)
  const speed = 6 + wind.strength * 5
  const vx = (wx / wl) * speed,
    vy = (wy / wl) * speed
  if (fire) {
    const burning = []
    for (const i of view.burningNow || []) burning.push(i)
    const want = Math.min(3, burning.length * dt * (playing ? 1.6 : 0.5))
    let n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0)
    while (n-- > 0 && smoke.length < 220) {
      const c = burning[Math.floor(Math.random() * burning.length)]
      smoke.push({
        x: (c % COLS) * T + 4 + (Math.random() - 0.5) * 6,
        y: ((c / COLS) | 0) * T + 1,
        age: 0,
        life: 2.2 + Math.random() * 2,
        r: Math.random() < 0.5 ? 2 : 3,
        tone: Math.random() < 0.4 ? 1 : 0,
      })
    }
    const sparks = Math.min(2, burning.length * dt * 0.6)
    let m = Math.floor(sparks) + (Math.random() < sparks % 1 ? 1 : 0)
    while (m-- > 0 && embers.length < 80) {
      const c = burning[Math.floor(Math.random() * burning.length)]
      if (fire.valley.land[c] !== FOREST && fire.valley.land[c] !== CABIN && Math.random() < 0.7) continue
      embers.push({ x: (c % COLS) * T + 2 + Math.random() * 4, y: ((c / COLS) | 0) * T - 2, age: 0, life: 0.6 + Math.random() * 0.9 })
    }
  }
  for (const p of smoke) {
    p.age += dt
    p.x += vx * dt * 0.9
    p.y += vy * dt * 0.9 - 7 * dt
    if (p.age > p.life * 0.4 && p.r < 5) p.r += dt * 1.2
  }
  for (const e of embers) {
    e.age += dt
    e.x += vx * dt * 1.4 + Math.sin(e.age * 9 + e.life * 7) * 6 * dt
    e.y += vy * dt * 1.4 - 12 * dt
  }
  for (let k = smoke.length - 1; k >= 0; k--) if (smoke[k].age > smoke[k].life) smoke.splice(k, 1)
  for (let k = embers.length - 1; k >= 0; k--) if (embers[k].age > embers[k].life) embers.splice(k, 1)

  // Wind streaks drift across the whole valley.
  while (streaks.length < 12)
    streaks.push({ x: Math.random() * AW, y: Math.random() * AH, age: Math.random() * 2, life: 1.6 + Math.random() * 1.4 })
  for (const s of streaks) {
    s.age += dt
    s.x += vx * dt * 2
    s.y += vy * dt * 2
    if (s.age > s.life) {
      s.x = Math.random() * AW
      s.y = Math.random() * AH
      s.age = 0
    }
  }
}

export function draw(g, view) {
  const { valley, ground, fire, t, now } = view
  const { land } = valley
  g.globalCompositeOperation = 'source-over'
  g.drawImage(ground, 0, 0)

  // Water glints.
  for (let i = 0; i < N; i++) {
    if (land[i] !== WATER) continue
    const x = (i % COLS) * T,
      y = ((i / COLS) | 0) * T
    const k = Math.floor(now * 1.5 + h3(i, 0, 500) * 7) % 7
    if (k < 2) R(g, x + 1 + Math.floor(h3(i, k, 501) * 5), y + 1 + Math.floor(h3(i, k, 502) * 6), 2, 1, PAL.water[3])
  }

  const states = view.states || new Uint8Array(N)
  const progress = view.progress || new Float32Array(N)
  if (fire) {
    for (let i = 0; i < N; i++) {
      const [st, f] = cellAt(fire, i, t)
      states[i] = st
      progress[i] = f
    }
  }

  // Scorch under burnt and late-burning cells.
  for (let i = 0; i < N; i++) {
    const st = states[i]
    if (!st || (st === 1 && progress[i] < 0.35)) continue
    const x = (i % COLS) * T,
      y = ((i / COLS) | 0) * T
    g.drawImage(scorch(Math.floor(h3(i, 0, 510) * 4)), x - 2, y - 2)
  }
  // Glowing coals on freshly burnt ground.
  for (let i = 0; i < N; i++) {
    if (states[i] !== 2 || progress[i] > 150) continue
    const x = (i % COLS) * T,
      y = ((i / COLS) | 0) * T
    const n = progress[i] < 60 ? 3 : 1
    for (let k = 0; k < n; k++) {
      if (h3(i, k + Math.floor(now * 4), 520) < 0.5) continue
      R(g, x + 1 + Math.floor(h3(i, k, 521) * 6), y + 1 + Math.floor(h3(i, k, 522) * 6), 1, 1, progress[i] < 60 ? PAL.fire[2] : PAL.fire[1])
    }
  }

  // Trenches.
  const dug = view.dug
  if (dug)
    for (let i = 0; i < N; i++) {
      if (!dug[i]) continue
      const x = i % COLS,
        y = (i / COLS) | 0
      const open = (xx, yy) => xx < 0 || yy < 0 || xx >= COLS || yy >= ROWS || !dug[idx(xx, yy)]
      const edges = (open(x, y - 1) ? 1 : 0) | (open(x + 1, y) ? 2 : 0) | (open(x, y + 1) ? 4 : 0) | (open(x - 1, y) ? 8 : 0)
      g.drawImage(dugTile(Math.floor(h3(i, 0, 530) * 3), edges), x * T, y * T)
      if (view.fresh && view.fresh[i] > 0) {
        const k = view.fresh[i]
        R(g, x * T + 2, y * T - Math.round(k * 4), 1, 1, PAL.dirt[2])
        R(g, x * T + 5, y * T - Math.round(k * 3), 1, 1, PAL.dirt[3])
      }
    }

  // Ground soaked by a water drop, glistening.
  const wet = view.wet
  if (wet)
    for (let i = 0; i < N; i++) {
      if (wet[i] <= t || states[i] || !BURNS[land[i]]) continue
      const X = (i % COLS) * T,
        Y = ((i / COLS) | 0) * T
      const fade = Math.min(1, (wet[i] - t) / 150)
      g.globalAlpha = 0.45 * fade
      for (let p = 0; p < 6; p++) R(g, X + Math.floor(h3(i, p, 570) * 7), Y + Math.floor(h3(i, p, 571) * 7), 1, 1, p < 2 ? PAL.foam : PAL.water[2 + (p & 1)])
      g.globalAlpha = 1
    }

  // Trees, cabins and flames, back to front.
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x,
        k = land[i]
      const st = states[i],
        f = progress[i]
      const X = x * T,
        Y = y * T
      if (k === FOREST && !(dug && dug[i])) {
        const jx = Math.round((h3(i, 0, 540) - 0.5) * 2)
        if (st === 2 || (st === 1 && f > 0.55)) g.drawImage(snag(Math.floor(h3(i, 0, 541) * 4)), X + jx, Y - 3)
        else g.drawImage(pine(h3(i, 0, 542) < 0.3 ? 1 : 0, Math.floor(h3(i, 0, 543) * 3), st === 1 && f > 0.25 ? 1 : 0), X - 1 + jx, Y - 5)
      } else if (k === CABIN) {
        g.drawImage(cabin(st === 2 || (st === 1 && f > 0.5) ? 1 : 0), X - 2, Y - 3)
        if (!st) chimneySmoke(g, X + 6, Y - 4, now, i)
      }
      if (st === 1) {
        const size = k === FOREST ? 2 : k === CABIN ? 3 : k === BRUSH ? 1 : 0
        const [w, h] = FLAME_SIZES[size]
        const frame = (Math.floor(now * 10) + Math.floor(h3(i, 0, 550) * 8)) % 8
        const hh = Math.max(1, Math.round(h * intensity(f)))
        const img = flame(size, frame)
        g.drawImage(img, 0, h - hh, w, hh, X + 4 - (w >> 1), Y + T - hh, w, hh)
      }
    }
  }

  // Smoke and embers.
  for (const p of smoke) {
    const life = p.age / p.life
    g.globalAlpha = clamp(Math.min(life * 6, (1 - life) * 1.4), 0, 0.75)
    g.drawImage(puff(Math.round(p.r), p.tone), Math.round(p.x - p.r), Math.round(p.y - p.r))
  }
  g.globalAlpha = 1
  for (const e of embers) R(g, Math.round(e.x), Math.round(e.y), 1, 1, e.age / e.life < 0.5 ? PAL.fire[4] : PAL.fire[2])

  // Evening light, then the fire's own glow on top.
  g.globalCompositeOperation = 'multiply'
  g.fillStyle = view.dusk || '#d8cfee'
  g.fillRect(0, 0, AW, AH)
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < N; i++) {
    if (states[i] !== 1) continue
    const x = (i % COLS) * T + 4,
      y = ((i / COLS) | 0) * T + 4
    const big = land[i] === FOREST || land[i] === CABIN
    g.drawImage(glow(big ? 14 : 10), x - (big ? 14 : 10), y - (big ? 14 : 10))
  }
  g.globalCompositeOperation = 'source-over'

  if (view.overlays) overlays(g, view, states)
}

function chimneySmoke(g, x, y, now, i) {
  for (let k = 0; k < 3; k++) {
    const p = (now * 0.6 + k / 3 + h3(i, 0, 560)) % 1
    g.globalAlpha = 0.55 * (1 - p)
    g.drawImage(puff(1, 1), Math.round(x + p * 4 + Math.sin(p * 6 + i) * 1.2) - 1, Math.round(y - p * 9) - 1)
  }
  g.globalAlpha = 1
}

// ---------- planning overlays ----------

function overlays(g, view, states) {
  const { now } = view
  // Where the fire will be in 15 seconds, as a marching orange dotted line.
  const fc = view.forecast
  if (fc) {
    const march = Math.floor(now * 6) % 4
    g.fillStyle = '#ffc04a'
    for (let i = 0; i < N; i++) {
      if (!fc[i]) continue
      const x = i % COLS,
        y = (i / COLS) | 0
      const X = x * T,
        Y = y * T
      const edge = (xx, yy) => xx >= 0 && yy >= 0 && xx < COLS && yy < ROWS && !fc[idx(xx, yy)]
      for (let p = 0; p < T; p++) {
        if ((p + X + Y + march) % 4 >= 2) continue
        if (edge(x, y - 1)) g.fillRect(X + p, Y, 1, 1)
        if (edge(x, y + 1)) g.fillRect(X + p, Y + T - 1, 1, 1)
        if (edge(x - 1, y)) g.fillRect(X, Y + p, 1, 1)
        if (edge(x + 1, y)) g.fillRect(X + T - 1, Y + p, 1, 1)
      }
    }
  }
  // Too hot to dig: the ring of cells next to the flames.
  const hot = view.hot
  if (hot) {
    g.fillStyle = 'rgba(255, 90, 60, 0.55)'
    for (let i = 0; i < N; i++) {
      if (!hot[i] || states[i] || !BURNS[view.valley.land[i]]) continue
      const X = (i % COLS) * T,
        Y = ((i / COLS) | 0) * T
      for (let p = 0; p < T; p += 2) g.fillRect(X + ((p + 1) % T), Y + p, 1, 1)
    }
  }
  // Wind streaks.
  if (view.wind) {
    const [wx, wy] = DIRS[view.wind.dir]
    const len = 3 + view.wind.strength * 2
    for (const s of streaks) {
      const a = Math.sin((s.age / s.life) * Math.PI)
      g.fillStyle = `rgba(255,255,255,${(0.32 * a).toFixed(3)})`
      for (let k = 0; k < len; k++) g.fillRect(Math.round(s.x - wx * k * 0.8), Math.round(s.y - wy * k * 0.8), 1, 1)
    }
  }
  if (view.crew) {
    queue(g, view)
    crew(g, view)
  }
  if (view.flying) for (const d of view.flying) incoming(g, d, view)
  if (view.marks) for (const m of view.marks) mark(g, m)
  // The cell under the pointer, or where a water drop would land.
  if (view.cursor != null) {
    const X = (view.cursor % COLS) * T,
      Y = ((view.cursor / COLS) | 0) * T
    if (view.dropMode) {
      ring(g, X + 4, Y + 4, 12 + Math.sin(now * 6), '#7fd4ff')
      ring(g, X + 4, Y + 4, 3, '#d6ecff')
    } else {
      g.strokeStyle = view.cursorBad ? '#ff5d6c' : '#f6f3ea'
      g.lineWidth = 1
      g.strokeRect(X + 0.5, Y + 0.5, T - 1, T - 1)
    }
  }
  compass(g, view)
}

// Cells marked for the crew: a dashed outline, gold, or red where the
// forecast says the fire gets there first. The crew's next cell fills as
// they dig it.
function queue(g, view) {
  const { queue: q, work } = view.crew
  const doomed = view.doomed
  const march = Math.floor(view.now * 4) % 4
  q.forEach((c, k) => {
    const X = (c % COLS) * T,
      Y = ((c / COLS) | 0) * T
    g.fillStyle = doomed && doomed.has(c) ? '#ff5d6c' : '#ffd36b'
    for (let p = 0; p < T - 1; p++) {
      if ((p + march) % 3 === 2) continue
      g.fillRect(X + p, Y, 1, 1)
      g.fillRect(X + T - 1, Y + p, 1, 1)
      g.fillRect(X + T - 1 - p, Y + T - 1, 1, 1)
      g.fillRect(X, Y + T - 1 - p, 1, 1)
    }
    if (k === 0 && work > 0) R(g, X + 1, Y + T - 3, Math.max(1, Math.round((T - 2) * work)), 2, PAL.dirt[3])
  })
}

// The crew: two figures in yellow shirts and white helmets, walking to the
// next marked cell and swinging shovels while they dig.
const crewPos = { x: null, y: null }
function crew(g, view) {
  const { at, busy } = view.crew
  if (at == null) {
    crewPos.x = null
    return
  }
  const tx = (at % COLS) * T + 4,
    ty = ((at / COLS) | 0) * T + 6
  if (crewPos.x == null) {
    crewPos.x = tx
    crewPos.y = ty
  }
  const dx = tx - crewPos.x,
    dy = ty - crewPos.y,
    d = Math.hypot(dx, dy)
  const step = Math.max(40, d * 4) * (view.dt || 0.016)
  if (d <= step) {
    crewPos.x = tx
    crewPos.y = ty
  } else {
    crewPos.x += (dx / d) * step
    crewPos.y += (dy / d) * step
  }
  const walking = d > 1
  for (const k of [0, 1]) {
    const x = Math.round(crewPos.x) - 4 + k * 5,
      y = Math.round(crewPos.y) - 7 + k
    const swing = busy && !walking ? Math.floor(view.now * 8 + k * 2) % 4 : 0
    const bob = walking ? Math.floor(view.now * 10 + k) % 2 : 0
    R(g, x, y + 7, 3, 1, 'rgba(7,6,13,0.45)')
    R(g, x, y - bob, 3, 1, '#f6f3ea')
    R(g, x + 1, y + 1 - bob, 1, 1, '#e8b48a')
    R(g, x, y + 2 - bob, 3, 2, '#ffd36b')
    R(g, x, y + 4 - bob, 1, 2, '#3d5a3a')
    R(g, x + 2, y + 4 - bob, 1, 2, '#3d5a3a')
    // The shovel: raised, then down into the dirt.
    if (swing < 2) {
      R(g, x + 3, y - 1 - bob, 1, 3, '#8a6a48')
      R(g, x + 3, y - 2 - bob, 1, 1, '#b4b4c2')
    } else {
      R(g, x + 3, y + 3, 1, 2, '#8a6a48')
      R(g, x + 3, y + 5, 2, 1, '#b4b4c2')
      if (swing === 3) R(g, x + 4 + k, y + 3, 1, 1, PAL.dirt[2])
    }
  }
}

function ring(g, cx, cy, r, color) {
  g.fillStyle = color
  const n = Math.max(12, Math.round(r * 5))
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1)
  }
}

// A water drop on its way: a target that tightens as it comes in, and the
// tanker's shadow sweeping over in the last moments.
function incoming(g, d, view) {
  const X = (d.c % COLS) * T + 4,
    Y = ((d.c / COLS) | 0) * T + 4
  const left = Math.max(0, d.at - view.t)
  ring(g, X, Y, 4 + left / 4, '#7fd4ff')
  g.fillStyle = '#d6ecff'
  for (let k = -2; k <= 2; k++) {
    g.fillRect(X + k, Y, 1, 1)
    g.fillRect(X, Y + k, 1, 1)
  }
  if (left < 24) {
    const [wx, wy] = DIRS[view.wind.dir]
    const wl = Math.hypot(wx, wy)
    const p = (left - 12) * 5
    const sx = Math.round(X - (wx / wl) * p),
      sy = Math.round(Y - (wy / wl) * p) + 6
    g.fillStyle = 'rgba(7,6,13,0.35)'
    g.fillRect(sx - 6, sy, 13, 2)
    g.fillRect(sx - 1, sy - 3, 3, 8)
  }
}

// Short-lived marks: a red cross where the crew gave up on a cell, rings of
// spray where a drop landed.
function mark(g, m) {
  const X = (m.c % COLS) * T,
    Y = ((m.c / COLS) | 0) * T
  if (m.kind === 'skip') {
    if (Math.floor(m.age * 6) % 2) return
    g.fillStyle = '#ff5d6c'
    for (let k = 1; k < T - 1; k++) {
      g.fillRect(X + k, Y + k, 1, 1)
      g.fillRect(X + T - 1 - k, Y + k, 1, 1)
    }
  } else if (m.kind === 'splash') {
    const k = m.age / 1.2
    g.globalAlpha = 1 - k
    ring(g, X + 4, Y + 4, 4 + k * 18, PAL.foam)
    ring(g, X + 4, Y + 4, 2 + k * 11, '#7fd4ff')
    g.globalAlpha = 1
  }
}

// The wind rose in the corner: an arrow showing where the wind blows to.
function compass(g, view) {
  const cx = AW - 14,
    cy = 14
  const a = view.windAngle ?? (view.wind.dir * Math.PI) / 4
  for (let y = -11; y <= 11; y++)
    for (let x = -11; x <= 11; x++) {
      const q = Math.hypot(x, y)
      if (q > 11.5) continue
      R(g, cx + x, cy + y, 1, 1, q > 10.5 ? '#07060d' : q > 9.5 ? '#3a4466' : 'rgba(12,14,30,0.78)')
    }
  drawText(g, 'N', cx - 1, cy - 9, '#8f9abb')
  const col = ['', '#f6f3ea', '#ffd36b', '#ff9a3c', '#ff5d3c'][view.wind.strength]
  const wob = Math.sin(view.now * 3) * 0.05 * view.wind.strength
  const dx = Math.sin(a + wob),
    dy = -Math.cos(a + wob)
  for (let k = -6; k <= 6; k++) R(g, Math.round(cx + dx * k), Math.round(cy + dy * k), 1, 1, col)
  for (const side of [-1, 1]) {
    const bx = dx * 6 - dy * side * 0,
      by = dy * 6
    for (let k = 1; k <= 3; k++)
      R(g, Math.round(cx + bx - dx * k + -dy * side * k * 0.9), Math.round(cy + by - dy * k + dx * side * k * 0.9), 1, 1, col)
  }
}

export { textWidth }
