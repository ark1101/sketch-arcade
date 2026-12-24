// Hi-score server: takes a finished daily run, replays it from its share code
// with the game's own rules, and only then writes it to the scores table.
// The client never sends a score; the replay decides it.
//
// The game rules are imported from the repo at a fixed commit, so the server
// scores exactly what the site plays. When a game's rules change, set SRC to
// the new commit and redeploy (see README, "Shared hi-scores").
import { createClient } from 'npm:@supabase/supabase-js@2'

import { verify as antTrail } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/ant-trail/src/verify.js'
import { verify as downhill } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/downhill/src/verify.js'
import { verify as floodlight } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/floodlight/src/verify.js'
import { verify as firebreak } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/firebreak/src/verify.js'
import { verify as frameJob } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/frame-job/src/verify.js'
import { verify as herd } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/herd/src/verify.js'
import { verify as lamplighter } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/lamplighter/src/verify.js'
import { verify as minnow } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/minnow/src/verify.js'
import { verify as snowplow } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/snowplow/src/verify.js'
import { verify as tideMoat } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/tide-moat/src/verify.js'
import { okInitials } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/arcade/initials.js'
// For Frame Job's second check, below: files its own check already loads.
import { makeNight } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/frame-job/src/level.js'
import { decodeRuns } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/frame-job/src/codec.js'
import { simulate } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/frame-job/src/sim.js'
import { buildPath, blockedAt } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/5bdbc83d91e34db97dc9a45a60ae511bc4dafd90/games/frame-job/src/thief.js'

type Verify = (day: string, code: string) => number | null

// Frame Job stops the thief in each doorway, and a new route can be drawn from
// there. The game won't let you set off along one that runs into a wall, but
// its verify.js only checks the first route, so a hand-made code could walk
// through every wall after the first gallery. Turn those down here. (Once
// verify.js checks this itself, at a newer commit, this can go.)
function throughWalls(day: string, code: string) {
  const night = makeNight(day)
  return (decodeRuns(night, code) ?? []).some(({ knots, adjustments }, i) =>
    adjustments.some((route, k) => {
      if (!route?.length) return false
      const at = simulate(night[i], knots, { interactive: true, adjustments: adjustments.slice(0, k), film: false }).state?.thief
      return !!at && blockedAt(night[i].grid, buildPath(at, route)) >= 0
    }),
  )
}

const GAMES: Record<string, Verify> = {
  'ant-trail': antTrail,
  downhill,
  firebreak,
  floodlight,
  'frame-job': (day, code) => (throughWalls(day, code) ? null : frameJob(day, code)),
  herd,
  lamplighter,
  minnow,
  snowplow,
  'tide-moat': tideMoat,
}
// Downhill scores a time, so lower wins there.
const LOWER_WINS = new Set(['downhill'])
// Floodlight has no daily puzzle: its arcade run can be played again and
// again, and each player's best run of the day is the one that stands.
const BEST_OF_DAY = new Set(['floodlight'])
// An arcade run is fifteen fights' worth of inputs.
const codeMax = (game: string) => (game === 'floodlight' ? 40000 : 8000)
const beats = (game: string, a: number, b: number) => (LOWER_WINS.has(game) ? a < b : a > b)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

// A few more the board won't print, beside the list in arcade/initials.js
// (which the page and this function share, so it only changes with the pinned
// commit). The page asks for others when it's told "Pick other initials."
const ALSO_BLOCKED = new Set('CNK COC CUK DCK DYK FGT FKN GOK JAP KKE KUK KYK KYS NGA NGG PNS RPE SLT VGN WNK WOG WOP'.split(' '))

// A player's local day can be a day ahead of or behind the server's (time
// zones run from UTC-12 to UTC+14), but no further.
function nearToday(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const noon = Date.parse(day + 'T12:00:00Z')
  return Number.isFinite(noon) && Math.abs(noon - Date.now()) < 30 * 3600e3
}

// Replays cost real time, so each address gets a few tries a minute. The
// address is never stored: only a keyed hash of it, kept for an hour.
const TRIES_PER_MINUTE = 20
// The hash is only private while its key is: no made-up stand-in for a missing one.
const SECRET = new TextEncoder().encode(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
let hmacKey: CryptoKey | null = null
// x-forwarded-for starts with whatever the caller wrote there, so a script
// could look like a new address every time. Supabase's network sets
// cf-connecting-ip itself.
function addressOf(req: Request) {
  const ip = req.headers.get('cf-connecting-ip')?.trim() || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown'
  if (!ip.includes(':') || ip.includes('.')) return ip
  // One home gets a whole /64 of IPv6 addresses: count them as one.
  const [head, tail] = ip.toLowerCase().split('::')
  const front = head ? head.split(':') : []
  const back = tail ? tail.split(':') : []
  const all = tail == null ? front : [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back]
  return all.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')
}
async function whoAsked(req: Request) {
  const ip = addressOf(req)
  hmacKey ||= await crypto.subtle.importKey('raw', SECRET, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(ip)))
  return [...mac.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
async function tooBusy(req: Request) {
  try {
    const { data, error } = await db.rpc('submit_attempt', { p_key: await whoAsked(req) })
    return !error && typeof data === 'number' && data > TRIES_PER_MINUTE
  } catch {
    return false // the limiter being down never keeps a real run off the board
  }
}

// The body as text, or null once it's too long, without reading the rest of it.
const BODY_MAX = 48000
async function readBody(req: Request) {
  if (Number(req.headers.get('content-length')) > BODY_MAX) return null
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for await (const chunk of req.body ?? []) {
    size += chunk.byteLength
    if (size > BODY_MAX) return null
    text += decoder.decode(chunk, { stream: true })
  }
  return text + decoder.decode()
}

// A player's own entry for one day.
const entryOf = (game: string, day: string, player: string) =>
  db.from('scores').select('id, score, initials').eq('game', game).eq('day', day).eq('player', player).maybeSingle()

// Pulled entries (hidden) don't count towards anyone's place.
async function rankOf(game: string, day: string, score: number) {
  const better = db.from('scores').select('id', { count: 'exact', head: true }).eq('game', game).eq('day', day).eq('hidden', false)
  const { count } = await (LOWER_WINS.has(game) ? better.lt('score', score) : better.gt('score', score))
  return (count ?? 0) + 1
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'POST a run.' })
  if (await tooBusy(req)) return reply(429, { error: 'Too many tries. Wait a minute.' })

  const text = await readBody(req).catch(() => '')
  if (text == null) return reply(413, { error: 'That run is too long.' })
  let body: Record<string, unknown> | null
  try {
    body = JSON.parse(text)
  } catch {
    return reply(400, { error: 'Not JSON.' })
  }
  if (!body || typeof body !== 'object') return reply(400, { error: 'POST a run.' })
  const { game, day, code, initials, player } = body as Record<string, string>

  const verify = typeof game === 'string' && Object.hasOwn(GAMES, game) ? GAMES[game] : undefined
  if (!verify) return reply(400, { error: 'Unknown game.' })
  if (typeof day !== 'string' || !nearToday(day)) return reply(400, { error: "Only today's puzzle goes on the board." })
  if (typeof code !== 'string' || code.length > codeMax(game) || !/^[A-Za-z0-9_.~-]*$/.test(code))
    return reply(400, { error: 'Bad share code.' })
  if (typeof initials !== 'string' || !okInitials(initials) || ALSO_BLOCKED.has(initials)) return reply(400, { error: 'Pick other initials.' })
  if (typeof player !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(player))
    return reply(400, { error: 'Bad player id.' })

  let score: number | null = null
  try {
    score = verify(day, code)
  } catch {
    score = null
  }
  if (score == null || !Number.isFinite(score)) return reply(422, { error: "That run doesn't check out." })
  score = Math.round(score)

  const { error } = await db.from('scores').insert({ game, day, score, initials, code, player })
  if (error) {
    if (error.code !== '23505') return reply(500, { error: 'The board is out of order. Try again later.' })
    // Already on the board: this player's run for today, or someone's
    // identical run. Hand back the player's own entry if there is one.
    let { data } = await entryOf(game, day, player)
    if (!data) return reply(409, { error: 'That exact run is already on the board.' })
    if (BEST_OF_DAY.has(game) && beats(game, score, data.score)) {
      // A better run today takes the place of the player's last one. The score
      // is checked again in the update itself: two runs sent at once would
      // otherwise both beat the old one, and the worse could land last.
      const swap = db.from('scores').update({ score, initials, code, created_at: new Date().toISOString() }).eq('id', data.id)
      const { data: swapped, error: again } = await (LOWER_WINS.has(game) ? swap.gt('score', score) : swap.lt('score', score)).select('id')
      if (again) return reply(again.code === '23505' ? 409 : 500, { error: again.code === '23505' ? 'That exact run is already on the board.' : 'The board is out of order. Try again later.' })
      if (swapped?.length) return reply(200, { score, initials, rank: await rankOf(game, day, score), better: true })
      data = (await entryOf(game, day, player)).data ?? data
    }
    return reply(200, { score: data.score, initials: data.initials, rank: await rankOf(game, day, data.score), already: true })
  }
  return reply(200, { score, initials, rank: await rankOf(game, day, score) })
})
