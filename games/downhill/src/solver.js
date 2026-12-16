// A plain racer for tests and for checking each day's run. It plays live,
// through the same recorder as you: each tick it points at the next gate,
// looks a second ahead for anything it would hit or a gate it would miss,
// and turns away from trouble. It tucks on the straights and snowploughs
// when it's coming in too fast to make the turn.
import { newRun, step, recorder, scoreOf, headingToward, HEADINGS, DOWNHILL, NORMAL, TUCK, BRAKE } from './ski.js'

const AHEAD = 30
const TRIES = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]

const peek = (run) => ({ ...run, gates: run.gates.slice(), splits: run.splits.slice(), trail: [], events: [] })

// Holding heading h (and stance st) for a second: does it end in a fall or a
// missed gate?
function trouble(course, run, h, st) {
  const r = peek(run)
  r.want = h
  r.stance = st
  for (let k = 0; k < AHEAD && !r.done; k++) {
    step(course, r)
    if (r.crashes > run.crashes) return 2
    if (r.gates.some((g, i) => g === 'miss' && run.gates[i] == null)) return 1
  }
  return 0
}

export function makeBot(course) {
  return (run) => {
    const next = run.gates.findIndex((g) => g == null)
    const gt = next >= 0 ? course.gates[next] : null
    // Through the middle of the next gate, coming at it from a little above.
    const aim = gt ? [gt.x, gt.y + 4] : [run.x, course.finish + 12]
    const want = headingToward(aim[0] - run.x, aim[1] - run.y)
    let h = want,
      worst = 3
    for (const d of TRIES) {
      const c = want + d
      if (c < 0 || c >= HEADINGS.length) continue
      const t = trouble(course, run, c, NORMAL)
      if (t < worst) {
        worst = t
        h = c
      }
      if (!t) break
    }
    // Too fast to make it: plough. Lined up and clear: tuck.
    let st = NORMAL
    if (worst && trouble(course, run, h, BRAKE) < worst) st = BRAKE
    else if (!worst && Math.abs(h - DOWNHILL) <= 1 && (!gt || gt.y - run.y > 30) && !trouble(course, run, h, TUCK)) st = TUCK
    return { h, st }
  }
}

// Skis a whole course with the bot, as the page would.
export function solve(course) {
  const run = newRun(course)
  const bot = makeBot(course)
  const rec = recorder()
  while (!run.done) {
    const want = bot(run)
    step(course, run, rec.note(run.tick + 1, run, want.h, want.st))
  }
  return { log: rec.log, run, ...scoreOf(run) }
}
