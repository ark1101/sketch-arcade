// The raid itself, as a pure simulation: 60 ticks a second, no DOM, no clock.
// An area plays out the same way from the same inputs, so a run can be
// replayed (and checked) from its input log alone.
//
// The camera rides a rail through an area's beats. In each beat enemies pop out
// of cover, fly in or rise from the water, take aim (a closing red bracket) and
// fire. Stand up to shoot; hold cover to duck, dodge and reload. The clock is
// the dropship's patience: clear a beat and it waits a little longer.
import { rng } from './rng.js'
import { AW, AH } from './pixel.js'
import { BOSSES } from './bosses.js'

export const TPS = 60
export const COVER_TICKS = 8 // to duck or to stand back up
export const SHOT_GAP = 7 // ticks between shots
export const HURT_GRACE = 80 // ticks of grace after taking a hit
export const INTRO_TICKS = 100
export const CLEAR_TICKS = 70
export const LOOT_MULT = [1, 1.5, 2] // salvage is worth more the deeper you go

// Every kind of thing in a scene. `box` is the hit box around the anchor point
// (the feet, for people), at scale 1; `pts` is the score for taking it down.
export const KIND = {
  raider: { hp: 1, aim: 74, hide: 54, pts: 100, box: [-5, -23, 10, 23], how: 'pop', team: 'hook' },
  brute: { hp: 3, aim: 86, hide: 64, pts: 250, box: [-7, -27, 14, 27], how: 'pop', team: 'hook' },
  launcher: { hp: 1, aim: 66, hide: 80, pts: 150, box: [-5, -23, 10, 23], how: 'pop', team: 'hook', fires: 'rocket' },
  diver: { hp: 1, aim: 58, hide: 70, pts: 120, box: [-5, -16, 10, 16], how: 'pop', team: 'tide' },
  drone: { hp: 1, aim: 70, pts: 150, box: [-7, -5, 14, 10], how: 'fly', team: 'tide' },
  hunter: { hp: 3, aim: 64, pts: 300, box: [-10, -6, 20, 12], how: 'fly', team: 'tide' },
  turret: { hp: 5, aim: 76, pts: 350, box: [-8, -10, 16, 12], how: 'fixed', team: 'tide' },
  chaser: { hp: 2, aim: 70, pts: 200, box: [-10, -20, 20, 20], how: 'chase', team: 'hook' },
  rocket: { hp: 1, pts: 60, box: [-3, -3, 6, 6], how: 'proj', team: 'hook' },
  scav: { hp: 1, pts: 0, box: [-5, -22, 10, 22], how: 'pop', neutral: true },
  crate: { hp: 1, pts: 10, box: [-7, -10, 14, 10], how: 'loot', neutral: true },
  boss: { hp: 1, pts: 0, box: [0, 0, 0, 0], how: 'boss', team: 'boss' },
}
export const hostile = (e) => !KIND[e.kind].neutral && e.kind !== 'rocket'

// How hard the city fights back. `aim` scales every wind-up (bigger is slower),
// `time` the clock, `plates` adds armour, and `score` scales the area score.
export const MODES = {
  story: { aim: 1.35, time: 1.4, plates: 1, score: 0.5, name: 'Story' },
  normal: { aim: 1, time: 1, plates: 0, score: 1, name: 'Normal' },
  hard: { aim: 0.72, time: 0.8, plates: 0, score: 1.5, name: 'Hard' },
}

// Takedowns in a row without a miss build a multiplier on their points.
export const COMBO_STEP = 5
export const comboMult = (n) => 1 + Math.min(4, Math.floor(n / COMBO_STEP)) * 0.5

// An area's stars: one for getting out, two for a clean, careful fight, three
// for a perfect one.
export function starsFor(how, accuracy, hurt) {
  if (how !== 'clear') return 0
  return 1 + (accuracy >= 0.6 && hurt <= 1 ? 1 : 0) + (accuracy >= 0.75 && hurt === 0 ? 1 : 0)
}

// What the player carries in, from the Lantern's upgrades.
export function loadout(up = {}) {
  return {
    mag: [6, 8, 10][up.mag || 0],
    reload: [26, 15][up.reload || 0],
    plates: 3 + (up.plates || 0),
    flash: up.flash ? 1 : 0,
    assist: [2, 4][up.sight || 0],
  }
}

// ---------- starting an area ----------

// `seed` (the day, on an arcade run) varies the fight's small chances.
export function newRaid(area, { areaIndex = 0, gear = loadout(), mode = 'normal', seed = null } = {}) {
  const beat0 = area.beats[0]
  const m = MODES[mode] || MODES.normal
  const raid = {
    area,
    areaIndex,
    gear,
    mode: m,
    modeKey: MODES[mode] ? mode : 'normal',
    rand: rng('floodlight:' + area.id + (seed ? ':' + seed : '')),
    tick: 0,
    phase: 'intro',
    phaseT: 0,
    beat: 0,
    wave: 0,
    waveT: 0,
    spawned: 0,
    camX: area.scroll ? 0 : beat0.cam ?? 0,
    pan: null,
    timer: Math.round(area.time * m.time) * TPS,
    player: {
      plates: gear.plates + m.plates,
      ammo: gear.mag,
      cover: 0, // 0 standing … 1 in cover
      covered: 0, // ticks spent fully in cover, for reloading
      gap: 0,
      grace: 0,
      flashes: gear.flash,
      stun: 0, // ticks left on a flashbang
    },
    enemies: [],
    props: [], // the cover enemies hide behind: { x, y, w, h, side, beat, style }
    nextId: 1,
    events: [],
    stats: { shots: 0, hits: 0, kills: 0, hurt: 0, score: 0, loot: 0, scavs: 0, crates: 0, combo: 0, maxCombo: 0 },
    result: null,
  }
  emit(raid, 'say', { lines: area.intro || [] })
  return raid
}

const emit = (raid, type, data = {}) => raid.events.push({ type, t: raid.tick, ...data })

// Where a thing is on screen right now.
export function screenPos(raid, e) {
  return e.anchor === 'screen' ? [e.x + e.dx, e.y + e.dy] : [e.x + e.dx - raid.camX, e.y + e.dy]
}
const exposed = (raid) => raid.player.cover < 0.5

// ---------- one tick ----------

// input: { duck: bool, shots: [[x, y], ...] in screen pixels, flash: bool }
export function step(raid, input = {}) {
  if (raid.result) return raid
  raid.tick++
  raid.phaseT++
  const p = raid.player
  // Ducking and standing.
  const want = input.duck ? 1 : 0
  if (p.cover !== want) p.cover = Math.max(0, Math.min(1, p.cover + (want ? 1 : -1) / COVER_TICKS))
  p.covered = p.cover === 1 ? p.covered + 1 : 0
  if (p.covered === raid.gear.reload && p.ammo < raid.gear.mag) {
    p.ammo = raid.gear.mag
    emit(raid, 'reload')
  }
  if (p.gap > 0) p.gap--
  if (p.grace > 0) p.grace--
  if (p.stun > 0) p.stun--

  if (raid.phase === 'intro') {
    if (raid.phaseT >= INTRO_TICKS) startBeat(raid)
  } else if (raid.phase === 'pan') {
    const pan = raid.pan
    const u = Math.min(1, raid.phaseT / pan.len)
    const e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2
    if (!raid.area.scroll) raid.camX = pan.from + (pan.to - pan.from) * e
    if (u >= 1) startBeat(raid)
  } else if (raid.phase === 'fight') {
    fight(raid, input)
  } else if (raid.phase === 'cleared') {
    if (raid.phaseT >= (raid.area.beats[raid.beat].outro ?? CLEAR_TICKS)) finish(raid, 'clear')
  }
  if (raid.area.scroll && raid.phase !== 'cleared') raid.camX += raid.area.scroll
  // Things keep moving in every phase (the dead fall, crates settle).
  for (const e of raid.enemies) update(raid, e)
  raid.enemies = raid.enemies.filter((e) => !e.gone)
  return raid
}

function startBeat(raid) {
  raid.props = raid.props.filter((p) => p.beat >= raid.beat - 1)
  // A boss gets a fresh clock of its own.
  const clock = Math.round((raid.area.beats[raid.beat].clock || 0) * raid.mode.time)
  if (clock) {
    raid.timer = Math.max(raid.timer, clock * TPS)
    emit(raid, 'clock', { secs: clock })
  }
  raid.phase = 'fight'
  raid.phaseT = 0
  raid.wave = 0
  raid.waveT = 0
  raid.spawned = 0
  emit(raid, 'contact')
}

function fight(raid, input) {
  const p = raid.player
  const beat = raid.area.beats[raid.beat]
  const waves = beat.waves
  // Spawning the current wave on its schedule.
  const wave = waves[raid.wave]
  while (raid.spawned < wave.length && wave[raid.spawned].at <= raid.waveT) spawn(raid, wave[raid.spawned++])
  raid.waveT++
  // A flashbang can be lobbed from cover.
  if (input.flash && p.flashes > 0) {
    p.flashes--
    p.stun = 150
    emit(raid, 'flash')
  }
  // Shots land on the screen, in whole pixels: the same here as in a replay.
  for (const [x, y] of input.shots || []) shoot(raid, onScreen(x, AW), onScreen(y, AH))
  // The dropship's clock.
  raid.timer--
  if (raid.timer <= 0) {
    raid.timer = 0
    return finish(raid, 'timeout')
  }
  // Wave cleared: the next one, or the next beat.
  const left = raid.enemies.some((e) => hostile(e) && !e.dead && e.wave === raid.wave && e.beat === raid.beat)
  if (raid.spawned >= wave.length && !left) {
    if (raid.wave + 1 < waves.length) {
      raid.wave++
      raid.waveT = 0
      raid.spawned = 0
      return
    }
    const secs = Math.round((beat.bonus ?? 6) * raid.mode.time)
    raid.timer += secs * TPS
    emit(raid, 'bonus', { secs })
    // Rockets still in the air fizzle out.
    for (const e of raid.enemies) if (e.kind === 'rocket' && !e.dead) e.gone = true
    const next = raid.area.beats[raid.beat + 1]
    if (!next) {
      raid.phase = 'cleared'
      raid.phaseT = 0
      emit(raid, 'cleared')
      return
    }
    raid.beat++
    raid.phase = 'pan'
    raid.phaseT = 0
    raid.pan = { from: raid.camX, to: next.cam ?? raid.camX, len: next.pan ?? 70 }
    // Crates left behind are left behind.
    for (const e of raid.enemies) if (e.kind === 'crate' || e.kind === 'scav') e.gone = true
    if (next.say) emit(raid, 'say', { lines: next.say })
  }
}

function finish(raid, how) {
  const s = raid.stats
  const secs = Math.floor(raid.timer / TPS)
  const acc = s.shots ? s.hits / s.shots : 0
  const bonus = how === 'clear' ? { time: secs * 20, aim: Math.round(acc * 300), clean: s.hurt ? 0 : 500 } : { time: 0, aim: 0, clean: 0 }
  const raw = s.score + bonus.time + bonus.aim + bonus.clean
  raid.result = {
    how,
    score: Math.round(raw * raid.mode.score),
    raw,
    mode: raid.modeKey,
    stars: starsFor(how, acc, s.hurt),
    maxCombo: s.maxCombo,
    bonus,
    loot: how === 'clear' ? s.loot : 0,
    lost: how === 'clear' ? 0 : s.loot,
    accuracy: acc,
    secs,
  }
  raid.phase = how
  emit(raid, how)
}

// ---------- the player's shots ----------

const onScreen = (v, size) => Math.max(0, Math.min(size - 1, Math.round(v)))

function shoot(raid, x, y) {
  const p = raid.player
  if (raid.phase !== 'fight' || !exposed(raid) || p.gap > 0) return
  if (p.ammo <= 0) return emit(raid, 'empty')
  p.ammo--
  p.gap = SHOT_GAP
  raid.stats.shots++
  const target = hitTest(raid, x, y)
  if (!target) {
    breakCombo(raid)
    return emit(raid, 'miss', { x, y })
  }
  const { e, part } = target
  if (KIND[e.kind].how === 'boss') return BOSSES[e.boss].hit(raid, e, part, x, y, api)
  damage(raid, e, x, y)
}

// The front-most thing under the crosshair, allowing a little slack.
export function hitTest(raid, x, y) {
  const a = raid.gear.assist
  for (let i = raid.enemies.length - 1; i >= 0; i--) {
    const e = raid.enemies[i]
    if (e.dead || e.gone) continue
    if (KIND[e.kind].how === 'boss') {
      const part = BOSSES[e.boss].partAt(raid, e, x, y, a)
      if (part) return { e, part }
      continue
    }
    const b = hitBox(raid, e)
    if (b && x >= b[0] - a && x < b[0] + b[2] + a && y >= b[1] - a && y < b[1] + b[3] + a) return { e }
  }
  return null
}

// The part of a thing that can be hit, on screen: its box, cut by the cover
// it's hiding behind.
export function hitBox(raid, e) {
  const k = KIND[e.kind]
  const s = e.s * (e.grow || 1)
  const [sx, sy] = screenPos(raid, e)
  let x0 = sx + k.box[0] * s,
    y0 = sy + k.box[1] * s,
    x1 = x0 + k.box[2] * s,
    y1 = y0 + k.box[3] * s
  if (e.clip) {
    const c = e.clip,
      cx = e.anchor === 'screen' ? c.x : c.x - raid.camX
    if (c.side === 'u') y1 = Math.min(y1, c.y)
    else if (c.side === 'l') x1 = Math.min(x1, cx)
    else if (c.side === 'r') x0 = Math.max(x0, cx)
  }
  if (x1 - x0 < 2 || y1 - y0 < 2) return null
  return [x0, y0, x1 - x0, y1 - y0]
}

function damage(raid, e, x, y, n = 1) {
  const k = KIND[e.kind]
  raid.stats.hits++
  e.hp -= n
  e.flash = 6
  if (k.neutral && e.kind === 'scav') {
    raid.stats.scavs++
    const fine = Math.min(raid.stats.loot, 50)
    raid.stats.loot -= fine
    raid.stats.score = Math.max(0, raid.stats.score - 200)
    emit(raid, 'scav', { x, y, fine })
    e.dead = true
    e.state = 'flee'
    e.t = 0
    return
  }
  if (e.hp > 0) return emit(raid, 'hit', { x, y, kind: e.kind, id: e.id })
  e.dead = true
  e.t = 0
  if (e.kind === 'crate') {
    const value = Math.round(e.loot * LOOT_MULT[raid.areaIndex])
    raid.stats.loot += value
    raid.stats.crates++
    raid.stats.score += k.pts
    return emit(raid, 'loot', { x, y, value, id: e.id })
  }
  raid.stats.kills++
  const s = raid.stats
  s.combo++
  s.maxCombo = Math.max(s.maxCombo, s.combo)
  const mult = comboMult(s.combo)
  const pts = Math.round(k.pts * mult)
  s.score += pts
  emit(raid, 'kill', { x, y, kind: e.kind, id: e.id, team: k.team, pts, mult })
  if (s.combo % COMBO_STEP === 0 && mult > comboMult(s.combo - 1)) emit(raid, 'combo', { n: s.combo, mult })
  if (e.drop) {
    const value = Math.round(e.drop * LOOT_MULT[raid.areaIndex])
    raid.stats.loot += value
    emit(raid, 'loot', { x, y: y - 8, value, id: e.id })
  }
}

// ---------- enemies ----------

function spawn(raid, spec, extra = {}) {
  const k = KIND[spec.kind]
  const e = {
    id: raid.nextId++,
    kind: spec.kind,
    beat: raid.beat,
    wave: raid.wave,
    anchor: spec.screen || raid.area.scroll ? 'screen' : 'world',
    x: spec.x,
    y: spec.y,
    dx: 0,
    dy: 0,
    s: spec.s || 1,
    hp: spec.hp || k.hp,
    aim: Math.round((spec.aim || k.aim) * raid.mode.aim),
    hide: spec.hide ?? k.hide ?? 0,
    side: spec.side || 'u',
    delay: spec.delay ?? 0,
    stay: spec.stay ?? 120,
    loot: spec.loot || 0,
    drop: spec.drop || 0,
    state: 'wait',
    t: 0,
    aimT: 0,
    flash: 0,
    face: spec.face || (spec.x < (spec.screen || raid.area.scroll ? AW / 2 : raid.camX + AW / 2) ? 1 : -1),
    look: spec.look ?? Math.floor(raid.rand() * 4),
    spec,
    ...extra,
  }
  if (k.how === 'pop') {
    const s = e.s
    const h = -k.box[1] * s,
      w = k.box[2] * s
    const cover = (spec.cover ?? 10) * s
    // Hidden behind the cover it pops out from; the clip line is that cover's edge.
    // side 'u' rises from behind something low; 'l' and 'r' lean out from the left
    // or the right edge of something tall.
    if (e.side === 'u') e.clip = { side: 'u', y: spec.y - cover }
    else if (e.side === 'l') e.clip = { side: 'r', x: spec.x - w / 2 - 1 }
    else e.clip = { side: 'l', x: spec.x + w / 2 + 1 }
    e.hidden = e.side === 'u' ? [0, h - cover + 2] : e.side === 'l' ? [-w - 2, 0] : [w + 2, 0]
    e.dx = e.hidden[0]
    e.dy = e.hidden[1]
    // The cover itself, unless the scene already has it or the enemy rides in on it.
    if (spec.prop !== false && !raid.area.scroll) {
      const style = spec.prop || raid.area.props || 'crate'
      if (e.side === 'u') raid.props.push({ x: spec.x - w / 2 - 5 * s, y: spec.y - cover, w: w + 10 * s, h: cover, side: 'u', beat: raid.beat, style, anchor: e.anchor })
      else {
        // Pillars and doorways run from the top of the screen to the floor.
        const pw = 14 * s,
          x = e.side === 'l' ? e.clip.x - pw : e.clip.x
        raid.props.push({ x, y: 0, w: pw, h: spec.y, side: e.side, beat: raid.beat, style, anchor: e.anchor })
      }
    }
    if (raid.area.scroll) e.ride = spec.ride || 'boat'
  } else if (k.how === 'fly' || k.how === 'chase') {
    // `from` is where it flies in from, relative to where it settles.
    const sx = e.anchor === 'screen' ? spec.x : spec.x - raid.camX
    e.dx = spec.from ? spec.from[0] : sx < AW / 2 ? -sx - 30 : AW - sx + 30
    e.dy = spec.from ? spec.from[1] : k.how === 'chase' ? 0 : -30
    e.enter = spec.enter || 50
  } else if (k.how === 'boss') {
    e.boss = spec.boss
    BOSSES[spec.boss].init(raid, e, api)
  }
  raid.enemies.push(e)
  if (k.how !== 'loot') emit(raid, 'spawn', { kind: e.kind, id: e.id })
  return e
}

function update(raid, e) {
  const k = KIND[e.kind]
  if (e.flash > 0) e.flash--
  e.t++
  if (e.dead) {
    // Down and out: people fall, machines drop into the water, crates burst.
    if (e.t > (k.how === 'boss' ? 240 : k.how === 'fly' ? 50 : 40)) e.gone = true
    if (k.how === 'boss') return
    if (k.how === 'fly' || k.how === 'chase') e.dy += 1 + e.t * 0.08
    return
  }
  if (raid.phase !== 'fight' && raid.phase !== 'pan' && k.how !== 'boss') return
  const stunned = raid.player.stun > 0 && k.team && k.team !== 'boss'
  switch (k.how) {
    case 'pop':
      return pop(raid, e, k, stunned)
    case 'fly':
    case 'chase':
      return fly(raid, e, k, stunned)
    case 'fixed':
      return aimCycle(raid, e, stunned)
    case 'proj':
      return proj(raid, e)
    case 'loot':
      // On a ride, salvage floats past and is gone if you miss it.
      if (raid.area.scroll) {
        e.dx -= raid.area.scroll
        if (e.x + e.dx < -20) e.gone = true
      }
      return
    case 'boss':
      return BOSSES[e.boss].update(raid, e, api)
  }
}

const ease = (u) => (u >= 1 ? 1 : 1 - (1 - u) ** 3)

// Pop out from cover, aim, fire; duck back and do it again.
function pop(raid, e, k, stunned) {
  const out = (u) => {
    e.dx = e.hidden[0] * (1 - u)
    e.dy = e.hidden[1] * (1 - u)
  }
  switch (e.state) {
    case 'wait':
      if (e.t >= e.delay) go(e, 'out')
      return
    case 'out':
      out(ease(e.t / 9))
      if (e.t >= 9) go(e, e.kind === 'scav' ? 'stay' : 'aim')
      return
    case 'stay': // a scavenger, minding their own business
      if (e.t >= e.stay) go(e, 'in')
      return
    case 'aim':
      if (stunned) return
      e.aimT++
      if (e.aimT === 1) emit(raid, 'aim', { id: e.id })
      if (e.aimT >= e.aim) fire(raid, e, k)
      return
    case 'fired':
      if (e.t < 14) return
      return go(e, e.hide > 0 ? 'in' : 'aim')
    case 'in':
      out(1 - ease(e.t / 9))
      if (e.t >= 9) {
        if (e.kind === 'scav') e.gone = true
        else go(e, 'hidden')
      }
      return
    case 'hidden':
      if (e.t >= e.hide) go(e, 'out')
      return
  }
}

// Fly in, hover, aim and fire, drift to a new spot.
function fly(raid, e, k, stunned) {
  const bob = Math.sin((raid.tick + e.id * 17) / 14) * (e.kind === 'chaser' ? 1 : 2)
  if (e.state === 'wait') {
    if (e.t >= e.delay) {
      go(e, 'enter')
      e.from = [e.dx, e.dy]
    }
    return
  }
  if (e.state === 'enter' || e.state === 'move') {
    const u = ease(e.t / e.enter)
    e.dx = e.from[0] * (1 - u) + (e.to ? e.to[0] : 0) * u
    e.dy = e.from[1] * (1 - u) + (e.to ? e.to[1] : 0) * u + bob
    if (e.t >= e.enter) go(e, 'aim')
    return
  }
  e.dy = (e.to ? e.to[1] : 0) + bob
  if (e.kind === 'chaser') e.dx = (e.to ? e.to[0] : 0) + Math.sin((raid.tick + e.id * 31) / 40) * 10
  if (e.state === 'aim') {
    if (stunned) return
    e.aimT++
    if (e.aimT === 1) emit(raid, 'aim', { id: e.id })
    if (e.aimT >= e.aim) fire(raid, e, k)
  } else if (e.state === 'fired' && e.t >= 18) {
    // Drift somewhere new before the next shot.
    e.from = [e.dx, e.dy]
    const r = raid.rand
    e.to = [Math.round((r() - 0.5) * 70), Math.round((r() - 0.5) * 30)]
    e.enter = 40
    go(e, 'move')
  }
}

// Turrets: aim, fire, wait.
function aimCycle(raid, e, stunned) {
  if (e.state === 'wait') return e.t >= e.delay && go(e, 'aim')
  if (e.state === 'aim') {
    if (stunned) return
    e.aimT++
    if (e.aimT === 1) emit(raid, 'aim', { id: e.id })
    if (e.aimT >= e.aim) fire(raid, e, KIND[e.kind])
  } else if (e.state === 'fired' && e.t >= 40) go(e, 'aim')
}

// A rocket or a thrown charge flies at the player, growing as it comes.
function proj(raid, e) {
  const u = Math.min(1, e.t / e.travel)
  e.grow = 0.6 + u * 1.8
  e.dx = (e.target[0] - e.x) * u
  e.dy = (e.target[1] - e.y) * u - Math.sin(u * Math.PI) * e.arc
  if (u >= 1) {
    e.gone = true
    if (exposed(raid)) hurt(raid, e)
    else emit(raid, 'block', { x: e.target[0], y: e.target[1], big: true })
  }
}

function go(e, state) {
  e.state = state
  e.t = 0
  if (state === 'aim') e.aimT = 0
}

function fire(raid, e, k) {
  go(e, 'fired')
  const [x, y] = screenPos(raid, e)
  if (k.fires === 'rocket' || e.spec.fires === 'rocket') {
    launch(raid, e, x, y - 16 * e.s)
    return
  }
  emit(raid, 'fire', { id: e.id, x, y })
  if (exposed(raid)) hurt(raid, e)
  else emit(raid, 'block', { x: AW / 2 + (raid.rand() - 0.5) * 120, y: AH - 20 - raid.rand() * 30 })
}

function launch(raid, from, x, y, opts = {}) {
  const r = raid.rand
  emit(raid, 'launch', { x, y })
  return spawn(
    raid,
    { kind: 'rocket', x, y, screen: true },
    { anchor: 'screen', travel: Math.round((opts.travel || 80) * raid.mode.aim), arc: opts.arc ?? 20, target: [Math.round(AW / 2 + (r() - 0.5) * 140), Math.round(AH / 2 + 10 + r() * 30)], grow: 0.6, state: 'fly', wave: -1 },
  )
}

function breakCombo(raid) {
  if (raid.stats.combo >= COMBO_STEP) emit(raid, 'comboLost', { n: raid.stats.combo })
  raid.stats.combo = 0
}

function hurt(raid, e) {
  const p = raid.player
  if (p.grace > 0) return emit(raid, 'graze', { id: e?.id })
  breakCombo(raid)
  p.plates--
  p.grace = HURT_GRACE
  raid.stats.hurt++
  emit(raid, 'hurt', { id: e?.id, plates: p.plates })
  // Everyone else aiming gets knocked back a little, so hits don't chain.
  for (const o of raid.enemies) {
    if (o.state === 'aim') o.aimT = Math.min(o.aimT, o.aim - 30)
    if (o.threat) o.threat.t = Math.min(o.threat.t, o.threat.len - 30)
    if (o.kind === 'rocket' && !o.dead) o.t = Math.min(o.t, o.travel - 30)
  }
  if (p.plates <= 0) finish(raid, 'down')
}

// Helpers the bosses use, so they play by the same rules.
const api = { emit, spawn, fire, launch, hurt, damage, go, exposed, screenPos, ease }

// ---------- reading the state ----------

// Ticks until the next thing hits you, if you're standing.
export function aimLeft(e) {
  if (e.dead || e.gone) return Infinity
  if (e.state === 'aim') return e.aim - e.aimT
  if (e.threat) return e.threat.len - e.threat.t
  if (e.kind === 'rocket') return e.travel - e.t
  return Infinity
}
export const threat = (raid) => raid.enemies.reduce((m, e) => Math.min(m, aimLeft(e)), Infinity)

// Input logs only note changes: [tick, { duck?, shots?, flash? }]. Ducking
// holds until the next entry that says otherwise.
export function recorder() {
  const log = []
  let duck = false
  return {
    log,
    note(tick, input) {
      const entry = {}
      if (!!input.duck !== duck) entry.duck = duck = !!input.duck
      if (input.shots && input.shots.length) entry.shots = input.shots
      if (input.flash) entry.flash = true
      if (Object.keys(entry).length) log.push([tick, entry])
    },
  }
}

// Plays a whole area from an input log.
export const MAX_TICKS = TPS * 60 * 20
export function replay(area, log, opts) {
  const raid = newRaid(area, opts)
  let i = 0,
    duck = false
  while (!raid.result && raid.tick < MAX_TICKS) {
    const t = raid.tick + 1
    const input = { duck, shots: [] }
    while (i < log.length && log[i][0] === t) {
      const entry = log[i++][1]
      if ('duck' in entry) input.duck = duck = entry.duck
      if (entry.shots) input.shots.push(...entry.shots)
      if (entry.flash) input.flash = true
    }
    step(raid, input)
    raid.events.length = 0
  }
  return raid
}
