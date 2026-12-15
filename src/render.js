import { TILE as S, COLS, ROWS, WIDTH, HEIGHT, FLOOR, WALL, PLINTH, DISPLAY, tileAt, solidAt, ROOM_TOPS } from './grid.js'

export const C = {
  floorA: '#5a463a',
  floorB: '#523f33',
  seam: '#3a2c23',
  wall: '#1c2440',
  wallCap: '#222b47',
  wallLine: '#0c1020',
  display: '#202a4a',
  trim: '#c9a347',
  gold: '#e2b44c',
  marble: '#ddd7ca',
  marbleShade: '#aaa395',
  exit: '#58f0a0',
  route: '#7cf5c4',
  loud: '#ff9a3c',
  bad: '#ff5d6c',
  ink: '#0b0f1a',
  guard: '#3a5fd0',
  cap: '#18204a',
  thief: '#151515',
  scarf: '#a98bff',
  sack: '#8c6a43',
  white: '#f6f3ea',
}

const px = (v) => v * S
function roundRect(g, x, y, w, h, r) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
}
function circle(g, x, y, r) {
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
}

// ---------- the building (drawn once per wing) ----------

function paintFloor(g, i, j) {
  const x = i * S,
    y = j * S
  g.fillStyle = (i + j) % 2 ? C.floorA : C.floorB
  g.fillRect(x, y, S, S)
  g.strokeStyle = C.seam
  g.lineWidth = 1
  g.beginPath()
  // Alternate plank directions for a parquet look.
  for (let k = 1; k < 4; k++) {
    if ((i + j) % 2) {
      g.moveTo(x, y + (k * S) / 4 + 0.5)
      g.lineTo(x + S, y + (k * S) / 4 + 0.5)
    } else {
      g.moveTo(x + (k * S) / 4 + 0.5, y)
      g.lineTo(x + (k * S) / 4 + 0.5, y + S)
    }
  }
  g.stroke()
  g.strokeStyle = 'rgba(0,0,0,0.25)'
  g.strokeRect(x + 0.5, y + 0.5, S - 1, S - 1)
}
function paintWall(g, grid, i, j, type) {
  const x = i * S,
    y = j * S
  g.fillStyle = type === DISPLAY ? C.display : C.wall
  g.fillRect(x, y, S, S)
  // Edges that meet the floor get a thin trim so rooms read clearly.
  g.fillStyle = type === DISPLAY ? C.trim : '#39456b'
  if (tileAt(grid, i, j - 1) === FLOOR) g.fillRect(x, y, S, 2)
  if (tileAt(grid, i, j + 1) === FLOOR) g.fillRect(x, y + S - 2, S, 2)
  if (tileAt(grid, i - 1, j) === FLOOR) g.fillRect(x, y, 2, S)
  if (tileAt(grid, i + 1, j) === FLOOR) g.fillRect(x + S - 2, y, 2, S)
}
function paintPlinth(g, i, j, n) {
  const x = i * S,
    y = j * S
  g.fillStyle = 'rgba(0,0,0,0.35)'
  g.fillRect(x + 6, y + 8, S - 8, S - 8)
  g.fillStyle = C.marbleShade
  g.fillRect(x + 4, y + 4, S - 8, S - 8)
  g.fillStyle = C.marble
  g.fillRect(x + 4, y + 4, S - 10, S - 10)
  // A different little sculpture on each plinth.
  g.fillStyle = ['#8f9bb3', '#c58f5a', '#6f8f73', '#b9b3a6'][n % 4]
  const cx = x + S / 2 - 1,
    cy = y + S / 2 - 1
  if (n % 3 === 0) {
    circle(g, cx, cy, 6)
    g.fill()
  } else if (n % 3 === 1) {
    g.beginPath()
    g.moveTo(cx, cy - 8)
    g.lineTo(cx + 7, cy + 6)
    g.lineTo(cx - 7, cy + 6)
    g.fill()
  } else {
    g.fillRect(cx - 5, cy - 6, 10, 12)
    circle(g, cx, cy - 7, 4)
    g.fill()
  }
}
export function paintingRect(p) {
  // Frames hang on the wall face that looks into the gallery.
  return p.face === 'down'
    ? { x: p.i * S + 1, y: p.j * S + S - 18, w: S - 2, h: 20 }
    : { x: p.i * S + 1, y: p.j * S - 2, w: S - 2, h: 20 }
}
function paintArt(g, p) {
  const r = paintingRect(p)
  g.fillStyle = 'rgba(0,0,0,0.4)'
  g.fillRect(r.x + 2, r.y + 2, r.w, r.h)
  g.fillStyle = C.gold
  g.fillRect(r.x, r.y, r.w, r.h)
  g.fillStyle = '#8a6a26'
  g.fillRect(r.x + 1, r.y + r.h - 2, r.w - 1, 1)
  const ix = r.x + 3,
    iy = r.y + 3,
    iw = r.w - 6,
    ih = r.h - 6
  g.save()
  g.beginPath()
  g.rect(ix, iy, iw, ih)
  g.clip()
  g.fillStyle = p.art.bg
  g.fillRect(ix, iy, iw, ih)
  for (const s of p.art.shapes) {
    g.fillStyle = s.color
    const sx = ix + s.x * iw,
      sy = iy + s.y * ih
    if (s.kind === 'circle') {
      circle(g, sx, sy, (s.w * ih) / 1.6)
      g.fill()
    } else if (s.kind === 'band') g.fillRect(ix, sy, iw, Math.max(1.5, s.h * ih * 0.5))
    else g.fillRect(sx - (s.w * iw) / 2, sy - (s.h * ih) / 2, s.w * iw, s.h * ih)
  }
  g.restore()
  // Value pips under the frame: one per hundred.
  g.fillStyle = C.gold
  for (let k = 0; k < p.value / 100; k++) g.fillRect(r.x + r.w / 2 - 6 + k * 5, p.face === 'down' ? r.y + r.h + 2 : r.y - 4, 3, 2)
}

export function paintBuilding(wing, scale) {
  const c = document.createElement('canvas')
  c.width = WIDTH * scale
  c.height = HEIGHT * scale
  const g = c.getContext('2d')
  g.scale(scale, scale)
  g.fillStyle = C.ink
  g.fillRect(0, 0, WIDTH, HEIGHT)
  let n = 0
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const t = tileAt(wing.grid, i, j)
      if (t === FLOOR || t === PLINTH) paintFloor(g, i, j)
      if (t === WALL || t === DISPLAY) paintWall(g, wing.grid, i, j, t)
      if (t === PLINTH) paintPlinth(g, i, j, n++ + wing.index)
    }
  // Doorways: the entrance mat, inner thresholds and the green exit.
  const [entry, , , exit] = wing.doors
  g.fillStyle = '#2a2f3a'
  g.fillRect(entry * S + 3, 18 * S + 4, 2 * S - 6, S - 8)
  g.fillStyle = '#9aa3b8'
  g.font = '700 9px system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('IN', (entry + 1) * S, 18.5 * S)
  for (const k of [1, 2]) {
    g.fillStyle = 'rgba(0,0,0,0.35)'
    g.fillRect(wing.doors[k] * S, [0, 12, 6][k] * S + 6, 2 * S, S - 12)
  }
  const glow = g.createRadialGradient((exit + 1) * S, 0.6 * S, 2, (exit + 1) * S, 0.6 * S, 2.4 * S)
  glow.addColorStop(0, 'rgba(88,240,160,0.55)')
  glow.addColorStop(1, 'rgba(88,240,160,0)')
  g.fillStyle = glow
  g.fillRect((exit - 2) * S, 0, 6 * S, 3 * S)
  g.fillStyle = '#0d3b27'
  g.fillRect(exit * S + 6, 4, 2 * S - 12, 14)
  g.fillStyle = C.exit
  g.font = '800 10px system-ui, sans-serif'
  g.fillText('EXIT', (exit + 1) * S, 11.5)
  // Gallery names, quietly, in the corner of each room.
  g.textAlign = 'left'
  g.font = '600 9px system-ui, sans-serif'
  g.fillStyle = 'rgba(226,180,76,0.55)'
  wing.rooms.forEach((room, k) => g.fillText(room.name.toUpperCase(), S + 4, ROOM_TOPS[k] * S + 9))
  return c
}

// ---------- light and dark ----------

let lightCanvas = null
export function conePolygon(grid, g, def, rays = 30) {
  const pts = [{ x: px(g.x), y: px(g.y) }]
  for (let k = 0; k <= rays; k++) {
    const a = g.a - def.half + (2 * def.half * k) / rays
    const dx = Math.cos(a),
      dy = Math.sin(a)
    let d = 0.3
    while (d < def.range && !solidAt(grid, g.x + dx * d, g.y + dy * d)) d += 0.06
    pts.push({ x: px(g.x + dx * Math.min(d, def.range)), y: px(g.y + dy * Math.min(d, def.range)) })
  }
  return pts
}
function polygon(g, pts) {
  g.beginPath()
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))
  g.closePath()
}
function lighting(ctx, scale, wing, guards, dark) {
  if (!lightCanvas) lightCanvas = document.createElement('canvas')
  if (lightCanvas.width !== WIDTH * scale) {
    lightCanvas.width = WIDTH * scale
    lightCanvas.height = HEIGHT * scale
  }
  const L = lightCanvas.getContext('2d')
  L.setTransform(scale, 0, 0, scale, 0, 0)
  L.globalCompositeOperation = 'source-over'
  L.clearRect(0, 0, WIDTH, HEIGHT)
  L.fillStyle = `rgba(3,5,16,${dark})`
  L.fillRect(0, 0, WIDTH, HEIGHT)
  L.globalCompositeOperation = 'destination-out'
  const cones = guards.map((g, i) => conePolygon(wing.grid, g, wing.guards[i]))
  cones.forEach((pts, i) => {
    const g = guards[i],
      r = px(wing.guards[i].range)
    const grad = L.createRadialGradient(px(g.x), px(g.y), 4, px(g.x), px(g.y), r)
    grad.addColorStop(0, 'rgba(0,0,0,1)')
    grad.addColorStop(1, 'rgba(0,0,0,0.55)')
    L.fillStyle = grad
    polygon(L, pts)
    L.fill()
  })
  const exit = (wing.doors[3] + 1) * S
  const glow = L.createRadialGradient(exit, 10, 2, exit, 10, 2.2 * S)
  glow.addColorStop(0, 'rgba(0,0,0,0.9)')
  glow.addColorStop(1, 'rgba(0,0,0,0)')
  L.fillStyle = glow
  L.fillRect(exit - 3 * S, 0, 6 * S, 3 * S)
  ctx.drawImage(lightCanvas, 0, 0, WIDTH, HEIGHT)
  // Warm beams on top.
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  cones.forEach((pts, i) => {
    const g = guards[i],
      r = px(wing.guards[i].range)
    const grad = ctx.createRadialGradient(px(g.x), px(g.y), 4, px(g.x), px(g.y), r)
    const hot = g.mode === 'spot' ? '255,110,90' : '255,214,130'
    grad.addColorStop(0, `rgba(${hot},0.30)`)
    grad.addColorStop(1, `rgba(${hot},0.03)`)
    ctx.fillStyle = grad
    polygon(ctx, pts)
    ctx.fill()
  })
  ctx.restore()
}

// ---------- people ----------

export function drawGuard(g, x, y, a, skin, alpha = 1) {
  g.save()
  g.globalAlpha = alpha
  g.translate(px(x), px(y))
  g.fillStyle = 'rgba(0,0,0,0.35)'
  g.beginPath()
  g.ellipse(1.5, 2, 11, 9, 0, 0, Math.PI * 2)
  g.fill()
  g.rotate(a)
  // Flashlight arm.
  g.fillStyle = C.cap
  g.fillRect(2, 5, 9, 4)
  g.fillStyle = '#ffe9a6'
  g.fillRect(10, 4.5, 4, 5)
  // Shoulders.
  roundRect(g, -6, -11, 12, 22, 5)
  g.fillStyle = C.guard
  g.fill()
  g.lineWidth = 1.5
  g.strokeStyle = C.ink
  g.stroke()
  // Head and cap with a brim to show where they face.
  circle(g, 0, 0, 6)
  g.fillStyle = skin
  g.fill()
  g.stroke()
  g.beginPath()
  g.arc(0, 0, 6, Math.PI / 2, (Math.PI * 3) / 2)
  g.fillStyle = C.cap
  g.fill()
  g.fillRect(3, -4, 5, 8)
  g.restore()
}

export function drawThief(g, x, y, a, loot = 0, alpha = 1) {
  g.save()
  g.globalAlpha = alpha
  g.translate(px(x), px(y))
  g.fillStyle = 'rgba(0,0,0,0.35)'
  g.beginPath()
  g.ellipse(1.5, 2, 10, 8, 0, 0, Math.PI * 2)
  g.fill()
  g.rotate(a)
  // The sack gets fuller with every painting.
  circle(g, -7, 0, 4 + Math.min(loot, 3) * 1.3)
  g.fillStyle = C.sack
  g.fill()
  g.strokeStyle = C.ink
  g.lineWidth = 1.5
  g.stroke()
  roundRect(g, -5, -9, 10, 18, 5)
  g.fillStyle = C.thief
  g.fill()
  g.strokeStyle = '#3c3c46'
  g.stroke()
  circle(g, 0.5, 0, 5.5)
  g.fillStyle = '#242424'
  g.fill()
  g.fillStyle = C.scarf
  g.fillRect(1.5, -5, 3, 10)
  g.fillStyle = C.white
  g.fillRect(3, -3, 1.5, 1.5)
  g.fillRect(3, 1.5, 1.5, 1.5)
  g.restore()
}

function bubble(g, x, y, text, color) {
  g.save()
  g.font = '800 12px system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  roundRect(g, x - 8, y - 9, 16, 16, 5)
  g.fillStyle = color
  g.fill()
  g.fillStyle = C.ink
  g.fillText(text, x, y)
  g.restore()
}

// ---------- routes ----------

function stroke(g, pts, width, color, dash = []) {
  if (pts.length < 2) return
  g.beginPath()
  pts.forEach((p, i) => (i ? g.lineTo(px(p.x), px(p.y)) : g.moveTo(px(p.x), px(p.y))))
  g.setLineDash(dash)
  g.lineWidth = width
  g.strokeStyle = color
  g.lineJoin = g.lineCap = 'round'
  g.stroke()
  g.setLineDash([])
}
function waitBadge(g, x, y, wait) {
  g.save()
  g.font = '800 10px system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  roundRect(g, px(x) + 6, px(y) - 17, 22, 13, 4)
  g.fillStyle = C.white
  g.fill()
  g.fillStyle = C.ink
  g.fillText(wait + 's', px(x) + 17, px(y) - 10.5)
  g.restore()
}

function drawPlan(g, plan) {
  const { path, blocked, samples, grabs, knots, origin, hold, escaped } = plan
  if (blocked >= 0) {
    stroke(g, path.slice(0, blocked + 1), 6, 'rgba(0,0,0,0.5)')
    stroke(g, path.slice(0, blocked), 3, C.route)
    stroke(g, path.slice(Math.max(0, blocked - 1)), 3, C.bad, [6, 5])
    const p = path[blocked]
    g.strokeStyle = C.bad
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(px(p.x) - 6, px(p.y) - 6)
    g.lineTo(px(p.x) + 6, px(p.y) + 6)
    g.moveTo(px(p.x) + 6, px(p.y) - 6)
    g.lineTo(px(p.x) - 6, px(p.y) + 6)
    g.stroke()
  } else if (samples.length > 1) {
    stroke(g, samples, 6, 'rgba(0,0,0,0.5)')
    // Colour each stretch by speed: mint is quiet, orange is loud.
    let start = 0
    for (let i = 1; i <= samples.length; i++) {
      if (i === samples.length || samples[i].loud !== samples[start].loud) {
        stroke(g, samples.slice(start, i + 1), 3, samples[start].loud ? C.loud : C.route, plan.dashed ? [7, 6] : [])
        start = i
      }
    }
    for (const gr of grabs) {
      g.save()
      g.translate(px(gr.x), px(gr.y))
      g.rotate(Math.PI / 4)
      g.fillStyle = C.gold
      g.fillRect(-5, -5, 10, 10)
      g.strokeStyle = C.ink
      g.lineWidth = 1.5
      g.strokeRect(-5, -5, 10, 10)
      g.restore()
    }
    const end = samples.at(-1)
    if (!escaped && knots.length) {
      circle(g, px(end.x), px(end.y), 7)
      g.strokeStyle = C.bad
      g.lineWidth = 2
      g.stroke()
    }
  }
  knots.forEach((k, i) => {
    if (k.x === origin.x && k.y === origin.y) return
    circle(g, px(k.x), px(k.y), i === knots.length - 1 ? 5.5 : 4.5)
    g.fillStyle = C.white
    g.fill()
    g.lineWidth = 2
    g.strokeStyle = C.ink
    g.stroke()
    if (k.wait) waitBadge(g, k.x, k.y, k.wait)
  })
  if (hold) waitBadge(g, origin.x, origin.y, hold)
}

// ---------- the whole frame ----------

export function drawScene(ctx, scale, s) {
  const { wing, building, frame } = s
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.drawImage(building, 0, 0, WIDTH, HEIGHT)
  lighting(ctx, scale, wing, frame.guards, s.dark ?? 0.5)
  // Paintings sit above the dark so the targets always read. Lifted ones leave an empty frame.
  wing.paintings.forEach((p, i) => {
    const r = paintingRect(p)
    if (frame.mask & (1 << i)) {
      ctx.setLineDash([3, 2])
      ctx.strokeStyle = 'rgba(226,180,76,0.75)'
      ctx.lineWidth = 1
      ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1)
      ctx.setLineDash([])
      return
    }
    const glow = ctx.createRadialGradient(r.x + r.w / 2, r.y + r.h / 2, 2, r.x + r.w / 2, r.y + r.h / 2, 26)
    glow.addColorStop(0, 'rgba(226,180,76,0.28)')
    glow.addColorStop(1, 'rgba(226,180,76,0)')
    ctx.fillStyle = glow
    ctx.fillRect(r.x - 20, r.y - 20, r.w + 40, r.h + 40)
    paintArt(ctx, p)
  })

  if (s.patrols)
    wing.guards.forEach((def) => {
      const pts = def.patrol.points
      if (pts.length > 1 && pts.some((p) => p.x !== pts[0].x || p.y !== pts[0].y))
        stroke(ctx, [...pts, pts[0]], 1.5, 'rgba(160,185,255,0.35)', [2, 5])
    })
  if (s.trail?.length) stroke(ctx, s.trail, 2, 'rgba(246,243,234,0.35)')
  if (s.remaining?.length) stroke(ctx, s.remaining, 2.5, 'rgba(246,243,234,0.7)', [5, 6])
  if (s.plan) drawPlan(ctx, s.plan)

  // Ghosts: where everyone will be when the thief reaches the hovered point.
  if (s.ghosts) {
    s.ghosts.guards.forEach((g, i) => {
      const def = wing.guards[i]
      polygon(ctx, conePolygon(wing.grid, g, def, 16))
      ctx.setLineDash([4, 4])
      ctx.strokeStyle = 'rgba(255,214,130,0.8)'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.setLineDash([])
      drawGuard(ctx, g.x, g.y, g.a, def.skin, 0.45)
    })
    const at = s.ghosts.at
    circle(ctx, px(at.x), px(at.y), 9)
    ctx.strokeStyle = C.white
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.font = '800 11px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = C.white
    ctx.strokeStyle = C.ink
    ctx.lineWidth = 3
    const label = s.ghosts.label
    ctx.strokeText(label, px(at.x), px(at.y) - 14)
    ctx.fillText(label, px(at.x), px(at.y) - 14)
  }

  // Footstep rings during a run.
  for (const e of s.rings || []) {
    const age = e.age / 0.6
    circle(ctx, px(e.x), px(e.y), 6 + age * 28)
    ctx.strokeStyle = `rgba(255,154,60,${0.7 * (1 - age)})`
    ctx.lineWidth = 2
    ctx.stroke()
  }

  frame.guards.forEach((g, i) => drawGuard(ctx, g.x, g.y, g.a, wing.guards[i].skin))
  const t = frame.thief
  const loot = wing.paintings.filter((_, i) => frame.mask & (1 << i)).length
  if (s.caught) {
    circle(ctx, px(t.x), px(t.y), 16)
    ctx.strokeStyle = C.bad
    ctx.lineWidth = 3
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.ellipse(px(t.x), px(t.y) + 2, 13, 10, 0, 0, Math.PI * 2)
  ctx.strokeStyle = s.caught ? C.bad : C.route
  ctx.lineWidth = 2
  ctx.stroke()
  drawThief(ctx, t.x, t.y, t.a, loot)
  if (t.lift) bubble(ctx, px(t.x), px(t.y) - 18, '✋', C.gold)
  else if (t.wait && s.running) bubble(ctx, px(t.x), px(t.y) - 18, '…', C.white)

  frame.guards.forEach((g) => {
    if (g.mode === 'spot' || g.sus > 0.55) bubble(ctx, px(g.x), px(g.y) - 19, '!', C.bad)
    else if (g.mode === 'listen' || g.sus > 0.02) bubble(ctx, px(g.x), px(g.y) - 19, '?', '#ffd36b')
  })
  for (const pop of s.pops || []) {
    ctx.save()
    ctx.globalAlpha = 1 - pop.age
    ctx.font = '800 13px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = C.gold
    ctx.strokeStyle = C.ink
    ctx.lineWidth = 3
    ctx.strokeText(pop.text, px(pop.x), px(pop.y) - 22 - pop.age * 18)
    ctx.fillText(pop.text, px(pop.x), px(pop.y) - 22 - pop.age * 18)
    ctx.restore()
  }
}
