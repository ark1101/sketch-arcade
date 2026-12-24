// What a fight's result has to say for itself: the three stars and what each
// is for, and one line on what would have gone better. Plain words, no page.
import { KIND, starsFor } from './sim.js'

const pct = (n) => Math.round(n * 100)
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times')

// The stars, as [{ won, text }], matching the rules' starsFor. `live` words them
// for a fight that's still on.
export const medals = ({ stars }, live = false) => [live ? 'Get out' : 'You got out', '60% aim, hit once at most', '75% aim, never hit'].map((text, i) => ({ text, won: i < stars }))

// The stars you'd leave with if the fight ended now. Before the first shot, all three.
export const standing = ({ shots, hits, hurt }) => ({ stars: starsFor('clear', shots ? hits / shots : 1, hurt) })

// What stands between this and the next star.
export function starTip({ stars, accuracy, maxCombo }, hurt) {
  if (stars >= 3) return maxCombo >= 20 ? 'Nothing to add. That’s how it’s done.' : 'All three stars. For a higher score, make takedowns in a row without a miss.'
  const need = stars === 2 ? 0.75 : 0.6
  const [shaky, hit] = [accuracy < need, hurt > (stars === 2 ? 0 : 1)]
  const which = stars === 2 ? 'third' : 'second'
  if (shaky && hit) return `For the ${which} star, land ${pct(need)}% of your shots (you landed ${pct(accuracy)}%) and get hit ${stars === 2 ? 'by nothing' : 'once at most'} (you were hit ${times(hurt)}).`
  if (shaky) return `You landed ${Math.min(pct(accuracy), pct(need) - 1)}% of your shots. ${pct(need)}% earns the ${which} star.`
  return stars === 2 ? 'One hit cost you the third star, and 500 points for no damage.' : `You were hit ${times(hurt)}. Once at most earns the second star.`
}

const FOES = {
  raider: 'A Hookjaw’s shot got you',
  brute: 'A Hookjaw brute got you. They take three hits, so start on them early',
  launcher: 'A launcher got you',
  chaser: 'A chaser got you',
  diver: 'A water sentry got you',
  drone: 'A drone got you',
  hunter: 'A hunter drone got you. They take three hits, so start on them early',
  turret: 'A turret got you. They take five hits, so duck between bursts',
  rocket: 'A rocket got you. You can shoot them out of the air',
}
// Why a raid was lost: `by` is what landed the last hit.
export function lossTip(how, by) {
  if (how === 'timeout') return 'The clock only runs while there’s shooting, and each fight you clear adds time. Go for whoever’s left before the crates.'
  const foe = KIND[by?.kind]?.how === 'boss' ? `${by.name} got you. Duck when the bracket turns red, and when it says BRACE` : FOES[by?.kind] || 'Someone got you'
  return foe + (/red/.test(foe) ? '.' : '. When a bracket turns red, duck.')
}
