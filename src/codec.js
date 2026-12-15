// Routes in a share link. Knots sit on a 1/64-tile grid, so they pack into a
// few bits each and come back exactly, and a friend's replay matches the run.
// A knot that waits where the thief already stands is stored as a flag: its
// position is wherever the run had got to, which the decoder works out by
// replaying the run up to that pause.
import { simulate } from './sim.js'

export const GRID = 64
export const snap = (v) => Math.round(v * GRID) / GRID

const VERSION = 1
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

class Bits {
  constructor() {
    this.out = []
    this.acc = 0
    this.n = 0
  }
  put(value, bits) {
    for (let b = bits - 1; b >= 0; b--) {
      this.acc = (this.acc << 1) | ((value >> b) & 1)
      if (++this.n === 6) {
        this.out.push(B64[this.acc])
        this.acc = this.n = 0
      }
    }
  }
  text() {
    if (this.n) this.out.push(B64[this.acc << (6 - this.n)])
    return this.out.join('')
  }
}
class Reader {
  constructor(text) {
    this.text = text
    this.pos = 0
  }
  get(bits) {
    let v = 0
    for (let b = 0; b < bits; b++) {
      const i = this.pos++,
        c = B64.indexOf(this.text[(i / 6) | 0])
      if (c < 0) throw new Error('short')
      v = (v << 1) | ((c >> (5 - (i % 6))) & 1)
    }
    return v
  }
}

const isHold = (k, origin) => origin && k.x === origin.x && k.y === origin.y

function putRoute(w, knots, origin) {
  w.put(knots.length, 6)
  for (const k of knots) {
    const hold = isHold(k, origin)
    w.put(hold ? 1 : 0, 1)
    if (!hold) {
      w.put(Math.round(k.x * GRID), 10)
      w.put(Math.round(k.y * GRID), 11)
    }
    w.put(k.wait || 0, 2)
  }
}
function getRoute(r) {
  const n = r.get(6),
    out = []
  if (n > 40) throw new Error('long')
  for (let i = 0; i < n; i++) {
    const hold = r.get(1)
    const k = hold ? { hold: true } : { x: r.get(10) / GRID, y: r.get(11) / GRID }
    k.wait = r.get(2)
    out.push(k)
  }
  return out
}

// plans: [{ knots, adjustments }] for each wing played, with the wings they ran in.
export function encodeRuns(wings, plans) {
  const w = new Bits()
  w.put(VERSION, 4)
  w.put(plans.length, 2)
  plans.forEach((plan, i) => {
    putRoute(w, plan.knots, wings[i].start)
    w.put(plan.adjustments.length, 2)
    plan.adjustments.forEach((adj, k) => {
      w.put(adj ? 1 : 0, 1)
      if (!adj) return
      const st = simulate(wings[i], plan.knots, { interactive: true, adjustments: plan.adjustments.slice(0, k), film: false }).state
      putRoute(w, adj, st && { x: st.thief.x, y: st.thief.y })
    })
  })
  return w.text()
}

// Returns plans ready to simulate, or null if the text is not a valid code.
export function decodeRuns(wings, text) {
  if (!/^[A-Za-z0-9_-]{2,1200}$/.test(text || '')) return null
  try {
    const r = new Reader(text)
    if (r.get(4) !== VERSION) return null
    const count = r.get(2)
    if (count < 1 || count > wings.length) return null
    const plans = []
    for (let i = 0; i < count; i++) {
      const wing = wings[i]
      const fill = (route, at) => route.map((k) => (k.hold ? { x: at.x, y: at.y, wait: k.wait } : k))
      const knots = fill(getRoute(r), wing.start)
      const adjustments = []
      const pauses = r.get(2)
      for (let k = 0; k < pauses; k++) {
        if (!r.get(1)) {
          adjustments.push(null)
          continue
        }
        const route = getRoute(r)
        const st = simulate(wing, knots, { interactive: true, adjustments, film: false }).state
        if (!st && route.some((q) => q.hold)) return null
        adjustments.push(fill(route, st ? st.thief : wing.start))
      }
      plans.push({ knots, adjustments })
    }
    return plans
  } catch {
    return null
  }
}
