// A small animated GIF writer: one shared palette, frames stored as the
// rectangle that changed since the last one, unchanged pixels transparent.

class Bytes {
  constructor() {
    this.buf = new Uint8Array(1 << 16)
    this.n = 0
  }
  room(k) {
    if (this.n + k <= this.buf.length) return
    let size = this.buf.length * 2
    while (size < this.n + k) size *= 2
    const next = new Uint8Array(size)
    next.set(this.buf.subarray(0, this.n))
    this.buf = next
  }
  byte(b) {
    this.room(1)
    this.buf[this.n++] = b
  }
  word(w) {
    this.byte(w & 255)
    this.byte((w >> 8) & 255)
  }
  text(s) {
    for (const c of s) this.byte(c.charCodeAt(0))
  }
  bytes(a) {
    this.room(a.length)
    this.buf.set(a, this.n)
    this.n += a.length
  }
  result() {
    return this.buf.slice(0, this.n)
  }
}

// GIF's variable-width LZW, packed into 255-byte sub-blocks.
function lzw(out, pixels, minSize = 8) {
  out.byte(minSize)
  const clear = 1 << minSize,
    eoi = clear + 1
  let size = minSize + 1,
    next = eoi + 1
  let table = new Map()
  const block = new Uint8Array(255)
  let used = 0,
    acc = 0,
    bits = 0
  const flush = () => {
    out.byte(used)
    out.bytes(block.subarray(0, used))
    used = 0
  }
  const emit = (code) => {
    acc |= code << bits
    bits += size
    while (bits >= 8) {
      block[used++] = acc & 255
      if (used === 255) flush()
      acc >>>= 8
      bits -= 8
    }
  }
  emit(clear)
  let code = pixels[0]
  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i]
    const key = (code << 8) | k
    const found = table.get(key)
    if (found !== undefined) {
      code = found
      continue
    }
    emit(code)
    if (next === 4096) {
      emit(clear)
      table = new Map()
      next = eoi + 1
      size = minSize + 1
    } else {
      if (next >= 1 << size) size++
      table.set(key, next++)
    }
    code = k
  }
  emit(code)
  emit(eoi)
  if (bits > 0) {
    block[used++] = acc & 255
    if (used === 255) flush()
  }
  if (used) flush()
  out.byte(0)
}

// Median cut over sampled colours (0xRRGGBB → count) down to `max` colours.
export function palette(counts, max = 255) {
  const colors = [...counts.entries()].map(([c, n]) => [(c >> 16) & 255, (c >> 8) & 255, c & 255, n])
  if (colors.length <= max) return colors.map(([r, g, b]) => [r, g, b])
  let boxes = [colors]
  const spread = (box) => {
    let best = 0,
      axis = 0
    for (let a = 0; a < 3; a++) {
      let lo = 255,
        hi = 0
      for (const c of box) {
        if (c[a] < lo) lo = c[a]
        if (c[a] > hi) hi = c[a]
      }
      if (hi - lo > best) {
        best = hi - lo
        axis = a
      }
    }
    return { best, axis }
  }
  while (boxes.length < max) {
    let pick = -1,
      score = 0,
      axis = 0
    boxes.forEach((box, i) => {
      if (box.length < 2) return
      const s = spread(box)
      const weight = box.reduce((n, c) => n + c[3], 0)
      const v = s.best * Math.sqrt(weight)
      if (v > score) {
        score = v
        pick = i
        axis = s.axis
      }
    })
    if (pick < 0) break
    const box = boxes[pick].sort((p, q) => p[axis] - q[axis])
    const half = box.reduce((n, c) => n + c[3], 0) / 2
    let run = 0,
      cut = 1
    for (; cut < box.length - 1; cut++) {
      run += box[cut - 1][3]
      if (run >= half) break
    }
    boxes.splice(pick, 1, box.slice(0, cut), box.slice(cut))
  }
  return boxes.map((box) => {
    let r = 0,
      g = 0,
      b = 0,
      n = 0
    for (const c of box) {
      r += c[0] * c[3]
      g += c[1] * c[3]
      b += c[2] * c[3]
      n += c[3]
    }
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)]
  })
}

// Maps RGBA pixels to palette indices, remembering each colour's nearest match.
export function mapper(colors) {
  const cache = new Map()
  return (rgba) => {
    const out = new Uint8Array(rgba.length / 4)
    for (let i = 0, p = 0; p < out.length; i += 4, p++) {
      const c = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]
      let k = cache.get(c)
      if (k === undefined) {
        let best = Infinity
        for (let j = 0; j < colors.length; j++) {
          const dr = colors[j][0] - rgba[i],
            dg = colors[j][1] - rgba[i + 1],
            db = colors[j][2] - rgba[i + 2]
          const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db
          if (d < best) {
            best = d
            k = j
          }
        }
        cache.set(c, k)
      }
      out[p] = k
    }
    return out
  }
}

export class GifWriter {
  // width, height: the output size; scale: each source pixel becomes scale × scale.
  constructor(width, height, colors, scale = 1) {
    this.w = width
    this.h = height
    this.scale = scale
    this.last = null
    this.out = new Bytes()
    const o = this.out
    o.text('GIF89a')
    o.word(width * scale)
    o.word(height * scale)
    o.byte(0xf7) // a 256-colour global table
    o.byte(0)
    o.byte(0)
    for (let i = 0; i < 256; i++) {
      const c = colors[i] || [0, 0, 0]
      o.byte(c[0])
      o.byte(c[1])
      o.byte(c[2])
    }
    // Loop forever.
    o.bytes([0x21, 0xff, 0x0b])
    o.text('NETSCAPE2.0')
    o.bytes([0x03, 0x01, 0x00, 0x00, 0x00])
  }

  // indices: one palette index per source pixel. delay in hundredths of a second.
  frame(indices, delay) {
    const { w, h, scale } = this
    const T = 255
    let x0 = 0,
      y0 = 0,
      x1 = w - 1,
      y1 = h - 1
    if (this.last) {
      x0 = w
      y0 = h
      x1 = -1
      y1 = -1
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x
          if (indices[i] === this.last[i]) continue
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
      if (x1 < 0) {
        // Nothing changed: stretch the previous frame instead.
        x0 = y0 = x1 = y1 = 0
      }
    }
    const rw = x1 - x0 + 1,
      rh = y1 - y0 + 1
    const px = new Uint8Array(rw * scale * rh * scale)
    let p = 0
    for (let y = y0; y <= y1; y++) {
      const row = p
      for (let x = x0; x <= x1; x++) {
        const i = y * w + x
        const v = this.last && indices[i] === this.last[i] ? T : indices[i]
        for (let s = 0; s < scale; s++) px[p++] = v
      }
      for (let s = 1; s < scale; s++) {
        px.copyWithin(p, row, row + rw * scale)
        p += rw * scale
      }
    }
    const o = this.out
    o.bytes([0x21, 0xf9, 0x04, (1 << 2) | (this.last ? 1 : 0)])
    o.word(delay)
    o.byte(T)
    o.byte(0)
    o.byte(0x2c)
    o.word(x0 * scale)
    o.word(y0 * scale)
    o.word(rw * scale)
    o.word(rh * scale)
    o.byte(0)
    lzw(o, px)
    this.last = indices
  }

  finish() {
    this.out.byte(0x3b)
    return this.out.result()
  }
}
