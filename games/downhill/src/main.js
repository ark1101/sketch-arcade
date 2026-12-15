// Downhill Line: game flow, drawing the line, the countdown, ghosts, panels,
// saving and sharing.
import { makeCourse, AW, AH, GATES } from './course.js'
import { newRun, setPath, step, lineLeft, play, scoreOf, hundredths, TPS, LIMIT, MAX_POINTS, MAX_LINES, MISS } from './ski.js'
import { encodePaths, decodePaths, simplify } from './codec.js'
import { paintGround } from './paint.js'
import { draw, updateEffects, resetEffects, floatText, burst } from './render.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, history as pastDays, streak, shareText, share, fmt } from './store.js'
import { sound, setSound, unlock, whoosh, scrape, thud, cheer } from './audio.js'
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
  stop: ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'],
  flag: ['.#.......', '.####....', '.######..', '.####....', '.#.......', '.#.......', '.#.......', '.#.......', '###......'],
  ghost: ['..#####..', '.#######.', '##.###.##', '##.###.##', '#########', '#########', '#########', '##.#.#.##', '#...#...#'],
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
const kmh = (s) => Math.round(s * 38)

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's run from the link: { paths, result }
let course = null,
  ground = null
let phase = 'intro' // intro · plan · count · run · done · watch
let run = null,
  paths = [], // lines already skied
  draft = [], // the line being drawn
  strokes = [], // lengths of draft before each stroke, for undo
  lastStop = null,
  result = null
let acc = 0,
  speed = 1,
  speedPicked = false,
  introLeft = 0,
  countLeft = 0
let watching = null // { run, paths, k, label, back }
let ghost = null // { run, label }: a run to race against
let counted = null,
  retry = false
let drawing = null
let soundOn = read('downhill:sound') ?? true
let lastFrame = performance.now()
let lastScrape = 0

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
    const p = decodePaths(h.digs)
    const res = p && play(course, p)
    if (res?.finished && (target == null || res.score === target)) shared = { paths: p, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.paths?.length) {
    // Replay what was already skied today.
    const res = play(course, counted.paths)
    if (res) {
      run = res.run
      paths = counted.paths.map((p) => p.slice())
      lastStop = res.stops[res.stops.length - 1]?.why ?? null
      if (res.finished) return finish(res, { quiet: true })
      return toPlan({ quiet: true })
    }
    counted = null
    reset()
  }
  startIntro()
}

function reset() {
  run = newRun(course)
  paths = []
  draft = []
  strokes = []
  lastStop = null
  result = null
  acc = 0
  ghost = shared ? { run: shared.result.run, label: 'Their ghost' } : null
}

function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : 1.6
  if (!introLeft) return toPlan()
  whoosh()
  render()
}

function toPlan({ quiet = false } = {}) {
  phase = 'plan'
  // After a split the rest of your line is still there; after a fall, draw anew.
  draft = lastStop === 'split' ? lineLeft(run) : []
  strokes = []
  introLeft = 0
  if (!quiet && lastStop === 'split') {
    const t = run.splits[run.splits.length - 1]
    let text = 'Split ' + run.splits.length + ': ' + fmt(hundredths(t))
    const theirs = ghost?.run.splits[run.splits.length - 1]
    if (theirs != null) {
      const d = hundredths(t) - hundredths(theirs)
      text += d <= 0 ? ' · ' + fmt(-d) + ' ahead' : ' · ' + fmt(d) + ' behind'
    }
    const missed = run.gates.filter((x) => x === 'miss').length
    if (missed) text += ' · +' + (missed * MISS) / 100 + ' s for missed gates'
    sound('split')
    toast(text)
  } else if (!quiet && lastStop === 'crash') toast('Wipeout! Draw a new line from where ' + course.racer + ' landed.')
  render()
}

// ---------- drawing the line ----------

function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [clamp(((e.clientX - r.left) / r.width) * AW, 0, AW), clamp(((e.clientY - r.top) / r.height) * AH, 0, AH)]
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (phase !== 'plan' || e.button !== 0) return
  canvas.setPointerCapture(e.pointerId)
  strokes.push(draft.length)
  drawing = { id: e.pointerId }
  draft.push(artXY(e))
  e.preventDefault()
})
canvas.addEventListener('pointermove', (e) => {
  if (!drawing || e.pointerId !== drawing.id) return
  const xy = artXY(e)
  const last = draft[draft.length - 1]
  if ((xy[0] - last[0]) ** 2 + (xy[1] - last[1]) ** 2 >= 6) draft.push(xy)
  if (draft.length > 900) draft.length = 900
})
function endStroke() {
  if (!drawing) return
  drawing = null
  renderPanel()
}
canvas.addEventListener('pointerup', endStroke)
canvas.addEventListener('pointercancel', endStroke)

function undo() {
  if (!strokes.length) return
  draft.length = strokes.pop()
  sound('undo')
  renderPanel()
}
function clearDraft() {
  if (!draft.length) return
  strokes.push(draft.length)
  draft = []
  sound('undo')
  renderPanel()
}

// ---------- skiing ----------

function go() {
  if (phase !== 'plan') return
  unlock()
  const p = simplify(draft, 1).slice(0, MAX_POINTS)
  if (!p.length || paths.length >= MAX_LINES) {
    sound('nope')
    toast('Draw a line first: drag from ' + course.racer + ' down through the gates.')
    return
  }
  paths.push(p)
  setPath(run, p)
  if (mode === 'daily' && !retry && !counted?.done) write(keyFor(day), { paths })
  draft = []
  strokes = []
  acc = 0
  if (!speedPicked) speed = 1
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

// Advance a run by whole ticks, with sounds and floating text; stop at a pause.
function advance(r, ticks, onPause, loud = true) {
  for (let k = 0; k < ticks; k++) {
    const seen = r.events.length
    const why = step(course, r)
    for (const ev of r.events.slice(seen)) {
      if (ev.type === 'gate') {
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
    if (why) {
      onPause(why)
      return true
    }
  }
  return false
}

function onPause(why) {
  lastStop = why
  if (why === 'done') return finish(play(course, paths))
  toPlan()
}

function finish(res, { quiet = false } = {}) {
  result = res
  run = res.run
  phase = 'done'
  if (mode === 'daily' && !retry && !counted?.done) {
    counted = { paths, done: true, score: res.score, time: res.time, misses: res.misses, crashes: res.crashes }
    write(keyFor(day), counted)
  }
  if (!quiet) {
    const great = !res.dnf && !res.misses
    sound(great ? 'good' : res.dnf ? 'bad' : 'okay')
    if (great) cheer()
  }
  render()
  if (mode === 'daily' && counted?.done && counted.score > 0) board.finished(day, encodePaths(counted.paths))
}

function skipToPause() {
  if (phase === 'run') advance(run, LIMIT * 2, onPause, false)
  else if (phase === 'watch') {
    while (phase === 'watch') advance(watching.run, LIMIT * 2, watchPause, false)
  }
}

// ---------- watching a run ----------

function watch(src, label) {
  const r = newRun(course)
  setPath(r, src.paths[0])
  watching = { run: r, paths: src.paths, k: 0, label, back: phase }
  resetEffects()
  phase = 'watch'
  if (!speedPicked) speed = 1
  render()
}
function watchPause(why) {
  const w = watching
  if (why === 'done' || w.k + 1 >= w.paths.length) return stopWatching()
  w.k++
  setPath(w.run, w.paths[w.k])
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
    if (introLeft <= 0) toPlan({ quiet: true })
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
    acc += dt * TPS * speed
    const n = Math.floor(acc)
    acc -= n
    if (phase === 'run') advance(run, n, onPause)
    else advance(watching.run, n, watchPause, speed <= 2)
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
    planning: phase === 'plan',
    draft: phase === 'plan' ? draft : null,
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
  return null
}

// ---------- panels ----------

function render() {
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', phase !== 'plan')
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

const speedRow = () =>
  `<div class="row speeds" role="group" aria-label="Speed">${[0.5, 1, 2]
    .map((v) => btn('speed', v === 0.5 ? '½×' : v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${btn('skip', 'Skip', 'small', 'ff')}</div>`

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  const who = esc(course.racer)
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(course.name)}</p><h2>Drop in</h2><p class="lede">${GATES} gates, two timing splits and the clock. ${who} skis wherever you draw.</p>`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'plan') {
    const first = !paths.length
    const challenge = shared && first ? `<p class="tip"><b>Beat ${fmt(shared.result.score)}.</b> Their ghost races you down. ${shared.result.misses ? 'They missed ' + shared.result.misses + '.' : 'They made every gate.'}</p>` : ''
    let kick, head, lede
    if (first) {
      kick = 'At the start · line 1'
      head = 'Draw your line'
      lede = `Drag from ${who} down the hill, through the gates in order. Straight lines build speed; turn too sharply at speed and ${who} skids wide and scrubs it off.`
    } else if (lastStop === 'split') {
      kick = 'Split ' + run.splits.length + ' · line ' + (paths.length + 1)
      head = 'Keep it going'
      lede = `The clock is stopped. The rest of your line is still there: change it, or press Go.`
    } else {
      kick = 'Line ' + (paths.length + 1)
      head = 'Back on your feet'
      lede = `Draw a new line from where ${who} landed. The clock kept running while ${who} was down.`
    }
    html = `<p class="kicker">${kick}</p><h2>${head}</h2><p class="lede">${lede}</p>${challenge}`
    controls =
      btn('go', first ? 'Drop in' : 'Go', 'primary', 'play') +
      `<div class="row">${btn('undo', 'Undo', '', 'undo', strokes.length ? '' : 'disabled')}${btn('clear', 'Clear', '', 'trash', draft.length ? '' : 'disabled')}</div>`
    if (shared && first) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = `<div class="legend"><span><i class="line"></i>Your line</span><span><i class="mom"></i>Speed and heading</span><span><i class="ice"></i>Ice</span><span><i class="powder"></i>Powder</span></div>`
  } else if (phase === 'count' || phase === 'run') {
    html = `<p class="kicker">Line ${paths.length}</p><h2>Go, ${who}!</h2><p class="lede">The clock stops at each timing split, and after a fall, so you can draw again.</p>`
    controls = speedRow()
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">The whole run, top to bottom, with every line.</p>`
    controls = speedRow().replace('Skip', 'End') + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const beat = target != null && !r.dnf && r.score < target
    const verdict = r.dnf ? 'Did not finish' : beat ? 'Fastest down!' : r.misses ? (r.misses === 1 ? 'Missed a gate' : 'Missed gates') : r.crashes ? 'Down in one piece' : 'Clean run'
    html = `<p class="kicker ${r.dnf || r.misses ? 'gold' : ''}">${kick} · ${paths.length} line${paths.length === 1 ? '' : 's'}</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Run time${r.crashes ? ' · ' + r.crashes + (r.crashes === 1 ? ' fall' : ' falls') : ''}</span><span>${r.dnf ? 'DNF' : fmt(r.time)}</span></div><div><span>Missed gates · ${r.misses} × ${fmt(MISS)}</span><span>+${fmt(r.misses * MISS)}</span></div><div class="sum"><span>Your time</span><span>${r.dnf ? 'DNF' : fmt(r.score)}</span></div>${
      retry && counted?.done ? `<div><span>Your counted run</span><span>${fmt(counted.score)}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${fmt(target)}</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) : ''}`
    controls = btn('share', 'Share', 'primary', 'share') + `<div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Ski again', '', 'retry')}</div>`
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

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodePaths(paths)
  const check = play(course, decodePaths(code) || [])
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
<p><b>Race to the bottom.</b> Draw the skier’s line from the start hut, through seven gates in order, to the finish. Lowest time wins.</p>
<p><b>Draw the line.</b> Drag from the skier down the hill, then drop in. Tap to add a straight line. Undo takes back a stroke.</p>
<p><b>Speed.</b> The skier speeds up pointing down the hill and slows going across it. Steep pitches have tight contour lines; flats have none, so carry your speed into them.</p>
<p><b>Turning.</b> The faster you go, the wider you have to turn. A turn too sharp for your speed makes a skid: the skier slides wide and loses speed. On ice you can hardly turn at all. Powder slows you right down.</p>
<p><b>Pauses.</b> The clock stops at each timing split so you can draw the next part, and after a fall. A fall into a tree, rock or net costs about two seconds.</p>
<p><b>Gates.</b> Pass between the two flags. A missed gate adds ${MISS / 100} seconds.</p>
<p><b>Ghosts.</b> Share your run and your friend races your ghost. Ski again to race your own.</p>
<p><b>Daily.</b> Everyone skis the same run each day, and only your first try counts. Practice runs never run out.</p>
<p><b>Keys.</b> Ctrl+Z undoes a stroke, Enter drops in.</p>`)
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
      return go()
    case 'undo':
      return undo()
    case 'clear':
      return clearDraft()
    case 'speed':
      speed = Number(b.dataset.v)
      speedPicked = true
      return renderPanel()
    case 'skip':
      if (phase === 'count') {
        phase = 'run'
        render()
      }
      return skipToPause()
    case 'skipintro':
      return toPlan({ quiet: true })
    case 'share':
      return shareRun()
    case 'watchmine':
      return watch({ paths }, 'Your run')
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
      return toPlan({ quiet: true })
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
      write('downhill:sound', soundOn)
      updateSoundButton()
      if (soundOn) sound('tick')
      return
  }
})

document.addEventListener('keydown', (e) => {
  if (sheet.open || e.target.closest?.('input, textarea')) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && phase === 'plan') {
    e.preventDefault()
    undo()
  } else if (e.key === 'Enter' && phase === 'plan' && !e.target.closest?.('button')) {
    e.preventDefault()
    go()
  }
})

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000)
  $('#reset').textContent = 'New run in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'run') load()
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
  state: () => ({ phase, mode, day, tick: run.tick, lines: paths.length, draft: draft.length, gates: run.gates.slice(), splits: run.splits.length, crashes: run.crashes, score: result?.score ?? null, skier: [run.x, run.y], ghost: !!ghost }),
  course: () => course,
  run: () => run,
}
