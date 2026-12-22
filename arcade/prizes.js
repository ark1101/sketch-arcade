// The prize counter: tickets come from finishing daily puzzles and winning
// plush from the claw, and buy things for the arcade itself. Pure logic, so
// the tests can check the sums.
import { monthOf, MONTH_NAMES } from './season.js'

export const TICKETS_PER_PUZZLE = 10
export const TICKETS_PER_PLUSH = 5
// A bonus for a day on which every daily puzzle got finished.
export const TICKETS_PER_FULL_DAY = 25

// What the arcade looks like before anything's bought.
export const DEFAULT_LOOK = { cat: 'ginger', neon: 'classic', carpet: 'confetti', song: 'none', ceiling: 'none', cabinet: 'classic', visitor: 'none', outfit: 'none' }

export const SHOP = [
  { id: 'tuxedo', group: 'cat', name: 'Tuxedo cat', price: 20, note: 'Black coat, white socks, very formal.' },
  { id: 'calico', group: 'cat', name: 'Calico cat', price: 20, note: 'Patches of ginger and black on white.' },
  { id: 'grey', group: 'cat', name: 'Grey tabby', price: 20, note: 'Stripes, and a look of mild disapproval.' },
  { id: 'mint', group: 'neon', name: 'Mint & gold neon', price: 30, note: 'Re-gas the big sign in mint and gold.' },
  { id: 'sunset', group: 'neon', name: 'Sunset neon', price: 30, note: 'Re-gas the big sign in orange and rose.' },
  { id: 'stars', group: 'carpet', name: 'Starry carpet', price: 40, note: 'Planets and stars, cinema style.' },
  { id: 'checker', group: 'carpet', name: 'Checkerboard carpet', price: 40, note: 'Purple squares with neon flecks.' },
  { id: 'disco', group: 'ceiling', name: 'Mirror ball', price: 60, note: 'Hangs over the floor and throws light everywhere.' },
  { id: 'bonus', group: 'song', name: 'Bonus Round', price: 50, note: 'A fourth song for the jukebox.' },
  { id: 'woodgrain', group: 'cabinet', name: 'Woodgrain cabinets', price: 45, note: 'Walnut veneer on every machine, like it’s 1981.' },
  { id: 'chrome', group: 'cabinet', name: 'Chrome cabinets', price: 55, note: 'Polished steel bodies that catch the neon.' },
  { id: 'snowball', group: 'visitor', name: 'Weekend visitor', price: 45, note: 'A fluffy white cat who naps on the machines on Saturdays and Sundays.' },
  // Sold in their month only (1 to 12), and yours for good once bought.
  { id: 'woolly', group: 'outfit', name: 'Winter woollies', price: 25, month: 12, note: 'A bobble hat and scarf for the cat, knitted in December only.' },
  { id: 'pumpkin', group: 'outfit', name: 'Pumpkin bed', price: 25, month: 10, note: 'A carved pumpkin for the cat to sleep in, October only.' },
]

export const prizeById = (id) => SHOP.find((p) => p.id === id) || null

export function ticketsFor({ puzzles = 0, plush = 0, full = 0, spent = 0 }) {
  return Math.max(0, puzzles * TICKETS_PER_PUZZLE + plush * TICKETS_PER_PLUSH + full * TICKETS_PER_FULL_DAY - spent)
}

// Seasonal prizes are on sale only in their month; the rest always are.
export const onSale = (p, day) => !p.month || monthOf(day) === p.month
export const backIn = (p) => 'Back in ' + MONTH_NAMES[p.month - 1]
// The seasonal prize on sale on `day` as a line for the ticker, if there is one.
export function seasonNews(day) {
  const p = SHOP.find((q) => q.month && onSale(q, day))
  return p ? [(MONTH_NAMES[p.month - 1] + ' only: ' + p.name + ' at the prize counter').toUpperCase()] : []
}

// Buying: returns the new state, or a reason it can't happen. `day` is the
// player's day, which seasonal prizes go by.
export function buy(state, id, tickets, day = null) {
  const p = prizeById(id)
  if (!p) return { error: 'No such prize.' }
  if (state.owned.includes(id)) return { error: 'Already yours.' }
  if (!onSale(p, day)) return { error: backIn(p) + '.' }
  if (tickets < p.price) return { error: 'You need ' + (p.price - tickets) + ' more tickets.' }
  return {
    owned: [...state.owned, id],
    spent: state.spent + p.price,
    look: { ...state.look, [p.group]: id },
  }
}

// Wearing or putting away something already bought. Songs aren't worn.
export function toggle(look, id) {
  const p = prizeById(id)
  if (!p || p.group === 'song') return look
  return { ...look, [p.group]: look[p.group] === id ? DEFAULT_LOOK[p.group] : id }
}

// What the floor shows while you browse: the prize you're looking at, tried on.
export function preview(look, id) {
  const p = prizeById(id)
  if (!p || p.group === 'song') return look
  return { ...look, [p.group]: id }
}

// Saved state can be stale or hand-edited: keep only what makes sense.
export function cleanState(saved) {
  const owned = Array.isArray(saved?.owned) ? [...new Set(saved.owned.filter((id) => prizeById(id)))] : []
  const spent = Number.isInteger(saved?.spent) && saved.spent >= 0 ? saved.spent : owned.reduce((n, id) => n + prizeById(id).price, 0)
  const look = { ...DEFAULT_LOOK }
  for (const g of Object.keys(DEFAULT_LOOK)) {
    const v = saved?.look?.[g]
    if (owned.includes(v) && prizeById(v).group === g) look[g] = v
  }
  return { owned, spent, look }
}
