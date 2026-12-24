// How to play, in four moving pictures. They're the game itself: a little town
// of their own, painted and driven by the same code, seen through a window.
import { makeCanvas, ctx2d, R } from './pixel.js'
import { AW, AH, BLOCKS, EDGES, blockEdges, nodeIdx, LOT_HOUSE, LOT_TREES, LOT_SNOWMAN } from './town.js'
import { drive, RESCUE_POINTS, END, HOME_POINTS, EARLY_POINTS, BUS_POINTS, REFUEL } from './plow.js'
import { shifts } from './plan.js'
import { scenery, draw, plowAt, center } from './render.js'
import { STEP_W, STEP_H } from '../../../arcade/lib/parts.js'

const N = 0,
  E = 1,
  S = 2,
  W = 3

function demoTown() {
  const specials = { 13: 'gas', 10: 'garage', 11: 'school' }
  const lots = new Uint8Array(BLOCKS * 4),
    looks = new Uint8Array(BLOCKS * 4),
    houses = new Uint8Array(EDGES)
  for (let i = 0; i < lots.length; i++) {
    lots[i] = i % 11 === 7 ? LOT_SNOWMAN : i % 5 === 3 ? LOT_TREES : LOT_HOUSE
    looks[i] = (i * 37) & 255
    if (specials[i >> 2]) lots[i] = 0
    else if (lots[i] === LOT_HOUSE) houses[blockEdges(i >> 2)[i & 3]]++
  }
  const lot = 26 * 4 + 2 // the early shift in the second picture
  lots[lot] = LOT_HOUSE
  return {
    seed: 'how-to-play',
    name: '',
    open: new Uint8Array(EDGES).fill(1),
    lots,
    looks,
    houses,
    depth: new Uint8Array(EDGES).fill(18),
    fall: new Array(18).fill(0),
    tank: 14,
    depot: nodeIdx(1, 6),
    garage: nodeIdx(4, 2),
    school: nodeIdx(6, 1),
    gas: nodeIdx(2, 3),
    specials,
    early: [{ lot, edge: blockEdges(26)[2], by: 15, job: '' }],
  }
}
const town = demoTown()
let painted = null

// One picture: a route from a corner, and a window on the town around it.
// `paint` gets a `frame` to draw the run (or part of it) at a minute of the night.
function picture(from, route, [x0, y0], paint) {
  const place = { ...town, depot: from }
  const run = drive(place, route).run
  let art = null
  return (g, t) => {
    painted ??= scenery(town)
    // The paintings are shared, but each picture keeps its own copy of the town as it stands.
    if (!art) {
      const base = makeCanvas(AW, AH),
        spare = makeCanvas(AW, AH)
      art = { ...painted, base, g: ctx2d(base), spare, sg: ctx2d(spare), key: '' }
    }
    g.imageSmoothingEnabled = false
    g.translate(-x0, -y0)
    paint({
      g,
      t,
      place,
      run,
      frame: ({ T, run: shown = run, ...more }) => draw(g, { art, town, T, now: t, run: shown, plow: plowAt(place, shown, T), showPlow: true, overlays: true, shifts: shifts(town, shown, T), ...more }),
    })
  }
}
// The window around the two blocks to the right of a corner.
const around = (i, j) => [center(nodeIdx(i, j))[0] + 32 - STEP_W / 2, center(nodeIdx(i, j))[1] + 16 - STEP_H / 2]

const HAND = ['..kk.......', '.kwwk......', '.kwwk......', '.kwwkkk....', '.kwwwwwkk..', 'kkwwwwwwwk.', 'kwwwwwwwwk.', 'kwwwwwwwwk.', '.kwwwwwwwk.', '..kwwwwwk..', '..kkkkkkk..']
function hand(g, x, y) {
  HAND.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && R(g, Math.round(x) + i - 2, Math.round(y) + j, 1, 1, ch === 'k' ? '#10122a' : '#ffffff')))
}

export const STEPS = [
  {
    text: `<b>Drag from the plow</b> to plan its route. Every home you pass is ${HOME_POINTS} points.`,
    still: 3.4,
    draw: picture(nodeIdx(1, 7), [N, E, S, E, N], around(1, 6), ({ g, t, place, run, frame }) => {
      // The line grows a street at a time, under a finger.
      const k = Math.min(run.moves.length, (t % 5.6) / 0.8)
      const n = Math.floor(k)
      const part = drive(place, run.moves.slice(0, n).map((m) => m.d)).run
      frame({ T: part.t, run: part, route: part })
      const m = run.moves[Math.min(n, run.moves.length - 1)]
      const [ax, ay] = center(m.from),
        [bx, by] = center(m.to)
      const f = Math.min(1, k - n + (n >= run.moves.length ? 1 : 0))
      hand(g, ax + (bx - ax) * f, ay + (by - ay) * f)
    }),
  },
  {
    text: `<b>Early shifts</b> need their street clear by the time on the tag: ${EARLY_POINTS} points each.`,
    still: 4.4,
    draw: picture(nodeIdx(1, 4), [S, E, E], around(1, 4), ({ t, frame }) => frame({ T: Math.min(12, (t % 5) * 3.6) })),
  },
  {
    text: `<b>Every street burns fuel.</b> Pass the gas station to fill the tank.`,
    still: 1.2,
    draw: picture(nodeIdx(3, 2), [S, W, W], around(1, 2), ({ t, run, frame }) => {
      const T = Math.min(run.t, (t % 5) * 4)
      const passed = run.moves.filter((m) => m.t1 <= T).length
      const at = [nodeIdx(3, 2), nodeIdx(3, 3), nodeIdx(2, 3), nodeIdx(1, 3)][passed]
      frame({ T, chip: { at, text: ['2', '1', 'FULL', 'FULL'][passed], note: passed < 2 ? 'FUEL' : '', bad: passed < 2 } })
    }),
  },
  {
    text: `<b>At 7:00 the bus leaves.</b> Clear it a way to school for ${BUS_POINTS} points.`,
    still: 4,
    draw: picture(nodeIdx(4, 2), [E, N, E], around(4, 1), ({ t, run, frame }) => {
      const nodes = [nodeIdx(4, 2), ...run.moves.map((m) => m.to)]
      const k = Math.max(0, Math.min(3, (t % 5.4) * 0.9 - 0.4))
      const i = Math.min(2, Math.floor(k))
      const [ax, ay] = center(nodes[i]),
        [bx, by] = center(nodes[i + 1])
      frame({ T: END, showPlow: false, schoolOpen: k === 3, busNeed: { path: nodes, left: [] }, bus: { pos: [ax + (bx - ax) * (k - i), ay + (by - ay) * (k - i)], d: run.moves[i].d } })
    }),
  },
]

export const RULES = `<p><b>It snowed all night.</b> You have one plow, from 4:00 until the school bus leaves at 7:00. Plan its route to dig out as much of town as you can.</p>
<p><b>Draw the route.</b> Drag from the plow along the streets, or tap any corner to drive there the quickest way. Drag back along your line to take streets off it, or pick the line up at any corner it goes through and draw on from there. The map shows the town as it’ll be when the plow gets to the end of the line.</p>
<p><b>Time.</b> A clear road takes 2 minutes, snow takes 4, and streets heaped with drifts take 6. The snow keeps falling, so streets you haven’t plowed get slower as the night goes on, and cleared ones slowly fill back in.</p>
<p><b>Fuel.</b> Every street uses one block of fuel. Passing the gas station fills the tank, which takes ${REFUEL} minutes.</p>
<p><b>Homes.</b> Every house on a street you clear lights up: ${HOME_POINTS} points each.</p>
<p><b>Early shifts.</b> Three people need to get out early. Clear their street by the time on their tag for ${EARLY_POINTS} points each.</p>
<p><b>The bus.</b> At 7:00 the bus leaves its garage for school, and it needs cleared streets all the way. Make it for ${BUS_POINTS} points.</p>
<p><b>The radio.</b> Around 5:30 the depot calls. Either a tree’s come down, and nothing gets past it, or an ambulance needs a street opened by 6:20, for ${RESCUE_POINTS} points. What you’ve driven is done, but you can redraw the rest of the line before you carry on.</p>
<p><b>Daily.</b> Everyone gets the same town each day, and only your first run counts. Practice towns never run out.</p>
<p><b>Keys.</b> Arrows drive one street, Backspace takes one back, Ctrl+Z undoes, Enter starts the plow.</p>`
