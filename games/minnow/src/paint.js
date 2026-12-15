// The reef, painted once per day: the sandy bed under blue water, brighter in
// the shallows at the top, with ripples, pale sand patches and seagrass; the
// coral ridges made of brain coral, staghorn, plate coral and sea fans;
// boulders with weed; the minnow's shell; the anemone's rock.
import { makeCanvas, ctx2d, R, h3, rgb } from './pixel.js'
import { AW, AH } from './reef.js'

export const PAL = {
  ink: '#07060d',
  deep: '#1b4f7a',
  water: '#2f87ad',
  shallow: '#5fc1c9',
  sand: '#d9c690',
  sandL: '#efe0b0',
  grass: '#3f8a5a',
  grassL: '#6cbf7a',
  rock: '#5d6f80',
  rockL: '#8aa0ae',
  rockD: '#3a4756',
  weed: '#4e8a3f',
  brain: '#f2955c',
  brainD: '#c4643a',
  brainL: '#ffc39a',
  stag: '#b47ad8',
  stagD: '#7d4ea6',
  stagL: '#e0b6ff',
  plate: '#4fc7b2',
  plateD: '#2c8f86',
  plateL: '#a6f0e0',
  fan: '#ff6f8f',
  fanD: '#c2405f',
  fanL: '#ffb0c2',
  shell: '#f7e6d0',
  shellD: '#d9b99a',
  shellP: '#f2a9a0',
  minnow: '#ffb02e',
  minnowD: '#d9781a',
  minnowL: '#ffe08a',
  lost: '#9fd8ff',
  lostD: '#5a9fd0',
  silver: '#dfe9f2',
  silverD: '#9fb3c4',
  cuda: '#b9c6cf',
  cudaD: '#5f6f7c',
  cudaL: '#eef4f8',
  eel: '#6f9a3a',
  eelD: '#425f22',
  eelL: '#b5d36a',
  anem: '#e36fd0',
  anemL: '#ffb3f0',
  anemD: '#9c3c96',
  kelp: '#6b8f2f',
  kelpL: '#a6c24c',
  kelpD: '#465f1c',
}

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

export function paintReef(f) {
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const img = g.createImageData(AW, AH)
  const px = img.data
  const sand = rgb(PAL.sand),
    sandL = rgb(PAL.sandL),
    deep = rgb(PAL.deep),
    water = rgb(PAL.water),
    shallow = rgb(PAL.shallow)
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      // Pale sand patches.
      let s = sand
      for (const [sx, sy, sr] of f.sand) {
        const d = ((x - sx) * (x - sx)) / (sr * sr * 1.6) + ((y - sy) * (y - sy)) / (sr * sr * 0.6)
        if (d < 1) s = mix(s, sandL, (1 - d) * 0.6)
      }
      // Ripples.
      const wob = (h3(x >> 4, y >> 5, 3) - 0.5) * 4
      const v = (y + wob + ((x & 31) < 16 ? (x & 15) / 4 : 4 - (x & 15) / 4)) % 6
      let k = v < 1 ? 0.9 : v < 2 ? 1.05 : 1
      const n = h3(x, y, 1)
      if (n < 0.06) k *= 0.92
      else if (n > 0.96) k *= 1.06
      // Water over it: shallow and bright at the top, deep at the bottom.
      const t = y / AH
      const w = t < 0.5 ? mix(shallow, water, t * 2) : mix(water, deep, (t - 0.5) * 2)
      const col = mix(
        s.map((c) => c * k),
        w,
        0.5 + t * 0.2,
      )
      const o = (y * AW + x) * 4
      px[o] = col[0]
      px[o + 1] = col[1]
      px[o + 2] = col[2]
      px[o + 3] = 255
    }
  g.putImageData(img, 0, 0)

  // Seagrass tufts on the sand.
  for (let k = 0; k < 60; k++) {
    const x = Math.floor(h3(k, 4, 8) * AW),
      y = Math.floor(h3(k, 5, 8) * AH)
    for (let b = -1; b <= 1; b++) for (let t = 0; t < 3; t++) R(g, x + b * 2 + (t === 2 ? b : 0), y - t, 1, 1, t === 2 ? PAL.grassL : PAL.grass)
  }

  // Coral, back to front.
  const heads = f.coral.slice().sort((a, b) => a[1] - b[1])
  for (const [x, y, r, kind] of heads) coral(g, x, y, r, kind)

  shell(g, f.start.x, f.start.y)
  // A ring of pale rock where the anemone lives.
  for (let a = 0; a < 24; a++) {
    const ang = (a / 24) * Math.PI * 2
    R(g, Math.round(f.home.x + Math.cos(ang) * 11), Math.round(f.home.y + Math.sin(ang) * 8 + 2), 2, 2, a % 3 ? PAL.rockL : PAL.rock)
  }
  return c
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
        col = branch ? (d > 0.6 ? pal[2] : pal[0]) : d < 0.5 ? pal[1] : null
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
