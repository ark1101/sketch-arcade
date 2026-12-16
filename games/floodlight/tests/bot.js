// A bot that plays an area roughly like a steady human: it waits a moment
// before shooting anything new, misses some shots, ducks when a bracket is
// nearly closed and reloads in cover. Used to check that every area can be
// cleared on the clock, with room to spare, and to drive the page in browser
// tests.
import { newRaid, step, hitBox, aimLeft, KIND, recorder } from '../src/sim.js'
import { locked, partBox } from '../src/bosses.js'
import { rng } from '../src/rng.js'

// `late` is how many ticks of warning the bot sometimes needs and doesn't get;
// `swap` is how long it takes to move the crosshair to a new target.
export const STEADY = { react: 16, miss: 0.25, late: 0, swap: 0 }
export const HUMAN = { react: 34, miss: 0.35, late: 10, swap: 14 }

// Returns a function that decides one tick's input for a raid.
export function makeBot({ skill = STEADY, greedy = true, seed = 1, key = '' } = {}) {
  const { react, miss, late, swap } = skill
  const r = rng('bot' + seed + key)
  const seen = new Map()
  let duck = false,
    last = null,
    lastShot = -99,
    current = null
  return (raid) => {
    if (raid !== current) {
      // A new area: forget the last one.
      current = raid
      seen.clear()
      duck = false
      last = null
      lastShot = -99
    }
    const p = raid.player
    const danger = Math.min(...raid.enemies.map(aimLeft), Infinity)
    const targets = []
    for (const e of raid.enemies) {
      if (e.dead || e.gone) continue
      const k = KIND[e.kind]
      if (e.kind === 'scav') continue
      if (e.kind === 'crate' && !greedy) continue
      if (k.how === 'boss') {
        for (const part of e.parts) {
          if (part.dead || locked(e, part)) continue
          const b = partBox(raid, e, part)
          targets.push({ id: e.id + ':' + part.id, b, urgency: e.threat ? e.threat.len - e.threat.t : 999 })
        }
        continue
      }
      const b = hitBox(raid, e)
      if (!b || b[0] + b[2] < 0 || b[0] > 320 || b[1] > 180 || b[1] + b[3] < 0) continue
      // A greedy player opens crates while nothing is about to fire.
      targets.push({ id: e.id, b, urgency: e.kind === 'crate' ? (greedy ? 70 : 2000) : aimLeft(e) })
    }
    for (const t of targets) if (!seen.has(t.id)) seen.set(t.id, raid.tick)
    const ready = targets.filter((t) => raid.tick - seen.get(t.id) >= react).sort((a, b) => a.urgency - b.urgency)
    // Duck when something is about to land, or to reload.
    if (danger <= 10 + Math.floor(r() * 6) - (r() < 0.04 ? late : 0)) duck = true
    else if (p.ammo === 0) duck = true
    else if (duck && p.ammo < raid.gear.mag && p.covered < raid.gear.reload && danger > 40) duck = true
    else if (duck && danger > 22) duck = false
    if (duck && p.ammo === 0 && p.covered < raid.gear.reload) duck = true
    const shots = []
    const t = ready[0]
    const settled = t && (t.id === last || raid.tick - lastShot >= swap)
    if (!duck && p.cover < 0.5 && p.gap === 0 && p.ammo > 0 && t && settled && raid.phase === 'fight') {
      last = t.id
      lastShot = raid.tick
      const off = r() < miss ? 9 + r() * 8 : 0
      shots.push([Math.round(t.b[0] + t.b[2] / 2 + (r() < 0.5 ? -off : off)), Math.round(t.b[1] + t.b[3] / 2)])
    }
    return { duck, shots }
  }
}

// `day` seeds the fight as an arcade run does; `seed` is the bot's own luck.
export function playArea(area, { gear, areaIndex = 0, skill = STEADY, greedy = true, seed = 1, mode = 'normal', day = null, limit = 60 * 60 * 8 } = {}) {
  const raid = newRaid(area, { gear, areaIndex, mode, seed: day })
  const bot = makeBot({ skill, greedy, seed, key: area.id })
  const rec = recorder()
  while (!raid.result && raid.tick < limit) {
    const input = bot(raid)
    rec.note(raid.tick + 1, input)
    step(raid, input)
    raid.events.length = 0
  }
  return { raid, log: rec.log }
}
