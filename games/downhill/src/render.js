// Draws one frame of the mountain: the snow and the tracks cut into it, what's
// standing on it sorted by depth, the chairlift overhead, spray, wind and falling
// snow, and on top of it all the things to steer by. Nothing here changes a run.
import { R, drawText, textWidth, makeCanvas, ctx2d, textImage, h3, BIG } from './pixel.js'
import { PAL, SNOW, COATS, pine, rock, gatePole, person, watchers, tower, chair, liftX, paintOver } from './paint.js'
import { AW, AH, FINISH, leftAt, rightAt, surfaceAt } from './course.js'
import { HEADINGS, TUCK, BRAKE } from './ski.js'
import { drawSkier } from './skier.js'

const INKED = '#17132b'
const mod = (a, n) => ((a % n) + n) % n
const sprites = new Map()
const cached = (key, make) => sprites.get(key) ?? (sprites.set(key, make()), sprites.get(key))

// ---------- things that come and go ----------

let bits = [], // spray, wind and confetti
  floats = [],
  flakes = null,
  sign = null, // the timing board that pops up at a split
  shake = 0,
  struck = [], // each gate as it was passed: { how, side, at }
  clock = 0

export function resetEffects() {
  bits = []
  floats = []
  struck = []
  sign = null
  shake = 0
  tracked = null
}
// Is there anything here that still has to move?
export const lively = () => bits.length > 0 || floats.length > 0 || !!sign || shake > 0

export function floatText(x, y, text, color = '#ffffff', life = 1.4) {
  // Two things at once: the older words move up out of the way.
  let top = y
  for (const f of [...floats].sort((a, b) => b.y - a.y))
    if (Math.abs(f.x - x) < 60 && f.y > top - 10 && f.y < top + 10) top = f.y = top - 10
  floats.push({ x, y, text, color, life })
}
export function burst(x, y, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    bits.push({ x, y, vx: Math.cos(a) * (18 + (i % 3) * 12), vy: Math.sin(a) * 14 - 16, life: 0.45 + (i % 4) * 0.12, size: 1 + (i % 3), fall: 50 })
  }
}
export function jolt(n = 3) {
  shake = n
}
// A gate went by: 'clean', 'brushed' (and which pole) or 'missed'.
export function passGate(i, how, side = 0) {
  struck[i] = { how, side, at: clock }
}
// The timing board at split i: the time, and how that compares.
export function showSign(course, i, time, gap, right) {
  sign = { y: course.splits[i], x: right ? 52 : AW - 52, name: 'SPLIT ' + (i + 1), time, gap, life: 2.6 }
}
export function confetti() {
  for (let i = 0; i < 90; i++) bits.push({ x: Math.random() * AW, y: AH - 90 - Math.random() * 60, vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 50, life: 1.6 + Math.random() * 1.4, size: 2, fall: 55, color: COATS[i % COATS.length] })
}

export function updateEffects(dt, view) {
  clock = view.now
  flakes ??= Array.from({ length: 30 }, (_, i) => ({ x: h3(i, 1) * AW, y: h3(i, 2) * AH, v: 7 + h3(i, 3) * 9, w: h3(i, 4) * 6 }))
  if (!view.reduced)
    for (const f of flakes) {
      f.y += f.v * dt
      f.x += Math.sin(view.now + f.w) * dt * 4
      if (f.y > AH) {
        f.y = -2
        f.x = Math.random() * AW
      }
    }
  const run = view.run
  if (view.moving && !view.reduced && !run.down && !run.done && !run.air) kickUp(dt, view, run)
  for (const p of bits) {
    p.life -= dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += (p.fall ?? 40) * dt
  }
  bits = bits.filter((p) => p.life > 0).slice(-240)
  for (const f of floats) {
    f.life -= dt
    if (!view.reduced) f.y -= dt * 9
  }
  floats = floats.filter((f) => f.life > 0)
  shake = view.reduced ? 0 : Math.max(0, shake - dt * 10)
  if (sign && (sign.life -= dt) <= 0) sign = null
}

// Snow off the edges, by how hard they bite and how fast they go: a line of it in
// a carve, a fan in a skid, a plume off each ski in a plough, clouds in powder.
function kickUp(dt, view, run) {
  const { hx, hy, s } = run
  const snow = surfaceAt(view.course, run.x, run.y)
  const outside = run.lean >= 0 ? -1 : 1
  const px = -hy,
    py = hx
  const plough = run.stance === BRAKE && s > 0.5
  const skid = !plough && run.skid > 0.3
  const some = (rate, fn) => {
    const want = rate * dt
    for (let n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0); n > 0; n--) fn()
  }
  const throwSnow = (side, hard, size, on = 0.35) => {
    const v = hard * (0.6 + Math.random() * 0.8)
    const back = Math.random() * 5
    bits.push({
      x: run.x + px * side * 3 - hx * back,
      y: run.y + py * side * 3 - hy * back,
      vx: px * side * v + hx * s * 30 * on,
      vy: py * side * v + hy * s * 30 * on - 14,
      life: 0.3 + Math.random() * 0.35,
      size,
      color: snow === 'ice' ? '#dffaff' : undefined,
    })
  }
  const bite = Math.abs(run.lean) * s
  if (skid) some(70 + s * 90, () => throwSnow(outside, 14 + s * 18, 1 + Math.floor(Math.random() * 3), 0.6))
  else if (plough) some(50 + s * 60, () => throwSnow(Math.random() < 0.5 ? -1 : 1, 14 + s * 9, 1 + Math.floor(Math.random() * 3), 0.8))
  else if (s > 0.7) some(bite * 900, () => throwSnow(outside, 10 + s * 11, 1 + Math.floor(Math.random() * 2)))
  if (snow === 'powder') some(40 + s * 40, () => throwSnow(Math.random() < 0.5 ? -1 : 1, 10 + s * 9, 2 + Math.floor(Math.random() * 2)))
  // The wind goes by in streaks once you're really moving, and more in a tuck.
  const rush = s - (run.stance === TUCK ? 0.8 : 1.6)
  if (rush > 0)
    some(12 + rush * 30, () => {
      const off = (4 + Math.random() * 9) * (Math.random() < 0.5 ? -1 : 1)
      bits.push({ x: run.x + px * off + hx * 8, y: run.y - 4 + py * off + hy * 8, vx: -hx * 26, vy: -hy * 26, life: 0.24, wind: [hx * (3 + s * 3), hy * (3 + s * 3)], fall: 0 })
    })
}

// ---------- tracks ----------

let tracks = null,
  tracked = null, // the run they belong to
  trackN = 0
// Cut into the snow as the skier goes: two thin lines in a carve, a scrape where
// they skidded, a trench in powder and scratches on ice.
function stampTracks(course, run, upTo) {
  if (!tracks) tracks = makeCanvas(AW, AH)
  const g = ctx2d(tracks)
  if (tracked !== run || upTo < trackN) {
    g.clearRect(0, 0, AW, AH)
    tracked = run
    trackN = 0
  }
  for (; trackN < upTo; trackN++) {
    const [x, y, hx, hy, flag] = run.trail[trackN]
    if (flag === 3) continue // in the air
    const px = -hy,
      py = hx
    const last = run.trail[trackN - 1]
    if (flag === 2) {
      if (last?.[4] === 2) continue
      // Where they went down: a churned-up hole.
      for (let k = 0; k < 26; k++) R(g, Math.round(x - 7 + h3(k, 1) * 14), Math.round(y - 2 + h3(k, 2) * 6), 2, 1, k % 3 ? SNOW[5] : SNOW[0])
      continue
    }
    const snow = surfaceAt(course, x, y)
    const steps = last ? Math.max(1, Math.round(Math.hypot(x - last[0], y - last[1]))) : 1
    for (let i = 1; i <= steps; i++) {
      const tx = last ? last[0] + ((x - last[0]) * i) / steps : x,
        ty = last ? last[1] + ((y - last[1]) * i) / steps : y
      if (flag === 1) for (let k = -3; k <= 3; k++) if ((trackN + k) % 3) R(g, Math.round(tx + px * k), Math.round(ty + py * k), 1, 1, snow === 'ice' ? 'rgba(255, 255, 255, 0.5)' : 'rgba(118, 145, 200, 0.4)')
      for (const side of [-1, 1]) {
        const ex = Math.round(tx + px * 1.7 * side),
          ey = Math.round(ty + py * 1.7 * side)
        if (snow === 'powder') R(g, ex, ey, 2, 2, SNOW[5])
        R(g, ex, ey, 1, 1, snow === 'ice' ? '#ffffff' : SNOW[6])
      }
    }
  }
}

// Once a run's over, its line is drawn over the tracks to show where time went:
// thick and red where it was losing to the run it's measured against, green where
// it was gaining. `marks` has a -1, 0 or 1 for each tick (see pace.js).
let lined = null,
  lineArt = null
function traceLine(run, marks) {
  if (lined === marks) return lineArt
  lined = marks
  lineArt = makeCanvas(AW, AH)
  const g = ctx2d(lineArt)
  const pass = (fn) =>
    run.trail.forEach((p, i) => {
      const from = run.trail[i - 1] || p
      const n = Math.max(1, Math.round(Math.max(Math.abs(p[0] - from[0]), Math.abs(p[1] - from[1]))))
      for (let k = 1; k <= n; k++) fn(Math.round(from[0] + ((p[0] - from[0]) * k) / n), Math.round(from[1] + ((p[1] - from[1]) * k) / n), marks[i] || 0)
    })
  pass((x, y, m) => (m > 0 ? R(g, x - 2, y - 2, 5, 5, '#ffffff') : R(g, x - 1, y - 1, 4, 4, '#ffffff')))
  pass((x, y, m) => (m > 0 ? R(g, x - 1, y - 1, 3, 3, '#e0322f') : R(g, x, y, 2, 2, m < 0 ? '#0f9d63' : '#3a5fc4')))
  for (const ev of run.events) if (ev.type === 'crash') cross(g, Math.round(ev.x), Math.round(ev.y))
  return lineArt
}
function cross(g, x, y, color = '#e0322f') {
  for (let d = -3; d <= 3; d++) for (const k of [d, -d]) R(g, x + d - 1, y + k - 1, 3, 3, '#ffffff')
  for (let d = -3; d <= 3; d++) for (const k of [d, -d]) R(g, x + d, y + k, 1, 1, color)
  for (let d = -2; d <= 2; d++) for (const k of [d, -d]) R(g, x + d + 1, y + k, 1, 1, color)
}

// ---------- words ----------

// Seven-pixel letters with an outline, for whatever has to be read at speed.
const words = new Map()
function bigImage(text, color, outline) {
  const key = text + color + outline
  if (words.has(key)) return words.get(key)
  const rows = [...text].map((ch) => BIG[ch] || BIG['?'])
  const c = makeCanvas(rows.reduce((n, r) => n + r[0].length + 1, 1), 9)
  const g = ctx2d(c)
  const dots = []
  let x = 1
  for (const r of rows) {
    r.forEach((row, y) => [...row].forEach((on, i) => on === '#' && dots.push([x + i, y + 1])))
    x += r[0].length + 1
  }
  if (outline) for (const [a, b] of dots) R(g, a - 1, b - 1, 3, 3, outline)
  for (const [a, b] of dots) R(g, a, b, 1, 1, color)
  if (words.size > 200) words.clear()
  words.set(key, c)
  return c
}
export function bigText(g, text, x, y, color, { outline = null, scale = 1, center = true } = {}) {
  const img = bigImage(String(text), color, outline)
  const w = img.width * scale
  const left = Math.max(1, Math.min(AW - w - 1, Math.round(center ? x - w / 2 : x)))
  g.drawImage(img, left, Math.round(y) - scale, w, img.height * scale)
}

// ---------- the frame ----------

let stage = null // what belongs to this course: { course, over, people, lift }
function setting(course) {
  if (stage?.course !== course) stage = { course, over: paintOver(course), people: watchers(course), lift: liftX(course) }
  return stage
}

export function draw(g, view) {
  const { course, ground, run, now, at = run } = view
  const set = setting(course)
  g.globalAlpha = 1
  const knock = shake > 0 ? Math.ceil(shake) : 0
  if (knock) g.setTransform(1, 0, 0, 1, Math.floor(now * 40) % 2 ? knock : -knock, Math.floor(now * 23) % 2 ? 1 : -1)
  g.drawImage(ground, 0, 0)
  stampTracks(course, run, Math.max(0, run.trail.length - (view.moving ? 1 : 0)))
  g.drawImage(tracks, 0, 0)
  if (view.marks) g.drawImage(traceLine(run, view.marks), 0, 0)

  // Ice glints twinkle.
  course.ice.forEach((e, i) => {
    const t = view.reduced ? 0.05 : (now * 0.8 + i * 0.37) % 1
    if (t >= 0.25) return
    const x = Math.round(e.x - e.rx / 2 + h3(i, view.reduced ? 0 : Math.floor(now * 0.8)) * e.rx),
      y = Math.round(e.y - e.ry / 3),
      a = t < 0.12 ? 1 : 2
    R(g, x, y - a, 1, a * 2 + 1, '#ffffff')
    R(g, x - a, y, a * 2 + 1, 1, '#ffffff')
  })
  course.gates.forEach((gt, i) => gateMark(g, gt, run.gates[i], view))

  // Everything that stands up, far to near.
  const items = []
  for (const t of course.trees) items.push([t.y, () => stand(g, pine(t.look), t.x, t.y)])
  for (const t of course.rocks) items.push([t.y, () => stand(g, cached('rock' + t.r, () => rock(t.r)), t.x, t.y)])
  course.gates.forEach((gt, i) => items.push([gt.y, () => drawGate(g, gt, run.gates[i], i, view)]))
  // People on their feet as you come past, and for a while after the finish.
  for (const p of set.people) {
    const hop = !view.done ? view.moving && Math.abs(p.y - run.y) < 34 : view.cheering
    const up = hop && (view.reduced || Math.floor(now * 7 + p.k) % 2 === 0)
    items.push([p.y, () => g.drawImage(person(p.k, up), p.x - 3, p.y - 8 - (up ? 1 : 0))])
  }
  for (const x of [Math.round(leftAt(course, FINISH)) - 2, Math.round(rightAt(course, FINISH)) + 2])
    items.push([FINISH, () => g.drawImage(cached('tower', tower), x - 3, FINISH - 19)])
  if (view.ghost)
    items.push([
      view.ghost.y - 0.1,
      () => {
        g.globalAlpha = 0.55
        drawSkier(g, view.ghost, '#8ea2ff', now, { still: view.reduced })
        g.globalAlpha = 0.85
        // At the start they're in the doorway, right under the sign.
        if (view.ghost.y > 34) drawText(g, view.ghost.name, view.ghost.x, view.ghost.y - 19, '#3f56c4', { outline: '#ffffff', center: true })
        g.globalAlpha = 1
      },
    ])
  items.push([at.y, () => drawSkier(g, at, course.jacket, now, { doing: view.doing, still: view.reduced })])
  items.sort((a, b) => a[0] - b[0])
  for (const [, paint] of items) paint()

  lift(g, set, view)
  crowd(g, view)
  if (view.lamps != null) lamps(g, course, view.lamps)

  for (const p of bits) {
    g.globalAlpha = Math.min(1, p.life * (p.wind ? 5 : 4))
    if (p.wind) streak(g, p)
    else if (p.color) R(g, Math.round(p.x), Math.round(p.y), p.size, 1 + (p.size > 1 && Math.floor(p.life * 8) % 2), p.color)
    else {
      const x = Math.round(p.x),
        y = Math.round(p.y)
      // White on white needs a shadow to be seen by.
      R(g, x, y + 1, p.size, p.size, SNOW[p.size > 1 ? 5 : 6])
      R(g, x, y, p.size, Math.max(1, p.size - (p.size > 2 ? 1 : 0)), '#ffffff')
    }
  }
  g.globalAlpha = 1
  if (!view.reduced) for (const f of flakes) R(g, Math.round(f.x), Math.round(f.y), 1, 1, '#ffffff')

  over(g, view, at)
  for (const f of floats) {
    g.globalAlpha = Math.min(1, f.life * 3)
    bigText(g, f.text, f.x, f.y, f.color, { outline: INKED })
  }
  g.globalAlpha = 1
  if (sign) timingBoard(g)
  if (knock) g.setTransform(1, 0, 0, 1, 0, 0)
  if (view.label) banner(g, view.label)
  if (view.countdown) countdown(g, course, view.countdown)
}

const stand = (g, sprite, x, y) => g.drawImage(sprite, x - sprite.foot[0], y - sprite.foot[1])

function streak(g, p) {
  const [dx, dy] = p.wind
  const n = Math.max(1, Math.round(Math.hypot(dx, dy)))
  for (let i = 0; i < n; i++) R(g, Math.round(p.x - (dx * i) / n), Math.round(p.y - (dy * i) / n), 1, 1, i < n / 2 ? '#ffffff' : '#7f9fdc')
}

// A gate: two poles with their panels flapping. Knock one and it springs back.
function drawGate(g, gt, state, i, view) {
  const hit = struck[i]
  const since = hit ? view.now - hit.at : 9
  const flap = view.reduced ? 0 : Math.floor(view.now * 6 + i * 1.7) % 3
  for (const [x, side] of [[gt.x1, -1], [gt.x2, 1]]) {
    const p = gatePole(gt.color, state, flap, side)
    const bend = hit?.how === 'brushed' && hit.side === side && since < 0.9 && !view.reduced ? Math.cos(since * 22) * 7 * (1 - since / 0.9) * side : 0
    if (Math.abs(bend) < 0.5) g.drawImage(p, x - 6, gt.y - 13)
    else for (let r = 0; r < 14; r++) g.drawImage(p, 0, r, 13, 1, x - 6 + Math.round((bend * (13 - r)) / 13), gt.y - 13 + r, 13, 1)
  }
}

// What's marked on the snow of each gate: its number until you reach it, then a
// green tick or a red cross and the ten seconds it cost.
const TICK = ['.......#', '......##', '#....##.', '##..##..', '.####...', '..##....']
export function gateMark(g, gt, state, view) {
  if (!state) return
  const x = Math.round(gt.x),
    y = gt.y + 3
  const lit = state === 'ok' ? '#0f9d63' : '#e0322f'
  for (let k = gt.x1 + 1; k < gt.x2; k++) R(g, k, gt.y, 1, 1, lit)
  if (state === 'ok') {
    TICK.forEach((row, r) => [...row].forEach((on, c) => on === '#' && R(g, x - 5 + c, y - 1 + r, 3, 3, '#ffffff')))
    TICK.forEach((row, r) => [...row].forEach((on, c) => on === '#' && R(g, x - 4 + c, y + r, 1, 1, lit)))
  } else bigText(g, '+10', x, y, '#ffffff', { outline: lit })
}

// Overhead: the lift's cables and towers, with chairs going up full and down empty.
function lift(g, set, view) {
  g.drawImage(set.over, 0, 0)
  const t = view.reduced ? 0 : view.now * 9
  for (let k = 0; k < 13; k++) {
    const up = mod(k * 26 - t, AH + 26) - 10,
      down = mod(k * 26 + t + 13, AH + 26) - 10
    const full = h3(k, 5) < 0.7
    g.drawImage(cached('chair' + (k % 5) + full, () => chair(full, COATS[k % 5])), set.lift.x - 4, Math.round(up))
    g.drawImage(cached('chair', () => chair(false, '')), set.lift.x, Math.round(down))
  }
}

// The crowd along the bottom, backs to us. They bounce as you come in.
function crowd(g, view) {
  const wild = view.cheering || (view.moving && view.run.y > FINISH - 60)
  for (let k = 0; k * 6 < AW + 4; k++) {
    const x = k * 6 + Math.floor(h3(k, 7) * 3) - 2
    const up = wild && (view.reduced ? k % 2 === 0 : Math.floor(view.now * 8 + h3(k, 8) * 5) % 2 === 0)
    g.drawImage(person(k + Math.floor(h3(k, 9) * 20), up && k % 3 !== 0, true), x, AH - 5 - (up ? 2 : 0) + Math.floor(h3(k, 6) * 2))
  }
}

// The three lamps on the start house, lit one by one and then all green.
function lamps(g, course, n) {
  for (let k = 0; k < 3; k++) {
    const x = course.start[0] - 7 + k * 6
    R(g, x - 1, 0, 5, 5, INKED)
    R(g, x, 1, 3, 3, n > 3 ? '#3ce08f' : k < n ? '#ff4a5c' : '#4a4460')
    if (k < n || n > 3) R(g, x, 1, 1, 1, '#ffffff')
  }
}

// ---------- drawn on top ----------

function over(g, view, at) {
  const { course, run, now } = view
  if (!view.planning && !view.live) return
  const next = run.gates.findIndex((s) => s == null)
  course.gates.forEach((gt, i) => {
    if (run.gates[i] == null) bigText(g, String(i + 1), gt.x + 0.5, gt.y + 3, i === next ? '#1b2240' : '#6f86bd', { outline: '#ffffff' })
  })
  if (next >= 0) {
    // Chevrons dropping through the next gate.
    const gt = course.gates[next]
    const bob = view.reduced ? 1 : Math.floor(now * 5) % 3
    for (let k = 0; k < 2; k++)
      for (let d = -3; d <= 3; d++) R(g, gt.x + d, gt.y - 13 + k * 4 + bob + (3 - Math.abs(d)), 1, 2, k ? '#1b2240' : '#5f74ac')
  }
  if (view.path?.length) steering(g, view, at)
  if (view.planning) {
    // Here you are.
    const r = 9 + (view.reduced ? 0 : Math.round(Math.sin(now * 5)))
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = Math.round(run.x + sx * r),
        y = Math.round(run.y - 2 + sy * r)
      R(g, sx < 0 ? x : x - 3, y, 4, 1, '#ff6a1f')
      R(g, x, sy < 0 ? y : y - 3, 1, 4, '#ff6a1f')
    }
  }
}

// Where the skis will take you in the next half second if you change nothing: on
// ice or in a tuck you can see the turn coming out wide. A cross means a fall.
function steering(g, view, at) {
  const { path, fall, run } = view
  const show = []
  for (const p of path) if (Math.hypot(p[0] - (show.length ? show[show.length - 1][0] : at.x), p[1] - (show.length ? show[show.length - 1][1] : at.y)) > (show.length ? 5 : 7)) show.push(p)
  for (const [x, y] of show) {
    R(g, Math.round(x) - 1, Math.round(y) - 1, 3, 3, '#ffffff')
    R(g, Math.round(x) - 1, Math.round(y) - 1, 2, 2, fall ? '#e0322f' : '#ff6a1f')
  }
  if (fall) return cross(g, Math.round(fall[0]), Math.round(fall[1]))
  // The way you've asked them to point, until they get round to it.
  const [wx, wy] = HEADINGS[view.want ?? run.want]
  if (wx * run.hx + wy * run.hy > 0.995) return
  const x = Math.round(at.x + wx * 18),
    y = Math.round(at.y + wy * 18)
  R(g, x - 2, y - 2, 5, 5, INKED)
  R(g, x - 1, y - 1, 3, 3, '#ffd25c')
}

function timingBoard(g) {
  const lines = sign.gap == null ? 1 : 2
  const w = 64,
    h = 12 + lines * 10
  const x = Math.round(sign.x - w / 2),
    y = Math.max(2, sign.y - h - 3)
  R(g, x - 1, y - 1, w + 2, h + 2, '#ffffff')
  R(g, x, y, w, h, INKED)
  R(g, x + 1, y + 1, w - 2, h - 2, '#1e2a56')
  drawText(g, sign.name, sign.x, y + 3, '#9fd0ff', { center: true })
  bigText(g, sign.time, sign.x, y + 10, '#ffffff')
  if (sign.gap != null) bigText(g, sign.gap.text, sign.x, y + 20, sign.gap.ahead ? '#5cf0b0' : '#ff9aa4')
}

function banner(g, label) {
  if (label.big) {
    // The time, as large as it goes, as you cross the line.
    bigText(g, label.text, AW / 2, 118, label.color || '#ffffff', { outline: INKED, scale: 4 })
    if (label.sub) bigText(g, label.sub, AW / 2, 154, label.subColor || '#ffffff', { outline: INKED })
    return
  }
  const w = bigImage(label.text, label.color || '#ffffff', null).width + 10
  const x = Math.round(AW / 2 - w / 2)
  R(g, x - 1, 27, w + 2, 15, '#ffffff')
  R(g, x, 28, w, 13, INKED)
  R(g, x + 1, 29, w - 2, 11, label.bg || '#2c3a73')
  bigText(g, label.text, AW / 2, 31, label.color || '#ffffff')
}

// Beside the start house, where you're already looking.
function countdown(g, course, text) {
  const sx = course.start[0]
  const img = textImage(text, text === 'GO!' ? '#17a865' : '#1b2240', '#ffffff')
  const s = 4
  g.drawImage(img, Math.round(sx + (sx < AW / 2 ? 40 : -40) - (img.width * s) / 2), 2, img.width * s, img.height * s)
}

export { AW, AH, PAL }
