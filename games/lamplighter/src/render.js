// Draws one frame: the town in the light of the hour, the lamps' warm patches
// and the windows they wake, the people and the cat, then what the wind is about
// to do, and the turn just taken as it plays out.
import { R, drawText, textImage, textWidth, clamp, h3, makeCanvas, ctx2d, dither } from './pixel.js'
import { PAL, paintTown, lampPost, windSign, signBox, rainCloud, tileCenter, wayOf, px, py, LAMP_UP } from './paint.js'
import { lampPatches, byLamplight, skyAt, REACH } from './light.js'
import { lamplighter, cat, bird } from './sprites.js'
import { AW, AH, OX, OY, COLS, ROWS, TILE, HOUSE, WATER, idx, inside } from './town.js'

// ---------- a town's pictures, painted once ----------

let scene = null
export function openTown(town) {
  const art = paintTown(town)
  const lamps = town.lamps.map((l) => ({ at: tileCenter(...l), patch: lampPatches(town, art.base, l), power: 0 }))
  // Each window belongs to the lamp nearest it, and a few wait until the town
  // is brighter before anybody gets up.
  const windows = art.windows.map((w, k) => {
    const d = lamps.map(({ at }) => Math.hypot(w.x - at[0], (w.y - at[1]) * 1.1))
    const lamp = d.indexOf(Math.min(...d))
    const n = h3(w.x, w.y, 31)
    return { ...w, lamp, after: 0.12 + Math.min(0.9, d[lamp] / 90) + (k % 3) * 0.08, needs: n < 0.62 ? 1 : n < 0.86 ? 3 : 5, on: 0 }
  })
  const near = (c) => {
    const d = lamps.map(({ at }) => Math.hypot(c.x - at[0], c.y - at[1]))
    return d.indexOf(Math.min(...d))
  }
  scene = {
    town,
    base: art.base,
    lamps,
    windows,
    chimneys: art.chimneys.map((c) => ({ ...c, lamp: near(c) })),
    warm: byLamplight(art.base),
    cat: catSpot(town, art.chimneys, near),
    water: [],
    ground: makeCanvas(AW, AH),
    hour: '',
  }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (town.grid[idx(x, y)] === WATER) scene.water.push([x, y])
  resetEffects()
}

// The cat keeps to one roof all night: one with a lamp close by, clear of the chimneys.
function catSpot(town, chimneys, near) {
  let best = null
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      if (town.grid[idx(x, y)] !== HOUSE) continue
      const at = { x: px(x) + 11, y: py(y) + 13 }
      if (chimneys.some((c) => Math.abs(c.x - at.x) < 14 && Math.abs(c.y - at.y) < 14)) continue
      const lamp = near(at)
      const [lx, ly] = tileCenter(...town.lamps[lamp])
      const d = Math.hypot(lx - at.x, ly - at.y)
      if (!best || d < best.d) best = { ...at, lamp, d }
    }
  return best
}

// The daylight picture, tinted for the hour. Only done again when the hour has
// moved on enough to show.
function tint(hour) {
  const key = hour.join()
  if (scene.hour === key) return
  scene.hour = key
  const g = (scene.gg ??= ctx2d(scene.ground))
  g.globalCompositeOperation = 'source-over'
  g.drawImage(scene.base, 0, 0)
  g.globalCompositeOperation = 'multiply'
  g.fillStyle = `rgb(${key})`
  g.fillRect(0, 0, AW, AH)
}

// ---------- things in the air ----------

let bits = [],
  floats = []
export function resetEffects() {
  bits = []
  floats = []
}
export const stirring = () => bits.length > 0 || floats.length > 0 || !!scene?.lamps.some((l) => l.moving)
export function floatText(x, y, text, color = '#ffffff') {
  floats.push({ x, y, text, color, life: 1.3 })
}
const spray = (n, make) => {
  for (let k = 0; k < n; k++) bits.push(make(k, n))
  bits = bits.slice(-260)
}
const wild = (r) => (Math.random() - 0.5) * r
// A lamp catches: sparks thrown up and out.
export function sparks(x, y) {
  spray(14, (k, n) => ({ x, y, vx: Math.cos((k / n) * 6.28) * (16 + wild(10)), vy: Math.sin((k / n) * 6.28) * 16 - 8, g: 40, life: 0.45 + Math.random() * 0.3, c: k % 3 ? '#ffd36b' : '#fff7d0', s: k % 4 ? 1 : 2 }))
}
// A lamp blown out: smoke, carried off the way the wind blew.
export function smoke(x, y, [dx, dy] = [0, 0]) {
  spray(12, () => ({ x: x + wild(4), y: y + wild(4), vx: dx * 34 + wild(12), vy: dy * 34 - 9 + wild(8), drag: 0.93, life: 0.6 + Math.random() * 0.5, c: Math.random() < 0.5 ? '#a7aec8' : '#6f7794', s: 2 }))
  spray(4, () => ({ x, y, vx: dx * 60 + wild(20), vy: dy * 60 + wild(20), drag: 0.95, life: 0.3, c: '#ff9a3c', s: 1 }))
}
// The turn's glow: one mote rising off each lamp still burning.
export function mote(x, y) {
  bits.push({ x: x - 1, y, vx: 0, vy: -20, life: 0.7, c: '#fff2b8', s: 2, glow: true })
}
// The whole town alight.
export function burst(x, y) {
  spray(26, (k) => {
    const a = Math.random() * 6.28,
      v = 14 + Math.random() * 40
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 26, g: 46, life: 0.8 + Math.random() * 0.8, c: ['#ffd36b', '#fff7d0', '#ff9a3c', '#7cf5c4', '#ff8fb0'][k % 5], s: k % 3 ? 2 : 1 }
  })
}

export function updateEffects(dt) {
  for (const p of bits) {
    p.life -= dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    if (p.g) p.vy += p.g * dt
    if (p.drag) (p.vx *= p.drag), (p.vy *= p.drag)
  }
  bits = bits.filter((p) => p.life > 0)
  for (const f of floats) {
    f.life -= dt
    f.y -= dt * 9
  }
  floats = floats.filter((f) => f.life > 0)
}

// Lamps grow and gutter out over a few frames; the windows follow. `at once`
// skips to how it'll end up.
export function stepLights(lit, dt, atOnce = false) {
  let burning = 0
  for (const v of lit) burning += v
  scene.lamps.forEach((l, i) => {
    const want = lit[i] ? 1 : 0
    l.power = atOnce ? want : want ? Math.min(1, l.power + dt * 4) : Math.max(0, l.power - dt * 5)
    l.moving = l.power !== want
  })
  for (const w of scene.windows) {
    const want = lit[w.lamp] && burning >= w.needs
    w.on = atOnce ? (want ? 9 : 0) : want ? Math.min(9, w.on + dt) : Math.max(0, Math.min(w.on, w.after + 0.5) - dt)
    if (!atOnce && (want ? w.on < w.after + 0.1 : w.on > 0)) scene.lamps[w.lamp].moving = true
  }
}

// ---------- one frame ----------

export function draw(g, view) {
  const { town, now, me } = view
  const { lamps } = scene
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  tint(skyAt(view.t))
  g.drawImage(scene.ground, 0, 0)
  if (view.dawn != null) dawnLight(g, view.dawn)

  // Lamplight, brighter than whatever's under it, never darker.
  g.globalCompositeOperation = 'lighten'
  lamps.forEach((l, i) => {
    if (!l.power) return
    const guttering = view.lean?.[i] && Math.floor(now * 7 + i) % 2
    const size = l.power < 0.34 ? 0 : l.power < 0.8 ? 1 : guttering ? 1 : h3(Math.floor(now * 6), i) < 0.16 ? 2 : 3
    g.drawImage(l.patch[size], l.at[0] - REACH, l.at[1] - REACH)
  })
  const tip = [me.at[0] + 4, me.at[1] - 4]
  carried(g, tip[0], tip[1])
  g.globalCompositeOperation = 'source-over'

  waterLights(g, now, lamps)
  for (const w of scene.windows) if (w.on > w.after) lightWindow(g, w)
  chimneySmoke(g, now, view.breeze)
  if (scene.cat) cat(g, scene.cat.x, scene.cat.y, lamps[scene.cat.lamp].power > 0.8, now)

  if (view.under) signs(g, view)

  // Lamps and the lamplighter, back to front.
  const items = lamps.map((l, i) => ({ y: l.at[1] + 9, draw: () => lampPost(g, l.at[0], l.at[1], l.power, now, view.lean?.[i] || null) }))
  items.push({ y: me.at[1] + 11, draw: () => lamplighter(g, ...me.at, { way: me.way, step: me.step, t: now, brace: me.brace, to: me.pole }) })
  items.sort((a, b) => a.y - b.y)
  for (const it of items) it.draw()
  g.globalCompositeOperation = 'lighter'
  for (const l of lamps) if (l.power > 0.5) g.drawImage(halo(), l.at[0] - 13, l.at[1] - LAMP_UP - 13)
  g.globalCompositeOperation = 'source-over'
  moths(g, now, lamps)

  for (const [x, y] of view.clouds || []) rainCloud(g, OX + x * TILE, OY + y * TILE, now)
  if (view.under) marks(g, view)
  if (view.anim) gusts(g, view.anim, now)
  if (view.dawn != null) flock(g, view.dawn)
  if (view.burned) burned(g, view.burned)

  for (const p of bits) {
    if (p.life < 0.16 && !p.glow && Math.floor(p.life * 40) % 2) continue
    R(g, Math.round(p.x), Math.round(p.y), p.s, p.s, p.c)
  }
  for (const f of floats) if (f.life > 0.25 || Math.floor(f.life * 24) % 2) drawText(g, f.text, clamp(f.x, 18, AW - 18), Math.max(3, f.y), f.color, { outline: PAL.ink, center: true })
  if (view.banner) banner(g, view.banner)
}

// The light at the end of her pole: a small warm round, cut from the town as
// lamplight shows it.
const R1 = 21
let spot = null,
  hole = null
function carried(g, x, y) {
  spot ??= makeCanvas(R1 * 2, R1 * 2)
  if (!hole) {
    hole = makeCanvas(R1 * 2, R1 * 2)
    const h = ctx2d(hole)
    for (let j = 0; j < R1 * 2; j++)
      for (let i = 0; i < R1 * 2; i++) {
        const k = 1 - Math.hypot(i + 0.5 - R1, j + 0.5 - R1) / R1
        if (k <= 0) continue
        const a = k > 0.42 ? 0.9 : k > 0.2 ? (dither(i, j) < 0.5 ? 0.9 : 0.55) : 0.45
        R(h, i, j, 1, 1, `rgba(0,0,0,${a})`)
      }
  }
  x = Math.round(x) - R1
  y = Math.round(y) - R1
  const s = ctx2d(spot)
  s.globalCompositeOperation = 'source-over'
  s.clearRect(0, 0, R1 * 2, R1 * 2)
  s.drawImage(scene.warm, x, y, R1 * 2, R1 * 2, 0, 0, R1 * 2, R1 * 2)
  s.globalCompositeOperation = 'destination-in'
  s.drawImage(hole, 0, 0)
  g.drawImage(spot, x, y)
}

let ring = null
function halo() {
  if (ring) return ring
  ring = makeCanvas(26, 26)
  const h = ctx2d(ring)
  for (let y = 0; y < 26; y++)
    for (let x = 0; x < 26; x++) {
      const k = 1 - Math.hypot(x + 0.5 - 13, y + 0.5 - 13) / 13
      if (k > 0 && dither(x, y) < k * 1.5) R(h, x, y, 1, 1, k > 0.5 ? 'rgba(255,190,90,0.34)' : 'rgba(255,150,70,0.2)')
    }
  return ring
}

function lightWindow(g, w) {
  R(g, w.x, w.y, w.w, w.h, '#ffc04e')
  R(g, w.x, w.y, w.w, Math.max(1, w.h - 3), '#ffe28a')
  if (w.w > 5) R(g, w.x + (w.w >> 1), w.y, 1, w.h, '#a5622c')
  // A little of it falls on the pavement.
  if (w.h === 5) for (let k = -1; k < w.w + 1; k++) if (dither(w.x + k, 1) < 0.6) R(g, w.x + k, w.y + 9, 1, 2, '#c98a4a')
}

// Stars in the canal, and the lamps' long wobbling reflections.
function waterLights(g, now, lamps) {
  for (const [x, y] of scene.water) {
    for (let k = 0; k < 2; k++) {
      const n = h3(x, y, 40 + k)
      if (Math.floor(now * 1.5 + n * 9) % 5 > 2) continue
      R(g, px(x) + 3 + Math.floor(n * 22), py(y) + 7 + Math.floor(h3(y, x, 50 + k) * 14), 1, 1, '#cfe0ff')
    }
    for (const l of lamps) {
      if (l.power < 0.8) continue
      const [lx, ly] = l.at
      if (Math.abs(lx - px(x) - TILE / 2) > TILE || Math.abs(ly - py(y) - TILE / 2) > TILE * 1.6) continue
      for (let k = 0; k < 5; k++) {
        const wob = Math.round(Math.sin(now * 3 + k * 1.7) * 2)
        const rx = clamp(lx, px(x) + 3, px(x) + TILE - 6) + wob - 1
        R(g, rx, py(y) + 6 + k * 4, 4 - (k % 2), 1, k < 3 ? '#ffd36b' : '#e2963c')
      }
    }
  }
}

// Smoke from the houses that are up, leaning the way the next wind will blow.
function chimneySmoke(g, now, breeze) {
  const [bx, by] = breeze || [0.25, 0]
  for (const c of scene.chimneys) {
    if (scene.lamps[c.lamp].power < 0.8) continue
    for (let k = 0; k < 4; k++) {
      const u = (now * 0.22 + k / 4 + h3(c.x, c.y)) % 1
      const s = u < 0.35 ? 2 : u < 0.75 ? 3 : 2
      if (u > 0.75 && k % 2) continue
      R(g, Math.round(c.x - 1 + bx * u * 13 + Math.sin(u * 7 + k) * 1.4), Math.round(c.y - 2 - u * 12 + by * u * 7), s, s, u < 0.4 ? '#a9a4b8' : '#7d7a94')
    }
  }
}

function moths(g, now, lamps) {
  lamps.forEach((l, i) => {
    if (l.power < 1) return
    for (let k = 0; k < 2; k++) {
      const a = now * (2.2 + k * 0.7) + i * 2 + k * 3
      R(g, Math.round(l.at[0] + Math.cos(a) * (8 + k * 3)), Math.round(l.at[1] - LAMP_UP + Math.sin(a * 1.6) * 6), 1, 1, '#fff2b8')
    }
  })
}

// ---------- what's about to happen ----------

// Under the people: where the wind will go, the rain's four tiles, and where
// she can step.
function signs(g, view) {
  const { now } = view
  for (const gst of view.later || []) trail(g, gst, now, false)
  for (const gst of view.threat.gusts) trail(g, gst, now, true)
  for (const [x, y] of view.laterRain || []) puddle(g, x, y, false, now)
  for (const [x, y] of view.nextRain || []) puddle(g, x, y, true, now)
  if (view.way) footsteps(g, view.way.path, now)
  for (const h of view.steps || []) if (h.m !== 'z') stepMark(g, h, view.hover === h.m, now)
}

// The line a gust takes, up to where it stops: three rows of dashes on the run
// for the coming one, a still dotted line for the one after.
function trail(g, gst, now, soon) {
  const [dx, dy] = wayOf(gst.from)
  const run = Math.floor(now * 22)
  for (const [x, y] of gst.cells) {
    const [cx, cy] = tileCenter(x, y)
    if (soon) {
      g.globalAlpha = 0.13
      R(g, px(x), py(y), TILE, TILE, PAL.wind)
      g.globalAlpha = 1
    }
    for (const [lane, len, gap, shift] of soon ? [[-8, 7, 7, 0], [0, 10, 4, 5], [8, 6, 8, 9]] : [[0, 2, 5, 0]])
      for (let s = -TILE / 2; s < TILE / 2; s++) {
        // Measured from the edge of the canvas, so the dashes join up from tile to tile.
        const along = dx ? (dx > 0 ? cx + s : AW - cx - s) : dy > 0 ? cy + s : AH - cy - s
        const at = (((along - (soon ? run : 0) + shift) % (len + gap)) + len + gap) % (len + gap)
        if (at >= len) continue
        R(g, dx ? cx + s : cx + lane, dy ? cy + s : cy + lane, 1, 1, soon ? (at > len - 3 ? '#ffffff' : PAL.wind) : PAL.windLo)
      }
  }
  if (!soon || !gst.stop || gst.by === 'you') return
  // It breaks on the house here.
  const [cx, cy] = tileCenter(...gst.stop)
  const ex = cx - dx * (TILE / 2 + 1),
    ey = cy - dy * (TILE / 2 + 1)
  for (let k = -9; k <= 9; k++) {
    const back = Math.abs(k) > 6 ? 2 : Math.abs(k) > 3 ? 1 : 0
    R(g, ex - dx * back + (dx ? 0 : k), ey - dy * back + (dy ? 0 : k), 1, 1, '#ffffff')
  }
}

function puddle(g, x, y, soon, now) {
  const x0 = OX + x * TILE,
    y0 = OY + y * TILE,
    s = TILE * 2
  const crawl = soon ? Math.floor(now * 6) : 0
  g.save()
  g.beginPath()
  g.rect(OX, OY, COLS * TILE, ROWS * TILE)
  g.clip()
  if (soon) {
    g.globalAlpha = 0.35
    R(g, x0, y0, s, s, '#1a2a50')
    g.globalAlpha = 1
  }
  for (let k = 0; k < s; k++) {
    if ((k + crawl) % 6 > (soon ? 3 : 1)) continue
    const c = soon ? PAL.wind : PAL.windLo
    R(g, x0 + k, y0, 1, 1, c)
    R(g, x0 + s - 1 - k, y0 + s - 1, 1, 1, c)
    R(g, x0, y0 + s - 1 - k, 1, 1, c)
    R(g, x0 + s - 1, y0 + k, 1, 1, c)
  }
  g.restore()
}

// Where a step would take her: a bracket round the tile and an arrow at its door.
function stepMark(g, { x, y, m }, hot, now) {
  const x0 = px(x),
    y0 = py(y)
  const c = hot ? '#ffffff' : PAL.step
  const len = hot ? 7 : 4
  for (const [cx, cy, sx, sy] of [[2, 2, 1, 1], [TILE - 3, 2, -1, 1], [2, TILE - 3, 1, -1], [TILE - 3, TILE - 3, -1, -1]]) {
    R(g, x0 + cx + (sx < 0 ? 1 - len : 0), y0 + cy, len, 1, c)
    R(g, x0 + cx, y0 + cy + (sy < 0 ? 1 - len : 0), 1, len, c)
  }
  const [dx, dy] = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }[m]
  const bob = Math.floor(now * 2.5) % 2
  const ax = x0 + TILE / 2 - dx * (9 - bob),
    ay = y0 + TILE / 2 - dy * (9 - bob)
  for (const [col, fat] of [[PAL.ink, 1], [c, 0]])
    for (let k = 0; k < 4; k++) {
      const w = 7 - k * 2
      const o = k - 1
      if (dx) R(g, ax + dx * o - fat, ay - (w >> 1) - fat, 1 + fat * 2, w + fat * 2, col)
      else R(g, ax - (w >> 1) - fat, ay + dy * o - fat, w + fat * 2, 1 + fat * 2, col)
    }
}

function footsteps(g, path, now) {
  const from = Math.floor(now * 8)
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = tileCenter(...path[i - 1]),
      [bx, by] = tileCenter(...path[i])
    for (let k = 0; k < 4; k++) {
      const u = (k + 0.5) / 4
      const on = (from - (i * 4 + k)) % 12 === 0 || (from - (i * 4 + k) + 1200) % 12 < 3
      R(g, Math.round(ax + (bx - ax) * u) - 1, Math.round(ay + (by - ay) * u) + 4, 2, 2, on ? '#ffd36b' : '#b98a54')
    }
  }
}

const FLAME = ['...k...', '..kyk..', '.kyyok.', '.kywok.', 'kyywook', 'kowwwok', '.kowok.', '..kkk..']
const SHIELD = ['kkkkkkk', 'kbbwbbk', 'kbbwbbk', 'kwwwwwk', 'kbbwbbk', '.kbwbk.', '..kbk..', '...k...']
const BADGE = { k: PAL.ink, y: '#ffd36b', o: '#ff9a3c', w: '#fff7d0', b: '#5f9fd8' }
function badge(g, rows, x, y) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] !== '.') R(g, x + i, y + j, 1, 1, BADGE[row[i]])
  })
}

// Over the people: the signs at the edge, the lamps in danger, and what each
// step is good for.
function marks(g, view) {
  const { town, now } = view
  for (const gst of view.later || []) windSign(g, gst.from, gst.i, 2, now)
  for (const gst of view.threat.gusts) {
    windSign(g, gst.from, gst.i, 1, now)
    if (gst.by === 'you') shield(g, view.me.at, wayOf(gst.from), now)
  }
  for (const [x, y] of view.laterRain || []) if (inside(clamp(x, 0, COLS - 1), clamp(y, 0, ROWS - 1))) signBox(g, clamp(OX + (x + 1) * TILE, 8, AW - 9), clamp(OY + (y + 1) * TILE, 8, AH - 9), 2, false)
  // A wind from the north has its sign right above the top row's lamps, so
  // there the tag goes beside the lamp instead.
  const signs = [...(view.later || []), ...view.threat.gusts].filter((gst) => gst.from === 'n').map((gst) => gst.i)
  for (const i of view.threat.out) {
    const [x, y] = town.lamps[i]
    danger(g, ...tileCenter(x, y), now, y || !signs.includes(x) ? 0 : x < COLS - 1 ? 1 : -1)
  }
  for (const h of view.steps || []) {
    const [x0, y0] = [px(h.x), py(h.y)]
    const icons = [h.lights.length && FLAME, h.saves.length && SHIELD].filter(Boolean)
    icons.forEach((rows, k) => badge(g, rows, h.m === 'z' ? x0 + 1 + k * 8 : x0 + TILE - 9 - k * 8, y0 + TILE - 10))
  }
  if (view.way) {
    const [cx, cy] = tileCenter(...town.lamps[view.way.lamp])
    pointer(g, cx, cy - 18 - (Math.floor(now * 3) % 2) * 2)
  }
  if (view.here) pointer(g, view.me.at[0], view.me.at[1] - 12 - (Math.floor(now * 3) % 2) * 2, 'YOU')
}

function pointer(g, x, y, text) {
  x = Math.round(x)
  y = Math.round(y)
  for (const [c, fat] of [[PAL.ink, 1], ['#ffd36b', 0]]) for (let k = 0; k < 4; k++) R(g, x - 3 + k - fat, y - 4 + k - fat, 7 - k * 2 + fat * 2, 1 + fat * 2, c)
  if (text) drawText(g, text, x + 1, y - 12, '#ffd36b', { outline: PAL.ink, center: true })
}

// Brackets round a lamp that the coming turn will put out, with a warning over it.
export function danger(g, cx, cy, now, side = 0) {
  const on = Math.floor(now * 4) % 2
  const c = on ? '#ffffff' : PAL.wind
  const top = cy - 17,
    s = 7
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = cx + sx * s,
      y = top + 8 + sy * s
    R(g, sx < 0 ? x - 1 : x - 3, y - 1, 5, 3, PAL.ink)
    R(g, x - 1, sy < 0 ? y - 1 : y - 3, 3, 5, PAL.ink)
    R(g, sx < 0 ? x : x - 2, y, 3, 1, c)
    R(g, x, sy < 0 ? y : y - 2, 1, 3, c)
  }
  const x = cx + side * (13 + on),
    y = side ? top + 5 : top - 9 - on
  R(g, x - 3, y - 1, 7, 9, PAL.ink)
  R(g, x - 2, y, 5, 7, PAL.wind)
  R(g, x, y + 1, 1, 3, PAL.ink)
  R(g, x, y + 5, 1, 1, PAL.ink)
}

// The wind breaks on her: an arc on the side it comes from.
export function shield(g, [x, y], [dx, dy], now) {
  const c = Math.floor(now * 5) % 2 ? '#ffffff' : PAL.wind
  const cx = Math.round(x - dx * 12),
    cy = Math.round(y - dy * 14)
  for (const [col, fat] of [[PAL.ink, 1], [c, 0]])
    for (let k = -8; k <= 8; k++) {
      const back = Math.round((k * k) / 16)
      R(g, cx + (dx ? dx * back : k) - fat, cy + (dy ? dy * back : k) - fat, (dx ? 2 : 1) + fat * 2, (dy ? 2 : 1) + fat * 2, col)
    }
}

// ---------- the turn as it plays out ----------

// Gusts sweeping in, as far as each one gets, with leaves in them.
function gusts(g, anim, now) {
  for (const s of anim.streaks) {
    const p = s.progress
    if (p <= 0 || p >= 1.45) continue
    const head = Math.min(1, p) * s.len
    const [ax, ay] = [Math.abs(s.dy), Math.abs(s.dx)]
    ;[-9, -4, 1, 6, 10].forEach((lane, k) => {
      const h = head - Math.abs(lane) * 0.8 + (k % 2) * 5
      const tail = Math.max(0, h - 40 - k * 6 + Math.max(0, p - 0.8) * 60)
      for (let d = Math.floor(tail); d < Math.min(h, s.len); d++) {
        const wave = Math.round(Math.sin(d * 0.14 + k * 1.3 - now * 6) * 1.6)
        const lit = d > h - 9
        if (!lit && (d + k * 3) % 11 > 8) continue
        R(g, Math.round(s.x0 + s.dx * d + ax * (lane + wave)), Math.round(s.y0 + s.dy * d + ay * (lane + wave)), 1, 1, lit ? '#ffffff' : k % 2 ? PAL.windLo : PAL.wind)
      }
      // A curl at the front of it.
      if (p < 1 && k % 2 === 0 && h > 6)
        for (const [a, b] of [[1, 0], [2, 1], [2, 2], [1, 3], [0, 3]]) R(g, Math.round(s.x0 + s.dx * (h + a) + ax * (lane - b)), Math.round(s.y0 + s.dy * (h + a) + ay * (lane - b)), 1, 1, '#ffffff')
    })
    for (let k = 0; k < 5; k++) {
      const d = head - 6 - k * 9
      if (d < 0) continue
      const flip = Math.floor(now * 14 + k) % 2
      R(g, Math.round(s.x0 + s.dx * d + ax * (Math.sin(d * 0.2 + k * 2) * 9)), Math.round(s.y0 + s.dy * d + ay * (Math.sin(d * 0.2 + k * 2) * 9)), 1 + flip, 2 - flip, k % 2 ? '#c98a4a' : '#7d9c6e')
    }
    // Where it breaks, on a wall or on her.
    if (p > 0.95 && s.by) {
      const u = (p - 0.95) / 0.5
      const ex = s.x0 + s.dx * s.len,
        ey = s.y0 + s.dy * s.len
      for (let k = -3; k <= 3; k++) {
        const out = 3 + u * 10
        R(g, Math.round(ex + ax * k * out * 0.6 - s.dx * out * (1 - Math.abs(k) / 5)), Math.round(ey + ay * k * out * 0.6 - s.dy * out * (1 - Math.abs(k) / 5)), 2, 2, s.by === 'you' ? '#ffffff' : PAL.wind)
      }
    }
  }
}

// ---------- dawn ----------

// Sunrise comes up the town from the east, a column at a time.
function dawnLight(g, u) {
  if (!scene.sunny) {
    scene.sunny = makeCanvas(AW, AH)
    const s = ctx2d(scene.sunny)
    s.drawImage(scene.base, 0, 0)
    s.globalCompositeOperation = 'multiply'
    s.fillStyle = `rgb(${skyAt(39)})`
    s.fillRect(0, 0, AW, AH)
  }
  const { sunny } = scene
  if (u >= 1) return g.drawImage(sunny, 0, 0)
  const edge = Math.round(AW - u * (AW + 64))
  if (edge < AW) g.drawImage(sunny, Math.max(0, edge + 32), 0, AW, AH, Math.max(0, edge + 32), 0, AW, AH)
  for (let x = Math.max(0, edge); x < Math.min(AW, edge + 32); x += 2) {
    const k = (x - edge) / 32
    for (let y = 0; y < AH; y += 2) if (dither(x >> 1, y >> 1) < k) g.drawImage(sunny, x, y, 2, 2, x, y, 2, 2)
  }
}
function flock(g, u) {
  if (u >= 1) return
  for (const [k, dx, dy] of [[0, 0, 0], [1, 11, -7], [2, 13, 8], [3, 24, -12]]) bird(g, AW + 10 - u * (AW + 60) + dx, 60 + dy - u * 34, u * 4 + k * 0.3)
}

// How long each lamp burned, on its own tag.
function burned(g, turns) {
  turns.forEach((n, i) => {
    const [cx, cy] = scene.lamps[i].at
    const text = String(n)
    const w = textWidth(text) + 6
    const x = Math.round(cx - w / 2)
    R(g, x, cy + 3, w, 9, PAL.ink)
    R(g, x + 1, cy + 4, w - 2, 7, n ? '#ffd36b' : '#39415f')
    drawText(g, text, cx + 0.5, cy + 5, n ? '#2a1c00' : '#b6c0de', { center: true })
  })
}

// Big letters across the middle of the top street.
function banner(g, { text, color = '#ffffff', back = '#26304f', y = 6, big = false }) {
  const s = big ? 2 : 1
  const w = textWidth(text) * s + 10 * s
  const h = 5 * s + 6 * s
  const x = Math.round(AW / 2 - w / 2)
  R(g, x, y + 1, w, h - 2, PAL.ink)
  R(g, x + 1, y, w - 2, h, PAL.ink)
  R(g, x + 1, y + 1, w - 2, h - 2, back)
  const img = textImage(text, color)
  g.drawImage(img, 0, 0, img.width, img.height, x + 5 * s, y + 3 * s, img.width * s, img.height * s)
}
