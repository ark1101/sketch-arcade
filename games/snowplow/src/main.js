// Snowplow: game flow, panels, input, saving and sharing.
import { makeTown, NX, NY, EDGES, nodeXY, dirBetween, blockEdges, BLOCKS, LOT_HOUSE } from './town.js'
import { cloneRun, move, blocked, drive, simulate, scoreRun, busPath, quickest, clock, END, HOME_POINTS, EARLY_POINTS, BUS_POINTS } from './plow.js'
import { encodeRoute, decodeRoute } from './codec.js'
import { paintGround, paintPlowed, paintDust } from './paint.js'
import { draw, updateEffects, resetEffects, plowAt, floatText, center } from './render.js'
import { AW, AH, ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, history as pastNights, streak, emojiMap, shareText, share } from './store.js'
import { sound, setSound, unlock, scrape, whoosh } from './audio.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'
import { specialOn } from '../../../arcade/specials.js'
import { makePicture } from '../../../arcade/card.js'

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
  stop: ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'],
  flake: ['....#....', '.#..#..#.', '..#.#.#..', '...###...', '#########', '...###...', '..#.#.#..', '.#..#..#.', '....#....'],
  bus: ['.#######.', '#########', '#.#.#.#.#', '#.#.#.#.#', '#########', '#########', '#########', '.##...##.', '.##...##.'],
  home: ['....#....', '...###...', '..#####..', '.#######.', '#########', '.##...##.', '.##.#.##.', '.##.#.##.', '.#######.'],
  clock: ['..#####..', '.#..#..#.', '#...#...#', '#...#...#', '#...###.#', '#.......#', '#.......#', '.#.....#.', '..#####..'],
  fuel: ['.####....', '.#..#.##.', '.#..#..#.', '.####..#.', '.####.#..', '.####.#..', '.####.#..', '.#####...', '#######..'],
}
ICONS.retry = ICONS.replay.map((row) => [...row].reverse().join(''))
ICONS.image = ['.........', '#########', '#.......#', '#.....#.#', '#...#...#', '#..###..#', '#.#####.#', '#########', '.........']
ICONS.back = ICONS.next.map((row) => [...row].reverse().join(''))
const iconPaths = {}
for (const [name, rows] of Object.entries(ICONS))
  iconPaths[name] = rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')
const icon = (name, size = 18) =>
  `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${iconPaths[name]}"/></svg>`
const btn = (act, label, cls = '', ico = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${ico ? icon(ico) : ''}${label}</button>`
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

const STORMS = { easing: 'Snow easing off', building: 'Snow getting heavier', steady: 'Steady snow', squalls: 'Snow squalls' }
const MIN_PER_SEC = 6 // minutes of night per second at 1x

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's run from the link: { route, result }
let town = null,
  ground = null,
  plowedLayer = null,
  dust = null
let phase = 'intro' // intro · plan · drive · bus · done
let route = [],
  plan = null, // the planned route, driven: { run, stop, why }
  undos = []
let result = null,
  shown = null, // the run on screen while driving: { run, res }
  watching = null, // { back: { phase, T } } while replaying
  T = 0,
  speed = 2,
  speedPicked = false,
  busAnim = null,
  introLeft = 0
let counted = null, // daily: the save of the first finished run
  retry = false
let cursor = null,
  ghost = null,
  drawing = null
// One sound switch for the whole arcade (each game used to keep its own).
let soundOn = read('arcade:sound') ?? read('snowplow:sound') ?? true
let lastFrame = performance.now()

// Each lot's street, for lighting houses as their street is cleared.
const lotEdge = new Int16Array(BLOCKS * 4)
for (let b = 0; b < BLOCKS; b++) blockEdges(b).forEach((e, k) => (lotEdge[b * 4 + k] = e))

const planning = () => phase === 'plan'
const head = () => plan.run.at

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
  plowedLayer = paintPlowed(town)
  dust = [0, 1, 2].map(paintDust)
  resetEffects()
  shared = null
  if (h.digs) {
    const r = decodeRoute(h.digs)
    const res = r && simulate(town, r)
    if (res && (target == null || res.score === target)) shared = { route: r, result: res }
    if (res && target == null) target = res.score
  }
  retry = false
  watching = null
  busAnim = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  setRoute([])
  undos = []
  if (counted?.done && counted.route) {
    const res = simulate(town, counted.route)
    if (res) return showDone(res, counted.route, { quiet: true })
    counted = null
  }
  if (counted?.draft) {
    const d = drive(town, counted.draft)
    setRoute(counted.draft.slice(0, d.stop))
  }
  startIntro()
}

function setRoute(r) {
  route = r
  plan = drive(town, route)
}

function startIntro() {
  phase = 'intro'
  T = 0
  introLeft = reduced ? 0 : 2.2
  ghost = null
  if (!introLeft) return toPlan()
  whoosh()
  render()
}

function toPlan() {
  phase = 'plan'
  T = 0
  introLeft = 0
  render()
}

// ---------- the route ----------

const REASONS = {
  fuel: 'Out of fuel. Pass the gas station to fill up.',
  time: 'That runs past 7:00. The bus leaves then.',
  long: 'That’s as long as a route can be.',
  closed: 'That street’s closed.',
  edge: '',
}

// Drive one more street, or say why not.
function step(d, quiet = false) {
  const why = blocked(town, plan.run, d)
  if (why) {
    if (!quiet && REASONS[why]) {
      sound('nope')
      toast(REASONS[why])
    }
    return false
  }
  route.push(d)
  move(town, plan.run, d)
  if (!quiet) sound('step')
  return true
}

function retract() {
  if (!route.length) return false
  setRoute(route.slice(0, -1))
  return true
}

// Extend the route to a node by the quickest way there.
function extendTo(n, stroke) {
  if (n === head()) return
  const dirs = quickest(town, plan.run, n)
  if (!dirs) return
  for (const d of dirs) {
    const why = blocked(town, plan.run, d)
    if (why) {
      if (!stroke.warned && REASONS[why]) {
        stroke.warned = true
        sound('nope')
        toast(REASONS[why])
      }
      return
    }
    route.push(d)
    move(town, plan.run, d)
  }
  sound('step')
}

function changed(before) {
  if (before.length === route.length && before.every((d, i) => d === route[i])) return
  undos.push(before)
  if (undos.length > 80) undos.shift()
  saveDraft()
  ghost = null
  renderPanel()
  renderBoard()
}

function undo() {
  if (!undos.length) return
  setRoute(undos.pop())
  saveDraft()
  sound('undo')
  ghost = null
  render()
}

function stepBack() {
  const before = route.slice()
  if (retract()) {
    sound('undo')
    changed(before)
  }
}

function clearRoute() {
  if (!route.length) return
  const before = route.slice()
  setRoute([])
  sound('undo')
  changed(before)
}

function saveDraft() {
  if (mode === 'daily' && !retry && !counted?.done) write(keyFor(day), { draft: route })
}

// Art pixel under the pointer, and the intersection near it.
function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [((e.clientX - r.left) / r.width) * AW, ((e.clientY - r.top) / r.height) * AH]
}
function nodeNear([x, y], reach) {
  const i = clamp(Math.round((x - 24) / 32), 0, NX - 1),
    j = clamp(Math.round((y - 24) / 32), 0, NY - 1)
  const [nx, ny] = nodeXY(j * NX + i)
  return Math.max(Math.abs(x - nx), Math.abs(y - ny)) <= reach ? j * NX + i : null
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (!planning() || e.button !== 0) return
  const n = nodeNear(artXY(e), 13)
  if (n == null) return
  canvas.setPointerCapture(e.pointerId)
  drawing = { id: e.pointerId, before: route.slice(), last: n }
  extendTo(n, drawing)
  e.preventDefault()
})
canvas.addEventListener('pointermove', (e) => {
  if (!planning()) return
  const xy = artXY(e)
  if (!drawing) {
    const n = e.pointerType === 'mouse' ? nodeNear(xy, 13) : null
    if (n !== cursor) {
      cursor = n
      ghost = n != null && n !== head() ? ghostTo(n) : null
    }
    return
  }
  if (e.pointerId !== drawing.id) return
  const n = nodeNear(xy, 10)
  if (n == null || n === drawing.last) return
  drawing.last = n
  const moves = plan.run.moves
  if (moves.length && n === moves[moves.length - 1].from) {
    // Dragging back along the last street takes it back off the route.
    retract()
    sound('undo')
  } else if (dirBetween(head(), n) >= 0) step(dirBetween(head(), n))
  else extendTo(n, drawing)
  renderMeters()
})
function endStroke() {
  if (!drawing) return
  const before = drawing.before
  drawing = null
  changed(before)
}
canvas.addEventListener('pointerup', endStroke)
canvas.addEventListener('pointercancel', endStroke)
canvas.addEventListener('pointerleave', () => {
  cursor = null
  ghost = null
})

// A pale preview of the quickest way from the plow to a node, with the time it gets there.
function ghostTo(n) {
  const dirs = quickest(town, plan.run, n)
  if (!dirs) return null
  const run = cloneRun(plan.run)
  const nodes = [run.at]
  let bad = null
  for (const d of dirs) {
    bad = blocked(town, run, d)
    if (bad) break
    move(town, run, d)
    nodes.push(run.at)
  }
  return { nodes, label: bad === 'fuel' ? 'NO FUEL' : bad === 'time' ? 'TOO LATE' : clock(run.t), bad: !!bad }
}

// Keyboard: arrows drive a street, Backspace takes one back.
canvas.addEventListener('keydown', (e) => {
  if (!planning()) return
  const dirs = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 }
  if (e.key in dirs) {
    const before = route.slice()
    step(dirs[e.key])
    changed(before)
    e.preventDefault()
  } else if (e.key === 'Backspace') {
    stepBack()
    e.preventDefault()
  }
})

// ---------- driving ----------

function go() {
  if (!planning()) return
  unlock()
  if (!route.length) {
    sound('nope')
    toast('Draw a route first: drag from the plow along the streets.')
    return
  }
  const res = simulate(town, route)
  if (!res) return
  result = res
  if (mode === 'daily' && !retry && !counted?.done) {
    counted = { route: route.slice(), done: true, score: res.score, homes: res.homes, of: res.of, bus: res.bus.onTime, early: res.earlyCount }
    write(keyFor(day), counted)
  }
  sound('go')
  startDrive(res)
}

function startDrive(res) {
  shown = { run: res.run, res }
  resetEffects()
  phase = 'drive'
  T = 0
  busAnim = null
  ghost = null
  cursor = null
  if (!speedPicked) speed = 2
  render()
}

function startBus() {
  const bus = shown.res.bus
  phase = 'bus'
  T = Math.max(T, END)
  busAnim = { path: bus.path, k: 0, onTime: bus.onTime, end: bus.onTime ? bus.path.length - 1 : (bus.stuckAt ?? 0) + 0.35, wait: 0 }
  sound('horn')
  render()
}

function finishBus() {
  if (watching) return stopWatching()
  showDone(result, route)
}

function showDone(res, r, { quiet = false } = {}) {
  result = res
  setRoute(r.slice())
  shown = { run: res.run, res }
  phase = 'done'
  T = Math.max(END, res.end)
  busAnim = res.bus.onTime ? { path: res.bus.path, k: res.bus.path.length - 1, onTime: true, end: res.bus.path.length - 1, wait: 0 } : null
  if (!res.bus.onTime) {
    const b = res.bus
    busAnim = { path: b.path, k: (b.stuckAt ?? 0) + 0.35, onTime: false, end: (b.stuckAt ?? 0) + 0.35, wait: 9 }
  }
  if (!quiet) sound(res.bus.onTime && res.homes / res.of >= 0.4 ? 'good' : res.bus.onTime ? 'okay' : 'bad')
  render()
  if (mode === 'daily' && counted?.done) board.finished(day, encodeRoute(counted.route))
}

// Things that happen as the clock passes them: streets cleared, homes dug
// out, early shifts made or missed, fuel stops.
function events(before, now) {
  const run = shown.run
  for (const m of run.moves) {
    if (m.t1 > before && m.t1 <= now) {
      if (m.fresh) {
        scrape()
        const homes = town.houses[m.e]
        if (homes) {
          const [x, y] = center(m.to),
            [fx, fy] = center(m.from)
          floatText((x + fx) / 2, (y + fy) / 2 - 8, '+' + homes * HOME_POINTS, '#ffe9a8')
          sound('home')
        }
        town.early.forEach((x, i) => {
          if (x.edge !== m.e || m.t1 > x.by) return
          const p = lotCenter(x.lot)
          floatText(p[0], p[1] - 14, '+' + EARLY_POINTS + ' ' + x.job.toUpperCase(), '#9ff0a8')
          sound('early')
        })
      }
      if (m.refuel) {
        const [x, y] = center(m.to)
        floatText(x, y - 12, 'FUEL', '#ffd24a')
        sound('fuel')
      }
    }
  }
  for (const x of town.early) {
    if (x.by > before && x.by <= now && !(run.firstAt[x.edge] >= 0 && run.firstAt[x.edge] <= x.by)) {
      const p = lotCenter(x.lot)
      floatText(p[0], p[1] - 14, 'LATE', '#ff8f80')
      sound('nope')
    }
  }
}
function lotCenter(lot) {
  const b = lot >> 2,
    k = lot & 3
  const [x, y] = nodeXY((b % (NX - 1)) + Math.floor(b / (NX - 1)) * NX)
  return [x + 4 + (k === 1 || k === 2 ? 18 : 6), y + 4 + (k >= 2 ? 18 : 6)]
}

// ---------- the loop ----------

let panelTimer = 0
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  if (phase === 'intro') {
    introLeft -= dt
    if (introLeft <= 0) toPlan()
  } else if (phase === 'drive') {
    const before = T
    const end = shown.run.t
    // Once the plow has finished, the clock hurries on to 7:00.
    T += dt * MIN_PER_SEC * (T >= end ? Math.max(8, speed * 4) : speed)
    events(before, Math.min(T, END))
    if (T >= END) {
      T = END
      startBus()
    }
  } else if (phase === 'bus') {
    const b = busAnim
    if (b.k < b.end) b.k = Math.min(b.end, b.k + dt * 3.2 * Math.max(1, speed / 2))
    else {
      b.wait += dt
      if (b.onTime && b.wait < dt * 1.5) sound('bell')
      if (!b.onTime && b.wait < dt * 1.5) sound('bad')
      if (b.wait > (b.onTime ? 0.6 : 1.4)) finishBus()
    }
    T = Math.min(T + dt * 6, END + 20)
  }
  if (phase === 'drive' || phase === 'bus') {
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.25
      renderBoard()
      renderRibbon()
      if (phase === 'drive') renderCall()
    }
  }

  const view = viewNow(now / 1000)
  updateEffects(dt, view)
  draw(g, view)
  requestAnimationFrame(frame)
}

function viewNow(sec) {
  const driving = phase === 'drive' || phase === 'bus' || phase === 'done'
  const run = driving ? shown.run : plan.run
  const at = driving ? T : 0
  let st
  if (driving) {
    st = plowAt(town, run, at)
    const m = st.cur >= 0 ? run.moves[st.cur] : null
    st.fresh = !!m?.fresh
  } else {
    st = { pos: center(town.depot), d: 0, moving: false, cur: -1, last: new Int16Array(EDGES).fill(-1) }
    if (phase === 'intro') {
      // Rolling out of the depot.
      const k = clamp(1 - introLeft / 1.6, 0, 1)
      const [x, y] = center(town.depot)
      st.pos = [x, y - 14 + 14 * k]
      st.d = 2
      st.moving = k < 1
    } else if (route.length) {
      st.pos = center(plan.run.at)
      st.d = plan.run.moves[plan.run.moves.length - 1].d
    }
  }
  // Houses with their lights on: dug out by now, or on the planned route.
  const lit = []
  for (let lot = 0; lot < BLOCKS * 4; lot++) {
    if (town.lots[lot] !== LOT_HOUSE) continue
    const f = run.firstAt[lotEdge[lot]]
    if (f >= 0 && (!driving || f <= at)) lit.push(lot)
  }
  const early = town.early.map((x) => {
    const f = run.firstAt[x.edge]
    const made = f >= 0 && f <= x.by
    if (!driving) return made ? 'ok' : 'wait'
    if (made && f <= at) return 'ok'
    return at > x.by ? 'late' : 'wait'
  })
  let bus = null
  if (busAnim && (phase === 'bus' || phase === 'done')) {
    const p = busAnim.path
    const k = Math.min(busAnim.k, p.length - 1)
    const i = Math.min(Math.floor(k), Math.max(0, p.length - 2)),
      f = k - i
    const a = center(p[i]),
      b = center(p[Math.min(i + 1, p.length - 1)])
    bus = {
      pos: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f],
      d: p.length > 1 ? Math.max(0, dirBetween(p[i], p[Math.min(i + 1, p.length - 1)])) : 2,
      stuck: !busAnim.onTime && busAnim.k >= busAnim.end,
    }
  }
  let busLine = null
  if (planning()) {
    const bp = busPath(town, plan.run)
    if (bp.onTime) busLine = bp.path
  }
  let label = null
  if (phase === 'intro') label = { text: '4:00 AM · ' + town.name.toUpperCase() }
  else if (phase === 'bus' || (phase === 'drive' && T >= shown.run.t && T > END - 30)) label = { text: '7:00 · BUS LEAVES', color: '#ffd24a' }
  else if (phase === 'done' && !shown.res.bus.onTime) label = { text: 'BUS STUCK', color: '#ff8f80', bg: '#4a1f24' }
  else if (phase === 'done') label = { text: 'SCHOOL’S OPEN', color: '#9ff0a8', bg: '#1f3a2c' }
  return {
    town,
    ground,
    plowed: plowedLayer,
    dust,
    T: phase === 'intro' ? 0 : at,
    now: sec,
    run,
    plow: st,
    showPlow: true,
    lit,
    early,
    bus,
    busLine,
    route: planning() ? plan.run : phase === 'drive' ? run : null,
    routeFrom: phase === 'drive' ? Math.max(0, st.cur) : null,
    head: planning() ? plan.run.at : null,
    cursor: planning() ? cursor : null,
    ghost: planning() ? ghost : null,
    label: label && { ...label, text: label.text.replace('’', "'") },
    overlays: true,
    reduced,
  }
}

// ---------- watching a run ----------

function watch(res, label) {
  watching = { back: { phase }, label }
  startDrive(res)
}

function stopWatching() {
  const back = watching.back
  watching = null
  if (back.phase === 'plan') {
    phase = 'plan'
    T = 0
    busAnim = null
    shown = null
    resetEffects()
    return render()
  }
  showDone(result, route, { quiet: true })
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
  $('#day').innerHTML = icon('flake', 15) + (mode === 'daily' ? 'Snow of ' + prettyDay(day) : 'Practice town')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New town', 'small')
}

function renderRibbon() {
  const t = phase === 'plan' || phase === 'intro' ? 0 : T
  $('#place').textContent = town.name + ' · ' + clock(Math.min(t, END + 20))
  $('#clock').textContent = STORMS[town.storm]
}

// The numbers for the board: from the plan while planning, from the clock while driving.
function tally() {
  if (phase === 'plan' || phase === 'intro') return { ...scoreRun(town, plan.run), live: false }
  const res = shown.res
  if (phase === 'done') return { ...res, live: false }
  const run = shown.run
  let homes = 0
  for (let e = 0; e < EDGES; e++) if (run.firstAt[e] >= 0 && run.firstAt[e] <= T) homes += town.houses[e]
  const early = town.early.map((x) => run.firstAt[x.edge] >= 0 && run.firstAt[x.edge] <= Math.min(T, x.by))
  return { ...res, homes, early, earlyCount: early.filter(Boolean).length, live: true }
}

function renderBoard() {
  const s = tally()
  const pct = Math.round((s.homes / s.of) * 100)
  const at = phase === 'plan' || phase === 'intro' ? null : T
  const earlies = town.early
    .map((x, i) => {
      const ok = s.early[i]
      const late = !ok && (at == null ? false : at > x.by)
      const st = ok ? 'ok' : late ? 'late' : 'wait'
      return `<i class="early ${st}" title="${esc(x.job)} · ${ok ? 'out on time' : late ? 'late' : 'needs out by ' + clock(x.by)}">${clock(x.by)}</i>`
    })
    .join('')
  const busOk = phase === 'plan' || phase === 'intro' ? s.bus.onTime : phase === 'done' ? s.bus.onTime : null
  const busText = busOk == null ? 'Leaves 7:00' : busOk ? (phase === 'done' ? 'Made it' : 'Way clear') : phase === 'done' ? 'Stuck' : 'No way through'
  $('#board').innerHTML = `<div class="board-head"><span>${esc(town.name)}</span><strong>${s.live ? '' : s.score}<small>${s.live ? '' : 'pts'}</small></strong></div>
<ul>
<li><span class="lbl">Homes</span><span class="bar"><i style="width:${pct}%"></i></span><b>${s.homes}<small>/${s.of}</small></b></li>
<li><span class="lbl">Early shifts</span><span class="earlies">${earlies}</span><b>${s.earlyCount}/3</b></li>
<li><span class="lbl">School bus</span><span class="busstate ${busOk == null ? '' : busOk ? 'ok' : 'stuck'}">${icon('bus', 14)} ${busText}</span></li>
</ul>`
}

function metersHtml() {
  const run = plan.run
  const pct = Math.round((run.t / END) * 100)
  const fuel = run.fuel
  return `<div class="meter"><span>${icon('clock', 14)} Done by</span><span class="bar time"><i style="width:${pct}%"></i></span><b>${clock(run.t)}</b></div>
<div class="meter"><span>${icon('fuel', 14)} Fuel</span><span class="blocks">${'<i class="on"></i>'.repeat(fuel)}${'<i></i>'.repeat(town.tank - fuel)}</span><b>${fuel}</b></div>`
}
function renderMeters() {
  const m = $('#call .meters')
  if (m) m.innerHTML = metersHtml()
}

const speedRow = () =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${btn('skip', 'Skip', 'small', 'ff')}</div>`

function renderCall() {
  if (phase !== 'drive') return
  const left = Math.max(0, Math.ceil(shown.run.t - T))
  const k = $('#call .kicker')
  if (k) k.textContent = (watching ? watching.label : 'Plowing') + ' · ' + clock(T)
  const l = $('#call .lede')
  if (l) l.textContent = T >= shown.run.t ? 'Route finished. Waiting for the bus at 7:00.' : `${left} minute${left === 1 ? '' : 's'} of route to go.`
}

// Today's special, if it's a special day.
function specialTip() {
  const sp = mode === 'daily' && town.salt ? specialOn('snowplow', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> It’s snowing harder tonight, but the first ${town.salt} streets you clear get salted and stay clear till morning. Plow the busy ones first.</p>` : ''
}

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  const legend = `<div class="legend"><span><i class="fresh"></i>New snow</span><span><i class="again"></i>Already clear</span><span><i class="busline"></i>Bus’s way</span></div>`
  if (phase === 'intro') {
    html = `<p class="kicker">4:00 AM · ${STORMS[town.storm]}</p><h2>Snowed in</h2><p class="lede">${esc(town.name)} woke up under ${avgDepth()} centimetres of snow, and it’s still coming down. The school bus leaves at 7:00.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'plan') {
    const challenge = shared ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend dug out ${shared.result.homes} homes here.</p>` : ''
    const fuelTip = plan.run.fuel <= 3 && plan.run.at !== town.gas ? `<p class="tip"><b>Fuel’s low.</b> Swing by the gas station to fill the tank.</p>` : ''
    html = `<p class="kicker">4:00 AM · ${STORMS[town.storm]}</p><h2>Plan the plow’s route</h2><p class="lede">Drag from the plow along the streets. Every street you clear digs out the homes on it. The bus needs a clear way from its garage to school by 7:00.</p>${specialTip()}${fuelTip}${challenge}<div class="meters">${metersHtml()}</div>`
    controls = btn('go', 'Start plowing', 'primary', 'play') + `<div class="row">${btn('undo', 'Undo', '', 'undo')}${btn('back', 'Back', '', 'back')}${btn('clear', 'Clear', '', 'trash')}</div>`
    if (shared) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = legend
  } else if (phase === 'drive') {
    html = `<p class="kicker">${watching ? esc(watching.label) : 'Plowing'} · ${clock(T)}</p><h2>${watching ? 'Replay' : 'Out on the roads'}</h2><p class="lede"></p>`
    controls = speedRow() + (watching ? btn('stopwatch', 'Stop watching', '', 'stop') : '')
  } else if (phase === 'bus') {
    html = `<p class="kicker gold">7:00 AM</p><h2>The bus leaves</h2><p class="lede">${shown.res.bus.onTime ? 'Clear road all the way to school.' : 'The road to school is still snowed in.'}</p>`
    controls = speedRow()
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : '7:00 AM · ' + prettyDay(day)
    const pct = Math.round((r.homes / r.of) * 100)
    const verdict = !r.bus.onTime ? 'Snow day!' : pct >= 45 && r.earlyCount === 3 ? 'Town’s open' : pct >= 40 ? 'Roads clear' : 'The bus made it'
    html = `<p class="kicker ${r.bus.onTime ? '' : 'bad'}">${kick}</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Homes dug out · ${r.homes} × ${HOME_POINTS}</span><span>${r.homes * HOME_POINTS}</span></div><div><span>Early shifts · ${r.earlyCount} of 3 × ${EARLY_POINTS}</span><span>${r.earlyCount * EARLY_POINTS}</span></div><div><span>School bus ${r.bus.onTime ? 'on time' : 'stuck'}</span><span>${r.bus.onTime ? BUS_POINTS : 0}</span></div><div class="sum"><span>Total</span><span>${r.score}</span></div>${
      retry && counted?.done ? `<div><span>Your counted run</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) : ''}`
    if (!r.bus.onTime) html += `<p class="tip"><b>No bus today.</b> The kids are thrilled, but it costs you ${BUS_POINTS} points.</p>`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New town', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = mode === 'daily' ? `<span>A new town snows in at midnight. ${retry ? 'Only your first run counts.' : ''}</span>` : ''
  }
  $('#call').innerHTML = html
  $('#controls').innerHTML = controls
  $('#note').innerHTML = note
  $('#note').hidden = !note
  renderCall()
}

function avgDepth() {
  let n = 0,
    sum = 0
  for (let e = 0; e < EDGES; e++)
    if (town.open[e]) {
      n++
      sum += town.depth[e]
    }
  return Math.round(sum / n)
}

// ---------- sharing, sheets, toasts ----------

// The run as a picture, to save or share: the map as it ended, framed.
let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  const pic = await makePicture({
    source: canvas,
    title: ['Snow', 'plow'],
    accent: '#ffd36b',
    logo: 'snowplow',
    heading: (mode === 'daily' ? 'Snow day of ' + prettyDay(day) : 'Practice town'),
    score: result.score,
    unit: 'PTS',
    detail: [result.homes + ' of ' + result.of + ' homes dug out', result.bus.onTime ? 'Bus on time' : 'Bus late'],
    file: 'snowplow-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: 'The town after the plow, and ' + result.score + ' points.',
    text: 'Snowplow · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The town, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeRoute(route)
  const check = simulate(town, decodeRoute(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (check?.score === result.score ? '/' + code : '')
  const text = shareText({
    title: mode === 'daily' ? prettyDay(day) : 'Practice',
    homes: result.homes,
    of: result.of,
    bus: result.bus.onTime,
    early: result.earlyCount,
    score: result.score,
    map: emojiMap(town, result.run),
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
  write('snowplow:seen-help', true)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>How to play</h2>
<p><b>It snowed all night.</b> You have one plow, from 4:00 until the school bus leaves at 7:00. Plan its route to dig out as much of town as you can.</p>
<p><b>Draw the route.</b> Drag from the plow along the streets. Tap any corner to drive there the quickest way. Drag back along your line to take streets off it.</p>
<p><b>Time.</b> A clear road takes 2 minutes, snow takes 4, and deep drifts take 6. The snow keeps falling, so streets you haven’t plowed get slower as the night goes on, and cleared ones slowly fill back in.</p>
<p><b>Fuel.</b> Every street uses one block of fuel. Passing the gas station fills the tank, which takes ${3} minutes.</p>
<p><b>Homes.</b> Every house on a street you clear lights up: ${HOME_POINTS} points each.</p>
<p><b>Early shifts.</b> Three people need to get out early. Clear their street by the time on their tag for ${EARLY_POINTS} points each.</p>
<p><b>The bus.</b> At 7:00 the bus leaves its garage for school, and it needs cleared streets all the way. Make it for ${BUS_POINTS} points.</p>
<p><b>Daily.</b> Everyone gets the same town each day, and only your first run counts. Practice towns never run out.</p>
<p><b>Keys.</b> Arrows drive one street, Backspace takes one back, Ctrl+Z undoes, Enter starts the plow.</p>`)
}

function stats() {
  const past = pastNights()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  const buses = past.filter((p) => p.bus).length
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Nights</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best</span></div></div>
${
  past.length
    ? `<p>The bus made it on <b>${buses}</b> of your ${past.length} night${past.length === 1 ? '' : 's'}.</p><div class="ledger">` +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)} · ${p.homes} homes${p.bus ? '' : ' · bus stuck'}</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a night’s plowing to start your record.</p>'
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
    case 'back':
      return stepBack()
    case 'clear':
      return clearRoute()
    case 'speed':
      speed = Number(b.dataset.v)
      speedPicked = true
      return renderPanel()
    case 'skip':
      if (phase === 'drive') {
        events(T, END)
        T = END
        startBus()
      } else if (phase === 'bus') busAnim.k = busAnim.end
      return
    case 'skipintro':
      return toPlan()
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return watch(result, 'Your run')
    case 'watchshared':
      if (!shared) return
      if (phase === 'plan') {
        // Watching from the planning screen comes back to it.
        watching = { back: { phase: 'plan' }, label: 'Their run' }
        return startDrive(shared.result)
      }
      return watch(shared.result, 'Their run')
    case 'stopwatch':
      return stopWatching()
    case 'retry':
      retry = mode === 'daily'
      resetEffects()
      busAnim = null
      result = null
      setRoute([])
      undos = []
      return toPlan()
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
  $('#reset').textContent = 'New town in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'drive' && phase !== 'bus') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (!who || !shared) return
  if (phase !== 'plan') return watch(shared.result, who + "'s run")
  watching = { back: { phase: 'plan' }, label: who + "'s run" }
  startDrive(shared.result)
}
const board = makeBoard({ game: 'snowplow', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has plowed today’s town yet.' })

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
if (!read('snowplow:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__snowplow = {
  state: () => ({ phase, T, mode, day, route: route.length, at: plan.run.at, clock: plan.run.t, fuel: plan.run.fuel, score: result?.score ?? null, depot: town.depot, gas: town.gas, garage: town.garage, school: town.school }),
  town: () => town,
  plan: () => scoreRun(town, plan.run),
}
