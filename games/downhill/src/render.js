// Draws one frame of the mountain: the snow and the tracks cut into it, gates
// with flapping flags, trees and rocks and the skier sorted by depth, the
// chairlift running overhead, the finish arch and its crowd, spray and falling
// snow, and the live overlays.
import { R, drawText, textWidth, makeCanvas, ctx2d, textImage, h3 } from './pixel.js'
import { PAL, pine, rock, shadowBlob, chair, liftX } from './paint.js'
import { AW, AH, leftAt, rightAt } from './course.js'
import { HEADINGS, TUCK } from './ski.js'

let spray = [],
  floats = [],
  flakes = null,
  tracks = null,
  trackRun = null,
  trackN = 0,
  blob = null

export function resetEffects() {
  spray = []
  floats = []
  trackRun = null
}
export function floatText(x, y, text, color = '#ffffff') {
  floats.push({ x, y, text, color, life: 1.4 })
}
export function burst(x, y, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    spray.push({ x, y, vx: Math.cos(a) * (14 + (i % 3) * 8), vy: Math.sin(a) * 10 - 12, life: 0.5 + (i % 4) * 0.1 })
  }
}

export function updateEffects(dt, view) {
  flakes ??= Array.from({ length: 34 }, (_, i) => ({ x: h3(i, 1) * AW, y: h3(i, 2) * AH, v: 6 + h3(i, 3) * 8, w: h3(i, 4) * 6 }))
  if (!view.reduced) for (const f of flakes) {
    f.y += f.v * dt
    f.x += Math.sin(view.now + f.w) * dt * 4
    if (f.y > AH) {
      f.y = -2
      f.x = Math.random() * AW
    }
  }
  const run = view.run
  if (view.moving && !view.reduced && !run.down && !run.done && !run.air) {
    // Snow kicked off the outside ski: lots in a skid, a little in a carve.
    const rate = run.skid > 0.3 ? 70 : Math.abs(run.lean) > 0.02 && run.s > 0.8 ? 14 : 0
    const want = rate * dt
    const n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0)
    const side = run.lean >= 0 ? -1 : 1 // outside of the turn
    for (let i = 0; i < n; i++) {
      const px = -run.hy * side,
        py = run.hx * side
      spray.push({ x: run.x + px * 2, y: run.y + py * 2, vx: px * (16 + Math.random() * 18) + run.hx * 10, vy: py * (16 + Math.random() * 18) - 8, life: 0.35 + Math.random() * 0.2 })
    }
  }
  for (const p of spray) {
    p.life -= dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 40 * dt
  }
  spray = spray.filter((p) => p.life > 0).slice(-160)
  for (const f of floats) {
    f.life -= dt
    f.y -= dt * 10
  }
  floats = floats.filter((f) => f.life > 0)
}

// Tracks cut into the snow, stamped as the skier goes.
function stampTracks(run) {
  if (!tracks) tracks = makeCanvas(AW, AH)
  const g = ctx2d(tracks)
  if (trackRun !== run || run.trail.length < trackN) {
    g.clearRect(0, 0, AW, AH)
    trackRun = run
    trackN = 0
  }
  for (; trackN < run.trail.length; trackN++) {
    const [x, y, hx, hy, flag] = run.trail[trackN]
    if (flag === 3) continue // in the air
    const px = -hy,
      py = hx
    if (flag === 2) {
      if (trackN && run.trail[trackN - 1][4] === 2) continue
      R(g, Math.round(x) - 3, Math.round(y) - 1, 7, 3, 'rgba(150, 170, 210, 0.5)')
      continue
    }
    if (flag === 1) {
      for (let k = -2; k <= 2; k++) R(g, Math.round(x + px * k), Math.round(y + py * k), 1, 1, 'rgba(170, 190, 225, 0.32)')
    }
    R(g, Math.round(x + px * 1.2), Math.round(y + py * 1.2), 1, 1, 'rgba(140, 162, 205, 0.6)')
    R(g, Math.round(x - px * 1.2), Math.round(y - py * 1.2), 1, 1, 'rgba(140, 162, 205, 0.6)')
  }
}

// The skier, from a little above: skis on the snow, body upright over them.
export function drawSkier(g, sk, jacket, now, alpha = 1) {
  // In the air the shadow stays on the snow and the skier rises above it.
  const up = sk.air > 0 ? Math.round(Math.sin(Math.PI * (1 - sk.air / sk.airT)) * sk.airT * 0.35) : 0
  const x = Math.round(sk.x),
    y = Math.round(sk.y)
  g.globalAlpha = alpha
  blob ??= shadowBlob(7, 3)
  g.drawImage(blob, x - 3, y - 1)
  if (up) {
    sk = { ...sk, y: sk.y - up }
    return drawSkierBody(g, sk, jacket, now, alpha, x, y - up)
  }
  return drawSkierBody(g, sk, jacket, now, alpha, x, y)
}

function drawSkierBody(g, sk, jacket, now, alpha, x, y) {
  const dark = '#2a2030'
  if (sk.down) {
    // A tangle of skis and a skier face down in the snow.
    for (let k = -3; k <= 3; k++) {
      R(g, x + k, y + Math.round(k * 0.6), 1, 1, dark)
      R(g, x + k, y - Math.round(k * 0.6), 1, 1, dark)
    }
    R(g, x - 2, y - 2, 5, 2, jacket)
    R(g, x + 3, y - 2, 2, 2, '#f1c9a0')
    if (alpha === 1)
      for (let k = 0; k < 3; k++) {
        const a = now * 5 + (k * Math.PI * 2) / 3
        R(g, Math.round(x + Math.cos(a) * 4), Math.round(y - 6 + Math.sin(a) * 1.5), 1, 1, '#ffd25c')
      }
    g.globalAlpha = 1
    return
  }
  const hx = sk.hx,
    hy = sk.hy,
    px = -hy,
    py = hx
  for (let k = -3; k <= 3; k++)
    for (const side of [-1, 1]) {
      const sx = Math.round(sk.x + hx * k + px * side),
        sy = Math.round(sk.y + hy * k + py * side)
      R(g, sx, sy, 1, 1, k === 3 ? jacket : dark)
    }
  // Lean into the turn: the body shifts toward its inside.
  const lean = sk.lean > 0.015 ? 1 : sk.lean < -0.015 ? -1 : 0
  const bx = x + Math.round(px * lean),
    by = y + Math.round(py * lean)
  const tuck = sk.stance === TUCK || sk.s > 1.6 ? 1 : 0
  R(g, bx - 1, by - 2, 1, 2, dark)
  R(g, bx + 1, by - 2, 1, 2, dark)
  R(g, bx - 1, by - 5 + tuck, 3, 3, jacket)
  R(g, bx - 1, by - 5 + tuck, 3, 1, 'rgba(255,255,255,0.35)')
  R(g, bx, by - 7 + tuck * 2, 2, 2, '#f1c9a0')
  R(g, bx, by - 7 + tuck * 2, 2, 1, '#2a2030')
  // Poles trail behind.
  const tx = Math.round(-hx * 3),
    ty = Math.round(-hy * 3)
  R(g, bx - 2 + tx, by - 2 + ty, 1, 1, '#8d97a8')
  R(g, bx + 2 + tx, by - 2 + ty, 1, 1, '#8d97a8')
  g.globalAlpha = 1
}

// A gate: two poles with flags that flap in the wind.
function drawGate(g, gate, state, now, i) {
  const col = state === 'miss' ? '#a4adbd' : gate.color === 'red' ? PAL.red : PAL.blue
  const deep = state === 'miss' ? '#7d8696' : gate.color === 'red' ? PAL.redDark : PAL.blueDark
  const flap = Math.floor(now * 6 + i * 1.7) % 3
  for (const [px, dir] of [
    [gate.x1, -1],
    [gate.x2, 1],
  ]) {
    const x = Math.round(px),
      top = gate.y - 11
    R(g, x - 1, gate.y, 3, 1, 'rgba(70, 90, 140, 0.3)')
    R(g, x, top, 1, 11, col)
    R(g, x, gate.y - 4, 1, 1, '#ffffff')
    R(g, x, gate.y - 2, 1, 1, '#ffffff')
    // The flag: four rows, the middle ones rippling in the wind.
    R(g, x + dir, top, dir * 4, 1, col)
    R(g, x + dir, top + 1, dir * (flap === 1 ? 5 : 4), 1, deep)
    R(g, x + dir, top + 2, dir * (flap === 2 ? 4 : 3), 1, col)
    R(g, x + dir, top + 3, dir * (flap === 0 ? 1 : 2), 1, deep)
    if (state === 'ok') R(g, x + dir * 2, top + 1, 1, 1, '#ffffff')
  }
}

const mod = (a, n) => ((a % n) + n) % n
const sprites = new Map()
const cached = (key, make) => sprites.get(key) ?? (sprites.set(key, make()), sprites.get(key))

export function draw(g, view) {
  const { course, ground, run, now } = view
  g.globalAlpha = 1
  g.drawImage(ground, 0, 0)
  stampTracks(run)
  g.drawImage(tracks, 0, 0)

  // Ice glints twinkle.
  if (!view.reduced)
    course.ice.forEach((e, i) => {
      const t = (now * 0.8 + i * 0.37) % 1
      if (t < 0.25) {
        const x = Math.round(e.x - e.rx / 2 + h3(i, Math.floor(now * 0.8)) * e.rx),
          y = Math.round(e.y - e.ry / 3)
        const a = t < 0.12 ? 1 : 2
        R(g, x, y - a, 1, a * 2 + 1, '#ffffff')
        R(g, x - a, y, a * 2 + 1, 1, '#ffffff')
      }
    })


  // Everything that stands up, far to near.
  const items = []
  course.trees.forEach((t) => items.push({ y: t.y, draw: () => g.drawImage(cached('p' + t.look, () => pine(t.look)), t.x - 5, t.y - 14) }))
  course.rocks.forEach((t) => items.push({ y: t.y, draw: () => g.drawImage(cached('r' + t.r, () => rock(t.r)), t.x - t.r - 1, t.y - t.r - 1) }))
  course.gates.forEach((gt, i) => items.push({ y: gt.y, draw: () => drawGate(g, gt, run.gates[i], now, i) }))
  if (view.ghost)
    items.push({
      y: view.ghost.y,
      draw: () => {
        drawSkier(g, view.ghost, '#9fb0ff', now, 0.5)
        g.globalAlpha = 0.6
        drawText(g, 'GHOST', view.ghost.x, view.ghost.y - 15, '#5a6fd6', { center: true })
        g.globalAlpha = 1
      },
    })
  items.push({ y: run.y, draw: () => drawSkier(g, run, course.jacket, now) })
  items.sort((a, b) => a.y - b.y)
  for (const it of items) it.draw()

  crowd(g, view)
  lift(g, view)
  finishArch(g, view)

  for (const p of spray) {
    g.globalAlpha = Math.min(1, p.life * 3)
    R(g, Math.round(p.x), Math.round(p.y), 1, 1, '#ffffff')
  }
  g.globalAlpha = 1
  if (!view.reduced) for (const f of flakes) R(g, Math.round(f.x), Math.round(f.y), 1, 1, 'rgba(255,255,255,0.85)')

  if (view.overlays) over(g, view)
  for (const f of floats) {
    g.globalAlpha = Math.min(1, f.life * 2)
    drawText(g, f.text, f.x, f.y, f.color, { outline: '#1b2240', center: true })
  }
  g.globalAlpha = 1
  if (view.label) banner(g, view.label)
  if (view.countdown) countdown(g, view.countdown)
}

// Spectators packed behind the nets at the finish; they cheer when you're close.
function crowd(g, view) {
  const { course, run, now } = view
  const near = run.y > course.finish - 60
  const cols = ['#ff5d6c', '#ffd25c', '#3d6bff', '#22c38e', '#b25dff', '#ff9f43']
  for (let k = 0; k < 18; k++) {
    const y = course.finish - 18 + (k % 9) * 3 + (k > 8 ? 1 : 0)
    if (y >= AH - 1) continue
    const left = k < 9
    const edge = left ? leftAt(course, y) : rightAt(course, y)
    const x = Math.round(edge + (left ? -4 - (k % 3) * 3 : 4 + (k % 3) * 3))
    if (x < 1 || x > AW - 2) continue
    const hop = near && !view.reduced && Math.floor(now * 8 + k) % 2 === 0 ? 1 : 0
    R(g, x, y - 3 - hop, 2, 2, cols[k % cols.length])
    R(g, x, y - 5 - hop, 2, 2, '#f1c9a0')
    if (hop) R(g, x + (left ? 2 : -1), y - 7, 1, 2, cols[(k + 2) % cols.length])
  }
}

// The chairlift: cables overhead, towers, chairs going up full and down empty.
function lift(g, view) {
  const { course, now } = view
  const L = (view.lift ??= liftX(course))
  const cols = ['#ff5d6c', '#ffd25c', '#3d6bff', '#22c38e', '#b25dff']
  for (let y = 0; y < AH; y++) {
    R(g, L.x - 2, y, 1, 1, PAL.cable)
    R(g, L.x + 2, y, 1, 1, PAL.cable)
    if (y % 2 === 0) R(g, L.x + 4, y, 1, 1, 'rgba(70, 90, 140, 0.15)')
  }
  for (let y = 20; y < AH; y += 76) {
    R(g, L.x, y - 9, 1, 11, PAL.steel)
    R(g, L.x - 3, y - 9, 7, 1, PAL.steelLight)
    R(g, L.x + 1, y + 1, 3, 1, 'rgba(70, 90, 140, 0.3)')
  }
  const t = view.reduced ? 0 : now * 9
  for (let k = 0; k < 13; k++) {
    const up = mod(k * 26 - t, AH + 26) - 10
    const full = h3(k, 5) < 0.7
    g.drawImage(cached('c1' + (k % 5) + full, () => chair(full, cols[k % 5])), L.x - 4, Math.round(up))
    const down = mod(k * 26 + t + 13, AH + 26) - 10
    g.drawImage(cached('c0', () => chair(false, '')), L.x, Math.round(down))
  }
}

// The finish arch: posts at the nets and a banner that ripples.
function finishArch(g, view) {
  const { course, now } = view
  const y = course.finish,
    l = Math.round(leftAt(course, y)),
    rt = Math.round(rightAt(course, y))
  R(g, l, y - 16, 2, 17, PAL.steel)
  R(g, rt - 1, y - 16, 2, 17, PAL.steel)
  const top = y - 18
  for (let x = l; x <= rt; x++) {
    const wave = view.reduced ? 0 : Math.round(Math.sin(x / 9 + now * 3) * 0.6)
    R(g, x, top + wave, 1, 6, (x >> 2) % 2 ? '#1b2240' : '#2c3a73')
    R(g, x, top + 6 + wave, 1, 1, 'rgba(27, 34, 64, 0.35)')
  }
  for (let x = l; x < l + 8; x++) for (let k = 0; k < 6; k++) R(g, x, top + k, 1, 1, (x + k) % 2 ? '#ffffff' : '#1b2240')
  for (let x = rt - 7; x <= rt; x++) for (let k = 0; k < 6; k++) R(g, x, top + k, 1, 1, (x + k) % 2 ? '#ffffff' : '#1b2240')
  drawText(g, 'FINISH', (l + rt) / 2, top + 1, '#ffd25c', { center: true })
}

function dashes(g, pts, color, phase, on = 3, off = 2) {
  let k = 0
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1],
      [bx, by] = pts[i]
    const n = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
    for (let s = 0; s < n; s++, k++) {
      if ((((k - phase) % (on + off)) + on + off) % (on + off) >= on) continue
      R(g, Math.round(ax + ((bx - ax) * s) / n), Math.round(ay + ((by - ay) * s) / n), 1, 1, color)
    }
  }
}

// Drawn on top: gate numbers, the next gate, the skier's momentum.
function over(g, view) {
  const { course, run, now } = view
  if (!view.planning && !view.live) return
  const next = run.gates.findIndex((s) => s == null)
  course.gates.forEach((gt, i) => {
    if (run.gates[i] != null || (!view.planning && i !== next)) return
    drawText(g, String(i + 1), gt.x, gt.y + 3, i === next ? '#1b2240' : '#8b9bc0', { outline: '#ffffff', center: true })
  })
  if (next >= 0) {
    // Chevrons dropping through the next gate.
    const gt = course.gates[next]
    const bob = Math.floor(now * 4) % 3
    for (let k = 0; k < 2; k++) {
      const y = gt.y - 11 + k * 3 + bob
      for (let d = -2; d <= 2; d++) R(g, gt.x + d, y + (2 - Math.abs(d)), 1, 1, k ? '#1b2240' : 'rgba(27,34,64,0.45)')
    }
  }
  // Which way you're going and how fast.
  if (!run.down) {
    const len = 4 + run.s * 6
    const ex = run.x + run.hx * len,
      ey = run.y + run.hy * len
    dashes(g, [[run.x + run.hx * 4, run.y + run.hy * 4], [ex, ey]], '#ff7a3c', 0, 9, 0)
    const px = -run.hy,
      py = run.hx
    R(g, Math.round(ex - run.hx * 2 + px * 1.5), Math.round(ey - run.hy * 2 + py * 1.5), 1, 1, '#ff7a3c')
    R(g, Math.round(ex - run.hx * 2 - px * 1.5), Math.round(ey - run.hy * 2 - py * 1.5), 1, 1, '#ff7a3c')
  }
  // Where you're steering: a notch at the end of a short line.
  if (!run.down && view.want != null && !view.planning) {
    const [wx, wy] = HEADINGS[view.want]
    const ex = run.x + wx * 16,
      ey = run.y + wy * 16
    R(g, Math.round(ex) - 1, Math.round(ey) - 1, 3, 3, '#1b2240')
    R(g, Math.round(ex), Math.round(ey), 1, 1, '#ffd25c')
  }
  if (view.planning) {
    const r = 7 + Math.round(Math.sin(now * 5) + 1)
    for (let k = 0; k < 24; k++) {
      if (k % 4 >= 2) continue
      const a = (k / 24) * Math.PI * 2
      R(g, Math.round(run.x + Math.cos(a) * r), Math.round(run.y - 3 + Math.sin(a) * r * 0.85), 1, 1, '#ff7a3c')
    }
  }
}

function banner(g, label) {
  const w = textWidth(label.text) + 8
  const x = Math.round(AW / 2 - w / 2)
  R(g, x, 26, w, 11, '#1b2240')
  R(g, x + 1, 27, w - 2, 9, label.bg || '#2c3a73')
  drawText(g, label.text, AW / 2, 29, label.color || '#ffffff', { center: true })
}

function countdown(g, text) {
  const img = textImage(text, text === 'GO!' ? '#22c38e' : '#ffd25c', '#1b2240')
  const s = 4
  g.drawImage(img, Math.round(AW / 2 - (img.width * s) / 2), Math.round(AH / 2 - 40 - (img.height * s) / 2), img.width * s, img.height * s)
}

export { AW, AH }
