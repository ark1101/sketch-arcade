// The beach itself, put together pixel by pixel from the tide's grid: sand with
// trenches sunk into it and walls standing on it, clear water over it, foam,
// and the castle. It's all drawn as seen from the sea and a little above, so
// whatever stands two hands high covers three pixels of what's behind it. That
// goes for walls and castle alike, and a trench shows its far side. What you
// see is the height the water will meet.
//
// Rows are laid from the back of the beach to the front. Each column of pixels
// remembers how far down it has been painted: where the ground drops away, the
// gap is filled with the face of whatever it dropped from.
import { h3, rgb, dither } from './pixel.js'
import { PAL } from './paint.js'
import { AW, AH, GW, GH, CELL, DIG, idx } from './beach.js'

const RISE = 1.5 // pixels to a hand of height, for the castle, the walls and the trenches
const PX = AW * AH
const C = Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, rgb(v)]))
export const pack = (r, g, b) => (255 << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)
const hex = (s) => pack(...rgb(s))

// ---------- from cells to pixels ----------

// Bilinear weights per pixel column and row, worked out once.
const axis = (n, cells) => {
  const a = new Uint8Array(n),
    b = new Uint8Array(n),
    t = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const f = Math.max(0, Math.min(cells - 1, (i + 0.5 - 2) / CELL))
    a[i] = Math.floor(f)
    b[i] = Math.min(cells - 1, a[i] + 1)
    t[i] = f - a[i]
  }
  return [a, b, t]
}
const [XA, XB, XT] = axis(AW, GW),
  [YA, YB, YT] = axis(AH, GH)
const line = new Float32Array(GW),
  bare = new Uint8Array(GH)
function spread(f, out) {
  // Most of the beach is bare: rows with nothing in them are quickly done.
  for (let y = 0, i = 0; y < GH; y++) {
    bare[y] = 1
    for (let x = 0; x < GW; x++, i++) if (f[i]) bare[y] = 0
  }
  for (let y = 0, o = 0; y < AH; y++) {
    if (bare[YA[y]] && bare[YB[y]]) {
      out.fill(0, o, (o += AW))
      continue
    }
    const a = YA[y] * GW,
      b = YB[y] * GW,
      t = YT[y]
    for (let x = 0; x < GW; x++) line[x] = f[a + x] + (f[b + x] - f[a + x]) * t
    for (let x = 0; x < AW; x++) out[o++] = line[XA[x]] + (line[XB[x]] - line[XA[x]]) * XT[x]
  }
}

// Sea foam seen from above: a net of bubbles round dark holes. A tile that
// repeats, holding how far each pixel is from the nearest strand.
const NET = 64
const net = new Float32Array(NET * NET)
{
  const pts = Array.from({ length: 84 }, (_, k) => [h3(k, 1, 91) * NET, h3(k, 2, 91) * NET])
  for (let y = 0; y < NET; y++)
    for (let x = 0; x < NET; x++) {
      let a = 1e9,
        b = 1e9
      for (const [px, py] of pts) {
        let dx = Math.abs(px - x),
          dy = Math.abs(py - y)
        if (dx > NET / 2) dx = NET - dx
        if (dy > NET / 2) dy = NET - dy
        const d = Math.sqrt(dx * dx + dy * dy * 2.2) // flattened, as foam lies
        if (d < a) (b = a), (a = d)
        else if (d < b) b = d
      }
      net[y * NET + x] = b - a
    }
}
const lace = (x, y) => net[(y & 63) * NET + (x & 63)]

// Water by depth: a few flat colours with a dithered edge from one to the next,
// and how much of the sand still shows through.
const DEPTHS = [
  [0.03, '#b9f0e6', 0.4],
  [0.3, '#8fe3e2', 0.62],
  [0.9, '#5ccbd9', 0.78],
  [1.8, '#38a9ce', 0.86],
  [3.2, '#2388bb', 0.92],
  [5.2, '#1a6fa6', 0.97],
  [7.6, '#165a90', 1],
  [10.5, '#134c7e', 1],
].map(([w, c, a]) => [w, ...rgb(c), a])
// The colour's number for a depth, in 1/16 hands, as 0..7 with a fraction.
const BAND = Float32Array.from({ length: 256 }, (_, i) => {
  const w = i / 16
  let k = 0
  while (k < DEPTHS.length - 1 && w >= DEPTHS[k + 1][0]) k++
  if (k === DEPTHS.length - 1) return k
  // Each colour holds for most of its depth, then gives way.
  const t = (w - DEPTHS[k][0]) / (DEPTHS[k + 1][0] - DEPTHS[k][0])
  return k + Math.max(0, Math.min(1, (t - 0.55) / 0.45))
})
// The open sea is too deep to see the sand through, so its colours are ready
// mixed: by depth, and by what the swell has marked there.
const OPEN = 2.6
const SEA_COLORS = Uint32Array.from({ length: 32 }, (_, i) => {
  const D = DEPTHS[i & 7],
    mark = i >> 3
  const wet = [150, 118, 80]
  return pack(
    ...[1, 2, 3].map((k) => {
      const v = (wet[k - 1] + (D[k] - wet[k - 1]) * D[4]) * (mark === 1 ? [0.84, 0.88, 0.92][k - 1] : 1)
      return v + (C.foam[k - 1] - v) * [0, 0, 0.34, 0.92][mark]
    }),
  )
})
const DITHER = Float32Array.from({ length: 64 }, (_, i) => dither(i & 7, i >> 3))

// ---------- the frame ----------

const rel = new Float32Array(GW * GH), // sand heaped (+) or dug (-), in hands
  tall = new Float32Array(GW * GH), // the same with the castle on it, for shadows
  shore = new Uint8Array(GW * GH), // the next wave's reach, as it's drawn
  ahead = new Uint8Array(GW * GH), // where the stream will run and doesn't yet
  busy = new Uint8Array(GW * GH) // cells with something to draw besides the sand
const relP = new Float32Array(PX),
  zP = new Float32Array(PX),
  tallP = new Float32Array(PX),
  waterP = new Float32Array(PX),
  wetP = new Float32Array(PX),
  reachP = new Float32Array(PX),
  ghostP = new Float32Array(PX)
const crest = new Uint8Array(PX) // swell: 1 the dark before a crest, 2 its light back, 3 white water
const down = new Int16Array(AW) // how far down each column is painted

// view: { base, tide, plan, reach, ghost, sea, foam, planning }
//   plan   the sand with the planned trenches dug (preview() in tide.js), or null
//   reach  cells the next wave gets to, or null
//   ghost  { cells, fx, fy }: where the stream will run, or null
//   sea    { scroll, rush, breaker }: the swell's phase; 0..1 how hard the sea
//          is rushing in; and how far up the sea the next big one has come, or null
//   foam   cells the sea has just left, fading from 1 to 0
export function compose(buf, b, view) {
  const { base, tide: t, sea } = view
  const src = view.plan || t
  const N = GW * GH
  const W = t.water,
    WET = t.wet,
    SEA = t.sea
  for (let i = 0; i < N; i++) {
    const c = t.castle[i]
    rel[i] = c > 0 ? 0 : src.trench[i] ? -DIG : src.heap[i]
    tall[i] = c > 0 ? c : rel[i]
  }
  mark(b, view)
  openSea(b, t)
  buf.set(base.pixels)
  spread(rel, relP)
  spread(W, waterP)
  spread(WET, wetP)
  if (view.reach) {
    // The line runs on round behind a rock the wave only laps at.
    shore.set(view.reach)
    for (let pass = 0; pass < 3; pass++)
      for (let i = GW; i < N - GW; i++) if (b.rock[i] && !shore[i] && (shore[i - 1] || shore[i + 1] || shore[i + GW] || shore[i - GW])) shore[i] = 1
    spread(shore, reachP)
  }
  const drowned = [0, ...b.rocks.map(([x, y]) => W[idx(x, y)] > 0.03)]
  if (view.ghost) {
    // Only the ground it hasn't got to: not a cell more of bank either side of it.
    const c = view.ghost.cells
    for (let i = 0; i < N; i++) ahead[i] = c[i] && W[i] <= 0.02 && !(i % GW && W[i - 1] > 0.02) && !(i % GW < GW - 1 && W[i + 1] > 0.02) ? 1 : 0
    spread(ahead, ghostP)
  }
  // Heights, with the edges drawn in a little so a trench has sides and not slopes.
  for (let i = 0; i < PX; i++) {
    const v = relP[i]
    if (v < 0) {
      const u = (-v / DIG - 0.3) * 2.4
      zP[i] = u <= 0 ? 0 : u >= 1 ? -DIG : -DIG * u
    } else if (v > 0) {
      const u = (v - 0.4) * 0.9
      zP[i] = u <= 0 ? 0 : u >= 1 ? v : v * u
    } else zP[i] = 0
  }
  for (let y = 0, o = 0; y < AH; y++)
    for (let x = 0; x < AW; x++, o++) {
      const c = t.castle[(y >> 2) * GW + (x >> 2)]
      tallP[o] = c > 0 ? c : zP[o]
    }
  swell(t, sea)

  const { scroll, rush } = sea
  const drift = scroll >> 1
  down.fill(-1)
  const box = b.castleBox
  for (let cy = 0; cy < GH; cy++) {
    for (let y = cy * CELL; y < cy * CELL + CELL; y++)
      for (let cx = 0; cx < GW; cx++) {
        const cell = cy * GW + cx
        if (!busy[cell]) {
          const x = cx * CELL
          down[x] = down[x + 1] = down[x + 2] = down[x + 3] = y
          continue
        }
        let salt = SEA && SEA[cell]
        if (busy[cell] === 3) {
          for (let x = cx * CELL; x < cx * CELL + CELL; x++) {
            const o = y * AW + x
            const w = waterP[o]
            const q = BAND[w >= 15.9 ? 255 : (w * 16) | 0] + DITHER[(y & 7) * 8 + (x & 7)]
            buf[o] = SEA_COLORS[(crest[o] << 3) | (q >= 7.999 ? 7 : q | 0)]
            down[x] = y
          }
          continue
        }
        // The corners of a rock's cells are open water, if it's standing in any.
        let round = 0
        if (b.rock[cell])
          for (let k = 0; k < 9; k++) {
            const j = cell + (k % 3) - 1 + (((k / 3) | 0) - 1) * GW
            if (j < 0 || j >= N || b.rock[j]) continue
            if (W[j] > round) round = W[j]
            if (SEA && SEA[j]) salt = 1
          }
        for (let x = cx * CELL; x < cx * CELL + CELL; x++) {
          const o = y * AW + x
          const p = base.pixels[o]
          let r = p & 255,
            g = (p >> 8) & 255,
            bl = (p >> 16) & 255
          const stone = base.rocky[o]
          const w = stone && !drowned[stone] ? 0 : round && !stone ? Math.max(round, waterP[o]) : waterP[o],
            wt = wetP[o]
          let z = zP[o]
          // The edge of the sea is never quite straight.
          const under = w > (salt ? 0.05 + 0.07 * (1 + LAP[(x + (scroll >> 2) * 3) & 63]) : 0.03)
          const ruin = !t.castle[cell] && b.castle[cell] > 0
          // What the sand's like here.
          if (z < -0.25) {
            const n = h3(x, y, 3)
            const c = z < -DIG * 0.8 ? C.trench : C.trenchD
            const k = n > 0.92 ? 0.9 : n < 0.05 ? 1.08 : 1
            r = c[0] * k
            g = c[1] * k
            bl = c[2] * k
          } else if (z > 0.3) {
            const n = h3(x, y, 5)
            const slope = (x < AW - 1 ? zP[o + 1] : z) - (x > 0 ? zP[o - 1] : z)
            let c = slope > 0.7 ? C.heapL : slope < -0.7 ? C.heapS : C.heap
            if (y > 0 && zP[o - AW] < z - 0.5) c = C.heapL
            // Handfuls of sand, patted down.
            const k = n > 0.9 ? 0.93 : lace(x * 3, y * 3) < 0.9 ? 0.96 : 1
            r = c[0] * k
            g = c[1] * k
            bl = c[2] * k
          } else if (ruin) {
            // Where the castle was: a heap of wet sand going flat.
            const n = lace(x * 2 + 9, y * 2 + 5)
            const k = n < 1 ? 1.06 : n > 3 ? 0.84 : 0.93
            r = C.castleD[0] * k
            g = C.castleD[1] * k
            bl = C.castleD[2] * k
          }
          // Shadow, thrown down and to the right by anything taller.
          if (o > AW * 5) {
            const h = tallP[o]
            if (h < 3 && ((x > 1 && tallP[o - 2 - AW] - h > 0.9) || (x > 3 && tallP[o - 4 - AW * 2] - h > 2.2) || (x > 6 && tallP[o - 7 - AW * 3] - h > 4) || (x > 9 && tallP[o - 10 - AW * 4] - h > 6))) {
              r *= 0.8
              g *= 0.75
              bl *= 0.7
            }
          }
          // Wet sand is darker, and shines while the water's only just left it.
          if (wt > 0.04 && !under) {
            const k = 1 - 0.24 * (wt > 1 ? 1 : wt)
            r *= k
            g *= k
            bl *= k * 1.03
            if (wt > 0.55 && z > -0.3 && ((x + (y << 1)) & 7) === 0 && h3(x, y, 8) < wt - 0.35) {
              r += (190 - r) * 0.45
              g += (225 - g) * 0.45
              bl += (235 - bl) * 0.45
            }
            const f = view.foam[cell]
            if (f > 0.02 && lace(x + 7, y) < f * 1.15 && h3(x, y, 9) < 0.35 + f * 0.6) {
              r += (C.foam[0] - r) * 0.8
              g += (C.foam[1] - g) * 0.8
              bl += (C.foam[2] - bl) * 0.8
            }
          }
          if (!under) {
            // Where the next wave gets to: hatched, with a broken line of foam along
            // its edge. Where the stream will run: dots, streaming the way it goes.
            if (stone) {
              // Rock: neither striped nor dotted.
            } else if (view.reach && reachP[o] >= 0.5) {
              const m = reachP
              const edge = (y > 0 && m[o - AW] < 0.5) || (x > 0 && m[o - 1] < 0.5) || (x < AW - 1 && m[o + 1] < 0.5) || (y < AH - 1 && m[o + AW] < 0.5)
              if (edge) {
                if ((x + y + scroll) % 6 < 4) (r = 255), (g = 255), (bl = 255)
                else (r = 22), (g = 90), (bl = 144)
              } else if (((x + y) & 7) < 2) {
                r += (22 - r) * 0.5
                g += (90 - g) * 0.5
                bl += (144 - bl) * 0.5
              } else {
                r += (56 - r) * 0.16
                g += (169 - g) * 0.16
                bl += (206 - bl) * 0.16
              }
            } else if (view.reach && ((y < AH - 1 && reachP[o + AW] >= 0.5) || (y > 0 && reachP[o - AW] >= 0.5) || (x > 0 && reachP[o - 1] >= 0.5) || (x < AW - 1 && reachP[o + 1] >= 0.5))) {
              // A dark line round the bright one, so it shows on pale sand.
              r *= 0.55
              g *= 0.6
              bl *= 0.72
            } else if (view.ghost && ghostP[o] > 0.35) {
              const fx = view.ghost.fx[cell],
                fy = view.ghost.fy[cell]
              const m = Math.sqrt(fx * fx + fy * fy)
              const v = m > 0.0005 ? (((((x * fx + y * fy) / m - scroll) % 7) + 7) % 7) : 3
              const on = v < 2 ? (x + y) & 1 : ((x & 1) && (y & 1))
              if (on) {
                const k = v < 2 ? 0.95 : 0.7
                r += (31 - r) * k
                g += (140 - g) * k
                bl += (190 - bl) * k
              }
            }
          } else {
            const d = DITHER[(y & 7) * 8 + (x & 7)]
            // The stream's only a skin of water, so it's given a little more colour.
            const wd = salt ? w : w * 1.6 + 0.3
            const q = BAND[wd >= 15.9 ? 255 : (wd * 16) | 0] + d
            const D = DEPTHS[q >= 7.999 ? 7 : q | 0]
            const a = stone ? D[4] * 0.6 : D[4]
            r += (D[1] - r) * a
            g += (D[2] - g) * a
            bl += (D[3] - bl) * a
            let foam = 0
            const mk = crest[o]
            if (salt) {
              // The edge of the sea: solid white, then lace, wider while it's rushing in.
              const n = lace(x + drift, y + drift)
              const solid = 0.1 + rush * 0.34,
                thin = 0.55 + rush * 1.5
              if (w < solid) foam = 0.95
              else if (w < thin) foam = n < (1 - (w - solid) / (thin - solid)) * (0.9 + rush * 1.3) ? 0.8 : 0
              else if (w < 2.4 && n < 0.25) foam = 0.16 // light on the ripples
              if (mk === 3) foam = Math.max(foam, 0.92)
              else if (mk === 2) foam = Math.max(foam, 0.34)
              else if (mk === 1 && !foam) {
                r *= 0.84
                g *= 0.88
                bl *= 0.92
              }
            } else {
              // The stream and its pools: a pale rim, and ripples running with the flow.
              if (w < 0.32 && ((x > 1 && waterP[o - 2] < 0.03) || (x < AW - 2 && waterP[o + 2] < 0.03) || (y > 1 && waterP[o - AW * 2] < 0.03) || (y < AH - 2 && waterP[o + AW * 2] < 0.03))) foam = (x + y) & 1 ? 0.42 : 0.2
              const fx = t.fx[cell],
                fy = t.fy[cell]
              const s = fx * fx + fy * fy
              if (s > 0.00004) {
                const m = Math.sqrt(s)
                const v = ((((x * fx + y * fy) / m - scroll * 1.5) % 9) + 9) % 9
                if (v < 1.2 && h3(x >> 1, y >> 1, 1) > 0.35) foam = Math.max(foam, 0.75)
                else if (v > 4 && v < 5.4 && h3(x >> 1, y >> 2, 2) > 0.6) (r *= 0.86), (g *= 0.92), (bl *= 0.96)
              }
            }
            if (foam) {
              r += (C.foam[0] - r) * foam
              g += (C.foam[1] - g) * foam
              bl += (C.foam[2] - bl) * foam
            }
            // Water fills a trench up and swallows a wall it's come over.
            z = z < 0 ? Math.min(0, z + w) : 0
          }
          // Put it where it's seen from here, and paint whatever it dropped away from.
          const color = pack(r, g, bl)
          const sy = y - Math.round(z * RISE)
          const last = down[x]
          for (let yy = last + 1; yy < sy && yy < AH; yy++) {
            if (yy < 0) continue
            const lift = sy - yy // pixels up from the ground in front
            let face
            if (under && lift <= w * RISE) face = lift + 1 > w * RISE ? FOAMY : color
            else {
              const dark = lift === sy - last - 1 ? C.heapS : lift < 2 ? C.faceD : C.face
              const k = (h3(x >> 1, yy, 6) > 0.8 ? 0.92 : 1) * (wt > 0.3 ? 0.84 : 1)
              face = pack(dark[0] * k, dark[1] * k, dark[2] * k)
            }
            buf[yy * AW + x] = face
          }
          if (sy >= 0 && sy < AH) buf[sy * AW + x] = color
          down[x] = sy
        }
      }
    if (cy >= box.y0 && cy <= box.y1) castleRow(buf, b, t, cy, view)
  }
}
const LAP = Float32Array.from({ length: 64 }, (_, i) => Math.sin(i * 0.196) * 0.6 + Math.sin(i * 0.589 + 1) * 0.4)
const FOAMY = hex('#d9f6fb')

// Which cells have anything on them but dry, flat sand.
function mark(b, view) {
  const { tide: t, reach, ghost, foam } = view
  for (let i = 0; i < busy.length; i++) busy[i] = rel[i] || b.castle[i] || t.water[i] > 0 || t.wet[i] > 0.03 || (reach && reach[i]) || (ghost && ghost.cells[i]) || foam[i] > 0.02 ? 2 : 0
  // And their neighbours: a wall leans over the row behind it and shades the ones in front.
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x
      if (busy[i] !== 2) continue
      const far = tall[i] > 0 ? 3 : 1
      for (let yy = Math.max(0, y - 1); yy <= Math.min(GH - 1, y + 1 + (far > 1 ? 1 : 0)); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(GW - 1, x + far); xx++) if (!busy[yy * GW + xx]) busy[yy * GW + xx] = 1
    }
}

// The open sea: nothing but deep water, here and next door, and nothing standing
// in it or behind it.
function openSea(b, t) {
  const W = t.water
  if (!t.sea) return
  for (let y = 1; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x
      if (!t.sea[i] || W[i] < OPEN || rel[i - GW] || b.castle[i - GW]) continue
      let clear = 1
      for (let yy = y - 1; clear && yy <= Math.min(GH - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(GW - 1, x + 1); xx++) if (rel[yy * GW + xx] || W[yy * GW + xx] < OPEN || b.rock[yy * GW + xx] || b.castle[yy * GW + xx]) clear = 0
      if (clear) busy[i] = 3
    }
}

// The swell: broken lines rolling up the screen toward the beach, whiter as it
// shallows. And the next big one, on its way in.
const LINE = 21 // pixels from one crest to the next
function swell(t, sea) {
  crest.fill(0)
  if (!t.sea) return
  const at = (x, y, v) => {
    if (y < 0 || y >= AH) return
    const o = y * AW + x
    if (crest[o] < v && waterP[o] > 0.5 && t.sea[(y >> 2) * GW + (x >> 2)]) crest[o] = v
  }
  const { scroll, breaker } = sea
  const first = Math.floor(scroll / LINE)
  for (let c = 0; c < AH / LINE + 2; c++) {
    const id = c + first
    const y0 = c * LINE - (scroll % LINE)
    for (let x = 0; x < AW; x++) {
      if (h3((x + id * 13) >> 4, id, 21) < 0.34) continue // a gap in the crest
      const y = Math.round(y0 + Math.sin(x * 0.047 + id * 1.9) * 2.6 + Math.sin(x * 0.13 + id * 0.7) * 1.2)
      if (y < 0 || y >= AH) continue
      const w = waterP[y * AW + x]
      const white = w < 3.4 && h3((x + id * 5) >> 2, id, 22) > 0.25 + w * 0.2
      at(x, y - 1, 1)
      at(x, y, white ? 3 : 2)
      if (white && (x + id) % 3) at(x, y + 1, 2)
    }
  }
  if (breaker == null) return
  // Where the sea meets the sand, give or take: the big one breaks along it.
  let sum = 0
  for (let x = 0; x < GW; x += 3) {
    let y = GH - 1
    while (y > 0 && t.sea[(y - 1) * GW + x]) y--
    sum += y * CELL
  }
  const shore = sum / 20
  const y0 = AH + 12 + (shore + 6 - AH - 12) * breaker
  const thick = 2 + Math.round(breaker * 3)
  for (let x = 0; x < AW; x++) {
    const y = Math.round(y0 + Math.sin(x * 0.031 + 1) * 3 + Math.sin(x * 0.11) * 1.4)
    for (let k = 1; k <= 3; k++) at(x, y - k, 1)
    for (let k = 0; k < thick; k++) at(x, y + k, k < thick - 1 || h3(x, y + k, 23) > 0.4 ? 3 : 2)
    // Streaks of foam dragged out behind it.
    const tail = 4 + Math.floor(h3(x >> 1, 4, 24) * 12 * breaker)
    for (let k = thick; k < thick + tail; k++) if (h3(x >> 1, 7, 25) > 0.45 && (x + k) & 1) at(x, y + k, 2)
  }
}

// ---------- the castle ----------

// A column of sand for every cell, as tall as the cell is, so it slumps exactly
// where the water eats it.
const TOWERS = [
  [0, 0],
  [7, 0],
  [0, 5],
  [7, 5],
]
const K = {
  top: hex(PAL.castleTop),
  sand: hex(PAL.castle),
  mid: hex('#d2ae74'),
  dark: hex(PAL.castleD),
  deep: hex(PAL.castleW),
  lit: hex('#ecd09b'),
  rim: hex('#fff6da'),
  hole: hex('#5b4029'),
  shell: hex(PAL.shellP),
  shellL: hex(PAL.shell),
  damp: hex('#a98352'),
  tide: hex('#6fcfdb'),
}
function castleRow(buf, b, t, y, view) {
  const box = b.castleBox
  const H = t.castle
  const put = (x, yy, w, h, c) => {
    const x1 = Math.min(AW, x + w),
      y1 = Math.min(AH, yy + h)
    for (let j = Math.max(0, yy); j < y1; j++) buf.fill(c, j * AW + Math.max(0, x), j * AW + x1)
  }
  const at = (x, yy) => (x < box.x0 || x > box.x1 || yy < box.y0 || yy > box.y1 ? 0 : H[idx(x, yy)])
  const ly = y - box.y0
  for (let x = box.x0; x <= box.x1; x++) {
    const i = idx(x, y)
    const c = H[i]
    if (c <= 0) continue
    const lx = x - box.x0
    const h = Math.round(c * RISE)
    const px = x * CELL,
      foot = y * CELL + CELL, // the row just below its front face
      roof = foot - CELL - h // where its top begins
    const part = b.part[i]
    const lost = b.castle[i] - c
    const worn = lost > 0.3
    const left = at(x - 1, y) < c - 0.3,
      right = at(x + 1, y) < c - 0.3,
      back = at(x, y - 1) < c - 0.3
    // The face: rounded on the towers and the keep, by three shades.
    const round = part <= 3 ? lx % 7 : part === 4 ? [0, 1, 1, 2][lx - 3] : 1
    put(px, foot - h, 4, h, round === 0 ? K.lit : round === 2 ? K.mid : K.sand)
    if (left) put(px, foot - h, 1, h, K.rim)
    if (right) put(px + 3, foot - h, 1, h, K.dark)
    // Rings left by the bucket.
    if (part <= 4) for (let k = 4; k < h - 1; k += 5) put(px, foot - h + k, 4, 1, round === 0 ? K.mid : K.dark)
    else if (h > 4) put(px, foot - h + 2, 4, 1, K.mid)
    // Water at its foot soaks up into it, and stands against it.
    const j = i + GW
    const level = y + 1 < GH && H[j] <= 0 ? t.water[j] : 0
    const damp = t.wet[i] > 0.3 || (y + 1 < GH && t.wet[j] > 0.3)
    if (damp)
      for (let k = 0; k < 4; k++) {
        const up = Math.min(h, 3 + Math.round(level * RISE) + ((h3(x, y, k) * 3) | 0))
        put(px + k, foot - up, 1, up, K.damp)
      }
    if (level > 0.03) {
      const rise = Math.min(h, Math.max(1, Math.round(level * RISE)))
      put(px, foot - rise, 4, rise, K.tide)
      put(px, foot - rise, 4, 1, FOAMY)
    }
    // The top, lit from the top left. A worn one is a lump, higher here than there.
    if (!worn) {
      put(px, roof, 4, 4, K.top)
      if (back) put(px, roof, 4, 1, K.rim)
      if (right) put(px + 3, roof, 1, 4, K.sand)
    } else
      for (let k = 0; k < 4; k++) {
        const up = (h3(x, y, k + 11) * 3) | 0
        put(px + k, roof + up, 1, 4 + (up ? 0 : 1), h3(x, y, k) < 0.4 ? K.mid : K.sand)
        if (up === 0) put(px + k, roof, 1, 1, K.top)
        if (h > 5 && h3(x, y, k + 31) < 0.3) put(px + k, foot - h + 2, 1, 2 + ((h3(k, x, y) * h * 0.5) | 0), K.dark) // cracks
      }
    if (!worn) {
      // Battlements along the back and front of the towers and the keep.
      let rear = false,
        fore = false
      if (part <= 3) {
        rear = ly === TOWERS[part][1]
        fore = ly === TOWERS[part][1] + 2
      } else if (part === 4) {
        rear = ly === 3
        fore = ly === 4
      } else if (part === 5 && b.castle[i] > 3 && (ly === 0 || ly === 7)) fore = lx !== 4 && lx !== 5
      if (rear || fore) {
        const top = rear ? roof - 2 : roof + 2
        put(px + 1, top, 2, 1, K.rim)
        put(px + 1, top + 1, 2, 1, K.top)
        put(px + 1, top + 2, 2, fore ? 3 : 1, K.sand)
        put(px + 3, top + 1, 1, fore ? 3 : 1, K.mid)
      }
      // Windows in the front towers, a door in the keep, a gate in the front wall.
      if (part >= 2 && part <= 3 && ly === 7 && lx % 7 === 1 && h > 9) {
        put(px + 1, foot - h + 4, 2, 4, K.hole)
        put(px + 1, foot - h + 3, 2, 1, K.dark)
      }
      if (part === 4 && ly === 4 && h > 9) {
        if (lx === 3 || lx === 6) put(px + (lx === 3 ? 2 : 1), foot - h + 5, 1, 3, K.hole)
        else put(px + (lx === 4 ? 2 : 0), foot - 6, 2, 6, K.hole)
      }
      if (part === 5 && ly === 7 && h > 5 && (lx === 4 || lx === 5)) {
        const gx = lx === 4 ? 1 : 0
        put(px + gx, foot - 5, 3, 5, K.hole)
        put(px + (lx === 4 ? 1 : 2), foot - 5, 1, 1, K.dark)
        put(px + (lx === 4 ? 3 : 0), foot - 7, 1, 2, K.shell) // a scallop over the gate
        put(px + (lx === 4 ? 2 : 1), foot - 7, 1, 1, K.shellL)
      }
      // Shells pressed into the back wall.
      if (part === 5 && ly === 0 && h > 5 && x % 2 === 0) put(px + 1, foot - h + 3, 2, 1, K.shell)
    }
  }
}

// Where a part of the castle is at its tallest: [x, y, height], for its flag.
export function peak(b, t, part) {
  const box = b.castleBox
  let best = null,
    n = 0,
    sx = 0
  for (let y = box.y0; y <= box.y1; y++)
    for (let x = box.x0; x <= box.x1; x++) {
      const i = idx(x, y)
      if (b.part[i] !== part || t.castle[i] <= 0) continue
      if (!best || t.castle[i] > best[2] + 0.01) best = [x, y, t.castle[i]]
      sx += x
      n++
    }
  if (!best) return null
  // The middle of its back row while it's whole.
  return { x: (n ? sx / n : best[0]) * CELL + 2, y: best[1] * CELL - Math.round(best[2] * RISE), h: best[2] }
}
export { RISE }
