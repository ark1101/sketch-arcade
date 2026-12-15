// Sprites, drawn in code at one art pixel per pixel and cached: the Hookjaws,
// TIDEWATCH's machines, the pickers, salvage, cover, the five bosses and the
// faces on the radio.
import { makeCanvas, ctx2d, R, P, shade, alpha, h3, drawText, AW } from './pixel.js'
import { partBox } from './bosses.js'

const cache = new Map()
const SKINS = ['#e3b08a', '#c48a63', '#9a603e', '#6a4028']
const JACKETS = ['#c0562c', '#a8442a', '#c86a30', '#9a3e26']
const GUN = '#3a3f4a',
  GUN_HI = '#7a8390'
const TIDE = '#d8e2e6',
  TIDE_DK = '#8a9aa2',
  TEAL = '#2ec4b6',
  EYE = '#ff3b3b'

// Every sprite canvas is SW x SH with its anchor (feet, or centre for flyers)
// at (AX, AY).
const SW = 40,
  SH = 40,
  AX = 20,
  AY = 34

function person(g, kind, look, pose) {
  const skin = SKINS[look % 4]
  const jacket = JACKETS[(look >> 1) % 4]
  const aim = pose === 'aim' || pose === 'fire'
  if (kind === 'scav') {
    // A picker in a patched cloak with a sack: no weapon.
    const bx = AX - 5,
      by = AY - 21
    R(g, bx + 1, by + 6, 3, 11, '#6a5236') // sack on the back
    R(g, bx + 2, by, 6, 5, '#4e5a4a')
    R(g, bx + 3, by + 2, 4, 3, skin)
    P(g, bx + 4, by + 3, '#1a1a1a')
    P(g, bx + 6, by + 3, '#1a1a1a')
    R(g, bx + 1, by + 5, 8, 12, '#4e5a4a')
    R(g, bx + 1, by + 5, 8, 1, '#6a7a64')
    R(g, bx + 3, by + 9, 1, 6, '#3a4438')
    R(g, bx + 2, by + 17, 3, 3, '#2a2a30')
    R(g, bx + 5, by + 17, 3, 3, '#2a2a30')
    R(g, bx + 1, by + 20, 4, 2, '#15121a')
    R(g, bx + 5, by + 20, 4, 2, '#15121a')
    if (pose === 'flee') {
      R(g, bx, by - 4, 2, 7, '#4e5a4a')
      R(g, bx + 8, by - 4, 2, 7, '#4e5a4a')
      R(g, bx, by - 5, 2, 2, skin)
      R(g, bx + 8, by - 5, 2, 2, skin)
    } else {
      R(g, bx + 7, by + 7, 2, 6, '#4e5a4a')
      R(g, bx + 7, by + 12, 2, 2, skin)
    }
    return
  }
  const brute = kind === 'brute'
  const w = brute ? 14 : 10,
    h = brute ? 27 : 23
  const bx = AX - w / 2,
    by = AY - h + 1
  const cx = bx + w / 2
  // Head: a hood, goggles and the jaw mask the crew is named for.
  if (brute) {
    R(g, cx - 4, by, 8, 6, '#4a4e56')
    R(g, cx - 4, by, 8, 1, '#6a6e78')
    R(g, cx - 3, by + 2, 7, 2, '#7ff0ff')
    R(g, cx - 3, by + 4, 7, 2, '#22252c')
    for (let i = 0; i < 7; i += 2) P(g, cx - 3 + i, by + 5, '#e8e0d0')
  } else {
    R(g, cx - 2, by, 4, 1, jacket)
    R(g, cx - 3, by + 1, 6, 4, shade(jacket, -0.25))
    R(g, cx - 2, by + 2, 4, 2, skin)
    R(g, cx - 2, by + 2, 4, 1, '#7ff0ff')
    R(g, cx - 2, by + 4, 4, 1, '#22252c')
    P(g, cx - 2, by + 4, '#e8e0d0')
    P(g, cx, by + 4, '#e8e0d0')
  }
  const ty = by + (brute ? 6 : 5)
  // Torso.
  const tw = brute ? 14 : 8
  const tx = cx - tw / 2
  R(g, tx, ty, tw, brute ? 10 : 9, jacket)
  R(g, tx, ty, tw, 1, shade(jacket, 0.25))
  R(g, tx + tw - 2, ty + 1, 2, brute ? 9 : 8, shade(jacket, -0.3))
  if (brute) {
    // Armour plates over the jacket.
    R(g, tx + 2, ty + 1, 10, 6, '#5a5e66')
    R(g, tx + 2, ty + 1, 10, 1, '#8a8e98')
    R(g, tx + 6, ty + 2, 2, 4, '#3a3e46')
  } else {
    // The hook on the jacket.
    P(g, tx + 2, ty + 2, '#f0c080')
    P(g, tx + 2, ty + 3, '#f0c080')
    P(g, tx + 2, ty + 4, '#f0c080')
    P(g, tx + 3, ty + 5, '#f0c080')
    P(g, tx + 4, ty + 4, '#f0c080')
  }
  const ly = ty + (brute ? 10 : 9)
  R(g, tx, ly - 1, tw, 1, '#1a1410')
  // Legs and boots.
  const legW = brute ? 5 : 3
  R(g, cx - legW - 1, ly, legW, brute ? 8 : 7, '#2c2c3c')
  R(g, cx + 1, ly, legW, brute ? 8 : 7, '#222230')
  R(g, cx - legW - 2, AY - 1, legW + 1, 2, '#15121a')
  R(g, cx + 1, AY - 1, legW + 1, 2, '#15121a')
  // Arms and the weapon.
  const sy = ty + 1
  if (kind === 'launcher') {
    if (aim) {
      R(g, cx - 6, by + 1, 16, 4, '#3a5a3a')
      R(g, cx - 6, by + 1, 16, 1, '#5a7a5a')
      R(g, cx + 9, by + 1, 2, 4, '#1a2a1a')
      R(g, cx + 1, sy + 1, 5, 2, jacket)
      if (pose === 'fire') {
        R(g, cx + 11, by, 4, 6, '#ffe080')
        R(g, cx - 9, by + 1, 3, 4, alpha('#c8c8c8', 0.6))
      }
    } else {
      R(g, cx - 2, by - 2, 4, 14, '#3a5a3a')
      R(g, tx + tw - 1, sy, 2, 7, jacket)
    }
    R(g, tx - 1, sy, 2, 6, jacket)
    return
  }
  if (aim) {
    const gy = sy + (brute ? 1 : 0)
    R(g, cx, gy + 1, brute ? 8 : 6, 2, jacket)
    R(g, cx + (brute ? 7 : 5), gy + 1, 2, 2, skin)
    R(g, cx - 1, gy, brute ? 14 : 11, 2, GUN)
    R(g, cx + (brute ? 11 : 8), gy, 2, 1, GUN_HI)
    R(g, cx - 2, gy + 1, 3, 2, '#2a2e36')
    if (pose === 'fire') {
      const fx = cx + (brute ? 13 : 10)
      R(g, fx, gy - 1, 3, 4, '#fff2a0')
      P(g, fx + 3, gy, '#ffcf6a')
      P(g, fx + 1, gy - 2, '#ffcf6a')
      P(g, fx + 1, gy + 3, '#ffcf6a')
    }
  } else {
    R(g, tx - 1, sy, 2, 7, jacket)
    R(g, tx + tw - 1, sy, 2, 7, jacket)
    R(g, tx - 1, sy + 6, brute ? 15 : 11, 2, GUN)
  }
  R(g, tx - 1, sy, 2, 5, jacket)
}

function machine(g, kind, look, pose, frame) {
  const aim = pose === 'aim' || pose === 'fire'
  if (kind === 'diver') {
    // A TIDEWATCH water sentry: a dome on a neck, one red eye.
    const bx = AX - 5,
      by = AY - 15
    R(g, bx + 1, by, 8, 1, TIDE)
    R(g, bx, by + 1, 10, 6, TIDE)
    R(g, bx, by + 4, 10, 1, TEAL)
    R(g, bx + 6, by + 2, 3, 2, aim ? EYE : shade(EYE, -0.4))
    R(g, bx + 2, by + 7, 6, 9, TIDE_DK)
    R(g, bx + 2, by + 7, 1, 9, shade(TIDE_DK, 0.3))
    for (let j = by + 9; j < by + 16; j += 3) R(g, bx + 2, j, 6, 1, shade(TIDE_DK, -0.3))
    if (aim) {
      R(g, bx + 8, by + 5, 6, 2, GUN)
      if (pose === 'fire') R(g, bx + 14, by + 4, 3, 4, '#ffe080')
    }
    return
  }
  if (kind === 'drone' || kind === 'hunter') {
    const big = kind === 'hunter'
    const w = big ? 20 : 14
    const bx = AX - w / 2,
      by = AY - (big ? 6 : 5)
    const body = big ? '#4a4e58' : TIDE
    // Rotors spin: two frames.
    for (const rx of big ? [bx - 2, bx + w - 4] : [bx - 1, bx + w - 3]) {
      R(g, rx, by - 2, 1, 2, '#2a2e36')
      R(g, rx - 3 + (frame ? 1 : 0), by - 3, frame ? 5 : 7, 1, alpha('#c8d0d8', 0.7))
    }
    R(g, bx + 2, by, w - 4, big ? 7 : 5, body)
    R(g, bx + 2, by, w - 4, 1, shade(body, 0.3))
    R(g, bx + 3, by + (big ? 3 : 2), w - 6, 1, big ? '#ff6a3a' : TEAL)
    R(g, bx + w / 2 - 2, by + (big ? 5 : 4), 4, 2, aim ? EYE : shade(EYE, -0.45))
    if (!big) {
      // A heron's beak and legs.
      R(g, bx + w - 2, by + 2, 4, 1, TIDE_DK)
      P(g, bx + 5, by + 5, TIDE_DK)
      P(g, bx + 5, by + 6, TIDE_DK)
      P(g, bx + 8, by + 5, TIDE_DK)
      P(g, bx + 8, by + 6, TIDE_DK)
    } else {
      R(g, bx + 3, by + 7, 3, 3, GUN)
      R(g, bx + w - 6, by + 7, 3, 3, GUN)
      if (pose === 'fire') {
        R(g, bx + 3, by + 10, 3, 3, '#ffe080')
        R(g, bx + w - 6, by + 10, 3, 3, '#ffe080')
      }
    }
    if (pose === 'fire' && !big) R(g, bx + w / 2 - 1, by + 6, 3, 3, '#ffe080')
    return
  }
  if (kind === 'turret') {
    const bx = AX - 8,
      by = AY - 10
    R(g, AX - 1, 0, 2, by, '#3a3e46')
    R(g, bx + 2, by - 2, 12, 2, '#3a3e46')
    R(g, bx, by, 16, 9, '#5a5e68')
    R(g, bx, by, 16, 1, '#8a8e98')
    R(g, bx + 1, by + 3, 14, 1, TEAL)
    R(g, bx + 6, by + 5, 4, 3, aim ? EYE : shade(EYE, -0.45))
    R(g, bx + 3, by + 9, 3, 3, GUN)
    R(g, bx + 10, by + 9, 3, 3, GUN)
    if (pose === 'fire') {
      R(g, bx + 3, by + 12, 3, 3, '#ffe080')
      R(g, bx + 10, by + 12, 3, 3, '#ffe080')
    }
  }
}

function chaser(g, look, pose, ride) {
  // A Hookjaw on a jet-ski, a rail cart or a storm skimmer.
  const bx = AX - 10,
    by = AY - 19
  const hull = ride === 'cart' ? '#5a5e66' : ride === 'skimmer' ? '#2a3a4a' : '#e8e2d8'
  const trim = ride === 'cart' ? '#c8a02a' : ride === 'skimmer' ? '#ff5f8f' : '#c0562c'
  // Rider from the waist up.
  const skin = SKINS[look % 4],
    jacket = JACKETS[(look >> 1) % 4]
  R(g, bx + 7, by, 6, 4, shade(jacket, -0.25))
  R(g, bx + 8, by + 1, 4, 2, skin)
  R(g, bx + 8, by + 1, 4, 1, '#7ff0ff')
  R(g, bx + 6, by + 4, 8, 7, jacket)
  if (pose === 'aim' || pose === 'fire') {
    R(g, bx + 10, by + 5, 10, 2, GUN)
    if (pose === 'fire') R(g, bx + 20, by + 4, 3, 4, '#fff2a0')
  } else R(g, bx + 5, by + 9, 10, 2, GUN)
  // The ride.
  if (ride === 'cart') {
    R(g, bx, by + 11, 20, 7, hull)
    R(g, bx, by + 11, 20, 1, shade(hull, 0.3))
    R(g, bx, by + 14, 20, 1, trim)
    R(g, bx + 2, by + 18, 4, 2, '#1a1a1e')
    R(g, bx + 14, by + 18, 4, 2, '#1a1a1e')
  } else {
    R(g, bx, by + 12, 20, 5, hull)
    R(g, bx + 16, by + 11, 6, 3, hull)
    R(g, bx, by + 12, 20, 1, shade(hull, 0.3))
    R(g, bx, by + 15, 20, 1, trim)
    R(g, bx - 3, by + 17, 26, 2, alpha('#e8f4ff', 0.6))
  }
}

function crate(g, look) {
  const bx = AX - 7,
    by = AY - 9
  if (look % 4 === 0) {
    R(g, bx, by, 14, 9, '#5a6068')
    R(g, bx, by, 14, 1, '#8a9098')
    R(g, bx, by + 4, 14, 2, '#e8b52e')
    R(g, bx + 5, by - 1, 4, 1, '#2a2e36')
  } else if (look % 4 === 1) {
    R(g, bx, by, 14, 9, '#22262e')
    for (let i = 0; i < 3; i++) R(g, bx + 2 + i * 4, by + 2, 2, 5, '#5aff8a')
    R(g, bx, by, 14, 1, '#4a4e58')
  } else if (look % 4 === 2) {
    R(g, bx, by + 1, 14, 8, '#b83a2a')
    R(g, bx, by + 1, 14, 1, '#e85a4a')
    R(g, bx + 4, by - 1, 6, 2, '#2a2a2a')
    R(g, bx + 6, by + 4, 2, 2, '#e8e0d0')
  } else {
    R(g, bx, by, 14, 9, '#7a5a3a')
    R(g, bx, by, 14, 1, '#9a7a5a')
    R(g, bx, by + 4, 14, 1, '#5a3a22')
    R(g, bx + 6, by, 1, 9, '#5a3a22')
  }
  // The glint that says "worth something".
  P(g, bx + 1, by + 1, '#ffffff')
}

const POSES = { aim: 'aim', fired: 'fire', flee: 'flee' }

// A cached sprite canvas for an enemy as it is right now.
export function spriteFor(e, frame = 0) {
  const pose = e.kind === 'scav' && e.dead ? 'flee' : e.state === 'aim' ? 'aim' : e.state === 'fired' && e.t < 6 ? 'fire' : 'idle'
  const flash = e.flash > 0 && !e.dead
  const look = e.look | 0
  const ride = e.spec?.ride || ''
  const key = [e.kind, look, pose, flash ? 1 : 0, e.face < 0 ? 1 : 0, ride, frame & 1].join('|')
  let c = cache.get(key)
  if (c) return c
  c = makeCanvas(SW, SH)
  const g = ctx2d(c)
  if (['raider', 'brute', 'launcher', 'scav'].includes(e.kind)) person(g, e.kind, look, pose)
  else if (e.kind === 'chaser') chaser(g, look, pose, ride)
  else if (e.kind === 'crate') crate(g, look)
  else machine(g, e.kind, look, pose, frame & 1)
  if (flash) {
    g.globalCompositeOperation = 'source-atop'
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, SW, SH)
  }
  if (e.face < 0) {
    // Mirrored about the anchor, which sits in the middle of the canvas.
    const f = makeCanvas(SW, SH)
    const fg = ctx2d(f)
    fg.translate(SW, 0)
    fg.scale(-1, 1)
    fg.drawImage(c, 0, 0)
    c = f
  }
  cache.set(key, c)
  return c
}
export const SPRITE = { SW, SH, AX, AY }

// ---------- cover ----------

const PROP = {
  crate: ['#6a4a2e', '#8a6a44', '#4a3220'],
  stall: ['#5a2a3a', '#8a3a4a', '#3a1a26'],
  car: ['#3a4a5a', '#5a6a7a', '#22303a'],
  bench: ['#4a5a5a', '#6a7a7a', '#2a3434'],
  console: ['#2a323c', '#4a5664', '#1a2028'],
  tank: ['#1a2a3a', '#3a5a7a', '#0e1822'],
  rail: ['#5a6068', '#8a9098', '#3a4048'],
  planter: ['#9a969e', '#c8c4cc', '#6a6670'],
  rack: ['#1a2230', '#2a3a4a', '#0e141c'],
  barrier: ['#6a6a72', '#8a8a92', '#4a4a52'],
  pipe: ['#5a3a2a', '#8a5a3a', '#3a2418'],
}

// Cover an enemy hides behind, in screen pixels.
export function drawProp(g, p, x, y, t) {
  x = Math.round(x)
  y = Math.round(y)
  const w = Math.round(p.w),
    h = Math.round(p.h)
  if (p.style === 'water') {
    for (let i = 0; i < w; i += 2) {
      const yy = y + Math.round(Math.sin((i + t / 3) / 3))
      R(g, x + i, yy, 2, 1, i % 6 ? '#3a6a7a' : '#8ac8d8')
    }
    return
  }
  if (p.side !== 'u') {
    // A pillar or a doorway's edge.
    const c = p.style === 'rack' ? PROP.rack : ['#2a2a34', '#44444f', '#1a1a22']
    R(g, x, y, w, h, c[0])
    R(g, p.side === 'l' ? x + w - 2 : x, y, 2, h, c[1])
    R(g, p.side === 'l' ? x : x + w - 2, y, 2, h, c[2])
    if (p.style === 'rack') for (let j = y + 4; j < y + h - 2; j += 5) if (h3(x, j) < 0.5) P(g, x + 3 + (j % 7), j, '#3ff0ff')
    return
  }
  const [base, hi, dk] = PROP[p.style] || PROP.crate
  switch (p.style) {
    case 'stall':
      R(g, x, y, w, h, base)
      for (let i = 0; i < w; i += 6) R(g, x + i, y, 3, h, hi)
      R(g, x, y, w, 2, '#e8d8c0')
      break
    case 'car':
      R(g, x + 3, y - 3, w - 6, 4, dk)
      R(g, x + 5, y - 2, w - 10, 2, alpha('#7fe8ff', 0.4))
      R(g, x, y, w, h, base)
      R(g, x, y, w, 1, hi)
      R(g, x + 1, y + h - 3, 4, 3, '#ffcf6a')
      R(g, x + w - 5, y + h - 3, 4, 3, '#ff4a4a')
      R(g, x + 2, y + Math.round(h / 2), w - 4, 1, dk)
      break
    case 'console':
      R(g, x, y, w, h, base)
      R(g, x, y, w, 2, hi)
      for (let i = 3; i < w - 4; i += 7) {
        R(g, x + i, y + 3, 5, 3, '#0a1018')
        P(g, x + i + 1 + ((t >> 4) % 3), y + 4, '#3ff07a')
      }
      break
    case 'tank':
      R(g, x, y, w, h, base)
      R(g, x + 1, y + 1, w - 2, Math.max(1, h - 4), alpha('#7fe8ff', 0.35))
      R(g, x, y, w, 1, hi)
      R(g, x, y + h - 3, w, 3, dk)
      break
    case 'planter':
      for (let i = 0; i < w; i += 3) R(g, x + i, y - 3 - (h3(x + i, 3) * 4) | 0, 2, 4, '#2a6a3a')
      R(g, x, y, w, h, base)
      R(g, x, y, w, 2, hi)
      break
    case 'barrier':
      R(g, x + 2, y, w - 4, h, base)
      R(g, x, y + Math.round(h / 2), w, Math.ceil(h / 2), base)
      R(g, x + 2, y, w - 4, 1, hi)
      for (let i = 0; i < w; i += 8) R(g, x + i, y + h - 3, 4, 2, '#e8b52e')
      break
    case 'pipe':
      R(g, x, y, w, h, base)
      R(g, x, y, w, 2, hi)
      R(g, x, y + h - 2, w, 2, dk)
      R(g, x + 3, y - 1, 3, h + 2, dk)
      R(g, x + w - 6, y - 1, 3, h + 2, dk)
      break
    case 'rail':
      R(g, x, y, w, h, alpha(base, 0.85))
      R(g, x, y, w, 1, hi)
      break
    default:
      R(g, x, y, w, h, base)
      R(g, x, y, w, 1, hi)
      R(g, x, y + h - 1, w, 1, dk)
      for (let i = 4; i < w - 2; i += 9) R(g, x + i, y + 1, 1, h - 2, dk)
      R(g, x + 2, y + 2, w - 4, 1, alpha(hi, 0.5))
  }
}

// The vehicle under an enemy on a ride: a boat, a cart or a tram car.
export function drawRide(g, ride, x, y, s, slide) {
  const w = 34 * s,
    h = 12 * s
  x = Math.round(x - w / 2 + slide)
  y = Math.round(y - 6 * s)
  if (ride === 'cart' || ride === 'tram') {
    R(g, x, y, w, h, '#4a4e56')
    R(g, x, y, w, s, '#7a7e88')
    R(g, x, y + 4 * s, w, s, '#c8a02a')
    R(g, x + 3 * s, y + h, 5 * s, 2 * s, '#1a1a1e')
    R(g, x + w - 8 * s, y + h, 5 * s, 2 * s, '#1a1a1e')
  } else {
    R(g, x + 2 * s, y, w - 4 * s, h, '#3a2a24')
    R(g, x, y, w, 2 * s, '#5a4030')
    R(g, x + 4 * s, y + h - s, w - 8 * s, s, '#1a1210')
    R(g, x - 3 * s, y + h, w + 6 * s, s, alpha('#c8e0f0', 0.5))
  }
}

// The player's own cover, rising from the bottom of the screen when ducking.
export function paintCover(style) {
  const c = makeCanvas(AW, 130)
  const g = ctx2d(c)
  const [base, hi, dk] = PROP[style] || {
    hull: ['#3a2a24', '#5a4030', '#22160f'],
    cart: ['#4a4e56', '#7a7e88', '#2a2e34'],
    tram: ['#4a4e56', '#7a7e88', '#2a2e34'],
  }[style] || PROP.crate
  // A big shape with a lip, scuffs and a strip of light along the top.
  for (let y = 0; y < 130; y++) {
    const inset = y < 8 ? 0 : 0
    R(g, inset, y, AW - inset * 2, 1, y < 3 ? hi : y < 6 ? base : shade(base, -0.15 - (y / 130) * 0.4))
  }
  for (let i = 0; i < 140; i++) R(g, Math.floor(h3(i, 1) * AW), 8 + Math.floor(h3(i, 2) * 120), 2 + Math.floor(h3(i, 3) * 10), 1, alpha(dk, 0.7))
  if (style === 'hull') for (let x = 10; x < AW; x += 40) R(g, x, 3, 4, 3, '#8a7a5a')
  if (style === 'stall' || style === 'planter') for (let x = 0; x < AW; x += 16) R(g, x, 6, 8, 124, alpha(hi, 0.35))
  if (style === 'car') {
    R(g, 20, 20, AW - 40, 2, dk)
    R(g, AW / 2 - 20, 40, 40, 6, dk)
  }
  if (style === 'barrier' || style === 'pipe' || style === 'tram' || style === 'cart') for (let x = 0; x < AW; x += 20) R(g, x, 10, 10, 4, '#e8b52e')
  if (style === 'console' || style === 'rack') for (let x = 16; x < AW - 20; x += 30) R(g, x, 14, 18, 8, '#0a1018')
  return c
}

// ---------- radio faces (24 x 24) ----------

const FACES = {
  juno(g) {
    R(g, 4, 3, 16, 6, '#2a1a12')
    R(g, 5, 7, 14, 13, '#c48a63')
    R(g, 3, 6, 4, 14, '#2a1a12')
    R(g, 17, 6, 4, 10, '#2a1a12')
    R(g, 6, 8, 12, 3, '#ffb347')
    R(g, 7, 9, 4, 1, '#3a2a1a')
    R(g, 13, 9, 4, 1, '#3a2a1a')
    R(g, 10, 15, 4, 1, '#7a3a2a')
    R(g, 2, 12, 3, 7, '#3a3e46')
    R(g, 1, 13, 2, 5, '#ffb347')
    R(g, 3, 19, 18, 5, '#3a4a3a')
  },
  mags(g) {
    R(g, 4, 2, 16, 8, '#c8ccd0')
    R(g, 5, 6, 14, 14, '#9a603e')
    R(g, 4, 5, 3, 10, '#c8ccd0')
    R(g, 17, 5, 3, 10, '#c8ccd0')
    R(g, 7, 10, 3, 2, '#1a1a1a')
    R(g, 14, 10, 3, 2, '#1a1a1a')
    R(g, 6, 9, 5, 1, '#7ff0c4')
    R(g, 13, 9, 5, 1, '#7ff0c4')
    R(g, 9, 16, 6, 1, '#5a2a1a')
    R(g, 3, 19, 18, 5, '#2a5a4a')
    R(g, 11, 20, 2, 4, '#7ff0c4')
  },
  sable(g) {
    R(g, 4, 2, 16, 9, '#141018')
    R(g, 6, 6, 12, 14, '#e3b08a')
    R(g, 4, 6, 3, 15, '#141018')
    R(g, 17, 6, 3, 15, '#141018')
    R(g, 7, 10, 4, 1, '#ff5f8f')
    R(g, 13, 10, 4, 1, '#ff5f8f')
    R(g, 10, 16, 4, 1, '#a82a4a')
    R(g, 3, 20, 18, 4, '#2a1a2a')
    R(g, 8, 20, 8, 1, '#ff5f8f')
  },
  ratchet(g) {
    R(g, 3, 2, 18, 18, '#5a5e66')
    R(g, 3, 2, 18, 2, '#8a8e98')
    R(g, 5, 7, 14, 5, '#7ff0ff')
    R(g, 6, 8, 3, 2, '#c8ffff')
    R(g, 5, 13, 14, 5, '#22252c')
    for (let i = 5; i < 19; i += 2) R(g, i, 15, 1, 2, '#e8e0d0')
    R(g, 2, 19, 20, 5, '#c0562c')
  },
  tide(g) {
    R(g, 0, 0, 24, 24, '#140808')
    for (let r = 10; r > 0; r--) {
      const c = r > 7 ? '#3a1010' : r > 4 ? '#a01818' : r > 2 ? '#ff3b3b' : '#ffd0d0'
      R(g, 12 - r, 12 - Math.round(r * 0.6), r * 2, Math.round(r * 1.2), c)
    }
    R(g, 0, 11, 2, 2, '#ff3b3b')
    R(g, 22, 11, 2, 2, '#ff3b3b')
  },
}
export function face(who) {
  const key = 'face|' + who
  let c = cache.get(key)
  if (!c) {
    c = makeCanvas(24, 24)
    const g = ctx2d(c)
    R(g, 0, 0, 24, 24, '#0b0a16')
    ;(FACES[who] || FACES.juno)(g)
    cache.set(key, c)
  }
  return c
}

// ---------- bosses ----------

// Draws a boss, its parts showing their damage.
export function drawBoss(g, raid, e, t) {
  const ox = Math.round(e.x + e.dx),
    oy = Math.round(e.y + e.dy)
  const part = (id) => e.parts.find((p) => p.id === id)
  const box = (id) => partBox(raid, e, part(id)).map(Math.round)
  const hot = (id) => part(id).flash > 0
  const broken = (id) => part(id).dead
  const col = (id, c) => (hot(id) ? '#ffffff' : broken(id) ? '#1a1a1e' : c)
  const sparks = (id) => {
    if (!broken(id) || (t >> 2) % 3) return
    const [x, y, w, h] = box(id)
    P(g, x + Math.floor(h3(t, 1) * w), y + Math.floor(h3(t, 2) * h), '#ffcf6a')
  }
  const dying = e.dead
  if (dying && (t >> 1) % 2) g.globalAlpha = 0.6
  ART[e.boss](g, { ox, oy, t, e, box, col, hot, broken, sparks, part })
  g.globalAlpha = 1
}

const ART = {
  heron(g, a) {
    const { ox, oy, t, box, col, sparks, broken } = a
    // The searchlight: a soft cone sweeping the deck.
    if (!a.e.dead) {
      const bx = ox + Math.round(Math.sin(t / 50) * 40)
      for (let j = 8; j < 118; j++) {
        const u = j / 118
        const half = Math.round(2 + j * 0.24)
        const cx = Math.round(ox + (bx - ox) * u)
        g.fillStyle = `rgba(255,248,200,${0.16 * (1 - u * 0.7)})`
        g.fillRect(cx - half, oy + j, half * 2 + 1, 1)
        g.fillStyle = `rgba(255,252,230,${0.12 * (1 - u)})`
        g.fillRect(cx - Math.round(half / 3), oy + j, Math.round((half * 2) / 3) + 1, 1)
      }
    }
    // Rotor arms and the hull.
    R(g, ox - 44, oy - 10, 88, 2, '#3a3e46')
    for (const rx of [ox - 46, ox + 40]) R(g, rx - 8 + ((t >> 1) & 1) * 2, oy - 13, 14 - ((t >> 1) & 1) * 4, 1, alpha('#c8d0d8', 0.8))
    R(g, ox - 30, oy - 12, 60, 20, TIDE)
    R(g, ox - 30, oy - 12, 60, 2, '#ffffff')
    R(g, ox - 30, oy + 6, 60, 2, TIDE_DK)
    R(g, ox - 26, oy - 4, 52, 2, TEAL)
    R(g, ox + 28, oy - 2, 18, 2, TIDE_DK) // the beak
    drawText2(g, 'TW-9', ox - 22, oy - 9)
    for (const id of ['podL', 'podR']) {
      const [x, y, w, h] = box(id)
      R(g, x, y, w, h, col(id, '#5a5e68'))
      if (!broken(id)) {
        R(g, x, y, w, 1, '#8a8e98')
        for (let i = 2; i < w - 2; i += 4) R(g, x + i, y + h - 4, 2, 3, '#ff6a3a')
      }
      sparks(id)
    }
    const [ex, ey, ew, eh] = box('eye')
    const open = a.part('eye').needs.every((id) => broken(id))
    R(g, ex, ey, ew, eh, '#1a1a22')
    if (open) {
      R(g, ex + 2, ey + 2, ew - 4, eh - 4, col('eye', EYE))
      R(g, ex + 5, ey + 4, 4, 3, '#ffd0d0')
    } else for (let i = 0; i < eh; i += 3) R(g, ex, ey + i, ew, 2, '#6a6e78')
    sparks('eye')
  },

  ratchet(g, a) {
    const { ox, oy, box, col, sparks, broken, e } = a
    const crouch = e.hiding ? 16 : 0
    const y0 = oy + crouch
    // Legs and the heavy suit.
    R(g, ox - 13, y0 - 18, 10, 18 - crouch / 2, '#4a4e56')
    R(g, ox + 3, y0 - 18, 10, 18 - crouch / 2, '#42464e')
    R(g, ox - 15, y0 - 50, 30, 33, '#c0562c')
    R(g, ox - 15, y0 - 50, 30, 2, '#e07a4a')
    R(g, ox - 19, y0 - 48, 5, 20, '#5a5e66')
    R(g, ox + 14, y0 - 48, 5, 14, '#5a5e66')
    // The gun arm.
    R(g, ox + 14, y0 - 42, 16, 5, GUN)
    R(g, ox + 28, y0 - 41, 3, 3, GUN_HI)
    // Chest plates.
    for (const id of ['plateL', 'plateR']) {
      const [x, y, w, h] = box(id)
      const yy = y + crouch
      R(g, x, yy, w, h, col(id, '#7a7e88'))
      if (!broken(id)) {
        R(g, x, yy, w, 1, '#aab0ba')
        R(g, x + 2, yy + 3, w - 4, 1, '#5a5e66')
      }
      sparks(id)
    }
    // The diving helmet.
    const [hx, hy, hw, hh] = box('helmet')
    const yy = hy + crouch
    R(g, hx - 2, yy - 1, hw + 4, hh + 2, '#5a5e66')
    const open = broken('plateL') && broken('plateR')
    R(g, hx + 1, yy + 3, hw - 2, 5, open ? col('helmet', '#7ff0ff') : '#3a3e46')
    if (open) R(g, hx + 2, yy + 4, 3, 2, '#e8ffff')
    sparks('helmet')
  },

  bailiff(g, a) {
    const { ox, oy, t, box, col, sparks, broken, e } = a
    const step = Math.round(Math.sin(t / 15) * 2)
    // Legs.
    for (const [id, dx] of [['kneeL', -26], ['kneeR', 23]]) {
      const [x, y, w, h] = box(id)
      R(g, ox + dx - 5, y + h, 10, oy - y - h, '#3a3e46')
      R(g, ox + dx - 7, oy - 4, 14, 4, '#2a2e34')
      R(g, ox + dx - 4, y - 40, 8, 40, '#4a4e58')
      R(g, x, y, w, h, col(id, '#e8b52e'))
      if (!broken(id)) R(g, x + 3, y + 3, w - 6, w - 6, '#2a2a2e')
      sparks(id)
    }
    // Body.
    R(g, ox - 34, oy - 106 + step, 68, 50, TIDE)
    R(g, ox - 34, oy - 106 + step, 68, 3, '#ffffff')
    R(g, ox - 30, oy - 84 + step, 60, 3, TEAL)
    R(g, ox - 30, oy - 60 + step, 60, 4, TIDE_DK)
    drawText2(g, 'BAILIFF', ox - 14, oy - 76 + step)
    // Head and the eye.
    R(g, ox - 16, oy - 128 + step, 32, 22, '#c8d2d8')
    const [ex, ey, ew, eh] = box('eye')
    const shut = !(broken('kneeL') && broken('kneeR')) || !e.open
    R(g, ex, ey + step, ew, eh, '#1a1a22')
    if (shut) for (let i = 0; i < eh; i += 3) R(g, ex, ey + step + i, ew, 2, '#7a8088')
    else {
      R(g, ex + 2, ey + 2 + step, ew - 4, eh - 4, col('eye', EYE))
      R(g, ex + 6, ey + 4 + step, 5, 3, '#ffd0d0')
    }
    sparks('eye')
    // Missile rack and the cannon arm.
    R(g, ox - 30, oy - 124 + step, 30, 8, '#5a5e68')
    for (let i = 0; i < 3; i++) R(g, ox - 27 + i * 10, oy - 123 + step, 6, 6, '#ff6a3a')
    const [cx, cy, cw, ch] = box('cannon')
    R(g, ox + 30, oy - 104 + step, 8, 10, '#4a4e58')
    R(g, cx, cy + step, cw, ch, col('cannon', GUN))
    if (!broken('cannon')) R(g, cx + cw - 3, cy + step + 2, 3, ch - 4, GUN_HI)
    sparks('cannon')
  },

  gaff(g, a) {
    const { ox, oy, t, box, col, sparks, broken } = a
    // Rotor blur, tail boom and the hull.
    R(g, ox - 70 + ((t >> 1) & 1) * 6, oy - 22, 140 - ((t >> 1) & 1) * 12, 2, alpha('#c8d0d8', 0.7))
    R(g, ox - 2, oy - 20, 4, 6, '#2a2a30')
    R(g, ox + 40, oy - 6, 46, 6, '#2a2a34')
    R(g, ox + 82, oy - 14, 4, 14, '#2a2a34')
    R(g, ox - 46, oy - 16, 92, 30, '#2a2a34')
    R(g, ox - 46, oy - 16, 92, 2, '#4a4a56')
    R(g, ox - 40, oy + 2, 80, 2, '#ff5f8f')
    drawText2(g, 'GAFF', ox + 20, oy - 10)
    for (const id of ['podL', 'podR', 'gunL', 'gunR']) {
      const [x, y, w, h] = box(id)
      R(g, x, y, w, h, col(id, id.startsWith('pod') ? '#4a4e58' : GUN))
      if (!broken(id)) {
        if (id.startsWith('pod')) for (let i = 2; i < w - 2; i += 4) R(g, x + i, y + 3, 2, h - 6, '#ff6a3a')
        else R(g, x + 3, y + h - 2, w - 6, 3, GUN_HI)
      }
      sparks(id)
    }
    // The cockpit, and Sable in it.
    const [cx, cy, cw, ch] = box('cockpit')
    R(g, cx, cy, cw, ch, col('cockpit', alpha('#7fe8ff', 0.55)))
    R(g, cx + cw / 2 - 3, cy + 4, 6, 6, '#141018')
    R(g, cx + cw / 2 - 2, cy + 6, 4, 4, '#e3b08a')
    R(g, cx, cy, cw, 1, '#c8f0ff')
    sparks('cockpit')
  },

  warden(g, a) {
    const { ox, oy, t, box, col, sparks, broken, e } = a
    // Gantry and cables up to the top of the screen.
    R(g, 0, 2, AW, 6, '#2a2a32')
    R(g, ox - 30, 8, 4, oy - 38, '#3a3a42')
    R(g, ox + 26, 8, 4, oy - 38, '#3a3a42')
    R(g, ox - 42, oy - 30, 84, 44, '#3a3e46')
    R(g, ox - 42, oy - 30, 84, 2, '#5a5e68')
    stripesTop(g, ox - 42, oy + 10, 84, 4)
    for (const [id, dir] of [['clawL', -1], ['clawR', 1]]) {
      const [x, y, w, h] = box(id)
      R(g, x + w / 2 - 2, oy - 4, 4, y - oy + 6, '#2a2a30')
      R(g, x, y, w, h, col(id, '#e8b52e'))
      if (!broken(id)) {
        R(g, x, y + h - 6, 4, 8, '#8a6a1a')
        R(g, x + w - 4, y + h - 6, 4, 8, '#8a6a1a')
        R(g, x + 4, y + 4, w - 8, 2, '#2a2a2e')
      }
      sparks(id)
    }
    const [ex, ey, ew, eh] = box('eye')
    const open = e.open && broken('clawL') && broken('clawR')
    R(g, ex - 2, ey - 2, ew + 4, eh + 4, '#141418')
    if (!open) for (let i = 0; i < eh; i += 3) R(g, ex, ey + i, ew, 2, '#6a6e78')
    else {
      R(g, ex, ey, ew, eh, col('eye', '#a01818'))
      R(g, ex + 3, ey + 2, ew - 6, eh - 4, hotOr(a, '#ff3b3b'))
      R(g, ex + ew / 2 - 3, ey + 5, 6, 5, '#ffd0d0')
    }
    sparks('eye')
  },
}
const hotOr = (a, c) => (a.hot('eye') ? '#ffffff' : c)
function stripesTop(g, x, y, w, h) {
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) P(g, x + i, y + j, Math.floor((i + j) / 3) % 2 ? '#e8b52e' : '#15131c')
}
// Tiny lettering on a hull.
const drawText2 = (g, s, x, y) => drawText(g, s, x, y, '#5a6a72')
