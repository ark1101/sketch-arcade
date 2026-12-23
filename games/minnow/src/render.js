// Draws one frame of the reef, quietest things first: the painted bottom and
// the light on it, kelp and home, then what you play by. Three rules keep it
// readable: the family is orange and you have the pale edge; anything striped
// red will hurt you, and the stripes stop exactly where the danger does; a
// fish that can't be seen goes dim with a green edge, and so does its cover.
import { R, drawText, textWidth, makeCanvas, ctx2d, h3 } from './pixel.js'
import { PAL } from './paint.js'
import { AW, AH, MORAY_R, SENSE_R, SHOAL_R, TURTLE_R, HOME_R, shoalAt, turtleAt } from './reef.js'
import { DART_COOL, hidden } from './swim.js'
import { ripples, sun, plankton, rising, kelp } from './water.js'
import { INK, sprite, shadowOf, sign, bubbleRing, bigText } from './sprites.js'
import { drawEffects, drawWords, shove } from './effects.js'

const MINT = '#9dffd8'
const BITE = 6 // how near a barracuda's jaws have to get (swim.js)

// ---------- lines and rings ----------

export function dashes(g, pts, color, phase, on = 3, off = 2) {
  let k = 0
  g.fillStyle = color
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1],
      [bx, by] = pts[i]
    const n = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
    for (let s = 0; s < n; s++, k++) {
      if ((((k - phase) % (on + off)) + on + off) % (on + off) >= on) continue
      g.fillRect(Math.round(ax + ((bx - ax) * s) / n), Math.round(ay + ((by - ay) * s) / n), 1, 1)
    }
  }
}
export function ring(g, cx, cy, r, color, gap = 0, spin = 0) {
  g.fillStyle = color
  const n = Math.max(20, Math.round(r * 6.4))
  for (let k = 0; k <= n; k++) {
    if (gap && k % (gap * 2) >= gap) continue
    const a = spin + (Math.PI * 2 * k) / n
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1)
  }
}

// ---------- where it isn't safe ----------

// A disc, or the half of one ahead of a barracuda, in thin red stripes with a
// firm edge. `hot` is for when somebody's in it, or about to be.
const zones = new Map()
export function zone(r, turn, hot) {
  const key = r + '/' + turn + '/' + hot
  let c = zones.get(key)
  if (c) return c
  const n = r * 2 + 1
  c = makeCanvas(n, n)
  const g = ctx2d(c)
  const a = ((turn ?? 0) / 48) * Math.PI * 2
  const fx = Math.cos(a),
    fy = Math.sin(a)
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y)
      const ahead = turn == null ? 1 : x * fx + y * fy
      if (d > r || ahead <= 0) continue
      let col = `rgba(255, 74, 92, ${hot ? 0.2 : 0.1})`
      if (d > r - 1.3) col = hot ? '#ffd0cc' : 'rgba(255, 138, 128, 0.85)'
      else if ((((x + y) % 6) + 6) % 6 === 0) col = `rgba(255, 128, 124, ${hot ? 0.6 : 0.34})`
      R(g, x + r, y + r, 1, 1, col)
    }
  zones.set(key, c)
  return c
}
// A solid disc, to cut cover out of a barracuda's sight.
const discs = new Map()
function disc(r) {
  let c = discs.get(r)
  if (!c) {
    c = makeCanvas(r * 2 + 1, r * 2 + 1)
    const g = ctx2d(c)
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y < r * r) R(g, x + r, y + r, 1, 1, '#04283c')
    discs.set(r, c)
  }
  return c
}
let scratch = null
function danger(g, x, y, r, turn, hot, cover) {
  x = Math.round(x)
  y = Math.round(y)
  const z = zone(r, turn, hot)
  const holes = cover.filter((c) => Math.hypot(c.x - x, c.y - y) < c.r + r)
  if (!holes.length) return g.drawImage(z, x - r, y - r)
  scratch ??= ctx2d(makeCanvas(SENSE_R * 2 + 1, SENSE_R * 2 + 1))
  scratch.globalCompositeOperation = 'source-over'
  scratch.clearRect(0, 0, SENSE_R * 2 + 1, SENSE_R * 2 + 1)
  scratch.drawImage(z, 0, 0)
  scratch.globalCompositeOperation = 'destination-out'
  for (const c of holes) scratch.drawImage(disc(c.r), Math.round(c.x) - c.r - x + r, Math.round(c.y) - c.r - y + r)
  g.drawImage(scratch.canvas, x - r, y - r)
}

// Where a lunge will go: straight at the fish it has picked, jaws and all. Anyone
// in the lane is in the way.
function lane(g, ax, ay, bx, by, now) {
  const len = Math.hypot(bx - ax, by - ay) || 1
  const dx = (bx - ax) / len,
    dy = (by - ay) / len
  const run = Math.floor(now * 30)
  for (let y = Math.floor(Math.min(ay, by)) - BITE; y <= Math.max(ay, by) + BITE; y++)
    for (let x = Math.floor(Math.min(ax, bx)) - BITE; x <= Math.max(ax, bx) + BITE; x++) {
      const u = (x - ax) * dx + (y - ay) * dy,
        v = Math.abs((x - ax) * dy - (y - ay) * dx)
      const d = u < 0 ? 99 : u > len ? Math.hypot(x - bx, y - by) : v
      if (d > BITE) continue
      // Arrows running down it.
      const hot = (((u + v - run) % 9) + 9) % 9 < 3
      R(g, x, y, 1, 1, d > BITE - 1.2 ? '#ffd0cc' : hot ? 'rgba(255, 92, 104, 0.85)' : 'rgba(255, 74, 92, 0.3)')
    }
}

// Which way, in 48ths of a turn.
const turn48 = (dx, dy) => (Math.round((Math.atan2(dy, dx) / (Math.PI * 2)) * 48) + 48) % 48

// ---------- the animals ----------

function barracuda(g, c, now) {
  const m = Math.hypot(c.dx, c.dy) || 1
  const dx = c.dx / m,
    dy = c.dy / m
  const kind = c.state === 'windup' ? 'cudaOpen' : c.state === 'lunge' ? 'cudaLunge' : c.state === 'rest' ? 'cudaTired' : 'cuda'
  const wag = c.state === 'windup' ? now * 24 : c.state === 'lunge' ? 1 : now * 4
  if (c.state === 'lunge')
    for (const s of [-3, 0, 3]) dashes(g, [[c.x - dx * 26 - dy * s, c.y - dy * 26 + dx * s], [c.x - dx * (44 - Math.abs(s) * 3) - dy * s, c.y - dy * (44 - Math.abs(s) * 3) + dx * s]], 'rgba(230, 250, 255, 0.7)', 0, 5, 2)
  shadowOf(g, kind, c.x, c.y, dx, dy, wag, 7)
  sprite(g, kind, c.x, c.y, dx, dy, wag)
}

// The eel in its hole: eyes and nose while it waits, right out with its mouth
// open just before it strikes, and only the dark hole while it gets over it.
function moray(g, at0, e, line, now) {
  const hole = { x: Math.round(at0.x), y: Math.round(at0.y), face: at0.face }
  for (let y = -5; y <= 5; y++)
    for (let x = -6; x <= 6; x++) {
      const d = (x * x) / 36 + (y * y) / 25
      if (d <= 1) R(g, hole.x + x, hole.y + y, 1, 1, d > 0.66 ? (y < 0 ? PAL.rockL : PAL.rockD) : '#08101f')
    }
  if (e.state === 'rest') {
    // Two eyes, closed.
    if (Math.floor(now * 2) % 6) for (const s of [-3, 1]) R(g, hole.x + s, hole.y, 2, 1, '#5d7a45')
    return
  }
  let near = null,
    nd = 40
  for (const m of line) {
    const d = Math.hypot(m.x - hole.x, m.y - hole.y)
    if (d < nd) [near, nd] = [m, d]
  }
  let dx = hole.face,
    dy = 0
  if (near) {
    dx = (near.x - hole.x) / (nd || 1)
    dy = (near.y - hole.y) / (nd || 1)
  }
  const reach = e.state === 'strike' ? Math.min(nd, MORAY_R + 1) * Math.min(1, e.t / 5) : e.state === 'windup' ? 9 : near ? 5 : 3 + (Math.floor(now * 1.4 + hole.x) % 3 === 0 ? 1 : 0)
  const open = e.state === 'windup' || e.state === 'strike'
  const at = (i, r, col) => {
    const bend = Math.sin(i * 0.55 + now * 5) * Math.min(1.4, i * 0.2)
    const x = Math.round(hole.x + dx * i - dy * bend),
      y = Math.round(hole.y + dy * i + dx * bend)
    R(g, x - r, y - r + 1, r * 2 + 1, r * 2 - 1, col)
    R(g, x - r + 1, y - r, r * 2 - 1, r * 2 + 1, col)
  }
  for (let i = 0; i <= reach; i++) at(i, 3, INK)
  for (let i = 0; i <= reach; i++) at(i, 2, i % 4 < 2 ? PAL.eel : PAL.eelL)
  // Its head, a size up, with the jaws either side of where it's going.
  const hx = hole.x + dx * reach,
    hy = hole.y + dy * reach
  const put = (a, b, w, h, col) => R(g, Math.round(hx + dx * a - dy * b), Math.round(hy + dy * a + dx * b), w, h, col)
  if (open) {
    for (const s of [-2, 2]) for (let a = 0; a < 6; a++) put(a, s * (1 + a * 0.22), 2, 2, a < 5 ? PAL.eelL : INK)
    for (let a = 1; a < 5; a++) put(a, 0, 1, 1, '#d63b55')
    for (const s of [-1.4, 1.4]) put(4, s, 1, 1, '#ffffff')
  }
  for (const s of [-1.6, 1.6]) {
    put(open ? -1 : 0, s, 2, 2, '#fff07a')
    put(open ? -0.4 : 0.6, s, 1, 1, INK)
  }
}

export function anemone(g, home, now) {
  const beat = 1 + Math.sin(now * 2) * 0.06
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * Math.PI * 2
    const sway = Math.sin(now * 1.6 + k * 0.8) * 0.3
    const len = (k % 2 ? 11 : 8) * beat
    for (let i = 2; i <= len; i++) {
      const x = Math.round(home.x + Math.cos(a + (sway * i) / len) * i),
        y = Math.round(home.y + Math.sin(a + (sway * i) / len) * i * 0.8)
      R(g, x, y, i > len - 2 ? 2 : 1, i > len - 2 ? 2 : 1, i > len - 2 ? (k % 2 ? '#ffd9f7' : '#ff8fe0') : i > 4 ? PAL.anem : PAL.anemD)
    }
  }
  R(g, home.x - 2, home.y - 2, 5, 4, PAL.anemD)
}

// A school of silver fish, all going one way over a patch of shade as wide as
// they hide. A third of them swim above anyone inside.
const SILVERS = Array.from({ length: 13 }, (_, k) => ({ a: k * 2.4, r: Math.sqrt(k / 12) * 13, ph: h3(k, 2, 9) * 6 }))
function shoal(g, c, now, above) {
  if (!above) {
    g.globalAlpha = 0.26
    g.drawImage(disc(SHOAL_R), Math.round(c.x) - SHOAL_R, Math.round(c.y) - SHOAL_R)
    g.globalAlpha = 1
  }
  SILVERS.forEach((q, k) => {
    if ((k % 3 === 0) !== above) return
    // Each hangs back or noses ahead a little as they go.
    const along = Math.sin(now * 1.1 + q.ph) * 2 + 2,
      side = Math.cos(now * 0.8 + q.ph) * 1.2
    const x = c.x + Math.cos(q.a) * q.r + c.dx * along - c.dy * side,
      y = c.y + Math.sin(q.a) * q.r + c.dy * along + c.dx * side
    if (!above) shadowOf(g, 'silver', x, y, c.dx, c.dy, 1, 3)
    sprite(g, 'silver', x, y, c.dx, c.dy, now * 5 + q.ph)
  })
}

// Turtle Friday: a green sea turtle, her shadow on the sand marking where
// a fish is safe, and her loop dotted in while you plan.
function turtle(g, f, tick, now, guide) {
  const c = turtleAt(f, tick)
  if (guide) {
    ring(g, c.x, c.y, TURTLE_R, 'rgba(157, 255, 216, 0.8)', 2, now * 0.6)
    if (tick === 0) dashes(g, f.turtle.loop.concat([f.turtle.loop[0]]), 'rgba(170, 255, 200, 0.3)', 0, 1, 4)
  }
  const x = Math.round(c.x),
    y = Math.round(c.y)
  const dx = c.dx,
    dy = c.dy,
    px = -dy,
    py = dx
  const at = (a, b) => [Math.round(x + dx * a + px * b), Math.round(y + dy * a + py * b)]
  g.fillStyle = 'rgba(4, 22, 40, 0.28)'
  for (let a = -6; a <= 6; a++) for (let b = -5; b <= 5; b++) if ((a * a) / 36 + (b * b) / 25 <= 1) g.fillRect(x + a + 3, y + b + 4, 1, 1)
  // Flippers, rowing.
  const row = Math.sin(now * 3) * 2
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const [fx, fy] = at(3 - k * 0.6 + row * 0.4, side * (5 + k))
      R(g, fx, fy, 2, 2, '#5aa36a')
    }
    const [bx, by] = at(-5, side * 4)
    R(g, bx, by, 2, 2, '#5aa36a')
  }
  // Shell and head.
  for (let a = -6; a <= 6; a++)
    for (let b = -5; b <= 5; b++) {
      if ((a * a) / 36 + (b * b) / 25 > 1) continue
      const [sx, sy] = at(a, b)
      const edge = (a * a) / 36 + (b * b) / 25 > 0.62
      const plate = ((a + 6) >> 2) + ((b + 5) >> 2)
      R(g, sx, sy, 1, 1, edge ? '#3c6e3f' : plate % 2 ? '#6c9a4a' : '#7fb05a')
    }
  for (let k = 0; k < 3; k++) {
    const [hx, hy] = at(7 + k, 0)
    R(g, hx, hy, 2, 2, '#8cc07a')
  }
  const [ex, ey] = at(9, 1)
  R(g, ex, ey, 1, 1, '#0a2238')
}

// ---------- words on the map ----------

export function tag(g, text, x, y, color, paper = 'rgba(6, 24, 44, 0.82)') {
  const w = textWidth(text) + 6
  const left = Math.max(1, Math.min(AW - w - 1, Math.round(x - w / 2)))
  R(g, left, Math.round(y) - 2, w, 9, paper)
  drawText(g, text, left + 3, y, color)
}
function banner(g, label, home) {
  const w = textWidth(label.text) + 12
  const x = Math.round(AW / 2 - w / 2)
  // Across the top, or under home when home's in the way.
  const y = Math.abs(home.x - AW / 2) < w / 2 + 20 ? 58 : 6
  R(g, x, y, w, 13, INK)
  R(g, x + 1, y + 1, w - 2, 11, '#1b5580')
  drawText(g, label.text, AW / 2, y + 4, label.color || '#ffffff', { center: true })
}

// ---------- the family ----------

// Which way a fish in the line faces: along the wake it's following.
function heading(s, m, last) {
  const tr = s.trail
  const k = Math.max(0, last - m.delay)
  if (m.state === 'swim' && k >= 1) {
    const b = Math.max(0, k - 4)
    const dx = tr[k * 2] - tr[b * 2],
      dy = tr[k * 2 + 1] - tr[b * 2 + 1]
    const d = Math.hypot(dx, dy)
    if (d > 0.5) return [dx / d, dy / d]
  }
  if (m.state === 'join') {
    const dx = tr[k * 2] - m.x,
      dy = tr[k * 2 + 1] - m.y
    const d = Math.hypot(dx, dy)
    if (d > 0.5) return [dx / d, dy / d]
  }
  return [0, -1]
}

export const swimmers = (s) => s.fish.filter((m) => m.state === 'swim' || m.state === 'join').sort((a, b) => b.delay - a.delay)

// Corners closing in on the fish a barracuda has picked.
function locked(g, x, y, t) {
  const r = Math.round(6 + t * 9)
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const cx = Math.round(x) + sx * r,
      cy = Math.round(y) + sy * r
    for (const [ink, o] of [[INK, 1], ['#ffffff', 0]]) {
      R(g, sx > 0 ? cx - 3 : cx, cy + o, 4, 1, ink)
      R(g, cx + o, sy > 0 ? cy - 3 : cy, 1, 4, ink)
    }
  }
}

// ---------- a frame ----------

export function draw(g, view) {
  const { f, base, swim: s, now } = view
  const t = view.reduced && !view.moving ? 0 : now
  const reveal = view.reveal ?? 9
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.globalAlpha = 1
  g.drawImage(base, 0, 0)
  g.translate(...shove(now))
  if (!view.reduced) {
    ripples(g, now)
    sun(g, now)
    plankton(g, now)
  }
  rising(g, f, t)

  // The last ten seconds, in tall pale numbers behind everything.
  if (view.live && view.left <= 10 && view.left > 0) {
    g.globalAlpha = 0.34
    bigText(g, String(view.left), AW / 2, AH / 2 + 2, 11, '#ffffff')
    g.globalAlpha = 1
  }

  for (const k of f.kelp) kelp(g, k, t, false)
  anemone(g, f.home, t)

  const line = swimmers(s)
  const lead = line.at(-1)
  const last = s.trail.length / 2 - 1
  const shoals = f.shoals.map((sh) => shoalAt(sh, s.tick))
  const turtled = turtleAt(f, s.tick)

  // Where it isn't safe. A barracuda that has just lunged, or a moray that has
  // just struck, can't hurt anybody for a moment: no stripes, so go.
  if ((view.planning || view.live) && reveal > 1.1) {
    const shade = turtled ? [{ ...turtled, r: TURTLE_R }] : []
    const cover = [...f.kelp, ...shoals.map((c) => ({ ...c, r: SHOAL_R })), ...shade]
    for (let b = 0; b < f.barracudas.length; b++) {
      const beat = f.barracudas[b],
        c = s.cudas[b]
      dashes(g, [[beat.ax, beat.ay], [beat.bx, beat.by]], 'rgba(255, 190, 184, 0.4)', 0, 2, 4)
      if (c.state === 'windup' || c.state === 'lunge') {
        lane(g, c.x, c.y, c.aimX, c.aimY, now)
        continue
      }
      if (c.state === 'rest') continue
      const hot = line.some((m) => Math.hypot(m.x - c.x, m.y - c.y) < SENSE_R + 8 && (m.x - c.x) * c.dx + (m.y - c.y) * c.dy > 0)
      danger(g, c.x, c.y, SENSE_R, turn48(c.dx, c.dy), hot, cover)
    }
    for (let k = 0; k < f.morays.length; k++) {
      const m = f.morays[k],
        e = s.morays[k]
      if (e.state === 'strike' || e.state === 'rest') continue
      const hot = e.state === 'windup' || line.some((q) => Math.hypot(q.x - m.x, q.y - m.y) < MORAY_R + 8)
      // Once it's coming, it reaches a little farther than what woke it (swim.js).
      danger(g, m.x, m.y, MORAY_R + (e.state === 'windup' ? 2 : 0), null, hot, shade)
    }
  }

  // Lost fish, each in its bubble.
  for (let i = 0; i < s.lost.length; i++) {
    const l = s.lost[i]
    if (l.found) continue
    const bob = Math.round(Math.sin(t * 2 + i * 1.7) * 1.2)
    bubbleRing(g, l.x, l.y + bob, 8)
    sprite(g, 'kin', l.x + (i % 2 ? -1 : 1), l.y + bob, i % 2 ? -1 : 1, 0, t * 6 + i)
    // It calls: rings going out as far as you need to come.
    const call = (t * 0.7 + i * 0.37) % 1.6
    if (call < 0.5 && !view.reduced && (view.planning || view.live)) {
      g.globalAlpha = 0.6 - call
      ring(g, l.x, l.y + bob, 8 + call * 8, '#ffffff')
      g.globalAlpha = 1
    }
  }
  for (const c of shoals) shoal(g, c, t, false)

  // Where you're steering.
  if (view.live && s.tx != null && lead && s.fish[0].state !== 'home') {
    dashes(g, [[lead.x, lead.y], [s.tx, s.ty]], 'rgba(255, 244, 207, 0.6)', Math.floor(now * 12), 2, 3)
    const x = Math.round(s.tx),
      y = Math.round(s.ty)
    ring(g, x, y, 4, INK)
    ring(g, x, y, 3, '#fff4cf')
  }
  // A finger on the glass: the mark is above it, on a short stem.
  if (view.finger) dashes(g, [[view.finger[0], view.finger[1]], [view.finger[2], view.finger[3] + 5]], 'rgba(255, 244, 207, 0.75)', 0, 1, 2)

  // The line, tail first so the leader is on top.
  const coverRings = []
  for (const m of line) {
    const [dx, dy] = heading(s, m, last)
    const safe = m.state === 'swim' && hidden(f, m, s.tick)
    const kind = (m === lead ? (m.id === 0 ? 'you' : 'kinLead') : 'kin') + (safe ? 'Hid' : '')
    const wag = t * (s.dart > 0 ? 26 : 11) + m.id * 1.7
    if (!safe) shadowOf(g, kind, m.x, m.y, dx, dy, wag)
    else {
      const k = f.kelp.find((q) => Math.hypot(q.x - m.x, q.y - m.y) < q.r) || shoals.find((q) => Math.hypot(q.x - m.x, q.y - m.y) < SHOAL_R)
      if (k && !coverRings.includes(k)) coverRings.push(k)
    }
    sprite(g, kind, m.x, m.y, dx, dy, wag)
  }
  for (const c of coverRings) ring(g, c.x, c.y, (c.r || SHOAL_R) + 1, MINT, 2, now * 0.5)

  // Fish safe at home, tucked into the anemone.
  const safe = s.fish.filter((m) => m.state === 'home')
  safe.forEach((m, i) => {
    const a = t * 1.2 + (i / Math.max(1, safe.length)) * Math.PI * 2
    const r = safe.length > 1 ? 6 : 1
    sprite(g, 'kin', f.home.x + Math.cos(a) * r, f.home.y + Math.sin(a) * r * 0.7, -Math.sin(a), Math.cos(a), t * 7 + i)
  })

  for (const k of f.kelp) kelp(g, k, t, true)
  for (const c of shoals) shoal(g, c, t, true)
  if (f.turtle) turtle(g, f, s.tick, t, view.planning || view.live)

  for (let k = 0; k < f.morays.length; k++) moray(g, f.morays[k], s.morays[k], line, t)
  for (const c of s.cudas) {
    if (c.state === 'windup') {
      const m = s.fish.find((q) => q.id === c.prey)
      if (m) locked(g, m.x, m.y, c.t / 14)
    }
    barracuda(g, c, t)
  }
  drawEffects(g, ring)

  // About to strike: the sign, blinking, over whoever's about to do it.
  const blink = Math.floor(now * 12) % 2 === 0
  for (const c of s.cudas) if (c.state === 'windup') sign(g, c.x, Math.max(8, c.y - 14), blink)
  for (let k = 0; k < f.morays.length; k++) if (s.morays[k].state === 'windup') sign(g, f.morays[k].x, f.morays[k].y - 14, blink)

  // Worth saying when there's a barracuda about: it's looking, and can't see you.
  if (view.live && lead && coverRings.length && hidden(f, lead, s.tick) && s.cudas.some((c) => Math.hypot(c.x - lead.x, c.y - lead.y) < SENSE_R + 16)) tag(g, 'HIDDEN', lead.x, lead.y + (s.cool > 0 ? 15 : 12), MINT)

  if (view.live && lead && lead.id === 0) {
    // How long until you can dart again, filling up.
    if (s.cool > 0) {
      const x = Math.round(s.x) - 7,
        y = Math.round(s.y) + 9
      R(g, x - 1, y - 1, 16, 4, INK)
      R(g, x, y, Math.round((1 - s.cool / DART_COOL) * 14), 2, '#7cf5c4')
    }
  }

  if (view.planning || view.intro) {
    if (reveal > 0.15 && lead) {
      const close = Math.max(0, 1 - (reveal - 0.15) * 2.4)
      ring(g, lead.x, lead.y, 13 + close * 30 + (view.reduced ? 0 : Math.round(Math.sin(now * 5))), '#fff4cf', 3)
      if (!close) tag(g, 'YOU', lead.x, lead.y + (lead.y > AH - 26 ? -21 : 17), '#ffffff')
    }
    if (reveal > 0.6) {
      ring(g, f.home.x, f.home.y, HOME_R + 5 + (view.reduced ? 0 : Math.round(Math.sin(now * 3))), PAL.anemL, 3)
      tag(g, 'HOME', f.home.x, f.home.y + 20, '#ffd6f8')
    }
    if (reveal > 1.4) {
      for (const c of s.cudas) sign(g, c.x - c.dx * 11, c.y - 13)
      for (const m of f.morays) sign(g, m.x, m.y - 14)
    }
  }
  drawWords(g)
  g.setTransform(1, 0, 0, 1, 0, 0)
  if (view.label) banner(g, view.label, f.home)
}

export { AW, AH, SHOAL_R }
