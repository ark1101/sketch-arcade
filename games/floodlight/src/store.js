// The save: credits, upgrades from the Lantern's stash, how far each mission
// has got, and which way the story ended. One key, one object.
import { MISSIONS } from './story.js'

export const KEY = 'floodlight:1'

export function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
export function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode or full storage: play on without saving */
  }
}

// Each upgrade has levels; `up[key]` is how many are bought.
export const UPGRADES = [
  { key: 'mag', levels: [{ cost: 300, name: 'EXTENDED MAG', desc: '8 rounds before you reload.' }, { cost: 700, name: 'DRUM MAG', desc: '10 rounds before you reload.' }] },
  { key: 'reload', levels: [{ cost: 500, name: 'QUICK HANDS', desc: 'Reload in cover almost twice as fast.' }] },
  { key: 'plates', levels: [{ cost: 400, name: 'EXTRA PLATE', desc: 'Take 4 hits instead of 3.' }, { cost: 900, name: 'HEAVY VEST', desc: 'Take 5 hits.' }] },
  { key: 'sight', levels: [{ cost: 400, name: 'RED-DOT SIGHT', desc: 'Near misses count as hits.' }] },
  { key: 'flash', levels: [{ cost: 600, name: 'FLASHBANG', desc: 'One per area. Press F to freeze every gun for two seconds.' }] },
]
export const CLEAR_BONUS = (i) => 100 * (i + 1)
export const STAR_PAY = (i) => 15 * (i + 1) // credits for each new star in mission i
export const MODE_KEYS = ['story', 'normal', 'hard']
export const ARCADE_CONTINUES = 3
export const CONTINUE_COST = 1000
export const FULL_RUN = 0.5 // extra salvage for clearing a mission in one raid

const blank = () => ({
  v: 1,
  credits: 0,
  up: { mag: 0, reload: 0, plates: 0, sight: 0, flash: 0 },
  missions: MISSIONS.map(() => ({ cleared: false, best: 0, drop: 0, clears: 0, stars: [0, 0, 0] })),
  mode: 'normal',
  arcade: { best: 0, runs: 0, mode: 'normal' },
  learned: { duck: 0, crate: 0, scav: 0 }, // first-time hints, until they stick
  prologue: false,
  ending: null,
  sold: false, // Meridian pays for the key once
  stats: { raids: 0, extracts: 0, fails: 0, kills: 0, banked: 0 },
})

const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : lo)

// Reads the save, repairing anything missing or out of range.
export function load() {
  const s = read(KEY)
  const b = blank()
  if (!s || typeof s !== 'object') return b
  b.credits = int(s.credits, 0, 1e9)
  for (const u of UPGRADES) b.up[u.key] = int(s.up?.[u.key], 0, u.levels.length)
  b.missions = b.missions.map((m, i) => {
    const o = s.missions?.[i] || {}
    const stars = [0, 1, 2].map((k) => int(o.stars?.[k], 0, 3))
    return { cleared: !!o.cleared, best: int(o.best, 0, 1e9), drop: int(o.drop, 0, 2), clears: int(o.clears, 0, 1e6), stars }
  })
  b.mode = MODE_KEYS.includes(s.mode) && (s.mode !== 'hard' || hardOpen(b)) ? s.mode : 'normal'
  b.arcade = { best: int(s.arcade?.best, 0, 1e9), runs: int(s.arcade?.runs, 0, 1e6), mode: s.arcade?.mode === 'hard' ? 'hard' : 'normal' }
  for (const k of Object.keys(b.learned)) b.learned[k] = int(s.learned?.[k], 0, 99)
  b.prologue = !!s.prologue
  b.ending = s.ending === 'open' || s.ending === 'sell' ? s.ending : null
  b.sold = !!s.sold || b.ending === 'sell'
  for (const k of Object.keys(b.stats)) b.stats[k] = int(s.stats?.[k], 0, 1e9)
  return b
}
export const save = (s) => write(KEY, s)

export const unlocked = (s, i) => i === 0 || s.missions[i - 1].cleared
// Hard mode and the arcade run open up once the finale is cleared.
export const hardOpen = (s) => !!s.missions[s.missions.length - 1]?.cleared
export const totalStars = (s) => s.missions.reduce((n, m) => n + m.stars.reduce((a, b) => a + b, 0), 0)

// Records an area's stars; returns the credits earned by any new ones.
export function award(s, mission, area, stars) {
  const m = s.missions[mission]
  const gained = Math.max(0, stars - m.stars[area])
  if (!gained) return 0
  m.stars[area] = stars
  const pay = gained * STAR_PAY(mission)
  s.credits += pay
  s.stats.banked += pay
  return pay
}
export const cleared = (s) => s.missions.filter((m) => m.cleared).length
export const nextUpgrade = (s, key) => UPGRADES.find((u) => u.key === key).levels[s.up[key]] || null

export function buy(s, key) {
  const lv = nextUpgrade(s, key)
  if (!lv || s.credits < lv.cost) return false
  s.credits -= lv.cost
  s.up[key]++
  save(s)
  return true
}
