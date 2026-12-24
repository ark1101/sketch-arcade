import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextMachine, roundOn, howTo, playSteps } from '../lib/parts.js'
import { DAILIES, dueOn } from '../lib/today.js'

const DAY = '2026-12-22'

function box(entries = {}) {
  const data = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]))
  return {
    get length() {
      return data.size
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
  }
}

const herd = { log: [], tick: 900, done: true, score: 700, penned: 12, seconds: 60 }

test('the results point at the next machine that hasn’t been played', () => {
  const store = box({ ['herd:1:' + DAY]: herd })
  const html = nextMachine('snowplow', DAY, { store })
  assert.match(html, /data-next="downhill"/) // Herd's next along, but it's done
  assert.match(html, /Downhill/)
  assert.match(html, /1 of 9 played today/)
  assert.deepEqual(roundOn(DAY, store), { of: DAILIES.filter((d) => dueOn(d, DAY)).length, done: 1 })
})

test('a day that’s gone has no round to finish', () => {
  assert.equal(nextMachine('herd', '2026-12-20', { today: DAY, store: box() }), '')
})

test('how to play is a picture and a line a step, with the rules folded under', () => {
  const html = howTo([{ text: 'Hold to <b>run</b>' }, { text: 'Bark' }], '<p>Long.</p>')
  assert.equal(html.match(/<canvas data-step/g).length, 2)
  assert.match(html, /Hold to <b>run<\/b>/)
  assert.match(html, /<details class="how-more"><summary>All the rules<\/summary><p>Long\.<\/p><\/details>/)
  assert.match(html, /id="sheet-title" tabindex="-1" autofocus/) // the sheet's name, and where focus lands
})

test('someone who’d rather nothing moved gets one still from each picture', () => {
  const at = []
  const g = { setTransform() {}, clearRect() {}, save() {}, restore() {} }
  const root = { querySelectorAll: () => [0, 1].map((step) => ({ dataset: { step }, getContext: () => g })) }
  playSteps(root, [{ draw: (_, t) => at.push(t), still: 1.5 }, { draw: (_, t) => at.push(t) }], true)
  assert.deepEqual(at, [1.5, 0])
})
