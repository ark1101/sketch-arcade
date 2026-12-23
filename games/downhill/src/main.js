// Downhill Line: game flow, live steering, the countdown, the racer you're up
// against, panels, saving and sharing.
import { makeCourse, AW, AH, GATES } from './course.js'
import { newRun, step, stepLog, play, scoreOf, hundredths, recorder, TPS, LIMIT, MISS, HEADINGS, DOWNHILL, NORMAL, TUCK, BRAKE, TUCK_SPEED as MAX } from './ski.js'
import { encodeLog, decodeLog } from './codec.js'
import { paintGround } from './paint.js'
import { draw, updateEffects, resetEffects, lively, floatText, burst, jolt, passGate, showSign, confetti } from './render.js'
import { forerunner, clockDown, gapTo, penalties, whereItWent, gains, ahead, brushed, quicker, advice } from './pace.js'
import { hold, ask } from './steer.js'
import { STEPS } from './steps.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, finishedSave, history as pastDays, quickest, streak, shareText, share, fmt } from './store.js'
import { sound, unlock, whoosh, scrape, thud, cheer, clack } from './audio.js'
import { soundButton } from '../../../arcade/lib/soundbutton.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'
import { howTo, playSteps, nextMachine, listenForNext } from '../../../arcade/lib/parts.js'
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
  replay: ['...####..', '#.#....#.', '##......#', '###.....#', '........#', '#.......#', '#......#.', '.#....#..', '..####...'],
  share: ['....#....', '...###...', '..#.#.#..', '....#....', '....#....', '#...#...#', '#.......#', '#.......#', '#########'],
  next: ['.........', '.....#...', '.....##..', '########.', '#########', '########.', '.....##..', '.....#...', '.........'],
  arcade: ['...###...', '...###...', '....#....', '....#....', '....#....', '.#######.', '##.....##', '#########', '.........'],
  stop: ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'],
  pause: ['.........', '.###.###.', '.###.###.', '.###.###.', '.###.###.', '.###.###.', '.###.###.', '.###.###.', '.........'],
  tuck: ['.........', '#.......#', '##.....##', '.##...##.', '#.##.##.#', '##.###.##', '.##.#.##.', '..##.##..', '...###...'],
  brake: ['....#....', '...###...', '...#.#...', '..##.##..', '..#...#..', '.##...##.', '.#.....#.', '##.....##', '#.......#'],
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
// Who you're up against: a friend's run, your own best here, or the forerunner.
// { run, clock, score, who, name, ghost }, where `ghost` says whether they ski too.
let rival = null
let mine = null // your best result on this mountain so far
let counted = null,
  retry = false
let lastFrame = performance.now(),
  drawnAt = 0
let lastScrape = 0,
  savedAt = 0
let next = { path: [], fall: null } // where the skis are taking you
let gap = null // hundredths behind (or ahead, under 0) at the last gate or split
let marks = null // where a finished run lost and gained
let endedAt = -1e9 // when the last run finished

// Input: the heading you want, from the pointer while it's held or from the
// arrow keys; the stance from the keys or the Tuck and Brake buttons.
let pointer = null // { id, tuck } and what steer.js keeps
let wantH = DOWNHILL
const steerKeys = [] // arrow keys held, the last one pressed leading
let steerAt = 0 // the tick they next turn a notch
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
  mine = null
  const again = read(AGAIN)
  if (again?.on === course.seed) mine = quicker(null, play(course, again.log))
  if (counted?.done && counted.log) mine = quicker(mine, play(course, counted.log))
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
      if (counted.done) {
        const best = mine
        mine = null // it isn't raced against itself
        rival = pickRival()
        finish({ ...res, log: counted.log }, { quiet: true })
        mine = best
        return
      }
      look()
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

// The best run on the last mountain you skied for fun, so its ghost is there again
// after a reload: { on, log }.
const AGAIN = 'downhill:again'

function reset() {
  run = newRun(course)
  rec = recorder()
  result = null
  acc = 0
  savedAt = 0
  wantH = DOWNHILL
  gap = null
  marks = null
  look()
  rival = pickRival()
}

// The quicker of your friend's run and your own best, if there is one. Otherwise
// the forerunner, whose times count but who only skis beside you for practice: a
// day's first run is skied without a line to follow.
function pickRival() {
  const friend = shared?.result
  const best = quicker(mine, friend)
  const them = best || forerunner(course)
  const [who, name] = !best ? ['the forerunner', 'PACE'] : best === friend ? ['your friend', 'THEM'] : ['your best', 'BEST']
  return { run: them.run, clock: clockDown(them.run), score: them.score, who, name, ghost: !!best || mode === 'practice' || retry }
}

// Where the skis are heading from here.
const look = () => (next = ahead(course, wantedHook ? run : { ...run, want: wantH }))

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

// Drop in: a countdown, shorter after a pause.
function begin() {
  if (phase !== 'ready') return
  unlock()
  acc = 0
  phase = 'count'
  countLeft = run.tick ? 1.5 : 2
  sound('beep')
  render()
  // The button that was pressed has gone: leave the keyboard somewhere useful.
  if (document.activeElement === document.body) canvas.focus({ preventScroll: true })
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (!live() || (e.button !== 0 && e.button !== 2)) return
  try {
    canvas.setPointerCapture(e.pointerId)
  } catch {
    /* a synthetic pointer */
  }
  pointer = { ...hold(null, artXY(e), run), id: e.pointerId, tuck: e.button === 2 }
  aim()
  begin()
  e.preventDefault()
})
function followPointer(e) {
  // A second finger on the snow takes over; once it's gone, the first has the
  // steering back.
  if (!pointer && e.pointerType !== 'mouse' && e.buttons && (phase === 'run' || phase === 'count')) pointer = { ...hold(null, artXY(e), run), id: e.pointerId }
  if (!pointer || e.pointerId !== pointer.id) return
  // A second mouse button going down or up arrives as a move.
  pointer = { ...hold(pointer, artXY(e), run), tuck: e.pointerType === 'mouse' && !!(e.buttons & 2) }
  aim()
}
canvas.addEventListener('pointermove', followPointer)
canvas.addEventListener('contextmenu', (e) => live() && e.preventDefault())
function aim() {
  const now = ask(pointer, run)
  if (now.h != null) wantH = now.h
  return now
}
function endPointer(e) {
  if (pointer && e.pointerId === pointer.id) pointer = null
}
canvas.addEventListener('pointerup', endPointer)
canvas.addEventListener('pointercancel', endPointer)
// Chrome drops the map's hold on the mouse once the right button's been pressed
// too. Follow it wherever it goes, or letting go off the map is never heard.
window.addEventListener('pointermove', (e) => pointer?.id === e.pointerId && e.target !== canvas && followPointer(e))
window.addEventListener('pointerup', (e) => e.target !== canvas && endPointer(e))

// The Tuck and Brake buttons work while held.
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('[data-hold]')
  if (!b || !live()) return
  e.preventDefault()
  stanceKeys.add(b.dataset.hold)
  begin()
  showHolds()
  // Only this finger lets go of it: the other one is busy steering.
  const up = (u) => {
    if (u.pointerId !== e.pointerId) return
    stanceKeys.delete(b.dataset.hold)
    showHolds()
    removeEventListener('pointerup', up)
    removeEventListener('pointercancel', up)
  }
  addEventListener('pointerup', up)
  addEventListener('pointercancel', up)
})

function wanted() {
  if (wantedHook) return wantedHook(run)
  let brake = stanceKeys.has('brake'),
    tuck = stanceKeys.has('tuck')
  if (pointer) {
    const now = aim()
    if (now.brake && !tuck) brake = true
    // With one finger, holding it well ahead of the skier tucks too.
    if (pointer.tuck || (coarse && now.far)) tuck = true
  } else if (steerKeys.length && run.tick >= steerAt) {
    wantH = clamp(wantH + STEER_KEYS[steerKeys[steerKeys.length - 1]], 0, HEADINGS.length - 1)
    steerAt = run.tick + 4
  }
  return { h: wantH, st: brake ? BRAKE : tuck ? TUCK : NORMAL }
}

// The buttons light up for whatever the skier's doing, however you asked for it.
function showHolds() {
  const st = phase === 'run' ? run.stance : NORMAL
  for (const b of document.querySelectorAll('[data-hold]')) {
    const on = String(stanceKeys.has(b.dataset.hold) || st === (b.dataset.hold === 'tuck' ? TUCK : BRAKE))
    if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on)
  }
}
const letGo = () => {
  pointer = null
  steerKeys.length = 0
  stanceKeys.clear()
}

function pauseRun(on) {
  if (on && (phase === 'run' || phase === 'count')) {
    phase = phase === 'run' ? 'paused' : 'ready'
    letGo()
    saveRun()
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
  if (why === 'split') atSplit(run, true)
  look()
  showHolds()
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
      floatText(ev.x, ev.y - 26, 'AIR!', '#bfe6ff', 0.9)
      if (loud) whoosh()
    } else if (ev.type === 'land') {
      burst(ev.x, ev.y, 12)
      if (loud) sound('tick')
    } else if (ev.type === 'bump') {
      burst(ev.x, ev.y, 5)
      if (loud) sound('tick')
    } else if (ev.type === 'gate' || ev.type === 'miss') {
      passed(r, ev, loud)
    } else if (ev.type === 'crash') {
      burst(ev.x, ev.y, 34)
      jolt(3)
      floatText(ev.x, ev.y - 26, ev.what === 'net' ? 'IN THE NET!' : ev.what === 'rock' ? 'ROCK!' : 'WIPEOUT!', '#ffd25c', 1.8)
      if (loud) {
        thud()
        say('A fall')
      }
    }
  }
  if (loud && r.skid >= 1 && performance.now() - lastScrape > 400) {
    lastScrape = performance.now()
    scrape()
  }
}

// What a run's missed gates have cost it against the rival's, down to a height.
const missedBy = (r, y) => penalties(course, r, y) - penalties(course, rival.run, y)

// Level with a gate: through it, through it with a knock, or past it.
function passed(r, ev, loud) {
  const gt = course.gates[ev.i]
  gap = gapTo(rival.clock, r)
  if (gap != null) gap += missedBy(r, gt.y)
  if (ev.type === 'miss') {
    passGate(ev.i, 'missed')
    floatText((gt.x + ev.x) / 2, ev.y - 26, 'MISSED!', '#ff9aa4', 2)
    if (loud) {
      sound('miss')
      say('Gate ' + (ev.i + 1) + ' missed, ' + MISS / 100 + ' seconds')
    }
    return
  }
  const close = brushed(gt, ev.x)
  passGate(ev.i, close ? 'brushed' : 'clean', ev.x < gt.x ? -1 : 1)
  floatText(gt.x, ev.y - 26, close ? 'CLOSE!' : 'GATE ' + (ev.i + 1), close ? '#ffd25c' : '#8ff5c8', 1.1)
  if (loud) sound('gate')
  if (loud && close) clack()
}

const signed = (d) => (d < 0 ? '−' : d ? '+' : '') + fmt(Math.abs(d))

// Past a timing line: the board comes up with your time and how it compares.
function atSplit(r, loud) {
  const i = r.splits.length - 1,
    t = hundredths(r.splits[i]),
    theirs = rival.run.splits[i]
  gap = theirs == null ? null : t - hundredths(theirs) + missedBy(r, course.splits[i])
  // The canvas's letters have a hyphen for a minus.
  showSign(course, i, fmt(t), gap == null ? null : { text: signed(gap).replace('−', '-'), ahead: gap <= 0 }, r.x > AW / 2)
  if (!loud) return
  sound(gap == null ? 'split' : gap <= 0 ? 'ahead' : 'behind')
  say('Split ' + (i + 1) + ', ' + fmt(t) + (gap == null ? '' : ', ' + fmt(Math.abs(gap)) + (gap <= 0 ? ' ahead of ' : ' behind ') + rival.who))
}

function saveRun() {
  if (mode !== 'daily' || retry || counted?.done || !run.tick || finishedSave(day)) return
  savedAt = run.tick
  write(keyFor(day), { log: rec.log, tick: run.tick })
}

// Whether this run is the one that counts. If another tab got there first,
// that run stands and this one was for fun.
function firstToFinish() {
  if (mode !== 'daily' || retry || counted?.done) return false
  const first = finishedSave(day)
  if (!first) return true
  counted = first
  retry = true
  return false
}

function finish(res, { quiet = false } = {}) {
  result = res
  run = res.run
  phase = 'done'
  letGo()
  const counts = firstToFinish()
  if (counts) {
    counted = { log: res.log, tick: run.tick, done: true, score: res.score, time: res.time, misses: res.misses, crashes: res.crashes }
    write(keyFor(day), counted)
  }
  // Quicker than every other daily, if there's been one.
  const before = mode === 'daily' && !retry ? quickest(pastDays(), day) : null
  res.record = !res.dnf && before != null && res.score < before
  res.beat = !res.dnf && res.score < rival.score
  res.went = res.dnf ? null : whereItWent(course, res.log, rival.run)
  marks = res.dnf ? null : gains(run, rival.run)
  const best = quicker(mine, res)
  if (!counts && !quiet && best === res) write(AGAIN, { on: course.seed, log: res.log })
  mine = best
  endedAt = quiet ? -1e9 : performance.now()
  if (!quiet) {
    const clean = !res.dnf && !res.misses
    sound(res.record ? 'best' : clean ? 'good' : res.dnf ? 'bad' : 'okay')
    if (clean) cheer()
    if (!reduced && (res.record || (res.beat && clean))) confetti()
  }
  render()
  if (mode === 'daily' && counted?.done && counted.log && counted.score > 0) board.finished(day, encodeLog(counted.log))
}

// ---------- watching a run ----------

function watch(src, label) {
  watching = { run: newRun(course), log: src.log, i: 0, label, back: phase }
  gap = null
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
  if (why === 'split') atSplit(w.run, loud)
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

// The other racer at the same moment of their run as ours, `part` of the way to the
// next tick. They ski beside you if they're there to be raced, and beside a replay
// of your own run, to show where it went.
const MY_RUN = 'Your run'
function ghostAt(tick, part) {
  if (phase === 'watch' ? watching.label !== MY_RUN : !rival.ghost || phase === 'intro' || phase === 'done') return null
  const tr = rival.run.trail
  const at = (k) => tr[clamp(k, 0, tr.length - 1)]
  if (!tick) return { x: course.start[0], y: course.start[1], hx: 0, hy: 1, lean: 0, s: 0, name: rival.name }
  const [x0, y0, ax, ay] = at(tick - 2),
    [x, y, hx, hy, flag] = at(tick - 1)
  const p = flag === 2 ? 1 : part
  return { x: x0 + (x - x0) * p, y: y0 + (y - y0) * p, hx, hy, lean: ax * hy - ay * hx, s: Math.hypot(x - x0, y - y0), down: flag === 2 ? 20 : 0, air: flag === 3 ? 7 : 0, airT: 14, name: rival.name }
}

// ---------- the loop ----------

// Between two ticks the skier is drawn part of the way along.
function between(r, part) {
  const n = r.trail.length
  if (n < 2 || r.down || r.done) return r
  const [x0, y0] = r.trail[n - 2],
    [x, y] = r.trail[n - 1]
  return { ...r, x: x0 + (x - x0) * part, y: y0 + (y - y0) * part }
}
// Over the line they slide on a little and pull up. It's only for show: the clock
// stopped at the line.
function pulledUp(r, since) {
  if (r.finish == null) return r
  const slide = since > 0.9 || reduced ? 1 : 1 - (1 - since / 0.9) ** 2
  return { ...r, x: r.x + r.hx * 6 * slide, y: Math.min(r.y + 8 * slide, AH - 9), stance: NORMAL, lean: 0, s: 1 }
}

const LAMPS = { 3: 1, 2: 2, 1: 3, 'GO!': 4 }
const BIG_TIME = 2.6 // seconds the time stays up large at the finish
let panelTimer = 0
function frame(now) {
  requestAnimationFrame(frame)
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
  const moving = phase === 'run' || phase === 'watch'
  const since = (now - endedAt) / 1000
  // Standing still, only the flags, the lift and the snow move: a dozen pictures a
  // second does them, and one now and then if nothing should move at all.
  const busy = moving || phase === 'count' || phase === 'intro' || lively() || since < 5
  if (!busy && now - drawnAt < (reduced ? 1000 : 80)) return
  const passed = Math.min(0.1, (now - drawnAt) / 1000)
  drawnAt = now
  const shown = phase === 'watch' ? watching.run : run
  const count = phase !== 'count' ? null : countLeft > 1.5 ? '3' : countLeft > 1 ? '2' : countLeft > 0.5 ? '1' : 'GO!'
  const view = {
    course,
    ground,
    run: shown,
    at: phase === 'done' ? pulledUp(run, since) : moving ? between(shown, acc) : shown,
    ghost: ghostAt(shown.tick, moving ? acc : 1),
    now: now / 1000,
    moving,
    done: phase === 'done',
    cheering: phase === 'done' && !result.dnf && since < 5,
    planning: phase === 'ready' || phase === 'count',
    live: phase === 'run' || phase === 'paused',
    want: wantedHook ? run.want : wantH,
    path: phase === 'watch' ? null : next.path,
    fall: next.fall,
    doing: phase === 'run' && next.fall && next.path.length < 9 ? 'wobble' : phase === 'done' && !result.dnf && !result.misses && since > 0.5 ? 'cheer' : null,
    marks: phase === 'done' && since > BIG_TIME ? marks : null,
    lamps: count ? LAMPS[count] : phase === 'run' && run.tick < TPS ? 4 : 0,
    reduced,
    label: labelNow(since),
    countdown: count,
  }
  updateEffects(passed, view)
  draw(g, view)
}

function labelNow(since) {
  if (phase === 'intro') return { text: course.name.toUpperCase() }
  if (phase === 'done') {
    if (result.dnf) return { text: 'DID NOT FINISH', color: '#ffd6d0', bg: '#6b2a2a' }
    const d = result.score - rival.score
    if (since < BIG_TIME)
      return {
        big: true,
        text: fmt(result.score),
        color: result.misses ? '#ffb0b8' : '#ffe27a',
        sub: result.record ? 'YOUR FASTEST YET!' : fmt(Math.abs(d)) + (d <= 0 ? ' AHEAD OF ' : ' BEHIND ') + rival.who.toUpperCase(),
        subColor: d <= 0 || result.record ? '#8ff5c8' : '#ffffff',
      }
    return { text: fmt(result.score) + (result.misses ? ' WITH PENALTY' : ''), color: '#fff4c8', bg: result.misses ? '#6b4a2a' : '#2c3a73' }
  }
  if (phase === 'watch') return { text: watching.label.toUpperCase() }
  if (phase === 'paused' || (phase === 'ready' && run.tick)) return { text: 'PAUSED' }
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

// Writes a part of the page only when it has changed.
const written = new Map()
function put(id, html) {
  if (written.get(id) === html) return
  written.set(id, html)
  $(id).innerHTML = html
}

function renderRibbon() {
  const r = phase === 'watch' ? watching.run : run
  const racing = phase === 'run' || phase === 'watch' || phase === 'count' || phase === 'paused'
  put('#place', esc(course.name))
  put('#clock', phase !== 'done' ? fmt(hundredths(r.finish ?? r.tick)) : result.dnf ? 'DNF' : fmt(result.score))
  // On a phone the board is out of sight below, so the ribbon carries what counts.
  put('#pips', racing ? r.gates.map((st) => `<i class="${st || ''}"></i>`).join('') : '')
  put('#kmh', racing ? `${r.down || !r.tick ? 0 : kmh(r.s)}<small> km/h</small>` : '')
  put('#gap', racing && gap != null ? `<span class="${gap <= 0 ? 'ahead' : 'behind'}">${signed(gap)}</span>` : '')
  $('#ribbon').classList.toggle('racing', racing)
}

function renderBoard() {
  const r = phase === 'watch' ? watching.run : run
  const s = scoreOf(r)
  const next = r.gates.findIndex((x) => x == null)
  const gates = r.gates
    .map((st, i) => `<i class="stage ${st === 'ok' ? 'ok' : st === 'miss' ? 'miss' : i === next ? 'now' : ''}">${i + 1}</i>`)
    .join('')
  const pct = r.down || !r.tick ? 0 : Math.min(100, Math.round((r.s / MAX) * 100))
  // Each split, and the line itself once you're over it, against the other run.
  const times = course.splits.map((y, i) => ['S' + (i + 1), r.splits[i], rival.run.splits[i], y])
  if (r.finish != null) times.push(['End', r.finish, rival.run.finish, AH])
  const splits = times
    .map(([name, t, theirs, y]) => {
      if (t == null) return `<span class="split">${name} <b>–</b></span>`
      const d = theirs == null ? null : hundredths(t) - hundredths(theirs) + missedBy(r, y)
      return `<span class="split">${name} <b>${fmt(hundredths(t))}</b>${d == null ? '' : ` <em class="${d <= 0 ? 'ahead' : 'behind'}">${signed(d)}</em>`}</span>`
    })
    .join('')
  const time = phase === 'done' ? (result.dnf ? 'DNF' : fmt(result.score)) : fmt(hundredths(r.finish ?? r.tick))
  put(
    '#board',
    `<div class="board-head"><span>${esc(course.name)}<br /><b>${rival.who} ${fmt(rival.score)}</b></span><strong>${time}<small>${phase === 'done' && result.dnf ? '' : 's'}</small></strong></div>
<ul>
<li><span class="lbl">Speed</span><span class="bar"><i style="width:${pct}%"></i></span><b>${r.down || !r.tick ? 0 : kmh(r.s)}<small> km/h</small></b></li>
<li><span class="lbl">Gates</span><span class="stages">${gates}</span></li>
<li><span class="lbl">Splits</span><span class="splits">${splits}</span></li>
<li><span class="lbl">Falls</span><span class="falls">${s.crashes ? '✕'.repeat(Math.min(8, s.crashes)) : 'none'}</span><b></b></li>
</ul>`,
  )
}

const speedRow = (end) =>
  `<div class="row speeds" role="group" aria-label="Speed">${[0.5, 1, 2]
    .map((v) => btn('speed', v === 0.5 ? '½×' : v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${end ? btn('skip', 'End', 'small', 'ff') : ''}</div>`
const holdBtn = (kind, label) => `<button type="button" class="btn" data-hold="${kind}" aria-pressed="false">${icon(kind)}${label}</button>`
const holdRow = () => `<div class="row holds">${holdBtn('tuck', 'Tuck')}${holdBtn('brake', 'Brake')}</div>`

// Swaps the buttons over, but leaves Tuck and Brake where they are if both sets have
// them: a thumb may be holding one as the race starts.
function putControls(html) {
  const box = $('#controls'),
    old = box.querySelector('.holds')
  const draft = document.createElement('div')
  draft.innerHTML = html
  const same = draft.querySelector('.holds')
  if (!old || !same) return (box.innerHTML = html)
  const kids = [...draft.children],
    at = kids.indexOf(same)
  for (const c of [...box.children]) if (c !== old) c.remove()
  old.before(...kids.slice(0, at))
  old.after(...kids.slice(at + 1))
  showHolds()
}

const CAUSES = { gates: 'Missed gates', fall: 'Falls', brake: 'Braking', skid: 'Skidding', powder: 'Deep powder', line: 'Your line' }
// Where the time went against the other run, the biggest loss first.
function wentHTML(r) {
  const rows = Object.entries(r.went ? { gates: missedBy(r.run, AH), ...r.went.lost } : {})
    .filter(([, v]) => Math.abs(v) >= 5)
    .sort((a, b) => b[1] - a[1])
  if (!rows.length) return ''
  const most = Math.max(...rows.map(([, v]) => Math.abs(v)))
  return `<div class="went"><p>${r.score <= rival.score ? 'Where you gained on' : 'Where you lost time to'} ${rival.who}</p><ul>${rows
    .map(([k, v]) => `<li class="${v <= 0 ? 'ahead' : 'behind'}"><span>${CAUSES[k]}</span><i><i style="width:${Math.max(4, Math.round((Math.abs(v) / most) * 100))}%"></i></i><b>${signed(v)}</b></li>`)
    .join('')}</ul></div>`
}

function verdictOf(r) {
  if (r.dnf) return 'Did not finish'
  if (target != null && r.score < target) return 'Fastest down!'
  if (r.record) return 'Your fastest yet!'
  if (r.beat) return rival.name === 'BEST' ? 'A new best!' : 'Quicker than the pace!'
  if (r.misses) return r.misses === 1 ? 'Missed a gate' : 'Missed ' + r.misses + ' gates'
  return r.crashes ? 'Down in one piece' : 'Clean run'
}

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  const who = esc(course.racer)
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(course.name)}</p><h2>Drop in</h2><p class="lede">${GATES} gates, two timing splits and the clock. ${who} skis wherever you point.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'ready' || phase === 'count' || phase === 'run' || phase === 'paused') {
    const fresh = run.tick === 0
    const pace = `Time to beat: ${fmt(rival.score)}, ${rival.who}`
    const challenge = shared && fresh ? `<p class="tip"><b>Beat ${fmt(shared.result.score)}.</b> ${rival.run === shared.result.run ? 'Their ghost races you down. ' : ''}${shared.result.misses ? 'They missed ' + shared.result.misses + '.' : 'They made every gate.'}</p>` : ''
    if (phase === 'ready' && fresh)
      html = `<p class="kicker">${pace}</p><h2>Drop in</h2><p class="lede">${
        coarse
          ? `Hold a finger on the snow where you want ${who} to go. With your other thumb, <b>Tuck</b> on the straights and <b>Brake</b> before a turn you won’t make.`
          : `Hold the mouse button where you want ${who} to go, or steer with ← and →. Hold ↓ to tuck for speed and ↑ to snowplough.`
      } The orange dots show where the skis are taking you.</p>${specialTip()}${challenge}`
    else if (phase === 'ready') html = `<p class="kicker">Paused at ${fmt(hundredths(run.tick))}</p><h2>Pick up where you left off</h2><p class="lede">Steer or press Go, and after a short count ${who} carries straight on.</p>`
    else if (phase === 'paused') html = `<p class="kicker">${fmt(hundredths(run.tick))}</p><h2>Paused</h2><p class="lede">The clock is stopped. You get a short count before it starts again.</p>`
    else html = `<p class="kicker">${pace}</p><h2>Go, ${who}!</h2><p class="lede">Straight down the fall line is quickest. Tuck on the long stretches; ease into the turns.</p>`
    const live = phase === 'count' || phase === 'run'
    controls = coarse || live ? holdRow() : ''
    if (phase === 'ready') controls += btn('go', fresh ? 'Drop in' : 'Go', 'primary', 'play')
    else if (phase === 'paused') controls += btn('resume', 'Resume', 'primary', 'play')
    else controls += btn('pause', 'Pause', '', 'pause', phase === 'run' ? '' : 'disabled')
    if (shared && fresh && phase === 'ready') controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = `<div class="legend"><span><i class="mom"></i>Where you’re heading</span><span><i class="ice"></i>Ice: no grip</span><span><i class="powder"></i>Powder: slow</span></div>`
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">${watching.label === MY_RUN ? `The whole run, with ${rival.who} alongside.` : 'The whole run, top to bottom.'}</p>`
    controls = speedRow(true) + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const how = r.crashes ? r.crashes + (r.crashes === 1 ? ' fall' : ' falls') : r.misses || r.dnf ? '' : 'every gate, no falls'
    const d = r.score - rival.score
    const row = (a, b, cls = '') => `<div class="${cls}"><span>${a}</span><span>${b}</span></div>`
    const rows = [
      r.misses && row('Run time', r.dnf ? 'DNF' : fmt(r.time)),
      r.misses && row(`${r.misses} missed ${r.misses === 1 ? 'gate' : 'gates'}`, '+' + fmt(r.misses * MISS)),
      row('Your time', r.dnf ? 'DNF' : fmt(r.score), 'sum'),
      !r.dnf && row(`${rival.who[0].toUpperCase() + rival.who.slice(1)} · ${fmt(rival.score)}`, signed(d), d <= 0 ? 'ahead' : 'behind'),
      retry && counted?.done && counted.score !== rival.score && row('Your counted run', fmt(counted.score)),
      target != null && target !== rival.score && row('To beat', fmt(target)),
    ]
    html = `<p class="kicker ${r.dnf || r.misses ? 'gold' : ''}">${kick}${how && ' · ' + how}</p><h2>${verdictOf(r)}</h2>
<div class="ledger">${rows.filter(Boolean).join('')}</div>
<p class="tip">${advice(r, r.went)}</p>${wentHTML(r)}${mode === 'daily' ? board.line(day) + nextMachine('downhill', day, { today }) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${r.log ? btn('watchmine', 'Watch', '', 'eye') : ''}${btn('retry', 'Ski again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New run', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their run', '', 'eye')
    const line = r.dnf ? '' : `<div class="legend"><span><i class="slow"></i>Slower than ${rival.who}</span><span><i class="quick"></i>Quicker</span></div>`
    note = `<div>${line}<p>${mode === 'daily' ? `A new run at midnight. ${retry ? 'Only your first run counts. ' : ''}` : ''}Ski again to race your own best.</p></div>`
  }
  put('#call', html)
  putControls(controls)
  put('#note', note)
  $('#note').hidden = !note
}

// ---------- sharing, sheets, toasts ----------

// The run as a picture, to save or share: the map as it ended, framed.
let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  // The mountain once it's settled, with your line coloured in, and not the big
  // time and the confetti on their way past.
  endedAt = drawnAt = -1e9
  resetEffects()
  await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)))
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
    alt: 'The mountain after your run' + (result.dnf ? '.' : ', in ' + fmt(result.score) + ' seconds, with your line drawn down it.'),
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
  pauseRun(true) // nobody can ski from behind a sheet
  $('#sheet-body').innerHTML = html + (buttons ? '<div class="row" style="margin-top:14px">' + buttons + '</div>' : '')
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
}
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) sheet.close()
})

function help() {
  write('downhill:seen-help', true)
  open(
    howTo(
      STEPS,
      `<p><b>Race to the bottom.</b> Ski from the start house, through seven gates in order, to the finish. Lowest time wins.</p>
<p><b>Steer live.</b> Hold the mouse button or your finger where you want the skier to go, or use ← and →. Hold it back up the hill to swing across and stop. The orange dots show where the skis are taking you, and turn red if that’s into a fall.</p>
<p><b>Tuck and brake.</b> Hold ↓, the right mouse button or Tuck for speed, and ↑ or Brake to snowplough. On a touch screen a finger held well ahead of the skier tucks too.</p>
<p><b>Speed.</b> The skier speeds up pointing down the hill and slows going across it. Steep pitches lie in shade, with tight contour lines; flats are bright, so carry your speed into them.</p>
<p><b>Turning.</b> The faster you go, the wider you turn, and a tuck turns wider still. Point sharply and the skis come round in a skid that scrubs speed. On ice you can hardly turn at all. Powder slows you right down.</p>
<p><b>Falls.</b> A tree, a rock or the net puts you down for a second and a half, and you start again from a standstill.</p>
<p><b>Gates.</b> Pass between the two flags. Knocking a pole costs nothing, but a missed gate adds ${MISS / 100} seconds.</p>
<p><b>The pace.</b> A forerunner opens every course, and theirs is the first time to beat. Two timing lines show how far ahead or behind you are.</p>
<p><b>Ghosts.</b> Share your run and your friend races your ghost. Ski again to race your own best.</p>
<p><b>Daily.</b> Everyone skis the same run each day, and only your first try counts. Practice runs never run out.</p>
<p><b>Keys.</b> ← → steer, Space points straight down, ↓ tucks, ↑ brakes, Enter drops in, Esc or P pauses.</p>`,
    ),
  )
  playSteps($('#sheet-body'), STEPS)
}

function stats() {
  const past = pastDays()
  const best = quickest(past)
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
        .map((p) => `<div><span>${prettyDay(p.day)}${p.drawn ? ' · drawn line' : ''}${p.misses ? ' · ' + p.misses + ' missed' : ''}</span><span>${fmt(p.score)}</span></div>`)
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

// For screen readers: what the picture shows as it happens.
const say = (text) => ($('#said').textContent = text)

const pressSound = soundButton($('nav [data-act=sound]'), { cue: () => sound('tick'), old: 'downhill:sound' })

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
      return result?.log && watch({ log: result.log }, MY_RUN)
    case 'watchshared':
      return shared && watch(shared, 'Their run')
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

const STEER_KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }
const STANCE_KEYS = { ArrowDown: 'tuck', KeyS: 'tuck', ArrowUp: 'brake', KeyW: 'brake' }
const held = new Set() // keys the run has taken, until they're let go
document.addEventListener('keydown', (e) => {
  if (sheet.open || e.target.closest?.('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return
  // Still held from the run: it mustn't scroll the time away.
  if (e.repeat && held.has(e.code) && !live()) return e.preventDefault()
  if (live() && (STEER_KEYS[e.code] || STANCE_KEYS[e.code] || e.code === 'Space')) held.add(e.code)
  const onButton = e.target.closest?.('button, a')
  if (STEER_KEYS[e.code] && live()) {
    e.preventDefault()
    if (e.repeat) return
    // A notch now, then another every few ticks while it's held.
    wantH = clamp(wantH + STEER_KEYS[e.code], 0, HEADINGS.length - 1)
    steerKeys.push(e.code)
    steerAt = run.tick + 6
    pointer = null
    look()
    begin()
  } else if (STANCE_KEYS[e.code] && live()) {
    e.preventDefault()
    stanceKeys.add(STANCE_KEYS[e.code])
    begin()
  } else if (e.code === 'Space' && live() && !onButton) {
    e.preventDefault()
    wantH = DOWNHILL
    pointer = null
    begin()
  } else if (e.key === 'Enter' && phase === 'ready' && !onButton) {
    e.preventDefault()
    begin()
  } else if ((e.code === 'Escape' || e.code === 'KeyP') && (phase === 'run' || phase === 'paused')) {
    e.preventDefault()
    pauseRun(phase === 'run')
  }
})
document.addEventListener('keyup', (e) => {
  held.delete(e.code)
  // Let go of one arrow with the other still down, and that one takes over.
  const k = steerKeys.indexOf(e.code)
  if (k >= 0) steerKeys.splice(k, 1)
  if (STANCE_KEYS[e.code]) stanceKeys.delete(STANCE_KEYS[e.code])
})
window.addEventListener('blur', () => {
  held.clear()
  letGo()
  pauseRun(true)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseRun(true)
})
window.addEventListener('pagehide', saveRun)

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
if (!read('downhill:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__downhill = {
  state: () => ({ phase, mode, day, tick: run.tick, log: rec.log.length, want: run.want, stance: run.stance, gates: run.gates.slice(), splits: run.splits.length, crashes: run.crashes, score: result?.score ?? null, skier: [run.x, run.y], ghost: rival.ghost }),
  drive: (fn) => (wantedHook = fn),
  rival: () => rival,
  go: () => begin(),
  course: () => course,
  run: () => run,
}

// Shrink saves from long ago (see arcade/tidy.js).
setTimeout(() => tidy(), 5000)
