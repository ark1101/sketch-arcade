// Packs a route into a share link: two characters of URL-safe base64 for the
// number of moves, then three moves (two bits each) per character.
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export function encodeRoute(dirs) {
  const n = dirs.length
  let out = ABC[(n >> 6) & 63] + ABC[n & 63]
  for (let i = 0; i < n; i += 3) out += ABC[(dirs[i] & 3) | ((dirs[i + 1] ?? 0) & 3) << 2 | ((dirs[i + 2] ?? 0) & 3) << 4]
  return out
}

export function decodeRoute(code) {
  const s = String(code || '')
  if (s.length < 2) return null
  const v = [...s].map((c) => ABC.indexOf(c))
  if (v.some((x) => x < 0)) return null
  const n = (v[0] << 6) | v[1]
  if (s.length !== 2 + Math.ceil(n / 3)) return null
  const dirs = []
  for (let i = 0; i < n; i++) dirs.push((v[2 + Math.floor(i / 3)] >> ((i % 3) * 2)) & 3)
  // The unused bits of the last character must be zero, so each route has one code.
  if (n % 3 && v[v.length - 1] >> ((n % 3) * 2)) return null
  return dirs
}
