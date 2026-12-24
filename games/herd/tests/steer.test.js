import test from 'node:test'
import assert from 'node:assert/strict'
import { AW, AH } from '../src/field.js'
import { BARK_COOL } from '../src/flock.js'
import { aim, barkNow, barkSoon, EARLY } from '../src/steer.js'

test('a mouse points exactly where it is, a finger a little above', () => {
  assert.deepEqual(aim(100, 150), [100, 150])
  assert.deepEqual(aim(100, 150, 26), [100, 124])
  assert.deepEqual(aim(-5, 400), [0, AH], 'off the field, the nearest edge')
})

test('a finger can still reach every row of the field, in order', () => {
  let last = -1
  for (let y = 0; y <= AH; y += 0.25) {
    const [, to] = aim(AW / 2, y, 26)
    assert.ok(to >= last, 'moving down never sends her up')
    assert.ok(to - last < 1.5, 'and she never jumps')
    last = to
  }
  assert.equal(aim(50, 0, 26)[1], 0)
  assert.equal(aim(50, AH, 26)[1], AH)
})

test('a bark asked for a moment early waits; much too early is dropped', () => {
  assert.ok(barkNow(0) && !barkNow(1))
  assert.ok(barkSoon(0) && barkSoon(EARLY))
  assert.ok(!barkSoon(EARLY + 1) && !barkSoon(BARK_COOL))
})
