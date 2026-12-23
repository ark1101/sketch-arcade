// Drawing a route: taps that find their way, strokes that mend themselves, and
// the ways of putting one right.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeNight } from '../src/level.js'
import { rng, dayShift } from '../src/rng.js'
import { clearOf, EXIT_Y, PLINTH, tileAt, COLS, ROWS } from '../src/grid.js'
import { buildPath, blockedAt, GRAB_RADIUS } from '../src/thief.js'
import { snap } from '../src/codec.js'
import { simulate, preview } from '../src/sim.js'
import { RouteEditor } from '../src/editor.js'
import { wayRound, mend, lengthOf, nudge } from '../src/mend.js'
import { whatsAt, whatChanged } from '../src/words.js'

const wings = Array.from({ length: 14 }, (_, i) => dayShift('2026-12-15', i)).flatMap((d) => makeNight(d))
const ok = (w, e) => blockedAt(w.grid, buildPath(e.origin, e.knots)) < 0
const tap = (e, p) => {
  e.down(p)
  e.move(p)
  return e.up(p)
}
const stroke = (e, pts) => {
  e.down(pts[0])
  for (let i = 1; i < pts.length; i++)
    for (let k = 1; k <= 8; k++) e.move({ x: pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * k) / 8, y: pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * k) / 8 })
  return e.up(pts.at(-1))
}
const exitOf = (w) => ({ x: w.exit.x, y: 0.5 })

test('there is a way from the door to anywhere with room to stand, and it can be walked', () => {
  const r = rng('ways')
  for (const w of wings)
    for (let n = 0; n < 25; n++) {
      const to = { x: snap(1 + r() * 13), y: snap(1.3 + r() * 16) }
      if (!clearOf(w.grid, to, 0.3)) continue
      const way = wayRound(w.grid, w.start, to)
      assert.ok(way, 'a way there')
      assert.deepEqual(way.at(-1), to)
      assert.ok(blockedAt(w.grid, buildPath(w.start, way)) < 0, 'clear of the walls')
    }
})

test('one tap on the exit gets out, and each painting tapped after that is lifted on the way', () => {
  for (const w of wings) {
    const e = new RouteEditor(w.start, [], w)
    assert.ok(tap(e, exitOf(w)))
    assert.ok(ok(w, e) && e.knots.at(-1).y < EXIT_Y)
    for (const p of w.paintings) if (e.hit(p).kind === 'none') tap(e, p)
    assert.ok(ok(w, e))
    const pv = preview(w, null, e.knots)
    assert.ok(pv.escaped, 'still gets out')
    for (const p of w.paintings)
      if (e.knots.some((k) => Math.hypot(k.x - p.x, k.y - p.y) < 0.01)) assert.ok(pv.grabs.some((g) => w.paintings[g.i] === p), p.title)
    // And it plays: the knots are ones a run can be made of.
    assert.ok(simulate(w, e.knots).reason)
    assert.ok(e.knots.every((k) => snap(k.x) === k.x && snap(k.y) === k.y))
  }
})

test('the picture on the wall counts as the painting', () => {
  let n = 0
  for (const w of wings)
    for (const p of w.paintings) {
      const e = new RouteEditor(w.start, [], w)
      const q = e.aim({ x: p.x + 0.2, y: p.y - 0.75 })
      if (w.paintings.some((o) => o !== p && Math.hypot(o.x - p.x, o.y - p.y) < 2)) continue
      n++
      assert.ok(Math.hypot(q.x - p.x, q.y - p.y) < GRAB_RADIUS, p.title)
    }
  assert.ok(n > 60)
})

test('a line that clips a plinth goes round it; one through a wall stays put', () => {
  let mended = 0
  for (const w of wings) {
    for (let j = 1; j < ROWS - 1; j++)
      for (let i = 2; i < COLS - 2; i++) {
        if (tileAt(w.grid, i, j) !== PLINTH) continue
        const a = { x: i - 0.5, y: j + 0.5 },
          b = { x: i + 1.5, y: j + 0.5 }
        if (!clearOf(w.grid, a, 0.3) || !clearOf(w.grid, b, 0.3)) continue
        const out = mend(w.grid, a, [{ ...b, wait: 2 }])
        if (blockedAt(w.grid, buildPath(a, out)) >= 0) continue
        mended++
        assert.equal(out.at(-1).wait, 2)
        assert.ok(lengthOf([a, ...out]) < 5)
      }
    // Straight up through the wall at the far side from the doorway.
    const door = w.doors[1]
    const x = door > 7 ? 1.5 : 13.5
    const a = { x, y: 13.5 },
      b = { x, y: 11.5 }
    if (w.lock?.row === 12 || Math.abs(door + 1 - x) < 5 || !clearOf(w.grid, a, 0.3) || !clearOf(w.grid, b, 0.3)) continue
    const through = [{ ...b, wait: 0 }]
    assert.deepEqual(mend(w.grid, a, through), through)
  }
  assert.ok(mended > 40, 'plenty of plinths: ' + mended)
})

test('a route that needs no mending is left exactly alone', () => {
  for (const w of wings) {
    const knots = wayRound(w.grid, w.start, exitOf(w)).map((k) => ({ ...k, wait: 0 }))
    assert.equal(mend(w.grid, w.start, knots), knots)
  }
})

test('hand-drawn lines that wobble into the furniture mostly mend', () => {
  const r = rng('wobble')
  let bad = 0,
    good = 0
  for (const w of wings)
    for (let n = 0; n < 6; n++) {
      const way = [w.start, ...wayRound(w.grid, w.start, exitOf(w))]
      const e = new RouteEditor(w.start, [], w)
      stroke(e, way.map((p, i) => (i && i < way.length - 1 ? { x: p.x + (r() - 0.5) * 0.7, y: p.y + (r() - 0.5) * 0.7 } : p)))
      ok(w, e) ? good++ : bad++
    }
  assert.ok(good / (good + bad) > 0.95, good + ' of ' + (good + bad))
})

test('going back over the line from its tip rubs it out', () => {
  const e = new RouteEditor({ x: 2, y: 17 }, [
    { x: 2, y: 14 },
    { x: 8, y: 14 },
    { x: 8, y: 17 },
  ])
  stroke(e, [{ x: 8, y: 17 }, { x: 8, y: 14 }, { x: 5, y: 14 }])
  assert.equal(e.knots.length, 2)
  assert.ok(Math.abs(e.knots[1].x - 5) < 0.2 && Math.abs(e.knots[1].y - 14) < 0.2)
  // Back a little, then off another way, all in one stroke.
  stroke(e, [{ x: 5, y: 14 }, { x: 4, y: 14 }, { x: 4, y: 16 }])
  assert.ok(Math.abs(e.knots.at(-1).x - 4) < 0.2 && Math.abs(e.knots.at(-1).y - 16) < 0.2)
  e.undo()
  assert.equal(e.knots.length, 2)
})

test('drawing on from the tip still draws on', () => {
  const e = new RouteEditor({ x: 2, y: 17 }, [{ x: 2, y: 14 }])
  stroke(e, [{ x: 2, y: 14 }, { x: 6, y: 13 }])
  assert.equal(e.knots.length, 2)
  assert.deepEqual([e.knots[1].x, e.knots[1].y], [6, 13])
})

test('a point dropped on the next one is gone, with one undo to bring it back', () => {
  const e = new RouteEditor({ x: 2, y: 17 }, [
    { x: 2, y: 14 },
    { x: 5, y: 14 },
    { x: 8, y: 14 },
  ])
  stroke(e, [{ x: 5, y: 14 }, { x: 7.9, y: 14 }])
  assert.deepEqual(e.knots.map((k) => k.x), [2, 8])
  e.undo()
  assert.deepEqual(e.knots.map((k) => k.x), [2, 5, 8])
})

test('a stroke across a finished route replaces the stretch it runs along, either way round', () => {
  const w = wings[0]
  const whole = [
    { x: 3, y: 17 },
    { x: 3, y: 9 },
    { x: 3, y: 0.5 },
  ]
  // Open floor, so only the drawing is being tried.
  const open = { ...w, grid: new Array(COLS * ROWS).fill(0), paintings: [], lock: null }
  for (const line of [[{ x: 5, y: 14 }, { x: 7, y: 11 }, { x: 5, y: 5 }], [{ x: 5, y: 5 }, { x: 7, y: 11 }, { x: 5, y: 14 }]]) {
    const e = new RouteEditor({ x: 3, y: 18.5 }, whole, open)
    stroke(e, line)
    const ys = e.knots.map((k) => k.y)
    assert.deepEqual(ys, [...ys].sort((a, b) => b - a), 'up the building, never back')
    assert.ok(!e.knots.some((k) => k.x === 3 && k.y === 9), 'the old bend is gone')
    assert.ok(e.knots.some((k) => k.x > 6.5))
    assert.equal(e.knots.at(-1).y, 0.5)
  }
})

test('a finger run along the line changes nothing; pulled away, it bends it', () => {
  const knots = [
    { x: 2, y: 14 },
    { x: 8, y: 14 },
  ]
  const e = new RouteEditor({ x: 2, y: 17 }, knots)
  assert.equal(stroke(e, [{ x: 3.5, y: 14 }, { x: 7, y: 14.2 }]), false)
  assert.equal(e.knots.length, 2)
  assert.ok(stroke(e, [{ x: 5, y: 14 }, { x: 5, y: 15 }]))
  assert.deepEqual(e.knots.map((k) => [k.x, k.y]), [[2, 14], [5, 15], [8, 14]])
})

test('taps on points and the thief still set waits', () => {
  const e = new RouteEditor({ x: 2, y: 17 }, [{ x: 2, y: 14 }], wings[0])
  tap(e, { x: 2, y: 14 })
  assert.equal(e.knots[0].wait, 1)
  tap(e, { x: 2, y: 17 })
  assert.equal(e.hold, 1)
  for (let i = 0; i < 3; i++) tap(e, { x: 2, y: 14 })
  assert.equal(e.knots.at(-1).wait, 0)
})

test('the preview shows what a tap then does', () => {
  for (const w of wings.slice(0, 12)) {
    const e = new RouteEditor(w.start, [], w)
    tap(e, exitOf(w))
    const p = nudge(w.grid, { x: 7.5, y: 8 })
    const line = e.reach(p)
    if (!line) continue
    tap(e, p)
    for (const q of line.slice(1, -1)) assert.ok(e.knots.some((k) => k.x === q.x && k.y === q.y))
  }
})

test('the map can be told in words', () => {
  const w = wings[0]
  const p = w.paintings[0]
  assert.match(whatsAt(w, p), new RegExp(p.value + ' points'))
  assert.equal(whatsAt(w, p, { mask: 1 }).includes('points'), false)
  assert.equal(whatsAt(w, { x: w.exit.x, y: 0.5 }), 'The exit')
  assert.equal(whatsAt(w, { x: w.doors[1] + 1, y: 12.5 }), 'A doorway')
  assert.equal(whatsAt(w, { x: 0.5, y: 9 }), 'Wall')
  const a = { x: 1, y: 1, wait: 0 }
  assert.match(whatChanged([a], [{ ...a, wait: 2 }]), /Wait there 2 seconds/)
  assert.match(whatChanged([a, a], [a]), /removed/)
  assert.match(whatChanged([a], []), /cleared/)
})
