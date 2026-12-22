// Everything standing on the arcade floor, left to right, and where it stands.
// Plain data and arithmetic, so the tests can check it without a browser.

export const GAMES = [
  {
    id: 'frame-job',
    title: 'Frame Job',
    marquee: ['FRAME', 'JOB'],
    status: 'play',
    href: 'games/frame-job/',
    color: '#e2b44c',
    side: '#2b3a6b',
    tagline: 'A daily art heist',
    blurb: 'Draw the thief’s route through tonight’s museum, slip past the flashlight beams, lift the paintings and get out the green exit.',
    draw: 'A thief’s route through a dark museum',
    twist: 'It pauses at every doorway so you can redraw',
  },
  {
    id: 'firebreak',
    title: 'Firebreak',
    marquee: ['FIRE', 'BREAK'],
    status: 'play',
    href: 'games/firebreak/',
    color: '#ff7a3c',
    side: '#4a1f1a',
    tagline: 'Command the fire crew live',
    daily: 'Daily fire',
    blurb: 'The fire spreads while you work. Mark breaks for your crew to dig, call in water drops, and get ready for the wind to turn. Save as much of the valley as you can.',
    draw: 'Firebreaks for a crew that digs while it burns',
    twist: 'The wind turns 15 seconds in, and you get two water drops',
  },
  {
    id: 'snowplow',
    title: 'Snowplow',
    marquee: ['SNOW', 'PLOW'],
    status: 'play',
    href: 'games/snowplow/',
    color: '#ffd36b',
    side: '#2c3e57',
    tagline: 'Clear the town before the bus',
    blurb: 'Plan the plow’s route through a snowed-in town. The snow keeps falling, the fuel runs down, and the school bus leaves on time.',
    draw: 'The plow’s route through town',
    twist: 'Snow keeps falling, fuel runs down, and the bus leaves at 7:00',
  },
  {
    id: 'herd',
    title: 'Herd',
    marquee: ['HERD'],
    status: 'play',
    href: 'games/herd/',
    color: '#9be36b',
    side: '#24461f',
    tagline: 'Work the dog live',
    daily: 'Daily trial',
    blurb: 'Run the sheepdog in real time and bark to turn the flock. They move as one, run from her, and scatter if you rush them.',
    draw: 'Nothing: you steer the dog live',
    twist: 'The flock reacts to the dog, not to you',
  },
  {
    id: 'downhill',
    title: 'Downhill Line',
    short: 'Downhill',
    // A race: its score is a time in hundredths, and lower wins.
    timed: true,
    marquee: ['DOWN', 'HILL'],
    status: 'play',
    href: 'games/downhill/',
    color: '#8fd3ff',
    side: '#2a3d6e',
    tagline: 'Live downhill racing',
    daily: 'Daily race',
    blurb: 'Steer the skier live through seven gates. Tuck for speed, ease into the turns, and the ice never forgives.',
    draw: 'Nothing: you steer the skier live',
    twist: 'Race a friend’s ghost run from their link',
  },
  {
    id: 'ant-trail',
    title: 'Ant Trail',
    marquee: ['ANT', 'TRAIL'],
    status: 'play',
    href: 'games/ant-trail/',
    color: '#ff9fb2',
    side: '#4a2a1f',
    tagline: 'Forty ants, two scent trails',
    blurb: 'Lay a scent trail to the food and one back home. Forty ants follow them, wobbling, and every narrow gap becomes a traffic jam.',
    draw: 'A scent trail from the nest to the food',
    twist: 'Then you draw the trip home',
  },
  {
    id: 'tide-moat',
    title: 'Tide Moat',
    marquee: ['TIDE', 'MOAT'],
    status: 'play',
    href: 'games/tide-moat/',
    color: '#62e2d0',
    side: '#1c4a52',
    tagline: 'Save the sandcastle',
    blurb: 'Dig trenches to steer a stream away from your sandcastle and heap walls against four rising waves. Water always runs downhill.',
    draw: 'Trenches dug in the sand',
    twist: 'Dig more between waves',
  },
  {
    id: 'minnow',
    title: 'Minnow',
    marquee: ['MINNOW'],
    status: 'play',
    href: 'games/minnow/',
    color: '#5fd4ff',
    side: '#123a5a',
    tagline: 'Little fish, big reef',
    daily: 'Daily swim',
    blurb: 'Steer a little fish home across the reef, gathering its lost family on the way. Barracudas lunge, morays snap; dart clear, or hide in kelp and silver shoals.',
    draw: 'Nothing: you steer the fish live',
    twist: 'Lost fish follow exactly where you swam',
  },
  {
    id: 'lamplighter',
    title: 'Lamplighter',
    marquee: ['LAMP', 'LIGHTER'],
    status: 'play',
    href: 'games/lamplighter/',
    color: '#f4a640',
    side: '#14324a',
    tagline: 'One step, then the wind',
    daily: 'Daily night',
    blurb: 'Walk the town one step at a time, lighting lamps, while the wind takes its turn after yours. Every gust shows up before it blows; stand in its way and the street behind you stays lit.',
    draw: 'Nothing: you take one step a turn',
    twist: 'You can see every gust coming',
    // The first day it counts towards a full day's ticket bonus.
    since: '2026-12-17',
  },
  {
    id: 'floodlight',
    title: 'Floodlight',
    marquee: ['FLOOD', 'LIGHT'],
    status: 'play',
    href: 'games/floodlight/',
    color: '#ffcf6a',
    side: '#2c1a4a',
    tagline: 'A salvage story',
    blurb: 'A rail shooter in a drowned neon city. Duck behind cover, shoot back, grab the salvage and decide when to get out. Four missions and a finale.',
    draw: 'Nothing: you aim, shoot and duck',
    twist: 'Push on for more loot, or get out with what you have',
    story: true,
  },
]

const SIZES = { tokens: [34, 98], cabinet: [52, 118], claw: [62, 122], counter: [84, 122], jukebox: [50, 106] }
const GAP = 20

export const ATTRACTIONS = [
  {
    id: 'tokens',
    kind: 'tokens',
    title: 'Change Machine',
    tagline: 'Free tokens, every day',
    blurb: 'Three free tokens a day for the prize claw. Shiny ones turn up on the carpet now and then, too.',
  },
  ...GAMES.map((g) => ({ ...g, kind: 'cabinet' })),
  {
    id: 'claw',
    kind: 'claw',
    title: 'Prize Claw',
    tagline: 'One token a go',
    blurb: 'Time the drop as the claw swings over the pile. Grab a plush and it goes on your prize shelf by the door.',
  },
  {
    id: 'counter',
    kind: 'counter',
    title: 'Prize Counter',
    tagline: 'Trade tickets for treats',
    blurb: 'Every daily puzzle you finish prints 10 tickets, and so does every Floodlight mission you clear. Finish all of a day’s puzzles for 25 more. Claw prizes print 5. Spend them on the arcade itself.',
  },
  {
    id: 'jukebox',
    kind: 'jukebox',
    title: 'Jukebox',
    tagline: 'Chiptunes, no charge',
    blurb: 'A little chiptune for the room. Pick a song, or switch it off and listen to the machines hum.',
  },
]

// World positions in art pixels. The entrance and its sign take the first stretch.
export const ENTRANCE = 92
export function layout(list = ATTRACTIONS) {
  let x = ENTRANCE
  const placed = list.map((a) => {
    const [w, h] = SIZES[a.kind]
    const out = { ...a, x, w, h, cx: x + w / 2 }
    x += w + GAP
    return out
  })
  return { items: placed, width: x + 64 }
}

// The camera's centre for a selection, kept inside the room.
export function cameraFor(center, viewWidth, worldWidth) {
  if (worldWidth <= viewWidth) return worldWidth / 2
  return Math.max(viewWidth / 2, Math.min(worldWidth - viewWidth / 2, center))
}

// Frame Job used to live at the site root. Its old share links still work.
export function legacyTarget(hash) {
  return /^#(night|practice|endless)(\/|$)/.test(hash || '') ? 'games/frame-job/' + hash : null
}

export const playable = (a) => a.kind === 'cabinet' && a.status === 'play'

// The day in the player's own time zone, for daily tokens and the claw's pile.
export function dayOf(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return date.getFullYear() + '-' + p(date.getMonth() + 1) + '-' + p(date.getDate())
}
