import test from 'node:test'
import assert from 'node:assert/strict'
import { STEPS, along } from '../src/steps.js'

test('how to play is four pictures with a line each', () => {
  assert.equal(STEPS.length, 4)
  for (const s of STEPS) assert.ok(s.text.length < 90 && typeof s.draw === 'function' && s.still >= 0)
})

test('ants walk along a path, corners and all, and stop at the end', () => {
  const p = [[0, 0], [10, 0], [10, 10]]
  assert.deepEqual(along(p, 5), { x: 5, y: 0, hx: 1, hy: 0 })
  assert.deepEqual(along(p, 14), { x: 10, y: 4, hx: 0, hy: 1 })
  assert.deepEqual(along(p, 99), { x: 10, y: 10, hx: 0, hy: 1 })
})
