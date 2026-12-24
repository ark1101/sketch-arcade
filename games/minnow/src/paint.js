// The reef, painted once per day. The water is the quiet part: deep blue where
// you start, brighter all the way up to the shallows round home, with a few
// pale drifts of sand. The coral stands out from it, each ridge with one dark
// edge round it and a shadow, because that's what you can't swim through. Orange is kept
// for the family, so nothing down here is painted in it.
import { makeCanvas, ctx2d, R, h3, rgb, dither } from './pixel.js'
import { AW, AH } from './reef.js'

export const PAL = {
  ink: '#07060d',
  // Water from the bottom of the reef to the top.
  deep: ['#0f3a63', '#13456f', '#17517c', '#1c5e88', '#226c94', '#2a7ba0', '#358bab', '#439cb5', '#55adbe', '#6bbdc6'],
  sand: '#cfd8b8',
  grass: '#2f7f74',
  grassL: '#4fa287',
  rock: '#56708a',
  rockL: '#86a3b6',
  rockD: '#34495f',
  weed: '#3f8a63',
  edge: '#0a2440',
  brain: '#d4699a',
  brainD: '#9a3f75',
  brainL: '#f3a3c4',
  stag: '#9a72d6',
  stagD: '#66479f',
  stagL: '#cdb0fa',
  plate: '#3fb5a8',
  plateD: '#237c7c',
  plateL: '#93e6d6',
  fan: '#e2566f',
  fanD: '#9f3352',
  fanL: '#ff9aa6',
  shell: '#8d9fc4',
  shellD: '#66779f',
  shellP: '#4b5a82',
  minnow: '#ffb02e',
  minnowD: '#d9781a',
  minnowL: '#ffe08a',
  cuda: '#b4c4d2',
  cudaD: '#4b5d70',
  cudaL: '#f0f6fb',
  eel: '#6f9a3a',
  eelD: '#425f22',
  eelL: '#b5d36a',
  anem: '#e36fd0',
  anemL: '#ffb3f0',
  anemD: '#9c3c96',
  kelp: '#4f9a4a',
  kelpL: '#8fce62',
  kelpD: '#22593f',
}

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

export function paintReef(f) {
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const img = g.createImageData(AW, AH)
  const px = img.data
  const bands = PAL.deep.map(rgb),
    sand = rgb(PAL.sand)
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      // Ten bands of water, dithered into each other, a little brighter round home.
      const near = Math.max(0, 1 - Math.hypot(x - f.home.x, (y - f.home.y) * 1.25) / 62)
      const v = (1 - y / AH) * 8.2 + near * 2.2
      const k = Math.min(9, Math.floor(v + dither(x, y)))
      let col = bands[k]
      // Drifts of pale sand, their edges ragged, and ripples across them.
      let pale = 0
      for (const [sx, sy, sr] of f.sand) {
        const d = ((x - sx) * (x - sx)) / (sr * sr * 1.8) + ((y - sy) * (y - sy)) / (sr * sr * 0.5)
        if (d < 1) pale = Math.max(pale, 1 - d)
      }
      if (pale * 1.7 > dither(x + 3, y + 5)) {
        const ripple = (y + Math.round(Math.sin(x * 0.16 + sandWave(y)) * 1.4)) % 5 === 0
        col = mix(col, sand, ripple ? 0.05 : 0.13)
      }
      const o = (y * AW + x) * 4
      px[o] = col[0]
      px[o + 1] = col[1]
      px[o + 2] = col[2]
      px[o + 3] = 255
    }
  g.putImageData(img, 0, 0)

  // A few tufts of seagrass, hardly brighter than the water.
  g.globalAlpha = 0.6
  for (let k = 0; k < 26; k++) {
    const x = Math.floor(h3(k, 4, 8) * AW),
      y = Math.floor(h3(k, 5, 8) * AH)
    for (let b = -1; b <= 1; b++) for (let t = 0; t < 3; t++) R(g, x + b * 2 + (t === 2 ? b : 0), y - t, 1, 1, t === 2 ? PAL.grassL : PAL.grass)
  }
  g.globalAlpha = 1

  drawCoral(g, f)
  shell(g, f.start.x, f.start.y)
  // A ring of pale stones where the anemone lives.
  for (let a = 0; a < 22; a++) {
    const ang = (a / 22) * Math.PI * 2
    const x = Math.round(f.home.x + Math.cos(ang) * 14),
      y = Math.round(f.home.y + Math.sin(ang) * 11 + 1)
    R(g, x - 1, y - 1, 4, 4, PAL.edge)
    R(g, x, y, 2, 2, a % 3 ? PAL.rockL : '#c3d6dc')
  }
  return c
}

const sandWave = (y) => Math.sin(y * 0.09) * 2

// All the coral on a sheet of its own first, so a shadow and one dark edge can
// go round each ridge as a whole.
function drawCoral(g, f) {
  const c = makeCanvas(AW, AH)
  const s = ctx2d(c)
  const heads = f.coral.slice().sort((a, b) => a[1] - b[1])
  for (const [x, y, r, kind] of heads) coral(s, x, y, r, kind)
  const solid = s.getImageData(0, 0, AW, AH).data
  const at = (x, y) => x >= 0 && y >= 0 && x < AW && y < AH && solid[(y * AW + x) * 4 + 3] > 0
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      if (at(x, y)) continue
      if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) R(g, x, y, 1, 1, PAL.edge)
      else if (at(x - 2, y - 4) || at(x - 1, y - 2)) R(g, x, y, 1, 1, 'rgba(5, 24, 48, 0.38)')
    }
  g.drawImage(c, 0, 0)
}

function coral(g, cx, cy, r, kind) {
  const ri = Math.round(r)
  if (kind === 9) {
    // A boulder with weed on top.
    for (let y = -ri; y <= ri; y++)
      for (let x = -ri; x <= ri; x++) {
        const d = (x * x) / (r * r) + (y * y) / (r * r * 0.8)
        if (d > 1) continue
        const lit = -x * 0.4 - y * 0.9
        let col = lit > r * 0.4 ? PAL.rockL : lit < -r * 0.35 ? PAL.rockD : PAL.rock
        if (h3(cx + x, cy + y, 2) > 0.9 && y < 0) col = PAL.weed
        R(g, cx + x, cy + y, 1, 1, col)
      }
    return
  }
  const pal = [
    [PAL.brain, PAL.brainD, PAL.brainL],
    [PAL.stag, PAL.stagD, PAL.stagL],
    [PAL.plate, PAL.plateD, PAL.plateL],
    [PAL.fan, PAL.fanD, PAL.fanL],
  ][kind]
  // A dark base so the ridge reads as solid.
  for (let y = -ri; y <= ri; y++)
    for (let x = -ri; x <= ri; x++) {
      const d = (x * x + y * y) / (r * r)
      if (d > 1) continue
      const lit = -x * 0.5 - y * 0.8
      let col = lit > r * 0.35 ? pal[2] : lit < -r * 0.3 ? pal[1] : pal[0]
      if (kind === 0) {
        // Brain coral: winding grooves.
        if ((x * 3 + y * 5 + ((x * y) >> 2)) % 6 === 0) col = pal[1]
      } else if (kind === 1) {
        // Staghorn: branches with bright tips.
        const branch = (Math.abs(x) === Math.abs(y) || x === 0 || y === 0) && d < 0.95
        col = branch ? (d > 0.6 ? pal[2] : pal[0]) : d < 0.6 ? pal[1] : null
      } else if (kind === 2) {
        // Plate coral: rings.
        if (Math.round(Math.sqrt(x * x + y * y)) % 3 === 0) col = pal[1]
      } else {
        // Sea fan: a lattice.
        if ((x + y) % 3 === 0 || (x - y) % 3 === 0) col = d > 0.7 ? pal[2] : pal[0]
        else col = d < 0.6 ? pal[1] : null
      }
      if (col) R(g, cx + x, cy + y, 1, 1, col)
    }
}

function shell(g, x, y) {
  // An open clam shell: home for the night, now left behind.
  for (let k = -7; k <= 7; k++) {
    const h = Math.round(5 - (k * k) / 12)
    R(g, x + k, y - h, 1, h + 1, Math.abs(k) % 3 === 0 ? PAL.shellD : PAL.shell)
  }
  R(g, x - 7, y + 1, 15, 2, PAL.shellD)
  for (let k = -6; k <= 6; k++) R(g, x + k, y + 3, 1, Math.round(3 - (k * k) / 16), PAL.shell)
  R(g, x - 1, y - 1, 3, 2, PAL.shellP)
}
