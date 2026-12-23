// Light on the museum, worked out pixel by pixel. The building is painted as it
// would look by day; here each pixel is multiplied by the light that falls on it:
// a blue night everywhere, lamps and moonlight that never move, and the beams,
// which light exactly the floor a guard can see. No drawing in here, only sums.
import { COLS, OUTSIDE_Y, PLINTH, solidAt, tileAt } from './grid.js'
import { T, AW, AH } from './pixel.js'

const N = AW * AH
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
// Light comes in steps with a dithered edge between them, like the rest of the picture.
const stepped = (v, x, y, steps) => Math.min(1, Math.floor(v * steps + BAYER[(y & 3) * 4 + (x & 3)]) / steps)

// ---------- light that never moves ----------

export const NIGHT = [0.39, 0.42, 0.63]
export const darkness = () => {
  const l = new Float32Array(N * 3)
  for (let p = 0; p < N; p++) for (let c = 0; c < 3; c++) l[p * 3 + c] = NIGHT[c]
  return l
}
// Adds a light of one colour. `at(x, y)` says how much of it falls there, 0 to 1,
// inside the box [x0, y0, x1, y1].
export function addLight(l, [x0, y0, x1, y1], color, at, steps = 5) {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(AH, y1); y++)
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(AW, x1); x++) {
      const v = at(x, y)
      if (!(v > 0)) continue
      const k = stepped(v, x, y, steps),
        o = (y * AW + x) * 3
      for (let c = 0; c < 3; c++) l[o + c] += color[c] * k
    }
}
export const pool = (cx, cy, r) => (x, y) => Math.max(0, 1 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r)

// ---------- beams ----------

const RAYS = 80
const far = new Float32Array(RAYS + 1),
  spill = new Float32Array(RAYS + 1)

// Calls hit(pixel, strength) for every pixel a guard's beam reaches. On open
// floor that's just what the rules say it sees; a wall or a plinth in the way
// catches the light on the side that faces it.
export function castBeam(grid, g, def, hit) {
  const span = def.half * 2
  for (let k = 0; k <= RAYS; k++) {
    const a = g.a - def.half + (span * k) / RAYS
    const dx = Math.cos(a),
      dy = Math.sin(a)
    let d = 0.1
    while (d < def.range && !solidAt(grid, g.x + dx * d, g.y + dy * d)) d += 0.04
    far[k] = Math.min(d, def.range)
    spill[k] = 0
    if (d < def.range) {
      // Coming up from below it climbs the front of the thing; from the side it
      // only catches the edge.
      const j = Math.floor(g.y + dy * d)
      const plinth = tileAt(grid, Math.floor(g.x + dx * d), j) === PLINTH
      spill[k] = Math.floor(g.y + dy * (d - 0.05)) > j ? Math.min(1.1, 0.74 / -dy) : plinth ? 0.4 : 0.12
    }
  }
  const ca = Math.cos(g.a),
    sa = Math.sin(g.a)
  const r = def.range
  const x0 = Math.max(0, Math.floor((g.x - r) * T)),
    x1 = Math.min(AW, Math.ceil((g.x + r) * T)),
    y0 = Math.max(0, Math.floor((g.y - r) * T)),
    y1 = Math.min(AH, Math.ceil((g.y + r) * T))
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const dx = (x + 0.5) / T - g.x,
        dy = (y + 0.5) / T - g.y
      const ahead = dx * ca + dy * sa
      if (ahead <= 0) continue
      const d2 = dx * dx + dy * dy
      if (d2 > r * r) continue
      const off = Math.atan2(dy * ca - dx * sa, ahead)
      if (Math.abs(off) > def.half) continue
      const d = Math.sqrt(d2),
        k = Math.round(((off + def.half) / span) * RAYS)
      if (d > far[k] + spill[k]) continue
      // Nobody's seen out in the entrance, so no light falls on its floor.
      if (y >= OUTSIDE_Y * T && !solidAt(grid, (x + 0.5) / T, (y + 0.5) / T)) continue
      // Strong near the lamp, and still plain to see at its far edge.
      hit(y * AW + x, 1 - 0.5 * (d / r) - 0.12 * (off / def.half) ** 2)
    }
}

// Lamp light, and the red it turns as the guard makes sense of what it sees.
const LAMP = { light: [1.05, 0.78, 0.28], haze: [30, 21, 6] }
const CAMERA = { light: [0.34, 0.66, 0.78], haze: [5, 18, 26] }
const ALARM = { light: [1.25, 0.34, 0.24], haze: [58, 8, 10] }

// ---------- the picture ----------

// `day` is the building's own RGBA pixels and `still` the light that never
// moves. Keeps the still picture, then relights only where the beams are.
export function makeScene(day, still) {
  const base = new Uint8ClampedArray(N * 4)
  for (let p = 0; p < N; p++) {
    for (let c = 0; c < 3; c++) base[p * 4 + c] = day[p * 4 + c] * still[p * 3 + c]
    base[p * 4 + 3] = 255
  }
  return { day, still, base }
}

const beamR = new Float32Array(N),
  beamG = new Float32Array(N),
  beamB = new Float32Array(N),
  haze = new Float32Array(N * 3),
  touched = new Int32Array(N),
  seen = new Uint8Array(N)

// Fills `out` with the scene and these beams: [{ g, def, heat }], heat from 0
// (looking about) to 1 (staring at the thief). `dim` turns the night down.
export function relight(out, scene, grid, beams, dim = 1) {
  const { day, still, base } = scene
  if (dim === 1) out.set(base)
  else for (let i = 0; i < N * 4; i++) out[i] = i % 4 === 3 ? 255 : base[i] * dim
  let n = 0
  for (const { g, def, heat } of beams) {
    const from = def.kind === 'camera' ? CAMERA : LAMP
    const [r, gr, b] = from.light.map((v, c) => v + (ALARM.light[c] - v) * heat)
    const [hr, hg, hb] = from.haze.map((v, c) => v + (ALARM.haze[c] - v) * heat)
    castBeam(grid, g, def, (p, s) => {
      const k = stepped(s, p % AW, (p / AW) | 0, 6)
      if (!seen[p]) {
        seen[p] = 1
        touched[n++] = p
      }
      beamR[p] += r * k
      beamG[p] += gr * k
      beamB[p] += b * k
      haze[p * 3] += hr * k
      haze[p * 3 + 1] += hg * k
      haze[p * 3 + 2] += hb * k
    })
  }
  for (let i = 0; i < n; i++) {
    const p = touched[i],
      o = p * 4,
      q = p * 3
    const r = day[o],
      gr = day[o + 1],
      b = day[o + 2]
    // A torch washes colours out a little, so a beam looks the same on every floor.
    const grey = (r * 0.3 + gr * 0.59 + b * 0.11) * 0.6
    out[o] = r * still[q] * dim + (r * 0.4 + grey) * beamR[p] + haze[q]
    out[o + 1] = gr * still[q + 1] * dim + (gr * 0.4 + grey) * beamG[p] + haze[q + 1]
    out[o + 2] = b * still[q + 2] * dim + (b * 0.4 + grey) * beamB[p] + haze[q + 2]
    beamR[p] = beamG[p] = beamB[p] = haze[q] = haze[q + 1] = haze[q + 2] = 0
    seen[p] = 0
  }
}

// ---------- the museum's own lights ----------

const WARM = [0.95, 0.72, 0.36],
  GREEN = [0.1, 0.66, 0.34],
  MOON = [0.11, 0.18, 0.27]
// The shape of a skylight's window on the floor: two panes across, three deep,
// leaning the way the moon does.
export const SKYLIGHT = { w: 40, h: 34 }
function moonPane(cx, cy) {
  const x0 = cx - SKYLIGHT.w / 2,
    y0 = cy - SKYLIGHT.h / 2
  return (x, y) => {
    const v = y - y0,
      u = x - x0 - v * 0.42
    if (u < 0 || u >= 26 || v < 0 || v >= SKYLIGHT.h) return 0
    return u % 14 >= 12 || v % 12 >= 10 ? 0 : 1
  }
}

// Everything that shines and never moves. `moons` are skylights on the floor.
export function stillLight(wing, { lanterns, exit, moons, plaques }) {
  const l = darkness()
  // The corners of each gallery sink back.
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const v = Math.abs(((y - 16) % 96) - 48) / 48,
        u = Math.abs(x - AW / 2) / (AW / 2)
      const k = 1.08 - 0.3 * stepped(Math.max(0, u * u * 0.7 + v * v * 0.5 - 0.1), x, y, 6)
      const o = (y * AW + x) * 3
      for (let c = 0; c < 3; c++) l[o + c] *= k
    }
  for (const m of moons) addLight(l, [m.x - 30, m.y - 20, m.x + 30, m.y + 20], MOON, moonPane(m.x, m.y))
  // Just enough on the name plates to read them by.
  for (const s of plaques) addLight(l, [s.x - s.w / 2, s.y - 4, s.x + s.w / 2, s.y + 5], WARM, () => 0.3, 20)
  for (const p of wing.paintings) {
    // A picture light, and what it throws on the floor. The dearer, the brighter.
    const x = p.i * T + 8,
      y = p.face === 'down' ? p.j * T + 7 : (p.j - 1) * T + 6,
      r = 17 + p.value / 60
    addLight(l, [x - 26, y - (p.face === 'down' ? 7 : 14), x + 26, y + 26], WARM, pool(x, y, r))
  }
  for (const s of lanterns) addLight(l, [s.x - 26, s.y - 34, s.x + 26, AH], WARM, pool(s.x, s.y - 4, 24))
  // The way out: green light through the open door, widening across the floor.
  addLight(l, [Math.max(T, exit.x - 56), 0, Math.min(AW - T, exit.x + 56), 62], GREEN, (x, y) => {
    const half = y < 14 ? 17 : 17 + (y - 14) * 0.62
    const side = (half - Math.abs(x + 0.5 - exit.x)) / 9
    return Math.min(1, side + 0.3) * (y < 14 ? 1 : 1 - (y - 14) / 50) * (side > -0.3 ? 1 : 0)
  })
  return l
}

// Where a skylight can fall in each gallery: open floor all round, away from the
// doors, the paintings and any camera.
export function skylights(wing, rand) {
  const out = []
  wing.rooms.forEach((room, k) => {
    const spots = []
    for (let i = 2; i < COLS - 2; i++)
      for (const y of [room.top + 1.6, room.top + 2.5, room.top + 3.4]) {
        const p = { x: i + 0.5, y }
        const open = [[0, 0], [-1, -0.6], [1, 0.6], [0, -0.9], [0, 0.9]].filter(([dx, dy]) => !solidAt(wing.grid, p.x + dx, p.y + dy)).length
        const near = (q, d) => Math.hypot(q.x - p.x, q.y - p.y) < d
        if (open < 5 || near({ x: wing.exit.x, y: 1 }, 5) || wing.paintings.some((q) => near(q, 2.6))) continue
        spots.push({ x: p.x * T, y: p.y * T })
      }
    if (spots.length) out.push(spots[Math.floor(rand(k) * spots.length)])
  })
  return out
}
