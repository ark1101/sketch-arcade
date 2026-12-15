// Firebreak: game flow, panels, input, saving and sharing.
import { makeValley } from './valley.js'
import { arrive, runTo, dig, tooHot, finish, cloneFire, simulate, HEAD, SHIFT, LIMIT, TPS, CABIN_POINTS, landPoints } from './fire.js'
import { COLS, ROWS, N, BURNS, CABIN, DIRS, DIR_NAMES, STRENGTH_NAMES, idx, line4, digCost, diggable } from './land.js'
import { encodeDigs, decodeDigs } from './codec.js'
import { paintGround } from './paint.js'
import { draw, updateEffects, resetEffects } from './render.js'
import { AW, AH, T, ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, history as pastFires, streak, emojiMap, shareText, share } from './store.js'
import { sound, setSound, unlock, dig as digSound, whoosh, thunder, crackle } from './audio.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#map')
const g = ctx2d(canvas)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

// 9 x 9 pixel icons.
const ICONS = {
  play: ['..#......', '..##.....', '..###....', '..####...', '..#####..', '..####...', '..###....', '..##.....', '..#......'],
  ff: ['.........', '#...#....', '##..##...', '###.###..', '########.', '###.###..', '##..##...', '#...#....', '.........'],
  undo: ['..#......', '.##......', '#######..', '.##....#.', '..#....#.', '.......#.', '......#..', '..####...', '.........'],
  trash: ['...###...', '#########', '.........', '.#######.', '.#.#.#.#.', '.#.#.#.#.', '.#.#.#.#.', '.#######.', '.........'],
  eye: ['.........', '..#####..', '.#.....#.', '#...#...#', '#..###..#', '#...#...#', '.#.....#.', '..#####..', '.........'],
  help: ['..#####..', '.##...##.', '.....##..', '....##...', '...##....', '...##....', '.........', '...##....', '...##....'],
  stats: ['.........', '......##.', '......##.', '...##.##.', '...##.##.', '##.##.##.', '##.##.##.', '##.##.##.', '########.'],
  soundOn: ['...#.....', '..##...#.', '####.#..#', '####..#.#', '####..#.#', '####..#.#', '####.#..#', '..##...#.', '...#.....'],
  soundOff: ['...#.....', '..##.....', '####.#..#', '####..##.', '####..##.', '####.#..#', '####.....', '..##.....', '...#.....'],
  replay: ['...####..', '#.#....#.', '##......#', '###.....#', '........#', '#.......#', '#......#.', '.#....#..', '..####...'],
  share: ['....#....', '...###...', '..#.#.#..', '....#....', '....#....', '#...#...#', '#.......#', '#.......#', '#########'],
  next: ['.........', '.....#...', '.....##..', '########.', '#########', '########.', '.....##..', '.....#...', '.........'],
  arcade: ['...###...', '...###...', '....#....', '....#....', '....#....', '.#######.', '##.....##', '#########', '.........'],
  flame: ['....#....', '...##....', '...###...', '..####.#.', '.######..', '.###.###.', '##.#..###', '##.....##', '.#######.'],
  shovel: ['......###', '......###', '.....#.##', '....#....', '...#.....', '.##......', '###......', '###......', '.#.......'],
  stop: ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'],
}
ICONS.retry = ICONS.replay.map((row) => [...row].reverse().join(''))
const iconPaths = {}
for (const [name, rows] of Object.entries(ICONS))
  iconPaths[name] = rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')
const icon = (name, size = 18) =>
  `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${iconPaths[name]}"/></svg>`
const btn = (act, label, cls = '', ico = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${ico ? icon(ico) : ''}${label}</button>`
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's run from the link: { digs1, digs2, result }
let valley = null,
  ground = null
let phase = 'intro' // intro · plan1 · burn1 · plan2 · burn2 · done · watch
let s0 = null, // the fire as you arrive
  s1 = null, // the fire when the wind turns
  result = null // the finished run
let digs = [[], []],
  dugMask = new Uint8Array(N),
  fresh = new Float32Array(N),
  strokes = []
let forecast = null,
  hot = null
let t = 0,
  speed = 1,
  speedPicked = false,
  lastIgnite = 0
let counted = null, // daily: the save of the first finished run
  retry = false,
  watching = null, // { fire, dug, end, back }
  turnAnim = 0,
  flash = 0,
  intro = null
let cursor = null,
  cursorBad = false,
  drawing = null
let soundOn = read('firebreak:sound') ?? true
let lastFrame = performance.now()
let warnedCabins = new Set()

const phaseNo = () => (phase === 'plan2' ? 2 : 1)
const planning = () => phase === 'plan1' || phase === 'plan2'
const spent = (p) => digs[p - 1].reduce((n, i) => n + digCost(valley.land[i]), 0)
const shovelLeft = (p) => valley.shovel[p - 1] - spent(p)
const dirName = (w) => DIR_NAMES[w.dir]
const clock = (ticks) => {
  const s = Math.max(0, Math.floor(ticks / TPS))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

// ---------- the valley ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  valley = makeValley(mode === 'daily' ? day : 'practice:' + seedId)
  ground = paintGround(valley)
  s0 = arrive(valley)
  resetEffects()
  shared = null
  if (h.digs) {
    const d = decodeDigs(h.digs)
    const res = d && simulate(valley, d[0], d[1])
    if (res && (target == null || res.score === target)) shared = { digs1: d[0], digs2: d[1], result: res }
    if (res && target == null) target = res.score
  }
  retry = false
  watching = null
  warnedCabins = new Set()
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  resetDigs()
  if (counted?.done) {
    const res = simulate(valley, counted.digs1, counted.digs2 || [])
    if (res) return showDone(res, counted.digs1, counted.digs2 || [], { quiet: true })
    counted = null
  }
  if (counted?.digs1) {
    // Came back mid-fire: phase 1 is already dug and committed.
    digs[0] = counted.digs1.slice()
    for (const i of digs[0]) dugMask[i] = 1
    const how = commitPhase1()
    if (how === 'burning') return toPlan2({ quiet: true })
    if (how === 'out') return
    // The save no longer fits this valley: start the day afresh.
    counted = null
    resetDigs()
  }
  startIntro()
}

function resetDigs() {
  digs = [[], []]
  dugMask = new Uint8Array(N)
  fresh = new Float32Array(N)
  strokes = []
  s1 = null
  result = null
}

function startIntro() {
  phase = 'intro'
  t = 0
  flash = 1
  intro = { bolt: 0.35 }
  thunder()
  if (reduced) {
    t = HEAD
    toPlan1()
    return
  }
  render()
}

function toPlan1() {
  phase = 'plan1'
  t = HEAD
  intro = null
  hot = tooHot(s0)
  updateForecast()
  render()
}

// Dig phase 1 and burn until the wind turns: 'burning' if the fire is still
// going, 'out' if the breaks boxed it in, 'bad' if the breaks can't be dug.
function commitPhase1() {
  s1 = cloneFire(s0)
  if (!dig(s1, digs[0], 1)) return 'bad'
  runTo(s1, SHIFT, valley.wind[0])
  if (!s1.burning.length) {
    showDone(finish(s1, false), digs[0], [])
    return 'out'
  }
  return 'burning'
}

function go() {
  unlock()
  if (phase === 'plan1') {
    if (mode === 'daily' && !retry && !counted?.done) write(keyFor(day), { digs1: digs[0] })
    strokes = []
    forecast = null
    hot = null
    if (commitPhase1() !== 'burning') return
    sound('go')
    whoosh()
    phase = 'burn1'
    if (!speedPicked) speed = 1
    render()
  } else if (phase === 'plan2') {
    const s = cloneFire(s1)
    if (!dig(s, digs[1], 2)) return
    runTo(s, LIMIT, valley.wind[1])
    result = finish(s, true)
    lastIgnite = s.start.reduce((m, v) => Math.max(m, v), 0)
    strokes = []
    forecast = null
    hot = null
    sound('go')
    phase = 'burn2'
    if (!speedPicked) speed = 2
    render()
  }
}

function toPlan2({ quiet = false } = {}) {
  phase = 'plan2'
  t = SHIFT
  strokes = []
  hot = tooHot(s1)
  turnAnim = quiet || reduced ? 0 : 1
  if (!quiet) {
    sound('turn')
    whoosh()
  }
  updateForecast()
  render()
}

function showDone(res, d1, d2, { quiet = false } = {}) {
  result = res
  digs = [d1.slice(), d2.slice()]
  dugMask = new Uint8Array(N)
  for (const i of d1) dugMask[i] = 1
  for (const i of d2) dugMask[i] = 2
  phase = 'done'
  t = res.end
  forecast = null
  hot = null
  if (mode === 'daily' && !retry && !counted?.done) {
    counted = { digs1: d1, digs2: d2, done: true, score: res.score, saved: res.saved, cabins: res.cabinsSaved }
    write(keyFor(day), counted)
  }
  if (!quiet) {
    const of = valley.cabins.length
    sound(res.cabinsSaved === of && res.saved > 0.7 ? 'good' : res.cabinsSaved === 0 ? 'bad' : 'okay')
  }
  render()
  if (mode === 'daily' && counted?.done) board.finished(day, encodeDigs(counted.digs1, counted.digs2 || []))
}

// The fire 15 seconds ahead of now, with the breaks as drawn.
let forecastQueued = false
function updateForecast() {
  if (forecastQueued) return
  forecastQueued = true
  requestAnimationFrame(() => {
    forecastQueued = false
    if (!planning()) return
    const p = phaseNo()
    const s = cloneFire(p === 1 ? s0 : s1)
    for (const i of digs[p - 1]) s.dug[i] = p
    runTo(s, s.t + 450, valley.wind[p - 1])
    forecast = new Uint8Array(N)
    for (let i = 0; i < N; i++) if (s.start[i] >= 0) forecast[i] = 1
  })
}

// ---------- digging ----------

function cellFrom(e) {
  const r = canvas.getBoundingClientRect()
  const x = Math.floor(((e.clientX - r.left) / r.width) * COLS),
    y = Math.floor(((e.clientY - r.top) / r.height) * ROWS)
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? idx(x, y) : null
}

function canDig(i) {
  return diggable(valley.land[i]) && !dugMask[i] && !hot[i]
}

let lastDigSound = 0
function applyCell(i, stroke) {
  const p = phaseNo()
  if (stroke.erase) {
    if (dugMask[i] !== p) return
    dugMask[i] = 0
    digs[p - 1] = digs[p - 1].filter((c) => c !== i)
    stroke.remove.push(i)
    return
  }
  if (dugMask[i] || !diggable(valley.land[i])) return
  if (hot[i]) {
    if (!stroke.warned) {
      stroke.warned = true
      sound('nope')
      toast('Too close to the flames to dig there.')
    }
    return
  }
  if (digCost(valley.land[i]) > shovelLeft(p)) {
    if (!stroke.empty) {
      stroke.empty = true
      sound('nope')
      toast(p === 1 ? 'Out of shovel. Undo a break to dig elsewhere.' : 'Out of shovel for now.')
    }
    return
  }
  dugMask[i] = p
  digs[p - 1].push(i)
  fresh[i] = 1
  stroke.add.push(i)
  const now = performance.now()
  if (now - lastDigSound > 45) {
    digSound()
    lastDigSound = now
  }
}

function endStroke() {
  if (!drawing) return
  if (drawing.add.length || drawing.remove.length) strokes.push(drawing)
  drawing = null
  updateForecast()
  renderPanel()
  renderBoard()
}

function undo() {
  const s = strokes.pop()
  if (!s) return
  const p = phaseNo()
  for (const i of s.add) {
    dugMask[i] = 0
  }
  digs[p - 1] = digs[p - 1].filter((c) => !s.add.includes(c))
  for (const i of s.remove) {
    dugMask[i] = p
    digs[p - 1].push(i)
  }
  sound('undo')
  updateForecast()
  render()
}

function clearPhase() {
  const p = phaseNo()
  if (!digs[p - 1].length) return
  const s = { add: [], remove: digs[p - 1].slice(), erase: true }
  for (const i of s.remove) dugMask[i] = 0
  digs[p - 1] = []
  strokes.push(s)
  sound('undo')
  updateForecast()
  render()
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (!planning() || e.button !== 0) return
  const i = cellFrom(e)
  if (i == null) return
  canvas.setPointerCapture(e.pointerId)
  drawing = { id: e.pointerId, last: i, erase: dugMask[i] === phaseNo(), add: [], remove: [] }
  applyCell(i, drawing)
  e.preventDefault()
})
canvas.addEventListener('pointermove', (e) => {
  const i = cellFrom(e)
  cursor = planning() && e.pointerType === 'mouse' ? i : null
  cursorBad = i != null && planning() && !dugMask[i] && !canDig(i)
  if (!drawing || e.pointerId !== drawing.id || i == null || i === drawing.last) return
  const a = drawing.last
  for (const [x, y] of line4(a % COLS, (a / COLS) | 0, i % COLS, (i / COLS) | 0).slice(1)) applyCell(idx(x, y), drawing)
  drawing.last = i
  if (drawing.add.length % 4 === 0) updateForecast()
  renderMeter()
})
canvas.addEventListener('pointerup', endStroke)
canvas.addEventListener('pointercancel', endStroke)
canvas.addEventListener('pointerleave', () => (cursor = null))

// Keyboard: arrows move a cursor, Space digs or fills in, Shift+arrows dig as you go.
canvas.addEventListener('keydown', (e) => {
  if (!planning()) return
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  if (cursor == null) cursor = valley.strike
  if (moves[e.key]) {
    const [dx, dy] = moves[e.key]
    const x = clamp((cursor % COLS) + dx, 0, COLS - 1),
      y = clamp(((cursor / COLS) | 0) + dy, 0, ROWS - 1)
    cursor = idx(x, y)
    if (e.shiftKey) {
      const s = { add: [], remove: [] }
      applyCell(cursor, s)
      if (s.add.length) strokes.push(s)
      updateForecast()
      renderMeter()
    }
    cursorBad = !dugMask[cursor] && !canDig(cursor)
    e.preventDefault()
  } else if (e.key === ' ') {
    const s = { add: [], remove: [], erase: dugMask[cursor] === phaseNo() }
    applyCell(cursor, s)
    if (s.add.length || s.remove.length) strokes.push(s)
    updateForecast()
    renderMeter()
    e.preventDefault()
  }
})

// ---------- the loop ----------

function burningAt(fire, at) {
  const out = []
  for (let i = 0; i < N; i++) {
    const a = fire.start[i]
    if (a >= 0 && a <= at && (fire.out[i] < 0 || fire.out[i] > at)) out.push(i)
  }
  return out
}

function shownFire() {
  if (phase === 'watch') return watching.fire
  if (phase === 'intro' || phase === 'plan1') return s0
  if (phase === 'burn1' || phase === 'plan2') return s1
  return result?.fire
}

let boardTimer = 0
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  const before = t
  if (phase === 'intro') {
    if (intro.bolt > 0) intro.bolt -= dt
    else t += dt * TPS * 6
    if (t >= HEAD) toPlan1()
  } else if (phase === 'burn1') {
    t += dt * TPS * speed
    if (t >= s1.t) {
      t = s1.t
      toPlan2()
    }
  } else if (phase === 'burn2' || phase === 'watch') {
    const end = phase === 'watch' ? watching.end : result.end
    const last = phase === 'watch' ? watching.last : lastIgnite
    t += dt * TPS * (t > last + 20 ? Math.max(speed, 8) : speed)
    if (phase === 'watch' && before < SHIFT && t >= SHIFT) whoosh()
    if (t >= end) {
      t = end
      if (phase === 'watch') stopWatching()
      else showDone(result, digs[0], digs[1])
    }
  }
  flash = Math.max(0, flash - dt * 3)
  turnAnim = Math.max(0, turnAnim - dt * 0.8)
  for (let i = 0; i < N; i++) if (fresh[i] > 0) fresh[i] = Math.max(0, fresh[i] - dt * 3)

  const fire = shownFire()
  const burningNow = fire ? burningAt(fire, t) : []
  if (phase === 'burn1' || phase === 'burn2' || phase === 'watch') {
    crackle(burningNow.length, dt)
    for (const c of valley.cabins) {
      if (fire.start[c] >= 0 && fire.start[c] > before && fire.start[c] <= t && !warnedCabins.has(c)) {
        warnedCabins.add(c)
        sound('cabin')
        if (phase !== 'watch') toast('A cabin caught fire!')
      }
    }
    boardTimer -= dt
    if (boardTimer <= 0) {
      boardTimer = 0.25
      renderBoard()
      renderRibbon()
    }
  }

  const wind = phase === 'plan2' || t >= SHIFT ? valley.wind[1] : valley.wind[0]
  let windAngle = null
  if (turnAnim > 0) {
    const a0 = (valley.wind[0].dir * Math.PI) / 4,
      a1 = (valley.wind[1].dir * Math.PI) / 4
    let d = a1 - a0
    if (d > Math.PI) d -= Math.PI * 2
    if (d < -Math.PI) d += Math.PI * 2
    const k = 1 - turnAnim
    windAngle = a0 + d * (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)
  }
  const view = {
    valley,
    ground,
    fire,
    t: Math.floor(t),
    now: now / 1000,
    dug: shownDug(),
    fresh,
    wind,
    windAngle,
    burningNow,
    playing: !planning(),
    overlays: true,
    forecast: planning() ? forecast : null,
    hot: planning() ? hot : null,
    cursor: planning() ? cursor : null,
    cursorBad,
  }
  updateEffects(dt, view)
  draw(g, view)
  if (phase === 'intro' && intro.bolt > 0) bolt(now)
  if (flash > 0) {
    g.fillStyle = `rgba(246, 243, 234, ${(flash * 0.6).toFixed(3)})`
    g.fillRect(0, 0, AW, AH)
  }
  requestAnimationFrame(frame)
}

// In a watched run the second phase's breaks appear when the wind turns.
function shownDug() {
  if (phase !== 'watch') return dugMask
  if (t >= SHIFT) return watching.dug
  const m = new Uint8Array(N)
  for (let i = 0; i < N; i++) if (watching.dug[i] === 1) m[i] = 1
  return m
}

function bolt(now) {
  const sx = (valley.strike % COLS) * T + 4,
    sy = ((valley.strike / COLS) | 0) * T + 4
  let x = sx + Math.round(Math.sin(sy) * 10),
    y = 0
  g.fillStyle = '#fff8d0'
  while (y < sy) {
    const ny = Math.min(sy, y + 4 + Math.floor(Math.random() * 5))
    const nx = ny === sy ? sx : x + Math.round((Math.random() - 0.5) * 8) + Math.sign(sx - x)
    for (const [px, py] of line4(x, y, nx, ny)) g.fillRect(px, py, 1, 1)
    x = nx
    y = ny
  }
}

// ---------- watching a run ----------

function watch(run) {
  const m = new Uint8Array(N)
  for (const i of run.digs1) m[i] = 1
  for (const i of run.digs2) m[i] = 2
  watching = {
    fire: run.result.fire,
    dug: m,
    end: run.result.end,
    last: run.result.fire.start.reduce((a, v) => Math.max(a, v), 0),
    back: { phase, t },
    label: run.label,
  }
  warnedCabins = new Set()
  resetEffects()
  phase = 'watch'
  t = 0
  if (!speedPicked) speed = 2
  render()
}

function stopWatching() {
  const back = watching.back
  watching = null
  phase = back.phase
  t = back.t
  render()
}

// ---------- panels ----------

function render() {
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', !planning())
}

function renderBar() {
  $('#day').innerHTML = icon('flame', 15) + (mode === 'daily' ? 'Fire of ' + prettyDay(day) : 'Practice valley')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New valley', 'small')
}

function renderRibbon() {
  const w = phase === 'plan2' || t >= SHIFT ? valley.wind[1] : valley.wind[0]
  $('#place').textContent = valley.name + ' · ' + clock(t)
  $('#clock').textContent = 'Wind ' + dirName(w) + ' · ' + STRENGTH_NAMES[w.strength]
}

function landShare(fire, at) {
  let total = 0,
    burnt = 0
  for (let i = 0; i < N; i++) {
    if (!BURNS[valley.land[i]]) continue
    total++
    if (fire && fire.start[i] >= 0 && fire.start[i] <= at) burnt++
  }
  return (total - burnt) / total
}

function renderBoard() {
  const fire = shownFire()
  const at = Math.floor(t)
  const saved = phase === 'done' ? result.saved : landShare(fire, at)
  const pct = Math.round(saved * 100)
  const cab = valley.cabins
    .map((c) => {
      const a = fire ? fire.start[c] : -1
      const st = a >= 0 && a <= at ? 'lost' : fire && phase !== 'done' && phase !== 'watch' && forecast?.[c] ? 'danger' : 'safe'
      return `<i class="cab ${st}" title="${st === 'lost' ? 'Burnt' : st === 'danger' ? 'In the fire’s path' : 'Safe'}"></i>`
    })
    .join('')
  const meter = (p) => {
    const total = valley.shovel[p - 1],
      used = spent(p)
    return `<span class="shovel" aria-label="${used} of ${total} used">${used}/${total}</span>`
  }
  $('#board').innerHTML = `<div class="board-head"><span>${esc(valley.name)}</span>${
    phase === 'done' ? `<strong>${result.score}<small>pts</small></strong>` : ''
  }</div>
<ul>
<li><span class="lbl">Land green</span><span class="bar"><i style="width:${pct}%"></i></span><b>${pct}%</b></li>
<li><span class="lbl">Cabins</span><span class="cabs">${cab}</span><b>${valley.cabins.filter((c) => !(fire && fire.start[c] >= 0 && fire.start[c] <= at)).length}/${valley.cabins.length}</b></li>
<li><span class="lbl">Shovel</span><span class="phases">${icon('shovel', 14)} ${meter(1)} ${icon('shovel', 14)} ${meter(2)}</span></li>
</ul>`
}

function meterHtml() {
  const p = phaseNo()
  const total = valley.shovel[p - 1],
    left = shovelLeft(p)
  const blocks = Math.min(40, total)
  const lit = Math.round((left / total) * blocks)
  return `<div class="meter" aria-label="Shovel: ${left} of ${total} left"><span>${icon('shovel', 14)} Shovel</span><span class="blocks">${'<i class="on"></i>'.repeat(lit)}${'<i></i>'.repeat(blocks - lit)}</span><b>${left}</b></div>`
}
function renderMeter() {
  const m = $('#call .meter')
  if (m) m.outerHTML = meterHtml()
}

const speedRow = () =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${btn('skip', 'Skip', 'small', 'ff')}</div>`

function renderPanel() {
  const w1 = valley.wind[0],
    w2 = valley.wind[1]
  let html = '',
    controls = '',
    note = ''
  const legend = `<div class="legend"><span><i class="dug"></i>Your break</span><span><i class="fc"></i>Fire in 15 s</span><span><i class="hot"></i>Too hot to dig</span></div>`
  if (phase === 'intro') {
    html = `<p class="kicker bad">Lightning strike</p><h2>Fire in ${esc(valley.name)}</h2><p class="lede">Lightning has hit the valley. The wind is ${STRENGTH_NAMES[w1.strength]}, blowing ${dirName(w1)}.</p>`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'plan1') {
    const ember = w1.strength >= 3 ? `<p class="tip"><b>Strong wind.</b> Burning pines throw embers over a one-cell break. Dig two wide downwind of trees.</p>` : ''
    const challenge = shared ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend saved ${Math.round(shared.result.saved * 100)}% here.</p>` : ''
    html = `<p class="kicker">Wind ${dirName(w1)} · ${STRENGTH_NAMES[w1.strength]}</p><h2>Dig the firebreaks</h2><p class="lede">Drag across the valley to dig. Fire can't cross a break. In 15 seconds the wind turns ${dirName(w2)}.</p>${ember}${challenge}${meterHtml()}`
    controls = btn('go', 'Let it burn', 'primary', 'play') + `<div class="row">${btn('undo', 'Undo', '', 'undo')}${btn('clear', 'Clear', '', 'trash')}</div>`
    if (shared) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = legend
  } else if (phase === 'burn1' || phase === 'burn2') {
    const left = phase === 'burn1' ? Math.max(0, Math.ceil((SHIFT - t) / TPS)) : null
    html = `<p class="kicker bad">Burning · wind ${dirName(phase === 'burn1' ? w1 : w2)}</p><h2>Hold the line</h2><p class="lede">${
      phase === 'burn1' ? `The wind turns ${dirName(w2)} in ${left} second${left === 1 ? '' : 's'}.` : 'No more digging. Let’s see if it holds.'
    }</p>`
    controls = speedRow()
  } else if (phase === 'plan2') {
    const ember = w2.strength >= 3 ? `<p class="tip"><b>Strong wind now.</b> Pines throw embers over one-cell breaks.</p>` : ''
    html = `<p class="kicker gold">The wind turns</p><h2>Now blowing ${dirName(w2)}</h2><p class="lede">You get ${valley.shovel[1]} more shovel. You can't dig right next to the flames.</p>${ember}${meterHtml()}`
    controls = btn('go', 'Let it burn', 'primary', 'play') + `<div class="row">${btn('undo', 'Undo', '', 'undo')}${btn('clear', 'Clear', '', 'trash')}</div>`
    note = legend
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">Breaks dug before the wind turned appear first, the rest when it turns.</p>`
    controls = speedRow().replace('Skip', 'End') + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result,
      of = valley.cabins.length
    const pct = Math.round(r.saved * 100)
    const kick = retry ? 'Fire’s out · just for fun' : mode === 'practice' ? 'Fire’s out · practice' : 'Fire’s out · ' + clock(r.end)
    const verdict = r.cabinsSaved === of && pct >= 70 ? 'Valley saved' : r.cabinsSaved === 0 ? 'The cabins are gone' : pct >= 50 ? 'Held the line' : 'A hard day'
    html = `<p class="kicker ${r.cabinsSaved === of ? '' : 'gold'}">${kick}</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Land saved · ${pct}%</span><span>${landPoints(r.saved)}</span></div><div><span>Cabins · ${r.cabinsSaved} of ${of} × ${CABIN_POINTS}</span><span>${r.cabinsSaved * CABIN_POINTS}</span></div><div class="sum"><span>Total</span><span>${r.score}</span></div>${
      retry && counted?.done ? `<div><span>Your counted run</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) : ''}`
    if (!r.paused) html += `<p class="tip"><b>Boxed in.</b> The fire burnt out before the wind even turned.</p>`
    controls = btn('share', 'Share', 'primary', 'share') + `<div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', mode === 'practice' ? 'Try again' : 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New valley', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = mode === 'daily' ? `<span>A new valley burns at midnight. ${retry ? 'Only your first run counts.' : ''}</span>` : ''
  }
  $('#call').innerHTML = html
  $('#controls').innerHTML = controls
  $('#note').innerHTML = note
  $('#note').hidden = !note
}

// ---------- sharing, sheets, toasts ----------

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeDigs(digs[0], digs[1])
  const check = simulate(valley, digs[0], digs[1])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (code && check?.score === result.score ? '/' + code : '')
  const text = shareText({
    title: mode === 'daily' ? prettyDay(day) : 'Practice',
    saved: result.saved,
    cabins: result.cabinsSaved,
    of: valley.cabins.length,
    score: result.score,
    map: emojiMap(valley, result.fire),
    url,
  })
  share(text).then((how) => {
    if (how === 'copied') toast('Copied! Paste it to a friend.')
    else if (how === 'failed') open(`<h2 id="sheet-title" tabindex="-1" autofocus>Share</h2><p>Copy this:</p><textarea class="copy" readonly rows="9">${esc(text)}</textarea>`)
  })
}

const sheet = $('#sheet')
function open(html, buttons = btn('close', 'Got it', 'primary')) {
  $('#sheet-body').innerHTML = html + (buttons ? '<div class="row" style="margin-top:14px">' + buttons + '</div>' : '')
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
}
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) sheet.close()
})

function help() {
  write('firebreak:seen-help', true)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>How to play</h2>
<p><b>Lightning has started a fire.</b> Dig firebreaks to save as much of the valley as you can, and the cabins most of all.</p>
<p><b>Dig.</b> Drag across the map to dig a trench. Fire can't cross it. Start a drag on a trench to fill it back in. Your shovel is limited, and pines cost twice as much to dig through as meadow or scrub.</p>
<p><b>Read the wind.</b> The arrow in the corner shows where the wind blows. Fire races downwind, creeps sideways and barely moves against the wind. The dotted orange line shows where the fire will be 15 seconds from now.</p>
<p><b>Fuel.</b> Meadow catches fast and burns out fast. Scrub is slower. Pines are slow to catch but burn long and hot. Rock, water and dirt tracks don't burn.</p>
<p><b>Embers.</b> In a strong wind, burning pines and cabins throw embers straight downwind over a one-cell gap. Two cells is enough.</p>
<p><b>The wind turns.</b> 15 seconds in, everything pauses and the wind swings round. You get more shovel, but you can't dig right next to the flames.</p>
<p><b>Scoring.</b> Up to 1000 points for the share of the valley still green, plus ${CABIN_POINTS} for each cabin saved. Everyone gets the same valley each day, and only your first run counts. Practice valleys never run out.</p>
<p><b>Keys.</b> Arrows move a cursor on the map, Space digs, and Shift with an arrow digs as you go. Enter lets it burn.</p>`)
}

function stats() {
  const past = pastFires()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  const avg = past.length ? Math.round((past.reduce((n, p) => n + p.saved, 0) / past.length) * 100) : 0
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Fires</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best</span></div></div>
${
  past.length
    ? `<p>On average you've kept <b>${avg}%</b> of each valley green.</p><div class="ledger">` +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)} · ${Math.round(p.saved * 100)}%</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a day’s fire to start your record.</p>'
}`)
}

function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (el.hidden = true), 2400)
}

function updateSoundButton() {
  const b = $('nav [data-act=sound]')
  b.innerHTML = icon(soundOn ? 'soundOn' : 'soundOff', 20)
  b.setAttribute('aria-pressed', String(soundOn))
  setSound(soundOn)
}

// ---------- actions ----------

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  unlock()
  switch (b.dataset.act) {
    case 'go':
      return go()
    case 'undo':
      return undo()
    case 'clear':
      return clearPhase()
    case 'speed':
      speed = Number(b.dataset.v)
      speedPicked = true
      return renderPanel()
    case 'skip':
      if (phase === 'burn1') t = s1.t
      else if (phase === 'burn2') t = result.end
      else if (phase === 'watch') t = watching.end
      return
    case 'skipintro':
      return toPlan1()
    case 'share':
      return shareRun()
    case 'watchmine':
      return watch({ digs1: digs[0], digs2: digs[1], result, label: 'Your run' })
    case 'watchshared':
      return shared && watch({ ...shared, label: 'Their run' })
    case 'stopwatch':
      return stopWatching()
    case 'retry':
      retry = mode === 'daily'
      warnedCabins = new Set()
      resetDigs()
      resetEffects()
      return toPlan1()
    case 'practice':
      location.hash = '#practice'
      return
    case 'newpractice':
      location.hash = '#practice/' + randomId()
      return
    case 'daily':
      location.hash = ''
      return
    case 'help':
      return help()
    case 'stats':
      return stats()
    case 'close':
      return sheet.close()
    case 'sound':
      soundOn = !soundOn
      write('firebreak:sound', soundOn)
      updateSoundButton()
      if (soundOn) sound('tick')
      return
  }
})

document.addEventListener('keydown', (e) => {
  if (sheet.open || e.target.closest?.('input, textarea')) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && planning()) {
    e.preventDefault()
    undo()
  } else if (e.key === 'Enter' && planning() && !e.target.closest?.('button')) {
    e.preventDefault()
    go()
  }
})

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000)
  $('#reset').textContent = 'New valley in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'burn1' && phase !== 'burn2') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch({ ...shared, label: who + "'s run" })
}
const board = makeBoard({ game: 'firebreak', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has fought today’s fire yet.' })

window.addEventListener('hashchange', loadAndWatch)
$('#to-arcade').innerHTML = icon('arcade', 20)
$('nav [data-act=help]').innerHTML = icon('help', 20)
$('nav [data-act=stats]').innerHTML = icon('stats', 20)
updateSoundButton()
loadAndWatch()
tick()
setInterval(tick, 30000)
requestAnimationFrame(frame)

const poweringOn = document.documentElement.classList.contains('crt-on') && !reduced
if (!read('firebreak:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__firebreak = {
  state: () => ({ phase, t, mode, day, digs: digs.map((d) => d.length), score: result?.score ?? null, shovel: valley.shovel, strike: valley.strike }),
  valley: () => valley,
}
