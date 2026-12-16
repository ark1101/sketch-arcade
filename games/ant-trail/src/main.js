// Ant Trail: game flow, drawing the scent trails, panels, saving and sharing.
import { makeField, AW, AH, ANTS, FOODS } from './field.js'
import { newColony, setTrail, step, play, scoreOf, TPS, LIMIT, MAX_POINTS } from './colony.js'
import { encodeSteps, decodeSteps, simplify } from './codec.js'
import { paintGround } from './paint.js'
import { draw, updateEffects, resetEffects, floatText } from './render.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, history as pastDays, streak, shareText, share } from './store.js'
import { sound, setSound, unlock, rain as rainSound, thunder } from './audio.js'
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
  ant: ['.#.....#.', '..#...#..', '...###...', '#..###..#', '.#######.', '#..###..#', '...###...', '.#.###.#.', '#..###..#'],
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
const NAMES = ['Trail out', 'Trail home']
const REACH = 22 // a trail has to start and end this close to the nest or the food

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's afternoon from the link: { steps, result }
let field = null,
  ground = null
let phase = 'intro' // intro · plan · run · done · watch
let colony = null,
  steps = [], // the trails set at each pause so far
  drafts = [[], []],
  strokes = [[], []],
  editing = 0,
  allowed = [0],
  lastStop = null,
  result = null
let acc = 0,
  speed = 2,
  speedPicked = false,
  introLeft = 0
let watching = null // { colony, steps, k, label, back }
let counted = null,
  retry = false
let drawing = null
// One sound switch for the whole arcade (each game used to keep its own).
let soundOn = read('arcade:sound') ?? read('ant-trail:sound') ?? true
let lastFrame = performance.now()
let lastCrumbSound = 0,
  lastJam = 0

// ---------- the garden ----------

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
  resetEffects()
  shared = null
  if (h.digs) {
    const s = decodeSteps(h.digs)
    const res = s && play(field, s)
    if (res?.finished && (target == null || res.score === target)) shared = { steps: s, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.steps?.length) {
    // Replay what was already run today.
    const res = play(field, counted.steps)
    if (res) {
      colony = res.colony
      steps = counted.steps.map((s) => s.map(([w, p]) => [w, p.slice()]))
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
  colony = newColony(field)
  steps = []
  lastStop = null
  result = null
  acc = 0
}

function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : 1.6
  if (!introLeft) return toPlan()
  render()
}

function toPlan({ quiet = false } = {}) {
  phase = 'plan'
  drafts = [[], []]
  strokes = [[], []]
  introLeft = 0
  if (!steps.length) allowed = [0]
  else if (lastStop === 'food') allowed = [1]
  else allowed = [0, 1]
  editing = allowed[0]
  if (!quiet && lastStop === 'food') {
    sound('found')
    toast('An ant found ' + FOODS[field.food.kind].name + '! Now lay the trail home.')
  } else if (!quiet && lastStop === 'rain') toast('Rain! New puddles. Fix your trails, or carry on.')
  render()
}

// ---------- drawing a trail ----------

function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [clamp(((e.clientX - r.left) / r.width) * AW, 0, AW), clamp(((e.clientY - r.top) / r.height) * AH, 0, AH)]
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (phase !== 'plan' || e.button !== 0) return
  canvas.setPointerCapture(e.pointerId)
  strokes[editing].push(drafts[editing].length)
  drawing = { id: e.pointerId }
  drafts[editing].push(artXY(e))
  e.preventDefault()
})
canvas.addEventListener('pointermove', (e) => {
  if (!drawing || e.pointerId !== drawing.id) return
  const d = drafts[editing]
  const xy = artXY(e)
  const last = d[d.length - 1]
  if ((xy[0] - last[0]) ** 2 + (xy[1] - last[1]) ** 2 >= 9) d.push(xy)
  if (d.length > 900) d.length = 900
})
function endStroke() {
  if (!drawing) return
  drawing = null
  renderPanel()
}
canvas.addEventListener('pointerup', endStroke)
canvas.addEventListener('pointercancel', endStroke)

function undo() {
  if (!strokes[editing].length) return
  drafts[editing].length = strokes[editing].pop()
  sound('undo')
  renderPanel()
}
function clearDraft() {
  if (!drafts[editing].length) return
  strokes[editing].push(drafts[editing].length)
  drafts[editing] = []
  sound('undo')
  renderPanel()
}

const close = (p, o) => (p[0] - o.x) ** 2 + (p[1] - o.y) ** 2 <= REACH * REACH

// A trail out runs nest to food, a trail home food to nest. Drawn the wrong way
// round, it's turned round.
function checkTrail(w, p) {
  const [from, to] = w === 0 ? [field.nest, field.food] : [field.food, field.nest]
  if (p.length < 2) return { error: 'Draw the ' + NAMES[w].toLowerCase() + ' first.' }
  if (!close(p[0], from) && close(p[0], to) && close(p[p.length - 1], from)) p = p.slice().reverse()
  if (!close(p[0], from)) return { error: NAMES[w] + ' has to start at the ' + (w === 0 ? 'nest.' : 'food.') }
  if (!close(p[p.length - 1], to)) return { error: NAMES[w] + ' has to reach the ' + (w === 0 ? 'food.' : 'nest.') }
  return { path: p }
}

// ---------- running ----------

function go() {
  if (phase !== 'plan') return
  unlock()
  const step = []
  for (const w of allowed) {
    const d = drafts[w]
    if (!d.length) {
      if (allowed.length === 1) {
        sound('nope')
        toast(w === 0 ? 'Draw the trail out first: drag from the nest to the food.' : 'Draw the trail home: drag from the food back to the nest.')
        return
      }
      continue
    }
    const { path, error } = checkTrail(w, simplify(d, 1.5).slice(0, MAX_POINTS))
    if (error) {
      editing = w
      sound('nope')
      toast(error)
      render()
      return
    }
    step.push([w, path])
  }
  steps.push(step)
  for (const [w, p] of step) setTrail(colony, w, p)
  if (mode === 'daily' && !retry && !counted?.done) write(keyFor(day), { steps })
  drafts = [[], []]
  strokes = [[], []]
  acc = 0
  phase = 'run'
  if (!speedPicked) speed = 2
  sound('go')
  render()
}

// Advance a colony by whole ticks, with sounds and floating text.
function advance(c, ticks, onPause, loud = true) {
  for (let k = 0; k < ticks; k++) {
    const seen = c.events.length
    const why = step(field, c)
    for (const ev of c.events.slice(seen)) {
      if (ev.type === 'drop') {
        floatText(field.nest.x, field.nest.y - 12, '+1', '#ffe38a')
        if (loud && performance.now() - lastCrumbSound > 90) {
          lastCrumbSound = performance.now()
          sound('crumb')
        }
      } else if (ev.type === 'bump') {
        floatText(ev.x, ev.y - 8, ev.crumb ? 'DROPPED!' : 'BONK', '#8fe0c0')
        if (loud) sound('bonk')
      } else if (ev.type === 'rain') {
        if (loud) {
          thunder()
          rainSound()
        }
      }
    }
    // Point out a traffic jam now and then.
    if (c.tick % 15 === 0 && c.tick - lastJam > 75) {
      const jammed = c.ants.filter((a) => a.mode !== 'nest' && a.jam > 1.4 && !a.stun)
      if (jammed.length >= 5) {
        const x = jammed.reduce((s, a) => s + a.x, 0) / jammed.length,
          y = jammed.reduce((s, a) => s + a.y, 0) / jammed.length
        floatText(x, y - 8, 'JAM!', '#ffb3c7')
        lastJam = c.tick
      }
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
  if (why === 'done') return finish(play(field, steps))
  toPlan()
}

function finish(res, { quiet = false } = {}) {
  result = res
  colony = res.colony
  phase = 'done'
  if (mode === 'daily' && !retry && !counted?.done) {
    counted = { steps, done: true, score: res.score, lost: res.lost }
    write(keyFor(day), counted)
  }
  if (!quiet) sound(target != null && res.score > target ? 'good' : res.score >= 120 ? 'good' : res.score >= 60 ? 'okay' : 'bad')
  render()
  if (mode === 'daily' && counted?.done) board.finished(day, encodeSteps(counted.steps))
}

function skipToPause() {
  if (phase === 'run') advance(colony, LIMIT + 10, onPause, false)
  else if (phase === 'watch') {
    while (phase === 'watch') advance(watching.colony, LIMIT + 10, watchPause, false)
  }
}

// ---------- watching an afternoon ----------

function watch(src, label) {
  const c = newColony(field)
  for (const [w, p] of src.steps[0]) setTrail(c, w, p)
  watching = { colony: c, steps: src.steps, k: 0, label, back: phase }
  resetEffects()
  phase = 'watch'
  if (!speedPicked) speed = 4
  render()
}
function watchPause(why) {
  const w = watching
  if (why === 'done' || w.k + 1 >= w.steps.length) return stopWatching()
  w.k++
  for (const [t, p] of w.steps[w.k]) setTrail(w.colony, t, p)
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
    if (phase === 'run') advance(colony, n, onPause)
    else advance(watching.colony, n, watchPause, speed <= 2)
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.2
      renderBoard()
      renderRibbon()
    }
  }
  const shown = phase === 'watch' ? watching.colony : colony
  const view = {
    field,
    ground,
    colony: shown,
    now: now / 1000,
    moving: phase === 'run' || phase === 'watch' || phase === 'intro',
    planning: phase === 'plan',
    drafts: phase === 'plan' ? drafts : null,
    editing: phase === 'plan' ? editing : null,
    overlays: phase === 'plan' || phase === 'intro',
    reduced,
    label: labelNow(),
  }
  updateEffects(dt, view)
  draw(g, view)
  requestAnimationFrame(frame)
}

function labelNow() {
  if (phase === 'intro') return { text: field.name.toUpperCase() }
  if (phase === 'done') return { text: 'SUNSET · ' + result.score + ' CRUMBS', color: '#ffe38a' }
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
  $('#day').innerHTML = icon('ant', 15) + (mode === 'daily' ? 'Garden of ' + prettyDay(day) : 'Practice garden')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New garden', 'small')
}

function renderRibbon() {
  const c = phase === 'watch' ? watching.colony : colony
  $('#place').textContent = field.name
  $('#clock').textContent = mmss(c.tick) + ' / ' + mmss(LIMIT)
}

function renderBoard() {
  const c = phase === 'watch' ? watching.colony : colony
  const out = c.ants.filter((a) => a.mode === 'out').length,
    home = c.ants.filter((a) => a.carry).length,
    nest = c.ants.filter((a) => a.mode === 'nest').length
  const left = LIMIT - c.tick
  const rainLeft = field.rain - c.tick
  $('#board').innerHTML = `<div class="board-head"><span>${esc(field.name)}</span><strong>${c.crumbs}<small>crumbs</small></strong></div>
<ul>
<li><span class="lbl">Ants</span><span class="ants"><i class="out"></i>${out} out <i class="home"></i>${home} carrying <i class="nest"></i>${nest} in nest</span></li>
<li><span class="lbl">Beetle</span><span class="soft">${c.lost ? c.lost + ' crumb' + (c.lost === 1 ? '' : 's') + ' knocked away' : 'no harm done yet'}</span></li>
<li><span class="lbl">Rain</span><span class="soft">${c.rained ? 'Puddles everywhere' : 'In ' + mmss(rainLeft)}</span></li>
<li><span class="lbl">Sunset</span><span class="bar time"><i style="width:${Math.round((left / LIMIT) * 100)}%"></i></span><b>${mmss(left)}</b></li>
</ul>`
}

const speedRow = () =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${btn('skip', 'Skip', 'small', 'ff')}</div>`

// Today's special, if it's a special day.
function specialTip() {
  const sp = mode === 'daily' && field.picnic ? specialOn('ant-trail', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb} Run the trail out past it and ants take a sandwich crumb straight home, while the ${field.picnic.crumbs} last.</p>` : ''
}

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  const foodName = FOODS[field.food.kind].name
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(field.name)}</p><h2>Something tasty</h2><p class="lede">${ANTS} ants, one nest, and ${foodName} at the top of the garden. Lay a scent trail and they’ll follow it.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'plan') {
    const first = !steps.length
    const challenge = shared && first ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend’s ants brought home ${shared.result.score} crumbs.</p>` : ''
    let kick, head, lede
    if (first) {
      kick = 'Trail out'
      head = 'Lay the trail'
      lede = `Drag from the nest to ${foodName}. Ants follow it, wobbling. Narrow gaps make them queue, grass slows them, and the beetle bowls them over.`
    } else if (lastStop === 'food') {
      kick = 'Trail home'
      head = 'Now the way back'
      lede = `Drag from the food back to the nest. Ants coming the other way jam up badly, so keep the two trails apart where you can.`
    } else {
      kick = 'After the rain'
      head = 'Fix the trails'
      lede = `New puddles have cut the ground. Redraw either trail, or carry on as they are.`
    }
    html = `<p class="kicker">${kick} · ${mmss(colony.tick)}</p><h2>${head}</h2><p class="lede">${lede}</p>${first ? specialTip() : ''}${challenge}`
    if (allowed.length > 1)
      controls += `<div class="row tabs" role="group" aria-label="Which trail">${allowed
        .map((w) => btn('edit', (drafts[w].length ? '✎ ' : '') + NAMES[w], 'small tab-' + w, '', `data-v="${w}" aria-pressed="${editing === w}"`))
        .join('')}</div>`
    controls +=
      btn('go', first ? 'Send them out' : lastStop === 'food' ? 'Bring it home' : 'Carry on', 'primary', 'play') +
      `<div class="row">${btn('undo', 'Undo', '', 'undo', strokes[editing].length ? '' : 'disabled')}${btn('clear', 'Clear', '', 'trash', drafts[editing].length ? '' : 'disabled')}</div>`
    if (shared && first) controls += btn('watchshared', 'Watch their ants', '', 'eye')
    note = `<div class="legend"><span><i class="out"></i>Trail out</span><span><i class="home"></i>Trail home</span><span><i class="rain"></i>Puddles after rain</span></div>`
  } else if (phase === 'run') {
    html = `<p class="kicker">Out foraging</p><h2>Off they go</h2><p class="lede">${
      colony.trails[1] ? 'Watch for jams. The garden pauses when the rain comes.' : 'The garden pauses when the first ant reaches the food.'
    }</p>`
    controls = speedRow()
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">The whole afternoon, every trail.</p>`
    controls = speedRow().replace('Skip', 'End') + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const beat = target != null && r.score > target
    const verdict = beat ? 'Beat it!' : r.score >= 180 ? 'A feast' : r.score >= 120 ? 'Well fed' : r.score >= 60 ? 'A snack' : 'Hungry tonight'
    html = `<p class="kicker">${kick} · sunset</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Crumbs carried home</span><span>${r.crumbs}</span></div><div><span>Knocked away by the beetle</span><span>${r.lost}</span></div><div class="sum"><span>Score</span><span>${r.score}</span></div>${
      retry && counted?.done ? `<div><span>Your counted afternoon</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New garden', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their ants', '', 'eye')
    note = mode === 'daily' ? `<span>A new garden at midnight. ${retry ? 'Only your first try counts.' : ''}</span>` : ''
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
    title: ['Ant ', 'Trail'],
    accent: '#ff9fb2',
    logo: 'ant-trail',
    heading: (mode === 'daily' ? 'Garden of ' + prettyDay(day) : 'Practice garden'),
    score: result.score,
    unit: 'CRUMBS',
    detail: [result.crumbs + ' crumbs home', result.lost ? result.lost + ' lost to the beetle' : 'None lost'],
    file: 'ant-trail-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: 'The garden with your ant trail, and ' + result.score + ' crumbs home.',
    text: 'Ant Trail · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The garden, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeSteps(steps)
  const check = play(field, decodeSteps(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (check?.score === result.score ? '/' + code : '')
  const text = shareText({ title: mode === 'daily' ? prettyDay(day) : 'Practice', crumbs: result.crumbs, lost: result.lost, kind: field.food.kind, url })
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
  write('ant-trail:seen-help', true)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>How to play</h2>
<p><b>Feed the nest.</b> Forty ants live in the mound at the bottom of the garden, and there’s something tasty at the top. Carry home as many crumbs as you can before sunset.</p>
<p><b>The trail out.</b> Drag from the nest to the food. Ants leave one after another and follow your scent, wobbling as they go.</p>
<p><b>The trail home.</b> When the first ant reaches the food, the garden pauses: drag from the food back to the nest. Ants carry a crumb home, then head out again.</p>
<p><b>Traffic.</b> Ants slow down behind other ants, and slow right down for ants coming the other way. A narrow gap between pebbles turns into a queue, so keep your two trails apart where you can. Grass is slow going.</p>
<p><b>The beetle</b> walks to and fro on its beat. Any ant it meets is bowled over and drops its crumb.</p>
<p><b>Rain.</b> A shower comes partway through: the dotted circles show where new puddles will form. The garden pauses so you can fix either trail.</p>
<p><b>Daily.</b> Everyone gets the same garden each day, and only your first try counts. Practice gardens never run out.</p>
<p><b>Keys.</b> Ctrl+Z undoes a stroke, Enter sends them out.</p>`)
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
        .map((p) => `<div><span>${prettyDay(p.day)}${p.lost ? ' · ' + p.lost + ' lost' : ''}</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a day’s garden to start your record.</p>'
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
    case 'edit':
      editing = Number(b.dataset.v)
      return renderPanel()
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
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return watch({ steps }, 'Your ants')
    case 'watchshared':
      return shared && watch(shared, 'Their ants')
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
  $('#reset').textContent = 'New garden in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'run') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s ants")
}
const board = makeBoard({ game: 'ant-trail', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has fed today’s colony yet.' })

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
if (!read('ant-trail:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__ants = {
  state: () => ({ phase, mode, day, tick: colony.tick, steps: steps.length, editing, allowed: allowed.slice(), drafts: drafts.map((d) => d.length), crumbs: colony.crumbs, lost: colony.lost, rained: colony.rained, score: result?.score ?? null }),
  field: () => field,
  colony: () => colony,
}
