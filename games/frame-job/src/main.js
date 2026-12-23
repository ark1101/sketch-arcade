import { makeNight, makeEndlessWing, ROUND_LIMIT } from './level.js'
import { COLS, ROWS, ENTER_Y, EXIT_Y, roomAt } from './grid.js'
import { simulate, preview, ghosts, scoreRun, explain, FPS } from './sim.js'
import { buildPath, blockedAt } from './thief.js'
import { routesFit, wingsThatFit } from './routes.js'
import { initGuard } from './guards.js'
import { RouteEditor } from './editor.js'
import { drawScene, animating, footprints, glanceAt } from './render.js'
import { AW, AH } from './pixel.js'
import { dayOf, msToMidnight, prettyDay, parseHash } from './rng.js'
import { keyFor, read, write, validSave, history, streak } from './store.js'
import { shareText, share } from './share.js'
import { encodeRuns, decodeRuns } from './codec.js'
import { drawCard, toBlob } from './card.js'
import { makeClip } from './clip.js'
import { framedURL, niceTitle, ART_W, ART_H } from './art.js'
import { sightings, closest, leftBehind, nightSum } from './moments.js'
import { whatsAt, whatChanged } from './words.js'
import { STEPS } from './help.js'
import { hint, solveByRoom } from './solver.js'
import { sound, unlock } from './audio.js'
import { soundButton } from '../../../arcade/lib/soundbutton.js'
import { nextMachine, listenForNext, howTo, playSteps } from '../../../arcade/lib/parts.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#map'),
  ctx = canvas.getContext('2d'),
  sheet = $('#sheet')
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')

// Pixel icons on a 9x9 grid, drawn in the button's text colour.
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
  image: ['.........', '#########', '#.......#', '#.....#.#', '#...#...#', '#..###..#', '#.#####.#', '#########', '.........'],
  film: ['.........', '#########', '#.#.#.#.#', '#########', '#.......#', '#.......#', '#########', '#.#.#.#.#', '#########'],
  save: ['....#....', '....#....', '....#....', '..#.#.#..', '...###...', '....#....', '#.......#', '#.......#', '#########'],
  moon: ['...###...', '.####....', '.###.....', '###......', '###......', '###......', '.####...#', '.#######.', '...####..'],
  arcade: ['...###...', '...###...', '....#....', '....#....', '....#....', '.#######.', '##.....##', '#########', '.........'],
}
ICONS.retry = ICONS.replay.map((row) => [...row].reverse().join(''))
const iconPaths = {}
for (const [name, rows] of Object.entries(ICONS))
  iconPaths[name] = rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')
const icon = (name, size = 18) =>
  `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${iconPaths[name]}"/></svg>`

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seed = today,
  target = null,
  seedId = null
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
  pointerId = null,
  fast = false,
  look = null, // a moment of a finished run held up to the light: a frame's number
  reach = null, // the line a click here would add
  cursor = null, // where the keyboard is pointing, in tiles
  holding = false // and whether it has hold of the route there
let rings = [],
  pops = []
let scale = 1,
  dirty = true,
  clock = 0,
  lastTime = performance.now()
let shownGlance = null,
  lastIdle = 0
// Some people would rather nothing moved unless they asked it to.
const calmly = matchMedia('(prefers-reduced-motion: reduce)')
let still = calmly.matches
calmly.addEventListener?.('change', () => (still = calmly.matches))
let overlayCache = { key: '', value: null }
// A friend's runs from their share link, replayed and scored here, and the
// wing of theirs being watched (with the game to come back to).
let their = null,
  viewer = null
// Failed runs of each wing, and the hint on show (for one spot in one wing).
const fails = new Map()
let shownHint = null

const coarse = matchMedia('(pointer: coarse)').matches
const press = coarse ? 'tap' : 'click'
const wing = () => night[index]
const editing = () => phase === 'plan' || phase === 'pause'
const pauseState = () => (phase === 'pause' && run?.state) || null
const totalScore = () => results.reduce((n, r) => n + (r?.score.points ?? 0), 0)
// While a scored run plays out, its result stays off the board.
const hidden = (i) => phase === 'run' && !retry && i === index
const shownTotal = () => results.reduce((n, r, i) => n + (hidden(i) ? 0 : (r?.score.points ?? 0)), 0)

// The art is 240x304. The canvas holds a whole multiple of it at least as big as
// the screen pixels it covers, so every art pixel is a crisp square.
function resize() {
  const css = canvas.getBoundingClientRect().width || AW * 2
  const next = Math.min(8, Math.max(1, Math.ceil((css * (window.devicePixelRatio || 1)) / AW - 0.01)))
  if (next === scale && canvas.width === AW * scale) return
  scale = next
  canvas.width = AW * scale
  canvas.height = AH * scale
  dirty = true
}

// ---------- loading and saving ----------


const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')

// Replays a friend's routes. Only the score the replay earns is trusted.
function verify(code) {
  const plans = decodeRuns(night, code)
  if (!plans) return null
  const out = []
  for (const [i, plan] of plans.entries()) {
    if (!routesFit(night[i], plan.knots, plan.adjustments)) return null
    const r = simulate(night[i], plan.knots, { adjustments: plan.adjustments, film: false })
    out.push({ ...plan, run: r, score: scoreRun(night[i], r) })
  }
  return { results: out, total: out.reduce((n, r) => n + r.score.points, 0) }
}

// Endless mode: wing after wing until caught. Every wing is checked by the
// solver before it's shown, and rebuilt if the solver can't beat it.
const endless = () => mode === 'endless'
const BEST = 'frame-job:endless-best'
let bestBefore = null // the best endless run when this one began
const endlessWing = (n) => makeEndlessWing(seedId, n, (w) => !!solveByRoom(w, 120, 3000).plan)
// The run is over: every wing played, or (endless) the last wing lost.
const over = () => (endless() ? results.length > 0 && !results.at(-1).score.escaped : results.length === night.length)
function saveBest() {
  const best = read(BEST)
  const total = totalScore()
  if (!best || total > best.score) write(BEST, { score: total, wings: results.filter((r) => r.score.escaped).length, day: today })
}
// Tonight beats every night before it (and there has been one).
function bestYet() {
  if (mode !== 'daily' || day !== today) return false
  const before = history().filter((p) => p.day !== day)
  return before.length > 0 && before.every((p) => totalScore() > p.total)
}
// How the whole thing went, for the ear.
function verdict() {
  const best = endless() ? bestBefore != null && totalScore() > bestBefore : bestYet()
  if (best) return 'best'
  if (!totalScore()) return 'bad'
  return results.every((r) => r.score.escaped) || (endless() && bestBefore == null) ? 'good' : 'okay'
}
const wingLabel = () => (endless() ? 'Endless · Wing ' + (index + 1) : 'Wing ' + (index + 1) + ' of 3')

function load() {
  today = dayOf()
  const info = parseHash(location.hash, today)
  mode = info.mode
  day = info.day
  seedId = mode === 'daily' ? null : info.id || newId()
  // Keep the seed in the address, so a reload or a link brings the same building back.
  if (mode !== 'daily' && !info.id) window.history.replaceState(null, '', '#' + mode + '/' + seedId)
  seed = mode === 'daily' ? day : mode + ':' + seedId
  night = endless() ? [endlessWing(0)] : makeNight(seed)
  bestBefore = read(BEST)?.score ?? null
  their = info.runs && !endless() ? verify(info.runs) : null
  target = their ? their.total : info.target
  viewer = null
  results = []
  pending = null
  retry = false
  run = anim = null
  watch = false
  const save = mode === 'daily' ? read(keyFor(day)) : null
  let refused = false
  if (validSave(save)) {
    const fit = wingsThatFit(night, save.wings)
    for (const [i, plan] of save.wings.slice(0, fit).entries()) {
      const r = simulate(night[i], plan.knots, { adjustments: plan.adjustments, film: false })
      results.push({ knots: plan.knots, adjustments: plan.adjustments, run: r, score: scoreRun(night[i], r) })
    }
    const next = fit === save.wings.length && fit < night.length && save.pending
    refused = fit < save.wings.length || (!!next && !routesFit(night[fit], next.knots, next.adjustments))
    if (next && !refused) {
      index = results.length
      pending = { knots: save.pending.knots, adjustments: save.pending.adjustments }
      run = simulate(wing(), pending.knots, { interactive: true, adjustments: pending.adjustments })
      if (run.reason === 'pause') {
        phase = 'pause'
        editor = new RouteEditor(run.state.thief, [], wing())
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
  if (refused) toast('Part of this save couldn’t be used. Carry on from here.')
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

// Whether another tab has finished this wing since this one loaded. That run is
// the one that counts.
function movedOn() {
  if (mode !== 'daily' || retry) return false
  const save = read(keyFor(day))
  return validSave(save) && save.wings.length > results.length && wingsThatFit(night, save.wings) > results.length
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
  if (endless()) saveBest()
}

// ---------- flow ----------

function enterPlan() {
  dropCursor()
  phase = 'plan'
  look = null
  run = anim = pending = null
  scrub = null
  watchT = 0
  editor = new RouteEditor(wing().start, [], wing())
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
  if (movedOn()) {
    load()
    return toast('This wing’s been done in another tab. Here’s where the job stands.')
  }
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

const FAST = 3
function startAnim(from, as) {
  dropCursor()
  phase = as
  editor = null
  scrub = null
  look = null
  watch = false
  let ev = run.events.findIndex((e) => e.t > run.frames[from].t + 1e-9)
  anim = { i: from, acc: 0, speed: fast && as === 'run' ? FAST : as === 'replay' ? 1 : 1.2, ev: ev < 0 ? run.events.length : ev, tail: 0, ended: false }
  rings = []
  pops = []
  if (!from) log = []
  refresh()
  canvas.classList.add('locked')
}

function fire(e) {
  tell(e)
  if (e.type === 'step') {
    rings.push({ x: e.x, y: e.y, born: clock })
    sound('step')
  } else if (e.type === 'grab') {
    pops.push({ x: e.x, y: e.y, text: '+' + wing().paintings[e.i].value, born: clock })
    sound('grab')
  } else if (e.type === 'key') {
    pops.push({ x: e.x, y: e.y, text: 'KEY', born: clock })
    sound('key')
  } else if (e.type === 'heard') sound('hmm')
  else if (e.type === 'spot') sound('spot')
}

function stepAnim(dt) {
  const frames = run.frames
  if (anim.i >= frames.length - 1) {
    if (!anim.ended) {
      anim.ended = true
      if (run.reason === 'escaped') {
        pops.push({ x: run.end.x, y: run.end.y, text: 'OUT! +150', born: clock })
        sound('escape')
      } else if (run.reason !== 'pause') sound('caught')
    }
    anim.tail += dt
    if (anim.tail > (run.reason === 'pause' ? 0.2 : 1)) endAnim()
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
  if (phase === 'theirs') return nextTheirs()
  if (!replaying && (run.reason === 'caught' || run.reason === 'time')) fails.set(failKey(), (fails.get(failKey()) || 0) + 1)
  canvas.classList.remove('locked')
  if (run.reason === 'pause' && !replaying) {
    phase = 'pause'
    editor = new RouteEditor(run.state.thief, [], wing())
    sound('pause')
    canvas.focus({ preventScroll: true })
  } else phase = replaying && over() && !retry && index === night.length - 1 ? 'end' : 'result'
  refresh()
}

function next() {
  retry = false
  look = null
  if (endless() && !over()) {
    night.push(endlessWing(night.length))
    index = night.length - 1
    return enterPlan()
  }
  if (over()) {
    index = night.length - 1
    phase = 'end'
    run = filmed(index)
    look = null
    fresh = true
    sound(verdict())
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
  look = null
  run = filmed(index)
  phase = over() && index === night.length - 1 ? 'end' : 'result'
  refresh()
}
function replay() {
  if (!run) return
  if (!run.frames.length) run = filmed(index)
  startAnim(0, 'replay')
}

// ---------- hints ----------

const failKey = () => seed + ':' + index
const hintKey = () => failKey() + ':' + phase + ':' + (pauseState()?.t ?? 0)
// Two failed runs of a wing unlock hints for practice tries of it.
const canHint = () => editing() && retry && (fails.get(failKey()) || 0) >= 2
const hintOn = () => canHint() && shownHint?.key === hintKey()

function showHint() {
  if (!canHint()) return
  const st = pauseState()
  const knots = hint(wing(), st ? { knots: pending.knots, adjustments: pending.adjustments, state: st } : {})
  if (!knots) return toast('No safe way found from here. Try the wing again from the start.')
  shownHint = { key: hintKey(), knots }
  sound('tick')
}
function useHint() {
  if (!hintOn()) return
  editor.commit(shownHint.knots.map((k) => ({ x: k.x, y: k.y, wait: k.wait || 0 })))
  shownHint = null
}

// ---------- a friend's run ----------

function watchTheirs() {
  if (!their || viewer || anim || editor?.drag) return
  viewer = { i: 0, back: { index, phase, run, editor, pending, retry, watch, watchT } }
  showTheirs()
}
function showTheirs() {
  const r = their.results[viewer.i]
  index = viewer.i
  if (!r.run.frames.length) r.run = simulate(night[index], r.knots, { adjustments: r.adjustments })
  run = r.run
  startAnim(0, 'theirs')
}
function nextTheirs() {
  anim = null
  if (++viewer.i < their.results.length) return showTheirs()
  stopTheirs()
  toast('That was their run: ' + their.total + ' points.')
}
function stopTheirs() {
  if (!viewer) return
  ;({ index, phase, run, editor, pending, retry, watch, watchT } = viewer.back)
  viewer = anim = null
  rings = []
  pops = []
  overlayCache = { key: '', value: null }
  refresh()
}
function askTheirs() {
  if (mode === 'practice' || results.length >= night.length) return watchTheirs()
  open(
    `<h2 id="sheet-title" tabindex="-1" autofocus>Watch their run?</h2><p>You'll see their exact route through every wing they played. Your own run still counts, but you won't be finding the way yourself.</p>`,
    btn('ghostgo', 'Watch anyway', 'primary', 'eye') + btn('close', 'Not yet'),
  )
}

function switchMode(next) {
  location.hash = next === 'daily' ? 'night/' + today : next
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
    value = { path, blocked, samples: pv.samples, grabs: pv.grabs, knots, origin: editor.origin, hold: editor.hold, escaped: pv.escaped, t0: pv.t0, key: pv.key, lockedAt: pv.lockedAt }
  } else if (st) {
    // Nothing redrawn yet: show the plan the thief will keep, dashed.
    const pv = preview(w, st, null)
    value = { path: [], blocked: -1, samples: pv.samples, grabs: pv.grabs, knots: [], origin: editor.origin, hold: 0, escaped: true, dashed: true, t0: pv.t0, key: pv.key, lockedAt: pv.lockedAt }
  } else value = { path, blocked: -1, samples: [], grabs: [], knots, origin: editor.origin, hold: 0, escaped: true, t0: 0 }
  // A route that ends short of the next doorway leaves the thief standing there
  // until the night runs out. Better said now than found out.
  const end = value.samples.at(-1)
  value.short = knots.length > 0 && value.blocked < 0 && !value.escaped && !value.lockedAt && end.y > (ENTER_Y[(st?.room ?? 0) + 1] ?? EXIT_Y)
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
    return watch ? { ...base, t: watchT, guards: calm(ghosts(w, null, watchT)) } : base
  }
  if (phase === 'pause') {
    const f = run.frames.at(-1)
    return watch ? { ...f, t: run.state.t + watchT, guards: calm(ghosts(w, run.state, run.state.t + watchT)) } : f
  }
  if (look != null) return run.frames[look]
  return run?.frames.length ? run.frames.at(-1) : startFrame(w)
}

// Who saw the thief in the run on show, worked out once per run.
const seenIn = new WeakMap()
function seenBy() {
  if (!run?.frames.length) return []
  if (!seenIn.has(run)) seenIn.set(run, closest(sightings(wing(), run)).map((s, i) => ({ ...s, n: i + 1 })))
  return seenIn.get(run)
}
// The guard to point out: the one who made the catch, or whoever is getting
// warm in the moment being looked at.
function glare(frame) {
  if (anim || editing()) return null
  let i = -1
  if (look != null) frame.guards.forEach((g, k) => g.sus > 0.02 && (i < 0 || g.sus > frame.guards[i].sus) && (i = k))
  else if (run?.reason === 'caught') i = run.caught.guard
  if (i < 0) return null
  const cam = wing().guards[i].kind === 'camera'
  return { from: frame.guards[i], to: frame.thief, name: cam ? 'CAMERA' : wing().guards[i].name.toUpperCase() }
}

// A moment earlier, so the renderer can tell who is walking.
function previousFrame() {
  const w = wing()
  if (anim) return run.frames[Math.max(0, anim.i - 3)]
  if (watch && editing()) {
    const st = pauseState()
    const t = (st ? st.t : 0) + Math.max(0, watchT - 0.05)
    return { guards: ghosts(w, st, t) }
  }
  return null
}

function draw() {
  const w = wing()
  if (!w) return
  const frame = currentFrame()
  const plan = editing() ? overlay() : null
  const t0 = plan?.t0 ?? 0
  if (plan) plan.quiet = !!editor.drag
  drawScene(ctx, {
    wing: w,
    frame,
    prev: previousFrame(),
    time: frame.t ?? (watch ? watchT : 0),
    now: still ? null : clock,
    glance: shownGlance,
    patrols: editing(),
    plan,
    hint: hintOn() ? { path: buildPath(editor.origin, shownHint.knots), knots: shownHint.knots, origin: editor.origin } : null,
    prints: run?.frames.length ? footprints(run) : null,
    rings: rings.map((r) => ({ ...r, age: clock - r.born })),
    pops: pops.map((p) => ({ ...p, age: (clock - p.born) / 1.2 })),
    running: !!anim,
    caught: run?.reason === 'caught' && frame === run.frames.at(-1) && !editing(),
    glare: glare(frame),
    calls: phase === 'result' && !anim ? seenBy().filter((c) => c.frame !== (look ?? run.frames.length - 1)) : null,
    reach: editing() ? reach : null,
    cursor: editing() && cursor ? { ...cursor, held: holding } : null,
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
  if (anim) right = (phase === 'replay' ? 'Replay · ' : phase === 'theirs' ? 'Their run · ' : '') + fmt(f.t) + (anim.speed > 1.5 ? ' · fast' : '')
  else if (editing() && watch) right = 'Guard preview +' + watchT.toFixed(1) + 's'
  else if (phase === 'pause') right = 'Paused · ' + fmt(run.state.t)
  else if (phase === 'plan') right = 'Plan · ' + ROUND_LIMIT + 's of night'
  else if (run) right = run.reason === 'escaped' ? 'Out in ' + fmt(run.time) : run.reason === 'caught' ? 'Caught at ' + fmt(run.time) : 'Out of time'
  if (look != null && look < run.frames.length - 1 && !anim && !editing()) right = 'At ' + fmt(f.t)
  $('#clock').textContent = right
  $('#clock').classList.toggle('bad', !anim && !editing() && !!run && run.reason !== 'escaped')
}

// ---------- what's going on, in words ----------

let log = []
function tell(e) {
  const w = wing()
  const who = e.g == null ? null : w.guards[e.g].kind === 'camera' ? 'The camera' : w.guards[e.g].name
  const line =
    e.type === 'grab'
      ? 'Lifted “' + niceTitle(w.paintings[e.i].title) + '”'
      : e.type === 'key'
        ? 'Picked up the gold key'
        : e.type === 'heard'
          ? who + ' heard footsteps'
          : e.type === 'spot'
            ? who + (w.guards[e.g].kind === 'camera' ? ' has you in view!' : ' is staring at you!')
            : null
  if (!line) return
  log.push('<li><time>' + fmt(e.t) + '</time> ' + esc(line) + '</li>')
  const ul = $('#call .log')
  if (ul) ul.innerHTML = log.slice(-3).join('')
}

// ---------- panels ----------

const btn = (act, label, cls = '', ico = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${ico ? icon(ico) : ''}${label}</button>`

function renderBar() {
  $('#day').innerHTML = icon('moon', 15) + (mode === 'daily' ? 'Night of ' + prettyDay(day) : endless() ? 'Endless run' : 'Practice museum')
  const total = shownTotal()
  $('#challenge').textContent = target != null ? 'Beat ' + target + (total > target ? ' · done' : '') : ''
  const modes = { daily: btn('daily', 'Tonight', 'small'), practice: btn('practice', 'Practice', 'small'), endless: btn('endless', 'Endless', 'small') }
  delete modes[mode]
  $('#modes').innerHTML = (their && !viewer ? btn('ghost', 'Their run', 'small', 'eye', anim ? 'disabled' : '') : '') + Object.values(modes).join('')
}

function renderBoard() {
  const rs = viewer ? their.results : results
  // Endless shows the latest three wings.
  const from = endless() ? Math.max(0, night.length - 3) : 0
  const rows = night.slice(from).map((w, n) => {
    const i = from + n,
      r = viewer || !hidden(i) ? rs[i] : null
    const cls = (r ? r.score.mark : i === index && phase !== 'end' ? 'now' : 'todo') + (viewer && i === index ? ' watching' : '')
    const name = endless() ? i + 1 + '. ' + w.name : w.name
    return `<li class="${cls}"><span class="sq" aria-hidden="true"></span><span class="name">${esc(name)}</span><span class="art" title="Paintings lifted">${r ? r.score.loot.length : 0}/${w.paintings.length} art</span><span class="pts">${r ? r.score.points : '–'}</span></li>`
  })
  $('#board').innerHTML =
    `<div class="board-head"><span>${viewer ? 'Their run' : mode === 'daily' ? 'Tonight · 3 wings' : endless() ? 'Endless · best ' + (read(BEST)?.score ?? 0) : 'Practice · 3 wings'}</span><strong>${viewer ? their.total : shownTotal()}<small>pts</small></strong></div><ol>${rows.join('')}</ol>`
}

const legend =
  '<span class="legend"><span><i style="background:var(--mint)"></i>Quiet</span><span><i style="background:var(--orange)"></i>Loud</span><span><i class="dia"></i>Lift</span></span>'

const fixNote = coarse
  ? 'Tap a point to wait there. Drag it to move it, or on to the next one to lose it. Draw back over the end to rub it out.'
  : 'Click a point to wait there, drag it to move it, right-click to lose it. Draw back over the end to rub it out.'
const keyNote = 'Space goes there, or waits on a point. Hold Shift to drag the line with you. Delete takes a point out, Backspace undoes, Enter goes.'
const hintNote = 'The gold line is one safe way through this gallery. Trace it, or use it as your route.'
function hintRow() {
  if (!canHint()) return ''
  return hintOn()
    ? `<div class="row">${btn('usehint', 'Use this route', '', 'next')}${btn('hidehint', 'Hide hint', '', 'eye')}</div>`
    : `<div class="row">${btn('hint', 'Stuck? Show a way through', 'hint', 'help')}</div>`
}

// While a locked door is still ahead and its key not yet picked up.
function lockTip() {
  const w = wing(),
    st = pauseState()
  if (!w.lock || st?.thief.key || (st && st.room >= w.lock.room)) return ''
  return `<p class="tip"><b>Locked door.</b> A gold key lies in the ${esc(w.rooms[w.lock.room - 1].name)}. Walk over it and the shortcut door into the next gallery opens.</p>`
}

// ---------- results ----------

const squares = () =>
  `<p class="squares" role="img" aria-label="Wing results: ${results.map((r) => r.score.mark).join(', ')}">${results.map((r) => `<span class="sq ${r.score.mark}"></span>`).join('')}</p>`
const bestLine = (text) => `<p class="best"><i aria-hidden="true"></i>${text}</p>`
const thumb = (p, gone, size = 1) =>
  `<img class="art-thumb" src="${framedURL(p, gone)}" width="${(ART_W + 8) * size}" height="${(ART_H + 8) * size}" alt="">`

// What a wing earned, line by line, and what it could have.
function wingLedger(w, s) {
  const left = leftBehind(w, run)
  const missed = left.missed
    .map((p) => `<div class="missed">${thumb(p, true)}<span>“${esc(niceTitle(p.title))}” still hangs</span><span>${p.value}</span></div>`)
    .join('')
  if (!s.escaped) {
    const dropped = s.loot.map((p) => `<div class="missed">${thumb(p, true)}<span>“${esc(niceTitle(p.title))}” handed back</span><span>${p.value}</span></div>`).join('')
    return dropped ? `<div class="ledger">${dropped}<div class="sum"><span>Wing total</span><span>0</span></div></div>` : ''
  }
  return `<div class="ledger"><div><span>Escape</span><span>+150</span></div>${s.loot
    .map((p) => `<div>${thumb(p)}<span>“${esc(niceTitle(p.title))}”</span><span>+${p.value}</span></div>`)
    .join('')}<div><span>Time <small>${(ROUND_LIMIT - run.time).toFixed(1)}s to spare, 4 a second</small></span><span>+${s.bonus}</span></div><div class="sum"><span>Wing total</span><span>${s.points}</span></div>${missed}</div>`
}

// Everyone who had the thief in their light. Press one to go back to it.
function whoSaw() {
  const list = seenBy()
  if (!list.length) return run.reason === 'escaped' ? '<p class="tip"><b>Unseen.</b> Not one light so much as brushed you.</p>' : ''
  const rows = list.map((s) => {
    const room = wing().rooms[s.room]?.name || 'gallery'
    const pct = Math.round(s.peak * 100)
    const how = s.caught ? (s.touch ? 'bumped into' : 'caught you') : pct + '% sure'
    return `<button type="button" class="call ${s.caught ? 'caught' : s.peak > 0.5 ? 'close' : ''}" data-act="seen${s.n}" aria-pressed="${look === s.frame}"><b>${s.n}</b><span>${esc(s.name)}<small>${esc(room)}, ${fmt(s.t)}</small></span><i style="--sure:${Math.max(8, pct)}%" aria-hidden="true"></i><em>${how}</em></button>`
  })
  return `<h3 class="who">${run.reason === 'caught' ? 'Who saw you' : 'Close calls'} <small>press one to see it</small></h3><div class="calls">${rows.join('')}</div>`
}
// The step nearest a point on the map, when a run is over: put the pointer on
// your own footprints and everyone goes back to where they were.
function stepNear(p) {
  let best = null,
    bd = 0.8
  run.frames.forEach((f, i) => {
    const d = Math.hypot(f.thief.x - p.x, f.thief.y - p.y)
    if (d < bd - 1e-6) {
      bd = d
      best = i
    }
  })
  return best
}
const reviewing = () => (phase === 'result' || phase === 'end') && !anim && run?.frames.length > 0
function review(p) {
  const at = p && stepNear(p)
  if (at === look) return
  look = at
  $('#call .calls')?.querySelectorAll('.call').forEach((b, i) => b.setAttribute('aria-pressed', seenBy()[i].frame === look))
  updateRibbon()
  dirty = true
}

function lookAt(n) {
  const s = seenBy()[n - 1]
  if (!s) return
  look = look === s.frame ? null : s.frame
  sound('tick')
  if (canvas.getBoundingClientRect().top < 0) canvas.scrollIntoView({ block: 'nearest' })
}

// Tonight's paintings on the wall at home, with gaps for the ones that got away.
let fresh = false
function haul() {
  const all = night.flatMap((w, i) => w.paintings.map((p, k) => ({ p, got: !!results[i]?.score.escaped && !!results[i].run.taken[k] })))
  const cls = fresh ? ' fresh' : ''
  fresh = false
  return `<ul class="haul${cls}">${all
    .map(({ p, got }, i) => {
      const words = '“' + niceTitle(p.title) + '”, ' + p.value + (got ? ' points' : ' points, left behind')
      return `<li style="--i:${i}" title="${esc(words)}"><img src="${framedURL(p, !got)}" width="${(ART_W + 8) * 2}" height="${(ART_H + 8) * 2}" alt="${esc(words)}"></li>`
    })
    .join('')}</ul>`
}
function nightLedger() {
  const sum = nightSum(results.map((r) => r.score))
  const left = night.reduce((n, w, i) => n + w.paintings.reduce((m, p, k) => m + (results[i]?.score.escaped && results[i].run.taken[k] ? 0 : p.value), 0), 0)
  return `<div class="ledger"><div><span>Escapes <small>150 each</small></span><span>${sum.escapes}</span></div><div><span>Paintings</span><span>${sum.art}</span></div><div><span>Time <small>4 a second to spare</small></span><span>${sum.time}</span></div>${left ? `<div class="missed"><span>Left on the walls</span><span>${left}</span></div>` : ''}</div>`
}

function renderPanel() {
  const w = wing()
  let call = '',
    controls = '',
    note = ''
  const tools = (extra = '') =>
    `<div class="row">${btn('undo', 'Undo', '', 'undo')}${btn('clear', 'Clear', '', 'trash')}${btn('watch', 'Watch', '', 'eye', `aria-pressed="${watch}" title="Play the guards' rounds"`)}${extra}</div>`
  if (phase === 'plan') {
    const first = index === 0 && !retry
    call = `<p class="kicker">${retry ? 'Practice try · ' : ''}${wingLabel()} · ${esc(w.name)}</p><h2>Plan the job</h2><p class="lede">${
      retry
        ? 'Practise this wing as often as you like. It won’t change your score.'
        : endless()
          ? index === 0
            ? 'One try per wing. Escape and the next wing opens with quicker guards. Get caught and the run is over.'
            : 'Wing ' + (index + 1) + '. The guards are a little quicker now.'
          : first
          ? `Drag from the thief to draw a route to the green exit, or ${press} a painting to go by way of it. The run stops at each doorway so you can redraw.`
          : `New wing, new guards. Draw from the thief, then ${coarse ? 'run a finger' : 'hover'} along your route to see where everyone will be.`
    }</p>${lockTip()}`
    controls = btn('go', 'Go', 'primary', 'play') + btn('full', 'Run without stopping', '', 'ff') + tools() + hintRow()
    note = hintOn() ? hintNote : editor.knots.length ? fixNote + legend : legend
  } else if (phase === 'pause') {
    const room = w.rooms[run.room]
    const drawn = editor.knots.length > 0
    call = `<p class="kicker">Gallery ${run.room + 1} of 3 · Paused</p><h2>${esc(room.name)}</h2><p class="lede">Draw a new route from here, or keep your plan. The guards are frozen until you move.</p>${lockTip()}`
    controls = btn('go', drawn ? 'Go' : 'Keep going', 'primary', 'play') + btn('full', 'Finish without stopping', '', 'ff') + tools() + hintRow()
    note = hintOn() ? hintNote : drawn ? fixNote : (coarse ? 'Run a finger' : 'Hover') + ' along the dashed line to see where the guards will be when you get there.'
  } else if (phase === 'run' || phase === 'replay') {
    call = `<p class="kicker">${phase === 'replay' ? 'Replay' : retry ? 'Practice try' : wingLabel()}</p><h2>${phase === 'replay' ? 'Watch it back' : 'Sneaking…'}</h2><p class="lede">${phase === 'replay' ? 'Your run, at normal speed.' : 'Nothing to do but hold your breath.'}</p><ul class="log">${log.slice(-3).join('')}</ul>`
    controls = btn('speed', anim?.speed > 1.5 ? 'Normal speed' : 'Speed up', 'primary', 'ff')
    note = legend
  } else if (phase === 'theirs') {
    const n = their.results.length
    call = `<p class="kicker gold">Their run · Wing ${index + 1} of ${n}</p><h2>${esc(w.name)}</h2><p class="lede">Replayed move for move from their link. The score is whatever this replay earns, so it can't be faked.</p>`
    controls =
      btn('speed', anim?.speed > 1.5 ? 'Normal speed' : 'Speed up', 'primary', 'ff') +
      `<div class="row">${btn('skip', index + 1 < n ? 'Next wing' : 'Finish', '', 'next')}${btn('stopghost', 'Stop watching', '', 'undo')}</div>`
    note = legend
  } else if (phase === 'result' || phase === 'end') {
    const s = scoreRun(w, run)
    const why = explain(w, run)
    const last = index === night.length - 1
    const ledger = wingLedger(w, s)
    if (phase === 'end' && !retry && endless()) {
      const total = totalScore()
      const cleared = results.filter((r) => r.score.escaped).length
      const stolen = results.reduce((n, r) => n + r.score.loot.length, 0)
      const best = read(BEST)
      const beat = target != null ? (total > target ? ' You beat ' + target + '.' : ' ' + target + ' still stands.') : ''
      call = `<p class="kicker gold">Endless run · over</p><h2>${total} points</h2>${squares()}<p class="lede">${cleared} wing${cleared === 1 ? '' : 's'} cleared, ${stolen} painting${stolen === 1 ? '' : 's'} lifted.${bestBefore == null || verdict() === 'best' ? '' : ' Your best is ' + (best?.score ?? total) + '.'}${beat}</p>${verdict() === 'best' ? bestLine('Your longest list of crimes yet: the old best was ' + bestBefore + '.') : ''}`
      controls =
        btn('share', 'Share your run', 'primary gold', 'share') +
        `<div class="row">${btn('card', 'Picture', '', 'image')}${btn('clip', 'Clip', '', 'film')}${btn('replay', 'Replay', '', 'replay')}</div>` +
        btn('newendless', 'New run', '', 'retry')
      note = 'Every endless run is a new string of wings. Share the link and friends get the same ones, with your score to beat.'
    } else if (phase === 'end' && !retry) {
      const total = totalScore()
      const stolen = results.reduce((n, r) => n + r.score.loot.length, 0)
      const hung = night.reduce((n, x) => n + x.paintings.length, 0)
      const escaped = results.filter((r) => r.score.escaped).length
      const beat = target != null ? (total > target ? ' You beat ' + target + '.' : ' ' + target + ' still stands.') : ''
      call = `<p class="kicker gold">${mode === 'daily' ? 'Tonight’s haul · ' + prettyDay(day) : 'Practice haul'}</p><h2>${total} points</h2>${squares()}<p class="lede">${stolen} of ${hung} paintings, ${escaped} of 3 wings escaped.${beat}</p>${verdict() === 'best' ? bestLine('Your best night yet.') : ''}${haul()}${nightLedger()}${mode === 'daily' ? board.line(day) + nextMachine('frame-job', day, { today }) : ''}`
      controls =
        btn('share', 'Share your haul', 'primary gold', 'share') +
        `<div class="row">${btn('card', 'Picture', '', 'image')}${btn('clip', 'Clip', '', 'film')}${btn('replay', 'Replay', '', 'replay')}</div>` +
        `<div class="row">${mode === 'daily' ? btn('practice', 'Practice', '', 'retry') : btn('newpractice', 'New museum', '', 'retry')}${their ? btn('ghost', 'Their run', '', 'eye') : ''}</div>`
      note =
        mode === 'daily'
          ? 'A new museum opens at midnight. Share a link and friends get the same building, your score to beat and your run to watch.'
          : 'Practice museums are never saved, but a shared link brings this one back for a friend, with your run.'
    } else {
      call = `<p class="kicker ${run.reason === 'escaped' ? 'gold' : 'bad'}">${retry ? 'Practice try · not scored' : wingLabel() + ' · ' + esc(w.name)}</p><h2>${why.title}</h2><p class="lede">${esc(niceTitle(why.detail))}</p>${ledger}${whoSaw()}`
      const haulLabel = 'See your haul'
      const nextLabel = endless()
        ? s.escaped
          ? 'Next wing'
          : 'See your run'
        : retry && results[index]
          ? results.length >= night.length
            ? haulLabel
            : 'Next wing'
          : last
            ? haulLabel
            : 'Next wing'
      controls =
        btn('next', nextLabel, 'primary', 'next') +
        `<div class="row">${btn('replay', 'Replay', '', 'replay')}${endless() ? '' : btn('retry', 'Try another route', '', 'retry')}</div>` +
        (retry && results[index] ? btn('back', 'Show my scored run', 'small') : '')
      note =
        (coarse ? 'Tap your footprints' : 'Hover over your footprints') +
        ' to see where everyone was. ' +
        (endless()
          ? 'Endless runs get one try per wing.'
          : retry
            ? 'Practice tries never change your score. Only your first run of each wing counts.'
            : 'Try another route to practise this wing. Only your first run counts.')
    }
  }
  // The buttons are made afresh each time; whoever is on one with the keyboard
  // stays on it, or moves to the main one if it has gone.
  const on = document.activeElement?.closest('#call, #controls') && document.activeElement.dataset.act
  $('#call').innerHTML = call
  $('#controls').innerHTML = controls
  if (on) ($(`#panel [data-act="${on}"]:not(:disabled)`) || $('#controls .primary'))?.focus({ preventScroll: true })
  $('#note').innerHTML = editing() && cursor && !hintOn() ? keyNote : note
}

// A new stage of the game starts from the top of the page: on a phone the last
// one may have been left scrolled down to its small print.
let stage = ''
function backToTop() {
  const now = index + (phase === 'result' || phase === 'end' ? phase : 'play')
  if (now !== stage && $('#stage').getBoundingClientRect().top < 0) window.scrollTo(0, 0)
  stage = now
}

function refresh() {
  backToTop()
  signBoard()
  renderBar()
  renderBoard()
  renderPanel()
  updateRibbon()
  canvas.classList.toggle('locked', !editing())
  $('#side').classList.toggle('over', phase === 'result' || phase === 'end')
  dirty = true
}

// Tonight's finished haul goes on the shared hi-score board (first try only).
let boardDay = null
function signBoard() {
  if (phase !== 'end' || mode !== 'daily' || retry || results.length !== night.length || boardDay === day) return
  boardDay = day
  const code = runsCode()
  if (code) board.finished(day, code)
}

function toast(text) {
  const t = $('#toast')
  t.textContent = text
  t.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (t.hidden = true), 2400)
}

const pressSound = soundButton($('nav [data-act=sound]'), { cue: () => sound('tick'), old: 'frame-job:sound' })

// ---------- sheets ----------

function open(html, buttons = btn('close', 'Got it', 'primary'), after = '') {
  $('#sheet-body').innerHTML = html + (buttons ? '<div class="row" style="margin-top:14px">' + buttons + '</div>' : '') + after
  if (!sheet.open) sheet.showModal()
  // Start at the top, not scrolled to the focused button.
  sheet.scrollTop = 0
}
function help() {
  write('frame-job:seen-help', true)
  const steps = STEPS(coarse)
  const Press = coarse ? 'Tap' : 'Click'
  const rules = `<p><b>Rob three wings a night.</b> Each wing has three galleries. Get from the entrance at the bottom to the green exit at the top, and lift paintings on the way.</p>
<p><b>Draw the route.</b> Drag from the thief, or ${press} where you want to go and the line finds its way there. ${Press} a painting to go by way of it. Red means the route hits a wall.</p>
<p><b>Put it right.</b> Drag a white point to move it${coarse ? '' : ' (right-click takes it out)'}, or on to the next one to lose it. Pull the line to bend it. Draw back over the end to rub it out. Once your line reaches the exit, a new stroke replaces the stretch it runs along.</p>
<p><b>Wait.</b> ${Press} a point to wait there 1, 2 or 3 seconds. ${Press} the thief to wait before setting off. While you’re still in the entrance doorway, nobody can see you.</p>
<p><b>Mind the beams.</b> Guards see only inside their flashlight beam, and walls, plinths and display walls block it. A guard who glimpses you shows <b>?</b>. Stay in the light and they turn to stare (<b>!</b>). Get out of the beam fast or you’re caught. Moonlight, picture lights and the exit’s glow never give you away.</p>
<p><b>Cameras.</b> From the second wing on, a camera may watch a gallery from the back wall. It sweeps on a timer and its view is dotted in blue. It can’t hear you, but it never blinks.</p>
<p><b>Locked doors.</b> Some walls have a second door, padlocked, nearer the way on. Its gold key lies on the floor of the gallery below: walk over it and the door opens for you. Guards can’t see through that door, open or shut.</p>
<p><b>Stay quiet.</b> Long straight lines build speed, and speed is loud (orange on your route). Nearby guards turn toward footsteps. Bends slow you down.</p>
<p><b>Read ahead.</b> ${coarse ? 'Run a finger' : 'Hover'} along your route to see where every guard will be when you get there. <b>Watch</b> plays their rounds.</p>
<p><b>Pauses.</b> The run pauses as you step into each new gallery. Redraw from there or keep going.</p>
<p><b>Lifting.</b> Walk up to a painting to lift it. It takes almost a second, standing still. The dots under a frame show its value.</p>
<p><b>Scoring.</b> Escape +150, each painting +100 to +300, plus 4 points for every second left of ${ROUND_LIMIT}. Get caught and the wing scores 0. Only your first run of each wing counts.</p>
<p><b>Who saw you.</b> After a run, press a name in the list, or your own footprints, to see where everyone was at that moment.</p>
<p><b>Stuck?</b> After two failed runs of a wing, its practice tries offer a hint: a safe way through the gallery you’re in.</p>
<p><b>Daily.</b> Everyone gets the same museum each night. Practice builds a random one.</p>
<p><b>Endless.</b> Wing after wing, one try each, until you’re caught. The guards get a little quicker every wing.</p>
<p><b>Sharing.</b> Your link carries your routes. A friend who opens it gets your score to beat, checked by replaying your run, and can watch how you did it.</p>
<p><b>Keys.</b> Arrows point at a spot, Space goes there or waits on a point, Shift with the arrows drags the line, Delete takes a point out. Enter goes, Backspace or Z undoes, Esc clears, W watches the guards. At a doorway, Space keeps going.</p>`
  open(howTo(steps, rules))
  playSteps($('#sheet-body'), steps)
}
function stats() {
  const past = history()
  const best = past.reduce((n, p) => Math.max(n, p.total), 0)
  const days = past.map((p) => p.day)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Nights</span></div><div><strong>${streak(days, today)}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best night</span></div></div>
${read(BEST) ? `<p>Best endless run: <b>${read(BEST).score}</b> points, ${read(BEST).wings} wing${read(BEST).wings === 1 ? '' : 's'} cleared.</p>` : ''}
${past.length ? '<div class="ledger">' + past.slice(0, 7).map((p) => `<div><span>${prettyDay(p.day)}</span><span>${p.total}</span></div>`).join('') + '</div>' : '<p>Finish a night to start your record.</p>'}`)
}

// The routes, packed for the link, but only if a replay of the packed routes
// earns the same score (an old save may hold routes from before the grid).
function runsCode() {
  if (endless()) return null
  try {
    const code = encodeRuns(night, results.map((r) => ({ knots: r.knots, adjustments: r.adjustments })))
    return verify(code)?.total === totalScore() ? code : null
  } catch {
    return null
  }
}

function haulText() {
  const base = location.origin + location.pathname
  const total = totalScore()
  const code = runsCode()
  const url = base + (mode === 'daily' ? '#night/' + day : '#' + mode + '/' + seedId) + '/' + total + (code ? '/' + code : '')
  const cleared = results.filter((r) => r.score.escaped).length
  return shareText({
    title: mode === 'daily' ? prettyDay(day) : endless() ? 'Endless · ' + cleared + ' wing' + (cleared === 1 ? '' : 's') : 'Practice',
    scores: results.map((r) => r.score),
    total,
    stolen: results.reduce((n, r) => n + r.score.loot.length, 0),
    hung: night.reduce((n, w) => n + w.paintings.length, 0),
    url,
  })
}

async function shareHaul() {
  const how = await share(haulText())
  if (how === 'copied') toast('Copied. Paste it to a friend.')
  else if (how === 'failed') toast('Could not copy. Your browser blocked it.')
}

// The night as a picture, or one wing as a moving clip, to save or share.
let media = { busy: false, urls: [], file: null }
function showMedia(title, blob, name, alt, after = '') {
  const url = URL.createObjectURL(blob)
  media.urls.push(url)
  media.file = new File([blob], name, { type: blob.type })
  const files = !!navigator.canShare?.({ files: [media.file] })
  open(
    `<h2 id="sheet-title" tabindex="-1" autofocus>${title}</h2><img class="card" src="${url}" alt="${esc(alt)}">`,
    (files ? btn('sharefile', 'Share', 'primary', 'share') : '') +
      `<a class="btn${files ? '' : ' primary'}" href="${url}" download="${name}">${icon('save')}Download</a>` +
      btn('close', 'Close'),
    after,
  )
}
const fileBase = () => 'frame-job-' + (mode === 'daily' ? day : mode + '-' + seedId)

// Wings that can be filmed: all three, or endless's latest.
const clipButtons = (but = -1) =>
  night.map((w, i) => (results[i] && i !== but && i >= night.length - 3 ? btn('clip' + i, 'Wing ' + (i + 1), 'small', 'film') : '')).join('')

async function showCard() {
  if (media.busy) return
  media.busy = true
  const total = totalScore()
  const from = endless() ? Math.max(0, night.length - 3) : 0
  const canvas = await drawCard({
    wings: night.slice(from).map((w, n) => ({ wing: w, run: results[from + n] ? filmed(from + n) : null, score: results[from + n]?.score })),
    heading: mode === 'daily' ? 'Night of ' + prettyDay(day) : endless() ? 'Endless run · ' + plural(results.filter((r) => r.score.escaped).length, 'wing') + ' cleared' : 'Practice museum',
    detail: results.reduce((n, r) => n + r.score.loot.length, 0) + ' of ' + night.reduce((n, w) => n + w.paintings.length, 0) + ' paintings',
    total,
  })
  dirty = true // the card borrowed the renderer
  const blob = await toBlob(canvas)
  media.busy = false
  if (!blob) return toast('Could not draw the picture.')
  showMedia(
    mode === 'daily' ? 'Tonight, framed' : 'Your run, framed',
    blob,
    fileBase() + '.png',
    'Three museum maps with the routes walked through them, and ' + total + ' points.',
    `<p class="clip-ask">Or make a moving clip of one wing:</p><div class="row">${clipButtons()}</div>`,
  )
}

// The wing that makes the best film: the highest score, or the longest chase.
const bestWing = () => results.reduce((b, r, i) => (r.score.points > results[b].score.points || (r.score.points === results[b].score.points && r.run.time > results[b].run.time) ? i : b), 0)

async function showClip(i) {
  const r = results[i]
  if (media.busy || !r) return
  media.busy = true
  const w = night[i]
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Filming wing ${i + 1}…</h2><p id="clip-progress">Drawing the frames: 0%</p>`, '')
  const blob = await makeClip({
    wing: w,
    run: filmed(i),
    score: r.score,
    title: 'WING ' + (i + 1) + ': ' + w.name.toUpperCase(),
    onProgress: (u) => {
      const el = $('#clip-progress')
      if (el) el.textContent = 'Drawing the frames: ' + Math.round(u * 100) + '%'
    },
  }).catch(() => null)
  dirty = true
  media.busy = false
  if (!sheet.open) return
  if (!blob) return open('<h2 id="sheet-title" tabindex="-1" autofocus>That didn’t work</h2><p>Your browser couldn’t make the clip.</p>')
  showMedia('Wing ' + (i + 1) + ', in motion', blob, fileBase() + '-wing' + (i + 1) + '.gif', 'The thief’s run through ' + w.name + ', sped up.', `<p class="clip-ask">Another wing, or all of them in one picture:</p><div class="row">${clipButtons(i)}${btn('card', 'Picture', 'small', 'image')}</div>`)
}

async function shareFile() {
  try {
    await navigator.share({ files: [media.file], text: haulText() })
  } catch (e) {
    if (e?.name !== 'AbortError') toast('Could not share. Try Download.')
  }
}
sheet.addEventListener('close', () => {
  media.urls.forEach((u) => URL.revokeObjectURL(u))
  media.urls = []
  media.file = null
})

// ---------- input ----------

function handle(act) {
  unlock()
  if (/^clip\d+$/.test(act)) return showClip(Number(act.slice(4)))
  if (/^seen\d+$/.test(act)) lookAt(Number(act.slice(4)))
  switch (act) {
    case 'go':
      return go(false)
    case 'full':
      return go(true)
    case 'undo':
      if (editing()) {
        holding = false
        editor.undo()
        reach = null
      }
      break
    case 'clear':
      if (editing()) {
        holding = false
        editor.clear()
        reach = null
      }
      break
    case 'watch':
      watch = !watch
      watchT = 0
      break
    case 'speed':
      if (anim) {
        anim.speed = anim.speed > 1.5 ? 1.2 : FAST
        // It stays the way you like it for the next gallery.
        if (phase === 'run') fast = anim.speed === FAST
      }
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
    case 'card':
      return showCard()
    case 'clip':
      return showClip(bestWing())
    case 'sharefile':
      return shareFile()
    case 'practice':
      return switchMode('practice')
    case 'daily':
      return switchMode('daily')
    case 'endless':
      return switchMode('endless')
    case 'newpractice':
    case 'newendless':
      location.hash = act.slice(3)
      return
    case 'ghost':
      return askTheirs()
    case 'ghostgo':
      sheet.close()
      return watchTheirs()
    case 'skip':
      if (phase === 'theirs') nextTheirs()
      return
    case 'stopghost':
      return stopTheirs()
    case 'hint':
      showHint()
      break
    case 'usehint':
      useHint()
      break
    case 'hidehint':
      shownHint = null
      break
    case 'help':
      return help()
    case 'stats':
      return stats()
    case 'close':
      return sheet.close()
    case 'sound':
      return pressSound()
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
  if (editing() && pointerId === null && e.button === 2) return rubOut(toTile(e))
  if (!editing() || pointerId !== null || e.button !== 0) return
  e.preventDefault()
  dropCursor()
  reach = null
  pointerId = e.pointerId
  canvas.setPointerCapture(pointerId)
  canvas.focus({ preventScroll: true })
  const p = toTile(e)
  editor.down(p)
  editor.move(p)
  updateScrub(p)
})
canvas.addEventListener('pointermove', (e) => {
  if (reviewing() && e.pointerType === 'mouse') return review(toTile(e))
  if (!editing()) return
  const p = toTile(e)
  if (pointerId === null) {
    if (e.pointerType === 'mouse') {
      dropCursor()
      updateScrub(p)
      const h = editor.hit(p)
      reach = editor.reach(p)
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
canvas.addEventListener('click', (e) => reviewing() && review(toTile(e)))
canvas.addEventListener('pointerleave', (e) => {
  if (reviewing() && e.pointerType === 'mouse') review(null)
  if (pointerId === null && e.pointerType === 'mouse') {
    scrub = null
    reach = null
    dirty = true
  }
})
canvas.addEventListener('contextmenu', (e) => editing() && e.preventDefault())

// Take the point at p out of the route.
function rubOut(p) {
  const h = editor.hit(p)
  const i = h.kind === 'knot' || h.kind === 'tip' ? h.i : h.kind === 'origin' && editor.hold ? 0 : -1
  if (i < 0) return
  const before = editor.knots
  editor.remove(i)
  sound('undo')
  changed(before)
}
function changed(before) {
  if (cursor) say(whatChanged(before, editor.knots, overlay()))
  renderPanel()
  dirty = true
}

// ---------- drawing with the keyboard ----------

// Arrows point at a spot, half a tile at a time; Space does there what a tap
// would; Shift with the arrows takes hold of the route there and drags it.
const ARROWS = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }
let sayLater = 0
function say(text) {
  clearTimeout(sayLater)
  sayLater = setTimeout(() => ($('#say').textContent = text), 120)
}
function dropCursor() {
  if (!cursor) return
  if (holding) editor?.cancel()
  holding = false
  cursor = scrub = null
  $('#say').textContent = ''
  dirty = true
}
function steer([dx, dy], drag) {
  if (pointerId !== null) return
  const first = !cursor
  if (first) {
    const from = editor.knots.at(-1) || editor.origin
    cursor = { x: Math.round(from.x * 2) / 2, y: Math.round(from.y * 2) / 2 }
    reach = null
    canvas.focus({ preventScroll: true })
  }
  if (drag && !holding) {
    editor.down(cursor)
    holding = true
  } else if (!drag) letGo()
  cursor = { x: Math.max(0.5, Math.min(COLS - 0.5, cursor.x + dx / 2)), y: Math.max(0.5, Math.min(ROWS - 0.5, cursor.y + dy / 2)) }
  if (holding) editor.move(cursor)
  else reach = editor.reach(cursor)
  updateScrub(cursor)
  const f = currentFrame()
  say(whatsAt(wing(), cursor, { guards: scrub ? ghosts(wing(), pauseState(), scrub.t) : f.guards, mask: f.mask, key: editor.key }) + (scrub ? ', on your route' : ''))
  if (first) renderPanel()
  updateRibbon()
  dirty = true
}
function letGo() {
  if (!holding) return
  holding = false
  const before = editor.drag?.before
  if (editor.up(cursor)) {
    sound('tick')
    changed(before)
  }
}
function pressCursor() {
  letGo()
  const before = editor.knots
  editor.down(cursor)
  editor.move(cursor)
  if (editor.up(cursor)) {
    sound('tick')
    changed(before)
  } else say('Your route already goes this way. Hold Shift and press an arrow to bend it.')
  reach = null
  updateScrub(cursor)
}
document.addEventListener('keyup', (e) => {
  if (e.key === 'Shift' && editing()) letGo()
})
window.addEventListener('blur', () => editing() && letGo())

let held = null // Enter or Space, pressed in the game and not let go of yet
document.addEventListener('keyup', (e) => {
  if (e.key === held) held = null
})
document.addEventListener('keydown', (e) => {
  if (sheet.open || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('dialog')) return
  const pressing = e.key === 'Enter' || e.key === ' '
  if (pressing && !e.repeat) held = editing() || anim ? e.key : null
  if (e.target.closest?.('a, button') && pressing) return
  // One press does one thing: held on to, it mustn't choose for you at the next
  // doorway, or scroll the result away.
  if (e.repeat && e.key === held) return e.preventDefault()
  const k = e.key.toLowerCase()
  if (editing()) {
    if (ARROWS[k]) steer(ARROWS[k], e.shiftKey)
    else if (k === ' ' && cursor) pressCursor()
    else if (k === 'delete' && cursor) rubOut(cursor)
    else if (k === 'enter' || (k === ' ' && phase === 'pause')) {
      letGo()
      handle('go')
    }
    else if (k === 'z' || k === 'backspace') handle('undo')
    else if (k === 'escape') handle('clear')
    else if (k === 'w') handle('watch')
    else return
  } else if (phase === 'theirs' && k === 'escape') handle('stopghost')
  else if (anim && k === ' ') handle('speed')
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
    // While nothing's going on but a glint on a frame, twelve pictures a second do.
    const glance = phase === 'plan' && !watch && !still ? glanceAt(clock) : null
    if (glance !== shownGlance) {
      shownGlance = glance
      dirty = true
    }
    if (dirty || anim || (now - lastIdle > 80 && animating(clock))) {
      draw()
      dirty = false
      lastIdle = now
    }
  } else if (dirty && !document.hidden) {
    // Behind a sheet the museum keeps still, but it's there.
    draw()
    dirty = false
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

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  if (takeWatch() && their) watchTheirs()
}
const board = makeBoard({ game: 'frame-job', onChange: () => phase === 'end' && renderPanel(), empty: 'Nobody has robbed tonight’s museum yet.' })

listenForNext()
window.addEventListener('hashchange', loadAndWatch)
window.addEventListener('resize', resize)
if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas)
$('#to-arcade').innerHTML = icon('arcade', 20)
$('nav [data-act=help]').innerHTML = icon('help', 20)
$('nav [data-act=stats]').innerHTML = icon('stats', 20)
resize()
loadAndWatch()
tick()
setInterval(tick, 1000)
requestAnimationFrame(loop)
// Arriving from the arcade, the screen powers on first; the welcome sheet
// would sit on top of that in the dialog layer, so it waits its turn.
const poweringOn = document.documentElement.classList.contains('crt-on') && !matchMedia('(prefers-reduced-motion: reduce)').matches
if (!read('frame-job:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}
