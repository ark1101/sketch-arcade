import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCourse, FINISH } from '../src/course.js'
import { newRun, step, play, hundredths, headingToward, scoreOf, recorder, DOWNHILL, NORMAL, TUCK, BRAKE } from '../src/ski.js'
import { forerunner, clockDown, gapTo, whereItWent, gains, ahead, brushed, quicker } from '../src/pace.js'
import { hold, ask } from '../src/steer.js'
import { makeBot } from '../src/solver.js'

const DAY = '2026-12-22'
const course = makeCourse(DAY)
// A racer who skis like the forerunner but does something daft part way.
function clumsy(daft) {
  const run = newRun(course),
    rec = recorder(),
    bot = makeBot(course)
  while (!run.done) {
    const want = (!run.down && daft(run)) || bot(run)
    step(course, run, rec.note(run.tick + 1, run, want.h, want.st))
  }
  return { log: rec.log, run, ...scoreOf(run) }
}
const intoATree = clumsy((r) => {
  const t = course.trees.find((t) => t.y > r.y + 6 && t.y > 120)
  return r.y > 110 && !r.crashes && t ? { h: headingToward(t.x - r.x, t.y - r.y), st: NORMAL } : null
})
const rider = clumsy((r) => (r.y > 60 && r.y < 90 ? { h: null, st: BRAKE } : null))

test('the forerunner opens every course the same way, and cleanly', () => {
  const a = forerunner(course)
  assert.equal(forerunner(course), a, 'skied once')
  assert.equal(forerunner(makeCourse(DAY)).score, a.score)
  assert.equal(a.misses + a.crashes, 0)
})

test('the clock down the hill agrees with the splits and the finish', () => {
  const { run } = forerunner(course)
  const at = clockDown(run)
  course.splits.forEach((y, i) => assert.ok(Math.abs(at[y] - run.splits[i]) < 1e-9, 'split ' + (i + 1)))
  assert.ok(Math.abs(at[FINISH] - run.finish) < 1e-9)
  for (let y = 26; y <= FINISH; y++) assert.ok(at[y] >= at[y - 1], 'time runs on at ' + y)
})

test('the gap is nothing against yourself, and the whole difference at the line', () => {
  const them = forerunner(course)
  const clock = clockDown(them.run)
  assert.equal(gapTo(clock, newRun(course)), null, 'not started')
  assert.equal(gapTo(clock, play(course, them.log, 200).run), 0)
  assert.ok(Math.abs(gapTo(clock, rider.run) - (rider.time - them.time)) <= 1)
})

test('where the time went adds up, and blames the right thing', () => {
  const them = forerunner(course)
  for (const [mine, why, least] of [[intoATree, 'fall', 150], [rider, 'brake', 50]]) {
    const { lost } = whereItWent(course, mine.log, them.run)
    const sum = Object.values(lost).reduce((a, b) => a + b, 0)
    assert.ok(Math.abs(sum - (mine.time - them.time)) <= 4, why + ': ' + sum + ' of ' + (mine.time - them.time))
    assert.ok(lost[why] >= least, why + ' cost ' + lost[why])
    assert.equal(lost[why === 'fall' ? 'brake' : 'fall'], 0)
  }
  const same = whereItWent(course, them.log, them.run)
  for (const [k, v] of Object.entries(same.lost)) assert.ok(Math.abs(v) <= 1, k + ' ' + v)
  assert.ok(same.tucked > 0)
})

test('the line shows slow where you fell, and nothing against yourself', () => {
  const them = forerunner(course).run
  assert.ok(gains(them, them).every((g) => g === 0))
  const marks = gains(intoATree.run, them)
  assert.equal(marks.length, intoATree.run.trail.length)
  intoATree.run.trail.forEach((p, i) => p[4] === 2 && assert.equal(marks[i], 1))
})

test('looking ahead sees the fall and leaves the run alone', () => {
  const run = newRun(course)
  const tree = course.trees[0]
  Object.assign(run, { x: tree.x, y: tree.y - 14, s: 1.5, want: DOWNHILL })
  const before = JSON.stringify(run)
  const { path, fall } = ahead(course, run)
  assert.ok(fall && path.length > 2)
  assert.equal(JSON.stringify(run), before)
  // What it said is what happens.
  for (const [x, y] of path) {
    step(course, run)
    assert.deepEqual([run.x, run.y], [x, y])
  }
  step(course, run)
  assert.equal(run.crashes, 1)
  assert.deepEqual(ahead(course, run), { path: [], fall: null }, 'nothing to see while you’re down')
})

test('a gate is brushed near its poles', () => {
  const g = { x1: 100, x2: 124 }
  assert.ok(brushed(g, 101) && brushed(g, 122))
  assert.ok(!brushed(g, 112))
})

test('the best of two runs is the lower score, and never one that didn’t finish', () => {
  const a = { score: 1100 },
    b = { score: 1200 },
    out = { score: 9000, dnf: true }
  assert.equal(quicker(a, b), a)
  assert.equal(quicker(b, a), a)
  assert.equal(quicker(null, b), b)
  assert.equal(quicker(out, b), b)
  assert.equal(quicker(out, null), null)
  assert.equal(quicker(null, null), null)
})

test('a held pointer: there, past it, and back up the hill', () => {
  const run = { x: 100, y: 100 }
  let p = hold(null, [100, 140], run)
  assert.deepEqual(ask(p, run), { h: DOWNHILL, brake: false, far: false })
  assert.equal(ask(hold(null, [100, 200], run), run).far, true)
  // They get there: carry on, though the finger trembles.
  run.y = 139
  assert.equal(ask(p, run).h, null)
  run.y = 150
  p = hold(p, [103, 138], run)
  assert.equal(ask(p, run).h, null)
  // Move it properly, and it counts again.
  p = hold(p, [60, 190], run)
  assert.ok(ask(p, run).h < DOWNHILL)
  // Level with them is straight across; well behind is across and on the brakes.
  assert.deepEqual(ask(hold(null, [160, 149], run), run), { h: 16, brake: false, far: false })
  assert.deepEqual(ask(hold(null, [40, 100], run), run), { h: 0, brake: true, far: false })
})
