// Special days. From START on, each daily game has one day of the week when
// its level comes with something extra: gusts in Firebreak on Mondays, a
// stubborn black sheep in Herd on Tuesdays, and so on. There are more daily
// games than days of the week, so Wednesday has two. Days before START never
// have one, so every old run replays exactly as it was played.
//
// No DOM here: the games' level builders and the hi-score server both use it.
export const START = '2026-12-18'

// dow: day of the week, 0 Sunday to 6 Saturday.
export const SPECIALS = [
  { game: 'ant-trail', dow: 0, name: 'Picnic Sunday', tag: 'PICNIC', blurb: 'A dropped sandwich: a second pile of food, worth double.' },
  { game: 'firebreak', dow: 1, name: 'Gusty Monday', tag: 'GUSTS', blurb: 'Gusts swing the wind round and whip it up for a few seconds at a time.' },
  { game: 'herd', dow: 2, name: 'Black Sheep Tuesday', tag: 'STRAY', blurb: 'The black sheep won’t flock. She wanders off and only runs when the dog is close.' },
  { game: 'downhill', dow: 3, name: 'Mogul Wednesday', tag: 'MOGULS', blurb: 'Bumps across the piste. Hit them fast and you fly.' },
  { game: 'lamplighter', dow: 3, name: 'Wet Wednesday', tag: 'RAIN', blurb: 'Two showers drift across town. Lamps under the rain go out, except the one she’s standing at.' },
  { game: 'tide-moat', dow: 4, name: 'Storm Thursday', tag: 'STORM', blurb: 'A storm swell drives the waves in higher on one side of the beach.' },
  { game: 'minnow', dow: 5, name: 'Turtle Friday', tag: 'TURTLE', blurb: 'A sea turtle cruises the reef. Fish in her shadow are safe from everything.' },
  { game: 'snowplow', dow: 6, name: 'Salt Saturday', tag: 'SALT', blurb: 'A load of grit: streets the plow salts stay clear of new snow.' },
]

const DAY = /^\d{4}-\d{2}-\d{2}$/
export const weekday = (day) => new Date(day + 'T00:00:00Z').getUTCDay()

// The special a game has on a day, or null. Practice levels never have one.
export function specialOn(game, day) {
  if (typeof day !== 'string' || !DAY.test(day) || day < START) return null
  const dow = weekday(day)
  return SPECIALS.find((s) => s.game === game && s.dow === dow) || null
}

// Every special running on a day.
export const specialsOn = (day) => SPECIALS.filter((s) => specialOn(s.game, day))
