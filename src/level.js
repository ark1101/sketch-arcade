import { rng, pick, int, shuffle } from './rng.js'
import { COLS, ROWS, FLOOR, WALL, PLINTH, DISPLAY, LOCK, ROOM_TOPS, WALL_ROWS, ROOM_H, tileAt, clearOf } from './grid.js'
import { compilePatrol, PATROL_TURN, CAMERA_TURN } from './guards.js'

const PI = Math.PI,
  H = PI / 2

// Gallery layouts in local coordinates: 13 x 5 tiles, x right, y down.
// Rows 0 and 4 stay open so every doorway connects. Solids: [x, y, w, h, type].
export const TEMPLATES = [
  {
    key: 'hall',
    minLevel: 0,
    solids: [
      [3, 2, 1, 1],
      [9, 2, 1, 1],
    ],
    guards: [{ route: [{ x: 1.5, y: 1.5, dwell: 1 }, { x: 11.5, y: 1.5, dwell: 1 }] }],
  },
  {
    key: 'divider',
    minLevel: 0,
    solids: [[4, 2, 5, 1, DISPLAY]],
    guards: [
      {
        route: [
          { x: 2.5, y: 0.5, dwell: 0.5 },
          { x: 10.5, y: 0.5, dwell: 0.5 },
          { x: 10.5, y: 4.5, dwell: 0.5 },
          { x: 2.5, y: 4.5, dwell: 0.5 },
        ],
      },
    ],
  },
  {
    key: 'colonnade',
    minLevel: 0,
    solids: [
      [2, 1, 1, 1],
      [2, 3, 1, 1],
      [6, 1, 1, 1],
      [6, 3, 1, 1],
      [10, 1, 1, 1],
      [10, 3, 1, 1],
    ],
    guards: [{ route: [{ x: 0.8, y: 2.5, dwell: 1.2 }, { x: 12.2, y: 2.5, dwell: 1.2 }] }],
  },
  {
    key: 'sentry',
    minLevel: 0,
    solids: [
      [3, 1, 1, 1],
      [3, 3, 1, 1],
      [9, 1, 1, 1],
      [9, 3, 1, 1],
    ],
    guards: [
      {
        turn: 2.4,
        route: [
          { x: 6.5, y: 2.5, look: 0, dwell: 1 },
          { x: 6.5, y: 2.5, look: H, dwell: 1 },
          { x: 6.5, y: 2.5, look: PI, dwell: 1 },
          { x: 6.5, y: 2.5, look: -H, dwell: 1 },
        ],
      },
    ],
  },
  {
    key: 'alcoves',
    minLevel: 1,
    solids: [
      [0, 2, 3, 1, DISPLAY],
      [10, 2, 3, 1, DISPLAY],
    ],
    guards: [
      {
        route: [
          { x: 3.5, y: 1.5, dwell: 0.4 },
          { x: 9.5, y: 1.5, dwell: 0.4 },
          { x: 9.5, y: 3.5, dwell: 0.4 },
          { x: 3.5, y: 3.5, dwell: 0.4 },
        ],
      },
    ],
  },
  {
    key: 'crossing',
    minLevel: 2,
    only: [1],
    solids: [
      [4, 2, 1, 1],
      [6, 2, 1, 1],
      [8, 2, 1, 1],
    ],
    guards: [
      { route: [{ x: 1.5, y: 1.5, dwell: 1 }, { x: 7.5, y: 1.5, dwell: 1 }] },
      { route: [{ x: 11.5, y: 3.5, dwell: 1 }, { x: 5.5, y: 3.5, dwell: 1 }] },
    ],
  },
  // Added with the night of 2026-12-16 (modern: older nights never draw them).
  {
    key: 'vault',
    modern: true,
    minLevel: 1,
    // A strongroom with one way in. Its painting hangs inside.
    solids: [
      [4, 1, 5, 1, DISPLAY],
      [4, 2, 1, 1, DISPLAY],
      [8, 2, 1, 1, DISPLAY],
      [4, 3, 2, 1, DISPLAY],
      [7, 3, 2, 1, DISPLAY],
    ],
    prize: [6, 1],
    guards: [
      {
        route: [
          { x: 2.5, y: 0.5, dwell: 0.6 },
          { x: 10.5, y: 0.5, dwell: 0.6 },
          { x: 10.5, y: 4.5, dwell: 0.6 },
          { x: 2.5, y: 4.5, dwell: 0.6 },
        ],
      },
    ],
  },
  {
    key: 'staircase',
    modern: true,
    minLevel: 1,
    // Display cases stepping across the room: go round one end or the other.
    solids: [
      [1, 1, 3, 1, DISPLAY],
      [4, 2, 3, 1, DISPLAY],
      [7, 3, 3, 1, DISPLAY],
    ],
    guards: [
      {
        route: [
          { x: 4.5, y: 0.5, dwell: 0.6 },
          { x: 11.5, y: 0.5, dwell: 0.6 },
          { x: 11.5, y: 2.5, dwell: 0.6 },
          { x: 7.5, y: 1.5, dwell: 0.6 },
        ],
      },
    ],
  },
]

const WINGS = ['East Wing', 'West Wing', 'North Wing', 'Upper Gallery', 'Garden Wing', 'Old Annex', 'Glass Pavilion', 'Lower Hall']
const ROOMS = ['Portrait Hall', 'Map Room', 'Sculpture Court', 'Blue Gallery', 'Clock Room', 'Glass Hall', 'Tapestry Room', 'Print Room', 'Lantern Gallery', 'Old Masters']
const GUARDS = ['Rosa', 'Dmitri', 'Ines', 'Walt', 'Priya', 'Otto', 'June', 'Marco', 'Lena', 'Abe', 'Noor', 'Felix']
const SKIN = ['#f1c9a5', '#d9a273', '#a86f45', '#7a4a2c', '#e8b894']
const PALETTE = ['#e8c170', '#d9583b', '#3c6e9f', '#6fa36b', '#efe3c8', '#2b2f4a', '#c97fb0', '#87c5d6', '#f2a65a', '#3f8f86']
const COLORS = ['Ochre', 'Cobalt', 'Vermilion', 'Umber', 'Viridian', 'Rose', 'Indigo', 'Saffron']
const ADJ = ['Quiet', 'Drowned', 'Golden', 'Sleeping', 'Borrowed', 'Last', 'Distant', 'Paper']
const NOUN = ['Harbor', 'Orchard', 'Lighthouse', 'Garden', 'Violin', 'Staircase', 'Comet', 'Ferry', 'Window', 'Fox']
const PEOPLE = ['Clockmaker', 'Beekeeper', 'Cartographer', 'Fencer', 'Ferryman', 'Astronomer', 'Glassblower']
const HOURS = ['Dusk', 'Dawn', 'Noon', 'Midnight']

function title(r) {
  switch (int(r, 0, 3)) {
    case 0:
      return 'Study in ' + pick(r, COLORS)
    case 1:
      return 'The ' + pick(r, ADJ) + ' ' + pick(r, NOUN)
    case 2:
      return pick(r, NOUN) + ' at ' + pick(r, HOURS)
    default:
      return 'Portrait of a ' + pick(r, PEOPLE)
  }
}
function art(r) {
  const colors = shuffle(r, PALETTE)
  const shapes = []
  for (let k = 0; k < 3; k++) {
    const kind = pick(r, ['rect', 'circle', 'band'])
    shapes.push({ kind, x: r(), y: r(), w: 0.25 + r() * 0.45, h: 0.2 + r() * 0.4, color: colors[k + 1] })
  }
  return { bg: colors[0], shapes }
}

export const ROUND_LIMIT = 45 // seconds before the night shift sweeps the building
export const WINGS_PER_NIGHT = 3

// Wing n of an endless run. A wing the solver can't beat is rebuilt from the
// next seed, so pass a check (wing => boolean) to keep only beatable ones.
export function makeEndlessWing(id, n, check = () => true, tries = 6) {
  let wing = null
  for (let k = 0; k < tries; k++) {
    const seed = 'endless:' + id + (k ? '~' + k : '')
    wing = makeWing(seed, n, pick(rng(seed + ':name:' + n), WINGS))
    if (check(wing)) return wing
  }
  return wing
}

// Cameras, the vault and staircase layouts, and locked doors arrived on this
// night. Earlier nights stay exactly as they were, so old saves and links
// still replay the same.
export const MODERN_FROM = '2026-12-16'

export function makeNight(seed) {
  const r = rng(seed + ':night')
  const names = shuffle(r, WINGS)
  const modern = !/^\d{4}-\d{2}-\d{2}$/.test(seed) || seed >= MODERN_FROM
  return Array.from({ length: WINGS_PER_NIGHT }, (_, i) => makeWing(seed, i, names[i], { modern }))
}

// Endless mode keeps going past the third wing; guards stop getting quicker here.
export const LEVEL_CAP = 5

export function makeWing(seed, index, name = 'Wing ' + (index + 1), { modern = true } = {}) {
  const r = rng(seed + ':wing:' + index)
  const level = index
  const hard = Math.min(level, LEVEL_CAP)
  const grid = new Uint8Array(COLS * ROWS).fill(FLOOR)
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++)
      if (i === 0 || i === COLS - 1 || WALL_ROWS.includes(j)) grid[j * COLS + i] = WALL

  // One two-tile doorway per wall row. Consecutive doors are far apart, so
  // every gallery has to be crossed rather than walked straight through.
  const doors = []
  let c = int(r, 2, 11)
  doors.push(c)
  for (let k = 1; k < WALL_ROWS.length; k++) {
    const gap = k === 3 ? 3 : 4
    const options = []
    for (let x = 1; x <= 12; x++) if (Math.abs(x - c) >= gap) options.push(x)
    c = pick(r, options)
    doors.push(c)
  }
  doors.forEach((x, k) => {
    grid[WALL_ROWS[k] * COLS + x] = FLOOR
    grid[WALL_ROWS[k] * COLS + x + 1] = FLOOR
  })

  // Three different layouts per wing. Some only fit a particular gallery.
  const pool = shuffle(r, TEMPLATES.filter((t) => t.minLevel <= level && (modern || !t.modern)))
  const templates = [0, 1, 2].map((k) => {
    const i = pool.findIndex((t) => !t.only || t.only.includes(k))
    return pool.splice(i, 1)[0]
  })
  const roomNames = shuffle(r, ROOMS)
  const guardNames = shuffle(r, GUARDS)
  const speed = 1 + 0.15 * hard,
    range = 3.6 + 0.3 * hard
  const guards = []
  const rooms = templates.map((tpl, k) => {
    const top = ROOM_TOPS[k]
    const flip = r() < 0.5
    for (const [x, y, w, h, type = PLINTH] of tpl.solids) {
      const x0 = flip ? 13 - x - w : x
      for (let dx = 0; dx < w; dx++)
        for (let dy = 0; dy < h; dy++) grid[(top + y + dy) * COLS + 1 + x0 + dx] = type
    }
    // The first gallery of the first wing is empty: a calm place to learn.
    if (!(level === 0 && k === 0))
      for (const g of tpl.guards) {
        const points = g.route.map((p) => ({
          x: 1 + (flip ? 13 - p.x : p.x),
          y: top + p.y,
          dwell: p.dwell,
          look: p.look == null ? null : flip ? PI - p.look : p.look,
        }))
        const patrol = compilePatrol(points, speed, g.turn ?? PATROL_TURN)
        guards.push({
          id: guards.length,
          name: guardNames[guards.length],
          skin: pick(r, SKIN),
          room: k,
          patrol,
          phase: r() * patrol.period,
          range,
          half: 0.45,
        })
      }
    const prize = tpl.prize && { i: 1 + (flip ? 12 - tpl.prize[0] : tpl.prize[0]), j: top + tpl.prize[1] }
    return { name: roomNames[k], top, key: tpl.key, flip, prize }
  })

  // A locked shortcut door, and its key somewhere below it.
  const lock = modern ? addLock(rng(seed + ':lock:' + index), level, grid, doors) : null

  const start = { x: doors[0] + 1, y: 18.6 }
  const doorCenters = doors.map((x, k) => ({ x: x + 1, y: WALL_ROWS[k] + 0.5 }))
  if (lock) doorCenters.push({ x: lock.x + 1, y: lock.row + 0.5 })
  const spots = (k) => {
    const top = ROOM_TOPS[k],
      out = []
    for (let j = top - 1; j <= top + ROOM_H; j++)
      for (let i = 1; i < COLS - 1; i++) {
        const t = tileAt(grid, i, j)
        if (t !== WALL && t !== DISPLAY) continue
        if (t === WALL && j !== top - 1 && j !== top + ROOM_H) continue
        // A painting can hang on any wall face that looks into this gallery.
        if (j >= top && tileAt(grid, i, j - 1) === FLOOR) out.push({ i, j, face: 'up', x: i + 0.5, y: j - 0.5 })
        if (j < top + ROOM_H && tileAt(grid, i, j + 1) === FLOOR)
          out.push({ i, j, face: 'down', x: i + 0.5, y: j + 1.5 })
      }
    return out.filter(
      (s) => s.y > top && s.y < top + ROOM_H && doorCenters.every((d) => Math.hypot(d.x - s.x, d.y - s.y) > 1.7),
    )
  }
  const count = [2, 3, 3][level] ?? 3
  const paintingRooms = level === 0 ? [0, 2] : shuffle(r, [0, 1, 2]).slice(0, count)
  const values = shuffle(r, [100, 200, 300])
  const titles = new Set()
  const paintings = paintingRooms.map((k, n) => {
    const options = spots(k)
    // A vault keeps its painting inside.
    const prize = rooms[k].prize && options.find((p) => p.i === rooms[k].prize.i && p.j === rooms[k].prize.j && p.face === 'down')
    const s = prize || pick(r, options)
    let name = title(r)
    while (titles.has(name)) name = title(r)
    titles.add(name)
    return { ...s, room: k, value: values[n], title: name, art: art(r) }
  })

  if (modern) addCameras(rng(seed + ':cameras:' + index), level, grid, doors, paintings, guards, lock)

  return {
    seed,
    index,
    level,
    name,
    grid,
    doors,
    start,
    exit: { x: doors[3] + 1, y: 0.5 },
    rooms,
    guards,
    paintings,
    ...(lock ? { lock } : {}),
  }
}

// From the second wing on, sometimes: a second doorway in one of the inner
// walls, nearer the way on than the open one, locked. The key lies in the
// gallery below, off the obvious path.
function addLock(r, level, grid, doors) {
  if (level < 1 || r() < 0.4) return null
  for (const m of shuffle(r, [1, 2])) {
    const row = WALL_ROWS[m],
      here = doors[m],
      next = doors[m + 1]
    const options = []
    for (let x = 1; x <= 12; x++) {
      if (Math.abs(x - here) < 4) continue
      if (Math.abs(x - next) >= Math.abs(here - next) - 1) continue
      let open = true
      // Clear floor two deep on both sides, so it never opens onto a case.
      for (const dx of [0, 1]) for (const dy of [-2, -1, 1, 2]) if (tileAt(grid, x + dx, row + dy) !== FLOOR) open = false
      if (open) options.push(x)
    }
    if (!options.length) continue
    const x = pick(r, options)
    const room = m - 1,
      top = ROOM_TOPS[room]
    const spots = []
    for (let j = top; j < top + ROOM_H; j++)
      for (let i = 1; i < COLS - 1; i++) {
        const p = { x: i + 0.5, y: j + 0.5 }
        if (!clearOf(grid, p, 0.35) || Math.abs(p.x - (x + 1)) < 4) continue
        if (Math.abs(p.x - (doors[room] + 1)) < 2.5) continue
        spots.push(p)
      }
    if (!spots.length) continue
    grid[row * COLS + x] = LOCK
    grid[row * COLS + x + 1] = LOCK
    return { row, x, room: m, key: pick(r, spots) }
  }
  return null
}

// Wall cameras from the second wing on: fixed to the back wall of a gallery,
// sweeping on a timer. They can't hear, and they never turn to stare.
function addCameras(r, level, grid, doors, paintings, guards, lock) {
  const count = level >= 4 ? 2 : level >= 1 ? 1 : 0
  // Quieter galleries first, so a camera doesn't pile onto two guards.
  const crowd = [0, 1, 2].map((k) => guards.filter((g) => g.room === k).length)
  const order = shuffle(r, [0, 1, 2]).sort((a, b) => crowd[a] - crowd[b])
  let placed = 0
  for (const k of order) {
    if (placed >= count) break
    const top = ROOM_TOPS[k]
    const exit = doors[k + 1] + 1,
      entry = doors[k] + 1
    const spots = []
    for (let i = 1; i < COLS - 1; i++) {
      const x = i + 0.5
      if (tileAt(grid, i, top - 1) !== WALL || tileAt(grid, i, top) !== FLOOR) continue
      // Not staring straight into a display case.
      if (tileAt(grid, i, top + 1) !== FLOOR) continue
      if (Math.abs(x - exit) < 3 || Math.abs(x - entry) < 2) continue
      if (lock?.row === top - 1 && Math.abs(x - (lock.x + 1)) < 3) continue
      if (paintings.some((p) => p.face === 'down' && p.j === top - 1 && Math.abs(p.i - i) < 2)) continue
      spots.push(x)
    }
    if (!spots.length) continue
    const x = pick(r, spots),
      y = top + 0.25
    // Aim at the middle of the gallery and sweep either side of it.
    const mid = Math.atan2(ROOM_H / 2, 7.5 - x)
    const span = 0.7 + r() * 0.25
    const a0 = Math.max(0.15, mid - span),
      a1 = Math.min(PI - 0.15, mid + span)
    const dwell = 0.8 + r() * 0.6
    const patrol = compilePatrol(
      [
        { x, y, look: a0, dwell },
        { x, y, look: a1, dwell },
      ],
      1,
      CAMERA_TURN,
    )
    guards.push({
      id: guards.length,
      name: 'the camera',
      kind: 'camera',
      skin: null,
      room: k,
      patrol,
      phase: r() * patrol.period,
      range: 4.6,
      half: 0.3,
    })
    placed++
  }
}
