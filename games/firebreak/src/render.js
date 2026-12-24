// Draws one frame of the valley. What rarely changes (the ground, the burn
// scar, trenches, trees, cabins) is kept painted on one canvas and patched a
// cell at a time as the fire and the crew change it. Over that go the fire's
// light, the flames, smoke and sparks, and the planning overlays on top.
// The flames are redrawn ten times a second, however often the rest is.
import { COLS, ROWS, N, BRUSH, FOREST, CABIN, WATER, DIRS, BURNS, idx } from './land.js'
import { FUEL } from './fire.js'
import { DROP_T, SPLASH } from './crew.js'
import { T, AW, AH, R, h3, makeCanvas, ctx2d, clamp, dither, drawText } from './pixel.js'
import { PAL, SNAGS, CABIN_W, WINDOW, paintGround, paintBurnt, burnMask, pine, snag, cabin, flame, coals, wetTile, dugTile, puff, crewMan, plane, sign, windArrow } from './paint.js'

// ---------- the valley as it stands ----------

// How a cell looks: green, alight long enough to have charred the ground under
// it, burnt, or dug.
const GREEN = 0,
  CHARRED = 1,
  BURNT = 2,
  DUG = 3
const looks = new Uint8Array(N)

export function makeScene(valley) {
  const ground = paintGround(valley)
  const water = [],
    cabins = valley.cabins.slice()
  for (let i = 0; i < N; i++) if (valley.land[i] === WATER) water.push(i)
  return {
    valley,
    ground,
    burnt: paintBurnt(valley, ground),
    floor: makeCanvas(AW, AH), // the ground with its scars and trenches
    base: makeCanvas(AW, AH), // and with what stands on it
    look: null,
    water,
    cabins,
  }
}

// Where each cell is at time t: 0 untouched, 1 burning, 2 burnt; how far
// through its burn it is, or how long ago it went out.
const state = new Uint8Array(N)
const along = new Float32Array(N)
function readFire(fire, t) {
  const { land } = fire.valley
  for (let i = 0; i < N; i++) {
    const a = fire.start[i],
      b = fire.out[i]
    if (a < 0 || a > t) {
      state[i] = 0
      looks[i] = fire.dug[i] ? DUG : GREEN
    } else if (b >= 0 && b <= t) {
      state[i] = 2
      along[i] = t - b
      looks[i] = BURNT
    } else {
      state[i] = 1
      along[i] = (t - a) / FUEL[land[i]].D
      looks[i] = along[i] > 0.55 ? BURNT : along[i] > 0.3 ? CHARRED : GREEN
    }
  }
}

// What stands on a cell: its picture, and where that goes from the cell's corner.
const at = { img: null, dx: 0, dy: 0 }
function standing(land, i, look) {
  const k = land[i]
  if (k === FOREST && look !== DUG) {
    at.dx = Math.round((h3(i, 0, 540) - 0.5) * 2)
    at.dy = -Math.floor(h3(i, 0, 544) * 3)
    if (look === BURNT) at.img = snag(Math.floor(h3(i, 0, 541) * SNAGS))
    else {
      const tone = h3(i, 0, 542)
      at.img = pine(tone < 0.3 ? 1 : tone > 0.86 ? 2 : 0, Math.floor(h3(i, 0, 543) * 3), look)
      at.dx -= 1
      at.dy -= 4
    }
    if (look === BURNT) at.dy -= 2
    return at
  }
  if (k === CABIN) {
    at.img = cabin(look === BURNT)
    at.dx = (T - CABIN_W) / 2
    at.dy = -5
    return at
  }
  return null
}

const patch = makeCanvas(12, 12)
const pg = ctx2d(patch)
function scorch(scene, i) {
  const X = (i % COLS) * T - 2,
    Y = ((i / COLS) | 0) * T - 2
  pg.globalCompositeOperation = 'copy'
  pg.drawImage(burnMask(Math.floor(h3(i, 0, 510) * 4)), 0, 0)
  pg.globalCompositeOperation = 'source-in'
  pg.drawImage(scene.burnt, -X, -Y)
  ctx2d(scene.floor).drawImage(patch, X, Y)
}
function trench(scene, i) {
  const x = i % COLS,
    y = (i / COLS) | 0
  const open = (xx, yy) => xx < 0 || yy < 0 || xx >= COLS || yy >= ROWS || scene.look[idx(xx, yy)] !== DUG
  const edges = (open(x, y - 1) ? 1 : 0) | (open(x + 1, y) ? 2 : 0) | (open(x, y + 1) ? 4 : 0) | (open(x - 1, y) ? 8 : 0)
  ctx2d(scene.floor).drawImage(dugTile(Math.floor(h3(i, 0, 530) * 3), edges), x * T, y * T)
}

const near = (i, r, fn) => {
  const x = i % COLS,
    y = (i / COLS) | 0
  for (let yy = Math.max(0, y - r); yy <= Math.min(ROWS - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(COLS - 1, x + r); xx++) fn(idx(xx, yy))
}
function stand(g, scene, i) {
  const X = (i % COLS) * T,
    Y = ((i / COLS) | 0) * T
  const p = standing(scene.valley.land, i, scene.look[i])
  if (!p) return
  g.drawImage(p.img, X + p.dx, Y + p.dy)
  if (scene.valley.land[i] === CABIN && scene.look[i] !== BURNT) {
    const [x, y, w, h] = WINDOW
    R(g, X + p.dx + x, Y + p.dy + y, w, h, '#ffd36b')
    R(g, X + p.dx + x, Y + p.dy + y, 1, 1, '#fff8d0')
  }
}

// Bring the painted valley up to date with the fire. Only the cells that have
// changed are touched, unless time has gone back (a retry, or a replay).
function sync(scene) {
  const { land } = scene.valley
  const old = scene.look
  const changed = []
  let anew = !old
  if (old) for (let i = 0; i < N; i++) if (looks[i] !== old[i]) (changed.push(i), looks[i] > old[i] && old[i] !== DUG) || (anew = true)
  if (!anew && !changed.length) return
  const floor = ctx2d(scene.floor),
    base = ctx2d(scene.base)
  if (anew || changed.length > 60) {
    scene.look = looks.slice()
    floor.drawImage(scene.ground, 0, 0)
    for (let i = 0; i < N; i++) if ((looks[i] === CHARRED || looks[i] === BURNT) && BURNS[land[i]]) scorch(scene, i)
    for (let i = 0; i < N; i++) if (looks[i] === DUG) trench(scene, i)
    base.drawImage(scene.floor, 0, 0)
    for (let i = 0; i < N; i++) stand(base, scene, i)
    return
  }
  const before = scene.look.slice()
  scene.look.set(looks)
  for (const i of changed) {
    if (looks[i] !== DUG && before[i] === GREEN) scorch(scene, i)
    near(i, 1, (n) => looks[n] === DUG && trench(scene, n))
  }
  for (const i of changed) {
    const x = Math.max(0, (i % COLS) * T - T),
      y = Math.max(0, ((i / COLS) | 0) * T - T)
    base.save()
    base.beginPath()
    base.rect(x, y, T * 3, T * 3)
    base.clip()
    base.drawImage(scene.floor, 0, 0)
    near(i, 2, (n) => stand(base, scene, n))
    base.restore()
  }
}

// ---------- flames, and the light they throw ----------

const flames = makeCanvas(AW, AH)
const fg = ctx2d(flames)
const lamp = makeCanvas(AW, AH)
const lg = ctx2d(lamp)
const lampData = lg.createImageData(AW, AH)
const lampPx = new Uint32Array(lampData.data.buffer)
// Six steps of firelight, from none to full, as the bytes of an ImageData.
const LIGHT = Uint32Array.from([0, 24, 46, 70, 94, 118], (a) => ((a << 24) | (30 << 16) | (118 << 8) | 255) >>> 0)
const BRIGHT = [0.5, 0.6, 1, 1.5]
const stageOf = (f) => (f < 0.1 ? 0 : f < 0.55 ? 1 : 2)
let beat = -1,
  lit = false

function burn(view) {
  const { land } = view.valley
  const frame = Math.floor(view.now * (view.calm ? 2 : 10))
  if (frame === beat) return
  beat = frame
  fg.clearRect(0, 0, AW, AH)
  lit = false
  const [wx] = DIRS[view.wind.dir]
  const lean = wx * (view.wind.strength > 2 ? 2 : 1)
  for (let y = 0; y < ROWS; y++) {
    let any = false
    for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x
      if (state[i] !== 1) continue
      any = true
      const img = flame(land[i] === FOREST ? 2 : land[i] === CABIN ? 3 : land[i] === BRUSH ? 1 : 0, stageOf(along[i]), (frame + Math.floor(h3(i, 0, 550) * 8)) & 7, lean)
      fg.drawImage(img, x * T + 4 - (img.width >> 1) + Math.round((h3(i, 0, 551) - 0.5) * 3), y * T + T - img.height - Math.floor(h3(i, 0, 552) * 3))
    }
    if (!any) continue
    lit = true
    if (y === ROWS - 1) continue
    // What stands in the row in front hides the feet of the flames.
    fg.globalCompositeOperation = 'destination-out'
    for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x
      if (state[i] !== 1 && state[i - 1] !== 1 && state[i + 1] !== 1) continue
      const p = standing(land, i + COLS, looks[i + COLS])
      if (p) fg.drawImage(p.img, x * T + p.dx, (y + 1) * T + p.dy)
    }
    fg.globalCompositeOperation = 'source-over'
  }
  if (lit) shine(land, 0.94 + 0.06 * Math.sin(frame * 1.9) * Math.cos(frame * 0.7))
}

// The fire's light on the ground: how much each cell gets, spread out, then
// laid down in dithered steps. One pattern for the whole map, so the light of
// many flames adds up smoothly.
const heat = new Float32Array(N),
  spread = new Float32Array(N)
function shine(land, flicker) {
  heat.fill(0)
  let x0 = COLS,
    x1 = 0,
    y0 = ROWS,
    y1 = 0
  for (let i = 0; i < N; i++) {
    if (state[i] !== 1) continue
    const x = i % COLS,
      y = (i / COLS) | 0
    heat[i] = BRIGHT[land[i]] * (stageOf(along[i]) === 1 ? 1 : 0.6)
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  for (const by of [1, COLS, 1, COLS]) {
    for (let i = 0; i < N; i++) spread[i] = ((heat[i - 2 * by] || 0) + 2 * (heat[i - by] || 0) + 3 * heat[i] + 2 * (heat[i + by] || 0) + (heat[i + 2 * by] || 0)) / 9
    heat.set(spread)
  }
  lampPx.fill(0)
  const top = Math.max(0, (y0 - 4) * T),
    foot = Math.min(AH, (y1 + 5) * T),
    left = Math.max(0, (x0 - 4) * T),
    right = Math.min(AW, (x1 + 5) * T)
  for (let py = top; py < foot; py++) {
    const v = clamp((py - 3.5) / T, 0, ROWS - 1.01),
      r = v | 0,
      fy = v - r
    for (let px = left; px < right; px++) {
      const u = clamp((px - 3.5) / T, 0, COLS - 1.01),
        c = u | 0,
        fx = u - c,
        i = r * COLS + c
      const L = (heat[i] * (1 - fx) + heat[i + 1] * fx) * (1 - fy) + (heat[i + COLS] * (1 - fx) + heat[i + COLS + 1] * fx) * fy
      const n = Math.min(5, Math.floor(L * 8.5 * flicker + dither(px, py)))
      if (n > 0) lampPx[py * AW + px] = LIGHT[n]
    }
  }
  lg.putImageData(lampData, 0, 0)
}

// ---------- things in the air ----------

let smoke = [],
  sparks = [],
  drops = [],
  planes = [],
  streaks = [],
  gale = []
const rnd = (a, b) => a + Math.random() * (b - a)

export function resetEffects() {
  smoke = []
  sparks = []
  drops = []
  planes = []
  gale = []
  crewPos.x = null
  beat = -1
}

// A squall across the whole map, for the moment the wind turns.
export function squall() {
  for (let k = 0; k < 44; k++) gale.push({ x: rnd(-20, AW + 20), y: rnd(-20, AH + 20), age: -rnd(0, 0.7), life: rnd(0.5, 0.9), len: rnd(12, 26) })
}

// Water hits the ground on cell c: spray, foam, and steam off every flame it put out.
export function splashDown(c, doused, calm) {
  const X = (c % COLS) * T + 4,
    Y = ((c / COLS) | 0) * T + 4
  for (let k = 0; k < (calm ? 10 : 46); k++) {
    const a = rnd(0, Math.PI * 2),
      v = rnd(12, 52)
    drops.push({ x: X + rnd(-6, 6), y: Y + rnd(-5, 5), z: rnd(0, 6), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, vz: rnd(20, 62), big: Math.random() < 0.3 })
  }
  for (const i of doused)
    for (let k = 0; k < 4; k++)
      smoke.push({ x: (i % COLS) * T + rnd(0, 8), y: ((i / COLS) | 0) * T + rnd(0, 6), age: -rnd(0, k * 0.5), life: rnd(1.2, 2.4), r: 2, grow: rnd(1.5, 3), rise: rnd(9, 16), tone: 3, thick: 0.7 })
}

// Golden sparks over the cabins that made it, for a best score.
export function cheer(cabins) {
  for (const c of cabins)
    for (let k = 0; k < 16; k++) sparks.push({ x: (c % COLS) * T + rnd(-2, 10), y: ((c / COLS) | 0) * T - 2, vx: rnd(-14, 14), vy: rnd(-34, -12), age: -rnd(0, 1.6), life: rnd(0.8, 1.6), gold: true })
}

// Particles move on real time, not simulation ticks.
export function updateEffects(dt, view) {
  const { wind, calm, valley } = view
  const [wx, wy] = DIRS[wind.dir]
  const wl = Math.hypot(wx, wy)
  const speed = 5 + wind.strength * 6
  const vx = (wx / wl) * speed,
    vy = (wy / wl) * speed
  const burning = view.burningNow || []
  if (burning.length) {
    // Pines and cabins smoke the most.
    const share = Math.min(1, 46 / burning.length) * dt * (view.playing ? 1 : 0.5) * (calm ? 0.3 : 1)
    for (const c of burning) {
      const k = valley.land[c]
      const rate = k === CABIN ? 5 : k === FOREST ? 0.8 : 0.45
      if (smoke.length < 170 && Math.random() < rate * share)
        smoke.push({ x: (c % COLS) * T + rnd(1, 7), y: ((c / COLS) | 0) * T - (k === FOREST || k === CABIN ? 5 : 1), age: 0, life: rnd(1.6, 3.2), r: 2, grow: rnd(0.9, 2), rise: rnd(6, 11), tone: k === CABIN ? 0 : k === FOREST ? 1 : 2, thick: k === CABIN ? 0.8 : 0.5 })
      if (calm || sparks.length > 90 || (k !== FOREST && k !== CABIN)) continue
      // Sparks go up and die over the flames, except in a strong wind, which
      // carries them as far as the embers that can jump a one-cell break.
      if (Math.random() < share * 0.8) {
        const far = wind.strength >= 3 && Math.random() < 0.6
        sparks.push({ x: (c % COLS) * T + rnd(1, 7), y: ((c / COLS) | 0) * T - rnd(2, 8), vx: far ? (wx / wl) * 34 : vx * 0.5, vy: far ? (wy / wl) * 34 - 4 : vy * 0.5 - rnd(8, 16), age: 0, life: far ? rnd(0.4, 0.62) : rnd(0.5, 1.1) })
      }
    }
  }
  for (const p of smoke) {
    p.age += dt
    if (p.age < 0) continue
    p.x += vx * dt
    p.y += vy * dt * 0.9 - p.rise * dt
    p.r = Math.min(7, p.r + p.grow * dt)
  }
  for (const e of sparks) {
    e.age += dt
    if (e.age < 0) continue
    e.x += e.vx * dt + Math.sin(e.age * 9 + e.life * 7) * 6 * dt
    e.y += e.vy * dt
    if (e.gold) e.vy += 16 * dt
  }
  for (const d of drops) {
    d.x += d.vx * dt
    d.y += d.vy * dt
    d.z += d.vz * dt
    d.vz -= 150 * dt
  }
  smoke = smoke.filter((p) => p.age < p.life)
  sparks = sparks.filter((e) => e.age < e.life)
  drops = drops.filter((d) => d.z > 0)
  // Wind streaks drift across the whole valley.
  while (!calm && streaks.length < 14) streaks.push({ x: rnd(0, AW), y: rnd(0, AH), age: rnd(0, 2), life: rnd(1.6, 3) })
  for (const s of streaks) {
    s.age += dt
    s.x += vx * dt * 2
    s.y += vy * dt * 2
    if (s.age > s.life) {
      s.x = rnd(0, AW)
      s.y = rnd(0, AH)
      s.age = 0
    }
  }
  for (const s of gale) {
    s.age += dt
    s.x += (wx / wl) * 190 * dt
    s.y += (wy / wl) * 190 * dt
  }
  gale = gale.filter((s) => s.age < s.life)
  // The plane is where the fight's clock says, until the fight's over.
  for (const d of view.flying || []) if (!planes.some((p) => p.c === d.c && p.at === d.at)) planes.push({ c: d.c, at: d.at, k: -DROP_T, dir: d.c % COLS < COLS / 2 ? 1 : -1 })
  for (const p of planes) p.k = view.over ? p.k + dt * 30 : Math.max(p.k, view.t - p.at)
  planes = planes.filter((p) => p.k < 90)
  walk(dt, view)
}

function air(g) {
  for (const p of smoke) {
    if (p.age < 0) continue
    const life = p.age / p.life
    g.globalAlpha = clamp(Math.min(life * 7, (1 - life) * 1.5), 0, 1) * p.thick
    const r = Math.round(p.r)
    g.drawImage(puff(r, p.tone), Math.round(p.x - r), Math.round(p.y - r))
  }
  g.globalAlpha = 1
  for (const e of sparks) if (e.age >= 0) R(g, Math.round(e.x), Math.round(e.y), 1, 1, e.gold ? (Math.floor(e.age * 12) % 2 ? '#fff2b0' : '#ffd36b') : e.age / e.life < 0.5 ? PAL.fire[4] : PAL.fire[2])
  for (const d of drops) {
    R(g, Math.round(d.x), Math.round(d.y - d.z), d.big ? 2 : 1, d.big ? 2 : 1, d.big ? PAL.foam : PAL.water[3])
  }
}

// ---------- the frame ----------

export function draw(g, view) {
  const { scene, fire, t, now } = view
  const { land } = view.valley
  readFire(fire, t)
  sync(scene)
  burn(view)
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.drawImage(scene.base, 0, 0)

  // Water glints.
  for (const i of scene.water) {
    const k = Math.floor(now * 1.5 + h3(i, 0, 500) * 7) % 7
    if (k < 2) R(g, (i % COLS) * T + 1 + Math.floor(h3(i, k, 501) * 5), ((i / COLS) | 0) * T + 1 + Math.floor(h3(i, k, 502) * 6), 2, 1, PAL.water[3])
  }
  const { wet, dug, fresh } = view
  const coal = Math.floor(now * 3) & 3
  for (let i = 0; i < N; i++) {
    const X = (i % COLS) * T,
      Y = ((i / COLS) | 0) * T
    // Embers in fresh ash, but not where water put the fire out.
    if (state[i] === 2 && along[i] < 260) {
      if (fire.out[i] - fire.start[i] >= FUEL[land[i]].D) g.drawImage(coals(Math.floor(h3(i, 0, 523) * 12), coal, along[i] < 90 ? 1 : 0), X, Y)
    } else if (wet && wet[i] > t && !state[i] && BURNS[land[i]] && !(dug && dug[i])) {
      g.globalAlpha = Math.min(1, (wet[i] - t) / 150)
      g.drawImage(wetTile(Math.floor(h3(i, 0, 572) * 4)), X, Y)
      g.globalAlpha = 1
    }
    // Earth flying from a cell that's just been dug.
    if (fresh && fresh[i] > 0) {
      const k = 1 - fresh[i]
      for (let p = 0; p < 5; p++) R(g, X + 4 + Math.round((p - 2) * (1 + k * 3)), Y + 3 - Math.round(Math.sin(k * Math.PI) * (4 + (p % 3) * 2)), 1, 1, PAL.dirt[2 + (p & 1)])
    }
  }

  if (lit) {
    g.globalCompositeOperation = 'lighter'
    g.drawImage(lamp, 0, 0)
    g.globalCompositeOperation = 'source-over'
    g.drawImage(flames, 0, 0)
  }
  for (const c of scene.cabins) if (!state[c]) chimneySmoke(g, (c % COLS) * T + 7, ((c / COLS) | 0) * T - 6, now, c)
  air(g)
  overlays(g, view)
}

function chimneySmoke(g, x, y, now, i) {
  for (let k = 0; k < 3; k++) {
    const p = (now * 0.5 + k / 3 + h3(i, 0, 560)) % 1
    g.globalAlpha = 0.6 * (1 - p)
    g.drawImage(puff(1, 3), Math.round(x + p * 4 + Math.sin(p * 6 + i) * 1.2) - 1, Math.round(y - p * 9) - 1)
  }
  g.globalAlpha = 1
}

// ---------- planning overlays ----------

function overlays(g, view) {
  const { now } = view
  if (view.forecast) forecast(g, view.forecast, Math.floor(now * 6) % 5)
  // Too hot to dig: the ring of cells next to the flames.
  const hot = view.hot
  if (hot) {
    g.fillStyle = 'rgba(255, 90, 60, 0.7)'
    for (let i = 0; i < N; i++) {
      if (!hot[i] || state[i]) continue
      const X = (i % COLS) * T,
        Y = ((i / COLS) | 0) * T
      for (let p = 0; p < T; p += 2) g.fillRect(X + ((p + 1) % T), Y + p, 1, 1)
    }
  }
  windLines(g, view)
  if (view.crew) {
    queue(g, view)
    crew(g, view)
  }
  if (view.flying) for (const d of view.flying) incoming(g, d, view)
  if (view.marks) for (const m of view.marks) mark(g, m)
  cabinSigns(g, view)
  if (!view.calm) for (const p of planes) flyOver(g, p, now)
  // The cell under the pointer, or where a water drop would land.
  if (view.cursor != null) {
    const X = (view.cursor % COLS) * T,
      Y = ((view.cursor / COLS) | 0) * T
    if (view.dropMode) soaks(g, view.cursor, '#7fd4ff', Math.floor(now * 6))
    else {
      const c = view.cursorBad ? '#ff5d6c' : '#f6f3ea'
      R(g, X - 1, Y - 1, T + 2, 1, c)
      R(g, X - 1, Y + T, T + 2, 1, c)
      R(g, X - 1, Y, 1, T, c)
      R(g, X + T, Y, 1, T, c)
      if (view.cursorBad) for (let k = 2; k < T - 2; k++) (R(g, X + k, Y + k, 1, 1, c), R(g, X + T - 1 - k, Y + k, 1, 1, c))
    }
  }
  compass(g, view)
}

// Where the fire will be in 15 seconds: a marching line of orange dashes with a
// dark line inside it, so it shows on meadow, pines and ash alike, and a
// scatter of dots over what's going to burn.
const seer = makeCanvas(AW, AH)
let seen = null,
  seenMarch = -1
function forecast(g, fc, march) {
  if (fc !== seen || march !== seenMarch) {
    seen = fc
    seenMarch = march
    const s = ctx2d(seer)
    s.clearRect(0, 0, AW, AH)
    const cold = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && !fc[idx(x, y)]
    for (const [color, inset] of [
      ['rgba(26, 10, 14, 0.6)', 1],
      ['#ffc04a', 0],
    ]) {
      s.fillStyle = color
      for (let i = 0; i < N; i++) {
        if (!fc[i]) continue
        const x = i % COLS,
          y = (i / COLS) | 0
        const X = x * T,
          Y = y * T
        const n = cold(x, y - 1),
          e = cold(x + 1, y),
          b = cold(x, y + 1),
          w = cold(x - 1, y)
        if (!inset && !state[i]) for (const [px, py] of [[2, 1], [6, 5]]) R(s, X + px, Y + py, 1, 1, 'rgba(255, 170, 74, 0.55)')
        s.fillStyle = color
        if (!n && !e && !b && !w) continue
        for (let p = 0; p < T; p++) {
          if (!inset && (p + X + Y + march) % 5 >= 3) continue
          if (n) s.fillRect(X + p, Y + inset, 1, 1)
          if (b) s.fillRect(X + p, Y + T - 1 - inset, 1, 1)
          if (w) s.fillRect(X + inset, Y + p, 1, 1)
          if (e) s.fillRect(X + T - 1 - inset, Y + p, 1, 1)
        }
      }
    }
  }
  g.drawImage(seer, 0, 0)
}

function windLines(g, view) {
  if (view.calm) return
  const [wx, wy] = DIRS[view.wind.dir]
  const line = (s, len, a) => {
    g.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`
    for (let k = 0; k < len; k++) g.fillRect(Math.round(s.x - wx * k * 0.8), Math.round(s.y - wy * k * 0.8), 1, 1)
  }
  for (const s of streaks) line(s, 4 + view.wind.strength * 2, 0.34 * Math.sin((s.age / s.life) * Math.PI))
  for (const s of gale) if (s.age > 0) line(s, s.len, 0.7 * Math.sin((s.age / s.life) * Math.PI))
}

// Cells marked for the crew: a dashed outline, gold, or red and crossed out
// where the forecast says the fire gets there first. The crew's next cell
// opens up as they dig it.
function queue(g, view) {
  const { queue: q, work } = view.crew
  const doomed = view.doomed
  const march = Math.floor(view.now * 4) % 4
  q.forEach((c, k) => {
    const X = (c % COLS) * T,
      Y = ((c / COLS) | 0) * T
    if (k === 0 && work > 0) {
      const w = Math.max(1, Math.round(T * work))
      g.drawImage(dugTile(Math.floor(h3(c, 0, 530) * 3), 15), 0, 0, w, T, X, Y, w, T)
    }
    const late = doomed && doomed.has(c)
    g.fillStyle = late ? '#ff5d6c' : '#ffd36b'
    for (let p = 0; p < T - 1; p++) {
      if (late && p > 0 && p < T - 1) {
        g.fillRect(X + p, Y + p, 1, 1)
        g.fillRect(X + T - 1 - p, Y + p, 1, 1)
      }
      if ((p + march) % 3 === 2) continue
      g.fillRect(X + p, Y, 1, 1)
      g.fillRect(X + T - 1, Y + p, 1, 1)
      g.fillRect(X + T - 1 - p, Y + T - 1, 1, 1)
      g.fillRect(X, Y + T - 1 - p, 1, 1)
    }
  })
}

// The crew: two figures in white helmets and yellow jackets. They come in from
// the nearest edge of the map, walk to each marked cell and dig it.
const crewPos = { x: null, y: null, left: 0 }
function walk(dt, view) {
  const to = view.crew?.at
  if (to == null) return void (crewPos.x = null)
  const tx = (to % COLS) * T + 4,
    ty = ((to / COLS) | 0) * T + 6
  if (crewPos.x == null) {
    const gap = Math.min(tx, AW - tx, ty, AH - ty)
    crewPos.x = gap === tx ? -8 : gap === AW - tx ? AW + 8 : tx
    crewPos.y = gap === ty ? -4 : gap === AH - ty ? AH + 10 : ty
  }
  const dx = tx - crewPos.x,
    dy = ty - crewPos.y,
    d = Math.hypot(dx, dy)
  const step = Math.max(40, d * 5) * dt
  crewPos.left = d
  crewPos.x = d <= step ? tx : crewPos.x + (dx / d) * step
  crewPos.y = d <= step ? ty : crewPos.y + (dy / d) * step
}
function crew(g, view) {
  if (crewPos.x == null) return
  const { busy, idle } = view.crew
  const walking = crewPos.left > 6
  for (const k of [0, 1]) {
    const x = Math.round(crewPos.x) - 9 + k * 8,
      y = Math.round(crewPos.y) - 7 + k * 2
    const pose = walking ? Math.floor(view.now * 10 + k) % 2 : busy ? [2, 3, 3, 4][Math.floor(view.now * 8 + k * 2) % 4] : 0
    R(g, x + 2, y + 9, 6, 1, 'rgba(7,6,13,0.4)')
    g.drawImage(crewMan(pose), x, y)
    // A clod off the shovel.
    if (pose === 4) R(g, x + 9, y - 1 - (Math.floor(view.now * 16) & 1), 1, 1, PAL.dirt[2])
  }
  // Waiting for orders with digging left in them.
  if (idle && view.now % 1.6 < 1.1) {
    const x = Math.round(crewPos.x) - 1,
      y = Math.round(crewPos.y) - 19
    R(g, x - 3, y, 9, 9, '#07060d')
    R(g, x - 2, y + 1, 7, 7, '#f6f3ea')
    R(g, x + 1, y + 9, 1, 2, '#07060d')
    drawText(g, '?', x, y + 2, '#07060d')
  }
}

// The ground a water drop soaks if it lands on cell c, outlined exactly.
const inSplash = (c, x, y) => (x - (c % COLS)) ** 2 + (y - ((c / COLS) | 0)) ** 2 <= SPLASH
export function splashCells(c) {
  const out = []
  near(c, 2, (i) => inSplash(c, i % COLS, (i / COLS) | 0) && out.push(i))
  return out
}
function soaks(g, c, color, march) {
  for (const i of splashCells(c)) {
    const x = i % COLS,
      y = (i / COLS) | 0
    const X = x * T,
      Y = y * T
    R(g, X + 3, Y + 3, 2, 2, 'rgba(127, 212, 255, 0.5)')
    g.fillStyle = color
    for (let p = 0; p < T; p++) {
      if ((p + X + Y + march) % 4 === 3) continue
      if (!inSplash(c, x, y - 1)) g.fillRect(X + p, Y, 1, 1)
      if (!inSplash(c, x, y + 1)) g.fillRect(X + p, Y + T - 1, 1, 1)
      if (!inSplash(c, x - 1, y)) g.fillRect(X, Y + p, 1, 1)
      if (!inSplash(c, x + 1, y)) g.fillRect(X + T - 1, Y + p, 1, 1)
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

// A water drop on its way: the ground it will soak, and a ring that closes in
// as the plane does.
function incoming(g, d, view) {
  const left = Math.max(0, d.at - view.t)
  soaks(g, d.c, '#d6ecff', Math.floor(view.now * 10))
  ring(g, (d.c % COLS) * T + 4, ((d.c / COLS) | 0) * T + 4, 4 + left / 2, '#7fd4ff')
}

// The tanker: it crosses over the target at the very tick the water lands.
const HIGH = 30
function flyOver(g, p, now) {
  const X = (p.c % COLS) * T + 4 + p.dir * p.k * 3.4,
    Y = ((p.c / COLS) | 0) * T + 4
  const put = (img, y) => {
    g.save()
    g.translate(Math.round(X), Math.round(y))
    g.scale(p.dir, 1)
    g.drawImage(img, -14, -10)
    g.restore()
  }
  g.globalAlpha = 0.38
  put(plane(0, true), Y + 4)
  g.globalAlpha = 1
  // The water falls behind it from just before the target.
  if (p.k > -9 && p.k < 5)
    for (let k = 0; k < 70; k++) {
      const down = h3(k, Math.floor(now * 30), 590),
        w = Math.round((h3(k, 1, 591) - 0.5) * 26)
      if (down * 14 > p.k + 9) continue
      R(g, (p.c % COLS) * T + 4 + w - Math.round(p.dir * (1 - down) * 4), Math.round(Y - HIGH + down * (HIGH + 6)), 1, 2, k % 3 ? PAL.water[3] : PAL.foam)
    }
  put(plane(Math.floor(now * 20) & 1), Y - HIGH)
}

// A red cross where the crew gave up on a cell.
function mark(g, m) {
  if (m.kind !== 'skip' || Math.floor(m.age * 6) % 2) return
  const X = (m.c % COLS) * T,
    Y = ((m.c / COLS) | 0) * T
  g.fillStyle = '#ff5d6c'
  for (let k = 1; k < T - 1; k++) {
    g.fillRect(X + k, Y + k, 1, 1)
    g.fillRect(X + T - 1 - k, Y + k, 1, 1)
  }
}

// Every cabin's fortune in a sign over its roof. A threatened one also gets a
// bar running down to the moment the forecast says it catches.
function cabinSigns(g, view) {
  for (const c of view.valley.cabins) {
    const X = (c % COLS) * T,
      Y = ((c / COLS) | 0) * T
    const kind = state[c] ? 'lost' : view.over ? 'safe' : view.threatened?.has(c) ? 'warn' : null
    if (!kind) continue
    const y = Math.max(0, Y - (kind === 'warn' ? 18 : 15))
    const blink = kind === 'warn' && !view.calm ? Math.floor(view.now * 3) % 2 : 0
    g.drawImage(sign(kind, blink), X, y - blink)
    if (kind === 'warn') {
      const left = clamp(view.threatened.get(c) / 15, 0, 1)
      R(g, X - 3, Y + 9, 14, 4, '#07060d')
      R(g, X - 2, Y + 10, Math.max(1, Math.round(12 * left)), 2, left < 0.4 ? '#ff5d3c' : '#ffd36b')
    }
  }
}

// The wind rose in the corner: an arrow showing where the wind blows to, and a
// blue mark on the rim for where it's about to.
const dial = makeCanvas(27, 27)
let dialled = false
function compass(g, view) {
  const cx = AW - 15,
    cy = 15
  if (!dialled) {
    dialled = true
    const d = ctx2d(dial)
    for (let y = -13; y <= 13; y++)
      for (let x = -13; x <= 13; x++) {
        const q = Math.hypot(x, y)
        if (q <= 13.3) R(d, 13 + x, 13 + y, 1, 1, q > 12.3 ? '#07060d' : q > 11.2 ? '#3a4466' : 'rgba(12,14,30,0.82)')
      }
    for (const [x, y] of [[0, -10], [10, 0], [0, 10], [-10, 0]]) R(d, 13 + x, 13 + y, 1, 1, '#8f9abb')
  }
  g.drawImage(dial, cx - 13, cy - 13)
  if (view.next && (!view.soon || Math.floor(view.now * 4) % 2)) {
    const [dx, dy] = DIRS[view.next.dir]
    const l = dx && dy ? 7 : 10
    R(g, cx + dx * l - 2, cy + dy * l - 2, 5, 5, '#07060d')
    R(g, cx + dx * l - 1, cy + dy * l - 1, 3, 3, '#7fd4ff')
  }
  // Swinging round, it steps through the ways between.
  const dir = view.windAngle == null ? view.wind.dir : ((Math.round((view.windAngle / Math.PI) * 4) % 8) + 8) % 8
  g.drawImage(windArrow(dir, ['', '#f6f3ea', '#ffd36b', '#ff9a3c', '#ff5d3c'][view.wind.strength]), cx - 4, cy - 4)
}
