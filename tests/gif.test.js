import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GifWriter, palette, mapper } from '../src/gif.js'

// A minimal GIF reader: enough to check the writer's frames come back exactly.
function readGif(bytes) {
  let p = 6
  const word = () => bytes[p++] | (bytes[p++] << 8)
  const width = word(),
    height = word()
  const packed = bytes[p++]
  p += 2
  if (packed & 0x80) p += 3 * (1 << ((packed & 7) + 1))
  const frames = []
  let transparent = -1
  for (;;) {
    const b = bytes[p++]
    if (b === 0x3b) break
    if (b === 0x21) {
      const label = bytes[p++]
      if (label === 0xf9) {
        p++
        const flags = bytes[p++]
        p += 2
        transparent = flags & 1 ? bytes[p] : -1
        p += 2
      } else for (let n = bytes[p++]; n; n = bytes[p++]) p += n
      continue
    }
    assert.equal(b, 0x2c)
    const x = word(),
      y = word(),
      w = word(),
      h = word()
    p++
    const min = bytes[p++]
    const data = []
    for (let n = bytes[p++]; n; n = bytes[p++]) for (let i = 0; i < n; i++) data.push(bytes[p++])
    frames.push({ x, y, w, h, transparent, pixels: unlzw(data, min, w * h) })
  }
  return { width, height, frames }
}
function unlzw(data, min, count) {
  const clear = 1 << min,
    eoi = clear + 1
  let size = min + 1,
    dict = [],
    prev = null,
    bit = 0
  const out = []
  const reset = () => {
    dict = []
    for (let i = 0; i < clear; i++) dict[i] = [i]
    dict[clear] = dict[eoi] = null
    size = min + 1
    prev = null
  }
  reset()
  for (;;) {
    let code = 0
    for (let i = 0; i < size; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i
    if (code === clear) {
      reset()
      continue
    }
    if (code === eoi) break
    let entry = dict[code]
    if (!entry) entry = [...prev, prev[0]]
    out.push(...entry)
    if (prev) dict.push([...prev, entry[0]])
    prev = entry
    if (dict.length === 1 << size && size < 12) size++
  }
  assert.equal(out.length, count)
  return out
}

test('the GIF writer stores every frame exactly', () => {
  const W = 61,
    H = 41
  const colors = palette(new Map(Array.from({ length: 300 }, (_, i) => [i * 55001, i + 1])), 255)
  assert.ok(colors.length <= 255)
  let seed = 7
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const frames = []
  let a = new Uint8Array(W * H).map(() => Math.floor(rand() * 200))
  frames.push(a)
  // Small changes, no change at all, then noise big enough to fill the LZW table.
  const b = a.slice()
  for (let i = 100; i < 140; i++) b[i] = (b[i] + 1) % 200
  frames.push(b, b.slice())
  frames.push(new Uint8Array(W * H).map(() => Math.floor(rand() * 254)))
  const gif = new GifWriter(W, H, colors, 2)
  for (const f of frames) gif.frame(f, 7)
  const out = readGif(gif.finish())
  assert.equal(out.width, W * 2)
  assert.equal(out.frames.length, frames.length)
  // Rebuild the canvas frame by frame, the way a viewer composes them.
  const screen = new Array(W * 2 * H * 2).fill(-1)
  out.frames.forEach((f, k) => {
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++) {
        const v = f.pixels[y * f.w + x]
        if (v !== f.transparent) screen[(f.y + y) * W * 2 + f.x + x] = v
      }
    for (let y = 0; y < H * 2; y++)
      for (let x = 0; x < W * 2; x++) assert.equal(screen[y * W * 2 + x], frames[k][(y >> 1) * W + (x >> 1)])
  })
})

test('colours map to their nearest palette entry', () => {
  const map = mapper([
    [0, 0, 0],
    [255, 255, 255],
    [255, 0, 0],
  ])
  assert.deepEqual([...map(new Uint8Array([10, 10, 10, 255, 250, 240, 250, 255, 200, 30, 20, 255]))], [0, 1, 2])
})
