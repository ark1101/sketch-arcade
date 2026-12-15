// The five bosses. Each is a body made of parts: armour that only pings, parts
// that break, and a core that is shut until the parts guarding it are broken.
// A boss works through a list of attacks for its current phase; breaking the
// parts named in a phase's `until` moves it on to the next one.
//
// Attacks:
//   aim   a closing bracket on a part, then a shot (duck, or break the part)
//   slam  a whole-screen wind-up: only cover saves you
//   salvo rockets from parts, which can be shot down in the air
//   adds  calls in help
//   hop   moves to another spot, hidden on the way
//   open / close   opens or shuts a part that is only open sometimes
//   wait  a breather
import { AW, AH } from './pixel.js'

const P = (id, box, hp, more = {}) => ({ id, box, hp, ...more })
const drone = (x, y, at = 0) => ({ kind: 'drone', x, y, screen: true, delay: at })

export const BOSS_DEFS = {
  // A flood-watch drone the size of a van, over the canal mouth.
  heron: {
    name: 'HERON',
    loot: 150,
    pts: 2000,
    at: [160, 58],
    enter: { from: [0, -110], len: 90 },
    parts: [
      P('hull', [-30, -12, 60, 22], 0, { armor: true }),
      P('podL', [-48, -6, 16, 14], 8, { pts: 400 }),
      P('podR', [32, -6, 16, 14], 8, { pts: 400 }),
      P('eye', [-7, -3, 14, 12], 12, { needs: ['podL', 'podR'], core: true }),
    ],
    phases: [
      {
        until: ['podL', 'podR'],
        move: (t) => [Math.sin(t / 80) * 70, Math.sin(t / 29) * 5],
        attacks: [
          { do: 'aim', from: 'eye', aim: 84, rest: 40 },
          { do: 'salvo', from: ['podL', 'podR'], gap: 26, rest: 60 },
          { do: 'aim', from: 'eye', aim: 74, rest: 30 },
          { do: 'wait', len: 50 },
        ],
      },
      {
        until: ['eye'],
        move: (t) => [Math.sin(t / 55) * 80, 18 + Math.sin(t / 23) * 6],
        attacks: [
          { do: 'aim', from: 'eye', aim: 66, rest: 30 },
          { do: 'adds', spawns: [drone(50, 70), drone(270, 64, 30)], rest: 40 },
          { do: 'aim', from: 'eye', aim: 60, rest: 30 },
          { do: 'slam', wind: 84, rest: 60 },
        ],
      },
    ],
  },

  // Ratchet, the Hookjaws' lieutenant, in a salvaged diving hardsuit.
  ratchet: {
    name: 'RATCHET',
    loot: 200,
    pts: 2500,
    at: [160, 158],
    spots: [[-80, 0], [0, 0], [80, 0]],
    enter: { from: [0, 90], len: 70 },
    parts: [
      P('hull', [-15, -64, 30, 64], 0, { armor: true }),
      P('plateL', [-13, -46, 12, 15], 6, { pts: 400 }),
      P('plateR', [1, -46, 12, 15], 6, { pts: 400 }),
      P('helmet', [-7, -63, 14, 13], 14, { needs: ['plateL', 'plateR'], core: true }),
    ],
    phases: [
      {
        until: ['plateL', 'plateR'],
        attacks: [
          { do: 'aim', at: [12, -40], aim: 76, rest: 30 },
          { do: 'salvo', at: [[10, -50]], arc: 60, travel: 96, rest: 40 },
          { do: 'aim', at: [12, -40], aim: 70, rest: 30 },
          { do: 'hop', len: 60 },
        ],
      },
      {
        until: ['helmet'],
        attacks: [
          { do: 'aim', at: [12, -40], aim: 62, rest: 24 },
          { do: 'aim', at: [12, -40], aim: 58, rest: 30 },
          { do: 'salvo', at: [[10, -50], [-10, -50]], gap: 20, arc: 60, travel: 90, rest: 40 },
          { do: 'hop', len: 50 },
        ],
      },
    ],
  },

  // TIDEWATCH's bailiff walker, wading through the deep tank.
  bailiff: {
    name: 'BAILIFF',
    loot: 250,
    pts: 3000,
    at: [160, 178],
    enter: { from: [0, 60], len: 100 },
    parts: [
      P('hull', [-34, -128, 68, 128], 0, { armor: true }),
      P('kneeL', [-32, -58, 15, 15], 8, { pts: 500 }),
      P('kneeR', [17, -58, 15, 15], 8, { pts: 500 }),
      P('cannon', [30, -110, 24, 12], 6, { pts: 400 }),
      P('eye', [-9, -122, 18, 12], 16, { needs: ['kneeL', 'kneeR'], whenOpen: true, core: true }),
    ],
    phases: [
      {
        until: ['kneeL', 'kneeR'],
        move: (t) => [Math.sin(t / 120) * 50, Math.abs(Math.sin(t / 30)) * -3],
        attacks: [
          { do: 'aim', from: 'cannon', aim: 76, rest: 30 },
          { do: 'slam', wind: 80, rest: 50 },
          { do: 'salvo', at: [[-24, -116], [-14, -118], [-4, -120]], gap: 16, rest: 50 },
          { do: 'aim', from: 'cannon', aim: 70, rest: 40 },
        ],
      },
      {
        until: ['eye'],
        move: (t) => [Math.sin(t / 160) * 20, 30],
        attacks: [
          { do: 'open' },
          { do: 'aim', from: 'eye', aim: 70, rest: 30 },
          { do: 'aim', from: 'eye', aim: 62, rest: 30 },
          { do: 'close' },
          { do: 'adds', spawns: [drone(60, 60), drone(260, 56, 24)], rest: 30 },
          { do: 'slam', wind: 76, rest: 40 },
          { do: 'aim', from: 'cannon', aim: 64, rest: 40 },
        ],
      },
    ],
  },

  // Sable Vance's gunship, the Gaff, over the Spire's helipad.
  gaff: {
    name: 'GAFF',
    loot: 300,
    pts: 3500,
    at: [160, 66],
    enter: { from: [-260, -40], len: 110 },
    parts: [
      P('hull', [-46, -16, 92, 30], 0, { armor: true }),
      P('podL', [-66, -6, 18, 12], 6, { pts: 400 }),
      P('podR', [48, -6, 18, 12], 6, { pts: 400 }),
      P('gunL', [-34, 12, 14, 10], 6, { pts: 400 }),
      P('gunR', [20, 12, 14, 10], 6, { pts: 400 }),
      P('cockpit', [-13, -12, 26, 15], 18, { needs: ['podL', 'podR', 'gunL', 'gunR'], core: true }),
    ],
    phases: [
      {
        until: ['podL', 'podR', 'gunL', 'gunR'],
        move: (t) => [Math.sin(t / 70) * 60, Math.sin(t / 35) * 8],
        attacks: [
          { do: 'aim', from: 'gunL', aim: 66, rest: 20 },
          { do: 'aim', from: 'gunR', aim: 66, rest: 30 },
          { do: 'salvo', from: ['podL', 'podR', 'podL', 'podR'], gap: 14, rest: 60 },
          { do: 'wait', len: 30 },
        ],
      },
      {
        until: ['cockpit'],
        move: (t) => [Math.sin(t / 50) * 80, 10 + Math.sin(t / 25) * 8],
        attacks: [
          { do: 'aim', from: 'cockpit', aim: 58, rest: 24 },
          { do: 'adds', spawns: [{ kind: 'hunter', x: 70, y: 40, screen: true }], rest: 30 },
          { do: 'slam', wind: 80, rest: 40 },
          { do: 'aim', from: 'cockpit', aim: 54, rest: 40 },
        ],
      },
    ],
  },

  // The Warden: TIDEWATCH's own crane on the gate crown, and its one eye.
  warden: {
    name: 'WARDEN',
    loot: 400,
    pts: 5000,
    at: [160, 56],
    enter: { from: [0, -120], len: 120 },
    parts: [
      P('hull', [-42, -30, 84, 44], 0, { armor: true }),
      P('clawL', [-62, 4, 18, 34], 10, { pts: 600 }),
      P('clawR', [44, 4, 18, 34], 10, { pts: 600 }),
      P('eye', [-11, -12, 22, 16], 22, { needs: ['clawL', 'clawR'], whenOpen: true, core: true }),
    ],
    phases: [
      {
        until: ['clawL', 'clawR'],
        move: (t) => [Math.sin(t / 90) * 50, Math.sin(t / 40) * 4],
        attacks: [
          { do: 'slam', wind: 78, rest: 40 },
          { do: 'aim', from: 'clawL', aim: 66, rest: 20 },
          { do: 'aim', from: 'clawR', aim: 62, rest: 30 },
          { do: 'adds', spawns: [drone(40, 80), drone(280, 76, 20)], rest: 50 },
        ],
      },
      {
        until: ['eye'],
        move: (t) => [Math.sin(t / 60) * 70, 8 + Math.sin(t / 30) * 6],
        attacks: [
          { do: 'open' },
          { do: 'aim', from: 'eye', aim: 64, rest: 24 },
          { do: 'aim', from: 'eye', aim: 56, rest: 24 },
          { do: 'aim', from: 'eye', aim: 52, rest: 30 },
          { do: 'close' },
          { do: 'slam', wind: 72, rest: 30 },
          { do: 'adds', spawns: [drone(40, 70), { kind: 'hunter', x: 250, y: 50, screen: true, delay: 20 }], rest: 40 },
          { do: 'salvo', at: [[-30, 20], [30, 20], [0, 24]], gap: 18, rest: 50 },
        ],
      },
    ],
  },
}

// ---------- the engine every boss shares ----------

const partOf = (e, id) => e.parts.find((p) => p.id === id)

export function locked(e, p) {
  if (p.armor || p.dead) return true
  if (e.hiding) return true
  if (p.needs && !p.needs.every((id) => partOf(e, id).dead)) return true
  if (p.whenOpen && !e.open) return true
  return false
}

// A part's box on screen.
export function partBox(raid, e, p) {
  const [ox, oy] = origin(raid, e)
  const s = e.s
  return [ox + p.box[0] * s, oy + p.box[1] * s, p.box[2] * s, p.box[3] * s]
}
function origin(raid, e) {
  return e.anchor === 'screen' ? [e.x + e.dx, e.y + e.dy] : [e.x + e.dx - raid.camX, e.y + e.dy]
}
function partCenter(raid, e, id) {
  const b = partBox(raid, e, partOf(e, id))
  return [b[0] + b[2] / 2, b[1] + b[3] / 2]
}
function pointAt(raid, e, at) {
  const [ox, oy] = origin(raid, e)
  return [ox + at[0] * e.s, oy + at[1] * e.s]
}

export const bossHp = (e) => e.parts.reduce((n, p) => n + Math.max(0, p.hp), 0)
export const bossMax = (e) => e.parts.reduce((n, p) => n + p.max, 0)

// Where an attack comes from, on screen.
export function threatPoint(raid, e) {
  const th = e.threat
  if (!th) return null
  if (th.from) return partCenter(raid, e, th.from)
  if (th.at) return pointAt(raid, e, th.at)
  return [AW / 2, AH / 2]
}

function makeBoss(key) {
  const def = BOSS_DEFS[key]
  return {
    def,
    init(raid, e) {
      e.parts = def.parts.map((p) => ({ ...p, max: p.hp, flash: 0, dead: false }))
      e.x = def.at[0]
      e.y = def.at[1]
      e.anchor = 'screen'
      e.phase = 0
      e.pt = 0 // ticks into this phase
      e.ai = 0 // which attack
      e.act = null
      e.threat = null
      e.open = false
      e.hiding = true
      e.spot = def.spots ? 1 : -1
      e.goal = def.spots ? def.spots[1].slice() : [0, 0]
      e.dx = def.enter.from[0]
      e.dy = def.enter.from[1]
      e.entering = def.enter.len
      e.blend = null
      e.name = def.name
    },

    update(raid, e, api) {
      for (const p of e.parts) if (p.flash > 0) p.flash--
      e.pt++
      // Arriving.
      if (e.entering > 0) {
        const u = api.ease(1 - (e.entering - 1) / def.enter.len)
        e.dx = def.enter.from[0] * (1 - u) + e.goal[0] * u
        e.dy = def.enter.from[1] * (1 - u) + e.goal[1] * u
        if (--e.entering === 0) {
          e.hiding = false
          e.pt = 0
          api.emit(raid, 'boss', { id: e.id, name: def.name })
        }
        return
      }
      // Moving: along the phase's path, or gliding to the spot it chose.
      const ph = def.phases[e.phase]
      let want = ph.move ? ph.move(e.pt) : e.goal
      if (e.blend) {
        const u = api.ease(Math.min(1, e.blend.t++ / 40))
        want = [e.blend.from[0] + (want[0] - e.blend.from[0]) * u, e.blend.from[1] + (want[1] - e.blend.from[1]) * u]
        if (u >= 1) e.blend = null
      }
      if (ph.move || e.blend) {
        e.dx = want[0]
        e.dy = want[1]
      } else {
        e.dx += (want[0] - e.dx) * 0.09
        e.dy += (want[1] - e.dy) * 0.09
      }
      if (raid.phase !== 'fight') return
      // Attacking.
      const list = ph.attacks
      const a = list[e.ai % list.length]
      if (!e.act) e.act = { t: 0, done: -1, n: 0 }
      if (act(raid, e, a, api)) {
        e.ai++
        e.act = null
      }
    },

    partAt(raid, e, x, y, slack) {
      for (let i = e.parts.length - 1; i >= 0; i--) {
        const p = e.parts[i]
        if (p.dead) continue
        const a = p.armor ? 0 : slack
        const b = partBox(raid, e, p)
        if (x >= b[0] - a && x < b[0] + b[2] + a && y >= b[1] - a && y < b[1] + b[3] + a) return p
      }
      return null
    },

    hit(raid, e, p, x, y, api) {
      if (locked(e, p)) return api.emit(raid, 'ping', { x, y })
      raid.stats.hits++
      p.hp--
      p.flash = 6
      if (p.hp > 0) return api.emit(raid, 'hit', { x, y, kind: 'boss', id: e.id, part: p.id })
      p.dead = true
      raid.stats.score += p.pts || 300
      api.emit(raid, 'break', { x, y, id: e.id, part: p.id })
      // Breaking the part an attack comes from stops that attack.
      if (e.threat && e.threat.from === p.id) {
        e.threat = null
        if (e.act) e.act.done = e.act.t
      }
      if (p.core) return defeat(raid, e, api)
      const ph = def.phases[e.phase]
      if (ph.until.every((id) => partOf(e, id).dead) && e.phase + 1 < def.phases.length) {
        e.phase++
        e.pt = 0
        e.ai = 0
        e.act = null
        e.threat = null
        e.open = false
        e.blend = { from: [e.dx, e.dy], t: 0 }
        api.emit(raid, 'phase', { id: e.id, phase: e.phase })
      }
    },
  }
}

// One tick of an attack. Returns true when it's over.
function act(raid, e, a, api) {
  const s = e.act
  const t = ++s.t
  const rest = a.rest ?? 30
  switch (a.do) {
    case 'wait':
      return t >= a.len
    case 'open':
    case 'close':
      e.open = a.do === 'open'
      api.emit(raid, a.do, { id: e.id })
      return true
    case 'aim':
    case 'slam': {
      if (t === 1) {
        if (a.from && partOf(e, a.from).dead) return true
        e.threat = { kind: a.do, from: a.from, at: a.at, t: 0, len: Math.round((a.aim ?? a.wind) * raid.mode.aim) }
        api.emit(raid, a.do === 'aim' ? 'aim' : 'brace', { id: e.id })
      }
      if (s.done < 0 && e.threat) {
        if (++e.threat.t >= e.threat.len) {
          strike(raid, e, api)
          s.done = t
        }
        return false
      }
      return t - s.done >= rest
    }
    case 'salvo': {
      const from = a.from || a.at
      const gap = a.gap ?? 20
      if (s.n < from.length && t >= 1 + s.n * gap) {
        const src = from[s.n++]
        const point = typeof src === 'string' ? (partOf(e, src).dead ? null : partCenter(raid, e, src)) : pointAt(raid, e, src)
        if (point) api.launch(raid, e, point[0], point[1], { travel: a.travel || 84, arc: a.arc ?? 16 })
        if (s.n === from.length) s.done = t
      }
      return s.done >= 0 && t - s.done >= rest
    }
    case 'adds':
      if (t === 1) for (const spec of a.spawns) api.spawn(raid, spec)
      return t >= rest
    case 'hop': {
      const len = a.len ?? 50
      if (t === 1) {
        const spots = BOSS_DEFS[e.boss].spots
        const others = spots.map((_, i) => i).filter((i) => i !== e.spot)
        e.spot = others[Math.floor(raid.rand() * others.length)]
        e.goal = spots[e.spot].slice()
        e.hiding = true
        api.emit(raid, 'hop', { id: e.id })
      }
      if (t >= len) e.hiding = false
      return t >= len + 10
    }
  }
  return true
}

function strike(raid, e, api) {
  const kind = e.threat.kind
  const [x, y] = threatPoint(raid, e)
  e.threat = null
  api.emit(raid, kind === 'slam' ? 'slam' : 'fire', { id: e.id, x, y, boss: true })
  if (api.exposed(raid)) api.hurt(raid, e)
  else api.emit(raid, 'block', { x: AW / 2 + (raid.rand() - 0.5) * 120, y: AH - 24 - raid.rand() * 30, big: kind === 'slam' })
}

function defeat(raid, e, api) {
  const def = BOSS_DEFS[e.boss]
  e.dead = true
  e.t = 0
  e.threat = null
  e.open = true
  raid.stats.kills++
  raid.stats.score += def.pts
  raid.stats.loot += def.loot
  api.emit(raid, 'loot', { x: e.x + e.dx, y: e.y + e.dy, value: def.loot, id: e.id })
  // Whatever it called in goes down with it.
  for (const o of raid.enemies) {
    if (o === e || o.dead) continue
    if (o.kind === 'rocket') o.gone = true
    else if (o.kind !== 'crate') {
      o.dead = true
      o.t = 0
    }
  }
  api.emit(raid, 'bossdown', { id: e.id, name: def.name })
}

export const BOSSES = Object.fromEntries(Object.keys(BOSS_DEFS).map((k) => [k, makeBoss(k)]))
