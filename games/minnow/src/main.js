// Minnow: game flow, steering live, the swim, panels, saving and sharing.
import { makeReef, AW, AH, SIBLINGS, RIDGES } from './reef.js'
import { newSwim, step, stepLog, play, scoreOf, recorder, TPS, LIMIT } from './swim.js'
import { encodeLog, decodeLog } from './codec.js'
import { paintReef } from './paint.js'
import { draw, updateEffects, resetEffects, floatText, burst } from './render.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, history as pastDays, streak, shareText, share } from './store.js'
import { sound, setSound, unlock, swoosh, bubble } from './audio.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'
import { specialOn } from '../../../arcade/specials.js'
import { tidy } from '../../../arcade/tidy.js'
import { makePicture } from '../../../arcade/card.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#map')
const g = ctx2d(canvas)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse = matchMedia('(pointer: coarse)').matches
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
  base = null
let phase = 'intro' // intro · ready · run · paused · done · watch
let swim = null,
  rec = null,
  result = null
let acc = 0,
  speed = 1,
  introLeft = 0
let watching = null // { swim, log, i, label, back, over }
let counted = null,
  retry = false
// One sound switch for the whole arcade (each game used to keep its own).
let soundOn = read('arcade:sound') ?? read('minnow:sound') ?? true
let lastFrame = performance.now()
let savedAt = 0

// Input: where you're pointing while the pointer is held, or the arrow keys
// held; a dart waiting for the next tick.
let pointer = null // { id, xy }
const keys = new Set()
let dartQueued = false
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
  pointer = null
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
  acc = 0
  savedAt = 0
}

function startIntro() {
  phase = 'intro'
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

function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [clamp(((e.clientX - r.left) / r.width) * AW, 0, AW), clamp(((e.clientY - r.top) / r.height) * AH, 0, AH)]
}

const live = () => phase === 'ready' || phase === 'run'
function begin() {
  if (phase !== 'ready') return
  unlock()
  phase = 'run'
  acc = 0
  sound('go')
  render()
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (!live()) return
  // The right button, or a second finger while one's down, darts.
  if (e.button === 2 || (pointer && e.pointerId !== pointer.id)) return dart()
  if (e.button !== 0) return
  try {
    canvas.setPointerCapture(e.pointerId)
  } catch {
    /* a synthetic pointer */
  }
  pointer = { id: e.pointerId, xy: artXY(e) }
  begin()
  e.preventDefault()
})
canvas.addEventListener('pointermove', (e) => {
  if (pointer && e.pointerId === pointer.id) pointer.xy = artXY(e)
})
function endPointer(e) {
  if (pointer && e.pointerId === pointer.id) pointer = null
}
canvas.addEventListener('pointerup', endPointer)
canvas.addEventListener('pointercancel', endPointer)
canvas.addEventListener('contextmenu', (e) => e.preventDefault())

const KEY_DIRS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] }
// Where the minnow should swim this tick, or null to hover.
function wanted() {
  if (wantedHook) {
    const w = wantedHook(swim)
    if (w.dart) dartQueued = true
    return w.to
  }
  if (pointer) return pointer.xy
  let kx = 0,
    ky = 0
  for (const k of keys) {
    const d = KEY_DIRS[k]
    if (d) {
      kx += d[0]
      ky += d[1]
    }
  }
  if (!kx && !ky) return null
  return [clamp(swim.x + kx * 20, 2, AW - 2), clamp(swim.y + ky * 20, 2, AH - 2)]
}

function dart() {
  if (!live()) return
  dartQueued = true
  begin()
}

function pauseRun(on) {
  if (on && phase === 'run') {
    phase = 'paused'
    pointer = null
    keys.clear()
  } else if (!on && phase === 'paused') phase = 'run'
  else return
  render()
}

// ---------- swimming ----------

function events(s, loud) {
  for (const ev of s.events) {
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
    } else if (ev.type === 'dart') {
      burst(ev.x, ev.y, '#dcfaff', 5)
      if (loud) swoosh()
    }
  }
  s.events.length = 0
}

// One tick of the swim. True when it's over.
function tickRun() {
  const cmd = rec.note(swim.tick + 1, wanted(), dartQueued)
  dartQueued = false
  const why = step(reef, swim, cmd)
  events(swim, true)
  if (why === 'ridge') {
    sound('pause')
    toast(swim.ridge >= RIDGES ? 'Over the last ridge! Now up to the anemone.' : 'Over the first ridge!')
  }
  if (swim.tick - savedAt >= 60) saveRun()
  if (why === 'done') {
    finish({ ...play(reef, rec.log, swim.tick), log: rec.log })
    return true
  }
  return false
}

function saveRun() {
  if (mode !== 'daily' || retry || counted?.done || !swim.tick) return
  savedAt = swim.tick
  write(keyFor(day), { log: rec.log, tick: swim.tick })
}

function finish(res, { quiet = false } = {}) {
  result = res
  swim = res.swim
  phase = 'done'
  pointer = null
  if (mode === 'daily' && !retry && !counted?.done) {
    counted = { log: res.log, tick: swim.tick, done: true, score: res.score, home: res.home }
    write(keyFor(day), counted)
  }
  if (!quiet) sound(target != null && res.score > target ? 'good' : res.home >= 4 ? 'good' : res.home >= 2 ? 'okay' : 'bad')
  render()
  if (mode === 'daily' && counted?.done && counted.log) board.finished(day, encodeLog(counted.log))
}

// ---------- watching a swim ----------

function watch(src, label) {
  watching = { swim: newSwim(reef), log: src.log, i: 0, label, back: phase, over: false }
  resetEffects()
  phase = 'watch'
  speed = 2
  render()
}
function tickWatch(loud) {
  const w = watching
  let why
  ;[w.i, why] = stepLog(reef, w.swim, w.log, w.i)
  events(w.swim, loud)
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

let panelTimer = 0
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  if (phase === 'intro') {
    introLeft -= dt
    if (introLeft <= 0) toReady()
  } else if (phase === 'run' || (phase === 'watch' && !watching.over)) {
    acc += dt * TPS * (phase === 'watch' ? speed : 1)
    let n = Math.floor(acc)
    acc -= n
    while (n-- > 0) if (phase === 'run' ? tickRun() : tickWatch(speed <= 2)) break
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.2
      renderBoard()
      renderRibbon()
      if (phase === 'run') {
        const b = $('#dart-btn')
        if (b) b.disabled = swim.cool > 0
      }
    }
  }
  const view = {
    f: reef,
    base,
    swim: phase === 'watch' ? watching.swim : swim,
    now: now / 1000,
    moving: phase === 'run' || (phase === 'watch' && !watching.over),
    planning: phase === 'ready',
    live: phase === 'run' || phase === 'paused' || (phase === 'watch' && !watching.over),
    reduced,
    label: labelNow(),
  }
  updateEffects(dt)
  draw(g, view)
  requestAnimationFrame(frame)
}

function labelNow() {
  if (phase === 'intro') return { text: reef.name.toUpperCase() }
  if (phase === 'paused') return { text: 'PAUSED' }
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
  canvas.classList.toggle('locked', !live())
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

const speedRow = (end) =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${end ? btn('skip', 'End', 'small', 'ff') : ''}</div>`

// Today's special, if it's a special day.
function specialTip() {
  const sp = mode === 'daily' && reef.turtle ? specialOn('minnow', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb} She’s slow, though, and the clock keeps running.</p>` : ''
}

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(reef.name)}</p><h2>Time to go home</h2><p class="lede">${esc(reef.hero)}’s anemone is at the top of the reef, and ${SIBLINGS} brothers and sisters are lost along the way.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'ready' || phase === 'run' || phase === 'paused') {
    const fresh = swim.tick === 0
    const hero = esc(reef.hero)
    const challenge = shared && fresh ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend brought ${shared.result.home} of ${TOTAL} home.</p>` : ''
    const where = swim.ridge < RIDGES ? `Through a gap in ridge ${swim.ridge + 1}` : 'Up to the anemone'
    if (phase === 'ready' && fresh)
      html = `<p class="kicker">Start</p><h2>Swim for home</h2><p class="lede">${
        coarse
          ? `Hold your finger on the reef and ${hero} swims to it; let go and ${hero} hovers. Tap with a second finger, or <b>Dart</b>, for a quick burst.`
          : `Hold the mouse button on the reef and ${hero} swims to the pointer; let go and ${hero} hovers. Arrow keys work too. <b>Dart</b> with Space or the right button.`
      } Swim close to a lost fish and it joins the line. The barracuda lunges at fish out in the open ahead of it; morays snap at anything by their holes. Kelp and silver shoals hide you.</p>${specialTip()}${challenge}`
    else if (phase === 'ready') html = `<p class="kicker">${where} · ${mmss(swim.tick)}</p><h2>Pick up where you left off</h2><p class="lede">Steer and the swim carries on.</p>`
    else if (phase === 'paused') html = `<p class="kicker">${where}</p><h2>Paused</h2><p class="lede">The reef waits for you.</p>`
    else html = `<p class="kicker">${where}</p><h2>Keep swimming</h2><p class="lede">A dart gets you clear of a lunge, but then it needs a few seconds before the next. A long line is slow to get past danger.</p>`
    controls = `<div class="row">${btn('dart', 'Dart', 'primary', 'next', 'id="dart-btn"')}${
      phase === 'paused' ? btn('resume', 'Resume', '', 'play') : btn('pause', 'Pause', '', 'stop', phase === 'run' ? '' : 'disabled')
    }</div>`
    if (shared && fresh && phase === 'ready') controls += btn('watchshared', 'Watch their swim', '', 'eye')
    note = `<div class="legend"><span><i class="path"></i>Where you're steering</span><span><i class="sight"></i>Barracuda sees</span><span><i class="moray"></i>Moray reach</span></div>`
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
    const bonus = r.home ? r.score - r.home * 100 : 0
    html = `<p class="kicker">${kick} · home time</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Fish home</span><span>${r.home} of ${TOTAL}</span></div><div><span>Eaten on the way</span><span>${r.eaten}</span></div><div><span>Seconds to spare</span><span>${bonus}</span></div><div class="sum"><span>Score</span><span>${r.score}</span></div>${
      retry && counted?.done ? `<div><span>Your counted swim</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${r.log ? btn('watchmine', 'Watch', '', 'eye') : ''}${btn('retry', 'Try again', '', 'retry')}</div>`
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
<p><b>Steer live.</b> Hold the mouse button (or your finger) on the reef and the minnow swims to it; let go and it hovers. The arrow keys or WASD work too. It’s a little slower through kelp and can’t swim through coral: find the gaps in the ridges.</p>
<p><b>Dart</b> (Space, the right mouse button, a second finger, or the Dart button) for a quick burst that gets the whole line clear of a lunge. It needs three seconds before the next.</p>
<p><b>Gather the family.</b> Swim close to a lost fish and it joins the line behind you, following exactly where you went. A long line is slow to get past danger.</p>
<p><b>Predators.</b> The barracuda patrols its beat. If it sees a fish out in the open ahead of it, it tenses (watch for the !) and lunges. Kelp and the silver shoals hide you from it. Morays snap at any fish that passes their holes. If the minnow itself is eaten, the next fish in line leads on.</p>
<p><b>Score.</b> A hundred for each fish home, and a point for each second to spare.</p>
<p><b>Daily.</b> Everyone gets the same reef each day, and only your first try counts. Practice reefs never run out.</p>
<p><b>Keys.</b> Arrows or WASD swim, Space darts, Esc or P pauses.</p>`)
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
    case 'dart':
      return dart()
    case 'pause':
      return pauseRun(true)
    case 'resume':
      return pauseRun(false)
    case 'speed':
      speed = Number(b.dataset.v)
      return renderPanel()
    case 'skip':
      while (phase === 'watch' && !watching.over) tickWatch(false)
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
  if (KEY_DIRS[e.code] && live()) {
    e.preventDefault()
    keys.add(e.code)
    begin()
  } else if (e.code === 'Space' && live()) {
    e.preventDefault()
    if (!e.repeat) dart()
  } else if ((e.code === 'Escape' || e.code === 'KeyP') && (phase === 'run' || phase === 'paused')) {
    e.preventDefault()
    pauseRun(phase === 'run')
  }
})
document.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  keys.clear()
  pointer = null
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
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'run' && phase !== 'paused') load()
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
  state: () => ({ phase, mode, day, tick: swim.tick, ridge: swim.ridge, log: rec.log.length, home: swim.home, eaten: swim.eaten, fish: swim.fish.length, xy: [swim.x, swim.y], score: result?.score ?? (phase === 'done' ? scoreOf(swim) : null) }),
  drive: (fn) => (wantedHook = fn),
  dart: () => dart(),
  reef: () => reef,
  swim: () => swim,
}

// Shrink saves from long ago (see arcade/tidy.js).
setTimeout(() => tidy(), 5000)
