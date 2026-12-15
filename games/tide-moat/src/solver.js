// A plain beachcomber's plan, used by the tests to check every beach can be
// saved: dig a trench from the stream round the castle before the first wave,
// then heap a wall in front of the castle before the third wave and again
// before the fourth, so it's doubled where the gully runs out.
import { GW, CELL } from './beach.js'
import { play } from './tide.js'

const P = (x, y) => [Math.round(x * CELL + 2), Math.round(y * CELL + 2)]

function streamX(b, y) {
  const s = b.stream
  for (let i = 1; i < s.length; i++)
    if (s[i][1] >= y) {
      const [ax, ay] = s[i - 1],
        [bx, by] = s[i]
      return ax + ((bx - ax) * (y - ay)) / (by - ay)
    }
  return s[s.length - 1][0]
}

export function plan(b) {
  const c = b.castleBox
  const top = c.y0 - 9
  const from = streamX(b, top)
  const tries = []
  for (const right of [true, false]) {
    const side = right ? Math.min(GW - 2, c.x1 + 5) : Math.max(1, c.x0 - 5)
    const divert = [P(from, top), P(side, c.y0 - 2), P(side, c.y1 + 6)]
    for (const dy of [3, 4, 5]) {
      const wall = [P(c.x0 - 4, c.y1 + dy), P(c.x1 + 4, c.y1 + dy)]
      tries.push([[divert], [], [wall], [wall]])
    }
  }
  return tries
}

export function solve(b) {
  let best = null
  for (const steps of plan(b)) {
    const res = play(b, steps)
    if (res?.finished && (!best || res.score > best.score)) best = { steps, score: res.score, res }
  }
  return best
}
