// Hi-score server: takes a finished daily run, replays it from its share code
// with the game's own rules, and only then writes it to the scores table.
// The client never sends a score; the replay decides it.
//
// The game rules are imported from the repo at a fixed commit, so the server
// scores exactly what the site plays. When a game's rules change, set SRC to
// the new commit and redeploy (see README, "Shared hi-scores").
import { createClient } from 'npm:@supabase/supabase-js@2'

import { verify as antTrail } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/games/ant-trail/src/verify.js'
import { verify as downhill } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/games/downhill/src/verify.js'
import { verify as floodlight } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/games/floodlight/src/verify.js'
import { verify as firebreak } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/games/firebreak/src/verify.js'
import { verify as frameJob } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/games/frame-job/src/verify.js'
import { verify as herd } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/games/herd/src/verify.js'
import { verify as lamplighter } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/games/lamplighter/src/verify.js'
import { verify as minnow } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/games/minnow/src/verify.js'
import { verify as snowplow } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/games/snowplow/src/verify.js'
import { verify as tideMoat } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/games/tide-moat/src/verify.js'
import { okInitials } from 'https://raw.githubusercontent.com/ark1101/sketch-arcade/b10e125986d363f37fe87f728f2afb2fb4ebfba6/arcade/initials.js'

type Verify = (day: string, code: string) => number | null

const GAMES: Record<string, Verify> = {
  'ant-trail': antTrail,
  downhill,
  firebreak,
  floodlight,
  'frame-job': frameJob,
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
const SECRET = new TextEncoder().encode(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || 'sketch-arcade')
let hmacKey: CryptoKey | null = null
async function whoAsked(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown'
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

  const text = await req.text()
  if (text.length > 48000) return reply(413, { error: 'That run is too long.' })
  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
  } catch {
    return reply(400, { error: 'Not JSON.' })
  }
  const { game, day, code, initials, player } = body as Record<string, string>

  const verify = typeof game === 'string' ? GAMES[game] : undefined
  if (!verify) return reply(400, { error: 'Unknown game.' })
  if (typeof day !== 'string' || !nearToday(day)) return reply(400, { error: "Only today's puzzle goes on the board." })
  if (typeof code !== 'string' || code.length > codeMax(game) || !/^[A-Za-z0-9_.~-]*$/.test(code))
    return reply(400, { error: 'Bad share code.' })
  if (typeof initials !== 'string' || !okInitials(initials)) return reply(400, { error: 'Pick other initials.' })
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
    const { data } = await db.from('scores').select('id, score, initials').eq('game', game).eq('day', day).eq('player', player).maybeSingle()
    if (!data) return reply(409, { error: 'That exact run is already on the board.' })
    if (BEST_OF_DAY.has(game) && beats(game, score, data.score)) {
      // A better run today takes the place of the player's last one.
      const { error: again } = await db
        .from('scores')
        .update({ score, initials, code, created_at: new Date().toISOString() })
        .eq('id', data.id)
      if (again) return reply(again.code === '23505' ? 409 : 500, { error: again.code === '23505' ? 'That exact run is already on the board.' : 'The board is out of order. Try again later.' })
      return reply(200, { score, initials, rank: await rankOf(game, day, score), better: true })
    }
    return reply(200, { score: data.score, initials: data.initials, rank: await rankOf(game, day, data.score), already: true })
  }
  return reply(200, { score, initials, rank: await rankOf(game, day, score) })
})
