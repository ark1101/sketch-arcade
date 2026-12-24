// The how-to-play in four moving pictures. They're real: a little wing of our
// own, runs played through it by the game's own rules, drawn by its own hand.
import { COLS, ROWS, WALL_ROWS, FLOOR, WALL, PLINTH } from './grid.js'
import { compilePatrol } from './guards.js'
import { simulate, preview } from './sim.js'
import { buildPath } from './thief.js'
import { drawScene } from './render.js'
import { AW, AH, T, INK, makeCanvas, ctx2d, R } from './pixel.js'

const W = 96,
  H = 60
const DOORS = [9, 10, 4, 11]
const grid = Array.from({ length: COLS * ROWS }, (_, n) => {
  const i = n % COLS,
    j = Math.floor(n / COLS)
  const k = WALL_ROWS.indexOf(j)
  if (i === 0 || i === COLS - 1) return WALL
  if (k >= 0) return i === DOORS[k] || i === DOORS[k] + 1 ? FLOOR : WALL
  return FLOOR
})
for (const [i, j] of [[3, 14], [11, 15], [9, 9], [6, 3]]) grid[j * COLS + i] = PLINTH

export const demo = {
  seed: 'how-to-play',
  index: 0,
  level: 0,
  name: 'North Wing',
  grid,
  doors: DOORS,
  start: { x: 10, y: 18.6 },
  exit: { x: 12, y: 0.5 },
  rooms: [
    { name: 'Clock Room', top: 13, key: 'plinths', flip: false },
    { name: 'Portrait Hall', top: 7, key: 'plinths', flip: false },
    { name: 'Print Room', top: 1, key: 'plinths', flip: false },
  ],
  guards: [],
  paintings: [{ title: 'Comet at Dusk', value: 300, i: 3, j: 6, face: 'down', x: 3.5, y: 7.5, room: 1 }],
}
const guard = {
  id: 0,
  name: 'Rosa',
  skin: '#e8b894',
  room: 0,
  patrol: compilePatrol([{ x: 1.7, y: 14.6, look: 0, dwell: 2.4 }, { x: 1.7, y: 14.6, look: -Math.PI / 2, dwell: 2 }], 1),
  phase: 0.4,
  range: 3.4,
  half: 0.42,
}

// Each picture is a run from somewhere in the wing: `at` is the corner of the
// map it shows, `plan` the route as drawn, `then` what's redrawn at the doorway.
export const SCENES = [
  { at: [8.7, 0], start: { x: 9.7, y: 3.2 }, plan: [{ x: 10.2, y: 1.7 }, { x: 12, y: 1.9 }, { x: 12, y: 0.4 }] },
  { at: [0.6, 13], start: { x: 6.3, y: 14.7 }, plan: [{ x: 4.6, y: 14.65, wait: 2 }, { x: 4.7, y: 16.2 }, { x: 2.4, y: 16.4 }], guards: [guard] },
  { at: [0.6, 6], start: { x: 6, y: 9 }, plan: [{ x: 3.5, y: 7.55 }, { x: 1.6, y: 9 }] },
  { at: [8, 10.2], start: { x: 11, y: 13.6 }, plan: [{ x: 11, y: 10.5 }], then: [{ x: 11, y: 11.4 }, { x: 9.2, y: 11.3 }, { x: 8.7, y: 10.4 }] },
]
const still = (k) => ({ x: k.x, y: k.y, wait: k.wait || 0 })
export function film(s) {
  const wing = { ...demo, start: s.start, guards: s.guards || [] }
  const plan = s.plan.map(still),
    then = s.then?.map(still)
  const first = simulate(wing, plan, { interactive: !!then })
  const run = then ? simulate(wing, plan, { interactive: true, adjustments: [then] }) : first
  return { wing, plan, then, run, stop: then ? first.frames.length - 1 : -1, state: first.state }
}
const films = new Map()
function filmOf(n) {
  if (!films.has(n)) films.set(n, film(SCENES[n]))
  return films.get(n)
}

let stage = null
// A hand (or an arrow) at the tip of the line being drawn.
function pointer(g, x, y, touch) {
  if (touch) {
    for (const [dx, dy, w, h, c] of [[-2, -1, 5, 12, INK], [-3, 0, 7, 11, INK], [-1, 0, 3, 11, '#ffd9b8'], [-2, 1, 5, 10, '#ffd9b8'], [-1, 1, 3, 2, '#fff6ee'], [2, 2, 1, 9, '#d9a27c']]) R(g, x + dx, y + dy, w, h, c)
    return
  }
  for (let k = 0; k < 9; k++) R(g, x - 1, y - 1 + k, Math.min(k, 7) + 3, 2, INK)
  for (let k = 0; k < 8; k++) R(g, x, y + k, Math.min(k, 6) + 1, 1, '#ffffff')
}

// The part of a path drawn by now, as the overlay the game itself would show.
function plan(wing, state, knots, origin, u) {
  const pv = preview(wing, state, knots)
  const n = Math.max(2, Math.ceil(pv.samples.length * u))
  // Knots appear as the line gets to them.
  const path = buildPath(origin, knots)
  const tip = pv.samples[Math.min(n, pv.samples.length) - 1]
  const reached = u >= 1 ? knots : knots.filter((k) => pv.samples.slice(0, n).some((p) => Math.hypot(p.x - k.x, p.y - k.y) < 0.35))
  return { tip, plan: { path, blocked: -1, samples: pv.samples.slice(0, n), grabs: u >= 1 ? pv.grabs : [], knots: reached, origin, hold: 0, escaped: true, t0: pv.t0 } }
}

const DRAW = 1.3, // seconds to draw the line
  LOOK = 0.5 // and to look at it
function show(g, n, t, touch) {
  const { wing, plan: knots, then, run, stop, state } = filmOf(n)
  const frames = run.frames
  const secs = (k) => k / 60
  const paused = then ? DRAW + LOOK : 0
  const length = DRAW + LOOK + secs(frames.length) + paused + 0.9
  t %= length
  stage ??= ctx2d(makeCanvas(AW, AH))
  let i = 0,
    over = null
  let clock = t - DRAW - LOOK
  if (clock < 0) over = plan(wing, null, knots, wing.start, Math.min(1, t / DRAW))
  else {
    i = Math.floor(clock * 60)
    if (stop >= 0 && i > stop) {
      const held = clock - secs(stop)
      if (held < paused) {
        i = stop
        over = plan(wing, state, then, state.thief, Math.min(1, held / DRAW))
      } else i -= Math.floor(paused * 60)
    }
    i = Math.min(i, frames.length - 1)
  }
  const f = frames[i]
  const drawing = over && (clock < 0 ? t < DRAW : clock - secs(stop) < DRAW)
  // While the line is drawn the thief stands still.
  drawScene(stage, {
    wing,
    frame: over ? { ...f, thief: { ...f.thief, moving: false } } : f,
    prev: over ? f : frames[Math.max(0, i - 3)],
    time: f.t,
    now: null,
    running: !over,
    plan: over ? over.plan : { ...plan(wing, null, knots, wing.start, 1).plan, ...(then && i >= stop ? { samples: [], knots: [], grabs: [] } : {}) },
    pops: run.events.filter((e) => e.type === 'grab' && e.t <= f.t && f.t - e.t < 1.2).map((e) => ({ x: e.x, y: e.y + 0.6, text: '+' + wing.paintings[e.i].value, age: (f.t - e.t) / 1.2 })),
  })
  const [x0, y0] = SCENES[n].at.map((v) => Math.round(v * T))
  g.drawImage(stage.canvas, x0, y0, W, H, 0, 0, W, H)
  if (drawing) pointer(g, Math.round(over.tip.x * T) - x0, Math.round(over.tip.y * T) - y0, touch)
}

export const STEPS = (touch) =>
  [
    '<b>Drag from the thief</b> to draw a way through to the green exit.',
    `Keep out of the <b>beams</b>. Hide behind things, and ${touch ? 'tap' : 'click'} a point to <b>wait</b> there.`,
    'Walk up to a <b>painting</b> to lift it. The more dots, the more it’s worth.',
    'The run <b>stops at each doorway</b>. Draw a new line from there, or carry on.',
  ].map((text, n) => ({ text, still: [1.25, 4.2, 1.7, 1.75][n], draw: (g, t) => show(g, n, t, touch) }))
