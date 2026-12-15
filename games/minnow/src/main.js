// Minnow: game flow, drawing the path, the swim, panels, saving and sharing.
import { makeReef, AW, AH, SIBLINGS, RIDGES, HOME_R, ridgeY } from './reef.js'
import { newSwim, setPath, pathLeft, checkPath, step, play, scoreOf, TPS, LIMIT, MAX_POINTS, REACH } from './swim.js'
import { encodeSteps, decodeSteps, simplify } from './codec.js'
import { paintReef } from './paint.js'
import { draw, updateEffects, resetEffects, floatText, burst } from './render.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, history as pastDays, streak, shareText, share } from './store.js'
import { sound, setSound, unlock, swoosh, bubble } from './audio.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#map')
const g = ctx2d(canvas)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const TOTAL = SIBLINGS + 1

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
  fish: ['.........', '.........', '...####.#', '..######.', '.#.#####.', '..######.', '...####.#', '.........', '.........'],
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
  shared = null // a friend's swim from the link: { steps, result }
let reef = null,
  base = null
let phase = 'intro' // intro · plan · run · done · watch
let swim = null,
  steps = [], // the path set at each pause; null means carry on
  draft = [],
  strokes = [],
  kept = false, // the draft is the path left over from before the pause, untouched
  crashAt = null,
  lastStop = null,
  result = null
let acc = 0,
  speed = 1,
  speedPicked = false,
  introLeft = 0
let watching = null // { swim, steps, k, label, back }
let counted = null,
  retry = false
let drawing = null
let soundOn = read('minnow:sound') ?? true
let lastFrame = performance.now()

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
  resetEffects()
  shared = null
  if (h.digs) {
    const s = decodeSteps(h.digs)
    const res = s && play(reef, s)
    if (res?.finished && (target == null || res.score === target)) shared = { steps: s, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.steps?.length) {
    // Replay what was already swum today.
    const res = play(reef, counted.steps)
    if (res) {
      swim = res.swim
      steps = counted.steps.map((p) => (p ? p.map((q) => q.slice()) : null))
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
  swim = newSwim(reef)
  steps = []
  draft = []
  strokes = []
  kept = false
  crashAt = null
  lastStop = null
  result = null
  acc = 0
}

function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : 1.6
  if (!introLeft) return toPlan({ quiet: true })
  render()
}

function toPlan({ quiet = false } = {}) {
  phase = 'plan'
  // Over a ridge, the rest of your path is still there.
  draft = lastStop === 'ridge' ? pathLeft(swim) : []
  kept = draft.length > 1
  strokes = []
  crashAt = null
  introLeft = 0
  if (!quiet && lastStop === 'ridge') {
    sound('pause')
    toast('Over ridge ' + swim.ridge + '! Keep the path, or draw a new one from the minnow.')
  }
  render()
}

// ---------- drawing the path ----------

function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [clamp(((e.clientX - r.left) / r.width) * AW, 0, AW), clamp(((e.clientY - r.top) / r.height) * AH, 0, AH)]
}
const nearHead = ([x, y]) => (x - swim.x) ** 2 + (y - swim.y) ** 2 <= REACH * REACH

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (phase !== 'plan' || e.button !== 0) return
  canvas.setPointerCapture(e.pointerId)
  const xy = artXY(e)
  // Starting at the minnow replaces the path; anywhere else carries it on.
  if (kept && nearHead(xy)) {
    strokes.push(-1 - draft.length) // undo restores the kept path
    draft = []
  } else strokes.push(draft.length)
  kept = false
  crashAt = null
  drawing = { id: e.pointerId, saved: null }
  draft.push(xy)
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
  const k = strokes.pop()
  if (k < 0) {
    draft = pathLeft(swim)
    kept = true
  } else draft.length = k
  crashAt = null
  sound('undo')
  renderPanel()
}
function clearDraft() {
  if (!draft.length) return
  draft = []
  strokes = []
  kept = false
  crashAt = null
  sound('undo')
  renderPanel()
}

// ---------- swimming ----------

function go() {
  if (phase !== 'plan') return
  unlock()
  let p = null
  if (!kept || !steps.length) {
    p = simplify(draft, 1).slice(0, MAX_POINTS)
    const check = checkPath(reef, swim, p)
    if (!check.ok) {
      sound('nope')
      crashAt = check.at || null
      toast(check.error)
      return
    }
    // A path that stops short would strand the school mid-reef.
    const [ex, ey] = p[p.length - 1]
    const atHome = (ex - reef.home.x) ** 2 + (ey - reef.home.y) ** 2 <= (HOME_R + 6) ** 2
    if (!atHome && (swim.ridge >= RIDGES || ey > ridgeY(reef, swim.ridge, ex) - 12)) {
      sound('nope')
      toast(swim.ridge >= RIDGES ? 'Take the path all the way to the anemone.' : 'Take the path through a gap in the next ridge.')
      return
    }
    setPath(swim, p)
  }
  steps.push(p)
  if (mode === 'daily' && !retry && !counted?.done) write(keyFor(day), { steps })
  draft = []
  strokes = []
  kept = false
  acc = 0
  phase = 'run'
  if (!speedPicked) speed = 1
  sound('go')
  render()
}

// Advance a swim by whole ticks, with sounds and floating text.
function advance(s, ticks, onPause, loud = true) {
  for (let k = 0; k < ticks; k++) {
    const seen = s.events.length
    const why = step(reef, s)
    for (const ev of s.events.slice(seen)) {
      if (ev.type === 'join') {
        floatText(ev.x, ev.y - 9, 'FOUND!', '#ffe08a')
        burst(ev.x, ev.y, '#ffe08a', 6)
        if (loud) sound('join')
      } else if (ev.type === 'home') {
        floatText(ev.x, ev.y + 16, 'HOME!', '#ffb3f0')
        burst(ev.x, ev.y, '#ffb3f0', 10)
        if (loud) sound('home')
      } else if (ev.type === 'eaten') {
        floatText(ev.x, ev.y - 9, 'GULP!', '#ff8a8a')
        burst(ev.x, ev.y, '#ff4f5e', 10)
        if (loud) {
          sound('snap')
          bubble()
        }
      } else if (ev.type === 'spot') {
        if (loud) {
          sound('spot')
          swoosh()
        }
      }
    }
    s.events.length = 0
    if (why) {
      onPause(why)
      return true
    }
  }
  return false
}

function onPause(why) {
  lastStop = why
  if (why === 'done') return finish({ swim, finished: true, score: scoreOf(swim), home: swim.home, eaten: swim.eaten })
  toPlan()
}

function finish(res, { quiet = false } = {}) {
  result = res
  swim = res.swim
  phase = 'done'
  if (mode === 'daily' && !retry && !counted?.done) {
    counted = { steps, done: true, score: res.score, home: res.home }
    write(keyFor(day), counted)
  }
  if (!quiet) sound(target != null && res.score > target ? 'good' : res.home >= 4 ? 'good' : res.home >= 2 ? 'okay' : 'bad')
  render()
  if (mode === 'daily' && counted?.done) board.finished(day, encodeSteps(counted.steps))
}

function skipToPause() {
  if (phase === 'run') advance(swim, LIMIT + 10, onPause, false)
  else if (phase === 'watch') {
    while (!watching.over) advance(watching.swim, LIMIT + 10, watchPause, false)
    renderBoard()
    renderRibbon()
  }
}

// ---------- watching a swim ----------

function watch(src, label) {
  const s = newSwim(reef)
  setPath(s, src.steps[0])
  watching = { swim: s, steps: src.steps, k: 0, label, back: phase }
  resetEffects()
  phase = 'watch'
  if (!speedPicked) speed = 2
  render()
}
function watchPause(why) {
  const w = watching
  if (why === 'done') {
    w.over = true
    return renderPanel()
  }
  w.k++
  if (w.steps[w.k]) setPath(w.swim, w.steps[w.k])
}
function stopWatching() {
  const back = watching.back
  watching = null
  resetEffects()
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
    if (phase === 'run') advance(swim, n, onPause)
    else if (!watching.over) advance(watching.swim, n, watchPause, speed <= 2)
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.2
      renderBoard()
      renderRibbon()
    }
  }
  const view = {
    f: reef,
    base,
    swim: phase === 'watch' ? watching.swim : swim,
    now: now / 1000,
    moving: phase !== 'done' && !watching?.over,
    planning: phase === 'plan',
    draft: phase === 'plan' ? draft : null,
    crash: phase === 'plan' ? crashAt : null,
    reduced,
    label: labelNow(),
  }
  updateEffects(dt)
  draw(g, view)
  requestAnimationFrame(frame)
}

function labelNow() {
  if (phase === 'intro') return { text: reef.name.toUpperCase() }
  if (phase === 'done') return { text: result.home + ' OF ' + TOTAL + ' HOME · ' + result.score, color: '#ffe08a' }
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
  canvas.classList.toggle('locked', phase !== 'plan')
}

function renderBar() {
  $('#day').innerHTML = icon('fish', 15) + (mode === 'daily' ? 'Reef of ' + prettyDay(day) : 'Practice reef')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New reef', 'small')
}

function renderRibbon() {
  const s = phase === 'watch' ? watching.swim : swim
  $('#place').textContent = reef.name
  $('#clock').textContent = mmss(s.tick) + ' / ' + mmss(LIMIT)
}

function renderBoard() {
  const s = phase === 'watch' ? watching.swim : swim
  const icons = []
  for (let id = 0; id < TOTAL; id++) {
    const m = s.fish.find((q) => q.id === id)
    icons.push(`<i class="${m ? (m.state === 'join' ? 'swim' : m.state) : 'lost'}" title="${m ? m.state : 'lost'}"></i>`)
  }
  const inLine = s.fish.filter((m) => m.state === 'swim' || m.state === 'join').length
  const left = LIMIT - s.tick
  $('#board').innerHTML = `<div class="board-head"><span>${esc(reef.hero)}’s family</span><strong>${s.home}<small>of ${TOTAL} home</small></strong></div>
<ul>
<li><span class="lbl">School</span><span class="school">${icons.join('')}</span></li>
<li><span class="lbl">Swimming</span><span class="soft">${inLine} in the line${s.eaten ? ' · ' + s.eaten + ' eaten' : ''}</span></li>
<li><span class="lbl">Time</span><span class="bar time"><i style="width:${Math.round((left / LIMIT) * 100)}%"></i></span><b>${mmss(left)}</b></li>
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
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(reef.name)}</p><h2>Time to go home</h2><p class="lede">${esc(reef.hero)}’s anemone is at the top of the reef, and ${SIBLINGS} brothers and sisters are lost along the way.</p>`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'plan') {
    const first = !steps.length
    const challenge = shared && first ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend brought ${shared.result.home} of ${TOTAL} home.</p>` : ''
    let kick, head, lede
    if (first) {
      kick = 'Start'
      head = 'Draw the way home'
      lede = `Drag from ${esc(reef.hero)} to the anemone at the top. Swim close to a lost fish and it joins the line. The barracuda lunges at fish out in the open ahead of it; morays snap at anything by their holes. Kelp and silver shoals hide you.`
    } else {
      kick = 'Over ridge ' + swim.ridge
      head = 'Keep going?'
      lede = kept
        ? 'The reef pauses at each ridge. Your path is still there: carry on, or draw a new one from the minnow.'
        : 'Draw on from the minnow. Through a gap in the next ridge, then up to the anemone.'
    }
    html = `<p class="kicker">${kick} · ${mmss(swim.tick)}</p><h2>${head}</h2><p class="lede">${lede}</p>${challenge}`
    controls =
      btn('go', first ? 'Swim!' : kept ? 'Carry on' : 'Swim on', 'primary', 'play') +
      `<div class="row">${btn('undo', 'Undo', '', 'undo', strokes.length ? '' : 'disabled')}${btn('clear', 'Clear', '', 'trash', draft.length ? '' : 'disabled')}</div>`
    if (shared && first) controls += btn('watchshared', 'Watch their swim', '', 'eye')
    note = `<div class="legend"><span><i class="path"></i>Your path</span><span><i class="sight"></i>Barracuda sees</span><span><i class="moray"></i>Moray reach</span></div>`
  } else if (phase === 'run') {
    html = `<p class="kicker">Swimming</p><h2>Off they go</h2><p class="lede">${
      swim.ridge < RIDGES ? 'The reef pauses when ' + esc(reef.hero) + ' crosses the next ridge.' : 'Nearly there. Keep going!'
    }</p>`
    controls = speedRow()
  } else if (phase === 'watch') {
    const w = watching
    html = `<p class="kicker">Replay</p><h2>${esc(w.label)}</h2><p class="lede">${
      w.over ? w.swim.home + ' of ' + TOTAL + ' home, ' + scoreOf(w.swim) + ' points.' : 'The whole swim, every path.'
    }</p>`
    controls = (w.over ? '' : speedRow().replace('Skip', 'End')) + btn('stopwatch', w.over ? 'Back' : 'Stop watching', w.over ? 'primary' : '', w.over ? 'next' : 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const beat = target != null && r.score > target
    const verdict = beat ? 'Beat it!' : r.home === TOTAL ? 'The whole family!' : r.home >= 4 ? 'Nearly everyone' : r.home >= 2 ? 'A few made it' : r.home === 1 ? 'Home alone' : 'Lost at sea'
    const bonus = r.home ? r.score - r.home * 100 : 0
    html = `<p class="kicker">${kick} · home time</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Fish home</span><span>${r.home} of ${TOTAL}</span></div><div><span>Eaten on the way</span><span>${r.eaten}</span></div><div><span>Seconds to spare</span><span>${bonus}</span></div><div class="sum"><span>Score</span><span>${r.score}</span></div>${
      retry && counted?.done ? `<div><span>Your counted swim</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) : ''}`
    controls = btn('share', 'Share', 'primary', 'share') + `<div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New reef', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their swim', '', 'eye')
    note = mode === 'daily' ? `<span>A new reef at midnight. ${retry ? 'Only your first try counts.' : ''}</span>` : ''
  }
  $('#call').innerHTML = html
  $('#controls').innerHTML = controls
  $('#note').innerHTML = note
  $('#note').hidden = !note
}

// ---------- sharing, sheets, toasts ----------

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeSteps(steps)
  const check = play(reef, decodeSteps(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (check?.score === result.score ? '/' + code : '')
  const text = shareText({ title: mode === 'daily' ? prettyDay(day) : 'Practice', score: result.score, home: result.home, eaten: result.eaten, total: TOTAL, url })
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
  write('minnow:seen-help', true)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>How to play</h2>
<p><b>Swim home.</b> A little minnow has to cross the reef to its anemone at the top, and bring as many of its lost brothers and sisters as it can.</p>
<p><b>Draw the path.</b> Drag from the minnow. It swims along your path at a steady pace, a little slower through kelp, and can’t swim through coral: find the gaps in the ridges.</p>
<p><b>Gather the family.</b> Swim close to a lost fish and it joins the line behind you, following exactly where you went. A long line is slow to get past danger.</p>
<p><b>Predators.</b> The barracuda patrols its beat. If it sees a fish out in the open ahead of it, it tenses (watch for the !) and lunges. Kelp and the silver shoals hide you from it. Morays snap at any fish that passes their holes. If the minnow itself is eaten, the next fish in line leads on.</p>
<p><b>Ridges.</b> The reef pauses each time the minnow crosses a ridge. Carry on, or draw a new path from the minnow.</p>
<p><b>Score.</b> A hundred for each fish home, and a point for each second to spare.</p>
<p><b>Daily.</b> Everyone gets the same reef each day, and only your first try counts. Practice reefs never run out.</p>
<p><b>Keys.</b> Ctrl+Z undoes a stroke, Enter swims.</p>`)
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
      return watch({ steps }, 'Your swim')
    case 'watchshared':
      return shared && watch(shared, 'Their swim')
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
      write('minnow:sound', soundOn)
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
  $('#reset').textContent = 'New reef in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'run') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s swim")
}
const board = makeBoard({ game: 'minnow', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has swum today’s reef yet.' })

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
if (!read('minnow:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__minnow = {
  state: () => ({ phase, mode, day, tick: swim.tick, ridge: swim.ridge, steps: steps.length, draft: draft.length, kept, home: swim.home, eaten: swim.eaten, score: result?.score ?? (phase === 'done' ? scoreOf(swim) : null) }),
  reef: () => reef,
  swim: () => swim,
}
