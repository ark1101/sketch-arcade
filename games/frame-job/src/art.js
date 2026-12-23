// The paintings. Each has a title in the level ("Comet at Dusk", "Portrait of a
// Beekeeper", "Study in Rose"), and here that title gets the picture it deserves:
// 28x18 pixels for the results, softened to 14x9 to hang on the wall.
import { makeCanvas, ctx2d, R, h3, hashStr, rgb, shade, INK } from './pixel.js'

export const ART_W = 28
export const ART_H = 18

// "Portrait of a Astronomer" is how the level spells it. Read it out properly.
export const niceTitle = (title) => title.replace(/\b([Aa]) (?=[AEIOU])/g, '$1n ')

// ---------- the light in the picture ----------

// a, b, c: the sky from top to horizon. sun, land, dark (things against the
// light), sea and glow (lamps, windows, the light on the water).
const LIGHTS = {
  Dusk: { a: '#4b2f6b', b: '#b4506e', c: '#f39a5c', sun: '#ffd98a', land: '#4a3557', dark: '#2a1c3a', sea: '#7a466f', glow: '#ffc46b' },
  Dawn: { a: '#6a8fc0', b: '#f0b0a0', c: '#ffe3b0', sun: '#fff6d8', land: '#7a7f8f', dark: '#454a66', sea: '#a8b4c8', glow: '#ffe9b8' },
  Noon: { a: '#5aa6e0', b: '#8cc8ee', c: '#d6eefa', sun: '#fffbe0', land: '#6fae5e', dark: '#3f6e4a', sea: '#3f86b8', glow: '#ffffff' },
  Midnight: { a: '#0f1638', b: '#1c2a5c', c: '#33468a', sun: '#eef2ff', land: '#18204a', dark: '#090d22', sea: '#1d2f6a', glow: '#ffe08a' },
  Quiet: { a: '#8fb0b0', b: '#b8ccc4', c: '#e2e4d2', sun: '#fbf6e2', land: '#7f9a86', dark: '#4e6660', sea: '#9cbcbc', glow: '#fff3cf' },
  Drowned: { a: '#0e4a52', b: '#1a6a6c', c: '#3a9a8c', sun: '#a8f0d0', land: '#17565a', dark: '#07303a', sea: '#1f7a78', glow: '#b8ffd8' },
  Golden: { a: '#c07a28', b: '#e8a83c', c: '#ffdc80', sun: '#fff8d0', land: '#a86a24', dark: '#5e3614', sea: '#d89a3c', glow: '#fff2a8' },
  Sleeping: { a: '#34305e', b: '#5a4f86', c: '#9a86b4', sun: '#f4e8ff', land: '#4a4270', dark: '#231f42', sea: '#5f5a94', glow: '#ffdca0' },
  Borrowed: { a: '#a89070', b: '#c8b08c', c: '#e8d8b4', sun: '#fff4d8', land: '#8a7452', dark: '#4e3e2a', sea: '#b09a78', glow: '#ffecb8' },
  Last: { a: '#5a1c2c', b: '#b03a30', c: '#f0803c', sun: '#ffd070', land: '#5a2430', dark: '#260c18', sea: '#8a3038', glow: '#ffb050' },
  Distant: { a: '#a8bcd4', b: '#c8d4e0', c: '#eceef0', sun: '#ffffff', land: '#9aaabe', dark: '#6a7a94', sea: '#b4c6d6', glow: '#fff8dc' },
  Paper: { a: '#e8d8bc', b: '#f0e4cc', c: '#faf4e4', sun: '#e8806a', land: '#b8c4a0', dark: '#5a6a7a', sea: '#a8c8cc', glow: '#ffd98a' },
}
const HUES = {
  Ochre: ['#6a4312', '#a86c1e', '#d99a34', '#f0c878', '#fbe9c4'],
  Cobalt: ['#10205c', '#1f3f9a', '#3a68d0', '#86a8ee', '#dfe8fc'],
  Vermilion: ['#5c1410', '#a42a1c', '#e04a30', '#f5927a', '#fde0d4'],
  Umber: ['#2e1c12', '#54341f', '#7e5434', '#b08a62', '#e6d2b4'],
  Viridian: ['#0c3a30', '#17604e', '#2f8f74', '#7cc4a8', '#daf2e4'],
  Rose: ['#5c1c3a', '#a03a64', '#dc6a94', '#f4a8c0', '#fde6ee'],
  Indigo: ['#1a1440', '#33287a', '#5446b0', '#9488dc', '#e2defa'],
  Saffron: ['#6e3404', '#c06408', '#f39a1c', '#ffc860', '#fff0c8'],
}

// ---------- brushes ----------

function sky(P, l, to = 18) {
  const n = Math.ceil(to / 3)
  P(0, 0, 28, 18, l.c)
  P(0, 0, 28, n, l.a)
  P(0, n, 28, n, l.b)
  P(0, n * 2, 28, to - n * 2, l.c)
  // Broken edges between the bands, as a brush would leave them.
  for (let x = 0; x < 28; x++) {
    if (h3(x, 3) < 0.45) P(x, n, 1, 1, l.a)
    if (h3(x, 5) < 0.45) P(x, n * 2, 1, 1, l.b)
  }
}
function blend(a, b, k) {
  const [p, q] = [rgb(a), rgb(b)]
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('')
}
const nightly = (l) => l === LIGHTS.Midnight || l === LIGHTS.Sleeping || l === LIGHTS.Dusk
function stars(P, l, to = 8) {
  if (nightly(l)) for (let k = 0; k < 9; k++) P(Math.floor(h3(k, 11) * 28), Math.floor(h3(k, 12) * to), 1, 1, k % 3 ? '#aab4e0' : l.sun)
}
function disc(P, cx, cy, r, color) {
  for (let y = -Math.ceil(r); y <= r; y++)
    for (let x = -Math.ceil(r); x <= r; x++) if (x * x + y * y <= r * r + (r >= 2 ? 1.1 : 0.6)) P(cx + x, cy + y, 1, 1, color)
}
function hills(P, base, h, color, k = 0) {
  for (let x = 0; x < 28; x++) {
    const y = Math.round(base - h * (0.5 + 0.5 * Math.sin(x * 0.32 + k)))
    P(x, y, 1, 18 - y, color)
  }
}
function water(P, l, y, sunX) {
  P(0, y, 28, 18 - y, l.sea)
  for (let j = y; j < 18; j++)
    for (let x = 0; x < 28; x++) {
      const n = h3(x >> 1, j, 21)
      if (Math.abs(x - sunX) < 1 + (j - y) * 0.7 && n < 0.6) P(x, j, 1, 1, l.sun)
      else if (n < 0.16) P(x, j, 2, 1, shade(l.sea, 0.2))
      else if (n > 0.86) P(x, j, 2, 1, shade(l.sea, -0.2))
    }
}

// ---------- what's in it ----------

const SCENES = {
  Harbor(P, l) {
    sky(P, l, 11)
    stars(P, l)
    disc(P, 21, 6, 2, l.sun)
    water(P, l, 10, 21)
    P(0, 9, 12, 1, shade(l.land, -0.1))
    P(1, 6, 3, 3, l.land)
    P(5, 7, 4, 2, l.land)
    P(2, 7, 1, 1, l.glow)
    // Two boats at their moorings.
    for (const [x, y, h] of [[6, 13, 9], [15, 15, 11]]) {
      P(x - 3, y, 8, 1, l.dark)
      P(x - 2, y + 1, 6, 1, l.dark)
      P(x - 3, y, 8, 1, shade(l.dark, 0.25))
      P(x, y - h, 1, h, l.dark)
      for (let k = 0; k < h - 2; k++) P(x + 1, y - h + 1 + k, Math.max(1, Math.round(k * 0.5)), 1, k % 4 === 3 ? shade(l.c, -0.12) : shade(l.c, 0.3))
    }
  },
  Orchard(P, l) {
    sky(P, l, 11)
    stars(P, l, 5)
    disc(P, 4, 3, 2, l.sun)
    hills(P, 10, 3, shade(l.land, 0.12), 1)
    P(0, 11, 28, 7, l.land)
    // Leaves catch the light on one side and carry fruit all over.
    const leaf = blend(l.land, '#3f8a48', 0.55),
      leafL = blend(l.c, '#7cc85a', 0.6),
      leafD = blend(l.dark, '#1f5a34', 0.5)
    const tree = (x, y, r) => {
      P(x, y, 1, r + 3, l.dark)
      disc(P, x, y, r, leafD)
      disc(P, x, y - 1, r, leaf)
      disc(P, x - 1, y - 2, r - 1, leafL)
      for (let k = 0; k < r * 2; k++) P(x - r + 1 + Math.floor(h3(x, k) * (r * 2 - 1)), y - r + 1 + Math.floor(h3(k, x) * r * 1.6), 1, 1, k % 2 ? '#ffd35a' : '#ea5440')
    }
    tree(2, 7, 2)
    tree(14, 7, 2)
    tree(25, 7, 2)
    tree(8, 11, 3)
    tree(20, 11, 3)
  },
  Lighthouse(P, l) {
    sky(P, l, 13)
    stars(P, l, 9)
    water(P, l, 12, 24)
    // Its light goes out over the sea.
    for (let x = 12; x < 28; x++) {
      const w = Math.round((x - 11) * 0.22)
      P(x, 4 - w, 1, 1 + w * 2, x % 2 ? l.glow : shade(l.b, 0.35))
    }
    for (let x = 0; x < 7; x++) if (x % 2) P(x, 4, 1, 1, l.glow)
    P(3, 13, 12, 5, l.dark)
    P(5, 12, 8, 1, l.dark)
    P(1, 15, 16, 3, shade(l.dark, 0.1))
    const white = '#f2ece0'
    for (let y = 6; y < 13; y++) P(8, y, 3, 1, Math.floor((y - 6) / 2) % 2 ? '#c8443a' : white)
    P(7, 10, 5, 3, white)
    P(7, 11, 5, 1, '#c8443a')
    P(7, 5, 5, 1, l.dark)
    P(8, 3, 3, 2, l.glow)
    P(8, 2, 3, 1, '#c8443a')
  },
  Garden(P, l) {
    sky(P, l, 8)
    stars(P, l, 5)
    disc(P, 22, 3, 2, l.sun)
    P(0, 7, 28, 4, l.dark)
    for (let x = 0; x < 28; x += 4) disc(P, x + 1, 7, 1.6, l.dark)
    P(0, 10, 28, 8, l.land)
    // A path to a little arch, with a fountain on the way.
    for (let y = 9; y < 18; y++) P(13 - Math.floor((y - 8) / 2), y, 2 + Math.floor((y - 8) / 2) * 2, 1, shade(l.c, y % 2 ? 0.1 : 0))
    P(11, 4, 1, 6, l.dark)
    P(16, 4, 1, 6, l.dark)
    P(12, 3, 4, 1, l.dark)
    P(12, 5, 4, 4, l.c)
    const petals = ['#f06a7a', '#ffd35a', '#f6f0ff', '#b07af0']
    for (let k = 0; k < 34; k++) {
      const x = Math.floor(h3(k, 31) * 28),
        y = 11 + Math.floor(h3(k, 32) * 7)
      if (Math.abs(x - 13.5) < 2 + (y - 8) / 2) continue
      P(x, y, 1, 1, petals[k % 4])
    }
  },
  Violin(P, l) {
    P(0, 0, 28, 18, l.b)
    for (let x = 0; x < 28; x += 3) P(x, 0, 1, 13, shade(l.b, -0.08))
    P(0, 13, 28, 5, l.land)
    P(0, 13, 28, 1, l.dark)
    const V = '#b8622a',
      VL = '#e0924a',
      VD = '#7a3a18'
    // Lying on its side, with the bow across it.
    disc(P, 7, 10, 4, VD)
    disc(P, 7, 9, 4, V)
    disc(P, 14, 9, 3, V)
    P(10, 8, 2, 3, V)
    P(10, 5, 1, 1, l.b)
    disc(P, 6, 7, 1, VL)
    P(13, 7, 2, 1, VL)
    P(8, 7, 2, 1, VD)
    P(8, 11, 2, 1, VD)
    P(12, 9, 12, 1, '#2a1a14')
    P(5, 9, 18, 1, '#3a241a')
    P(24, 8, 2, 3, VD)
    P(23, 7, 1, 1, '#1a100c')
    P(23, 11, 1, 1, '#1a100c')
    for (let k = 0; k < 20; k++) P(4 + k, 16 - Math.floor(k / 5), 1, 1, k < 2 ? '#1a100c' : '#e8d8b0')
  },
  Staircase(P, l) {
    P(0, 0, 28, 18, l.a)
    for (let x = 0; x < 28; x += 4) P(x, 0, 1, 18, shade(l.a, 0.08))
    // Up to a door left open on the light.
    P(19, 0, 7, 8, l.dark)
    P(20, 1, 5, 7, l.sun)
    P(20, 1, 2, 7, l.c)
    for (let k = 0; k < 8; k++) {
      const x = 18 - k * 2.5
      P(Math.round(x), 8 + k, 28, 1, shade(l.c, -0.06 * k))
      P(Math.round(x), 9 + k, 28, 1, shade(l.land, -0.05 * k))
    }
    for (let k = 0; k < 7; k++) P(16 - Math.round(k * 2.5), 4 + k, 1, 5, l.dark)
    for (let x = 0; x < 18; x++) P(x, 10 - Math.floor(x * 0.4), 1, 1, l.glow)
  },
  Comet(P, l) {
    sky(P, l, 16)
    for (let k = 0; k < 14; k++) P(Math.floor(h3(k, 41) * 28), Math.floor(h3(k, 42) * 11), 1, 1, shade(l.sun, -0.2))
    for (let k = 0; k < 17; k++) {
      const x = 9 + k,
        y = 9 - Math.floor(k * 0.5)
      const w = 1 + Math.floor(k / 5)
      P(x, y - w + 1, 1, w * 2 - 1, k < 6 ? l.sun : k < 12 ? shade(l.c, 0.3) : l.c)
    }
    disc(P, 8, 9, 2, l.sun)
    P(7, 8, 1, 1, '#ffffff')
    hills(P, 17, 3, l.land, 0.5)
    hills(P, 18, 2, l.dark, 3)
    P(4, 15, 2, 2, l.dark)
    P(4, 16, 1, 1, l.glow)
  },
  Ferry(P, l) {
    sky(P, l, 10)
    stars(P, l, 6)
    disc(P, 4, 6, 2, l.sun)
    hills(P, 10, 2, shade(l.land, 0.15), 2)
    water(P, l, 10, 4)
    for (let k = 0; k < 6; k++) P(17 + k, 2 - Math.floor(k / 3) + (k % 2), 2, 1, shade(l.b, 0.35))
    P(15, 3, 2, 4, '#c8443a')
    P(15, 3, 2, 1, l.dark)
    P(9, 7, 13, 2, '#f2ece0')
    P(11, 5, 4, 2, '#f2ece0')
    for (let x = 10; x < 21; x += 2) P(x, 7, 1, 1, l.glow)
    P(12, 5, 2, 1, l.glow)
    P(6, 9, 19, 2, l.dark)
    P(7, 11, 17, 1, shade(l.dark, 0.2))
    P(5, 12, 21, 1, shade(l.sea, 0.35))
  },
  Window(P, l) {
    P(0, 0, 28, 18, shade(l.dark, 0.1))
    for (let y = 1; y < 18; y += 3) for (let x = y % 2; x < 28; x += 4) P(x, y, 1, 1, shade(l.dark, 0.25))
    // The view, four panes of it.
    P(7, 1, 14, 14, '#e8dcc4')
    P(8, 2, 12, 12, l.b)
    P(8, 2, 12, 4, l.a)
    P(8, 9, 12, 2, l.c)
    P(16, 3, 3, 3, l.sun)
    P(8, 11, 12, 3, l.land)
    P(10, 9, 2, 3, l.dark)
    P(11, 10, 1, 1, l.glow)
    P(13, 2, 2, 12, '#e8dcc4')
    P(8, 7, 12, 1, '#e8dcc4')
    P(5, 15, 18, 1, '#c8b898')
    // Curtains, and a plant on the sill.
    for (const [x, d] of [[3, 0], [21, 1]]) for (let k = 0; k < 4; k++) P(x + k, 0, 1, 16 - (d ? k : 3 - k), k % 2 ? '#a83a4a' : '#c85060')
    P(16, 13, 3, 2, '#b8643a')
    P(15, 11, 2, 2, '#4a9a5a')
    P(18, 10, 2, 3, '#5fb46a')
  },
  Fox(P, l) {
    sky(P, l, 11)
    stars(P, l, 6)
    disc(P, 23, 4, 2, l.sun)
    hills(P, 13, 3, l.land, 2.4)
    P(0, 14, 28, 4, shade(l.land, -0.18))
    for (let x = 0; x < 28; x += 3) P(x, 13, 1, 2, shade(l.land, 0.15))
    const F = '#e07a2c',
      D = '#a8501a',
      W = '#fbf0dc'
    // Sitting up, tail round its feet.
    P(9, 9, 5, 7, F)
    P(8, 11, 7, 5, F)
    P(13, 10, 2, 6, D)
    P(9, 11, 2, 4, W)
    P(15, 13, 5, 3, F)
    P(18, 12, 3, 2, F)
    P(20, 12, 2, 2, W)
    P(6, 5, 7, 4, F)
    P(5, 7, 2, 2, W)
    P(4, 7, 1, 1, '#2a1a14')
    P(7, 8, 4, 1, W)
    P(7, 3, 1, 2, F)
    P(8, 4, 1, 1, F)
    P(11, 3, 1, 2, D)
    P(10, 4, 1, 1, F)
    P(8, 6, 1, 1, '#1a100c')
    P(8, 15, 2, 1, '#2a1a14')
    P(12, 15, 2, 1, '#2a1a14')
  },
}

// ---------- portraits ----------

// Head and shoulders on a dark ground. Each trade adds its own hat and tools.
function sitter(P, back, skin, coat, hair) {
  P(0, 0, 28, 18, back)
  for (let y = 0; y < 18; y++) for (let x = 0; x < 28; x++) if (Math.hypot(x - 13, (y - 8) * 1.3) > 12 + h3(x, y) * 2) P(x, y, 1, 1, shade(back, -0.3))
  P(6, 14, 16, 4, coat)
  P(8, 13, 12, 1, coat)
  P(19, 14, 3, 4, shade(coat, -0.25))
  P(12, 11, 4, 3, shade(skin, -0.2))
  P(10, 4, 8, 7, skin)
  P(11, 11, 6, 1, skin)
  P(16, 5, 2, 6, shade(skin, -0.12))
  P(10, 3, 8, 2, hair)
  P(9, 4, 1, 4, hair)
  P(18, 4, 1, 4, hair)
  P(12, 7, 1, 1, '#1a1210')
  P(15, 7, 1, 1, '#1a1210')
  P(13, 8, 1, 2, shade(skin, -0.22))
  P(12, 10, 3, 1, '#a04a40')
}
const PORTRAITS = {
  Clockmaker(P) {
    sitter(P, '#3a5048', '#e8bd98', '#4e3a5e', '#e6e2da')
    P(8, 9, 2, 4, '#e6e2da')
    P(17, 9, 2, 4, '#e6e2da')
    P(12, 11, 4, 1, '#e6e2da')
    P(14, 6, 3, 3, '#f2c14e')
    P(15, 7, 1, 1, '#1a1210')
    disc(P, 23, 5, 3, '#c99a42')
    disc(P, 23, 5, 2, '#fbf4dc')
    P(23, 3, 1, 3, '#2a1c12')
    P(23, 5, 2, 1, '#2a1c12')
    P(12, 15, 4, 1, '#f2c14e')
  },
  Beekeeper(P) {
    sitter(P, '#8a6a2c', '#c98d62', '#f0e6cc', '#4a2c1c')
    P(5, 3, 18, 1, '#e8c878')
    P(9, 1, 10, 2, '#f2d890')
    P(9, 2, 10, 1, '#a8452e')
    for (let y = 4; y < 13; y++) for (let x = 6; x < 22; x++) if ((x + y) % 2 === 0 && (x < 10 || x > 17 || y > 11)) P(x, y, 1, 1, '#f6efe0')
    for (const [x, y] of [[3, 5], [24, 8], [2, 11], [25, 3], [21, 13]]) {
      P(x, y, 2, 1, '#ffd23c')
      P(x + 1, y, 1, 1, '#1a1210')
      P(x, y - 1, 1, 1, '#ffffff')
    }
  },
  Cartographer(P) {
    sitter(P, '#5a3a2c', '#9a6440', '#2c5a6e', '#1c1410')
    P(7, 3, 14, 1, '#24363e')
    P(9, 1, 10, 2, '#2f4852')
    P(19, 0, 3, 2, '#e8604a')
    // The map unrolled in front, coast and all.
    P(3, 13, 22, 5, '#f0e0b4')
    P(3, 13, 22, 1, '#fff6d8')
    P(2, 13, 1, 5, '#c8a868')
    P(25, 13, 1, 5, '#c8a868')
    P(5, 15, 5, 3, '#8fc0b0')
    P(9, 16, 4, 2, '#8fc0b0')
    for (let k = 0; k < 5; k++) P(13 + k * 2, 16 - (k % 2), 1, 1, '#c8443a')
    P(23, 15, 1, 1, '#c8443a')
  },
  Fencer(P) {
    sitter(P, '#5a2038', '#f0c8a4', '#f4f0e8', '#6a3a1c')
    P(7, 14, 14, 1, '#ffffff')
    P(13, 13, 1, 5, '#c8c0b0')
    P(12, 12, 4, 1, '#ffffff')
    P(18, 5, 2, 7, '#6a3a1c')
    // The foil held up across the picture.
    for (let k = 0; k < 15; k++) P(25 - Math.floor(k / 4), 1 + k, 1, 1, k > 11 ? '#6a4a1c' : '#e6ecf6')
    P(20, 13, 5, 1, '#f2c14e')
    P(21, 15, 3, 3, '#f4f0e8')
  },
  Ferryman(P) {
    P(0, 0, 28, 18, '#6a8a9a')
    sitter(P, '#5c7f90', '#d8a47c', '#223a58', '#d8d0c4')
    P(0, 11, 8, 7, '#38607a')
    P(21, 11, 7, 7, '#38607a')
    for (let k = 0; k < 6; k++) P((k * 5) % 7 + (k % 2 ? 21 : 0), 12 + k, 2, 1, '#86b4c4')
    P(6, 14, 16, 4, '#223a58')
    P(8, 13, 12, 1, '#223a58')
    for (let y = 14; y < 18; y += 2) P(7, y, 14, 1, '#e8e4da')
    P(9, 2, 10, 2, '#1c2c44')
    P(8, 4, 9, 1, '#0f1a2c')
    P(10, 9, 8, 3, '#d8d0c4')
    P(12, 10, 3, 1, '#a04a40')
    P(24, 0, 1, 18, '#8a5a30')
    P(23, 13, 3, 5, '#a8703c')
  },
  Astronomer(P) {
    sitter(P, '#141a40', '#7e5236', '#4a2f7a', '#120e14')
    for (let k = 0; k < 14; k++) {
      const x = Math.floor(h3(k, 51) * 28),
        y = Math.floor(h3(k, 52) * 12)
      if (x < 8 || x > 20) P(x, y, 1, 1, k % 3 ? '#8fa0e0' : '#fff6d0')
    }
    P(10, 2, 8, 2, '#6a48a8')
    P(12, 0, 5, 2, '#6a48a8')
    P(13, 2, 1, 1, '#ffe08a')
    P(16, 1, 1, 1, '#ffe08a')
    // Brass telescope, pointing off at something.
    for (let k = 0; k < 8; k++) P(18 + k, 12 - k, 2, 2, k > 5 ? '#ffe9a8' : k % 3 ? '#c99a42' : '#8a6420')
    disc(P, 3, 4, 2, '#fbf4dc')
    disc(P, 4, 3, 1, '#141a40')
  },
  Glassblower(P) {
    sitter(P, '#3a1c14', '#e2a880', '#5a6a3a', '#a8441c')
    P(10, 9, 2, 1, '#e07a5a')
    P(16, 9, 1, 1, '#e07a5a')
    P(9, 3, 10, 1, '#e8e0cc')
    P(3, 11, 10, 1, '#8a8a94')
    // The hot glass at the end of the pipe lights the shop.
    disc(P, 4, 9, 3, '#e8501c')
    disc(P, 4, 9, 2, '#ff9a3c')
    P(3, 8, 2, 1, '#fff0b0')
    P(0, 15, 6, 3, '#5a2a14')
    P(22, 9, 4, 3, '#4aa8a0')
    P(23, 7, 2, 2, '#4aa8a0')
    P(22, 9, 1, 2, '#b8f0e4')
    P(21, 12, 7, 1, '#7a4a2a')
  },
}

// ---------- studies: colour for its own sake ----------

function study(P, hue, seed) {
  const [d, m, c, l, w] = hue
  const kind = seed % 3
  if (kind === 0) {
    // Soft fields of colour, one floating over another.
    P(0, 0, 28, 18, m)
    P(2, 2, 24, 6, l)
    P(2, 9, 24, 3, d)
    P(2, 13, 24, 4, c)
    for (const [y, u, v] of [[1, l, m], [8, l, d], [12, d, c], [17, c, m]]) P(2, y, 24, 1, blend(u, v, 0.5))
    for (const [y, h, u] of [[2, 6, l], [9, 3, d], [13, 4, c]]) for (const x of [1, 26]) P(x, y, 1, h, blend(u, m, 0.5))
  } else if (kind === 1) {
    // Blocks and black lines.
    P(0, 0, 28, 18, w)
    P(0, 0, 9, 11, c)
    P(19, 12, 9, 6, d)
    P(10, 12, 8, 6, l)
    P(19, 0, 9, 4, m)
    for (const x of [9, 18]) P(x, 0, 1, 18, '#1a1620')
    P(0, 11, 28, 1, '#1a1620')
    P(18, 4, 10, 1, '#1a1620')
  } else {
    // Circles, for the fun of it.
    P(0, 0, 28, 18, w)
    disc(P, 9, 9, 7, l)
    disc(P, 9, 9, 5, c)
    disc(P, 9, 9, 3, d)
    disc(P, 9, 9, 1, w)
    disc(P, 21, 5, 3, m)
    disc(P, 20, 13, 2, c)
    for (let k = 0; k < 14; k++) P(13 + k, 16 - k, 1, 1, d)
    P(16, 15, 9, 1, m)
  }
}

// Paints a picture through P(x, y, w, h, colour). False if the title is new to it.
export function paint(p, P) {
  const t = p.title || ''
  let m
  if ((m = /^Study in (\w+)$/.exec(t)) && HUES[m[1]]) study(P, HUES[m[1]], hashStr(JSON.stringify(p.art?.shapes ?? t)))
  else if ((m = /^Portrait of a (\w+)$/.exec(t)) && PORTRAITS[m[1]]) PORTRAITS[m[1]](P)
  else if ((m = /^The (\w+) (\w+)$/.exec(t)) && LIGHTS[m[1]] && SCENES[m[2]]) SCENES[m[2]](P, LIGHTS[m[1]])
  else if ((m = /^(\w+) at (\w+)$/.exec(t)) && LIGHTS[m[2]] && SCENES[m[1]]) SCENES[m[1]](P, LIGHTS[m[2]])
  else return false
  return true
}

// ---------- on canvas ----------

const cache = new Map()
const keep = (key, make) => {
  let c = cache.get(key)
  if (!c) {
    if (cache.size > 120) cache.clear()
    cache.set(key, (c = make()))
  }
  return c
}
const id = (p) => p.title + JSON.stringify(p.art?.shapes?.[0] ?? '')

export const picture = (p) =>
  keep('big:' + id(p), () => {
    const c = makeCanvas(ART_W, ART_H)
    const g = ctx2d(c)
    if (!paint(p, (x, y, w, h, color) => R(g, x, y, w, h, color))) {
      R(g, 0, 0, ART_W, ART_H, p.art?.bg || '#8a7a5a')
      for (const s of p.art?.shapes || []) R(g, Math.round(s.x * 20), Math.round(s.y * 12), Math.ceil(s.w * 20), Math.ceil(s.h * 14), s.color)
    }
    return c
  })

// The same picture from across the room: four pixels to one.
const smallPicture = (p) =>
  keep('small:' + id(p), () => {
    const c = makeCanvas(ART_W / 2, ART_H / 2)
    const g = c.getContext('2d')
    g.imageSmoothingEnabled = true
    g.drawImage(picture(p), 0, 0, ART_W / 2, ART_H / 2)
    return c
  })

// The frame says what it's worth: plain wood, gilt, or the full works.
function moulding(g, w, h, value) {
  const wood = value <= 100
  const [hi, mid, lo] = wood ? ['#b98a58', '#8a5a34', '#5a3820'] : ['#ffe59a', '#d9a53a', '#8a6218']
  R(g, 0, 0, w, h, INK)
  R(g, 1, 1, w - 2, h - 2, mid)
  R(g, 1, 1, w - 2, 1, hi)
  R(g, 1, 1, 1, h - 2, hi)
  R(g, 1, h - 2, w - 2, 1, lo)
  R(g, w - 2, 1, 1, h - 2, lo)
}

// Framed to hang on the wall. Bigger prizes get bigger frames.
export const hung = (p) =>
  keep('hung:' + p.value + id(p), () => {
    const grand = p.value >= 300,
      m = grand ? 3 : 2
    const w = 14 + m * 2,
      h = 9 + m * 2 + (grand ? 1 : 0)
    const c = makeCanvas(w, h)
    const g = ctx2d(c)
    const top = grand ? 1 : 0
    g.save()
    g.translate(0, top)
    moulding(g, w, h - top, p.value)
    if (m === 3) {
      for (let x = 3; x < w - 3; x += 2) {
        R(g, x, 1, 1, 1, '#c08a28')
        R(g, x, h - top - 2, 1, 1, '#6a4a10')
      }
      for (const [x, y] of [[1, 1], [w - 3, 1], [1, h - top - 3], [w - 3, h - top - 3]]) {
        R(g, x, y, 2, 2, '#ffe59a')
        R(g, x + 1, y + 1, 1, 1, '#b07a1c')
      }
    }
    g.drawImage(smallPicture(p), m, m)
    // Varnish catching the picture light.
    R(g, m, m, 14, 1, 'rgba(255,250,225,0.28)')
    g.restore()
    if (grand) {
      // A crest on top.
      const x = Math.floor(w / 2)
      R(g, x - 4, 0, 8, 2, INK)
      R(g, x - 3, 0, 6, 2, '#ffe59a')
      R(g, x - 1, 0, 2, 2, '#e8604a')
    }
    return c
  })

// Framed at full size, as a picture for the page (a data URL).
const urls = new Map()
export function framedURL(p, gone = false) {
  const key = (gone ? 'gone' : p.value) + id(p)
  if (urls.has(key)) return urls.get(key)
  const m = 4,
    w = ART_W + m * 2,
    h = ART_H + m * 2
  const c = makeCanvas(w, h)
  const g = ctx2d(c)
  if (gone) {
    // Still on the museum's wall: an empty place in the bag.
    for (let k = 0; k < w; k += 4) for (const y of [0, h - 1]) R(g, k, y, 2, 1, '#4a5686')
    for (let k = 0; k < h; k += 4) for (const x of [0, w - 1]) R(g, x, k, 1, 2, '#4a5686')
    g.globalAlpha = 0.16
    g.drawImage(picture(p), m, m)
    g.globalAlpha = 1
  } else {
    moulding(g, w, h, p.value)
    R(g, 2, 2, w - 4, h - 4, p.value <= 100 ? '#6e4628' : '#b8842a')
    R(g, 3, 3, w - 6, h - 6, INK)
    if (p.value >= 200) for (let x = 4; x < w - 4; x += 3) for (const y of [1, h - 3]) R(g, x, y + 1, 1, 1, '#ffe59a')
    if (p.value >= 300)
      for (const [x, y] of [[0, 0], [w - 5, 0], [0, h - 5], [w - 5, h - 5]]) {
        R(g, x, y, 5, 5, INK)
        R(g, x + 1, y + 1, 3, 3, '#ffe59a')
        R(g, x + 2, y + 2, 1, 1, '#e8604a')
      }
    g.drawImage(picture(p), m, m)
    R(g, m, m, ART_W, 1, 'rgba(255,250,225,0.22)')
  }
  const url = c.toDataURL()
  if (urls.size > 60) urls.clear()
  urls.set(key, url)
  return url
}
