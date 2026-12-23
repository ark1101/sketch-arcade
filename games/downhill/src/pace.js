// How a run measures up: someone to compare it with, the clock at every height
// of the hill, where the time went and why, and a moment's look ahead. All of it
// only reads a run, or skis a copy of one, so none of it can change a race.
import { step, stepLog, newRun, hundredths, BRAKE, TUCK, MISS } from './ski.js'
import { AH, FINISH, surfaceAt } from './course.js'
import { solve } from './solver.js'

// The forerunner: the racer who opens the course before the race. It's the bot
// the tests ski with, so everyone has the same time to chase on a day's course.
const opened = new WeakMap()
export function forerunner(course) {
  if (!opened.has(course)) opened.set(course, solve(course))
  return opened.get(course)
}

// The ticks a run had taken when it first got down to each height, by y. Heights
// it never reached are left out.
export function clockDown(run) {
  const at = []
  let y0 = run.trail.length ? Math.min(run.trail[0][1], 24) : 24,
    t0 = 0,
    next = Math.ceil(y0)
  at[Math.floor(y0)] = 0
  run.trail.forEach(([, y], k) => {
    for (; next <= y && next < AH; next++) at[next] = t0 + (y > y0 ? (next - y0) / (y - y0) : 0)
    y0 = y
    t0 = k + 1
  })
  return at
}
const between = (at, y) => {
  const lo = Math.floor(y),
    a = at[lo] ?? 0,
    b = at[lo + 1] ?? a
  return a + (b - a) * (y - lo)
}

// How far ahead of another run (under 0) or behind it (over 0) you are where you
// stand, in hundredths. Null before the start and once they never got this far.
export function gapTo(clock, run) {
  if (!run.tick || !clock) return null
  const y = Math.min(run.y, FINISH)
  if (clock[Math.floor(y)] == null) return null
  return hundredths((run.finish ?? run.tick) - between(clock, y))
}

// What the gates missed above a height add to a run's time, in hundredths. A gap
// that left this out would call you ahead for skiing straight past a gate.
export const penalties = (course, run, y) => course.gates.reduce((n, gt, i) => n + (gt.y <= y && run.gates[i] === 'miss' ? MISS : 0), 0)

// Where the time went against another run on the same course: every tick you
// took, less what they took over the same bit of hill, put down to what you were
// doing. A fall, a skid or a plough goes on costing until you're back up to
// speed. The parts add up to the whole difference. In hundredths, over 0 is lost.
const CARRY = 45 // ticks a slip can be blamed for what follows
export function whereItWent(course, log, them) {
  const clock = clockDown(them)
  const r = newRun(course)
  const lost = { fall: 0, brake: 0, skid: 0, powder: 0, line: 0 }
  let i = 0,
    tucked = 0,
    owed = null
  while (!r.done) {
    const { y, s, crashes } = r
    ;[i] = stepLog(course, r, log, i)
    const flag = r.trail[r.trail.length - 1][4]
    let why = null
    if (r.crashes > crashes || flag === 2) why = 'fall'
    else if (flag !== 3) {
      if (r.stance === BRAKE) why = 'brake'
      else if (flag === 1) why = 'skid'
      else if (surfaceAt(course, r.x, r.y) === 'powder') why = 'powder'
    }
    if (why) owed = { why: owed?.why === 'fall' ? 'fall' : why, speed: Math.max(s, owed?.speed ?? 0), until: r.tick + CARRY }
    else if (owed && (r.s >= owed.speed || r.tick > owed.until)) owed = null
    if (r.stance === TUCK && flag !== 2) tucked++
    const took = r.finish == null ? 1 : r.finish - (r.tick - 1)
    lost[owed?.why ?? 'line'] += took - (between(clock, Math.min(r.y, FINISH)) - between(clock, y))
  }
  for (const k in lost) lost[k] = hundredths(lost[k])
  return { lost, tucked: hundredths(tucked) }
}

// For every tick of a run: 1 where it was losing time on another, -1 where it was
// gaining, 0 where there's nothing in it.
export function gains(run, them) {
  const mine = clockDown(run),
    theirs = clockDown(them)
  const by = (at, y) => between(at, Math.min(FINISH, y + 7)) - between(at, Math.max(24, y - 7))
  return run.trail.map(([, y, , , flag]) => {
    if (flag === 2) return 1
    const d = by(mine, Math.min(y, FINISH)) - by(theirs, Math.min(y, FINISH))
    return d > 1.2 ? 1 : d < -0.6 ? -1 : 0
  })
}

// Where the skis will take you over the next few ticks if you change nothing:
// { path: [[x, y], …], fall: [x, y] or null }.
export function ahead(course, run, ticks = 14) {
  const path = []
  if (run.done || run.down) return { path, fall: null }
  const r = { ...run, gates: run.gates.slice(), splits: run.splits.slice(), trail: [], events: [] }
  for (let k = 0; k < ticks && !r.done; k++) {
    step(course, r)
    if (r.down) {
      const hit = r.events[r.events.length - 1]
      return { path, fall: [hit.x, hit.y] }
    }
    path.push([r.x, r.y])
  }
  return { path, fall: null }
}

// Through the gate, but only just: near enough to a pole to knock it.
export const brushed = (gate, x) => Math.min(x - gate.x1, gate.x2 - x) < 3.5

// The better of two results on a course (either may be null). Lower wins.
export const quicker = (a, b) => (!a || a.dnf ? (b && !b.dnf ? b : null) : !b || b.dnf || a.score <= b.score ? a : b)

// One thing to do differently, from what cost the most. HTML.
export function advice(res, went) {
  const [worst, cost] = Object.entries(went?.lost || {}).reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0])
  const s = (h) => '<b>' + (h / 100).toFixed(1) + ' s</b>'
  if (res.dnf) return 'The clock stops after a minute and a half. Point down the hill and keep moving: even a slow run beats none.'
  if (res.misses) return `Every missed gate adds <b>10 s</b>. You went wide of gate ${res.run.gates.indexOf('miss') + 1}: start that turn sooner, or brake first.`
  if (cost < 10) return 'There’s hardly anything left in this one. Tuck a little earlier out of each turn.'
  if (worst === 'fall') return `Going down cost about ${s(cost)}. When the dots ahead turn red, turn away or brake.`
  if (worst === 'brake') return `Braking cost about ${s(cost)}. An early, gentle turn holds more speed than the plough.`
  if (worst === 'skid') return `Skidding cost about ${s(cost)}. Turn sooner and by less, so the skis carve instead of sliding.`
  if (worst === 'powder') return `Deep powder cost about ${s(cost)}. Keep to the groomed snow, however short the cut looks.`
  if (went.tucked < 300) return `You were in a tuck for only ${s(went.tucked)}. Tuck whenever the way ahead is straight.`
  return `A shorter line would find about ${s(cost)}. Go close by the inside flag of each gate, already turning for the next.`
}
