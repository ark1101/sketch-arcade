// The hi-score server's function (supabase/functions/submit), run here with
// this checkout's own rules, a pretend database and nothing sent anywhere.
import { test, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import module from 'node:module'
import { localDay } from '../board.js'
import { makeNight } from '../../games/frame-job/src/level.js'
import { simulate, scoreRun } from '../../games/frame-job/src/sim.js'
import { buildPath, blockedAt } from '../../games/frame-job/src/thief.js'
import { encodeRuns, snap } from '../../games/frame-job/src/codec.js'
import { solveByRoom } from '../../games/frame-job/src/solver.js'
import { verify as checkFrameJob } from '../../games/frame-job/src/verify.js'
import { verify as checkFloodlight } from '../../games/floodlight/src/verify.js'
import { encodeRun } from '../../games/floodlight/src/code.js'

// Reading the function needs Node's own type stripping (22.13 and up).
const skip = module.stripTypeScriptTypes ? false : 'this Node can’t read TypeScript'

let rows
let attempts
let beforeUpdate // lets another request get in first
const ids = (() => {
  let n = 0
  return () => ++n
})()

// As much of the database client as the function uses.
function query(table) {
  const tests = []
  let act = 'select'
  let values = null
  let count = false
  let returning = false
  const run = () => {
    assert.equal(table, 'scores')
    if (act === 'insert') {
      if (rows.some((r) => r.game === values.game && r.day === values.day && (r.player === values.player || r.code === values.code))) return { error: { code: '23505' } }
      rows.push({ id: ids(), hidden: false, ...values })
      return { error: null }
    }
    if (act === 'update') beforeUpdate?.()
    const hit = rows.filter((r) => tests.every((t) => t(r)))
    if (act === 'update') {
      for (const r of hit) Object.assign(r, values)
      return { data: returning ? hit.map((r) => ({ id: r.id })) : null, error: null }
    }
    return count ? { count: hit.length } : { data: hit, error: null }
  }
  const q = {
    insert: (v) => ((act = 'insert'), (values = v), q),
    update: (v) => ((act = 'update'), (values = v), q),
    select: (_, opts) => (act === 'update' ? (returning = true) : (count = !!opts?.count), q),
    eq: (k, v) => (tests.push((r) => r[k] === v), q),
    lt: (k, v) => (tests.push((r) => r[k] < v), q),
    gt: (k, v) => (tests.push((r) => r[k] > v), q),
    maybeSingle: async () => ({ data: run().data[0] ?? null }),
    then: (yes, no) => Promise.resolve().then(run).then(yes, no),
  }
  return q
}

let serve
before(async () => {
  if (skip) return
  const root = new URL('../../', import.meta.url)
  globalThis.Deno = { env: { get: (k) => 'test ' + k }, serve: (f) => (serve = f) }
  globalThis.pretendClient = () => ({
    from: query,
    rpc: async (name, { p_key }) => (attempts.push(p_key), { data: attempts.filter((k) => k === p_key).length, error: null }),
  })
  const src = module
    .stripTypeScriptTypes(readFileSync(new URL('supabase/functions/submit/index.ts', root), 'utf8'))
    .replace(/import \{ createClient \} from '[^']+'/, 'const createClient = globalThis.pretendClient')
    .replace(/https:\/\/raw\.githubusercontent\.com\/ark1101\/sketch-arcade\/[0-9a-f]{40}\//g, root.href)
  await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'))
})
beforeEach(() => {
  rows = []
  attempts = []
  beforeUpdate = null
})

const today = localDay()
const player = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
async function post(body, headers = {}) {
  const r = await serve(new Request('http://board.test/', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }))
  return { status: r.status, ...(await r.json()) }
}
const run = (over = {}) => ({ game: 'herd', day: today, code: '2~', initials: 'ZOE', player: player(1), ...over })

test('a run is replayed, signed once and handed back if it’s sent again', { skip }, async () => {
  const first = await post(run())
  assert.equal(first.status, 200)
  assert.equal(first.rank, 1)
  assert.equal(rows[0].score, first.score)
  const again = await post(run({ initials: 'NEW' }))
  assert.deepEqual(again, { status: 200, score: first.score, initials: 'ZOE', rank: 1, already: true })
  assert.equal((await post(run({ player: player(2) }))).status, 409, 'nobody signs the exact same run')
  assert.equal(rows.length, 1)
})

test('what isn’t a run is turned down before any replay', { skip }, async () => {
  for (const [body, status] of [
    ['{', 400],
    ['null', 400],
    ['[]', 400],
    [run({ game: 'constructor' }), 400],
    [run({ day: '2026-01-01' }), 400],
    [run({ code: 'a b' }), 400],
    [run({ code: 'a'.repeat(8001) }), 400],
    [run({ code: 'a'.repeat(50000) }), 413],
    [run({ initials: 'zoe' }), 400],
    [run({ initials: 'KYS' }), 400],
    [run({ player: 'me' }), 400],
    [run({ code: 'junk' }), 422],
  ])
    assert.equal((await post(body)).status, status, JSON.stringify(body).slice(0, 60))
  assert.equal(rows.length, 0)
})

test('a body that doesn’t say how long it is is still cut off', { skip }, async () => {
  let sent = 0
  const body = new ReadableStream({
    pull(c) {
      sent++
      if (sent > 500) return c.close()
      c.enqueue(new Uint8Array(10000).fill(97))
    },
  })
  const r = await serve(new Request('http://board.test/', { method: 'POST', body, duplex: 'half' }))
  assert.equal(r.status, 413)
  assert.ok(sent < 20, 'it stopped reading')
})

test('a made-up address doesn’t get past the rate limit', { skip }, async () => {
  let last
  for (let i = 0; i < 21; i++) last = await post('{', { 'x-forwarded-for': `10.0.0.${i}, 203.0.113.9`, 'cf-connecting-ip': '203.0.113.9' })
  assert.equal(last.status, 429)
  assert.equal(new Set(attempts).size, 1)
  assert.ok(!attempts[0].includes('203'), 'only a hash of it is kept')
  // One home's IPv6 addresses count as one, and another home's don't.
  attempts = []
  for (const ip of ['2001:db8:1:2::1', '2001:0db8:0001:0002:ffff:1:2:3', '2001:db8:1:2:a::']) await post('{', { 'cf-connecting-ip': ip })
  assert.equal(new Set(attempts).size, 1)
  await post('{', { 'cf-connecting-ip': '2001:db8:1:3::1' })
  assert.equal(new Set(attempts).size, 2)
})

// The simplest arcade runs: ducking out of the first fight, four times over.
const floodRun = (ticks) => encodeRun({ mode: 'normal', attempts: [[[ticks, { duck: true }]]] })

test('Floodlight keeps the day’s best, even when two runs land together', { skip }, async () => {
  const flood = (over) => run({ game: 'floodlight', ...over })
  assert.equal(checkFloodlight(today, floodRun(5)), 0)
  await post(flood({ code: floodRun(5) }))
  rows[0].score = -200 // pretend the first run was worse, and a better one lands in between
  beforeUpdate = () => Object.assign(rows[0], { score: 900, initials: 'TOP', code: 'better' })
  const late = await post(flood({ code: floodRun(6) }))
  assert.deepEqual(late, { status: 200, score: 900, initials: 'TOP', rank: 1, already: true })
  assert.equal(rows[0].code, 'better')
  // On its own, a better run takes over.
  beforeUpdate = null
  rows[0].score = -200
  const better = await post(flood({ code: floodRun(7), initials: 'NEW' }))
  assert.equal(better.better, true)
  assert.equal(rows[0].initials, 'NEW')
})

test('Frame Job can’t be robbed through the walls', { skip }, async () => {
  // Honest runs, bends snapped to the grid as the page draws them, pass.
  const night = makeNight(today)
  const plans = night.map((w) => {
    const s = solveByRoom(w, 60, 1500)
    const legs = [s.plan ?? [{ x: w.start.x, y: w.start.y - 1, wait: 0 }], ...(s.adjustments ?? [])].map((leg) => leg.map((k) => ({ x: snap(k.x), y: snap(k.y), wait: k.wait || 0 })))
    return { knots: legs[0], adjustments: legs.slice(1) }
  })
  const walls = (plan, i) =>
    plan.adjustments.some((leg, k) => {
      const at = simulate(night[i], plan.knots, { interactive: true, adjustments: plan.adjustments.slice(0, k), film: false }).state?.thief
      return at && blockedAt(night[i].grid, buildPath(at, leg)) >= 0
    })
  // Snapping can nudge a bot's leg into a corner; the page wouldn't let you set off on it.
  plans.forEach((p, i) => walls(p, i) && (p.adjustments = []))
  const honest = await post(run({ game: 'frame-job', code: encodeRuns(night, plans) }))
  assert.equal(honest.status, 200)
  assert.equal(honest.score, plans.reduce((n, p, i) => n + scoreRun(night[i], simulate(night[i], p.knots, { adjustments: p.adjustments, film: false })).points, 0))

  // From the first doorway, straight for the exit, whatever's in the way.
  const cheat = night.map((w, i) => {
    for (let x = 1; x < 14; x += 0.25) {
      const p = { knots: plans[i].knots, adjustments: [[{ x, y: 0.5, wait: 0 }]] }
      if (walls(p, i)) return p
    }
    return plans[i]
  })
  const code = encodeRuns(night, cheat)
  assert.ok(cheat.some(walls), 'at least one route runs into a wall')
  assert.notEqual(checkFrameJob(today, code), null, 'its own check lets it by')
  assert.equal((await post(run({ game: 'frame-job', code, player: player(2) }))).status, 422)
})
