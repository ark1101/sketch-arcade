import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// ---------- a make-believe browser ----------

const saved = new Map()
globalThis.localStorage = {
  getItem: (k) => saved.get(k) ?? null,
  setItem: (k, v) => saved.set(k, String(v)),
  removeItem: (k) => saved.delete(k),
}

const param = (value = 0) => {
  const p = { value }
  for (const f of ['setValueAtTime', 'exponentialRampToValueAtTime', 'linearRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues', 'cancelAndHoldAtTime'])
    p[f] = (v) => {
      assert.ok(Number.isFinite(v), f + ' got ' + v)
      if (f.startsWith('exponential')) assert.ok(v > 0, 'an exponential ramp needs a target above zero')
    }
  return p
}
class FakeNode {
  constructor(ctx, kind) {
    Object.assign(this, { ctx, kind, to: new Set(), gain: param(1), frequency: param(350), Q: param(1) })
    for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) this[k] = param()
    ctx.nodes.push(this)
  }
  connect(n) {
    this.to.add(n)
    return n
  }
  disconnect() {
    this.to.clear()
  }
  start(t = 0) {
    assert.ok(t >= this.ctx.currentTime - 1e-9)
    this.startAt = t
  }
  stop(t = 0) {
    this.stopAt = t
  }
  setPeriodicWave() {}
}
class FakeAudioContext {
  static made = []
  constructor() {
    this.nodes = []
    this.state = 'suspended'
    this.currentTime = 0
    this.sampleRate = 8000
    this.destination = { kind: 'speakers' }
    FakeAudioContext.made.push(this)
  }
  createOscillator = () => new FakeNode(this, 'source')
  createBufferSource = () => new FakeNode(this, 'source')
  createGain = () => new FakeNode(this, 'gain')
  createBiquadFilter = () => new FakeNode(this, 'filter')
  createDynamicsCompressor = () => new FakeNode(this, 'limiter')
  createPeriodicWave = () => ({})
  createBuffer = (_, n) => ({ getChannelData: () => new Float32Array(n) })
  resume = async () => void (this.state = 'running')
  suspend = async () => void (this.state = 'suspended')
  // Moves the clock on, ending what's due.
  advance(t) {
    this.currentTime += t
    for (const n of this.nodes)
      if (n.kind === 'source' && n.startAt != null && !n.ended && n.stopAt <= this.currentTime) {
        n.ended = true
        n.onended?.()
      }
  }
}

const GAMES = ['ant-trail', 'downhill', 'firebreak', 'floodlight', 'frame-job', 'herd', 'lamplighter', 'minnow', 'snowplow', 'tide-moat']
const mixer = await import('../lib/mixer.js')
const hub = await import('../audio.js')
const games = {}
for (const g of GAMES) games[g] = await import(`../../games/${g}/src/audio.js`)
const source = (file) => readFileSync(new URL('../../' + file, import.meta.url), 'utf8')
// The cue names a page passes to `fn`, leaving out strings it only compares with.
const calls = (src, fn) => [...new Set([...src.matchAll(new RegExp(`\\b${fn}\\(([^()\\n]*)`, 'g'))].flatMap((m) => [...m[1].matchAll(/(?<!== )'([a-zA-Z]+)'/g)].map((q) => q[1])))]
const hubCues = calls(source('arcade/main.js'), 'sfx')

// Every sound a module can make, one at a time.
function* everySound(name) {
  if (name === 'hub') {
    for (const c of hubCues) yield [c, () => hub.sfx(c, 3)]
    for (let i = 0; i < hub.SONGS.length; i++) yield ['song ' + i, () => hub.playSong(i), hub.stopSong]
    return
  }
  const m = games[name]
  for (const c of m.sound.names) yield [c, () => m.sound(c)]
  for (const [k, fn] of Object.entries(m)) {
    if (typeof fn !== 'function' || ['sound', 'setSound', 'unlock', 'stopMusic', 'setMood', 'startMusic', 'crackle'].includes(k)) continue
    yield [k, () => fn()]
  }
  if (m.crackle) yield ['crackle', () => m.crackle(200, 10)]
  if (m.startMusic) for (const mood of ['raid', 'boss', 'calm']) yield ['music ' + mood, () => m.startMusic(mood), m.stopMusic]
}

// ---------- the setting ----------

test('the volume goes full, quiet, off and round again', () => {
  assert.equal(mixer.nextLevel('full'), 'quiet')
  assert.equal(mixer.nextLevel('quiet'), 'off')
  assert.equal(mixer.nextLevel('off'), 'full')
  assert.equal(mixer.nextLevel('eleven'), 'full')
})

test('the old on/off switch carries over, and corrupt values fall back to full', () => {
  const { levelFrom } = mixer
  assert.equal(levelFrom(null, null), 'full', 'a new visitor')
  assert.equal(levelFrom(null, true), 'full')
  assert.equal(levelFrom(null, false), 'off', 'someone who had it off')
  for (const l of mixer.LEVELS) assert.equal(levelFrom(l, l !== 'off'), l)
  assert.equal(levelFrom('quiet', null), 'quiet')
  assert.equal(levelFrom('off', null), 'off')
  // A page from before the levels only writes the switch, so it wins.
  assert.equal(levelFrom('quiet', false), 'off')
  assert.equal(levelFrom('off', true), 'full')
  for (const junk of ['eleven', '', 3, {}, [], true, 'constructor']) {
    assert.equal(levelFrom(junk, null), 'full')
    assert.equal(levelFrom(junk, false), 'off')
    assert.equal(levelFrom('quiet', junk === true ? null : junk), 'quiet')
  }
})

test('changing the level saves both the new setting and the old switch', () => {
  const heard = []
  mixer.onLevel((l) => heard.push(l))
  mixer.setLevel('quiet')
  assert.deepEqual([saved.get('arcade:volume'), saved.get('arcade:sound')], ['"quiet"', 'true'])
  mixer.cycleLevel()
  assert.deepEqual([saved.get('arcade:volume'), saved.get('arcade:sound')], ['"off"', 'false'])
  assert.equal(mixer.isOn(), false)
  mixer.setLevel('loud')
  assert.equal(mixer.getLevel(), 'off', 'an unknown level changes nothing')
  mixer.setSound(true)
  assert.equal(mixer.getLevel(), 'full')
  assert.deepEqual(heard, ['quiet', 'off', 'full'])
})

test('a saved level survives a reload, and storage full of junk does not break it', async () => {
  const load = async (volume, sound, q) => {
    saved.clear()
    if (volume != null) saved.set('arcade:volume', volume)
    if (sound != null) saved.set('arcade:sound', sound)
    return (await import('../lib/mixer.js?load=' + q)).getLevel()
  }
  assert.equal(await load('"quiet"', 'true', 1), 'quiet')
  assert.equal(await load(null, 'false', 2), 'off')
  assert.equal(await load('{oops', 'nope', 3), 'full')
  // A game's own switch from before the shared one still counts, once.
  saved.clear()
  saved.set('herd:sound', 'false')
  const m = await import('../lib/mixer.js?load=4')
  m.honour('herd:sound')
  assert.equal(m.getLevel(), 'off')
  m.setLevel('quiet')
  m.honour('herd:sound')
  assert.equal(m.getLevel(), 'quiet')
  saved.clear()
})

// ---------- the desk ----------

test('nothing throws where there is no Web Audio', () => {
  mixer.unlock()
  assert.equal(mixer.ready(), false)
  for (const name of ['hub', ...GAMES])
    for (const [, play, stop] of everySound(name)) {
      play()
      stop?.()
    }
})

test('every voice goes through the master and the limiter, never straight to the speakers', async () => {
  globalThis.AudioContext = FakeAudioContext
  mixer.unlock()
  await null
  assert.equal(FakeAudioContext.made.length, 1)
  const ctx = FakeAudioContext.made[0]
  const limiter = ctx.nodes.find((n) => n.kind === 'limiter')
  const master = ctx.nodes.find((n) => n.to.has(limiter))
  const reaches = (n, goal, seen = new Set()) => n === goal || (!seen.has(n) && (seen.add(n), [...(n.to || [])].some((m) => reaches(m, goal, seen))))
  assert.deepEqual([...limiter.to], [ctx.destination])
  assert.deepEqual([...master.to], [limiter])

  for (const name of ['hub', ...GAMES])
    for (const [cue, play, stop] of everySound(name)) {
      const before = ctx.nodes.length
      play()
      const made = ctx.nodes.slice(before)
      const sources = made.filter((n) => n.kind === 'source')
      assert.ok(sources.length, `${name}: ${cue} makes a sound`)
      for (const s of sources) if (s.to.size) assert.ok(reaches(s, master), `${name}: ${cue} reaches the master`)
      for (const n of ctx.nodes) if (n !== limiter) assert.ok(!n.to.has(ctx.destination), `${name}: ${cue} stays off the speakers`)
      for (const s of sources) assert.ok(Number.isFinite(s.stopAt), `${name}: ${cue} ends`)
      stop?.()
      ctx.advance(6)
    }
  assert.equal(FakeAudioContext.made.length, 1, 'one context for everything')
  assert.equal(mixer.voiceCount(), 0)
  assert.ok(ctx.nodes.every((n) => n.kind !== 'source' || !n.to.size), 'finished voices are unplugged')
})

test('a busy moment is capped, and makes room for the newest sounds', () => {
  const ctx = FakeAudioContext.made[0]
  for (let i = 0; i < 300; i++) mixer.noise({ len: 0.5 + (i % 7) / 10, vol: 0.1 })
  assert.equal(mixer.voiceCount(), mixer.CAP.sfx)
  ctx.advance(3)
  assert.equal(mixer.voiceCount(), 0)
  // The same cue many times at once is a short run, not a pile.
  const before = ctx.nodes.filter((n) => n.kind === 'source').length
  for (let i = 0; i < 40; i++) games.herd.sound('nope')
  assert.ok(ctx.nodes.filter((n) => n.kind === 'source').length - before <= 5)
  ctx.advance(3)
})

test('turning it off silences everything, and back on brings it back', async () => {
  const ctx = FakeAudioContext.made[0]
  mixer.setLevel('off')
  const n = ctx.nodes.length
  games.herd.sound('good')
  hub.sfx('coin')
  assert.equal(ctx.nodes.length, n)
  await new Promise((r) => setTimeout(r, 160))
  assert.equal(ctx.state, 'suspended', 'the context rests')
  mixer.setLevel('quiet')
  assert.ok(mixer.ready(), 'the press that turns it on is heard')
  games.herd.sound('good')
  assert.ok(ctx.nodes.length > n)
  ctx.advance(6)
})

test('it rests while the page is hidden, and follows other tabs', async () => {
  const on = {}
  const listen = (type, fn) => (on[type] = fn)
  globalThis.document = { hidden: false, addEventListener: listen }
  globalThis.addEventListener = listen
  try {
    const m = await import('../lib/mixer.js?tab')
    on.click()
    const ctx = FakeAudioContext.made.at(-1)
    await null
    assert.equal(ctx.state, 'running')
    document.hidden = true
    on.visibilitychange()
    assert.equal(ctx.state, 'suspended')
    m.unlock()
    assert.equal(ctx.state, 'suspended', 'nothing wakes a hidden page')
    document.hidden = false
    on.visibilitychange()
    assert.equal(ctx.state, 'running')
    saved.set('arcade:volume', '"off"')
    saved.set('arcade:sound', 'false')
    on.storage({ key: 'arcade:sound' })
    assert.equal(m.getLevel(), 'off')
    // Back to a game that's still off by its own old switch, with nothing shared set.
    saved.clear()
    saved.set('herd:sound', 'false')
    m.honour('herd:sound')
    on.pageshow({ persisted: true })
    assert.equal(m.getLevel(), 'off', 'the Back button leaves it off')
  } finally {
    delete globalThis.document
    delete globalThis.addEventListener
    saved.clear()
  }
})

test('every cue a page asks for exists', () => {
  assert.ok(hubCues.length > 10)
  for (const g of GAMES) {
    const names = games[g].sound.names
    for (const c of calls(source(`games/${g}/src/main.js`), 'sound')) assert.ok(names.includes(c), `${g} has a "${c}" cue`)
    for (const c of ['good', 'okay', 'bad', 'best']) if (g !== 'floodlight') assert.ok(names.includes(c), `${g} has a "${c}" cue`)
  }
})
