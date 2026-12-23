// Keeps an eye on a tide as it runs: which wave took how much of the castle,
// from which side, and whether it was the sea or the stream. The renderer gets
// its splashes from here, and the results their words. It only watches: the
// rules are all in tide.js.
import { GW, GH, CELL, WAVES, WAVE_TICKS, idx } from './beach.js'
import { newTide, dig, step, scoreOf, partsLeft, validStep, WET } from './tide.js'
import { SIDES } from './plan.js'

const SURGE = WAVE_TICKS / 3
const PART = ['the back left tower', 'the back right tower', 'the front left tower', 'the front right tower', 'the keep', 'the walls']

const newWave = () => ({ lost: 0, sea: 0, stream: 0, sides: { front: 0, back: 0, left: 0, right: 0 }, parts: [0, 0, 0, 0, 0, 0], over: 0 })

export function newLog(b, t) {
  return {
    waves: Array.from({ length: WAVES }, newWave),
    castle: t.castle.slice(),
    heap: t.heap.slice(),
    parts: partsLeft(b, t),
    salt: new Uint8Array(t.water.length), // cells the sea has been in this wave
    hit: new Uint8Array(t.water.length), // walls this surge has already reached
    news: [], // what's just happened, for whoever draws it
  }
}

// Call after dig(): fresh walls aren't news.
export const dug = (log, t) => log.heap.set(t.heap)

// Call after every step().
export function note(b, t, log) {
  const k = t.tick - 1
  const n = Math.min(WAVES - 1, Math.floor(k / WAVE_TICKS))
  const wave = log.waves[n]
  if (k % WAVE_TICKS === 0) log.salt.fill(0)
  if (k % SURGE === 0) log.hit.fill(0)
  const { water: W, sea, castle: C, heap: P } = t
  const N = W.length
  for (let i = 0; i < N; i++) if (sea[i]) log.salt[i] = 1

  // The castle: who's been at it, and from where.
  const box = b.castleBox
  let fell = false
  for (let y = box.y0; y <= box.y1; y++)
    for (let x = box.x0; x <= box.x1; x++) {
      const i = idx(x, y)
      const lost = log.castle[i] - C[i]
      if (lost <= 0) continue
      log.castle[i] = C[i]
      const share = (100 * lost) / t.total
      wave.lost += share
      wave.parts[b.part[i]] += share
      let salt = !!log.salt[i],
        side = null
      for (const [dx, dy, s] of [[0, 1, 'front'], [0, -1, 'back'], [-1, 0, 'left'], [1, 0, 'right']]) {
        const j = idx(x + dx, y + dy)
        if (C[j] > 0 || W[j] <= WET) continue
        side ??= s
        if (log.salt[j]) salt = true
      }
      wave[salt ? 'sea' : 'stream'] += share
      wave.sides[side ?? 'front'] += share
      fell = true
    }
  if (fell)
    partsLeft(b, t).forEach((p, i) => {
      const was = log.parts[i]
      log.parts[i] = p
      if (i < 5 && ((was >= 0.8 && p < 0.8) || (was >= 0.35 && p < 0.35))) log.news.push({ type: 'tower', part: i, gone: p < 0.35, ...middle(b, i) })
    })

  // The walls: hit, topped, or worn away.
  for (let i = 0; i < N; i++) {
    const had = log.heap[i]
    if (had <= 0) continue
    const x = i % GW,
      y = (i - x) / GW
    const at = { x: x * CELL + 2, y: y * CELL + 2 }
    if (P[i] <= 0) log.news.push({ type: 'gone', ...at })
    else if (sea[i]) {
      if (log.hit[i] < 2) {
        log.hit[i] = 2
        wave.over++
        log.news.push({ type: 'over', ...at })
      }
    } else if (!log.hit[i] && ((x > 0 && sea[i - 1]) || (x < GW - 1 && sea[i + 1]) || (y > 0 && sea[i - GW]) || (y < GH - 1 && sea[i + GW]))) {
      log.hit[i] = 1
      log.news.push({ type: 'hit', ...at })
    }
    log.heap[i] = P[i]
  }
}

function middle(b, part) {
  let n = 0,
    sx = 0,
    sy = 0
  for (let i = 0; i < b.part.length; i++) if (b.part[i] === part) n++, (sx += i % GW), (sy += Math.floor(i / GW))
  return { x: (sx / n) * CELL + 2, y: (sy / n) * CELL + 2 }
}

// play() from tide.js, watched: the same tide and the same score, with the log.
export function replay(b, steps) {
  if (!Array.isArray(steps) || steps.length > WAVES || !steps.every(validStep)) return null
  const t = newTide(b)
  const log = newLog(b, t)
  for (let k = 0; ; k++) {
    if (k && k >= steps.length) return { ...summary(b, t, log), finished: false }
    if (!dig(b, t, steps[k] || [])) return null
    dug(log, t)
    let why = null
    while (!why) {
      why = step(b, t)
      note(b, t, log)
      t.events.length = 0
      log.news.length = 0
    }
    if (why === 'done') return summary(b, t, log)
  }
}

// What a tide that's run its course comes to.
export const summary = (b, t, log) => ({ tide: t, log, finished: true, score: scoreOf(t), parts: partsLeft(b, t) })

// ---------- in words ----------

const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]
const whole = (v) => Math.max(1, Math.round(v))

// The wave that did the most harm, or null if nothing got through:
// { wave, lost, side, sea, stream }.
export function worst(log) {
  let best = -1
  log.waves.forEach((w, i) => {
    if (w.lost >= 0.5 && (best < 0 || w.lost > log.waves[best].lost)) best = i
  })
  if (best < 0) return null
  const w = log.waves[best]
  return { wave: best + 1, lost: whole(w.lost), side: top(w.sides)[0], by: w.stream > w.sea ? 'stream' : 'sea', over: w.over }
}

// What happened, in a sentence, and what would have scored more, in another.
export function advice(res, spadeLeft) {
  const { log, score } = res
  const bad = worst(log)
  if (!bad) return score >= 100 ? 'Four waves and a stream, and not a grain out of place.' : 'Hardly a grain out of place. Every wall held.'
  const all = log.waves.reduce((n, w) => ({ sea: n.sea + w.sea, stream: n.stream + w.stream }), { sea: 0, stream: 0 })
  const where = { front: 'from the front, facing the sea', back: 'from behind', left: 'round the left side', right: 'round the right side' }[bad.side]
  const most = bad.lost >= 100 - score - 1
  const what = bad.by === 'stream' ? `The stream did ${most ? 'the' : 'most of the'} damage: ${bad.lost}% went during wave ${bad.wave}, ${where}.` : `Wave ${bad.wave} did ${most ? 'the' : 'most of the'} damage: it took ${bad.lost}%, ${where}.`
  let tip
  if (all.stream > all.sea && all.stream >= 3) tip = `Turn the stream before it gets here: a trench that catches it above the castle and runs downhill to the sea would have kept ${whole(all.stream)}% more.`
  else if (spadeLeft >= 60) tip = `You still had ${Math.round(spadeLeft)} of digging left. A second trench beside a wall heaps it twice as high.`
  else if (bad.over) tip = 'It came over the wall. Heap it twice as high there, with a second trench beside the first.'
  else if (bad.side === 'left' || bad.side === 'right') tip = 'Bend the ends of a wall round the castle’s corners, so the water can’t slip in at the side.'
  else tip = 'Save more digging for the last two waves: what you don’t use carries over.'
  return what + ' ' + tip
}
export { SIDES, PART }
