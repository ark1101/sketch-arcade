// Minnow: game flow, steering live, the swim, panels, saving and sharing.
import { makeReef, AW, AH, SIBLINGS, RIDGES } from './reef.js'
import { newSwim, step, stepLog, play, scoreOf, recorder, TPS, LIMIT, DART_COOL } from './swim.js'
import { encodeLog, decodeLog } from './codec.js'
import { paintReef } from './paint.js'
import { draw } from './render.js'
import { updateEffects, resetEffects, calm, busy, floatText, burst, ripple, popBubble, gulp, welcome, bubbleAt } from './effects.js'
import { aim, lift, isTap, ahead, DART_PATIENCE } from './steer.js'
import { before, closeCalls, familyNames, story, tips } from './family.js'
import { careful } from './solver.js'
import { STEPS, pic } from './help.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, finishedSave, history as pastDays, streak, shareText, share } from './store.js'
import { sound, chirp, chime, unlock, swoosh, bubble } from './audio.js'
import { soundButton } from '../../../arcade/lib/soundbutton.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'
import { specialOn } from '../../../arcade/specials.js'
import { tidy } from '../../../arcade/tidy.js'
import { makePicture } from '../../../arcade/card.js'
import { howTo, playSteps, nextMachine, listenForNext } from '../../../arcade/lib/parts.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#map')
const g = ctx2d(canvas)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse = matchMedia('(pointer: coarse)').matches
const TOTAL = SIBLINGS + 1
calm(reduced)

// 9 x 9 pixel icons.
const ICONS = {
  play: ['..#......', '..##.....', '..###....', '..####...', '..#####..', '..####...', '..###....', '..##.....', '..#......'],
  ff: ['.........', '#...#....', '##..##...', '###.###..', '########.', '###.###..', '##..##...', '#...#....', '.........'],
  undo: ['..#......', '.##......', '#######..', '.##....#.', '..#....#.', '.......#.', '......#..', '..####...', '.........'],
  trash: ['...###...', '#########', '.........', '.#######.', '.#.#.#.#.', '.#.#.#.#.', '.#.#.#.#.', '.#######.', '.........'],
  eye: ['.........', '..#####..', '.#.....#.', '#...#...#', '#..###..#', '#...#...#', '.#.....#.', '..#####..', '.........'],
  help: ['..#####..', '.##...##.', '.....##..', '....##...', '...##....', '...##....', '.........', '...##....', '...##....'],
  stats: ['.........', '......##.', '......##.', '...##.##.', '...##.##.', '##.##.##.', '##.##.##.', '##.##.##.', '########.'],
  replay: ['...####..', '#.#....#.', '##......#', '###.....#', '........#', '#.......#', '#......#.', '.#....#..', '..####...'],
  share: ['....#....', '...###...', '..#.#.#..', '....#....', '....#....', '#...#...#', '#.......#', '#.......#', '#########'],
  next: ['.........', '.....#...', '.....##..', '########.', '#########', '########.', '.....##..', '.....#...', '.........'],
  arcade: ['...###...', '...###...', '....#....', '....#....', '....#....', '.#######.', '##.....##', '#########', '.........'],
  stop: ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'],
  fish: ['.........', '.........', '...####.#', '..######.', '.#.#####.', '..######.', '...####.#', '.........', '.........'],
}
ICONS.retry = ICONS.replay.map((row) => [...row].reverse().join(''))
ICONS.image = ['.........', '#########', '#.......#', '#.....#.#', '#...#...#', '#..###..#', '#.#####.#', '#########', '.........']
const iconPaths = {}
for (const [name, rows] of Object.entries(ICONS))
  iconPaths[name] = rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')
const icon = (name, size = 18) =>
  `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${iconPaths[name]}"/></svg>`
const btn = (act, label, cls = '', ico = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${ico ? icon(ico) : ''}${label}</button>`
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const mmss = (ticks) => {
  const s = Math.max(0, Math.ceil(ticks / TPS))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's swim from the link: { log, result }
let reef = null,
  base = null,
  names = [] // everyone's name, yours first
let phase = 'intro' // intro · ready · run · paused · end · done · watch
let swim = null,
  rec = null,
  result = null
let acc = 0,
  speed = 1,
  introLeft = 0,
  endLeft = 0, // the last moment of a swim, before its results
  arrived = 0 // when the reef came up, for the opening's labels
let watching = null // { swim, log, i, label, back, over }
let counted = null,
  retry = false,
  told = null, // how it went for each fish (family.js), once it's over
  better = null // a careful swim of the same reef, to compare: { score, home, log }
let lastFrame = performance.now()
let savedAt = 0

// Input: the pointer held on the map, or the spot a quick tap asked for, or the
// arrow keys held; and a dart waiting for its tick.
let pointer = null // { id, touch, x, y, since, from: [x, y] }
let goal = null // [x, y] on the art
const keys = new Set()
let dartFor = 0 // how many ticks a dart may still wait
let wantedHook = null // tests can drive the minnow: (swim) => { to, dart }

// ---------- the reef ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  reef = makeReef(mode === 'daily' ? day : 'practice:' + seedId)
  base = paintReef(reef)
  names = familyNames(reef)
  better = null
  resetEffects()
  shared = null
  if (h.digs) {
    const log = decodeLog(h.digs)
    const res = log && play(reef, log)
    if (res?.finished && (target == null || res.score === target)) shared = { log, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  letGo()
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.done && !counted.log) {
    // Finished on the old drawn-path Minnow: that score stands, and this one's for fun.
    retry = true
  } else if (counted?.log) {
    const res = play(reef, counted.log, counted.done ? LIMIT : counted.tick || 0)
    if (res) {
      swim = res.swim
      rec = recorder(counted.log)
      if (counted.done) return finish({ ...res, log: counted.log }, { quiet: true })
      // A swim that was cut short picks up where it stopped.
      phase = 'ready'
      arrived = -9e9
      render()
      if (swim.tick > 0) toast('Your swim is paused where you left it.')
      return
    }
    counted = null
    reset()
  }
  startIntro()
}

function reset() {
  swim = newSwim(reef)
  rec = recorder()
  result = null
  told = null
  acc = 0
  savedAt = 0
  secondsSaid = 0
  letGo()
}

function startIntro() {
  phase = 'intro'
  arrived = reduced ? -9e9 : performance.now()
  introLeft = reduced ? 0 : 1.6
  if (!introLeft) return toReady()
  render()
}

function toReady() {
  phase = 'ready'
  introLeft = 0
  render()
}

// ---------- input ----------

const live = () => phase === 'ready' || phase === 'run'
function begin() {
  if (phase !== 'ready') return
  unlock()
  phase = 'run'
  acc = 0
  sound('go')
  render()
}
function letGo() {
  pointer = null
  goal = null
  keys.clear()
  dartFor = 0
}

function steer(e) {
  goal = null
  pointer = { id: e.pointerId, touch: e.pointerType === 'touch', x: e.clientX, y: e.clientY, since: performance.now(), from: [e.clientX, e.clientY] }
  begin()
}
canvas.addEventListener('pointerdown', (e) => {
  unlock()
  // Steering again is how you'd expect to carry on from a pause.
  if (phase === 'paused' && e.button === 0) pauseRun(false)
  if (!live()) return
  // The right button, or a second finger while one's down, darts.
  if (e.button === 2 || (pointer && e.pointerId !== pointer.id)) return dart()
  if (e.button !== 0) return
  try {
    canvas.setPointerCapture(e.pointerId)
  } catch {
    /* a synthetic pointer */
  }
  steer(e)
  e.preventDefault()
})
function followPointer(e) {
  if (e.pointerType === 'mouse') {
    // A second mouse button doesn't get a pointerdown of its own while another
    // is held: it arrives here, as a move that says which button changed.
    if (e.button === 2 && e.buttons & 2) dart()
    if (e.button === 0) {
      if (!(e.buttons & 1)) endPointer(e)
      else if (!pointer && live()) steer(e)
    }
  }
  if (pointer && e.pointerId === pointer.id) {
    pointer.x = e.clientX
    pointer.y = e.clientY
  }
}
canvas.addEventListener('pointermove', followPointer)
function endPointer(e) {
  if (!pointer || e.pointerId !== pointer.id) return
  const p = pointer
  pointer = null
  // A quick tap: swim there, though the finger's gone.
  if (e.type !== 'pointercancel' && phase === 'run' && isTap(performance.now() - p.since, Math.hypot(p.x - p.from[0], p.y - p.from[1]))) goal = aim({ ...p, touch: false }, 0, canvas.getBoundingClientRect())
}
canvas.addEventListener('pointerup', endPointer)
canvas.addEventListener('pointercancel', endPointer)
// Chrome drops the map's hold on the mouse once the right button's been pressed
// too. Follow it wherever it goes, or letting go off the map is never heard.
window.addEventListener('pointermove', (e) => pointer?.id === e.pointerId && e.target !== canvas && followPointer(e))
window.addEventListener('pointerup', (e) => e.target !== canvas && endPointer(e))
canvas.addEventListener('contextmenu', (e) => e.preventDefault())

// The buttons act as they're pressed, not when they're let go. That's quicker,
// and with one finger already steering, a phone never turns a second finger's
// tap into a click at all. A second finger anywhere else on the page darts too.
document.addEventListener('pointerdown', (e) => {
  if (e.target === canvas || e.button !== 0 || sheet.open) return
  const act = e.target.closest?.('[data-act], [data-next], a')?.dataset.act
  const second = pointer?.touch && e.pointerId !== pointer.id
  if (act === 'dart') dart()
  else if (second && act === 'pause') pauseRun(true)
  else if (second && !e.target.closest('button, a')) dart()
})

const KEY_DIRS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] }
// Where the minnow should swim this tick, or null to hover.
function wanted() {
  if (wantedHook) {
    const w = wantedHook(swim)
    if (w.dart) dartFor = 1
    return w.to
  }
  if (pointer) return aim(pointer, performance.now(), canvas.getBoundingClientRect())
  let kx = 0,
    ky = 0
  for (const k of keys) {
    const d = KEY_DIRS[k]
    if (d) {
      kx += d[0]
      ky += d[1]
    }
  }
  if (kx || ky) {
    goal = null
    return [clamp(swim.x + kx * 20, 2, AW - 2), clamp(swim.y + ky * 20, 2, AH - 2)]
  }
  if (goal && Math.hypot(goal[0] - swim.x, goal[1] - swim.y) < 1.5) goal = null
  return goal
}

function dart() {
  if (!live()) return
  begin()
  // Too soon after the last one? A moment early is near enough, and waits.
  if (swim.cool > DART_PATIENCE) return
  dartFor = DART_PATIENCE + 1
}

function pauseRun(on) {
  if (on && phase === 'run') {
    phase = 'paused'
    letGo()
  } else if (!on && phase === 'paused') phase = 'run'
  else return
  render()
}

// ---------- swimming ----------

function events(s, loud) {
  for (const ev of s.events) {
    const name = (names[ev.id] || '').toUpperCase()
    if (ev.type === 'join') {
      floatText(ev.x, ev.y - 13, 'FOUND ' + name, '#ffe08a')
      popBubble(ev.x, ev.y)
      if (loud) chirp(s.fish.length - 1)
    } else if (ev.type === 'home') {
      floatText(ev.x, ev.y + 14, name + ' +100', '#ffd6f8')
      welcome(reef.home.x, reef.home.y)
      if (loud) chime(s.home)
    } else if (ev.type === 'eaten') {
      floatText(ev.x, ev.y - 12, 'LOST ' + name, '#ff9c9c')
      gulp(ev.x, ev.y)
      if (loud) {
        sound('snap')
        bubble()
      }
    } else if (ev.type === 'spot') {
      if (loud) {
        sound('spot')
        swoosh()
      }
    } else if (ev.type === 'dart') {
      ripple(ev.x, ev.y, 3, 16, '#dcfaff')
      burst(ev.x, ev.y, '#dcfaff', 7)
      if (loud) swoosh()
    }
  }
  s.events.length = 0
}
// The bits the swim itself doesn't shout about: a strike that missed, and the
// bubbles a dart leaves behind.
function asides(was, s, loud) {
  for (const c of closeCalls(was, reef, s)) {
    floatText(c.x, c.y - 12, 'PHEW!', '#9dffd8')
    ripple(c.x, c.y, 6, 14, '#9dffd8', 0.4)
    if (loud) sound('phew')
  }
  if (s.dart > 0 && s.tick % 2) for (const m of s.fish) if (m.state === 'swim') bubbleAt(m.x, m.y)
}
let secondsSaid = 0
// The last ten seconds tick by, the last three of them louder.
function countDown(s, loud) {
  const left = Math.ceil((LIMIT - s.tick) / TPS)
  if (left > 10 || left < 1 || left === secondsSaid) return
  secondsSaid = left
  if (loud) sound(left > 3 ? 'late' : 'last')
}

// One tick of the swim. True when it's over.
function tickRun() {
  let to = wanted()
  const go = dartFor > 0 && swim.cool === 0
  if (go && !to && swim.tx == null) to = goal = ahead(swim)
  const cmd = rec.note(swim.tick + 1, to, go)
  dartFor = go ? 0 : Math.max(0, dartFor - 1)
  const was = before(swim)
  const why = step(reef, swim, cmd)
  asides(was, swim, true)
  events(swim, true)
  countDown(swim, true)
  if (why === 'ridge') {
    sound('pause')
    floatText(swim.x, swim.y - 14, swim.ridge >= RIDGES ? 'LAST RIDGE!' : 'FIRST RIDGE!', '#ffffff')
    const k = $('#call .kicker')
    if (k) k.textContent = whereNow()
  }
  if (swim.tick - savedAt >= 60) saveRun()
  if (why === 'done') {
    finish({ ...play(reef, rec.log, swim.tick), log: rec.log })
    return true
  }
  return false
}

function saveRun() {
  if (mode !== 'daily' || retry || counted?.done || !swim.tick || finishedSave(day)) return
  savedAt = swim.tick
  write(keyFor(day), { log: rec.log, tick: swim.tick })
}

// Whether this swim is the one that counts. If another tab got there first,
// that swim stands and this one was for fun.
function firstToFinish() {
  if (mode !== 'daily' || retry || counted?.done) return false
  const first = finishedSave(day)
  if (!first) return true
  counted = first
  retry = true
  return false
}

let record = false // this swim beat every earlier day's
function finish(res, { quiet = false } = {}) {
  result = res
  letGo()
  told = story(reef, res.log)
  const first = firstToFinish()
  const counts = mode === 'daily' && !retry
  const others = counts ? pastDays().filter((p) => p.day !== day) : []
  record = others.length > 0 && res.score > Math.max(...others.map((p) => p.score))
  if (first) {
    counted = { log: res.log, tick: res.swim.tick, done: true, score: res.score, home: res.home }
    write(keyFor(day), counted)
  }
  if (quiet) return settle()
  // It's saved. A moment to see it end, then the results.
  phase = 'end'
  endLeft = record ? 1.8 : 1.3
  const cue = target != null && res.score > target ? 'good' : res.home >= 4 ? 'good' : res.home >= 2 ? 'okay' : 'bad'
  setTimeout(
    () => {
      sound(record ? 'best' : cue)
      if (record && phase === 'end') cheer()
    },
    res.home ? 350 : 0,
  )
  renderBoard()
  renderRibbon()
}
// Better than any day before it: gold all over the reef.
function cheer() {
  floatText(AW / 2, AH / 2, 'YOUR BEST YET!', '#ffe08a')
  for (const [x, y] of [[60, 120], [180, 110], [120, 170], [50, 210], [195, 205]]) {
    burst(x, y, '#ffe08a', 12, 44)
    ripple(x, y, 3, 22, '#ffe08a', 0.7)
  }
}
function settle() {
  phase = 'done'
  swim = result.swim
  render()
  if (mode === 'daily' && counted?.done && counted.log) board.finished(day, encodeLog(counted.log))
  lookForBetter()
}

// How a careful swim of the same reef goes, worked out a piece at a time so the
// page never stalls. It's only looked at once your own swim is over.
let looking = null
function lookForBetter() {
  if (better || looking === reef) return
  const of = (looking = reef)
  const work = careful(of)
  const piece = () => {
    if (reef !== of) return
    const until = performance.now() + 6
    let r
    do r = work.next()
    while (!r.done && performance.now() < until)
    if (!r.done) return void setTimeout(piece, 24)
    looking = null
    better = r.value
    tellBetter()
  }
  setTimeout(piece, 400)
}

// ---------- watching a swim ----------

function watch(src, label) {
  watching = { swim: newSwim(reef), log: src.log, i: 0, label, back: phase, over: false }
  resetEffects()
  secondsSaid = 0
  phase = 'watch'
  speed = 2
  render()
}
function tickWatch(loud) {
  const w = watching
  const was = before(w.swim)
  let why
  ;[w.i, why] = stepLog(reef, w.swim, w.log, w.i)
  asides(was, w.swim, loud)
  events(w.swim, loud)
  countDown(w.swim, loud)
  if (why === 'done') {
    w.over = true
    renderPanel()
    return true
  }
  return false
}
function stopWatching() {
  const back = watching.back
  watching = null
  resetEffects()
  phase = back
  render()
}

// ---------- the loop ----------

let panelTimer = 0,
  drawnAt = 0
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  const moving = phase === 'run' || (phase === 'watch' && !watching.over)
  if (phase === 'intro') {
    introLeft -= dt
    if (introLeft <= 0) toReady()
  } else if (phase === 'end') {
    endLeft -= dt
    if (endLeft <= 0) settle()
  } else if (moving) {
    acc += dt * TPS * (phase === 'watch' ? speed : 1)
    let n = Math.floor(acc)
    acc -= n
    while (n-- > 0) if (phase === 'run' ? tickRun() : tickWatch(speed <= 2)) break
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.2
      renderBoard()
      renderRibbon()
    }
    if (phase === 'run') coolButton()
  }
  updateEffects(dt)
  // The swim ticks 30 times a second, so there's nothing new to draw oftener. Waiting or
  // finished, the water only needs a dozen. Under a sheet, nothing.
  const every = moving || phase === 'intro' || phase === 'end' || busy() ? 31 : 82
  if (now - drawnAt < every - 4 || (sheet.open && drawnAt)) return
  drawnAt = now
  const s = phase === 'watch' ? watching.swim : swim
  draw(g, {
    f: reef,
    base,
    swim: s,
    now: now / 1000,
    moving,
    intro: phase === 'intro',
    planning: phase === 'ready' && swim.tick === 0,
    live: moving || phase === 'paused' || (phase === 'ready' && swim.tick > 0),
    left: Math.ceil((LIMIT - s.tick) / TPS),
    reveal: phase === 'intro' || phase === 'ready' ? (now - arrived) / 1000 : 9,
    finger: phase === 'run' ? stem(now) : null,
    reduced,
    label: labelNow(),
  })
}

// From a finger to the mark above it, on the art, once it has slid clear.
function stem(now) {
  if (!pointer?.touch || lift(now - pointer.since) < 12) return null
  const box = canvas.getBoundingClientRect()
  return [...aim({ ...pointer, touch: false }, now, box), ...aim(pointer, now, box)]
}

function labelNow() {
  if (phase === 'intro') return { text: reef.name.toUpperCase() }
  if (phase === 'paused') return { text: 'PAUSED' }
  if (phase === 'end' && result.swim.tick >= LIMIT) return { text: "TIME'S UP · " + result.home + ' OF ' + TOTAL + ' HOME', color: '#ff9c9c' }
  if (phase === 'done' || phase === 'end') return { text: result.home + ' OF ' + TOTAL + ' HOME · ' + result.score, color: '#ffe08a' }
  if (phase === 'watch')
    return watching.over
      ? { text: watching.swim.home + ' OF ' + TOTAL + ' HOME · ' + scoreOf(watching.swim), color: '#ffe08a' }
      : { text: watching.label.toUpperCase() }
  return null
}

// ---------- panels ----------

function render() {
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', !live() && phase !== 'paused')
}

function renderBar() {
  $('#day').innerHTML = icon('fish', 15) + (mode === 'daily' ? 'Reef of ' + prettyDay(day) : 'Practice reef')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New reef', 'small')
}

// Puts words or marks in place, only if they've changed.
function put(sel, html) {
  const el = $(sel)
  if (el && el.said !== html) el.innerHTML = el.said = html
}

// Everyone at a glance: a small fish each, in the colour of how they're doing.
function school(s) {
  let out = ''
  for (let id = 0; id < TOTAL; id++) {
    const m = s.fish.find((q) => q.id === id)
    const how = m ? (m.state === 'join' ? 'swim' : m.state) : 'lost'
    out += `<i class="${how}" title="${names[id]}: ${{ swim: 'in the line', home: 'home', eaten: 'eaten', lost: 'lost' }[how]}"></i>`
  }
  return out
}

// The time left. Once it's over, whole seconds, as they were scored.
function timeLeft(s) {
  const over = phase === 'done' || phase === 'end' || watching?.over
  return over ? mmss(Math.floor((LIMIT - (s.lastHome || s.tick)) / TPS) * TPS) : mmss(LIMIT - s.tick)
}

// Over the map, where your eyes are: the school while you swim, and what's
// left of the minute.
function renderRibbon() {
  const s = phase === 'watch' ? watching.swim : swim
  const left = LIMIT - s.tick
  const fresh = phase === 'ready' && !s.tick
  put('#place', fresh ? `<span class="go">Hold to swim</span>` : phase === 'intro' || phase === 'done' ? esc(reef.name) : `<span class="school">${school(s)}</span>`)
  put('#clock', timeLeft(s) + ' left')
  $('#clock').classList.toggle('late', left <= 10 * TPS && phase !== 'done')
}

// Dart fills up again after each one.
function coolButton() {
  const b = $('#dart-btn')
  if (!b) return
  const pct = Math.round((1 - swim.cool / DART_COOL) * 20) * 5
  if (b.pct === pct) return
  b.pct = pct
  b.style.setProperty('--fill', pct / 100)
  b.classList.toggle('cooling', pct < 100)
}

function renderBoard() {
  const s = phase === 'watch' ? watching.swim : swim
  const inLine = s.fish.filter((m) => m.state === 'swim' || m.state === 'join').length
  const left = LIMIT - s.tick
  put(
    '#board',
    `<div class="board-head"><span>${esc(reef.hero)}’s family</span><strong>${s.home}<small>of ${TOTAL} home</small></strong></div>
<ul>
<li><span class="lbl">School</span><span class="school">${school(s)}</span></li>
<li><span class="lbl">Swimming</span><span class="soft">${inLine} in the line${s.eaten ? ' · ' + s.eaten + ' eaten' : ''}</span></li>
<li><span class="lbl">Time</span><span class="bar time${left <= 10 * TPS ? ' late' : ''}"><i style="width:${Math.round((left / LIMIT) * 100)}%"></i></span><b>${timeLeft(s)}</b></li>
</ul>`,
  )
}

const speedRow = (end) =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${end ? btn('skip', 'End', 'small', 'ff') : ''}</div>`

// Today's special, if it's a special day.
function specialTip() {
  const sp = mode === 'daily' && reef.turtle ? specialOn('minnow', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb} She’s slow, though, and the clock keeps running.</p>` : ''
}

const whereNow = () => (swim.ridge < RIDGES ? `Through a gap in ridge ${swim.ridge + 1}` : 'Up to the anemone')

// What's what on the map, with the same little pictures.
const LEGEND = [
  ['you', 'You'],
  ['lost', 'Lost fish'],
  ['kelp', 'Hides you'],
  ['danger', 'Not safe'],
  ['moray', 'About to strike'],
]
const legend = () => `<div class="legend">${LEGEND.map(([k, text]) => `<span><img src="${pic(k)}" width="36" height="28" alt="" />${text}</span>`).join('')}</div>`

const FATES = { home: 'Home', cuda: 'Eaten by a barracuda', moray: 'Eaten by a moray', late: 'Ran out of time', lost: 'Never found' }
const fates = () =>
  `<ul class="fates">${told.fish
    .map((m) => `<li class="${m.fate}"><img src="${pic(m.fate === 'home' ? 'home' : m.fate === 'lost' ? 'lost' : m.fate === 'late' ? 'late' : 'eaten')}" width="36" height="28" alt="" /><span><b>${m.name}</b><small>${m.id ? FATES[m.fate] : 'You · ' + FATES[m.fate].toLowerCase()}</small></span></li>`)
    .join('')}</ul>`

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  const hero = esc(reef.hero)
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(reef.name)}</p><h2>Time to go home</h2><p class="lede">${hero}’s anemone is at the top of the reef, and ${SIBLINGS} brothers and sisters are lost along the way.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'ready' || phase === 'run' || phase === 'paused') {
    const fresh = swim.tick === 0
    const challenge = shared && fresh ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend brought ${shared.result.home} of ${TOTAL} home.</p>` : ''
    if (phase === 'ready' && fresh)
      html = `<p class="kicker">Start</p><h2>Swim for home</h2><p class="lede">${
        coarse
          ? `Hold your finger on the reef and ${hero} swims to just above it. A quick tap sends ${hero} to that spot. <b>Dart</b> with the button, or a second finger.`
          : `Hold the mouse on the reef and ${hero} follows; a click sends ${hero} to that spot. Arrow keys work too. <b>Dart</b> with Space or the right button.`
      }</p>${specialTip()}${challenge}`
    else if (phase === 'ready') html = `<p class="kicker">${whereNow()} · ${mmss(LIMIT - swim.tick)} left</p><h2>Pick up where you left off</h2><p class="lede">Steer and the swim carries on.</p>`
    else if (phase === 'paused') html = `<p class="kicker">${whereNow()}</p><h2>Paused</h2><p class="lede">The reef waits for you. Hold the map, or press Resume.</p>`
    else html = `<p class="kicker">${whereNow()}</p><h2>Keep swimming</h2><p class="lede">After a lunge the barracuda needs a moment to get over it. No stripes, no danger: go then.</p>`
    controls = `<div class="row">${btn('dart', 'Dart', 'primary', 'next', 'id="dart-btn"')}${
      phase === 'paused' ? btn('resume', 'Resume', '', 'play') : btn('pause', 'Pause', '', 'stop', phase === 'run' ? '' : 'disabled')
    }</div>`
    if (shared && fresh && phase === 'ready') controls += btn('watchshared', 'Watch their swim', '', 'eye')
    note = legend()
  } else if (phase === 'watch') {
    const w = watching
    html = `<p class="kicker">Replay</p><h2>${esc(w.label)}</h2><p class="lede">${
      w.over ? w.swim.home + ' of ' + TOTAL + ' home, ' + scoreOf(w.swim) + ' points.' : 'The whole swim, as it happened.'
    }</p>`
    controls = (w.over ? '' : speedRow(true)) + btn('stopwatch', w.over ? 'Back' : 'Stop watching', w.over ? 'primary' : '', w.over ? 'next' : 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const beat = target != null && r.score > target
    const verdict = beat ? 'Beat it!' : r.home === TOTAL ? 'The whole family!' : r.home >= 4 ? 'Nearly everyone' : r.home >= 2 ? 'A few made it' : r.home === 1 ? 'Home alone' : 'Lost at sea'
    const spare = r.home ? r.score - r.home * 100 : 0
    html = `<p class="kicker${record ? ' gold' : ''}">${kick} · ${record ? 'your best yet!' : 'home time'}</p><h2>${verdict}</h2>
<div class="ledger"><div><span>${r.home} of ${TOTAL} home</span><span>${r.home * 100}</span></div><div><span>Seconds to spare</span><span>${spare}</span></div><div class="sum"><span>Score</span><span>${r.score}</span></div>${
      retry && counted?.done ? `<div><span>Your counted swim</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>
${fates()}
<div class="better"><p>${tips(reef, told).map(esc).join(' ')}${told.dodged ? ` You had ${told.dodged === 1 ? 'one close call' : told.dodged + ' close calls'}.` : ''}</p><div id="better"></div></div>
${mode === 'daily' ? board.line(day) + nextMachine('minnow', day, { today }) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${r.log ? btn('watchmine', 'Watch', '', 'eye') : ''}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New reef', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their swim', '', 'eye')
    note = mode === 'daily' ? `<span>A new reef at midnight. ${retry ? 'Only your first try counts.' : ''}</span>` : ''
  }
  $('#call').innerHTML = html
  // Whoever's on the keyboard keeps their place when a button's redrawn.
  const was = $('#controls').contains(document.activeElement) && document.activeElement.dataset.act
  $('#controls').innerHTML = controls
  if (was) $(`#controls [data-act="${{ pause: 'resume', resume: 'pause' }[was] || was}"]`)?.focus({ preventScroll: true })
  $('#note').innerHTML = note
  $('#note').hidden = !note
  tellBetter()
}

// Next to your score, how a careful swim of the same reef does.
function tellBetter() {
  const el = $('#better')
  if (!el || !better || !result) return
  el.innerHTML =
    better.score > result.score
      ? `<p>A careful swim here gets <b>${better.home} home</b> for <b>${better.score}</b>.</p>${btn('watchbetter', 'Watch it', 'small', 'eye')}`
      : better.score === result.score
        ? `<p>A careful swim here makes <b>${better.score}</b> too. Level!</p>`
        : `<p>We tried a careful swim here too, and it only made <b>${better.score}</b>. Yours is better.</p>`
}

// ---------- sharing, sheets, toasts ----------

// The run as a picture, to save or share: the map as it ended, framed.
let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  const pic = await makePicture({
    source: canvas,
    title: ['', 'Minnow'],
    accent: '#5fd4ff',
    logo: 'minnow',
    heading: (mode === 'daily' ? 'Swim of ' + prettyDay(day) : 'Practice reef'),
    score: result.score,
    unit: 'PTS',
    detail: [result.home + ' of ' + TOTAL + ' home', result.eaten ? result.eaten + ' eaten' : 'None eaten'],
    file: 'minnow-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: 'The reef as the swim ended, and ' + result.score + ' points.',
    text: 'Minnow · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The reef, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeLog(result.log)
  const check = play(reef, decodeLog(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (check?.score === result.score ? '/' + code : '')
  const text = shareText({ title: mode === 'daily' ? prettyDay(day) : 'Practice', score: result.score, home: result.home, eaten: result.eaten, total: TOTAL, url })
  share(text).then((how) => {
    if (how === 'copied') toast('Copied! Paste it to a friend.')
    else if (how === 'failed') open(`<h2 id="sheet-title" tabindex="-1" autofocus>Share</h2><p>Copy this:</p><textarea class="copy" readonly rows="6">${esc(text)}</textarea>`)
  })
}

const sheet = $('#sheet')
function open(html, buttons = btn('close', 'Got it', 'primary')) {
  pauseRun(true) // nobody should be eaten behind a sheet
  $('#sheet-body').innerHTML = html + (buttons ? '<div class="row" style="margin-top:14px">' + buttons + '</div>' : '')
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
}
// The how-to-play covers the opening: name everything again once it's gone.
sheet.addEventListener('close', () => {
  if (!reduced && (phase === 'intro' || (phase === 'ready' && !swim.tick))) arrived = performance.now()
})
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) sheet.close()
})

function help() {
  write('minnow:seen-help', true)
  const steps = STEPS(coarse)
  open(
    howTo(
      steps,
      `<p><b>Swim home.</b> A little minnow has to cross the reef to its anemone at the top in a minute, and bring as many of its lost brothers and sisters as it can.</p>
<p><b>Steer live.</b> Hold the mouse button (or your finger) on the reef and the minnow swims to it; let go and it hovers. The mark sits just above a finger, so you can see. A quick click or tap sends it to that spot. The arrow keys or WASD work too. It’s a little slower through kelp and can’t swim through coral: find the gaps in the ridges.</p>
<p><b>Dart</b> (Space, the right mouse button, a second finger, or the Dart button) for a quick burst that gets the whole line clear of a lunge. It needs three seconds before the next.</p>
<p><b>Gather the family.</b> Swim close to a lost fish and it joins the line behind you, following exactly where you went. A long line is slow to get past danger.</p>
<p><b>Predators.</b> The barracuda patrols its beat. If it sees a fish out in the open ahead of it, it tenses (watch for the !) and lunges at where that fish was. Kelp and the silver shoals hide you from it. Morays snap at any fish that passes their holes, hidden or not. After a strike each needs a moment, and its stripes go. If the minnow itself is eaten, the next fish in line leads on.</p>
<p><b>Score.</b> A hundred for each fish home, and a point for each second to spare.</p>
<p><b>Daily.</b> Everyone gets the same reef each day, and only your first try counts. Practice reefs never run out.</p>
<p><b>Keys.</b> Arrows or WASD swim, Space darts, Esc or P pauses.</p>`,
    ),
  )
  playSteps($('#sheet-body'), steps)
}

function stats() {
  const past = pastDays()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Days</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best</span></div></div>
${
  past.length
    ? '<div class="ledger">' +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)} · ${p.home} home</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a day’s reef to start your record.</p>'
}`)
}

function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (el.hidden = true), 2800)
}

const pressSound = soundButton($('nav [data-act=sound]'), { cue: () => sound('tick'), old: 'minnow:sound' })

// ---------- actions ----------

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  unlock()
  switch (b.dataset.act) {
    case 'dart':
      // A press has already darted (see pointerdown). This is the keyboard's.
      return e.detail ? undefined : dart()
    case 'pause':
      return pauseRun(true)
    case 'resume':
      return pauseRun(false)
    case 'speed':
      speed = Number(b.dataset.v)
      return renderPanel()
    case 'skip':
      while (phase === 'watch' && !watching.over) tickWatch(false)
      resetEffects()
      renderBoard()
      renderRibbon()
      return
    case 'skipintro':
      return toReady()
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return result?.log && watch({ log: result.log }, 'Your swim')
    case 'watchshared':
      return shared && watch(shared, 'Their swim')
    case 'watchbetter':
      return better && watch({ log: better.log }, 'A careful swim')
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
      return pressSound()
  }
})

const held = new Set() // keys the run has taken, until they're let go
document.addEventListener('keydown', (e) => {
  if (sheet.open || e.target.closest?.('input, textarea')) return
  // Still held from the run: it mustn't scroll the score away.
  if (e.repeat && held.has(e.code) && !live() && phase !== 'paused') return e.preventDefault()
  if (KEY_DIRS[e.code] && (live() || phase === 'paused') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    pauseRun(false)
    keys.add(e.code)
    held.add(e.code)
    begin()
  } else if (e.code === 'Space' && live()) {
    // Space on a button you've tabbed to presses it.
    if (e.target.closest?.('button, a')?.matches(':focus-visible')) return
    e.preventDefault()
    held.add(e.code)
    if (!e.repeat) dart()
  } else if ((e.code === 'Escape' || e.code === 'KeyP') && (phase === 'run' || phase === 'paused')) {
    e.preventDefault()
    pauseRun(phase === 'run')
  }
})
document.addEventListener('keyup', (e) => {
  keys.delete(e.code)
  held.delete(e.code)
})
window.addEventListener('blur', () => {
  held.clear()
  letGo()
  pauseRun(true)
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return
  pauseRun(true)
  if (phase === 'paused') saveRun()
})
window.addEventListener('pagehide', () => (phase === 'run' || phase === 'paused') && saveRun())

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000)
  $('#reset').textContent = 'New reef in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'run' && phase !== 'paused' && phase !== 'end') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s swim")
}
const board = makeBoard({ game: 'minnow', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has swum today’s reef yet.' })

window.addEventListener('hashchange', () => {
  saveRun() // off to practise: today's waits where it stood
  loadAndWatch()
})
listenForNext()
$('#to-arcade').innerHTML = icon('arcade', 20)
$('nav [data-act=help]').innerHTML = icon('help', 20)
$('nav [data-act=stats]').innerHTML = icon('stats', 20)
loadAndWatch()
tick()
setInterval(tick, 30000)
requestAnimationFrame(frame)

const poweringOn = document.documentElement.classList.contains('crt-on') && !reduced
if (!read('minnow:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__minnow = {
  state: () => ({ phase, mode, day, tick: swim.tick, ridge: swim.ridge, log: rec.log.length, home: swim.home, eaten: swim.eaten, fish: swim.fish.length, xy: [swim.x, swim.y], score: result?.score ?? (phase === 'done' ? scoreOf(swim) : null) }),
  drive: (fn) => (wantedHook = fn),
  dart: () => dart(),
  reef: () => reef,
  swim: () => swim,
}

// Shrink saves from long ago (see arcade/tidy.js).
setTimeout(() => tidy(), 5000)
