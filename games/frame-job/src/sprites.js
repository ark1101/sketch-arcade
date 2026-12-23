// Pixel people, drawn in code. Each sprite is 16x22 art pixels inside a one-pixel
// border for its outline. The feet sit on the bottom edge, centred, so a sprite
// drawn at (x - 9, y - 22) stands on the point (x, y).
import { makeCanvas, ctx2d, shade, INK } from './pixel.js'

export const SPRITE_W = 18
export const SPRITE_H = 24

const cache = new Map()

// down: toward the viewer, up: away, side: facing right (left is mirrored).
export function facing(a) {
  const dx = Math.cos(a),
    dy = Math.sin(a)
  if (Math.abs(dx) > Math.abs(dy) * 1.1) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

function outline(c, color) {
  const g = c.getContext('2d')
  const { width: w, height: h } = c
  const img = g.getImageData(0, 0, w, h)
  const a = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? img.data[(y * w + x) * 4 + 3] : 0)
  g.fillStyle = color
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!a(x, y) && (a(x - 1, y) || a(x + 1, y) || a(x, y - 1) || a(x, y + 1))) g.fillRect(x, y, 1, 1)
}

function make(draw) {
  const c = makeCanvas(SPRITE_W, SPRITE_H)
  const g = ctx2d(c)
  const R = (x, y, w, h, color) => {
    g.fillStyle = color
    g.fillRect(x + 1, y + 1, w, h)
  }
  draw(R)
  outline(c, INK)
  return c
}

function mirror(src) {
  const c = makeCanvas(src.width, src.height)
  const g = ctx2d(c)
  g.scale(-1, 1)
  g.drawImage(src, -src.width, 0)
  return c
}

// ---------- legs, shared by everyone ----------

function legsFront(R, f, L, LD, S) {
  R(5, 15, 6, 1, L)
  const left = f === 3 ? 'up' : 'down',
    right = f === 1 ? 'up' : 'down'
  if (left === 'down') {
    R(5, 16, 3, 4, L)
    R(4, 20, 4, 1, S)
  } else {
    R(5, 16, 3, 3, LD)
    R(4, 19, 4, 1, S)
  }
  if (right === 'down') {
    R(8, 16, 3, 4, L)
    R(8, 20, 4, 1, S)
  } else {
    R(8, 16, 3, 3, LD)
    R(8, 19, 4, 1, S)
  }
  R(7, 16, 1, 3, LD)
}

function legsSide(R, f, L, LD, S) {
  if (f % 2 === 0) {
    R(7, 15, 3, 5, L)
    R(7, 15, 1, 5, LD)
    R(7, 20, 4, 1, S)
    return
  }
  // Stride: the far leg first, darker, then the near leg.
  const fwd = f === 1
  const far = fwd ? -1 : 1
  R(far < 0 ? 6 : 8, 15, 2, 2, LD)
  R(far < 0 ? 5 : 9, 17, 2, 3, LD)
  R(far < 0 ? 4 : 9, 20, 3, 1, S)
  R(fwd ? 8 : 6, 15, 2, 2, L)
  R(fwd ? 9 : 5, 17, 2, 3, L)
  R(fwd ? 9 : 4, 20, 3, 1, S)
}

// ---------- the guard ----------

const G = {
  uni: '#3a5fd0',
  uniL: '#5f86f2',
  uniD: '#284395',
  pants: '#1f2a52',
  pantsD: '#141b38',
  shoe: '#0c0c12',
  cap: '#1b2547',
  capL: '#2f4078',
  brim: '#0f152c',
  gold: '#f2c14e',
  belt: '#121626',
  hair: '#2b1d14',
  eye: '#15151f',
  torch: '#3d424f',
  lamp: '#fff2a8',
}

function guard(R, dir, f, skin) {
  const b = f % 2
  const skS = shade(skin, -0.2)
  if (dir === 'side') {
    legsSide(R, f, G.pants, G.pantsD, G.shoe)
    R(5, 9 + b, 6, 6, G.uni)
    R(5, 9 + b, 1, 6, G.uniD)
    R(9, 10 + b, 1, 3, G.uniL)
    R(9, 10 + b, 1, 1, G.gold)
    R(5, 14 + b, 6, 1, G.belt)
    R(9, 14 + b, 1, 1, G.gold)
    // The flashlight arm points the way they look.
    R(7, 10 + b, 2, 2, G.uniD)
    R(9, 11 + b, 2, 1, G.uniD)
    R(11, 11 + b, 1, 1, skin)
    R(12, 10 + b, 2, 2, G.torch)
    R(14, 10 + b, 1, 2, G.lamp)
    // Head and cap in profile.
    R(5, 5 + b, 6, 3, skin)
    R(6, 8 + b, 4, 1, skin)
    R(4, 5 + b, 2, 3, G.hair)
    R(7, 6 + b, 1, 1, skS)
    R(9, 6 + b, 1, 1, G.eye)
    R(11, 7 + b, 1, 1, skin)
    R(5, 1 + b, 5, 1, G.cap)
    R(4, 2 + b, 7, 2, G.cap)
    R(5, 1 + b, 2, 1, G.capL)
    R(9, 2 + b, 1, 1, G.gold)
    R(4, 4 + b, 10, 1, G.brim)
    return
  }
  legsFront(R, f, G.pants, G.pantsD, G.shoe)
  const la = f === 1 ? -1 : f === 3 ? 1 : 0
  // Arms swing opposite to the legs.
  R(3, 10 + b, 1, 4 + la, G.uniD)
  R(3, 14 + b + la, 1, 1, skin)
  R(12, 10 + b, 1, 4 - la, G.uniD)
  R(12, 14 + b - la, 1, 1, skin)
  R(4, 9 + b, 8, 6, G.uni)
  R(11, 9 + b, 1, 6, G.uniD)
  R(4, 14 + b, 8, 1, G.belt)
  R(7, 14 + b, 2, 1, G.gold)
  if (dir === 'down') {
    R(5, 10 + b, 1, 3, G.uniL)
    R(9, 10 + b, 1, 1, G.gold)
    R(7, 9 + b, 2, 1, '#dfe4f2')
    R(12, 15 + b - la, 2, 2, G.torch)
    R(12, 17 + b - la, 2, 1, G.lamp)
    R(4, 5 + b, 8, 3, skin)
    R(5, 8 + b, 6, 1, skin)
    R(11, 5 + b, 1, 3, skS)
    R(3, 6 + b, 1, 1, skS)
    R(12, 6 + b, 1, 1, skS)
    R(6, 6 + b, 1, 1, G.eye)
    R(9, 6 + b, 1, 1, G.eye)
    R(5, 1 + b, 6, 1, G.cap)
    R(4, 2 + b, 8, 2, G.cap)
    R(5, 1 + b, 2, 1, G.capL)
    R(7, 2 + b, 2, 1, G.gold)
    R(3, 4 + b, 10, 1, G.brim)
  } else {
    R(6, 9 + b, 4, 1, G.uniD)
    R(7, 10 + b, 1, 4, G.uniD)
    R(4, 5 + b, 8, 2, G.hair)
    R(5, 7 + b, 6, 1, G.hair)
    R(6, 8 + b, 4, 1, skS)
    R(3, 5 + b, 1, 1, skS)
    R(12, 5 + b, 1, 1, skS)
    R(5, 1 + b, 6, 1, G.cap)
    R(4, 2 + b, 8, 2, G.cap)
    R(5, 1 + b, 2, 1, G.capL)
    R(4, 4 + b, 8, 1, G.brim)
  }
}

// ---------- the thief ----------

const K = {
  suit: '#2f3048',
  suitL: '#565a80',
  suitD: '#1f2032',
  stripe: '#aeb2cc',
  pants: '#23243a',
  pantsD: '#171828',
  shoe: '#0a0a12',
  glove: '#3c3e5a',
  beanie: '#26273c',
  beanieL: '#50547a',
  fold: '#3c3f5c',
  mask: '#8b6cff',
  maskD: '#6249d0',
  eye: '#f6f3ea',
  skin: '#e2b48c',
  skinD: '#bf8c66',
  hair: '#1a1410',
  sack: '#8c6a43',
  sackL: '#b08a5a',
  sackD: '#5f4529',
  tie: '#d8c8a0',
  gold: '#f2c14e',
}

function sack(R, x, y, w, h, loot) {
  R(x + 1, y, w - 2, 1, K.sack)
  R(x, y + 1, w, h - 2, K.sack)
  R(x + 1, y + h - 1, w - 2, 1, K.sackD)
  R(x, y + 1, 1, h - 3, K.sackL)
  R(x + w - 1, y + 2, 1, h - 3, K.sackD)
  R(x + 1, y + 1, 1, 1, K.sackL)
  // A gold frame corner sticks out once there is loot.
  if (loot > 0) {
    R(x + 1, y - 1, 3, 1, K.gold)
    R(x + 1, y - 1, 1, 2, K.gold)
  } else R(x + Math.floor(w / 2) - 1, y, 2, 1, K.tie)
}

function thief(R, dir, f, loot) {
  const b = f % 2
  const n = Math.min(3, loot)
  if (dir === 'side') {
    legsSide(R, f, K.pants, K.pantsD, K.shoe)
    R(5, 9 + b, 6, 6, K.suit)
    R(5, 11 + b, 6, 1, K.stripe)
    R(9, 10 + b, 1, 3, K.suitL)
    R(5, 14 + b, 6, 1, K.suitD)
    const sw = f === 1 ? 1 : f === 3 ? -1 : 0
    R(7 + sw, 10 + b, 2, 3, K.suitD)
    R(7 + sw * 2, 13 + b, 2, 1, K.glove)
    const w = 4 + n,
      h = 5 + n
    sack(R, 6 - w, 8 + b - n, w, h, n)
    R(5, 9 + b, 1, 2, K.tie)
    R(5, 5 + b, 6, 3, K.skin)
    R(6, 8 + b, 4, 1, K.skinD)
    R(11, 7 + b, 1, 1, K.skin)
    R(4, 5 + b, 2, 3, K.hair)
    R(5, 5 + b, 7, 2, K.mask)
    R(5, 6 + b, 7, 1, K.maskD)
    R(9, 5 + b, 1, 1, K.eye)
    R(2, 5 + b, 3, 1, K.mask)
    R(2, 6 + b, 2, 1, K.maskD)
    R(5, 1 + b, 5, 1, K.beanie)
    R(4, 2 + b, 7, 2, K.beanie)
    R(5, 1 + b, 2, 1, K.beanieL)
    R(4, 4 + b, 7, 1, K.fold)
    return
  }
  legsFront(R, f, K.pants, K.pantsD, K.shoe)
  const la = f === 1 ? -1 : f === 3 ? 1 : 0
  const w = dir === 'down' ? 3 + n : 5 + n,
    h = dir === 'down' ? 4 + n : 5 + n
  if (dir === 'down') sack(R, 11, 7 + b - n, w, h, n)
  R(3, 10 + b, 1, 4 + la, K.suitD)
  R(3, 14 + b + la, 1, 1, K.glove)
  R(12, 10 + b, 1, 4 - la, K.suitD)
  R(12, 14 + b - la, 1, 1, K.glove)
  R(4, 9 + b, 8, 6, K.suit)
  R(4, 10 + b, 8, 1, K.stripe)
  R(4, 12 + b, 8, 1, K.stripe)
  R(11, 9 + b, 1, 6, K.suitD)
  R(4, 14 + b, 8, 1, K.suitD)
  if (dir === 'down') {
    R(5, 10 + b, 1, 3, K.suitL)
    R(11, 9 + b, 1, 2, K.tie)
    R(4, 5 + b, 8, 3, K.skin)
    R(5, 8 + b, 6, 1, K.skinD)
    R(4, 5 + b, 8, 2, K.mask)
    R(4, 6 + b, 8, 1, K.maskD)
    R(6, 5 + b, 1, 1, K.eye)
    R(9, 5 + b, 1, 1, K.eye)
    R(5, 1 + b, 6, 1, K.beanie)
    R(4, 2 + b, 8, 2, K.beanie)
    R(5, 1 + b, 2, 1, K.beanieL)
    R(4, 4 + b, 8, 1, K.fold)
  } else {
    sack(R, 8 - Math.ceil(w / 2), 8 + b - Math.floor(n / 2), w, h, n)
    R(4, 9 + b, 1, 1, K.tie)
    R(4, 5 + b, 8, 1, K.mask)
    R(7, 5 + b, 2, 2, K.maskD)
    R(9, 6 + b, 1, 2, K.mask)
    R(4, 6 + b, 8, 1, K.hair)
    R(5, 7 + b, 6, 2, K.skinD)
    R(5, 1 + b, 6, 1, K.beanie)
    R(4, 2 + b, 8, 2, K.beanie)
    R(5, 1 + b, 2, 1, K.beanieL)
    R(4, 4 + b, 8, 1, K.fold)
  }
}

// Two poses of their own: arms out to take a painting down (seen from behind,
// the picture is drawn over them), and hands up.
function thiefPosed(R, pose, loot) {
  const n = Math.min(3, loot)
  legsFront(R, 0, K.pants, K.pantsD, K.shoe)
  if (pose === 'caught') {
    // The sack lands on the floor beside them.
    sack(R, 12, 14 - n, 4, 6 + n, n)
    R(2, 4, 2, 6, K.suitD)
    R(12, 4, 2, 6, K.suitD)
    R(2, 2, 2, 2, K.glove)
    R(12, 2, 2, 2, K.glove)
    R(1, 2, 1, 1, K.suitL)
    R(14, 2, 1, 1, K.suitL)
  } else {
    sack(R, 11, 7 - n, 3 + n, 4 + n, n)
    R(2, 10, 2, 3, K.suitD)
    R(12, 10, 2, 3, K.suitD)
    R(1, 12, 2, 2, K.glove)
    R(13, 12, 2, 2, K.glove)
  }
  R(4, 9, 8, 6, K.suit)
  R(4, 10, 8, 1, K.stripe)
  R(4, 12, 8, 1, K.stripe)
  R(4, 14, 8, 1, K.suitD)
  R(5, 10, 1, 3, K.suitL)
  R(4, 5, 8, 3, K.skin)
  R(5, 8, 6, 1, K.skinD)
  R(4, 5, 8, 2, K.mask)
  R(4, 6, 8, 1, K.maskD)
  // Eyes wide.
  const tall = pose === 'caught' ? 2 : 1
  R(6, 5, 1, tall, K.eye)
  R(9, 5, 1, tall, K.eye)
  if (pose === 'caught') R(7, 8, 2, 1, '#5a2a24')
  R(5, 1, 6, 1, K.beanie)
  R(4, 2, 8, 2, K.beanie)
  R(5, 1, 2, 1, K.beanieL)
  R(4, 4, 8, 1, K.fold)
}

// ---------- lookup ----------

function sprite(kind, dir, f, extra) {
  const key = kind + ':' + dir + ':' + f + ':' + extra
  let c = cache.get(key)
  if (c) return c
  if (dir === 'left') c = mirror(sprite(kind, 'right', f, extra))
  else {
    const d = dir === 'right' ? 'side' : dir
    c = make((R) => (kind === 'guard' ? guard(R, d, f, extra) : thief(R, d, f, extra)))
  }
  cache.set(key, c)
  return c
}

export const guardSprite = (a, f, skin) => sprite('guard', facing(a), f, skin)
export const thiefSprite = (a, f, loot) => sprite('thief', facing(a), f, loot)

export function thiefPose(pose, loot) {
  const key = 'pose:' + pose + ':' + loot
  let c = cache.get(key)
  if (!c) cache.set(key, (c = make((R) => thiefPosed(R, pose, loot))))
  return c
}

// A one-pixel ring of colour hugging a sprite's outline, so the player always
// finds the thief. The halo is two pixels larger each way: draw it at (x - 10, y - 23).
const halos = new WeakMap()
export function halo(src, color) {
  let byColor = halos.get(src)
  if (!byColor) halos.set(src, (byColor = new Map()))
  let c = byColor.get(color)
  if (c) return c
  c = makeCanvas(src.width + 2, src.height + 2)
  const g = ctx2d(c)
  g.drawImage(src, 1, 1)
  const img = g.getImageData(0, 0, c.width, c.height)
  const a = (x, y) => (x >= 0 && y >= 0 && x < c.width && y < c.height ? img.data[(y * c.width + x) * 4 + 3] : 0)
  g.clearRect(0, 0, c.width, c.height)
  g.fillStyle = color
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (!a(x, y) && (a(x - 1, y) || a(x + 1, y) || a(x, y - 1) || a(x, y + 1))) g.fillRect(x, y, 1, 1)
  byColor.set(color, c)
  return c
}
