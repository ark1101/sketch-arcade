// Builds a day's beach from its seed: the sand sloping down to the sea, the
// dunes, the stream and its gully, the sandcastle someone built right in the
// stream's way, rocks, a rock pool, and the tide's four waves.
//
// The water runs on a grid of 4 x 4 pixel cells. Heights are in "hands", the
// depth of a child's hand in the sand. Only + - * / and sqrt are used, so the
// same seed builds the same beach in every browser.
import { rng, int, pick } from './rng.js'
import { specialOn } from '../../../arcade/specials.js'

export const AW = 240,
  AH = 304
export const CELL = 4
export const GW = AW / CELL, // 60
  GH = AH / CELL // 76
export const SLOPE = 0.4 // the beach rises this much per cell, away from the sea
export const SEA_ROWS = 3 // the bottom rows are the sea itself
export const WAVES = 4
export const WAVE_TICKS = 300 // ten seconds of tide per wave

// The castle, in cells. Towers stand on the four corners, walls run between
// them, a low courtyard fills the middle and the keep stands in it.
export const CASTLE_W = 10,
  CASTLE_H = 8
const TOWER = 3
export const PARTS = ['Left tower', 'Right tower', 'Front left tower', 'Front right tower', 'Keep', 'Walls']
const HEIGHT = { tower: 8, wall: 5, yard: 1.5, keep: 10 }

const NAMES = [
  'Pebble Cove',
  'Gull Point',
  'Driftwood Bay',
  'Long Sands',
  'Shell Beach',
  'Crab Inlet',
  'Saltmarsh End',
  'Lighthouse Strand',
  'Rockpool Reach',
  'Sandpiper Shore',
  'Kelp Corner',
  'Sunset Spit',
]
const BUILDERS = ['Ada', 'Bo', 'Cass', 'Dev', 'Esme', 'Finn', 'Gus', 'Hana', 'Ivo', 'Juno', 'Kit', 'Lola', 'Milo', 'Nell', 'Otto', 'Pia']

export const idx = (x, y) => y * GW + x

function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax,
    dy = by - ay
  const L = dx * dx + dy * dy
  let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const ex = ax + dx * t - px,
    ey = ay + dy * t - py
  return ex * ex + ey * ey
}
export function polyDist2(px, py, pts) {
  let best = Infinity
  for (let i = 1; i < pts.length; i++) {
    const d = segDist2(px, py, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1])
    if (d < best) best = d
  }
  return best
}

// A smooth bump with no transcendental functions: (1 - d²/r²)² inside r.
const bump = (d2, r2) => {
  if (d2 >= r2) return 0
  const t = 1 - d2 / r2
  return t * t
}

export function makeBeach(seed, { strict = true } = {}) {
  let b = null
  for (let attempt = 0; attempt < 40 && !b; attempt++) {
    const c = build(seed + (attempt ? '#' + attempt : ''))
    if (!strict || c.ok) b = c
  }
  b ??= build(seed)
  if (specialOn('tide-moat', seed)) storm(b, seed)
  return b
}

// Storm Thursday: a swell from one side. The sea stands higher toward the
// windward edge of the beach and lower at the other, and every surge comes in
// a little bigger. Its own random numbers, so the beach is otherwise the same.
export const STORM_TILT = 1.2 // hands higher at the windward edge
export const STORM_SURGE = 0.2
function storm(b, seed) {
  const r = rng('tide-moat:storm:' + seed)
  b.storm = { side: r() < 0.5 ? -1 : 1, tilt: STORM_TILT }
  for (const w of b.tide) {
    w.peak += STORM_SURGE
    w.surges = w.surges.map((s) => s + STORM_SURGE)
  }
}

// The sea's level in each column, for a level in the middle of the beach.
export function seaColumns(b, sea, out = new Float64Array(GW)) {
  const tilt = b.storm ? b.storm.tilt * b.storm.side : 0
  for (let x = 0; x < GW; x++) out[x] = tilt ? sea + tilt * ((2 * x) / (GW - 1) - 1) : sea
  return out
}

function build(seed) {
  const r = rng('tide-moat:' + seed)
  const N = GW * GH
  const ground = new Float64Array(N)
  const rock = new Uint8Array(N)

  // The castle sits on the middle of the beach, not too near either edge.
  const cx = int(r, 13, GW - 14),
    cy = int(r, 39, 44) // the castle's centre cell (between its two middle rows)
  const castleBox = { x0: cx - CASTLE_W / 2, y0: cy - CASTLE_H / 2, x1: cx + CASTLE_W / 2 - 1, y1: cy + CASTLE_H / 2 - 1 }

  // The stream comes out of a gap in the dunes, wanders down, runs straight
  // into the castle and on to the sea.
  const side = r() < 0.5 ? -1 : 1
  const sx = Math.max(6, Math.min(GW - 7, cx + side * int(r, 8, 20)))
  const mx = (sx + cx) / 2 + int(r, -4, 4)
  const ex = Math.max(4, Math.min(GW - 5, cx - side * int(r, 2, 12)))
  const stream = [
    [sx, -1],
    [sx + int(r, -2, 2), 8],
    [mx, int(r, 18, 24)],
    [cx + int(r, -1, 1), castleBox.y0 - 4],
    [cx, cy],
    [cx + int(r, -1, 1), castleBox.y1 + 4],
    [(cx + ex) / 2 + int(r, -3, 3), int(r, 58, 62)],
    [ex, GH],
  ]

  // Gentle humps and hollows on the open sand, kept off the stream.
  const humps = []
  for (let k = 0; k < 7; k++) {
    const hx = int(r, 2, GW - 3),
      hy = int(r, 10, GH - 12)
    if (polyDist2(hx, hy, stream) < 64) continue
    humps.push([hx, hy, int(r, 6, 11), (r() < 0.5 ? -1 : 1) * (0.4 + r() * 0.5)])
  }
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      let h = SLOPE * (GH - 1 - y)
      // Dunes along the top.
      if (y < 9) {
        const t = (9 - y) / 9
        h += t * t * (3.5 + 1.5 * (((x * 7 + 3) % 11) / 11))
      }
      for (const [hx, hy, hr, ha] of humps) h += ha * bump((x - hx) * (x - hx) + (y - hy) * (y - hy), hr * hr)
      ground[idx(x, y)] = h
    }

  // The gully: two hands deep at its middle, about five cells wide.
  const GD = 2,
    GR = 2.6
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const d2 = polyDist2(x, y, stream)
      if (d2 < GR * GR) ground[idx(x, y)] -= GD * (1 - d2 / (GR * GR))
    }

  // Rocks: low granite outcrops the spade can't touch.
  const rocks = []
  const want = int(r, 2, 4)
  for (let k = 0; k < 60 && rocks.length < want; k++) {
    const rx = int(r, 3, GW - 4),
      ry = int(r, 14, GH - 10)
    const rr = 1.4 + r() * 1.6
    if (polyDist2(rx, ry, stream) < (rr + 4) * (rr + 4)) continue
    if (rx > castleBox.x0 - rr - 4 && rx < castleBox.x1 + rr + 4 && ry > castleBox.y0 - rr - 4 && ry < castleBox.y1 + rr + 4) continue
    if (rocks.some(([ax, ay, ar]) => (ax - rx) * (ax - rx) + (ay - ry) * (ay - ry) < (ar + rr + 3) * (ar + rr + 3))) continue
    rocks.push([rx, ry, rr])
  }
  for (const [rx, ry, rr] of rocks)
    for (let y = Math.floor(ry - rr - 1); y <= ry + rr + 1; y++)
      for (let x = Math.floor(rx - rr - 1); x <= rx + rr + 1; x++) {
        if (x < 0 || y < 0 || x >= GW || y >= GH) continue
        const d2 = (x - rx) * (x - rx) + (y - ry) * (y - ry)
        if (d2 > rr * rr) continue
        rock[idx(x, y)] = 1
        ground[idx(x, y)] += 3 + 2 * bump(d2, rr * rr)
      }

  // A rock pool: a hollow by one of the rocks that holds the sea's water.
  let pool = null
  if (rocks.length) {
    const [rx, ry, rr] = pick(r, rocks)
    const a = r() < 0.5 ? -1 : 1
    const px = Math.max(3, Math.min(GW - 4, Math.round(rx + a * (rr + 2.5)))),
      py = Math.round(ry + 1)
    if (polyDist2(px, py, stream) > 30 && !(px > castleBox.x0 - 5 && px < castleBox.x1 + 5 && py > castleBox.y0 - 5 && py < castleBox.y1 + 5)) {
      pool = { x: px, y: py, r: 2.4 }
      for (let y = py - 3; y <= py + 3; y++)
        for (let x = px - 3; x <= px + 3; x++) {
          if (x < 0 || y < 0 || x >= GW || y >= GH || rock[idx(x, y)]) continue
          const d2 = (x - px) * (x - px) + (y - py) * (y - py)
          ground[idx(x, y)] -= 2.2 * bump(d2, 9)
        }
    }
  }

  // The castle stands on the sand of the gully, so the stream runs into it.
  const castle = new Float64Array(N) // height of castle above the ground
  const part = new Int8Array(N).fill(-1)
  for (let y = castleBox.y0; y <= castleBox.y1; y++)
    for (let x = castleBox.x0; x <= castleBox.x1; x++) {
      const lx = x - castleBox.x0,
        ly = y - castleBox.y0
      const left = lx < TOWER,
        right = lx >= CASTLE_W - TOWER,
        top = ly < TOWER,
        bottom = ly >= CASTLE_H - TOWER
      const edge = lx === 0 || ly === 0 || lx === CASTLE_W - 1 || ly === CASTLE_H - 1
      const keep = lx >= 3 && lx <= 6 && ly >= 3 && ly <= 4
      let h, p
      if ((left || right) && (top || bottom)) {
        h = HEIGHT.tower
        p = top ? (left ? 0 : 1) : left ? 2 : 3
      } else if (keep) {
        h = HEIGHT.keep
        p = 4
      } else if (edge) {
        h = HEIGHT.wall
        p = 5
      } else {
        h = HEIGHT.yard
        p = 5
      }
      const i = idx(x, y)
      // The castle was built on a pat of flat sand.
      castle[i] = h
      part[i] = p
    }
  const base = new Float64Array(N)
  // Level the castle's footprint: everything sits on the lowest corner's sand.
  let floor = Infinity
  for (let y = castleBox.y0; y <= castleBox.y1; y++)
    for (let x = castleBox.x0; x <= castleBox.x1; x++) floor = Math.min(floor, ground[idx(x, y)])
  for (let y = castleBox.y0; y <= castleBox.y1; y++)
    for (let x = castleBox.x0; x <= castleBox.x1; x++) ground[idx(x, y)] = floor + (castleBox.y1 - y) * 0.05
  base.set(ground)

  // The tide: four waves, each a set of three surges on a rising tide. The
  // last one reaches a little past the castle's foot.
  const footRow = castleBox.y1
  const footLevel = ground[idx(cx, footRow)] + GD // the open sand beside the castle
  const reach = footLevel + 0.6 + r() * 0.5
  const tide = []
  for (let w = 0; w < WAVES; w++) {
    const k = (w + 1) / WAVES
    const peak = 2.5 + (reach - 2.5) * (0.35 + 0.65 * k)
    const surge = 1.2 + 0.5 * k
    tide.push({ low: peak - surge, peak, surges: [peak - surge * 0.35, peak, peak - surge * 0.15] })
  }

  const name = pick(r, NAMES)
  const builder = pick(r, BUILDERS)
  const flow = 0.1 + r() * 0.04 // the stream's water per tick
  const dunes = []
  for (let k = 0; k < 18; k++) dunes.push([int(r, 0, AW - 1), int(r, 2, 30), int(r, 0, 3)])
  const shells = []
  for (let k = 0; k < 26; k++) shells.push([int(r, 4, AW - 5), int(r, 40, AH - 20), int(r, 0, 5)])

  const b = {
    seed,
    name,
    builder,
    ground: base,
    rock,
    castle,
    part,
    castleBox,
    cx,
    cy,
    stream,
    source: [Math.max(1, Math.min(GW - 2, Math.round(stream[1][0]))), 0],
    flow,
    rocks,
    pool,
    tide,
    dunes,
    shells,
    ok: true,
  }
  b.ok = sane(b)
  return b
}

// The beach must leave room to work: the stream reaches the castle, and the
// castle isn't jammed against a rock.
function sane(b) {
  const { castleBox: c } = b
  for (let y = c.y0 - 4; y <= c.y1 + 4; y++)
    for (let x = c.x0 - 4; x <= c.x1 + 4; x++) if (x >= 0 && y >= 0 && x < GW && y < GH && b.rock[idx(x, y)]) return false
  return b.tide[WAVES - 1].peak > b.tide[0].peak + 2
}

// The cells a trench or a wall covers, for a stroke drawn in art pixels.
export const TRENCH_R = 5, // pixels either side of the stroke
  WALL_GAP = 9, // the wall's middle sits this far from the trench's
  WALL_R = 4
export const DIG = 2.5, // hands deep
  WALL = 2.5 // hands high

// Where each stroke digs and heaps: trench cells and wall cells. The sand
// goes on the side of the trench facing the castle.
export function carve(b, paths) {
  const N = GW * GH
  const trench = new Uint8Array(N),
    wall = new Uint8Array(N)
  const ccx = (b.castleBox.x0 + b.castleBox.x1 + 1) * 2,
    ccy = (b.castleBox.y0 + b.castleBox.y1 + 1) * 2 // castle centre, in pixels
  const mark = (arr, ax, ay, bx, by, rad) => {
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - rad) / CELL)),
      x1 = Math.min(GW - 1, Math.floor((Math.max(ax, bx) + rad) / CELL)),
      y0 = Math.max(0, Math.floor((Math.min(ay, by) - rad) / CELL)),
      y1 = Math.min(GH - 1, Math.floor((Math.max(ay, by) + rad) / CELL))
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++)
        if (segDist2(x * CELL + 2, y * CELL + 2, ax, ay, bx, by) <= rad * rad) arr[idx(x, y)] = 1
  }
  for (const p of paths) {
    if (p.length === 1) mark(trench, p[0][0], p[0][1], p[0][0], p[0][1], TRENCH_R)
    for (let i = 1; i < p.length; i++) {
      const [ax, ay] = p[i - 1],
        [bx, by] = p[i]
      mark(trench, ax, ay, bx, by, TRENCH_R)
      const dx = bx - ax,
        dy = by - ay
      const len = Math.sqrt(dx * dx + dy * dy)
      if (!len) continue
      let nx = -dy / len,
        ny = dx / len
      const mx = (ax + bx) / 2,
        my = (ay + by) / 2
      if (nx * (ccx - mx) + ny * (ccy - my) < 0) {
        nx = -nx
        ny = -ny
      }
      mark(wall, ax + nx * WALL_GAP, ay + ny * WALL_GAP, bx + nx * WALL_GAP, by + ny * WALL_GAP, WALL_R)
    }
  }
  for (let i = 0; i < N; i++) {
    const sea = i >= (GH - SEA_ROWS) * GW
    if (b.castle[i] > 0 || b.rock[i] || sea) trench[i] = wall[i] = 0
    if (trench[i]) wall[i] = 0
  }
  return { trench, wall }
}
