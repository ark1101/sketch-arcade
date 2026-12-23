import test from 'node:test'
import assert from 'node:assert/strict'
import { makeField, AW, AH } from '../src/field.js'
import { validStep } from '../src/colony.js'
import { simplify, encodeSteps, decodeSteps } from '../src/codec.js'
import { checkTrail, nudge, under, gapName, gapAt, bearing, foodName, REACH } from '../src/pen.js'

const f = makeField('2026-12-15')

test('a trail joins the nest to the food, whichever way it was drawn', () => {
  const nest = [f.nest.x, f.nest.y],
    food = [f.food.x, f.food.y]
  assert.deepEqual(checkTrail(f, 0, [nest, food]).path, [nest, food])
  assert.deepEqual(checkTrail(f, 0, [food, nest]).path, [nest, food])
  assert.deepEqual(checkTrail(f, 1, [nest, food]).path, [food, nest])
  assert.match(checkTrail(f, 0, []).error, /Draw the trail out/)
  assert.match(checkTrail(f, 0, [nest, [nest[0], nest[1] - REACH - 1]]).error, /reach the food/)
  assert.match(checkTrail(f, 1, [[120, 150], nest]).error, /start at the food/)
})

test('the keyboard’s pen moves in whole pixels and stays in the garden', () => {
  assert.deepEqual(nudge({ x: 50, y: 50 }, 'ArrowLeft'), { x: 46, y: 50 })
  assert.deepEqual(nudge({ x: 50, y: 50 }, 'ArrowDown', { fine: true }), { x: 50, y: 51 })
  assert.ok(nudge({ x: 50, y: 50 }, 'ArrowUp', { held: 20 }).y < 46)
  assert.deepEqual(nudge({ x: 1, y: 2 }, 'ArrowLeft'), { x: 0, y: 2 })
  assert.deepEqual(nudge({ x: AW, y: AH }, 'ArrowDown'), { x: AW, y: AH })
})

test('a trail drawn with the keys is saved and shared like any other', () => {
  // Start on the nest, a bend at a gap in each row, and finish on the food.
  const [a, b] = [f.gaps[4], f.gaps[1]]
  const pins = [[f.nest.x, f.nest.y], [a.x, a.y], [b.x, b.y], [f.food.x, f.food.y]]
  const path = checkTrail(f, 0, simplify(pins, 1.5)).path
  assert.equal(path.length, 4)
  assert.ok(validStep([[0, path]]))
  assert.deepEqual(decodeSteps(encodeSteps([[[0, path]]])), [[[0, path]]])
})

test('the garden in words', () => {
  assert.equal(under(f, f.nest.x, f.nest.y, false), 'the nest')
  assert.equal(under(f, f.food.x, f.food.y, false), foodName(f))
  assert.equal(foodName(f), 'the sugar cube')
  const g = f.gaps[0]
  assert.equal(gapAt(f, g.x, g.y), g)
  assert.equal(gapName(f, g), 'the left gap in the top row')
  assert.equal(gapName(f, f.gaps[5]), 'the right gap in the bottom row')
  assert.match(under(f, g.x, g.y, false), /^the left gap in the top row/)
  const o = f.rainPuddles[0]
  assert.match(under(f, o.x, o.y, true), /puddle/)
  assert.match(under(f, f.puddles[0].x, f.puddles[0].y, false), /puddle/)
  assert.equal(bearing(100, 100, { x: 100, y: 40 }), '60, straight up')
  assert.equal(bearing(100, 100, { x: 40, y: 160 }), '85, down and to the left')
  assert.equal(bearing(100, 100, { x: 160, y: 100 }), '60, to the right')
})
