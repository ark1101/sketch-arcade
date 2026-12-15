import { makeNight, ROUND_LIMIT } from './level.js'
import { WIDTH, HEIGHT, COLS, ROWS, roomAt } from './grid.js'
import { simulate, preview, ghosts, scoreRun, explain, FPS } from './sim.js'
import { buildPath, blockedAt } from './thief.js'
import { initGuard } from './guards.js'
import { RouteEditor } from './editor.js'
import { paintBuilding, drawScene } from './render.js'
import { dayOf, msToMidnight, prettyDay, parseHash } from './rng.js'
import { keyFor, read, write, validSave, history, streak } from './store.js'
import { shareText, share, MARKS } from './share.js'
import { sound, setSound, unlock } from './audio.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#map'),
  ctx = canvas.getContext('2d'),
  sheet = $('#sheet')
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')

const ICONS = {
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
  ff: '<path d="M3 5l9 7-9 7zM12 5l9 7-9 7z" fill="currentColor"/>',
  undo: '<path d="M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.5 9a2.5 2.5 0 114 2c-1 .7-1.5 1.2-1.5 2.5M12 17h.01"/>',
  stats: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
  soundOn: '<path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
  soundOff: '<path d="M4 9h4l5-4v14l-5-4H4zM17 9l5 5M22 9l-5 5"/>',
  replay: '<path d="M4 4v6h6M4.5 10A8 8 0 1112 20"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5M5 14v6h14v-6"/>',
  next: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  retry: '<path d="M3 12a9 9 0 1015-6.7L21 8M21 3v5h-5"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
  link: '<path d="M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1"/>',
}
const icon = (name, size = 18) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seed = today,
  target = null
let night = [],
  results = [],
  index = 0
let phase = 'plan' // plan · run · pause · result · replay · end
let editor = null,
  run = null,
  pending = null,
  anim = null,
  retry = false
let watch = false,
  watchT = 0,
  scrub = null,
  pointerId = null
let rings = [],
  pops = []
let scale = 1,
  dirty = true,
  clock = 0,
  lastTime = performance.now()
let soundOn = read('frame-job:sound') !== false
const buildings = new Map()
let overlayCache = { key: '', value: null }

const wing = () => night[index]
const editing = () => phase === 'plan' || phase === 'pause'
const pauseState = () => (phase === 'pause' && run?.state) || null
const totalScore = () => results.reduce((n, r) => n + (r?.score.points ?? 0), 0)

function resize() {
  const next = Math.min(3, Math.max(1, Math.round((window.devicePixelRatio || 1) * 2) / 2))
  if (next === scale && canvas.width === WIDTH * scale) return
  scale = next
  canvas.width = WIDTH * scale
  canvas.height = HEIGHT * scale
  buildings.clear()
  dirty = true
}
function buildingFor(w) {
  const key = w.seed + ':' + w.index
  if (!buildings.has(key)) buildings.set(key, paintBuilding(w, scale))
  return buildings.get(key)
}

// ---------- loading and saving ----------

function routeOk(w, knots, adjustments) {
  if (!knots.length || blockedAt(w.grid, buildPath(w.start, knots)) >= 0) return false
  return true
}

function load() {
  today = dayOf()
  const info = parseHash(location.hash, today)
  mode = info.mode
  day = info.day
  target = info.target
  seed = mode === 'daily' ? day : 'practice:' + Math.random().toString(36).slice(2, 10)
  night = makeNight(seed)
  results = []
  pending = null
  retry = false
  run = anim = null
  watch = false
  const save = mode === 'daily' ? read(keyFor(day)) : null
  if (validSave(save)) {
    for (const [i, plan] of save.wings.entries()) {
      if (i >= night.length || !routeOk(night[i], plan.knots, plan.adjustments)) break
      const r = simulate(night[i], plan.knots, { adjustments: plan.adjustments, film: false })
      results.push({ knots: plan.knots, adjustments: plan.adjustments, run: r, score: scoreRun(night[i], r) })
    }
    if (save.pending && results.length < night.length && routeOk(night[results.length], save.pending.knots)) {
      index = results.length
      pending = { knots: save.pending.knots, adjustments: save.pending.adjustments }
      run = simulate(wing(), pending.knots, { interactive: true, adjustments: pending.adjustments })
      if (run.reason === 'pause') {
        phase = 'pause'
        editor = new RouteEditor(run.state.thief)
        return refresh()
      }
      record(run)
    }
  }
  if (results.length >= night.length) {
    index = night.length - 1
    phase = 'end'
    run = filmed(index)
    return refresh()
  }
  index = results.length
  enterPlan()
}

function persist() {
  if (mode !== 'daily' || retry) return
  write(keyFor(day), {
    wings: results.map((r) => ({ knots: r.knots, adjustments: r.adjustments })),
    pending: pending ? { knots: pending.knots, adjustments: pending.adjustments } : null,
    done: results.length === night.length,
    total: totalScore(),
  })
}

// Saved runs are replayed without film. Film them again when they are shown.
function filmed(i) {
  const r = results[i]
  if (!r.run.frames.length) r.run = simulate(night[i], r.knots, { adjustments: r.adjustments })
  return r.run
}

function record(r) {
  if (retry) return
  results[index] = { knots: pending.knots, adjustments: pending.adjustments, run: r, score: scoreRun(wing(), r) }
  pending = null
  persist()
}

// ---------- flow ----------

function enterPlan() {
  phase = 'plan'
  run = anim = pending = null
  scrub = null
  watchT = 0
  editor = new RouteEditor(wing().start)
  refresh()
}

function invalidRoute() {
  const o = overlay()
  return o && o.blocked >= 0
}

function go(full = false) {
  if (!editing() || editor.drag) return
  const knots = editor.knots
  if (phase === 'plan' && !knots.length) return toast('Draw a route first: drag from the thief.')
  if (knots.length && invalidRoute()) return toast('Your route runs into a wall. Move the red part.')
  const from = phase === 'pause' ? run.frames.length - 1 : 0
  pending =
    phase === 'plan'
      ? { knots, adjustments: [] }
      : { knots: pending.knots, adjustments: [...pending.adjustments, knots.length ? knots : null] }
  run = simulate(wing(), pending.knots, { interactive: !full, adjustments: pending.adjustments })
  if (run.reason === 'pause') persist()
  else record(run)
  startAnim(from, 'run')
  sound('go')
}

function startAnim(from, as) {
  phase = as
  editor = null
  scrub = null
  watch = false
  let ev = run.events.findIndex((e) => e.t > run.frames[from].t + 1e-9)
  anim = { i: from, acc: 0, speed: as === 'replay' ? 1 : 1.2, ev: ev < 0 ? run.events.length : ev, tail: 0, ended: false }
  rings = []
  pops = []
  refresh()
  canvas.classList.add('locked')
}

function fire(e) {
  if (e.type === 'step') {
    rings.push({ x: e.x, y: e.y, born: clock })
    sound('step')
  } else if (e.type === 'grab') {
    pops.push({ x: e.x, y: e.y, text: '+' + wing().paintings[e.i].value, born: clock })
    sound('grab')
  } else if (e.type === 'heard') sound('hmm')
  else if (e.type === 'spot') sound('spot')
}

function stepAnim(dt) {
  const frames = run.frames
  if (anim.i >= frames.length - 1) {
    if (!anim.ended) {
      anim.ended = true
      if (run.reason === 'escaped') sound('escape')
      else if (run.reason !== 'pause') sound('caught')
    }
    anim.tail += dt
    if (anim.tail > (run.reason === 'pause' ? 0.2 : 0.8)) endAnim()
    return
  }
  anim.acc += dt * FPS * anim.speed
  while (anim.acc >= 1 && anim.i < frames.length - 1) {
    anim.i++
    anim.acc -= 1
    const t = frames[anim.i].t
    while (anim.ev < run.events.length && run.events[anim.ev].t <= t + 1e-9) fire(run.events[anim.ev++])
  }
  updateRibbon()
}

function endAnim() {
  const replaying = phase === 'replay'
  anim = null
  canvas.classList.remove('locked')
  if (run.reason === 'pause' && !replaying) {
    phase = 'pause'
    editor = new RouteEditor(run.state.thief)
    sound('pause')
    canvas.focus({ preventScroll: true })
  } else phase = replaying && results.length === night.length && !retry && index === night.length - 1 ? 'end' : 'result'
  refresh()
}

function next() {
  retry = false
  if (results.length >= night.length) {
    index = night.length - 1
    phase = 'end'
    run = filmed(index)
    if (mode === 'daily') sound('escape')
    return refresh()
  }
  index = results.length
  enterPlan()
}

function tryAgain() {
  retry = true
  enterPlan()
}
function backToRun() {
  retry = false
  run = filmed(index)
  phase = results.length === night.length && index === night.length - 1 ? 'end' : 'result'
  refresh()
}
function replay() {
  if (!run) return
  if (!run.frames.length) run = filmed(index)
  startAnim(0, 'replay')
}

function switchMode(next) {
  if (next === 'practice') location.hash = 'practice'
  else location.hash = 'night/' + today
}

// ---------- the plan overlay ----------

function overlay() {
  if (!editor) return null
  const w = wing(),
    st = pauseState()
  const key = index + ':' + phase + ':' + editor.version + ':' + (st?.t ?? 0)
  if (overlayCache.key === key) return overlayCache.value
  const knots = editor.knots
  const path = buildPath(editor.origin, knots)
  const blocked = knots.length ? blockedAt(w.grid, path) : -1
  let value
  if (knots.length) {
    const pv = preview(w, st, knots)
    value = { path, blocked, samples: pv.samples, grabs: pv.grabs, knots, origin: editor.origin, hold: editor.hold, escaped: pv.escaped, t0: pv.t0 }
  } else if (st) {
    // Nothing redrawn yet: show the plan the thief will keep, dashed.
    const pv = preview(w, st, null)
    value = { path: [], blocked: -1, samples: pv.samples, grabs: pv.grabs, knots: [], origin: editor.origin, hold: 0, escaped: true, dashed: true, t0: pv.t0 }
  } else value = { path, blocked: -1, samples: [], grabs: [], knots, origin: editor.origin, hold: 0, escaped: true, t0: 0 }
  overlayCache = { key, value }
  return value
}

function updateScrub(p) {
  const o = overlay()
  let best = null,
    bd = 0.9
  for (const s of o?.samples || []) {
    const d = Math.hypot(s.x - p.x, s.y - p.y)
    if (d < bd) {
      bd = d
      best = s
    }
  }
  scrub = best
  dirty = true
}

// ---------- drawing ----------

function startFrame(w) {
  return {
    thief: { x: w.start.x, y: w.start.y, a: -Math.PI / 2 },
    guards: w.guards.map((def) => {
      const g = initGuard(def)
      return { x: g.x, y: g.y, a: g.a, sus: 0, mode: 'patrol' }
    }),
    mask: 0,
  }
}
const calm = (gs) => gs.map((g) => ({ ...g, sus: 0, mode: 'patrol' }))

function currentFrame() {
  const w = wing()
  if (anim) return run.frames[anim.i]
  if (phase === 'plan') {
    const base = startFrame(w)
    return watch ? { ...base, guards: calm(ghosts(w, null, watchT)) } : base
  }
  if (phase === 'pause') {
    const f = run.frames.at(-1)
    return watch ? { ...f, guards: calm(ghosts(w, run.state, run.state.t + watchT)) } : f
  }
  return run?.frames.length ? run.frames.at(-1) : startFrame(w)
}

function trailFor(upto) {
  if (!run?.frames.length) return []
  const out = []
  for (let i = 0; i <= upto; i += 3) out.push(run.frames[i].thief)
  out.push(run.frames[upto].thief)
  return out
}

function draw() {
  const w = wing()
  if (!w) return
  const frame = currentFrame()
  const plan = editing() ? overlay() : null
  const upto = anim ? anim.i : run?.frames.length ? run.frames.length - 1 : -1
  const t0 = plan?.t0 ?? 0
  drawScene(ctx, scale, {
    wing: w,
    building: buildingFor(w),
    frame,
    patrols: editing(),
    plan,
    trail: upto > 0 ? trailFor(upto) : [],
    rings: rings.map((r) => ({ ...r, age: clock - r.born })),
    pops: pops.map((p) => ({ ...p, age: (clock - p.born) / 1.2 })),
    running: !!anim,
    caught: !anim && (phase === 'result' || phase === 'end') && run?.reason === 'caught',
    ghosts:
      scrub && editing()
        ? { guards: ghosts(w, pauseState(), scrub.t), at: scrub, label: '+' + (scrub.t - t0).toFixed(1) + 's' }
        : null,
  })
}

const fmt = (t) => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0')
function updateRibbon() {
  const w = wing()
  const f = currentFrame()
  const room = w.rooms[roomAt(f.thief.y)]?.name || w.rooms[0].name
  $('#place').textContent = w.name + ' · ' + room
  let right = ''
  if (anim) right = (phase === 'replay' ? 'Replay · ' : '') + fmt(f.t) + (anim.speed > 1.5 ? ' · fast' : '')
  else if (editing() && watch) right = 'Guard preview +' + watchT.toFixed(1) + 's'
  else if (phase === 'pause') right = 'Paused · ' + fmt(run.state.t)
  else if (phase === 'plan') right = 'Plan · ' + ROUND_LIMIT + 's of night'
  else if (run) right = run.reason === 'escaped' ? 'Out in ' + fmt(run.time) : run.reason === 'caught' ? 'Caught at ' + fmt(run.time) : 'Out of time'
  $('#clock').textContent = right
}

// ---------- panels ----------

const btn = (act, label, cls = '', ico = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${ico ? icon(ico) : ''}${label}</button>`

function renderBar() {
  $('#day').innerHTML = icon('moon', 15) + (mode === 'daily' ? 'Night of ' + prettyDay(day) : 'Practice museum')
  const total = totalScore()
  $('#challenge').textContent =
    target != null && mode === 'daily' ? (results.length === night.length ? (total > target ? 'Beat ' + target + ' ✓' : 'Beat ' + target) : 'Beat ' + target) : ''
  $('#modes').innerHTML =
    mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Tonight’s museum', 'small')
}

function renderBoard() {
  const rows = night.map((w, i) => {
    const r = results[i]
    const cls = r ? r.score.mark : i === index && phase !== 'end' ? 'now' : 'todo'
    return `<li class="${cls}"><span class="sq" aria-hidden="true"></span><span class="name">${esc(w.name)}</span><span class="art" title="Paintings lifted">${r ? r.score.loot.length : 0}/${w.paintings.length} art</span><span class="pts">${r ? r.score.points : '–'}</span></li>`
  })
  $('#board').innerHTML =
    `<div class="board-head"><span>${mode === 'daily' ? 'Tonight · 3 wings' : 'Practice · 3 wings'}</span><strong>${totalScore()}<small>pts</small></strong></div><ol>${rows.join('')}</ol>`
}

const legend =
  '<span class="legend"><span><i style="background:var(--mint)"></i>Quiet</span><span><i style="background:var(--orange)"></i>Loud</span><span><i style="background:var(--gold);width:8px;height:8px;transform:rotate(45deg)"></i>Lift</span></span>'

function renderPanel() {
  const w = wing()
  let call = '',
    controls = '',
    note = ''
  const tools = (extra = '') =>
    `<div class="row">${btn('undo', 'Undo', '', 'undo')}${btn('clear', 'Clear', '', 'trash')}${btn('watch', 'Watch', '', 'eye', `aria-pressed="${watch}" title="Play the guards' rounds"`)}${extra}</div>`
  if (phase === 'plan') {
    const first = index === 0 && !retry
    call = `<p class="kicker">${retry ? 'Practice try · ' : ''}Wing ${index + 1} of 3 · ${esc(w.name)}</p><h2>Plan the job</h2><p class="lede">${
      retry
        ? 'Practise this wing as often as you like. It won’t change your score.'
        : first
          ? 'Drag from the thief to draw a route to the green exit. The run pauses at each doorway so you can redraw.'
          : 'New wing, new guards. Drag from the thief, and hover your route to see where everyone will be.'
    }</p>`
    controls = btn('go', 'Go', 'primary', 'play') + btn('full', 'Run without stopping', '', 'ff') + tools()
    note = legend
  } else if (phase === 'pause') {
    const room = w.rooms[run.room]
    const drawn = editor.knots.length > 0
    call = `<p class="kicker">Gallery ${run.room + 1} of 3 · Paused</p><h2>${esc(room.name)}</h2><p class="lede">Draw a new route from here, or keep your plan. The guards are frozen until you move.</p>`
    controls = btn('go', drawn ? 'Go' : 'Keep going', 'primary', 'play') + btn('full', 'Finish without stopping', '', 'ff') + tools()
    note = 'Hover or drag along a route to see where the guards will be when you get there.'
  } else if (phase === 'run' || phase === 'replay') {
    call = `<p class="kicker">${phase === 'replay' ? 'Replay' : retry ? 'Practice try' : 'Wing ' + (index + 1) + ' of 3'}</p><h2>${phase === 'replay' ? 'Watch it back' : 'Sneaking…'}</h2><p class="lede">${phase === 'replay' ? 'Your run, at normal speed.' : 'Nothing to do but hold your breath.'}</p>`
    controls = btn('speed', anim?.speed > 1.5 ? 'Normal speed' : 'Speed up', 'primary', 'ff')
    note = legend
  } else if (phase === 'result' || phase === 'end') {
    const s = scoreRun(w, run)
    const why = explain(w, run)
    const last = index === night.length - 1
    const ledger = s.escaped
      ? `<div class="ledger"><div><span>Escape</span><span>+150</span></div>${s.loot.map((p) => `<div><span>“${esc(p.title)}”</span><span>+${p.value}</span></div>`).join('')}<div><span>Time bonus</span><span>+${s.bonus}</span></div><div class="sum"><span>Wing total</span><span>${s.points}</span></div></div>`
      : `<div class="ledger"><div class="sum"><span>Wing total</span><span>0</span></div></div>`
    if (phase === 'end' && !retry) {
      const total = totalScore()
      const stolen = results.reduce((n, r) => n + r.score.loot.length, 0)
      const hung = night.reduce((n, x) => n + x.paintings.length, 0)
      const escaped = results.filter((r) => r.score.escaped).length
      const beat = target != null ? (total > target ? ' You beat ' + target + '.' : ' ' + target + ' still stands.') : ''
      call = `<p class="kicker gold">${mode === 'daily' ? 'Tonight’s haul · ' + prettyDay(day) : 'Practice haul'}</p><h2>${total} points</h2><p class="squares" aria-label="Wing results">${results.map((r) => MARKS[r.score.mark].square).join('')}</p><p class="lede">${stolen} of ${hung} paintings, ${escaped} of 3 wings escaped.${beat}</p>`
      controls =
        btn('share', 'Share your haul', 'primary gold', 'share') +
        `<div class="row">${btn('replay', 'Replay last wing', '', 'replay')}${mode === 'daily' ? btn('practice', 'Practice', '', 'retry') : btn('newpractice', 'New museum', '', 'retry')}</div>`
      note = mode === 'daily' ? 'A new museum opens at midnight. Share a link and friends get the same building, with your score to beat.' : 'Practice museums are random and never saved.'
    } else {
      call = `<p class="kicker ${run.reason === 'escaped' ? 'gold' : 'bad'}">${retry ? 'Practice try · not scored' : 'Wing ' + (index + 1) + ' of 3 · ' + esc(w.name)}</p><h2>${why.title}</h2><p class="lede">${esc(why.detail)}</p>${ledger}`
      const nextLabel = retry && results[index] ? (results.length >= night.length ? 'See tonight’s haul' : 'Next wing') : last ? 'See tonight’s haul' : 'Next wing'
      controls =
        btn('next', nextLabel, 'primary', 'next') +
        `<div class="row">${btn('replay', 'Replay', '', 'replay')}${btn('retry', 'Try another route', '', 'retry')}</div>` +
        (retry && results[index] ? btn('back', 'Show my scored run', 'small') : '')
      note = retry ? 'Practice tries never change your score. Only your first run of each wing counts.' : 'Try another route to practise this wing. Only your first run counts.'
    }
  }
  $('#call').innerHTML = call
  $('#controls').innerHTML = controls
  $('#note').innerHTML = note
}

function refresh() {
  renderBar()
  renderBoard()
  renderPanel()
  updateRibbon()
  canvas.classList.toggle('locked', !editing())
  dirty = true
}

function toast(text) {
  const t = $('#toast')
  t.textContent = text
  t.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (t.hidden = true), 2400)
}

function updateSoundButton() {
  const b = $('nav [data-act=sound]')
  b.innerHTML = icon(soundOn ? 'soundOn' : 'soundOff', 20)
  b.setAttribute('aria-pressed', String(soundOn))
  setSound(soundOn)
}

// ---------- sheets ----------

function open(html) {
  $('#sheet-body').innerHTML =
    html + '<div class="row" style="margin-top:14px">' + btn('close', 'Got it', 'primary') + '</div>'
  if (!sheet.open) sheet.showModal()
  // Start at the top, not scrolled to the focused button.
  sheet.scrollTop = 0
}
function help() {
  write('frame-job:seen-help', true)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>How to play</h2>
<p><b>Rob three wings a night.</b> Each wing has three galleries. Get from the entrance at the bottom to the green exit at the top, and lift paintings on the way.</p>
<p><b>Draw the route.</b> Drag from the thief. Tap anywhere to add a straight line. Drag a white point to move it, or drag the line to add a bend. Red means the route hits a wall.</p>
<p><b>Wait.</b> Tap a point to wait there 1, 2 or 3 seconds. Tap the thief to wait before setting off. While you're still in the entrance doorway, nobody can see you.</p>
<p><b>Mind the beams.</b> Guards see only inside their flashlight beam, and walls, plinths and display walls block it. A guard who glimpses you shows <b>?</b>. Stay in the light and they turn to stare (<b>!</b>). Get out of the beam fast or you're caught.</p>
<p><b>Stay quiet.</b> Long straight lines build speed, and speed is loud (orange on your route). Nearby guards turn toward footsteps. Bends slow you down.</p>
<p><b>Read ahead.</b> Hover or drag along your route to see where every guard will be when you get there. <b>Watch</b> plays their rounds.</p>
<p><b>Pauses.</b> The run pauses as you step into each new gallery. Redraw from there or keep going.</p>
<p><b>Lifting.</b> Walk up to a gold frame to lift it. It takes almost a second, standing still. The pips under a frame show its value.</p>
<p><b>Scoring.</b> Escape +150, each painting +100 to +300, plus 4 points for every second left of ${ROUND_LIMIT}. Get caught and the wing scores 0. Only your first run of each wing counts.</p>
<p><b>Daily.</b> Everyone gets the same museum each night. Practice builds a random one.</p>
<p>Keys: Enter go · Space keep going · Z undo · Esc clear · W watch guards.</p>`)
}
function stats() {
  const past = history()
  const best = past.reduce((n, p) => Math.max(n, p.total), 0)
  const days = past.map((p) => p.day)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Nights</span></div><div><strong>${streak(days, today)}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best night</span></div></div>
${past.length ? '<div class="ledger">' + past.slice(0, 7).map((p) => `<div><span>${prettyDay(p.day)}</span><span>${p.total}</span></div>`).join('') + '</div>' : '<p>Finish a night to start your record.</p>'}`)
}

async function shareHaul() {
  const base = location.origin + location.pathname
  const total = totalScore()
  const url = mode === 'daily' ? base + '#night/' + day + '/' + total : base + '#practice'
  const text = shareText({
    day,
    practice: mode !== 'daily',
    scores: results.map((r) => r.score),
    total,
    stolen: results.reduce((n, r) => n + r.score.loot.length, 0),
    hung: night.reduce((n, w) => n + w.paintings.length, 0),
    url,
  })
  const how = await share(text)
  if (how === 'copied') toast('Copied. Paste it to a friend.')
  else if (how === 'failed') toast('Could not copy. Your browser blocked it.')
}

// ---------- input ----------

function handle(act) {
  unlock()
  switch (act) {
    case 'go':
      return go(false)
    case 'full':
      return go(true)
    case 'undo':
      if (editing()) editor.undo()
      break
    case 'clear':
      if (editing()) editor.clear()
      break
    case 'watch':
      watch = !watch
      watchT = 0
      break
    case 'speed':
      if (anim) anim.speed = anim.speed > 1.5 ? 1.2 : 3
      break
    case 'next':
      return next()
    case 'retry':
      return tryAgain()
    case 'back':
      return backToRun()
    case 'replay':
      return replay()
    case 'share':
      return shareHaul()
    case 'practice':
      return switchMode('practice')
    case 'daily':
      return switchMode('daily')
    case 'newpractice':
      return load()
    case 'help':
      return help()
    case 'stats':
      return stats()
    case 'close':
      return sheet.close()
    case 'sound':
      soundOn = !soundOn
      write('frame-job:sound', soundOn)
      updateSoundButton()
      return
  }
  renderPanel()
  updateRibbon()
  dirty = true
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (b && !b.disabled) handle(b.dataset.act)
})
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) sheet.close()
})

function toTile(e) {
  const b = canvas.getBoundingClientRect()
  return { x: ((e.clientX - b.left) / b.width) * COLS, y: ((e.clientY - b.top) / b.height) * ROWS }
}
canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (!editing() || pointerId !== null || e.button !== 0) return
  e.preventDefault()
  pointerId = e.pointerId
  canvas.setPointerCapture(pointerId)
  canvas.focus({ preventScroll: true })
  const p = toTile(e)
  editor.down(p)
  editor.move(p)
  updateScrub(p)
})
canvas.addEventListener('pointermove', (e) => {
  if (!editing()) return
  const p = toTile(e)
  if (pointerId === null) {
    if (e.pointerType === 'mouse') {
      updateScrub(p)
      const h = editor.hit(p)
      canvas.style.cursor = h.kind === 'knot' || h.kind === 'tip' ? 'grab' : h.kind === 'segment' ? 'copy' : ''
    }
    return
  }
  if (e.pointerId !== pointerId) return
  for (const ev of e.getCoalescedEvents?.() || []) editor.move(toTile(ev))
  editor.move(p)
  updateScrub(p)
})
function release(e, cancel = false) {
  if (e.pointerId !== pointerId) return
  pointerId = null
  if (cancel) editor?.cancel()
  else if (editor?.up(toTile(e))) sound('tick')
  if (e.pointerType !== 'mouse') scrub = null
  renderPanel()
  dirty = true
}
canvas.addEventListener('pointerup', (e) => release(e))
canvas.addEventListener('pointercancel', (e) => release(e, true))
canvas.addEventListener('lostpointercapture', (e) => release(e, true))
canvas.addEventListener('pointerleave', (e) => {
  if (pointerId === null && e.pointerType === 'mouse') {
    scrub = null
    dirty = true
  }
})
canvas.addEventListener('contextmenu', (e) => editing() && e.preventDefault())

document.addEventListener('keydown', (e) => {
  if (sheet.open || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.target.closest?.('button') && (e.key === 'Enter' || e.key === ' ')) return
  const k = e.key.toLowerCase()
  if (editing()) {
    if (k === 'enter' || (k === ' ' && phase === 'pause')) handle('go')
    else if (k === 'z' || k === 'backspace') handle('undo')
    else if (k === 'escape') handle('clear')
    else if (k === 'w') handle('watch')
    else return
  } else if (anim && k === ' ') handle('speed')
  else if (phase === 'result' && k === 'enter') handle('next')
  else return
  e.preventDefault()
})

// ---------- clock ----------

function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000)
  lastTime = now
  if (!document.hidden && !sheet.open) {
    clock += dt
    if (anim) stepAnim(dt)
    if (watch && editing()) {
      watchT = (watchT + dt) % 20
      updateRibbon()
      dirty = true
    }
    if (rings.length || pops.length) {
      rings = rings.filter((r) => clock - r.born < 0.6)
      pops = pops.filter((p) => clock - p.born < 1.2)
      dirty = true
    }
    if (dirty || anim) {
      draw()
      dirty = false
    }
  }
  requestAnimationFrame(loop)
}

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor(ms / 60000) % 60,
    s = Math.floor(ms / 1000) % 60
  $('#reset').textContent = 'Next museum in ' + [h, m, s].map((n) => String(n).padStart(2, '0')).join(':')
  // At midnight, open the new museum unless a run is under way.
  if (dayOf() !== today && mode === 'daily' && day === today && (phase === 'plan' || phase === 'end')) {
    location.hash = ''
    load()
  }
}

window.addEventListener('hashchange', load)
window.addEventListener('resize', resize)
$('nav [data-act=help]').innerHTML = icon('help', 20)
$('nav [data-act=stats]').innerHTML = icon('stats', 20)
updateSoundButton()
resize()
load()
tick()
setInterval(tick, 1000)
requestAnimationFrame(loop)
if (!read('frame-job:seen-help')) help()
