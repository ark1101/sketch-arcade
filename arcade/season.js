// The time of year on the arcade floor. Everyone gets the dressing for free:
// snow in winter, blossom in spring, a warm evening in summer, pumpkins in
// October. Which season it is comes from the day alone (the player's own
// calendar day), so the tests can ask for any date they like.
import { INK, R, P, makeCanvas, ctx2d, h3, alpha, dither, sprite } from './pixel.js'

export const SEASONS = ['winter', 'spring', 'summer', 'autumn', 'october']

// The month in a 'YYYY-MM-DD' day, or 0 if there isn't one.
export const monthOf = (day) => {
  const m = /^\d{4}-(\d\d)-\d\d$/.exec(day || '')
  return m && +m[1] >= 1 && +m[1] <= 12 ? +m[1] : 0
}
export function seasonOn(day) {
  const m = monthOf(day)
  if (!m) return null // no date, no dressing
  if (m === 12 || m <= 2) return 'winter'
  if (m <= 5) return 'spring'
  if (m <= 8) return 'summer'
  return m === 10 ? 'october' : 'autumn'
}
// The lights stay on the tree until Twelfth Night.
export const festiveOn = (day) => monthOf(day) === 12 || (monthOf(day) === 1 && +day.slice(8) <= 6)

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// ---------- small paper things ----------

const SNOW = '#eef5ff',
  SNOW_LO = '#b4c8e8'

const maps = {
  flake: [['.....w.....', '...w.w.w...', '..w.www.w..', '.w...w...w.', '..w.w.w.w..', 'wwwww.wwwww', '..w.w.w.w..', '.w...w...w.', '..w.www.w..', '...w.w.w...', '.....w.....'], { w: '#a9bde4' }],
  flakelet: [['...w...', '.w.w.w.', '..www..', 'www.www', '..www..', '.w.w.w.', '...w...'], { w: '#8ba1cf' }],
  blossom: [['..pp.pp..', '.pPpppPp.', '.ppp.ppp.', '..pyyyp..', 'ppPyyyPpp', 'pPpyyypPp', '.pp.p.pp.', '...pPp...', '...ppp...'], { p: '#e79ac0', P: '#c26a9c', y: '#f0c860' }],
  butterfly: [['.a.....a.', 'aba...aba', 'abba.abba', '.abbkbba.', '..abkba..', '.aabkbaa.', '.aa.k.aa.'], { a: '#5a86c8', b: '#9cc4f0', k: '#2a2038' }],
  sun: [['.....y.....', '.y...y...y.', '..y.....y..', '....ooo....', '...ooooo...', 'yy.ooooo.yy', '...ooooo...', '....ooo....', '..y.....y..', '.y...y...y.', '.....y.....'], { y: '#e0a83c', o: '#f2c85a' }],
  melon: [['rrrrrrrrrrr', 'grrkrrrkrrg', '.grrrkrrrg.', '..grrrrrg..', '...ggggg...'], { r: '#e0586c', k: '#3a1420', g: '#4fa35a' }],
  bat: [['.k.........k.', 'kkk..k.k..kkk', 'kkkk.kkk.kkkk', 'kkkkkykykkkkk', 'k.kkkkkkkkk.k', '...k.kkk.k...', '......k......'], { k: '#5a4482', y: '#ffb03c' }],
  ghost: [['..www..', '.wwwww.', 'wwkwkww', 'wwkwkww', 'wwwwwww', 'wwwkwww', 'wwwwwww', 'wwwwwww', 'w.w.w.w'], { w: '#c2bad8', k: '#2a2038' }],
  leaf: [['.....o...', '.o..oo.o.', 'ooo.oOooo', '.ooooOoo.', '..oooOo..', 'oooooOooo', '.oooOooo.', '...oO....', '....O....'], { o: '#c8703a', O: '#8a4524' }],
  leaflet: [['..y..', '.yYy.', 'yyYyy', '.yYy.', '..Y..'], { y: '#cfa040', Y: '#94682a' }],
  // Things that stand on the carpet between machines.
  gift: [['..y...y..', '...y.y...', 'rrrryrrrr', 'RRRRyRRRR', 'rrrryrrrr', 'yyyyyyyyy', 'rrrryrrrr', 'RRRRyRRRR'], { r: '#d8485c', R: '#a83048', y: '#ffd98a' }],
  gift2: [['...w.w...', '....w....', 'ttttwtttt', 'TTTTwTTTT', 'ttttwtttt', 'TTTTwTTTT'], { t: '#3fae9a', T: '#2a7f74', w: '#f6f3ea' }],
  snowman: [['...kkk...', '...kkk...', '..kkkkk..', '...www...', '..wkwkw..', '..wwoww..', '...www...', '.rrrrrr..', '..wwwrw..', '.wwwwwww.', '.wwwkwww.', '.wwwwwww.', '..sssss..'], { k: '#1a1426', w: SNOW, o: '#ff9a3c', r: '#d8485c', s: SNOW_LO }],
  tulips: [['.p.....y.', 'ppp.r.yyy', 'ppprrryyy', '.g.rrr.g.', '.gg.g.gg.', '..g.g.g..', '...ggg...', '.ooooooo.', '..ooooo..', '..OOOOO..'], { p: '#f08ab8', r: '#ff6f7c', y: '#ffd36b', g: '#4f9a55', o: '#b8693c', O: '#8a4524' }],
  ball: [['...rwb...', '.rrrwbbb.', '.rrwwwbb.', 'rrrwwwbbb', 'yyywwwggg', 'yyyywgggg', '.yyyygggg', '.yyyyggg.', '...yyg...'].map((r) => r.slice(0, 9)), { r: '#ff5d6c', w: '#f6f3ea', b: '#3d8bff', y: '#ffd36b', g: '#4fcf8a' }],
  bucket: [['...f.....', '..fff....', '..ff.....', '..h......', 'bbbbbbb..', 'yyyhyyyb.', 'yyyyyyy.b', 'yyyyyyybb', '.yyyyy...', '.YYYYY...'], { f: '#ff6fae', h: '#c9c1b0', b: '#3d8bff', y: '#ffd36b', Y: '#c9973a' }],
  pumpkin: [['....gg...', '....g....', '.oOoooOo.', 'ooOoooOoo', 'okkOoOkko', 'okkOoOkko', 'ooOoooOoo', 'okkkkkkko', '.okokoko.', '..ooooo..'], { o: '#f08030', O: '#c05a1c', g: '#4f8a3c', k: 'glow' }],
  pumpkinlet: [['...g...', '.oOoOo.', 'ooOoOoo', 'ooOoOoo', 'ooOoOoo', '.oOoOo.'], { o: '#e8a040', O: '#b8742a', g: '#4f8a3c' }],
  leafpile: [['.....r.....', '..o.rry.o..', '.ooyrryooo.', 'rooyyroorry', 'rryoorryyoo'], { o: '#c8703a', r: '#a8452c', y: '#cfa040' }],
}
export const DECOR = Object.keys(maps)
const cache = new Map()
function cached(key, paint) {
  let c = cache.get(key)
  if (!c) cache.set(key, (c = paint()))
  return c
}
// One of the little things above. A pumpkin's face is lit in the given colour.
const pic = (name, glow = '#ffd36b') =>
  cached(name + glow, () => {
    const [rows, pal] = maps[name]
    return sprite(rows, Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, v === 'glow' ? glow : v])))
  })

// ---------- what each season puts where ----------

const DRESS = {
  winter: { flags: ['#ff4fa3', '#eef5ff', '#3fe0ff', '#ffd36b', '#7cf5c4'], hang: ['flake', 'flakelet', 'flakelet'], floor: ['snowman'] },
  spring: { flags: ['#ff9fc8', '#ffe08a', '#9be3b0', '#a8c8ff', '#d8a8ff'], hang: ['blossom', 'butterfly', 'blossom'], floor: ['tulips'] },
  summer: { flags: ['#ff7a5c', '#ffd36b', '#3fe0ff', '#ff6fae', '#7cf5c4'], hang: ['sun', 'melon', 'sun'], floor: ['ball', 'bucket'] },
  autumn: { flags: ['#ff4fa3', '#ffd36b', '#3fe0ff', '#7cf5c4', '#7c5cff'], hang: ['leaf', 'leaflet', 'leaf'], floor: ['leafpile'] },
  october: { flags: ['#ff8a2c', '#7c5cff', '#ffb84c', '#5fae45', '#a04ad8'], hang: ['bat', 'ghost', 'bat'], floor: ['pumpkin', 'pumpkinlet'] },
}
const PLAIN = ['#ff4fa3', '#ffd36b', '#3fe0ff', '#7cf5c4', '#7c5cff']
export const flagsFor = (season) => DRESS[season]?.flags || PLAIN

// What stands in the k-th gap between machines, if anything: about one in three.
export function gapProp(day, k) {
  const season = seasonOn(day)
  if (!season || k % 3 !== 1) return null
  const list = festiveOn(day) ? ['gift', 'snowman', 'gift2'] : DRESS[season].floor
  return list[Math.floor(k / 3) % list.length]
}
export function drawGapProp(g, name, cx, floorY, t, still) {
  const flame = !still && h3(Math.floor(t * 7), Math.round(cx)) < 0.25 ? '#ffb03c' : '#ffd36b'
  const c = pic(name, name === 'pumpkin' ? flame : undefined)
  const x = Math.round(cx - c.width / 2),
    y = floorY + 2 - c.height
  R(g, x - 1, floorY + 1, c.width + 2, 2, 'rgba(0,0,0,0.5)')
  g.drawImage(c, x, y)
}

// ---------- on the wall and ceiling ----------

// Paper shapes on threads, hung in the pools of the track lights. `room` is
// how far down they may reach.
export function drawHangings(g, season, wallX, AW, room, t, still) {
  if (!season || room < 34) return
  const kinds = DRESS[season].hang
  const first = Math.max(3, Math.floor((wallX - 40) / 96))
  for (let j = first; j * 96 - wallX < AW + 40; j++)
    for (let k = 0; k < 3; k++) {
      const wx = j * 96 + 48 + (k - 1) * 19
      const c = pic(kinds[(j + k) % 3])
      const len = Math.round((room - 11 - c.height) * (k === 1 ? 0.95 : 0.35 + h3(j, k, 5) * 0.4))
      const sway = still ? 0 : Math.round(Math.sin(t * 0.9 + wx * 0.3) * 1.2)
      const x = Math.round(wx - wallX)
      if (x < -12 || x > AW + 12) continue
      R(g, x, 11, 1, Math.ceil(len / 2), 'rgba(200,190,230,0.3)')
      R(g, x + Math.sign(sway) * (Math.abs(sway) > 1 ? 1 : 0), 11 + Math.ceil(len / 2), 1, Math.floor(len / 2), 'rgba(200,190,230,0.3)')
      g.drawImage(c, x + sway - (c.width >> 1), 11 + len)
    }
}

// Winter's string of warm bulbs, looped under the bunting. It stops either side
// of the neon sign when that hangs high enough to be in the way.
const LOOP = 48
export function drawBulbString(g, wallX, AW, t, still, sign) {
  const phase = still ? 0 : Math.floor(t * 1.2) % 4
  const tile = cached('string:' + phase, () => {
    const c = makeCanvas(LOOP, 24)
    const s = ctx2d(c)
    const yAt = (x) => 3 + Math.round(Math.sin((x / LOOP) * Math.PI) * 9)
    for (let x = 0; x < LOOP; x++) P(s, x, yAt(x), '#3f5a48')
    for (let k = 0; k < 6; k++) {
      const x = 4 + k * 8,
        y = yAt(x) + 1
      const dim = (k + phase * 5) % 4 === 0
      if (!dim) {
        R(s, x - 2, y, 5, 3, alpha('#ffb84c', 0.16))
        R(s, x - 1, y - 1, 3, 5, alpha('#ffb84c', 0.16))
      }
      P(s, x, y, '#3f5a48')
      R(s, x, y + 1, 1, 2, dim ? '#b87a34' : '#ffe6a8')
      P(s, x - 1, y + 1, dim ? '#8a5624' : '#ffc860')
      P(s, x + 1, y + 1, dim ? '#8a5624' : '#ffc860')
    }
    return c
  })
  for (let x = -(((wallX % LOOP) + LOOP) % LOOP); x < AW; x += LOOP) {
    const wx = Math.round(x + wallX)
    if (sign.y < 40 && wx + LOOP > sign.x && wx < sign.x + sign.w - 20) continue
    g.drawImage(tile, Math.round(x), 18)
  }
}

// ---------- on top of the machines ----------

// Snow along a flat top `w` wide, drawn from 4 px above it. Lumpy, but it only
// spills over the edge at the two ends, where there's no lettering to hide.
export function snowCap(w, seed) {
  return cached('cap:' + w + ':' + seed, () => {
    const c = makeCanvas(w, 8)
    const g = ctx2d(c)
    for (let x = 0; x < w; x++) {
      const end = Math.min(x, w - 1 - x)
      const lump = 2.2 + Math.sin(x * 0.28 + seed) * 0.8 + Math.sin(x * 0.11 + seed * 2) * 0.7
      const h = Math.max(1, Math.round(Math.min(lump, 1 + end)))
      R(g, x, 4 - h, 1, h, SNOW)
      if (h > 1) P(g, x, 3, SNOW_LO)
      if (end < 6 && h3(x, seed, 3) < 0.7) R(g, x, 4, 1, 1 + Math.floor(h3(x, seed) * 2.4), end % 2 ? SNOW : SNOW_LO)
    }
    return c
  })
}
// Icicles under a ledge, only within `reach` px of either end.
export function icicles(w, reach, seed) {
  return cached('ice:' + w + ':' + reach + ':' + seed, () => {
    const c = makeCanvas(w, 8)
    const g = ctx2d(c)
    for (let x = 0; x < w; x++) {
      if (Math.min(x, w - 1 - x) >= reach || (x + seed) % 2) continue
      // Along a whole edge they come in clumps.
      const clump = reach < w ? 1 : Math.sin(x * 0.21 + seed) + Math.sin(x * 0.083 + seed * 3)
      if (clump < 0.8) continue
      const n = 1 + Math.floor(h3(x, seed, 8) * 6 * Math.min(1, 0.4 + clump * 0.5))
      R(g, x, 0, 1, n, '#cfe2fb')
      P(g, x, n - 1, '#8db4e6')
    }
    return c
  })
}
// The rest of the year, a small touch on a few of the roofs. `w` is the
// marquee's width and the corner is its top right.
export function drawRoofTouch(g, season, k, x, y, w) {
  if (season === 'october') {
    if (k % 3 === 0) {
      // A cobweb under the marquee's corner.
      const c = cached('web', () => sprite(['wwwwwwwww', '..w..w.ww', '...www.ww', '....w.w.w', '.....wwww', '......w.w', '.......ww', '........w'], { w: 'rgba(214,208,236,0.55)' }))
      g.drawImage(c, x + w - 9, y + 21)
    }
  } else if (season === 'spring' && k % 2 === 0) {
    // A sprig trailing over the corner.
    const c = cached('sprig', () => sprite(['...pp.....', '.gpyypg.pp', 'gggppggpyp', '.....gg.pp', '.......gg.', '........pg', '........g.', '........gp', '.........g'], { g: '#5fae5a', p: '#ff9fc8', y: '#ffe08a' }))
    g.drawImage(c, x + w - 9, y - 3)
  } else if (season === 'autumn' && k % 2 === 1) {
    const c = cached('fallen', () => sprite(['...o...y.', '.ooO.yyYr', 'oOOoyYYrr'], { o: '#c8703a', O: '#8a4524', y: '#cfa040', Y: '#94682a', r: '#a8452c' }))
    g.drawImage(c, x + w - 11, y - 3)
  }
}

// ---------- the street outside ----------

const SKY = {
  winter: ['#0f1a36', '#14234a', '#1b2f5c'],
  spring: ['#1a2348', '#2c3566', '#4a4678'],
  summer: ['#2a2458', '#7a3a6a', '#e0785a'],
  autumn: ['#0e1830', '#101c38', '#15233f'],
  october: ['#140f2e', '#221846', '#3a2458'],
}
const GROUND = { winter: '#c4d4ee', spring: '#1f3a3a', summer: '#3a2a4a', autumn: '#132040', october: '#1c1a34' }

// What's behind the glass before any weather: sky, rooftops, a tree, the lamp.
function street(season, w, h) {
  return cached('street:' + season + w + 'x' + h, () => {
    const c = makeCanvas(w, h)
    const g = ctx2d(c)
    const sky = SKY[season] || SKY.autumn
    const gy = h - 20
    for (let y = 0; y < gy; y++)
      for (let x = 0; x < w; x++) {
        const u = (y / gy) * (sky.length - 1),
          i = Math.min(sky.length - 2, Math.floor(u))
        P(g, x, y, dither(x, y) < u - i ? sky[i + 1] : sky[i])
      }
    // The moon, or the last of the sun.
    if (season === 'october') {
      for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) if (x * x + y * y < 66) P(g, 41 + x, 15 + y, h3(x >> 1, y >> 1, 4) < 0.16 ? '#e0c88a' : '#ffeebb')
    } else if (season === 'summer') {
      for (let y = -7; y <= 0; y++) for (let x = -7; x <= 7; x++) if (x * x + y * y < 52) P(g, 42 + x, gy - 6 + y, '#ffd98a')
    } else for (const [x, y] of [[33, 5], [48, 12], [24, 9], [51, 3]]) P(g, x, y, '#8fa3d0')
    // Houses across the road.
    for (const [x, bw, bh, lit] of [[0, 15, 20, 1], [16, 13, 14, 0], [30, 16, 24, 1], [47, 12, 16, 1]]) {
      const top = gy - bh
      R(g, x, top, bw, bh, season === 'summer' ? '#3a2450' : '#0b1124')
      for (let k = 0; k < 3; k++) R(g, x + 1 + k, top - 1 - k, bw - 2 - k * 2, 1, season === 'winter' ? SNOW : season === 'summer' ? '#3a2450' : '#0b1124')
      if (season === 'winter') R(g, x, top, bw, 1, SNOW_LO)
      for (let wy = top + 4; wy < gy - 4; wy += 6) for (let wx = x + 3; wx < x + bw - 2; wx += 5) if (lit && h3(wx, wy, 2) < 0.62) R(g, wx, wy, 2, 3, '#ffcf6a')
    }
    // The pavement.
    R(g, 0, gy, w, 20, GROUND[season] || GROUND.autumn)
    R(g, 0, gy, w, 1, season === 'winter' ? '#ffffff' : 'rgba(255,255,255,0.12)')
    if (season === 'winter') for (let x = 0; x < w; x++) for (let y = gy + 6; y < h; y++) if (dither(x, y) < (y - gy) * 0.02) P(g, x, y, '#94aace')
    // A street tree on the right.
    if (season === 'spring' || season === 'october' || season === 'autumn') {
      const bark = season === 'october' ? '#0b0818' : '#3a2438'
      R(g, 45, gy - 22, 2, 26, bark)
      for (const [dx, dy, n] of [[-1, -14, -6], [2, -17, 6], [-1, -20, -4], [2, -10, 4]]) for (let k = 0; k < Math.abs(n); k++) P(g, 45 + dx + Math.sign(n) * k, gy + dy - k, bark)
      if (season !== 'october')
        for (let k = 0; k < 90; k++) {
          const a = h3(k, 31) * 6.283,
            r = Math.sqrt(h3(k, 32)) * 10
          R(g, Math.min(w - 2, 45 + Math.cos(a) * r), gy - 24 + Math.sin(a) * r * 0.75, 2, 2, season === 'spring' ? ['#f7b4d2', '#e58ab6', '#ffd9ea'][k % 3] : ['#a8452c', '#c8703a', '#8a3a2a'][k % 3])
        }
    }
    // The lamp, and its light.
    for (let y = 18; y < 44; y++) for (let x = 0; x < 22; x++) if (dither(x, y) < 0.4 - Math.hypot(x - 7, y - 30) * 0.035) P(g, x, y, 'rgba(255,214,150,0.45)')
    R(g, 7, 31, 2, h - 31 - 12, '#2a3550')
    R(g, 5, 28, 6, 3, '#ffd98a')
    R(g, 6, 27, 4, 1, '#2a3550')
    if (season === 'winter') {
      R(g, 5, 26, 6, 1, SNOW)
      R(g, 5, h - 13, 7, 1, '#ffffff')
    }
    return c
  })
}

// The street with its weather, clipped to the glass by keeping each drop or
// flake inside it. `still` holds everything in place.
export function drawStreet(g, x, y, w, h, season, t, still) {
  g.drawImage(street(season || 'autumn', w, h), x, y)
  const now = still ? 7.3 : t
  const at = (k, speed, drift = 0) => [
    x + Math.floor((((h3(k, 21) * w + (drift ? Math.sin(now * 0.9 + k) * drift : 0)) % w) + w) % w),
    y + Math.floor((h3(k, 22) * (h - 3) + now * speed) % (h - 3)),
  ]
  if (season === 'winter') {
    for (let k = 0; k < 26; k++) {
      const [sx, sy] = at(k, 9 + (k % 4) * 4, 3)
      const big = k % 4 === 0
      R(g, Math.min(sx, x + w - 2), sy, big ? 2 : 1, big ? 2 : 1, k % 3 ? '#ffffff' : '#c4d8f6')
    }
  } else if (season === 'summer') {
    for (let k = 0; k < 6; k++) {
      const fx = x + Math.round(w / 2 + Math.sin(now * 0.5 + k * 2) * (w / 2 - 4)),
        fy = y + h - 26 + Math.round(Math.sin(now * 0.8 + k * 1.3) * 9)
      if (still || Math.sin(now * 2 + k * 1.9) > 0) P(g, fx, fy, '#f8ff9a')
    }
  } else if (season === 'october') {
    for (let k = 0; k < 3; k++) {
      const u = (now * 0.09 + k * 0.37) % 1
      const bx = x + Math.round(u * (w + 10)) - 5,
        by = y + 12 + k * 8 + Math.round(Math.sin(now * 2 + k) * 3)
      const up = Math.floor(now * 6 + k) % 2
      if (bx < x + 2 || bx > x + w - 3) continue
      P(g, bx, by, '#0b0818')
      R(g, bx - 2, by - up, 2, 1, '#0b0818')
      R(g, bx + 1, by - up, 2, 1, '#0b0818')
    }
    for (let k = 0; k < 7; k++) {
      const [lx, ly] = at(k, 11, 6)
      P(g, lx, ly, k % 2 ? '#d8792c' : '#a8452c')
    }
  } else {
    // Rain, lighter in spring, and something blowing past in it.
    for (let k = 0; k < (season === 'spring' ? 9 : 18); k++) {
      const [rx, ry] = at(k, 90)
      R(g, rx, ry, 1, 3, 'rgba(160,190,255,0.45)')
    }
    if (season)
      for (let k = 40; k < 47; k++) {
        const [px, py] = at(k, 12, 6)
        P(g, px, py, season === 'spring' ? '#ffc4dc' : '#d8792c')
      }
  }
}

// Round the door frame: snow on the lintel, a wreath while the tree's up, a
// drift against the step.
export function dressDoor(g, day, x, y, w, h) {
  const season = seasonOn(day)
  if (season === 'winter') {
    g.drawImage(snowCap(w + 4, 7), x - 2, y - 6)
    g.drawImage(icicles(w, w, 1), x, y + 1)
    for (let i = 0; i < w; i++) {
      const n = Math.round(3 + Math.sin(i * 0.2) * 1.2 + Math.abs(i - w / 2) * 0.1)
      R(g, x + i, y + h - n, 1, n, SNOW)
      P(g, x + i, y + h - 1, SNOW_LO)
    }
  }
  if (festiveOn(day))
    g.drawImage(
      cached('wreath', () => sprite(['...ggrgg...', '..gGggGgg..', '.ggy...Ggg.', 'gGg.....ggg', 'rgg.....yGg', 'ggG.....ggr', '.ggr...gGg.', '..gGgrgGg..', '...grRrg...', '...rr.rr...', '...r...r...'], { g: '#3f9a55', G: '#2a6b3c', r: '#ff5d6c', R: '#a83048', y: '#ffd36b' })),
      x + Math.round(w * 0.75) - 5,
      y + 20,
    )
}

// ---------- the potted plant ----------

// By the door and at the far end: a different plant for the time of year, and
// from December until Twelfth Night, a little tree with lights.
export const POT = { w: 19, h: 40 }
function potted(season, festive) {
  return cached('pot:' + season + festive, () => {
    const c = makeCanvas(POT.w, POT.h)
    const g = ctx2d(c)
    // The pot.
    R(g, 4, 31, 11, 9, INK)
    R(g, 5, 32, 9, 7, '#a85a38')
    R(g, 4, 31, 11, 2, '#c8754a')
    R(g, 12, 33, 2, 6, '#7a3a24')
    if (season === 'winter') {
      R(g, 9, 26, 1, 6, '#5a3a24')
      for (let y = 4; y < 29; y++) {
        const tier = (y - 4) % 8
        const half = Math.min(8, Math.round(((y - 4) / 25) * 6 + tier * 0.45))
        R(g, 9 - half, y, half * 2 + 1, 1, tier > 5 ? '#1f5a38' : '#2f7a48')
        if (tier === 7 || y === 28) for (let x = 9 - half; x <= 9 + half; x += 2) P(g, x, y, '#174a2c')
        if (!festive && tier < 2) R(g, 9 - half, y, half * 2 + 1, 1, tier ? SNOW_LO : SNOW)
      }
      if (festive) {
        R(g, 8, 1, 3, 3, '#ffe27a')
        P(g, 9, 0, '#ffe27a')
        P(g, 7, 2, '#ffe27a')
        P(g, 11, 2, '#ffe27a')
      }
    } else if (season === 'summer') {
      // Two sunflowers.
      for (const [x, y] of [[6, 9], [13, 15]]) {
        R(g, x, y, 1, 31 - y, '#4f8a3c')
        R(g, x + 1, y + 10, 2, 2, '#5fae45')
        R(g, x - 2, y + 7, 2, 2, '#5fae45')
        R(g, x - 3, y - 2, 7, 5, '#ffc83c')
        R(g, x - 2, y - 3, 5, 7, '#ffc83c')
        R(g, x - 1, y - 1, 3, 3, '#6b3a1c')
      }
    } else {
      // A bushy one: leaves in the season's colours.
      const tones = { spring: ['#4f9a55', '#6fc070', '#ff9fc8'], autumn: ['#a8452c', '#c8703a', '#cfa040'], october: ['#a8452c', '#c8703a', '#6a2c3a'] }[season] || ['#2f7a48', '#4f9a55', '#6fc070']
      R(g, 9, 20, 1, 12, '#5a3a24')
      for (let k = 0; k < 70; k++) {
        const a = h3(k, 41) * 6.283,
          r = Math.sqrt(h3(k, 42)) * 8
        R(g, 9 + Math.cos(a) * r - 0.5, 16 + Math.sin(a) * r * 1.35, 2, 2, tones[k % 7 === 0 ? 2 : k % 2])
      }
    }
    return c
  })
}
const TREE_LIGHTS = [[9, 7], [6, 11], [12, 13], [8, 17], [4, 19], [13, 20], [10, 24], [3, 27], [15, 27], [7, 26]]
export function drawPot(g, day, x, floorY, t, still) {
  const festive = festiveOn(day)
  const y = floorY + 3 - POT.h
  R(g, x + 2, floorY + 2, 15, 2, 'rgba(0,0,0,0.5)')
  g.drawImage(potted(seasonOn(day), festive), x, y)
  if (festive)
    TREE_LIGHTS.forEach(([lx, ly], k) => {
      const on = still || (k + Math.floor(t * 1.6)) % 3 !== 0
      const col = ['#ff5d6c', '#ffd36b', '#5fd4ff', '#ff9fe0'][k % 4]
      if (on) R(g, x + lx - 1, y + ly - 1, 3, 3, alpha(col, 0.3))
      P(g, x + lx, y + ly, on ? col : '#1f4a30')
    })
  else if (seasonOn(day) === 'october') g.drawImage(pic('pumpkinlet'), x + 13, floorY - 2)
}
