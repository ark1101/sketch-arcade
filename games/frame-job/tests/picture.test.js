// What's drawn has to agree with the rules: the light with what guards see, and
// the pictures with their titles.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeNight } from '../src/level.js'
import { dayShift } from '../src/rng.js'
import { solidAt, OUTSIDE_Y, PLINTH, FLOOR } from '../src/grid.js'
import { simulate } from '../src/sim.js'
import { buildPath, blockedAt } from '../src/thief.js'
import { SCENES, film } from '../src/help.js'
import { patrolAt, sight } from '../src/guards.js'
import { castBeam, skylights } from '../src/light.js'
import { paint, niceTitle, ART_W, ART_H } from '../src/art.js'
import { T, AW, AH } from '../src/pixel.js'

const days = (n, from) => Array.from({ length: n }, (_, i) => dayShift(from, i))

test('a beam lights the floor a guard can see, and no other', () => {
  let checked = 0,
    wrong = 0
  for (const day of days(3, '2026-12-22'))
    for (const w of makeNight(day))
      for (const def of w.guards)
        for (const t of [0, 3.7, 8.1]) {
          const g = { ...patrolAt(def.patrol, def.phase + t), mode: 'patrol' }
          const lit = new Set()
          castBeam(w.grid, g, def, (p) => lit.add(p))
          for (let y = 0; y < AH; y += 3)
            for (let x = 0; x < AW; x += 3) {
              const at = { x: (x + 0.5) / T, y: (y + 0.5) / T }
              const d = Math.hypot(at.x - g.x, at.y - g.y)
              // Bumping into a guard is another matter.
              if (solidAt(w.grid, at.x, at.y) || d < 0.7 || d > def.range + 1) continue
              if (at.y > OUTSIDE_Y) assert.ok(!lit.has(y * AW + x), 'nobody’s seen in the entrance')
              checked++
              if (sight(g, def, w.grid, at) > 0 !== lit.has(y * AW + x)) wrong++
            }
        }
  assert.ok(checked > 20000, 'plenty of floor: ' + checked)
  assert.ok(wrong / checked < 0.01, 'only the very edges may differ: ' + wrong + ' of ' + checked)
})

test('skylights fall on open floor', () => {
  for (const day of days(20, '2026-12-20'))
    for (const w of makeNight(day)) for (const m of skylights(w, () => 0.5)) assert.ok(!solidAt(w.grid, m.x / T, m.y / T), day)
})

test('every painting there is has a picture of its own, inside its frame', () => {
  const titles = new Map()
  for (const day of days(250, '2026-12-16')) for (const w of makeNight(day)) for (const p of w.paintings) titles.set(p.title, p)
  assert.ok(titles.size > 90, 'most of the titles turn up: ' + titles.size)
  for (const p of titles.values()) {
    const seen = new Set()
    const known = paint(p, (x, y, w, h, color) => {
      assert.match(color, /^#[0-9a-f]{6}$/, p.title)
      for (let j = Math.max(0, y); j < Math.min(ART_H, y + h); j++) for (let i = Math.max(0, x); i < Math.min(ART_W, x + w); i++) seen.add(j * ART_W + i)
    })
    assert.ok(known, p.title + ' has a picture')
    assert.equal(seen.size, ART_W * ART_H, p.title + ' covers its canvas')
  }
})

test('the how-to pictures show what the rules really do', () => {
  const [way, hide, lift, door] = SCENES.map(film)
  assert.equal(way.run.reason, 'escaped')
  assert.ok(hide.run.frames.every((f) => f.guards[0].sus === 0), 'the thief behind the plinth is never seen')
  // And it was the plinth that did it: with nothing in the way, they're seen.
  const open = { ...hide.wing, grid: hide.wing.grid.map((t) => (t === PLINTH ? FLOOR : t)) }
  assert.ok(simulate(open, hide.plan).frames.some((f) => f.guards[0].sus > 0))
  assert.ok(lift.run.taken[0])
  assert.ok(door.stop > 0 && door.run.frames.length > door.stop)
  for (const f of [way, hide, lift, door]) assert.ok(blockedAt(f.wing.grid, buildPath(f.wing.start, f.plan)) < 0)
  assert.ok(paint(way.wing.paintings[0], () => {}))
})

test('titles read properly', () => {
  assert.equal(niceTitle('Portrait of a Astronomer'), 'Portrait of an Astronomer')
  assert.equal(niceTitle('Portrait of a Fencer'), 'Portrait of a Fencer')
})
