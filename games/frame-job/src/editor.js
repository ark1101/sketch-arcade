import { clamp, dist, simplify, segmentDistance, closestOnSegment } from './geom.js'
import { COLS, ROWS, EXIT_Y } from './grid.js'
import { MAX_WAIT, GRAB_RADIUS } from './thief.js'
import { snap } from './codec.js'
import { mend, nudge, wayRound, lengthOf } from './mend.js'

const LIMIT = 40
const KNOT_HIT = 0.55
const ORIGIN_HIT = 0.8
const SEGMENT_HIT = 0.4
const DROP = 0.4 // a knot let go this near the next one is one knot too many

// Turns finger and mouse strokes into a route of editable knots, in tiles.
//   drag from the thief .......... draw a new route
//   drag from the tip ............ keep drawing, or rub out by going back
//   drag anywhere else ........... continue the route from its tip
//   tap the floor ................ go there, round whatever's in the way
//   drag a knot .................. move it, or drop it on the next to lose it
//   drag a line .................. insert a bend (along it only looks ahead)
//   tap a knot ................... wait there 1s, 2s, 3s, then no wait
//   tap the thief ................ wait before setting off
// Once a route gets out of the building there's nothing to add to its end, so a
// tap or a stroke goes into the part of it that passes nearest.
export class RouteEditor {
  // `wing` lets it see the walls. Without one it draws exactly what it's given.
  constructor(origin, knots = [], wing = null) {
    this.origin = { x: origin.x, y: origin.y }
    this.wing = wing
    this.key = !!origin.key
    this.knots = knots.map((k) => ({ x: k.x, y: k.y, wait: k.wait || 0 }))
    this.history = []
    this.drag = null
    this.version = 0
  }
  isHold(k) {
    return !!k && k.x === this.origin.x && k.y === this.origin.y
  }
  get hold() {
    return this.isHold(this.knots[0]) ? this.knots[0].wait : 0
  }
  get route() {
    return this.knots.filter((k) => !this.isHold(k))
  }
  bound(p) {
    // Knots sit on a fine grid so a share link can carry them exactly.
    return { x: snap(clamp(p.x, 0.3, COLS - 0.3)), y: snap(clamp(p.y, 0.3, ROWS - 0.3)), wait: 0 }
  }
  commit(next) {
    this.history.push(this.knots)
    if (this.history.length > 60) this.history.shift()
    this.knots = next
    this.version++
  }
  undo() {
    this.cancel()
    if (this.history.length) this.knots = this.history.pop()
    else this.knots = this.knots.slice(0, -1)
    this.version++
  }
  clear() {
    this.cancel()
    if (this.knots.length) this.commit([])
  }
  cancel() {
    if (this.drag) this.knots = this.drag.before
    this.drag = null
    this.version++
  }
  get chain() {
    return [this.origin, ...this.knots]
  }
  // The route gets out, so its end is where it should be.
  get done() {
    return !!this.wing && (this.knots.at(-1)?.y ?? 9) < EXIT_Y
  }
  // With the gold key picked up along the way, the locked door is a door.
  get unlocked() {
    const k = this.wing?.lock?.key
    if (!k || this.key) return this.key
    const c = this.chain
    return c.some((p, i) => i && segmentDistance(k, c[i - 1], p) < GRAB_RADIUS - 0.05)
  }
  // Where a tap really means: on the painting or the key it's next to, and
  // never halfway into a wall.
  aim(p) {
    if (!this.wing) return this.bound(p)
    const { paintings, lock, grid, exit } = this.wing
    // Near enough to the exit is out of it.
    if (p.y < 1.1 && Math.abs(p.x - exit.x) < 1.4) return this.bound({ x: clamp(p.x, exit.x - 0.6, exit.x + 0.6), y: 0.5 })
    let best = null,
      bd = 0.75
    for (const a of [...paintings, ...(lock ? [lock.key] : [])]) {
      // A painting's picture hangs above the spot it's lifted from.
      const d = Math.min(dist(a, p), a.face ? dist({ x: a.x, y: a.y - 0.7 }, p) : 9)
      if (d < bd) {
        bd = d
        best = a
      }
    }
    const q = this.bound(best || p)
    return { ...(nudge(grid, q) || q), wait: 0 }
  }
  // From one knot to another by a way that can be walked, if there is one.
  way(from, to) {
    const pts = (this.wing && wayRound(this.wing.grid, from, to, this.unlocked)) || [to]
    return pts.map((q) => ({ x: q.x, y: q.y, wait: q.wait || 0 }))
  }
  // The route with a stop at p: on its end or, for one that gets out, wherever
  // the detour is shortest.
  via(p) {
    const q = this.aim(p),
      chain = this.chain
    if (!this.done) return this.knots.concat(this.way(chain.at(-1), q))
    const detours = []
    for (let i = 1; i < chain.length; i++) detours.push({ i, d: dist(chain[i - 1], q) + dist(q, chain[i]) - dist(chain[i - 1], chain[i]) })
    let best = null
    for (const { i } of detours.sort((a, b) => a.d - b.d || b.i - a.i).slice(0, 3)) {
      const ways = [...this.way(chain[i - 1], q), ...this.way(q, chain[i])]
      const more = lengthOf([chain[i - 1], ...ways]) - dist(chain[i - 1], chain[i])
      if (!best || more < best.more - 1e-6) best = { i, ways, more }
    }
    return [...this.knots.slice(0, best.i - 1), ...best.ways, ...this.knots.slice(best.i)]
  }
  // What a tap at p would add, as a line to show, or null where it adds nothing.
  reach(p) {
    if (this.drag || this.hit(p).kind !== 'none') return null
    const next = this.via(p)
    if (next.length > LIMIT) return null
    const had = new Set(this.knots)
    const a = next.findIndex((k) => !had.has(k)),
      b = next.findLastIndex((k) => !had.has(k))
    return a < 0 ? null : [this.origin, ...next].slice(a, b + 3)
  }
  // Where along the route p is nearest: how far off, and between which knots.
  locate(p, chain = this.chain) {
    let best = null
    for (let i = 1; i < chain.length; i++) {
      const q = closestOnSegment(p, chain[i - 1], chain[i])
      const d = dist(p, q)
      if (!best || d <= best.d) best = { x: q.x, y: q.y, d, i, back: dist(q, chain[i]) }
    }
    if (best) for (let i = best.i + 1; i < chain.length; i++) best.back += dist(chain[i - 1], chain[i])
    return best
  }
  // Going back over the route from its tip rubs it out. What's left of the
  // route, and of the stroke.
  rub(before, stroke) {
    const chain = [this.origin, ...before]
    let n = 0
    while (n < stroke.length && this.locate(stroke[n], chain).d < SEGMENT_HIT) n++
    const to = n && this.locate(stroke[n - 1], chain)
    if (!to || to.back < 0.4) return { kept: before, rest: stroke }
    const kept = before.slice(0, to.i - 1)
    const end = kept.at(-1) || this.origin
    return { kept: dist(end, to) > 0.3 ? [...kept, this.bound(to)] : kept, rest: stroke.slice(n) }
  }
  // A stroke across a finished route takes the place of the stretch it runs along.
  patch(before, stroke) {
    const chain = [this.origin, ...before]
    let a = this.locate(stroke[0], chain),
      b = this.locate(stroke.at(-1), chain)
    if (a.i > b.i || (a.i === b.i && a.back < b.back)) {
      stroke = [...stroke].reverse()
      ;[a, b] = [b, a]
    }
    const drawn = simplify(stroke).map((q) => this.bound(q))
    const from = before[a.i - 2] || this.origin,
      to = before[b.i - 1]
    // Joined to the route at both ends by ways that can be walked.
    return [...before.slice(0, a.i - 1), ...this.way(from, drawn[0]), ...drawn.slice(1), ...this.way(drawn.at(-1), to), ...before.slice(b.i)]
  }
  remove(i) {
    if (this.knots[i]) this.commit(this.knots.filter((_, j) => j !== i))
  }
  hit(p) {
    let best = KNOT_HIT,
      index = -1
    this.knots.forEach((k, i) => {
      if (this.isHold(k)) return
      const d = dist(k, p)
      if (d < best) {
        best = d
        index = i
      }
    })
    if (index >= 0) return { kind: index === this.knots.length - 1 ? 'tip' : 'knot', i: index }
    if (dist(p, this.origin) < ORIGIN_HIT) return { kind: 'origin' }
    const chain = [this.origin, ...this.knots]
    for (let i = 1; i < chain.length; i++)
      if (segmentDistance(p, chain[i - 1], chain[i]) < SEGMENT_HIT) return { kind: 'segment', i: i - 1 }
    return { kind: 'none' }
  }
  down(p) {
    this.cancel()
    const h = this.hit(p)
    this.drag = { ...h, before: this.knots, start: p, stroke: [p], moved: false }
  }
  move(p) {
    const d = this.drag
    if (!d) return
    if (dist(p, d.start) > 0.2) d.moved = true
    if (dist(p, d.stroke.at(-1)) > 0.1) d.stroke.push(p)
    const before = d.before
    if (d.kind === 'knot') {
      if (d.moved) {
        const next = before[d.i + 1],
          last = before[d.i - 1] || this.origin
        const drop = Math.min(dist(p, next), dist(p, last)) < DROP
        this.knots = drop ? before.filter((_, j) => j !== d.i) : before.map((k, j) => (j === d.i ? { ...this.bound(p), wait: k.wait } : k))
      }
    } else if (d.kind === 'segment') {
      // Along the line is only looking; it bends once it's pulled away.
      d.off ||= this.locate(p, [this.origin, ...before]).d > SEGMENT_HIT
      if (d.off) this.knots = [...before.slice(0, d.i), this.bound(p), ...before.slice(d.i)].slice(0, LIMIT)
    } else if (d.kind === 'origin') {
      // A stroke from the thief replaces the route. Ignore jitter on the body.
      const leave = d.stroke.findIndex((q) => dist(q, this.origin) > ORIGIN_HIT * 0.7)
      if (leave < 0) return
      const hold = this.isHold(before[0]) ? [before[0]] : []
      const drawn = simplify([this.origin, ...d.stroke.slice(leave)]).slice(1)
      this.knots = hold.concat(drawn.map((q) => this.bound(q))).slice(0, LIMIT)
    } else if (d.kind === 'none' && !d.moved) {
      this.knots = before
      const next = this.via(d.start)
      if (next.length <= LIMIT) this.knots = next
    } else if (d.kind === 'none' && this.wing && (before.at(-1)?.y ?? 9) < EXIT_Y) {
      this.knots = before
      const next = this.patch(before, d.stroke)
      if (next.length <= LIMIT) this.knots = next
    } else {
      const { kept, rest } = d.kind === 'tip' && d.moved ? this.rub(before, d.stroke) : { kept: before, rest: d.stroke }
      const last = kept.at(-1) || this.origin
      let add = simplify([last, ...rest]).slice(1)
      if (add.length && dist(add[0], last) < 0.3) add = add.slice(1)
      if (d.kind === 'tip' && !d.moved) add = []
      add = add.map((q) => this.bound(q))
      // A stroke begun somewhere else is joined on by a way that can be walked.
      if (d.kind === 'none' && add.length) add = [...this.way(last, add[0]), ...add.slice(1)]
      this.knots = kept.concat(add).slice(0, LIMIT)
    }
    this.version++
  }
  up(p) {
    const d = this.drag
    if (!d) return false
    this.move(p)
    this.drag = null
    let next = this.knots
    this.knots = d.before
    if (!d.moved) {
      if (d.kind === 'knot' || d.kind === 'tip')
        next = d.before.map((k, j) => (j === d.i ? { ...k, wait: (k.wait + 1) % (MAX_WAIT + 1) } : k))
      else if (d.kind === 'origin') {
        const wait = (this.hold + 1) % (MAX_WAIT + 1)
        const rest = d.before.filter((k) => !this.isHold(k))
        next = wait ? [{ x: this.origin.x, y: this.origin.y, wait }, ...rest] : rest
      }
    }
    if (d.kind === 'segment' && !d.off) next = d.before
    if (this.wing && next !== d.before) next = mend(this.wing.grid, this.origin, next, LIMIT)
    if (next !== d.before) this.commit(next)
    this.version++
    return next !== d.before
  }
}
