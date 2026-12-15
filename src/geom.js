// Small 2D helpers. All game coordinates are in tiles; y points down the screen.
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
export const lerp = (a, b, t) => a + (b - a) * t
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

// Signed shortest turn from angle b to angle a, in (-PI, PI].
export function angleDiff(a, b) {
  let d = (a - b) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d <= -Math.PI) d += 2 * Math.PI
  return d
}

// Rotate `from` toward `to` by at most `step` radians. Returns [angle, arrived].
export function turnToward(from, to, step) {
  const d = angleDiff(to, from)
  if (Math.abs(d) <= step) return [from + d, true]
  return [from + Math.sign(d) * step, false]
}

export function closestOnSegment(p, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1) : 0
  return { x: a.x + dx * t, y: a.y + dy * t, t }
}
export const segmentDistance = (p, a, b) => dist(p, closestOnSegment(p, a, b))

// Ramer–Douglas–Peucker: reduce a freehand stroke to the bends that matter.
export function simplify(points, tolerance = 0.16) {
  if (points.length < 3) return points.slice()
  let worst = 0,
    index = 0
  const a = points[0],
    b = points[points.length - 1]
  for (let i = 1; i < points.length - 1; i++) {
    const d = segmentDistance(points[i], a, b)
    if (d > worst) {
      worst = d
      index = i
    }
  }
  if (worst <= tolerance) return [a, b]
  const left = simplify(points.slice(0, index + 1), tolerance)
  const right = simplify(points.slice(index), tolerance)
  return left.slice(0, -1).concat(right)
}
