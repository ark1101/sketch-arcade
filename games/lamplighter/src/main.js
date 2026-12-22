// Lamplighter: game flow, taking turns, the panels, saving and sharing.
import { makeTown, NIGHT, TILE, OX, OY, AW, AH, DIRS, SIDE_NAMES, gustsFor, reach, idx, isStreet, distances, inside } from './town.js'
import { newNight, step, canMove, threat, play, clockAt, score as scoreOf } from './night.js'
import { encodeLog, decodeLog } from './codec.js'
import { paintGround, tileCenter } from './paint.js'
import { draw, updateEffects, resetEffects, floatText, puff, sparkle } from './render.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, history as pastDays, streak, shareText, share } from './store.js'
import { sound, setSound, unlock, gust as gustSound, snuff, rain as rainSound } from './audio.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'
import { specialOn } from '../../../arcade/specials.js'
import { tidy } from '../../../arcade/tidy.js'
import { makePicture } from '../../../arcade/card.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#map')
const g = ctx2d(canvas)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse = matchMedia('(pointer: coarse)').matches

// 9 x 9 pixel icons.
const ICONS = {
  play: ['..#......', '..##.....', '..###....', '..####...', '..#####..', '..####...', '..###....', '..##.....', '..#......'],
  ff: ['.........', '#...#....', '##..##...', '###.###..', '########.', '###.###..', '##..##...', '#...#....', '.........'],
  eye: ['.........', '..#####..', '.#.....#.', '#...#...#', '#..###..#', '#...#...#', '.#.....#.', '..#####..', '.........'],
  help: ['..#####..', '.##...##.', '.....##..', '....##...', '...##....', '...##....', '.........', '...##....', '...##....'],
  stats: ['.........', '......##.', '......##.', '...##.##.', '...##.##.', '##.##.##.', '##.##.##.', '##.##.##.', '########.'],
  soundOn: ['...#.....', '..##...#.', '####.#..#', '####..#.#', '####..#.#', '####..#.#', '####.#..#', '..##...#.', '...#.....'],
  soundOff: ['...#.....', '..##.....', '####.#..#', '####..##.', '####..##.', '####.#..#', '####.....', '..##.....', '...#.....'],
  replay: ['...####..', '#.#....#.', '##......#', '###.....#', '........#', '#.......#', '#......#.', '.#....#..', '..####...'],
  share: ['....#....', '...###...', '..#.#.#..', '....#....', '....#....', '#...#...#', '#.......#', '#.......#', '#########'],
  next: ['.........', '.....#...', '.....##..', '########.', '#########', '########.', '.....##..', '.....#...', '.........'],
  arcade: ['...###...', '...###...', '....#....', '....#....', '....#....', '.#######.', '##.....##', '#########', '.........'],
  stop: ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'],
  lamp: ['...###...', '..#####..', '..##.##..', '..#####..', '...###...', '....#....', '....#....', '....#....', '..#####..'],
  up: ['....#....', '...###...', '..#####..', '.###.###.', '###...###', '##.....##', '.........', '.........', '.........'],
  down: ['.........', '.........', '.........', '##.....##', '###...###', '.###.###.', '..#####..', '...###...', '....#....'],
  left: ['....##...', '...###...', '..###....', '.###.....', '###......', '.###.....', '..###....', '...###...', '....##...'],
  right: ['...##....', '...###...', '....###..', '.....###.', '......###', '.....###.', '....###..', '...###...', '...##....'],
  wait: ['.........', '.........', '.........', '.........', '##.##.##.', '##.##.##.', '.........', '.........', '.........'],
  wind: ['.........', '.######..', '.......#.', '#####..#.', '......#..', '.#####...', '......#..', '..##..#..', '....##...'],
}
ICONS.retry = ICONS.replay.map((row) => [...row].reverse().join(''))
ICONS.undo = ['..#......', '.##......', '#######..', '.##....#.', '..#.....#', '........#', '........#', '.......#.', '..#####..']
ICONS.image = ['.........', '#########', '#.......#', '#.....#.#', '#...#...#', '#..###..#', '#.#####.#', '#########', '.........']
const iconPaths = {}
for (const [name, rows] of Object.entries(ICONS))
  iconPaths[name] = rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')
const icon = (name, size = 18) =>
  `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${iconPaths[name]}"/></svg>`
const btn = (act, label, cls = '', ico = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${ico ? icon(ico) : ''}${label}</button>`
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's run from the link: { log, result }
let town = null,
  ground = null
let phase = 'intro' // intro · ready · done · watch
let night = null,
  result = null
let counted = null,
  retry = false
let anim = null // the turn being shown: see takeTurn
let shown = null // which lamps look lit right now
let me = { at: [0, 0], face: 1, step: 0, shield: false }
let queued = null
let watching = null // { night, log, label, back, wait }
let speed = 1
let introLeft = 0
let hover = null
let soundOn = read('arcade:sound') ?? true
let lastFrame = performance.now()

const cur = () => (watching ? watching.night : night)

// ---------- the town ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  town = makeTown(mode === 'daily' ? day : 'practice:' + seedId)
  ground = paintGround(town)
  resetEffects()
  shared = null
  if (h.moves) {
    const log = decodeLog(h.moves)
    const res = log != null && play(town, log)
    if (res?.finished && (target == null || res.score === target)) shared = { log, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  anim = null
  queued = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.log) {
    const res = play(town, counted.log)
    if (res) {
      night = res.night
      settle()
      if (counted.done && res.finished) return finish(res, { quiet: true })
      phase = 'ready'
      render()
      if (night.t > 0) toast('Your night picks up where you left it.')
      return
    }
    counted = null
    reset()
  }
  startIntro()
}

function reset() {
  night = newNight(town)
  result = null
  settle()
}

// Show the state as it stands, with no animation running.
function settle() {
  const n = cur()
  shown = n.lit.slice()
  me = { at: tileCenter(n.x, n.y), face: me.face || 1, step: 0, shield: false }
}

function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : 1.8
  if (!introLeft) return toReady()
  render()
}

function toReady() {
  phase = 'ready'
  introLeft = 0
  render()
}

// ---------- turns ----------

// Takes a turn on `n` and sets up its animation: she walks, lamps catch,
// then each gust sweeps in as far as it gets and the lamps in its way go out.
function takeTurn(n, m) {
  const before = n.lit.slice()
  const res = step(town, n, m)
  if (!res) return null
  const [fx, fy] = tileCenter(...res.from),
    [tx, ty] = tileCenter(...res.to)
  if (tx !== fx) me.face = tx > fx ? 1 : -1
  const walk = reduced ? 0 : m === 'z' ? 0.1 : 0.17
  const windy = res.gusts.length || res.rain.length
  const blow = reduced || !windy ? 0 : 0.42
  const streaks = res.gusts.map((gst) => streakFor(gst))
  // When each lamp the wind takes goes out, as a fraction of the gust.
  const outAt = new Map()
  res.gusts.forEach((gst, k) => {
    const s = streaks[k]
    for (const i of gst.hits) {
      const [lx, ly] = tileCenter(...town.lamps[i])
      const d = Math.abs(lx - s.x0) * Math.abs(s.dx) + Math.abs(ly - 6 - s.y0) * Math.abs(s.dy)
      outAt.set(i, Math.min(outAt.get(i) ?? 1, clamp(d / Math.max(1, s.len), 0, 1)))
    }
  })
  for (const i of res.out) if (!outAt.has(i)) outAt.set(i, 0.2) // the rain
  anim = { t: 0, walk, blow, from: [fx, fy], to: [tx, ty], res, streaks, outAt, before, lit: false, gone: new Set(), sounded: false, n }
  shown = before
  return res
}

// A gust's path in art pixels: in from the edge, along its line at lantern
// height, to where it stopped.
function streakFor(gst) {
  const [dx, dy] = { w: [1, 0], e: [-1, 0], n: [0, 1], s: [0, -1] }[gst.from]
  const lineX = OX + gst.i * TILE + TILE / 2,
    lineY = OY + gst.i * TILE + TILE / 2 - 6
  const x0 = dx > 0 ? 0 : dx < 0 ? AW - 1 : lineX
  const y0 = dy > 0 ? 0 : dy < 0 ? AH - 1 : lineY
  let len
  if (gst.stop) {
    const [sx, sy] = tileCenter(...gst.stop)
    const edge = gst.by === 'you' ? 9 : TILE / 2
    len = dx ? Math.abs(sx - x0) - edge : Math.abs(sy - 6 - y0) - edge
  } else len = dx ? AW : AH
  return { x0, y0, dx, dy, len: Math.max(4, len), progress: 0, by: gst.by }
}

function tickAnim(dt) {
  const a = anim
  a.t += dt
  // The walk.
  const w = a.walk ? clamp(a.t / a.walk, 0, 1) : 1
  me.at = [a.from[0] + (a.to[0] - a.from[0]) * w, a.from[1] + (a.to[1] - a.from[1]) * w]
  me.step = w < 1 && a.res.m !== 'z' ? Math.floor(w * 4) % 2 : 0
  if (w >= 1 && !a.lit) {
    a.lit = true
    shown = a.before.slice()
    for (const i of a.res.lit) {
      shown[i] = 1
      const [lx, ly] = tileCenter(...town.lamps[i])
      sparkle(lx, ly - 10)
    }
    if (a.res.lit.length) sound('light')
    else if (a.res.m !== 'z') sound('step')
  }
  if (w < 1) return false
  // The wind.
  const u = a.blow ? (a.t - a.walk) / a.blow : 1.5
  if (!a.sounded && a.blow) {
    a.sounded = true
    if (a.res.gusts.length) gustSound()
    if (a.res.rain.length) rainSound()
  }
  for (const s of a.streaks) s.progress = u
  me.shield = a.res.gusts.some((gst) => gst.by === 'you') && u < 1.3
  for (const [i, at] of a.outAt)
    if (u >= at && !a.gone.has(i)) {
      a.gone.add(i)
      shown[i] = 0
      const [lx, ly] = tileCenter(...town.lamps[i])
      puff(lx, ly - 10)
      snuff()
    }
  if (u >= 1 && !a.saved) {
    a.saved = true
    // Lamps behind her that the gust would have reached.
    const n = a.n
    let saved = 0
    for (const gst of a.res.gusts) {
      if (gst.by !== 'you') continue
      const free = reach(town, gst, null).cells
      const k = free.findIndex(([x, y]) => x === n.x && y === n.y)
      for (const [x, y] of free.slice(k + 1)) {
        const i = town.lampAt[idx(x, y)]
        if (i >= 0 && n.lit[i]) saved++
      }
    }
    if (saved) {
      floatText(me.at[0], me.at[1] - 26, 'SAVED ' + saved, '#bfe6ff')
      sound('shield')
    }
    const gain = a.res.glow
    if (!watching && gain) floatText(me.at[0], me.at[1] - (saved ? 34 : 26), '+' + gain, '#ffd36b')
  }
  if (u < 1.4) return false
  return true
}

function endAnim() {
  const a = anim
  anim = null
  settle()
  if (watching) return
  if (night.t >= NIGHT) return finish({ ...scoreOf(town, night) })
  saveRun()
  render()
  if (queued) {
    const m = queued
    queued = null
    move(m)
  }
  return a
}

function move(m) {
  unlock()
  if (phase === 'intro') toReady()
  if (phase !== 'ready') return
  if (anim) {
    queued = m
    return
  }
  if (!canMove(town, night, m)) {
    sound('nope')
    return
  }
  takeTurn(night, m)
  render()
}

// Practice only: take back her last step, wind and all, by replaying the night
// without it. Dailies never get this.
const canUndo = () => mode === 'practice' && !watching && night.t > 0 && (phase === 'ready' || phase === 'done')

function undo() {
  if (!canUndo()) return sound('nope')
  anim = null
  queued = null
  const res = play(town, night.log.slice(0, -1))
  if (!res) return
  night = res.night
  result = null
  resetEffects()
  settle()
  phase = 'ready'
  sound('step')
  render()
}

function saveRun() {
  if (mode !== 'daily' || retry || counted?.done || !night.t) return
  write(keyFor(day), { log: night.log })
}

function finish(res, { quiet = false } = {}) {
  result = res
  phase = 'done'
  queued = null
  if (mode === 'daily' && !retry && !counted?.done) {
    counted = { log: res.night.log, done: true, score: res.score, burning: res.burning, of: res.of }
    write(keyFor(day), counted)
  }
  if (!quiet) sound(res.burning >= res.of - 1 ? 'good' : res.burning >= res.of / 2 ? 'okay' : 'bad')
  render()
  if (mode === 'daily' && counted?.done && counted.log) board.finished(day, encodeLog(counted.log))
}

// ---------- watching a run ----------

function watch(run, label) {
  watching = { night: newNight(town), log: run.log, label, back: phase, wait: 0.5 }
  anim = null
  resetEffects()
  settle()
  phase = 'watch'
  speed = 1
  render()
}
function tickWatch(dt) {
  const w = watching
  if (anim) return
  w.wait -= dt * speed
  if (w.wait > 0) return
  const i = w.night.t
  if (i >= w.log.length) return stopWatching()
  takeTurn(w.night, w.log[i])
  w.wait = 0.35
}
function stopWatching() {
  const back = watching.back
  watching = null
  anim = null
  phase = back
  settle()
  render()
}

// ---------- input ----------

const KEYS = { ArrowUp: 'n', KeyW: 'n', ArrowDown: 's', KeyS: 's', ArrowLeft: 'w', KeyA: 'w', ArrowRight: 'e', KeyD: 'e', Space: 'z', Enter: 'z', KeyZ: 'z', Period: 'z' }

function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [((e.clientX - r.left) / r.width) * AW, ((e.clientY - r.top) / r.height) * AH]
}
const tileAt = ([x, y]) => [Math.floor((x - OX) / TILE), Math.floor((y - OY) / TILE)]

// A tap: on her, she waits; next to her, she steps there; further off, she
// takes one step along the way.
function moveToward([x, y]) {
  const n = night
  if (x === n.x && y === n.y) return 'z'
  if (inside(x, y) && isStreet(town, x, y)) {
    const dist = distances(town.grid, [x, y])
    let best = null,
      bd = Infinity
    for (const m of 'nesw') {
      const [dx, dy] = DIRS[m]
      if (!canMove(town, n, m)) continue
      const d = dist[idx(n.x + dx, n.y + dy)]
      if (d >= 0 && d < bd) {
        bd = d
        best = m
      }
    }
    if (best) return best
  }
  // Somewhere she can't walk to: head that way if she can.
  const dx = x - n.x,
    dy = y - n.y
  const order = Math.abs(dx) >= Math.abs(dy) ? [dx > 0 ? 'e' : 'w', dy > 0 ? 's' : 'n'] : [dy > 0 ? 's' : 'n', dx > 0 ? 'e' : 'w']
  return order.find((m) => canMove(town, n, m)) || null
}

let swipe = null
canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (e.button !== 0) return
  swipe = { id: e.pointerId, xy: [e.clientX, e.clientY] }
})
canvas.addEventListener('pointerup', (e) => {
  if (!swipe || swipe.id !== e.pointerId) return
  const dx = e.clientX - swipe.xy[0],
    dy = e.clientY - swipe.xy[1]
  swipe = null
  if (phase === 'intro') return toReady()
  if (phase !== 'ready') return
  // A swipe steps that way; a tap picks a tile.
  if (Math.hypot(dx, dy) > 28) return move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n')
  const m = moveToward(tileAt(artXY(e)))
  if (m) move(m)
  else sound('nope')
})
canvas.addEventListener('pointercancel', () => (swipe = null))
canvas.addEventListener('pointermove', (e) => {
  hover = e.pointerType === 'mouse' ? tileAt(artXY(e)) : null
})
canvas.addEventListener('pointerleave', () => (hover = null))

// ---------- the loop ----------

let panelDirty = false
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  if (phase === 'intro') {
    introLeft -= dt
    if (introLeft <= 0) toReady()
  }
  if (phase === 'watch') tickWatch(dt)
  if (anim && tickAnim(dt * (watching ? speed : 1))) {
    endAnim()
    panelDirty = true
  }
  if (panelDirty && !anim) {
    panelDirty = false
    renderBoard()
    renderRibbon()
    if (phase === 'watch') renderPanel()
  }
  updateEffects(dt)
  const n = cur()
  const ready = phase === 'ready' && !anim
  const t = n.t
  const view = {
    town,
    ground,
    now: now / 1000,
    t: anim ? t - 1 + clamp(anim.t / 0.6, 0, 1) : t,
    lit: shown,
    me,
    anim,
    overlays: phase !== 'intro' && !anim && t < NIGHT,
    threat: phase !== 'intro' && !anim && t < NIGHT ? threat(town, n) : null,
    later: !anim ? gustsFor(town, t + 2) : [],
    nextRain: !anim ? rainTiles(t + 1) : [],
    laterRain: !anim ? rainTiles(t + 2) : [],
    moves: ready ? legalMoves() : null,
    hover: ready ? hover : null,
    label: labelNow(),
  }
  draw(g, view)
  requestAnimationFrame(frame)
}

// The top-left tile of each shower over the town during turn t.
function rainTiles(t) {
  const out = []
  for (const s of town.showers) {
    const k = t - s.start
    if (k >= 0 && k < s.path.length) out.push(s.path[k])
  }
  return out
}

function legalMoves() {
  const n = night
  const out = [[n.x, n.y, 'z']]
  for (const m of 'nesw') if (canMove(town, n, m)) out.push([n.x + DIRS[m][0], n.y + DIRS[m][1], m])
  return out
}

function labelNow() {
  if (phase === 'intro') return { text: town.name.toUpperCase() }
  if (phase === 'done' && !anim) return { text: 'DAWN', color: '#ffe9c8', bg: '#5a3a5a' }
  if (phase === 'watch') return { text: watching.label.toUpperCase() }
  return null
}

// ---------- panels ----------

function render() {
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', phase !== 'ready')
}

function renderBar() {
  $('#day').innerHTML = icon('lamp', 15) + (mode === 'daily' ? 'Night of ' + prettyDay(day) : 'Practice town')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New town', 'small')
}

function renderRibbon() {
  const n = cur()
  $('#place').textContent = town.name
  $('#clock').textContent = n.t >= NIGHT ? 'Dawn' : clockAt(n.t)
}

// Where the next gust comes from, in words.
function windWords(t) {
  const next = gustsFor(town, t + 1)
  if (!next.length) return gustsFor(town, t + 2).length ? 'Getting up' : 'Calm'
  const sides = [...new Set(next.map((gst) => SIDE_NAMES[gst.from]))]
  return 'From the ' + sides.join(' and ')
}

function renderBoard() {
  const n = cur()
  const burning = n.lit.reduce((a, b) => a + b, 0)
  const lamps = town.lamps.map((_, i) => `<i class="lampdot ${n.lit[i] ? 'on' : ''}"></i>`).join('')
  const pct = Math.round((n.t / NIGHT) * 100)
  $('#board').innerHTML = `<div class="board-head"><span>${esc(town.name)}</span><strong>${n.glow}<small>glow</small></strong></div>
<ul>
<li><span class="lbl">Lamps</span><span class="lamps" aria-label="${burning} of ${town.lamps.length} burning">${lamps}</span><b>${burning}<small>/${town.lamps.length}</small></b></li>
<li><span class="lbl">Night</span><span class="bar time"><i style="width:${pct}%"></i></span><b>${n.t >= NIGHT ? 'Dawn' : clockAt(n.t)}</b></li>
<li><span class="lbl">Wind</span><span class="wind">${n.t >= NIGHT ? 'Dropped' : windWords(n.t)}</span></li>
</ul>`
}

function specialTip() {
  const sp = mode === 'daily' && town.special ? specialOn('lamplighter', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb}</p>` : ''
}

function dpad() {
  const n = night
  const b = (m, ico, label) => `<button type="button" class="btn pad" data-act="move" data-m="${m}" aria-label="${label}" ${phase === 'ready' && canMove(town, n, m) ? '' : 'disabled'}>${icon(ico)}</button>`
  return `<div class="dpad" role="group" aria-label="Move">${b('n', 'up', 'North')}${b('w', 'left', 'West')}${b('z', 'wait', 'Wait')}${b('e', 'right', 'East')}${b('s', 'down', 'South')}</div>`
}

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(town.name)}</p><h2>Light the town</h2><p class="lede">Eight lamps, one night, and the wind does its rounds. Every lamp still burning after a turn adds to your glow.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'ready') {
    const n = night
    const fresh = n.t === 0
    const th = threat(town, n)
    const shielding = th.gusts.some((gst) => gst.by === 'you')
    let head, lede
    if (fresh) {
      head = 'Dusk'
      lede = coarse
        ? 'Tap a street to step that way, or swipe. Tap her to wait. Her pole lights the lamp she’s at and any beside her.'
        : 'Arrow keys or WASD to step, Space to wait, or click a street. Her pole lights the lamp she’s at and any beside her.'
    } else if (th.out.length) {
      head = 'Mind the wind'
      lede = `If she stays put, the wind takes ${plural(th.out.length, 'lamp')}. Gusts stop at houses, and at her: stand in the way to keep the lamps behind her lit.`
    } else if (shielding) {
      head = 'Standing firm'
      lede = 'She’s in the gust’s way: everything behind her stays lit.'
    } else if (!th.gusts.length && gustsFor(town, n.t + 2).length) {
      head = 'Wind getting up'
      lede = 'The dim arrows show where it’ll blow the turn after next.'
    } else {
      head = 'Your step'
      lede = 'Bright arrows: the gusts after this step. Dim arrows: the step after that.'
    }
    const challenge = shared && fresh ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend ended with ${shared.result.burning} of ${shared.result.of} lamps burning.</p>` : ''
    html = `<p class="kicker">${n.t + 1 < NIGHT ? 'Turn ' + (n.t + 1) + ' of ' + NIGHT : 'Last turn'} · ${clockAt(n.t)}</p><h2>${head}</h2><p class="lede">${lede}</p>${fresh ? specialTip() : ''}${challenge}`
    controls = dpad()
    if (mode === 'practice') controls += btn('undo', 'Step back', 'small', 'undo', fresh ? 'disabled' : '')
    if (shared && fresh) controls += btn('watchshared', 'Watch their night', '', 'eye')
    note = `<div class="legend"><span><i class="gust"></i>Wind after this step</span><span><i class="risk"></i>Lamp it’ll put out</span></div>`
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay · ${clockAt(watching.night.t)}</p><h2>${esc(watching.label)}</h2><p class="lede">The whole night, step by step.</p>`
    controls = `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4].map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`)).join('')}</div>` + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const verdict = r.burning === r.of ? 'Every lamp lit' : r.burning >= r.of - 2 ? 'A bright town' : r.burning >= r.of / 2 ? 'Half lit' : r.burning ? 'A dim dawn' : 'Dark till dawn'
    html = `<p class="kicker ${r.burning >= r.of - 2 ? '' : 'gold'}">${kick} · dawn</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Burning at dawn</span><span>${r.burning}/${r.of}</span></div><div><span>Most lit at once</span><span>${r.best}/${r.of}</span></div><div class="sum"><span>Glow, all night</span><span>${r.score}</span></div>${
      retry && counted?.done ? `<div><span>Your counted night</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += `<div class="row">${btn('undo', 'Step back', '', 'undo')}${btn('newpractice', 'New town', '', 'next')}</div>`
    else if (shared) controls += btn('watchshared', 'Watch their night', '', 'eye')
    note = mode === 'daily' ? `<span>A new town at midnight. ${retry ? 'Only your first night counts.' : ''}</span>` : ''
  }
  $('#call').innerHTML = html
  $('#controls').innerHTML = controls
  $('#note').innerHTML = note
  $('#note').hidden = !note
}

// ---------- sharing, sheets, toasts ----------

let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  const pic = await makePicture({
    source: canvas,
    title: ['Lamp', 'lighter'],
    accent: '#f4a640',
    logo: 'lamplighter',
    heading: mode === 'daily' ? 'Night of ' + prettyDay(day) : 'Practice town',
    score: result.score,
    unit: 'GLOW',
    detail: [result.burning + ' of ' + result.of + ' lamps at dawn', 'Most at once: ' + result.best],
    file: 'lamplighter-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: town.name + ' at dawn, with ' + result.burning + ' lamps still burning and ' + result.score + ' glow.',
    text: 'Lamplighter · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The town, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeLog(result.night.log)
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + '/' + code
  const text = shareText({ title: mode === 'daily' ? prettyDay(day) : 'Practice', score: result.score, burning: result.burning, of: result.of, url })
  share(text).then((how) => {
    if (how === 'copied') toast('Copied! Paste it to a friend.')
    else if (how === 'failed') open(`<h2 id="sheet-title" tabindex="-1" autofocus>Share</h2><p>Copy this:</p><textarea class="copy" readonly rows="6">${esc(text)}</textarea>`)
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
  write('lamplighter:seen-help', true)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>How to play</h2>
<p><b>Light the town.</b> Eight lamps stand dark at dusk. Walk the streets and keep as many burning as you can until dawn, ${NIGHT} turns later.</p>
<p><b>One step a turn.</b> Step north, south, east or west, or wait. Her pole lights the lamp she’s at and any lamp right beside her.</p>
<p><b>Then the wind takes its turn.</b> Each gust blows in from the edge of town along one street, putting out every lit lamp in its way, until it hits a house. Water doesn’t stop it.</p>
<p><b>You can see it coming.</b> Bright arrows at the edge show the gusts after your next step, with the lamps they’ll reach marked. Dim arrows show the step after that.</p>
<p><b>Stand in the way.</b> A gust stops at her, so every lamp behind her stays lit, and so does the one she’s standing at.</p>
<p><b>Glow.</b> After every turn, each lamp still burning adds one. Light them early and keep them lit.</p>
<p><b>Daily.</b> Everyone gets the same town and the same wind each day, and only your first night counts. Practice towns never run out, and there you can take a step back.</p>
<p><b>Keys.</b> Arrows or WASD step, Space waits.${mode === 'practice' ? ' Backspace or U steps back.' : ''}</p>`)
}

function stats() {
  const past = pastDays()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  const bright = past.filter((p) => p.burning >= p.of - 2).length
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Nights</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best</span></div></div>
${
  past.length
    ? `<p>The town was bright at dawn on <b>${bright}</b> of ${plural(past.length, 'night')}.</p><div class="ledger">` +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)} · ${p.burning}/${p.of} lit</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a night to start your record.</p>'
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
    case 'move':
      return move(b.dataset.m)
    case 'undo':
      return undo()
    case 'speed':
      speed = Number(b.dataset.v)
      return renderPanel()
    case 'skipintro':
      return toReady()
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return result && watch({ log: result.night.log }, 'Your night')
    case 'watchshared':
      return shared && watch(shared, 'Their night')
    case 'stopwatch':
      return stopWatching()
    case 'retry':
      retry = mode === 'daily'
      resetEffects()
      reset()
      return toReady()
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
      write('arcade:sound', soundOn)
      updateSoundButton()
      if (soundOn) sound('tick')
      return
  }
})

document.addEventListener('keydown', (e) => {
  if (sheet.open || e.target.closest?.('input, textarea')) return
  if (mode === 'practice' && (e.code === 'Backspace' || e.code === 'KeyU' || (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)))) {
    e.preventDefault()
    if (!e.repeat || e.code !== 'KeyU') undo()
    return
  }
  // Ctrl+Z and friends are never a move: on a counted night that would waste a turn.
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const m = KEYS[e.code]
  if (!m) return
  // Space and Enter on a focused button press that button instead.
  if (m === 'z' && e.code !== 'KeyZ' && e.code !== 'Period' && e.target.closest?.('button, a')) return
  if (phase === 'intro') {
    e.preventDefault()
    return toReady()
  }
  if (phase !== 'ready') return
  e.preventDefault()
  if (!e.repeat || m !== 'z') move(m)
})

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000)
  $('#reset').textContent = 'New town in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'ready') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s night")
}
const board = makeBoard({ game: 'lamplighter', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has lit today’s town yet.' })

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
if (!read('lamplighter:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__lamplighter = {
  state: () => ({ phase, mode, day, t: night.t, log: night.log, glow: night.glow, lit: [...night.lit], at: [night.x, night.y], score: result?.score ?? null, busy: !!anim }),
  move: (m) => move(m),
  undo: () => undo(),
  town: () => town,
}

// Shrink saves from long ago (see arcade/tidy.js).
setTimeout(() => tidy(), 5000)

