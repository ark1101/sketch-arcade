import { clamp, dist, simplify, segmentDistance, closestOnSegment } from './geom.js'
import { COLS, ROWS } from './grid.js'
import { MAX_WAIT } from './thief.js'
import { snap } from './codec.js'

const LIMIT = 40
const KNOT_HIT = 0.55
const ORIGIN_HIT = 0.8
const SEGMENT_HIT = 0.4

// Turns finger and mouse strokes into a route of editable knots, in tiles.
//   drag from the thief .......... draw a new route
//   drag from the tip ............ keep drawing
//   drag anywhere else ........... continue the route from its tip
//   drag a knot .................. move it
//   drag a line .................. insert a bend
//   tap a knot ................... wait there 1s, 2s, 3s, then no wait
//   tap the thief ................ wait before setting off
export class RouteEditor {
  constructor(origin, knots = []) {
    this.origin = { x: origin.x, y: origin.y }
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
      if (d.moved) this.knots = before.map((k, j) => (j === d.i ? { ...this.bound(p), wait: k.wait } : k))
    } else if (d.kind === 'segment') {
      if (d.moved) this.knots = [...before.slice(0, d.i), this.bound(p), ...before.slice(d.i)].slice(0, LIMIT)
    } else if (d.kind === 'origin') {
      // A stroke from the thief replaces the route. Ignore jitter on the body.
      const leave = d.stroke.findIndex((q) => dist(q, this.origin) > ORIGIN_HIT * 0.7)
      if (leave < 0) return
      const hold = this.isHold(before[0]) ? [before[0]] : []
      const drawn = simplify([this.origin, ...d.stroke.slice(leave)]).slice(1)
      this.knots = hold.concat(drawn.map((q) => this.bound(q))).slice(0, LIMIT)
    } else {
      const last = before.at(-1) || this.origin
      let add = simplify([last, ...d.stroke]).slice(1)
      if (add.length && dist(add[0], last) < 0.3) add = add.slice(1)
      if (d.kind === 'tip' && !d.moved) add = []
      this.knots = before.concat(add.map((q) => this.bound(q))).slice(0, LIMIT)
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
      } else if (d.kind === 'segment') next = d.before
    }
    if (next !== d.before) this.commit(next)
    this.version++
    return next !== d.before
  }
  // Nearest point on the drawn chain, used for hover hints.
  nearest(p) {
    const chain = [this.origin, ...this.knots]
    let best = null
    for (let i = 1; i < chain.length; i++) {
      const q = closestOnSegment(p, chain[i - 1], chain[i])
      const d = dist(p, q)
      if (!best || d < best.d) best = { ...q, d }
    }
    return best
  }
}
