// Tide Moat: game flow, digging, the waves, panels, saving and sharing.
import { makeBeach, AW, AH, WAVES, WAVE_TICKS } from './beach.js'
import { newTide, dig, step, play, preview, flood, standing, partsLeft, pathLength, TPS, MAX_POINTS, MAX_LINES, SPADE } from './tide.js'
import { encodeSteps, decodeSteps, simplify } from './codec.js'
import { paintBeach } from './paint.js'
import { draw, updateEffects, resetEffects, floatText, sandPuff } from './render.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, history as pastDays, streak, shareText, share } from './store.js'
import { sound, setSound, unlock, surf, wash, crunch } from './audio.js'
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
  castle: ['#.#...#.#', '###...###', '###.#.###', '###.#.###', '#########', '###...###', '###...###', '###.#.###', '#########'],
  spade: ['......##.', '.....##..', '....##...', '...##....', '..##.....', '.###.....', '####.....', '###......', '.#.......'],
  wave: ['.........', '..###....', '.#...#...', '#..##.#..', '..#..#.#.', '.#....#.#', '#.....#..', '..##.#..#', '##..#.##.'],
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
const SHORT = ['Back left', 'Back right', 'Front left', 'Front right', 'Keep']

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's tide from the link: { steps, result }
let beach = null,
  base = null
let phase = 'intro' // intro · plan · run · done · watch
let tide = null,
  steps = [], // the trenches dug before each wave so far
  drafts = [], // trenches drawn at this pause, not yet dug
  look = null, // the beach with the drafts dug in, and the next wave's reach
  result = null
let acc = 0,
  speed = 2,
  speedPicked = false,
  introLeft = 0
let watching = null // { tide, steps, k, label, back }
let counted = null,
  retry = false
let drawing = null // { id, points, warned }
// One sound switch for the whole arcade (each game used to keep its own).
let soundOn = read('arcade:sound') ?? read('tide-moat:sound') ?? true
let lastFrame = performance.now()
let lastSlump = 0

// ---------- the beach ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  beach = makeBeach(mode === 'daily' ? day : 'practice:' + seedId)
  base = paintBeach(beach)
  resetEffects()
  shared = null
  if (h.digs) {
    const s = decodeSteps(h.digs)
    const res = s && play(beach, s)
    if (res?.finished && (target == null || res.score === target)) shared = { steps: s, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.steps?.length) {
    // Replay what was already dug today.
    const res = play(beach, counted.steps)
    if (res) {
      tide = res.tide
      steps = counted.steps.map((s) => s.map((p) => p.slice()))
      if (res.finished) return finish(res, { quiet: true })
      return toPlan({ quiet: true })
    }
    counted = null
    reset()
  }
  startIntro()
}

function reset() {
  tide = newTide(beach)
  steps = []
  drafts = []
  result = null
  acc = 0
  look = null
}

function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : 1.6
  if (!introLeft) return toPlan({ quiet: true })
  render()
}

function toPlan({ quiet = false } = {}) {
  phase = 'plan'
  drafts = []
  introLeft = 0
  updateLook()
  if (!quiet && tide.wave > 0) {
    sound('pause')
    toast('Wave ' + tide.wave + ' is out. More spade for wave ' + (tide.wave + 1) + '.')
  }
  render()
}

// The beach as it'll be once the drafts are dug, and where the next wave reaches.
function updateLook() {
  if (!tide || tide.wave >= WAVES) return (look = null)
  const p = preview(beach, tide, drafts)
  look = { ...p, reach: flood(p.height, beach.tide[tide.wave].peak, beach) }
}

const cost = (p) => Math.max(4, pathLength(p))
const spadeLeft = () => tide.spade - tide.dug - drafts.reduce((n, p) => n + cost(p), 0)

// ---------- digging ----------

function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [clamp(((e.clientX - r.left) / r.width) * AW, 0, AW), clamp(((e.clientY - r.top) / r.height) * AH, 0, AH)]
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (phase !== 'plan' || e.button !== 0) return
  if (spadeLeft() < 6) {
    sound('nope')
    toast(tide.wave < WAVES - 1 ? 'Your spade’s done for now. You get more before the next wave.' : 'No digging left. Let the tide come in!')
    return
  }
  if (drafts.length >= MAX_LINES) {
    sound('nope')
    toast('That’s a lot of trenches. Undo one first.')
    return
  }
  canvas.setPointerCapture(e.pointerId)
  drawing = { id: e.pointerId, points: [artXY(e)], len: 0, warned: false }
  e.preventDefault()
})
canvas.addEventListener('pointermove', (e) => {
  if (!drawing || e.pointerId !== drawing.id) return
  const pts = drawing.points
  const xy = artXY(e)
  const last = pts[pts.length - 1]
  const d = Math.sqrt((xy[0] - last[0]) ** 2 + (xy[1] - last[1]) ** 2)
  if (d < 3) return
  const left = spadeLeft() - drawing.len
  if (left <= 0) {
    if (!drawing.warned) {
      drawing.warned = true
      sound('nope')
    }
    return
  }
  if (d > left) {
    // Stop where the spade runs out.
    const k = left / d
    pts.push([last[0] + (xy[0] - last[0]) * k, last[1] + (xy[1] - last[1]) * k])
    drawing.len += left
  } else {
    pts.push(xy)
    drawing.len += d
  }
  if (pts.length > 600) pts.length = 600
})
function endStroke() {
  if (!drawing) return
  const pts = drawing.points
  drawing = null
  let p = simplify(pts, 1.2).slice(0, MAX_POINTS)
  if (p.length < 2 || pathLength(p) < 6) {
    toast('Drag to dig a trench.')
    return renderPanel()
  }
  // Rounding can nudge it a hair over what's left.
  while (p.length > 2 && cost(p) > spadeLeft() + 0.5) p = p.slice(0, -1)
  if (cost(p) > spadeLeft() + 0.5) return renderPanel()
  drafts.push(p)
  crunch()
  updateLook()
  renderPanel()
  renderBoard()
}
canvas.addEventListener('pointerup', endStroke)
canvas.addEventListener('pointercancel', endStroke)

function undo() {
  if (!drafts.length) return
  drafts.pop()
  sound('undo')
  updateLook()
  renderPanel()
  renderBoard()
}
function clearDrafts() {
  if (!drafts.length) return
  drafts = []
  sound('undo')
  updateLook()
  renderPanel()
  renderBoard()
}

// ---------- the waves ----------

function go() {
  if (phase !== 'plan') return
  unlock()
  const dug = drafts.map((p) => p.slice())
  if (!dig(beach, tide, dug)) {
    sound('nope')
    toast('Those trenches need more spade than you have.')
    return
  }
  steps.push(dug)
  if (mode === 'daily' && !retry && !counted?.done) write(keyFor(day), { steps })
  drafts = []
  look = null
  acc = 0
  phase = 'run'
  if (!speedPicked) speed = 2
  sound('go')
  render()
}

// Advance a tide by whole ticks, with sounds and floating text.
function advance(t, ticks, onPause, loud = true) {
  for (let k = 0; k < ticks; k++) {
    const seen = t.events.length
    const at = t.tick - t.wave * WAVE_TICKS
    if (loud && at % (WAVE_TICKS / 3) === 0) {
      surf(0.6 + t.wave * 0.25)
      if (at === 0) wash()
    }
    const why = step(beach, t)
    for (const ev of t.events.slice(seen)) {
      if (ev.type === 'slump') {
        sandPuff(ev.x, ev.y)
        if (performance.now() - lastSlump > 400) {
          lastSlump = performance.now()
          floatText(ev.x, ev.y - 14, 'SPLOSH!', '#bfefff')
          if (loud) sound('slump')
        }
      }
    }
    t.events.length = 0
    if (why) {
      onPause(why)
      return true
    }
  }
  return false
}

function onPause(why) {
  if (why === 'done') return finish(play(beach, steps))
  toPlan()
}

function finish(res, { quiet = false } = {}) {
  result = res
  tide = res.tide
  phase = 'done'
  if (mode === 'daily' && !retry && !counted?.done) {
    counted = { steps, done: true, score: res.score, towers: res.parts.slice(0, 4).filter((p) => p >= 0.8).length }
    write(keyFor(day), counted)
  }
  if (!quiet) sound(target != null && res.score > target ? 'good' : res.score >= 85 ? 'good' : res.score >= 55 ? 'okay' : 'bad')
  render()
  if (mode === 'daily' && counted?.done) board.finished(day, encodeSteps(counted.steps))
}

function skipToPause() {
  if (phase === 'run') advance(tide, WAVE_TICKS * WAVES + 10, onPause, false)
  else if (phase === 'watch') {
    while (phase === 'watch') advance(watching.tide, WAVE_TICKS * WAVES + 10, watchPause, false)
  }
}

// ---------- watching a tide ----------

function watch(src, label) {
  const t = newTide(beach)
  dig(beach, t, src.steps[0] || [])
  watching = { tide: t, steps: src.steps, k: 0, label, back: phase }
  resetEffects()
  phase = 'watch'
  if (!speedPicked) speed = 4
  render()
}
function watchPause(why) {
  const w = watching
  if (why === 'done') return stopWatching()
  w.k++
  dig(beach, w.tide, w.steps[w.k] || [])
}
function stopWatching() {
  const back = watching.back
  watching = null
  resetEffects()
  phase = back
  if (back === 'plan') updateLook()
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
    if (phase === 'run') advance(tide, n, onPause)
    else advance(watching.tide, n, watchPause, speed <= 2)
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.25
      renderBoard()
      renderRibbon()
    }
  }
  const shown = phase === 'watch' ? watching.tide : tide
  const view = {
    b: beach,
    base,
    tide: shown,
    preview: phase === 'plan' ? look : null,
    flood: phase === 'plan' ? look?.reach : null,
    nextWave: phase === 'plan' ? tide.wave + 1 : null,
    drafts: phase === 'plan' ? drafts : null,
    stroke: drawing?.points ?? null,
    now: now / 1000,
    moving: phase === 'run' || phase === 'watch' || phase === 'intro',
    planning: phase === 'plan',
    reduced,
    label: labelNow(),
  }
  updateEffects(dt, view)
  draw(g, view)
  requestAnimationFrame(frame)
}

function labelNow() {
  if (phase === 'intro') return { text: beach.name.toUpperCase() }
  if (phase === 'done') return { text: 'HIGH TIDE · ' + result.score + '% STANDING', color: '#ffe9b8' }
  if (phase === 'watch') return { text: watching.label.toUpperCase() }
  if (phase === 'run') return { text: 'WAVE ' + (tide.wave + 1) + ' OF ' + WAVES, color: '#bfefff' }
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
  $('#day').innerHTML = icon('castle', 15) + (mode === 'daily' ? 'Beach of ' + prettyDay(day) : 'Practice beach')
  $('#challenge').textContent = target != null ? 'Beat ' + target + '%' + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New beach', 'small')
}

function renderRibbon() {
  const t = phase === 'watch' ? watching.tide : tide
  $('#place').textContent = beach.name
  const w = Math.min(WAVES, t.wave + (phase === 'run' || phase === 'watch' ? 1 : 0))
  $('#clock').textContent = phase === 'done' ? 'High tide' : phase === 'run' || phase === 'watch' ? 'Wave ' + w + ' / ' + WAVES : 'Before wave ' + (t.wave + 1)
}

function renderBoard() {
  const t = phase === 'watch' ? watching.tide : tide
  const parts = partsLeft(beach, t)
  const pct = Math.round(standing(t))
  const left = phase === 'plan' ? spadeLeft() : t.spade - t.dug
  const full = SPADE.reduce((a, b) => a + b, 0)
  const status = (p) => (p >= 0.8 ? '' : p >= 0.35 ? 'slumped' : 'gone')
  const inWave = phase === 'run' || phase === 'watch' ? (t.tick - t.wave * WAVE_TICKS) / WAVE_TICKS : 0
  $('#board').innerHTML = `<div class="board-head"><span>${esc(beach.builder)}’s castle</span><strong>${pct}<small>% standing</small></strong></div>
<ul>
<li><span class="lbl">Towers</span><span class="parts">${parts
    .slice(0, 5)
    .map((p, i) => `<i class="part ${status(p)}">${SHORT[i]}</i>`)
    .join('')}</span></li>
<li><span class="lbl">Spade</span><span class="bar spade"><i style="width:${Math.round((Math.max(0, left) / full) * 100)}%"></i></span><b>${Math.max(0, Math.round(left))}</b></li>
<li><span class="lbl">Tide</span><span class="bar tide"><i style="width:${Math.round(((Math.min(WAVES, t.wave) + inWave) / WAVES) * 100)}%"></i></span><b>${Math.min(WAVES, t.wave + (inWave ? 1 : 0))}/${WAVES}</b></li>
</ul>`
}

const speedRow = () =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${btn('skip', 'Skip', 'small', 'ff')}</div>`

// Today's special, if it's a special day.
function specialTip() {
  const sp = mode === 'daily' && beach.storm ? specialOn('tide-moat', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb} It comes from the ${beach.storm.side > 0 ? 'right' : 'left'}: the dotted line shows how far.</p>` : ''
}

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(beach.name)}</p><h2>Tide’s coming in</h2><p class="lede">${esc(beach.builder)} built a sandcastle right in the stream’s way, and four waves are on their way up the beach.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'plan') {
    const first = !steps.length
    const w = tide.wave + 1
    const challenge = shared && first ? `<p class="tip"><b>Beat ${shared.result.score}%.</b> A friend saved ${shared.result.score}% of the castle.</p>` : ''
    let head, lede
    if (first) {
      head = 'Grab the spade'
      lede = `Drag to dig a trench. Its sand is heaped into a wall on the side facing the castle. The stream runs downhill all the time, and the dotted line shows where wave 1 will reach.`
    } else if (w < WAVES) {
      head = 'Dig in'
      lede = `The tide’s higher now. The dotted line shows where wave ${w} will reach. Walls wear down as the water hits them, so shore up the weak spots.`
    } else {
      head = 'The big one'
      lede = `Wave ${WAVES} is high tide. Dig a second trench beside a wall to heap it twice as high.`
    }
    html = `<p class="kicker">Before wave ${w} of ${WAVES}</p><h2>${head}</h2><p class="lede">${lede}</p>${first ? specialTip() : ''}${challenge}`
    controls =
      btn('go', first ? 'Bring on the tide' : w === WAVES ? 'Last wave' : 'Next wave', 'primary', 'play') +
      `<div class="row">${btn('undo', 'Undo', '', 'undo', drafts.length ? '' : 'disabled')}${btn('clear', 'Clear', '', 'trash', drafts.length ? '' : 'disabled')}</div>`
    if (shared && first) controls += btn('watchshared', 'Watch their tide', '', 'eye')
    note = `<div class="legend"><span><i class="trench"></i>Trench</span><span><i class="wall"></i>Wall</span><span><i class="reach"></i>Wave ${w} reaches</span></div>`
  } else if (phase === 'run') {
    html = `<p class="kicker">Wave ${tide.wave + 1} of ${WAVES}</p><h2>Here it comes</h2><p class="lede">${
      tide.wave + 1 < WAVES ? 'The beach pauses after this wave so you can dig some more.' : 'High tide. Hold on to your bucket.'
    }</p>`
    controls = speedRow()
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">All four waves, every trench.</p>`
    controls = speedRow().replace('Skip', 'End') + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const beat = target != null && r.score > target
    const towers = r.parts.slice(0, 4).filter((p) => p >= 0.8).length
    const verdict = beat ? 'Beat it!' : r.score >= 100 ? 'Not a grain lost' : r.score >= 90 ? 'Still standing' : r.score >= 70 ? 'Soggy but proud' : r.score >= 40 ? 'Half a castle' : 'Washed away'
    html = `<p class="kicker">${kick} · high tide</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Towers still up</span><span>${towers} of 4</span></div><div><span>The keep</span><span>${r.parts[4] >= 0.8 ? 'Flag flying' : r.parts[4] >= 0.35 ? 'Leaning' : 'Gone'}</span></div><div class="sum"><span>Castle standing</span><span>${r.score}%</span></div>${
      retry && counted?.done ? `<div><span>Your counted tide</span><span>${counted.score}%</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}%</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New beach', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their tide', '', 'eye')
    note = mode === 'daily' ? `<span>A new beach at midnight. ${retry ? 'Only your first try counts.' : ''}</span>` : ''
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
    title: ['Tide ', 'Moat'],
    accent: '#62e2d0',
    logo: 'tide-moat',
    heading: (mode === 'daily' ? 'Tide of ' + prettyDay(day) : 'Practice beach'),
    score: result.score,
    unit: '%',
    detail: ['of the castle standing', ''],
    file: 'tide-moat-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: 'The beach at high tide with your trenches, and ' + result.score + '% of the castle standing.',
    text: 'Tide Moat · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The beach, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeSteps(steps)
  const check = play(beach, decodeSteps(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (code && check?.score === result.score ? '/' + code : '')
  const text = shareText({ title: mode === 'daily' ? prettyDay(day) : 'Practice', score: result.score, parts: result.parts, url })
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
  write('tide-moat:seen-help', true)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>How to play</h2>
<p><b>Save the sandcastle.</b> Someone built it right where the stream runs down the beach, and the tide is coming in: four waves, each higher than the last. Keep as much of it standing as you can.</p>
<p><b>Dig.</b> Drag to dig a trench. The sand from it is heaped into a wall along the side facing the castle. You get some digging before each wave, and what you don’t use carries over.</p>
<p><b>Water runs downhill.</b> The faint contour lines show the slope. The stream runs all the time: a trench that keeps going downhill carries it away, but if it pools against the castle, the castle melts.</p>
<p><b>Waves.</b> Before each wave, a dotted line shows how far its biggest surge will come. It comes over a wall only if it’s higher than the wall. Dig a second trench beside a wall to heap it twice as high. Walls are sand too, and wear down as the water hits them.</p>
<p><b>Daily.</b> Everyone gets the same beach each day, and only your first try counts. Practice beaches never run out.</p>
<p><b>Keys.</b> Ctrl+Z undoes a trench, Enter sends in the next wave.</p>`)
}

function stats() {
  const past = pastDays()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Days</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}%</strong><span>Best</span></div></div>
${
  past.length
    ? '<div class="ledger">' +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)}${p.towers != null ? ' · ' + p.towers + ' tower' + (p.towers === 1 ? '' : 's') : ''}</span><span>${p.score}%</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a day’s beach to start your record.</p>'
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
      return clearDrafts()
    case 'speed':
      speed = Number(b.dataset.v)
      speedPicked = true
      return renderPanel()
    case 'skip':
      return skipToPause()
    case 'skipintro':
      return toPlan({ quiet: true })
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return watch({ steps }, 'Your tide')
    case 'watchshared':
      return shared && watch(shared, 'Their tide')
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
      write('arcade:sound', soundOn)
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
  $('#reset').textContent = 'New beach in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'run') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s moat")
}
const board = makeBoard({ game: 'tide-moat', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has held back today’s tide yet.' })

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
if (!read('tide-moat:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__tide = {
  state: () => ({ phase, mode, day, tick: tide.tick, wave: tide.wave, steps: steps.length, drafts: drafts.length, spade: Math.round(spadeLeft()), standing: Math.round(standing(tide)), score: result?.score ?? null }),
  beach: () => beach,
  tide: () => tide,
}
