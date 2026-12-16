// Downhill Line: game flow, live steering, the countdown, ghosts, panels,
// saving and sharing.
import { makeCourse, AW, AH, GATES } from './course.js'
import { newRun, step, stepLog, play, scoreOf, hundredths, recorder, headingToward, TPS, LIMIT, MISS, HEADINGS, DOWNHILL, NORMAL, TUCK, BRAKE } from './ski.js'
import { encodeLog, decodeLog } from './codec.js'
import { paintGround } from './paint.js'
import { draw, updateEffects, resetEffects, floatText, burst } from './render.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, history as pastDays, streak, shareText, share, fmt } from './store.js'
import { sound, setSound, unlock, whoosh, scrape, thud, cheer } from './audio.js'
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
  flag: ['.#.......', '.####....', '.######..', '.####....', '.#.......', '.#.......', '.#.......', '.#.......', '###......'],
  ghost: ['..#####..', '.#######.', '##.###.##', '##.###.##', '#########', '#########', '#########', '##.#.#.##', '#...#...#'],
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
const kmh = (s) => Math.round(s * 38)

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's run from the link: { log, result }
let course = null,
  ground = null
let phase = 'intro' // intro · ready · count · run · paused · done · watch
let run = null,
  rec = null,
  result = null
let acc = 0,
  speed = 1,
  introLeft = 0,
  countLeft = 0
let watching = null // { run, log, i, label, back }
let ghost = null // { run, label }: a run to race against
let counted = null,
  retry = false
// One sound switch for the whole arcade (each game used to keep its own).
let soundOn = read('arcade:sound') ?? read('downhill:sound') ?? true
let lastFrame = performance.now()
let lastScrape = 0,
  savedAt = 0

// Input: the heading you want, from the pointer while it's held or from the
// arrow keys; the stance from the keys or the Tuck and Brake buttons.
let pointer = null // { id, xy }
let wantH = DOWNHILL
let steer = { dir: 0, next: 0 } // an arrow key held: turn a notch every few ticks
const stanceKeys = new Set() // 'tuck', 'brake'
let wantedHook = null // tests can drive the skier: (run) => { h, st }

// ---------- the mountain ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  course = makeCourse(mode === 'daily' ? day : 'practice:' + seedId)
  ground = paintGround(course)
  resetEffects()
  shared = null
  if (h.digs) {
    const log = decodeLog(h.digs)
    const res = log && play(course, log)
    if (res?.finished && (target == null || res.score === target)) shared = { log, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  pointer = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.done && !counted.log) {
    // Finished on the old drawn-line Downhill: that time stands, and this one's for fun.
    retry = true
  } else if (counted?.log) {
    const res = play(course, counted.log, counted.done ? LIMIT : counted.tick || 0)
    if (res) {
      run = res.run
      rec = recorder(counted.log)
      wantH = run.want
      if (counted.done) return finish({ ...res, log: counted.log }, { quiet: true })
      // A run that was cut short picks up where it stopped.
      phase = 'ready'
      render()
      if (run.tick > 0) toast('Your run is paused where you left it.')
      return
    }
    counted = null
    reset()
  }
  startIntro()
}

function reset() {
  run = newRun(course)
  rec = recorder()
  result = null
  acc = 0
  savedAt = 0
  wantH = DOWNHILL
  ghost = shared ? { run: shared.result.run, label: 'Their ghost' } : null
}

function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : 1.6
  if (!introLeft) return toReady()
  whoosh()
  render()
}

function toReady() {
  phase = 'ready'
  introLeft = 0
  render()
}

// ---------- input ----------

function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [clamp(((e.clientX - r.left) / r.width) * AW, 0, AW), clamp(((e.clientY - r.top) / r.height) * AH, 0, AH)]
}

const live = () => phase === 'ready' || phase === 'count' || phase === 'run'

// Drop in: a countdown at the top, straight on after a pause.
function begin() {
  if (phase !== 'ready') return
  unlock()
  acc = 0
  if (run.tick === 0 && !reduced) {
    phase = 'count'
    countLeft = 2
    sound('beep')
  } else {
    phase = 'run'
    whoosh()
  }
  render()
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (!live() || e.button !== 0) return
  try {
    canvas.setPointerCapture(e.pointerId)
  } catch {
    /* a synthetic pointer */
  }
  pointer = { id: e.pointerId, xy: artXY(e) }
  aim()
  begin()
  e.preventDefault()
})
canvas.addEventListener('pointermove', (e) => {
  if (!pointer || e.pointerId !== pointer.id) return
  pointer.xy = artXY(e)
  aim()
})
const aim = () => (wantH = headingToward(pointer.xy[0] - run.x, pointer.xy[1] - run.y))
function endPointer(e) {
  if (pointer && e.pointerId === pointer.id) pointer = null
}
canvas.addEventListener('pointerup', endPointer)
canvas.addEventListener('pointercancel', endPointer)

// The Tuck and Brake buttons work while held.
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('[data-hold]')
  if (!b || !live()) return
  e.preventDefault()
  stanceKeys.add(b.dataset.hold)
  b.setAttribute('aria-pressed', 'true')
  begin()
  const up = () => {
    stanceKeys.delete(b.dataset.hold)
    b.setAttribute('aria-pressed', 'false')
    removeEventListener('pointerup', up)
    removeEventListener('pointercancel', up)
  }
  addEventListener('pointerup', up)
  addEventListener('pointercancel', up)
})

function wanted() {
  if (wantedHook) return wantedHook(run)
  if (pointer) aim()
  else if (steer.dir && run.tick >= steer.next) {
    wantH = clamp(wantH + steer.dir, 0, HEADINGS.length - 1)
    steer.next = run.tick + 4
  }
  // On a touch screen a finger held well ahead of the skier tucks, since the
  // buttons may be out of reach below the hill.
  const far = coarse && pointer && (pointer.xy[0] - run.x) ** 2 + (pointer.xy[1] - run.y) ** 2 > 80 * 80
  const st = stanceKeys.has('brake') ? BRAKE : stanceKeys.has('tuck') || far ? TUCK : NORMAL
  return { h: wantH, st }
}

function pauseRun(on) {
  if (on && phase === 'run') {
    phase = 'paused'
    pointer = null
    steer.dir = 0
    stanceKeys.clear()
  } else if (!on && phase === 'paused') {
    phase = 'ready'
    begin()
    return
  } else return
  render()
}

// ---------- skiing ----------

// One tick of the race, with sounds and floating text. True when it's over.
function tickRun() {
  const want = wanted()
  const cmd = rec.note(run.tick + 1, run, want.h, want.st)
  const seen = run.events.length
  const why = step(course, run, cmd)
  events(run, seen, true)
  if (why === 'split') splitToast()
  if (run.tick - savedAt >= 60) saveRun()
  if (why === 'done') {
    finish({ ...play(course, rec.log, run.tick), log: rec.log })
    return true
  }
  return false
}

// Today's special, if it's a special day.
function specialTip() {
  const sp = mode === 'daily' && course.moguls ? specialOn('downhill', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb} You can’t steer in the air, but you sail over trees.</p>` : ''
}

function events(r, seen, loud) {
  for (const ev of r.events.slice(seen)) {
    if (ev.type === 'jump') {
      floatText(ev.x, ev.y - 12, 'AIR!', '#bfe6ff')
      if (loud) whoosh()
    } else if (ev.type === 'land') {
      burst(ev.x, ev.y, 6)
      if (loud) sound('tick')
    } else if (ev.type === 'bump') {
      if (loud) sound('tick')
    } else if (ev.type === 'gate') {
      floatText(ev.x, ev.y - 12, 'GATE ' + (ev.i + 1), '#bff5d9')
      if (loud) sound('gate')
    } else if (ev.type === 'miss') {
      floatText(ev.x, ev.y - 12, 'MISSED +' + MISS / 100, '#ffc2c8')
      if (loud) sound('miss')
    } else if (ev.type === 'crash') {
      burst(ev.x, ev.y)
      floatText(ev.x, ev.y - 12, ev.what === 'net' ? 'INTO THE NET!' : 'WIPEOUT!', '#ffd25c')
      if (loud) thud()
    }
  }
  if (loud && r.skid >= 1 && performance.now() - lastScrape > 400) {
    lastScrape = performance.now()
    scrape()
  }
}

function splitToast() {
  const t = run.splits[run.splits.length - 1]
  let text = 'Split ' + run.splits.length + ': ' + fmt(hundredths(t))
  const theirs = ghost?.run.splits[run.splits.length - 1]
  if (theirs != null) {
    const d = hundredths(t) - hundredths(theirs)
    text += d <= 0 ? ' · ' + fmt(-d) + ' ahead' : ' · ' + fmt(d) + ' behind'
  }
  sound('split')
  toast(text)
}

function saveRun() {
  if (mode !== 'daily' || retry || counted?.done || !run.tick) return
  savedAt = run.tick
  write(keyFor(day), { log: rec.log, tick: run.tick })
}

function finish(res, { quiet = false } = {}) {
  result = res
  run = res.run
  phase = 'done'
  pointer = null
  if (mode === 'daily' && !retry && !counted?.done) {
    counted = { log: res.log, tick: run.tick, done: true, score: res.score, time: res.time, misses: res.misses, crashes: res.crashes }
    write(keyFor(day), counted)
  }
  if (!quiet) {
    const great = !res.dnf && !res.misses
    sound(great ? 'good' : res.dnf ? 'bad' : 'okay')
    if (great) cheer()
  }
  render()
  if (mode === 'daily' && counted?.done && counted.log && counted.score > 0) board.finished(day, encodeLog(counted.log))
}

// ---------- watching a run ----------

function watch(src, label) {
  watching = { run: newRun(course), log: src.log, i: 0, label, back: phase }
  resetEffects()
  phase = 'watch'
  speed = 1
  render()
}
function tickWatch(loud) {
  const w = watching
  const seen = w.run.events.length
  let why
  ;[w.i, why] = stepLog(course, w.run, w.log, w.i)
  events(w.run, seen, loud)
  if (why === 'done' || w.run.done) {
    stopWatching()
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

// The ghost at the same moment of its run as ours.
function ghostAt(tick) {
  if (!ghost || phase === 'watch' || phase === 'intro') return null
  const tr = ghost.run.trail
  if (!tr.length) return null
  const f = tr[Math.max(0, Math.min(tr.length - 1, tick - 1))]
  if (tick === 0) return { x: course.start[0], y: course.start[1], hx: 0, hy: 1, lean: 0, s: 0, down: 0 }
  return { x: f[0], y: f[1], hx: f[2], hy: f[3], lean: 0, s: 1, down: f[4] === 2 ? 1 : 0 }
}

// ---------- the loop ----------

let panelTimer = 0
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  if (phase === 'intro') {
    introLeft -= dt
    if (introLeft <= 0) toReady()
  } else if (phase === 'count') {
    const before = Math.ceil(countLeft * 2)
    countLeft -= dt
    const after = Math.ceil(countLeft * 2)
    if (after !== before && after > 0) sound(after === 1 ? 'go' : 'beep')
    if (countLeft <= 0) {
      phase = 'run'
      whoosh()
      render()
    }
  } else if (phase === 'run' || phase === 'watch') {
    acc += dt * TPS * (phase === 'watch' ? speed : 1)
    let n = Math.floor(acc)
    acc -= n
    while (n-- > 0) if (phase === 'run' ? tickRun() : tickWatch(speed <= 2)) break
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.1
      renderBoard()
      renderRibbon()
    }
  }
  const shown = phase === 'watch' ? watching.run : run
  const view = {
    course,
    ground,
    run: shown,
    ghost: ghostAt(shown.tick),
    now: now / 1000,
    moving: phase === 'run' || phase === 'watch',
    planning: phase === 'ready' || phase === 'count',
    live: phase !== 'watch' && phase !== 'done' && phase !== 'intro',
    want: phase === 'watch' ? watching.run.want : run.want,
    overlays: true,
    reduced,
    label: labelNow(),
    countdown: phase === 'count' ? (countLeft > 1.5 ? '3' : countLeft > 1 ? '2' : countLeft > 0.5 ? '1' : 'GO!') : null,
  }
  updateEffects(dt, view)
  draw(g, view)
  requestAnimationFrame(frame)
}

function labelNow() {
  if (phase === 'intro') return { text: course.name.toUpperCase() }
  if (phase === 'done') {
    if (result.dnf) return { text: 'DID NOT FINISH', color: '#ffd6d0', bg: '#6b2a2a' }
    return { text: fmt(result.score) + (result.misses ? ' WITH PENALTY' : ''), color: '#fff4c8', bg: result.misses ? '#6b4a2a' : '#2c3a73' }
  }
  if (phase === 'watch') return { text: watching.label.toUpperCase() }
  if (phase === 'paused') return { text: 'PAUSED' }
  return null
}

// ---------- panels ----------

function render() {
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', !live())
}

function renderBar() {
  $('#day').innerHTML = icon('flag', 15) + (mode === 'daily' ? 'Run of ' + prettyDay(day) : 'Practice run')
  const beat = result && phase === 'done' && !result.dnf && result.score < target
  $('#challenge').textContent = target != null ? 'Beat ' + fmt(target) + (beat ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New run', 'small')
}

function renderRibbon() {
  const r = phase === 'watch' ? watching.run : run
  $('#place').textContent = course.name
  $('#clock').textContent = fmt(hundredths(r.finish ?? r.tick))
}

function renderBoard() {
  const r = phase === 'watch' ? watching.run : run
  const s = scoreOf(r)
  const next = r.gates.findIndex((x) => x == null)
  const marks = r.gates
    .map((st, i) => `<i class="stage ${st === 'ok' ? 'ok' : st === 'miss' ? 'miss' : i === next ? 'now' : ''}">${i + 1}</i>`)
    .join('')
  const pct = Math.round((r.s / 2.6) * 100)
  const ghostRun = phase === 'watch' ? null : ghost?.run
  const splits = course.splits
    .map((_, i) => {
      const t = r.splits[i]
      if (t == null) return `<span class="split">S${i + 1} <b>–</b></span>`
      const theirs = ghostRun?.splits[i]
      let diff = ''
      if (theirs != null) {
        const d = hundredths(t) - hundredths(theirs)
        diff = ` <em class="${d <= 0 ? 'ahead' : 'behind'}">${d <= 0 ? '−' : '+'}${fmt(Math.abs(d))}</em>`
      }
      return `<span class="split">S${i + 1} <b>${fmt(hundredths(t))}</b>${diff}</span>`
    })
    .join('')
  const head = phase === 'done' ? (result.dnf ? 'DNF' : fmt(result.score)) : ''
  $('#board').innerHTML = `<div class="board-head"><span>${esc(course.name)}</span><strong>${head}<small>${phase === 'done' && !result.dnf ? 's' : ''}</small></strong></div>
<ul>
<li><span class="lbl">Speed</span><span class="bar"><i style="width:${r.down ? 0 : pct}%"></i></span><b>${r.down ? 0 : kmh(r.s)}<small> km/h</small></b></li>
<li><span class="lbl">Gates</span><span class="stages">${marks}</span></li>
<li><span class="lbl">Splits</span><span class="splits">${splits}</span></li>
<li><span class="lbl">Falls</span><span class="falls">${s.crashes ? '✕'.repeat(Math.min(8, s.crashes)) : 'none'}</span><b></b></li>
</ul>`
}

const speedRow = (end) =>
  `<div class="row speeds" role="group" aria-label="Speed">${[0.5, 1, 2]
    .map((v) => btn('speed', v === 0.5 ? '½×' : v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${end ? btn('skip', 'End', 'small', 'ff') : ''}</div>`
const holdRow = () =>
  `<div class="row holds">${btn('hold', 'Tuck', '', 'next', 'data-hold="tuck" aria-pressed="false"').replace('data-act="hold"', '')}${btn('hold', 'Brake', '', 'stop', 'data-hold="brake" aria-pressed="false"').replace('data-act="hold"', '')}</div>`

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  const who = esc(course.racer)
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(course.name)}</p><h2>Drop in</h2><p class="lede">${GATES} gates, two timing splits and the clock. ${who} skis wherever you draw.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'ready' || phase === 'count' || phase === 'run' || phase === 'paused') {
    const fresh = run.tick === 0
    const challenge = shared && fresh ? `<p class="tip"><b>Beat ${fmt(shared.result.score)}.</b> Their ghost races you down. ${shared.result.misses ? 'They missed ' + shared.result.misses + '.' : 'They made every gate.'}</p>` : ''
    if (phase === 'ready' && fresh)
      html = `<p class="kicker">At the start</p><h2>Drop in</h2><p class="lede">${
        coarse
          ? `Hold your finger where you want ${who} to go: they point that way and turn as hard as the snow lets them. Hold your finger far ahead (or <b>Tuck</b>) for speed, and <b>Brake</b> to slow down.`
          : `Hold the mouse button where you want ${who} to go, or steer with ← and →. Hold ↓ to tuck for speed and ↑ to snowplough.`
      } Point too sharply at speed and the skis come round in a skid.</p>${specialTip()}${challenge}`
    else if (phase === 'ready') html = `<p class="kicker">Paused at ${fmt(hundredths(run.tick))}</p><h2>Pick up where you left off</h2><p class="lede">Steer or press Go and ${who} carries straight on.</p>`
    else if (phase === 'paused') html = `<p class="kicker">${fmt(hundredths(run.tick))}</p><h2>Paused</h2><p class="lede">The clock is stopped.</p>`
    else html = `<p class="kicker">${run.gates.filter((x) => x).length} of ${GATES} gates</p><h2>Go, ${who}!</h2><p class="lede">Straight down the fall line is quickest. Tuck on the long stretches; ease into the turns.</p>`
    controls =
      phase === 'ready' ? btn('go', fresh ? 'Drop in' : 'Go', 'primary', 'play') : phase === 'paused' ? btn('resume', 'Resume', 'primary', 'play') : holdRow() + btn('pause', 'Pause', '', 'stop', phase === 'run' ? '' : 'disabled')
    if (phase === 'ready' && coarse) controls += holdRow()
    if (shared && fresh && phase === 'ready') controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = `<div class="legend"><span><i class="mom"></i>Where you're steering</span><span><i class="ice"></i>Ice</span><span><i class="powder"></i>Powder</span></div>`
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">The whole run, top to bottom.</p>`
    controls = speedRow(true) + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const beat = target != null && !r.dnf && r.score < target
    const verdict = r.dnf ? 'Did not finish' : beat ? 'Fastest down!' : r.misses ? (r.misses === 1 ? 'Missed a gate' : 'Missed gates') : r.crashes ? 'Down in one piece' : 'Clean run'
    html = `<p class="kicker ${r.dnf || r.misses ? 'gold' : ''}">${kick}${r.crashes ? ' · ' + r.crashes + (r.crashes === 1 ? ' fall' : ' falls') : ''}</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Run time${r.crashes ? ' · ' + r.crashes + (r.crashes === 1 ? ' fall' : ' falls') : ''}</span><span>${r.dnf ? 'DNF' : fmt(r.time)}</span></div><div><span>Missed gates · ${r.misses} × ${fmt(MISS)}</span><span>+${fmt(r.misses * MISS)}</span></div><div class="sum"><span>Your time</span><span>${r.dnf ? 'DNF' : fmt(r.score)}</span></div>${
      retry && counted?.done ? `<div><span>Your counted run</span><span>${fmt(counted.score)}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${fmt(target)}</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${r.log ? btn('watchmine', 'Watch', '', 'eye') : ''}${btn('retry', 'Ski again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New run', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = mode === 'daily' ? `<span>A new run at midnight. ${retry ? 'Only your first run counts. ' : ''}Ski again to race your own ghost.</span>` : '<span>Ski again to race your own ghost.</span>'
  }
  $('#call').innerHTML = html
  $('#controls').innerHTML = controls
  $('#note').innerHTML = note
  $('#note').hidden = !note
}

// ---------- sharing, sheets, toasts ----------

// The run as a picture, to save or share: the map as it ended, framed.
let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  const pic = await makePicture({
    source: canvas,
    title: ['Downhill ', 'Line'],
    accent: '#8fd3ff',
    logo: 'downhill',
    heading: (mode === 'daily' ? 'Race of ' + prettyDay(day) : 'Practice course'),
    score: result.dnf ? 'DNF' : fmt(result.score),
    unit: result.dnf ? '' : 'SEC',
    detail: [course.gates.length - result.misses + ' of ' + course.gates.length + ' gates', result.crashes ? result.crashes + (result.crashes === 1 ? ' fall' : ' falls') : 'No falls'],
    file: 'downhill-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: 'The finish of your run' + (result.dnf ? '.' : ', in ' + fmt(result.score) + ' seconds.'),
    text: 'Downhill Line · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your run, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeLog(result.log)
  const check = play(course, decodeLog(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (check?.score === result.score ? '/' + code : '')
  const text = shareText({
    title: mode === 'daily' ? prettyDay(day) : 'Practice',
    gates: result.run.gates,
    colors: course.gates.map((gt) => gt.color),
    time: result.time,
    misses: result.misses,
    crashes: result.crashes,
    score: result.score,
    dnf: result.dnf,
    url,
  })
  share(text).then((how) => {
    if (how === 'copied') toast('Copied! Your friend races your ghost.')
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
  write('downhill:seen-help', true)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>How to play</h2>
<p><b>Race to the bottom.</b> Ski from the start hut, through seven gates in order, to the finish. Lowest time wins.</p>
<p><b>Steer live.</b> Hold the mouse button or your finger where you want the skier to go, or use ← and →. Hold ↓ (or Tuck) to tuck for speed, ↑ (or Brake) to snowplough.</p>
<p><b>Speed.</b> The skier speeds up pointing down the hill and slows going across it. Steep pitches have tight contour lines; flats have none, so carry your speed into them.</p>
<p><b>Turning.</b> The faster you go, the wider you turn, and a tuck turns wider still. Point sharply and the skis come round in a skid that scrubs speed. On ice you can hardly turn at all. Powder slows you right down.</p>
<p><b>Falls.</b> A tree, a rock or the net puts you down for about two seconds. Two timing splits show how you're doing against a ghost.</p>
<p><b>Gates.</b> Pass between the two flags. A missed gate adds ${MISS / 100} seconds.</p>
<p><b>Ghosts.</b> Share your run and your friend races your ghost. Ski again to race your own.</p>
<p><b>Daily.</b> Everyone skis the same run each day, and only your first try counts. Practice runs never run out.</p>
<p><b>Keys.</b> ← → steer, ↓ tucks, ↑ brakes, Enter drops in, Esc or P pauses.</p>`)
}

function stats() {
  const past = pastDays()
  const best = past.reduce((n, p) => (n == null || p.score < n ? p.score : n), null)
  const clean = past.filter((p) => !p.misses && !p.crashes).length
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Days</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best == null ? '–' : fmt(best)}</strong><span>Best</span></div></div>
${
  past.length
    ? `<p>Clean runs, no misses and no falls: <b>${clean}</b> of ${past.length}.</p><div class="ledger">` +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)}${p.misses ? ' · ' + p.misses + ' missed' : ''}</span><span>${fmt(p.score)}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a day’s run to start your record.</p>'
}`)
}

function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (el.hidden = true), 2600)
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
      return begin()
    case 'pause':
      return pauseRun(true)
    case 'resume':
      return pauseRun(false)
    case 'speed':
      speed = Number(b.dataset.v)
      return renderPanel()
    case 'skip':
      while (phase === 'watch') tickWatch(false)
      return
    case 'skipintro':
      return toReady()
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return result?.log && watch({ log: result.log }, 'Your run')
    case 'watchshared':
      return shared && watch(shared, 'Their run')
    case 'stopwatch':
      return stopWatching()
    case 'retry': {
      const mine = result && !result.dnf ? { run: result.run, label: 'Your ghost' } : null
      retry = mode === 'daily'
      resetEffects()
      reset()
      // Race your own ghost, unless a friend's is the one to beat.
      if (mine && (!ghost || mine.run.finish < ghost.run.finish)) ghost = mine
      return toReady()
    }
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

const STEER_KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }
const STANCE_KEYS = { ArrowDown: 'tuck', KeyS: 'tuck', ArrowUp: 'brake', KeyW: 'brake' }
document.addEventListener('keydown', (e) => {
  if (sheet.open || e.target.closest?.('input, textarea')) return
  if (STEER_KEYS[e.code] && live()) {
    e.preventDefault()
    if (e.repeat) return
    // A notch now, then another every few ticks while it's held.
    const dir = STEER_KEYS[e.code]
    wantH = clamp(wantH + dir, 0, HEADINGS.length - 1)
    steer = { dir, next: run.tick + 6 }
    pointer = null
    begin()
  } else if (STANCE_KEYS[e.code] && live()) {
    e.preventDefault()
    stanceKeys.add(STANCE_KEYS[e.code])
    begin()
  } else if (e.key === 'Enter' && phase === 'ready' && !e.target.closest?.('button')) {
    e.preventDefault()
    begin()
  } else if ((e.code === 'Escape' || e.code === 'KeyP') && (phase === 'run' || phase === 'paused')) {
    e.preventDefault()
    pauseRun(phase === 'run')
  }
})
document.addEventListener('keyup', (e) => {
  if (STEER_KEYS[e.code] === steer.dir) steer.dir = 0
  if (STANCE_KEYS[e.code]) stanceKeys.delete(STANCE_KEYS[e.code])
})
window.addEventListener('blur', () => {
  pointer = null
  steer.dir = 0
  stanceKeys.clear()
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
  $('#reset').textContent = 'New run in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && !['run', 'paused', 'count'].includes(phase)) load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s run")
}
const board = makeBoard({ game: 'downhill', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has skied today’s course yet.' })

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
if (!read('downhill:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__downhill = {
  state: () => ({ phase, mode, day, tick: run.tick, log: rec.log.length, want: run.want, stance: run.stance, gates: run.gates.slice(), splits: run.splits.length, crashes: run.crashes, score: result?.score ?? null, skier: [run.x, run.y], ghost: !!ghost }),
  drive: (fn) => (wantedHook = fn),
  go: () => begin(),
  course: () => course,
  run: () => run,
}

// Shrink saves from long ago (see arcade/tidy.js).
setTimeout(() => tidy(), 5000)
