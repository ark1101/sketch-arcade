// Herd: game flow, drawing the dog's runs, panels, saving and sharing.
import { makeField, AW, AH } from './field.js'
import { newHerd, setPath, step, pauseReason, play, scoreOf, TPS, LIMIT, PEN_POINTS, TIME_POINTS, MAX_POINTS } from './flock.js'
import { encodePaths, decodePaths, simplify } from './codec.js'
import { paintGround, paintFences } from './paint.js'
import { draw, updateEffects, resetEffects, floatText } from './render.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, history as pastDays, streak, shareText, share } from './store.js'
import { sound, setSound, unlock } from './audio.js'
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
  sheep: ['.........', '..#.#.#..', '.#######.', '#########', '#######.#', '.#######.', '..#...#..', '..#...#..', '.........'],
  clock: ['..#####..', '.#..#..#.', '#...#...#', '#...#...#', '#...###.#', '#.......#', '#.......#', '.#.....#.', '..#####..'],
  paw: ['.#...#...', '.#...#...', '.........', '#..#..#..', '.........', '..###....', '.#####...', '.#####...', '..#.#....'],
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
  shared = null // a friend's run from the link: { paths, result }
let field = null,
  ground = null,
  fenceLayer = null
let phase = 'intro' // intro · plan · run · done · watch
let herd = null,
  paths = [], // committed runs
  draft = [], // the run being drawn
  strokes = [], // lengths of draft before each stroke, for undo
  lastStop = null,
  result = null
let acc = 0,
  speed = 1,
  speedPicked = false,
  introLeft = 0
let watching = null // { herd, paths, k, label, back }
let counted = null,
  retry = false
let drawing = null,
  hover = null
let soundOn = read('herd:sound') ?? true
let lastFrame = performance.now()
let lastBaa = 0

// ---------- the field ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  field = makeField(mode === 'daily' ? day : 'practice:' + seedId)
  ground = paintGround(field)
  fenceLayer = paintFences(field)
  resetEffects()
  shared = null
  if (h.digs) {
    const p = decodePaths(h.digs)
    const res = p && play(field, p)
    if (res?.finished && (target == null || res.score === target)) shared = { paths: p, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.paths?.length) {
    // Replay what was already run today.
    const res = play(field, counted.paths)
    if (res) {
      herd = res.herd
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
  herd = newHerd(field)
  paths = []
  draft = []
  strokes = []
  lastStop = null
  result = null
  acc = 0
}

function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : 1.6
  if (!introLeft) return toPlan()
  sound('bark')
  render()
}

function toPlan({ quiet = false } = {}) {
  phase = 'plan'
  draft = []
  strokes = []
  introLeft = 0
  if (!quiet && lastStop === 'gate') {
    sound('gate')
    toast(herd.gate >= field.fences.length ? 'Through the last gate! Now into the pen.' : 'Through the first gate!')
  } else if (!quiet && lastStop === 'idle') toast(field.dogName + ' is waiting. Draw her next run.')
  render()
}

// ---------- drawing the dog's run ----------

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
  const xy = artXY(e)
  if (!drawing) {
    hover = e.pointerType === 'mouse' ? sheepAt(xy) : null
    return
  }
  if (e.pointerId !== drawing.id) return
  const last = draft[draft.length - 1]
  if ((xy[0] - last[0]) ** 2 + (xy[1] - last[1]) ** 2 >= 9) draft.push(xy)
  if (draft.length > 900) draft.length = 900
})
function endStroke() {
  if (!drawing) return
  drawing = null
  renderPanel()
}
canvas.addEventListener('pointerup', endStroke)
canvas.addEventListener('pointercancel', endStroke)
canvas.addEventListener('pointerleave', () => (hover = null))

function sheepAt([x, y]) {
  let best = null,
    bd = 36
  herd.sheep.forEach((s, i) => {
    const d = (s.x - x) ** 2 + (s.y - y) ** 2
    if (d < bd) {
      bd = d
      best = i
    }
  })
  return best
}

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

// ---------- running ----------

function go() {
  if (phase !== 'plan') return
  unlock()
  const p = simplify(draft).slice(0, MAX_POINTS)
  if (!p.length) {
    sound('nope')
    toast('Draw ' + field.dogName + '’s run first: drag from her across the field.')
    return
  }
  paths.push(p)
  setPath(herd, p)
  if (mode === 'daily' && !retry && !counted?.done) write(keyFor(day), { paths })
  draft = []
  strokes = []
  acc = 0
  phase = 'run'
  if (!speedPicked) speed = 1
  sound('whistle')
  render()
}

// Advance the live flock by whole ticks; stop at the next pause.
function advance(h, ticks, onPause) {
  for (let k = 0; k < ticks; k++) {
    const before = h.sheep.map((s) => [s.alarm, s.penned])
    step(field, h)
    h.sheep.forEach((s, i) => {
      if (s.penned && !before[i][1]) {
        floatText(s.x, s.y - 8, '+' + PEN_POINTS, '#fff4c8')
        sound('pen')
      } else if (s.alarm >= 1 && before[i][0] < 0.3) {
        const now = performance.now()
        if (now - lastBaa > 700) {
          lastBaa = now
          floatText(s.x, s.y - 8, 'BAA', '#ffffff')
          sound('baa')
        }
      }
    })
    const why = pauseReason(field, h)
    if (why) {
      onPause(why)
      return true
    }
  }
  return false
}

function onPause(why) {
  lastStop = why
  if (why === 'done' || why === 'time') {
    const res = play(field, paths)
    return finish(res)
  }
  toPlan()
}

function finish(res, { quiet = false } = {}) {
  result = res
  herd = res.herd
  phase = 'done'
  if (mode === 'daily' && !retry && !counted?.done) {
    counted = { paths, done: true, score: res.score, penned: res.penned, seconds: res.seconds }
    write(keyFor(day), counted)
  }
  if (!quiet) sound(res.all ? 'good' : res.penned >= res.of / 2 ? 'okay' : 'bad')
  render()
  if (mode === 'daily' && counted?.done) board.finished(day, encodePaths(counted.paths))
}

function skipToPause() {
  if (phase === 'run') advance(herd, LIMIT, onPause)
  else if (phase === 'watch') {
    while (phase === 'watch') advance(watching.herd, LIMIT, watchPause)
  }
}

// ---------- watching a run ----------

function watch(run, label) {
  const h = newHerd(field)
  setPath(h, run.paths[0])
  watching = { herd: h, paths: run.paths, k: 0, label, back: phase }
  resetEffects()
  phase = 'watch'
  if (!speedPicked) speed = 2
  render()
}
function watchPause(why) {
  const w = watching
  if (why === 'done' || why === 'time' || w.k + 1 >= w.paths.length) return stopWatching()
  w.k++
  if (why === 'gate') sound('gate')
  setPath(w.herd, w.paths[w.k])
}
function stopWatching() {
  const back = watching.back
  watching = null
  phase = back
  render()
}

// ---------- the loop ----------

let panelTimer = 0
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  if (phase === 'intro') {
    introLeft -= dt
    if (introLeft <= 0) toPlan({ quiet: true })
  } else if (phase === 'run' || phase === 'watch') {
    acc += dt * TPS * speed
    const n = Math.floor(acc)
    acc -= n
    if (phase === 'run') advance(herd, n, onPause)
    else advance(watching.herd, n, watchPause)
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.25
      renderBoard()
      renderRibbon()
    }
  }
  const shown = phase === 'watch' ? watching.herd : herd
  const view = {
    field,
    ground,
    fences: fenceLayer,
    herd: shown,
    now: now / 1000,
    moving: phase === 'run' || phase === 'watch',
    running: phase === 'run' || phase === 'watch',
    planning: phase === 'plan',
    draft: phase === 'plan' ? draft : null,
    hover: phase === 'plan' ? hover : null,
    overlays: true,
    reduced,
    label: labelNow(shown),
  }
  updateEffects(dt, view)
  draw(g, view)
  requestAnimationFrame(frame)
}

function labelNow(h) {
  if (phase === 'intro') return { text: field.name.toUpperCase() }
  if (phase === 'done') return result.all ? { text: 'ALL PENNED!', color: '#fff4c8', bg: '#3f6b2a' } : { text: "TIME'S UP", color: '#ffd6d0', bg: '#6b2a2a' }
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
  $('#day').innerHTML = icon('sheep', 15) + (mode === 'daily' ? 'Flock of ' + prettyDay(day) : 'Practice field')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New field', 'small')
}

function renderRibbon() {
  const h = phase === 'watch' ? watching.herd : herd
  $('#place').textContent = field.name
  $('#clock').textContent = mmss(h.tick) + ' / ' + mmss(LIMIT)
}

function renderBoard() {
  const h = phase === 'watch' ? watching.herd : herd
  const s = scoreOf(h)
  const pct = Math.round((s.penned / s.of) * 100)
  const steps = [...field.fences.map((_, i) => 'Gate ' + (i + 1)), 'Pen']
  const marks = steps
    .map((name, i) => {
      const done = i < h.gate || (i === field.fences.length && s.all)
      const now = i === h.gate && !s.all
      return `<i class="stage ${done ? 'ok' : now ? 'now' : ''}">${name}</i>`
    })
    .join('')
  const left = LIMIT - h.tick
  $('#board').innerHTML = `<div class="board-head"><span>${esc(field.name)}</span><strong>${phase === 'done' ? result.score : ''}<small>${phase === 'done' ? 'pts' : ''}</small></strong></div>
<ul>
<li><span class="lbl">Penned</span><span class="bar"><i style="width:${pct}%"></i></span><b>${s.penned}<small>/${s.of}</small></b></li>
<li><span class="lbl">Progress</span><span class="stages">${marks}</span></li>
<li><span class="lbl">Time left</span><span class="bar time"><i style="width:${Math.round((left / LIMIT) * 100)}%"></i></span><b>${mmss(left)}</b></li>
</ul>`
}

const speedRow = () =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${btn('skip', 'Skip', 'small', 'ff')}</div>`

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  const dogName = esc(field.dogName)
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(field.name)}</p><h2>Bring them in</h2><p class="lede">Twelve sheep, two gates and a pen, and ${dogName} is ready to work.</p>`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'plan') {
    const where = herd.gate < field.fences.length ? (herd.gate === 0 ? 'Through the first gate' : 'Through the second gate') : 'Into the pen'
    const first = !paths.length
    const challenge = shared && first ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend penned ${shared.result.penned} in ${mmss(shared.result.herd.tick)}.</p>` : ''
    html = `<p class="kicker">${where} · run ${paths.length + 1}</p><h2>Send ${dogName} out</h2><p class="lede">${
      first
        ? `Drag from ${dogName} to draw her run. Sheep run from her and stick together, so swing round behind them and walk them toward the open gate.`
        : `Draw ${dogName}’s next run. The flock pauses each time it gets through a gate, or when she finishes a run.`
    }</p>${challenge}`
    controls =
      btn('go', 'Whistle', 'primary', 'play') +
      `<div class="row">${btn('undo', 'Undo', '', 'undo', strokes.length ? '' : 'disabled')}${btn('clear', 'Clear', '', 'trash', draft.length ? '' : 'disabled')}</div>`
    if (shared && first) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = `<div class="legend"><span><i class="path"></i>${dogName}’s run</span><span><i class="reach"></i>Sheep run from inside this</span></div>`
  } else if (phase === 'run') {
    html = `<p class="kicker">Run ${paths.length}</p><h2>Away, ${dogName}!</h2><p class="lede">Watch the flock. You’ll draw again when they get through the gate or ${dogName} finishes her run.</p>`
    controls = speedRow()
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">Every run of the dog, one after another.</p>`
    controls = speedRow().replace('Skip', 'End') + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const verdict = r.all ? (r.left >= 60 ? 'Champion dog' : 'All penned') : r.penned >= 9 ? 'Nearly there' : r.penned ? 'Some strays' : 'Sheep everywhere'
    html = `<p class="kicker ${r.all ? '' : 'gold'}">${kick} · ${paths.length} run${paths.length === 1 ? '' : 's'}</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Sheep penned · ${r.penned} × ${PEN_POINTS}</span><span>${r.penned * PEN_POINTS}</span></div><div><span>${r.all ? 'Time to spare · ' + r.left + ' s × ' + TIME_POINTS : 'Time bonus · needs all ' + r.of}</span><span>${r.left * TIME_POINTS}</span></div><div class="sum"><span>Total</span><span>${r.score}</span></div>${
      retry && counted?.done ? `<div><span>Your counted run</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) : ''}`
    controls = btn('share', 'Share', 'primary', 'share') + `<div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New field', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = mode === 'daily' ? `<span>A new flock at midnight. ${retry ? 'Only your first run counts.' : ''}</span>` : ''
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
  const check = play(field, decodePaths(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (check?.score === result.score ? '/' + code : '')
  const text = shareText({
    title: mode === 'daily' ? prettyDay(day) : 'Practice',
    penned: result.penned,
    of: result.of,
    time: result.all ? mmss(result.herd.tick) : null,
    score: result.score,
    url,
  })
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
  write('herd:seen-help', true)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>How to play</h2>
<p><b>Bring the flock home.</b> Twelve sheep graze at the bottom of the field. Get them through both gates and into the pen at the top. You only steer the dog.</p>
<p><b>Draw her run.</b> Drag from the dog to draw where she runs, then whistle. Tap to add a straight line. Undo takes back a stroke.</p>
<p><b>Sheep.</b> They run from the dog when she comes within the dotted circle, and they try to stay together. Come at them from behind to drive them forward; come from the side to turn them.</p>
<p><b>Pauses.</b> The field stops for your next run when the whole flock is through a gate, or when the dog finishes her run.</p>
<p><b>Scoring.</b> ${PEN_POINTS} points for every sheep in the pen. Pen all twelve and every second left on the clock is worth ${TIME_POINTS} more. You have 2½ minutes.</p>
<p><b>Daily.</b> Everyone gets the same field each day, and only your first try counts. Practice fields never run out.</p>
<p><b>Keys.</b> Ctrl+Z undoes a stroke, Enter whistles.</p>`)
}

function stats() {
  const past = pastDays()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  const full = past.filter((p) => p.penned >= 12).length
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Days</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best</span></div></div>
${
  past.length
    ? `<p>You penned the whole flock on <b>${full}</b> of ${past.length} day${past.length === 1 ? '' : 's'}.</p><div class="ledger">` +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)} · ${p.penned}/12</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a day’s flock to start your record.</p>'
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
      return clearDraft()
    case 'speed':
      speed = Number(b.dataset.v)
      speedPicked = true
      return renderPanel()
    case 'skip':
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
    case 'retry':
      retry = mode === 'daily'
      resetEffects()
      reset()
      return toPlan({ quiet: true })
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
      write('herd:sound', soundOn)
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
  $('#reset').textContent = 'New flock in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'run') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s run")
}
const board = makeBoard({ game: 'herd', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has penned today’s flock yet.' })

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
if (!read('herd:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__herd = {
  state: () => ({ phase, mode, day, tick: herd.tick, gate: herd.gate, runs: paths.length, draft: draft.length, penned: herd.sheep.filter((s) => s.penned).length, score: result?.score ?? null, dog: [herd.dog.x, herd.dog.y] }),
  field: () => field,
  herd: () => herd,
}
