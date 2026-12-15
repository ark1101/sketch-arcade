// Packs the scent trails into a share link. Each path starts with its first
// point in full (two characters per coordinate), then each next point as a
// small step: zigzag-coded, five bits per character plus a "more" bit. Dots
// separate the paths.
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

const full = (v) => ABC[(v >> 6) & 63] + ABC[v & 63]
function varint(v) {
  let z = v >= 0 ? v * 2 : -v * 2 - 1,
    out = ''
  do {
    const bits = z & 31
    z >>>= 5
    out += ABC[bits | (z ? 32 : 0)]
  } while (z)
  return out
}

export function encodePaths(paths) {
  return paths
    .map((p) => {
      let out = full(p[0][0]) + full(p[0][1])
      for (let i = 1; i < p.length; i++) out += varint(p[i][0] - p[i - 1][0]) + varint(p[i][1] - p[i - 1][1])
      return out
    })
    .join('.')
}

export function decodePaths(code) {
  const parts = String(code || '').split('.')
  if (!code || parts.length > 60) return null
  const paths = []
  for (const part of parts) {
    const v = [...part].map((c) => ABC.indexOf(c))
    if (v.length < 4 || v.some((x) => x < 0)) return null
    const p = [[(v[0] << 6) | v[1], (v[2] << 6) | v[3]]]
    const nums = []
    let z = 0,
      shift = 0
    for (let i = 4; i < v.length; i++) {
      z |= (v[i] & 31) << shift
      shift += 5
      if (v[i] & 32) {
        if (shift > 15) return null
        continue
      }
      nums.push(z & 1 ? -(z + 1) / 2 : z / 2)
      z = 0
      shift = 0
    }
    if (shift || nums.length % 2) return null
    for (let i = 0; i < nums.length; i += 2) {
      const last = p[p.length - 1]
      p.push([last[0] + nums[i], last[1] + nums[i + 1]])
    }
    paths.push(p)
  }
  return paths
}

// Ramer-Douglas-Peucker: keep only the points that bend the path, on whole pixels.
export function simplify(points, eps = 1.5) {
  if (points.length < 3) return points.map(([x, y]) => [Math.round(x), Math.round(y)])
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    let best = -1,
      far = eps
    const [ax, ay] = points[a],
      [bx, by] = points[b]
    const dx = bx - ax,
      dy = by - ay
    const len = Math.sqrt(dx * dx + dy * dy) || 1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((points[i][0] - ax) * dy - (points[i][1] - ay) * dx) / len
      if (d > far) {
        far = d
        best = i
      }
    }
    if (best > 0) {
      keep[best] = 1
      stack.push([a, best], [best, b])
    }
  }
  const out = []
  for (let i = 0; i < points.length; i++) {
    if (!keep[i]) continue
    const q = [Math.round(points[i][0]), Math.round(points[i][1])]
    const last = out[out.length - 1]
    if (!last || last[0] !== q[0] || last[1] !== q[1]) out.push(q)
  }
  return out
}

// The trails set at each pause: lines start with o (the trail out) or h (the
// trail home), dots separate the lines of one pause, tildes separate pauses.
export function encodeSteps(steps) {
  return steps.map((s) => s.map(([w, p]) => (w ? 'h' : 'o') + encodePaths([p])).join('.')).join('~')
}
export function decodeSteps(code) {
  const parts = String(code || '').split('~')
  if (!code || parts.length > 6) return null
  const steps = []
  for (const part of parts) {
    const step = []
    if (part)
      for (const line of part.split('.')) {
        if (line[0] !== 'o' && line[0] !== 'h') return null
        const p = decodePaths(line.slice(1))
        if (!p || p.length !== 1) return null
        step.push([line[0] === 'h' ? 1 : 0, p[0]])
      }
    if (step.length > 2) return null
    steps.push(step)
  }
  return steps
}
