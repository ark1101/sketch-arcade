// Floodlight: the story, the Lantern, raids, input, menus and saving.
import { newRaid, step, recorder, TPS, loadout, LOOT_MULT, MODES, threat, hitTest } from './sim.js'
import { makeView, takeEvents, draw, backdrop, tick as tickView, LATE } from './render.js'
import { MISSIONS, PROLOGUE, CAST, ENDINGS, SELL_PRICE } from './story.js'
import { KEY, load, save, UPGRADES, unlocked, cleared, nextUpgrade, buy, CLEAR_BONUS, FULL_RUN, read, write } from './store.js'
import { hardOpen, totalStars, award, STAR_PAY, ARCADE_CONTINUES, CONTINUE_COST } from './store.js'
import { face } from './sprites.js'
import { sound, unlock, startMusic, stopMusic, setMood } from './audio.js'
import { medals, standing, starTip, lossTip } from './report.js'
import { getLevel } from '../../../arcade/lib/mixer.js'
import { soundButton } from '../../../arcade/lib/soundbutton.js'
import { ctx2d, clamp, AW, AH } from './pixel.js'
import { snapTap } from './aim.js'
import { icon, stars, postcard, paintPostcards } from './pictures.js'
import { encodeRun } from './code.js'
import { ARCADE_AREAS } from './arcade.js'
import { STEPS } from './howto.js'
import { titleArt, drawTitle, tickTitle } from './title.js'
import { makeBoard, localDay } from '../../../arcade/board.js'
import { howTo, playSteps, nextMachine, listenForNext } from '../../../arcade/lib/parts.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#game')
const g = ctx2d(canvas)
const stage = $('#stage')
const overlay = $('#overlay')
const radioBox = $('#radio')
const touchBox = $('#touch')
const gaugeBox = $('#gauges')
const root = document.documentElement
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse = matchMedia('(pointer: coarse)').matches

const btn = (act, label, cls = '', attrs = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${label}</button>`
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const money = (n) => '$' + Math.round(n).toLocaleString('en-US')
const num = (n) => Math.round(n).toLocaleString('en-US')

// ---------- state ----------

let S = load()
let screen = 'title'
let run = null // the raid in progress: { mission, start, area, bag, score, kills, results }
let raid = null,
  view = null,
  rec = null
let paused = false
let acc = 0,
  last = performance.now()
let toggleDuck = read('floodlight:toggle') ?? false
// Light-gun mode: the mouse is locked to the screen and moves the sight, which
// gets knocked off line when you're hit.
let lockAim = read('floodlight:lock') ?? false
const views = new Map() // painted scenes for the menus, by area id
let menuView = null
const hooks = { driver: null, speed: 1 }

// Input. Several things can hold you down at once: keys, a mouse button, either
// touch button (each with its own finger), a pad.
let mouse = null
let aimedAt = 0 // when a finger last fired, so its mark can fade
let byTouch = coarse
let duckMouse = false,
  duckToggled = false,
  duckPad = false
const duckKeys = new Set()
const duckFingers = new Set()
let pending = null // a shot waiting for the gun to be ready
let flashQueued = false
const ducking = () => duckKeys.size > 0 || duckMouse || duckFingers.size > 0 || duckToggled || duckPad
const aimKeys = new Set()
let fireKey = false
let aimSpeed = 0
function letGo() {
  duckKeys.clear()
  duckFingers.clear()
  aimKeys.clear()
  duckMouse = fireKey = false
  paintPads()
}

// ---------- helpers ----------

function show(html, { focus = true } = {}) {
  overlay.innerHTML = html
  overlay.hidden = false
  stage.classList.remove('aiming')
  root.classList.toggle('raid', screen === 'raid')
  // Words that have to scroll can be scrolled from the keyboard too.
  const body = overlay.querySelector('.body')
  if (body && body.scrollHeight > body.clientHeight + 2 && !body.querySelector('button:not(:disabled)')) body.tabIndex = 0
  paintPostcards(overlay, sceneFor)
  stale = true
  if (focus) (overlay.querySelector('.btn.primary') || overlay.querySelector('.btn'))?.focus({ preventScroll: true })
}
// A panel: a heading, what it has to say, and its buttons, which stay in sight.
const panel = ({ kicker, tone = '', title, aside = '', body = '', foot, wide = false, many = false }) => `<div class="menu${wide ? ' wide' : ''}">
    <header><div><div class="kicker ${tone}">${kicker}</div><h2>${title}</h2></div>${aside}</header>
    <div class="body">${body}</div>
    <div class="foot${many ? ' many' : ''}">${foot}</div>
  </div>`
const purse = () => `<div class="purse">${money(S.credits)}<small>Credits</small></div>`
const backTo = (label = 'Back') => btn('lantern', icon('back') + label, 'back')
function hideOverlay() {
  overlay.hidden = true
  overlay.innerHTML = ''
}

let toastTimer = null
function toast(msg) {
  const el = $('#toast')
  el.textContent = msg
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el.hidden = true), 2200)
}

function sceneFor(area) {
  if (!views.has(area.id)) views.set(area.id, makeView(area, { reduced }))
  return views.get(area.id)
}
function setBackdrop(area) {
  menuView = sceneFor(area)
}

const faceURL = new Map()
function faceImg(who) {
  if (!faceURL.has(who)) faceURL.set(who, face(who).toDataURL())
  return `<img class="face" src="${faceURL.get(who)}" alt="" width="48" height="48" />`
}
const lineHTML = ([who, text]) => {
  const c = CAST[who]
  return `<div class="line ${who === 'tide' ? 'tide' : ''}">${faceImg(who)}<div><b style="color:${c.color}">${c.name}</b><span>${esc(text)}</span></div></div>`
}

function foot() {
  $('#foot').textContent = `Missions cleared ${cleared(S)} of ${MISSIONS.length} · Stars ${totalStars(S)} of 45 · Credits ${money(S.credits)}`
}
// Another tab has saved since this page read the save: take that up, or the next
// thing saved here would undo it. The same goes for a page the Back button revives.
function catchUp() {
  if (!read(KEY)) return
  const { learned } = S
  S = load()
  for (const k in learned) S.learned[k] = Math.max(S.learned[k], learned[k])
  if (screen === 'lantern') lantern()
  else if (screen === 'stash') stash()
  else if (screen === 'mission') missionScreen(missionShown)
  else if (screen === 'arcade') arcadeScreen() // these two show the difficulty it plays at
  else foot()
}
window.addEventListener('storage', (e) => e.key === KEY && catchUp())
window.addEventListener('pageshow', (e) => e.persisted && catchUp())

// The mission to play next: the first one open and not yet cleared, or -1.
const nextMission = () => MISSIONS.findIndex((_, i) => unlocked(S, i) && !S.missions[i].cleared)
const nameOf = (i) => (i < 4 ? 'Mission ' + (i + 1) : 'Finale')
const canAfford = () => UPGRADES.filter((u) => nextUpgrade(S, u.key)?.cost <= S.credits).length

// ---------- screens ----------

function title() {
  screen = 'title'
  menuView = titleArt(reduced)
  const next = nextMission()
  const up = S.prologue ? (next < 0 ? 'All five missions cleared' : `Next: ${nameOf(next)} · ${esc(MISSIONS[next].title)}`) : 'Shoot. Duck. Grab the salvage. Get out.'
  show(`<div class="title">
    <div><p class="logo">FLOODLIGHT</p><p class="logo-sub">A salvage story of Saint Brine</p></div>
    <p class="up">${up}</p>
    <div class="go">${btn('start', icon('play') + (S.prologue ? 'Continue' : 'Start'), 'primary')}${btn('help', 'How to play')}</div>
  </div>`)
}

// The story so far, a card at a time, each over the place it's about.
const PROLOGUE_AT = [() => setBackdrop(MISSIONS[0].areas[0]), () => setBackdrop(MISSIONS[4].areas[0]), () => setBackdrop(MISSIONS[4].areas[2]), () => (menuView = titleArt(reduced))]
function prologue(i = 0) {
  screen = 'prologue'
  ;(PROLOGUE_AT[i] || PROLOGUE_AT[0])()
  const lastCard = i === PROLOGUE.length - 1
  show(`<div class="card">
    <p class="dots" aria-hidden="true">${PROLOGUE.map((_, k) => (k === i ? '<b>■</b>' : '■')).join('')}</p>
    <p>${esc(PROLOGUE[i])}</p>
    <div class="go">${btn(lastCard ? 'lantern' : 'prologue', lastCard ? 'To the Lantern' : 'Next', 'primary', `data-i="${i + 1}"`)}${lastCard ? '' : btn('lantern', 'Skip')}</div>
  </div>`)
}

function lantern() {
  screen = 'lantern'
  stopMusic()
  S.prologue = true
  save(S)
  foot()
  setBackdrop(MISSIONS[0].areas[1])
  const next = nextMission()
  const posters = MISSIONS.map((m, i) => {
    const st = S.missions[i]
    const open = unlocked(S, i)
    const tag = !open
      ? icon('lock', 11, '') + ' Clear ' + esc(MISSIONS[i - 1].title) + ' first'
      : i === next
        ? st.drop
          ? 'Next up · drop in at area ' + (st.drop + 1)
          : 'Next up'
        : st.best
          ? 'Best ' + num(st.best)
          : 'Cleared'
    return `<li><button type="button" class="poster ${i === next ? 'now' : ''}" data-act="mission" data-i="${i}" ${open ? '' : 'disabled'}>
      ${postcard(i, [1, 0, 0, 0, 2][i], 120, 110)}<span class="num">${i < 4 ? i + 1 : 'F'}</span>
      <span class="words"><strong>${esc(m.title)}</strong><small class="place">${esc(m.place)}</small><small class="tag">${tag}</small>${open ? stars(st.stars, 11) : ''}</span>
    </button></li>`
  }).join('')
  const n = canAfford()
  const ending = S.ending ? `<p>${S.ending === 'open' ? 'The drain gates are open. The low city is drying out.' : 'You sold the key. The low city is still under.'}</p>` : ''
  const arcade = btn('arcade', hardOpen(S) ? 'Arcade run' : icon('lock', 14) + 'Arcade run', next < 0 ? 'primary' : '', hardOpen(S) ? '' : 'disabled title="Opens after the finale"')
  show(
    panel({
      wide: true,
      many: true,
      kicker: 'The Lantern · Mags’s floating market',
      title: 'Where to tonight?',
      aside: purse(),
      body: `${ending}<ol class="posters">${posters}</ol>`,
      foot: `${btn('stash', 'Stash' + (n ? ` <small>· ${n} in reach</small>` : ''))}${btn('prologue', 'The story', '', 'data-i="0"')}${next < 0 ? '' : arcade}${next < 0 ? arcade : btn('mission', icon('play') + esc(MISSIONS[next].title), 'primary', `data-i="${next}"`)}`,
    }),
  )
}

// The difficulty buttons, on the mission and arcade screens.
function modePicker(act, current, keys) {
  return `<div class="modes" role="group" aria-label="Difficulty">${keys
    .map((k) => {
      const shut = k === 'hard' && !hardOpen(S)
      return btn(act, (shut ? icon('lock', 13) : '') + MODES[k].name, 'small', `data-mode="${k}" aria-pressed="${k === current}" ${shut ? 'disabled title="Opens after the finale"' : ''}`)
    })
    .join('')}</div><p>${esc(MODE_NOTES[current])}${hardOpen(S) ? '' : ' Hard opens after the finale.'}</p>`
}
const MODE_NOTES = {
  story: 'Slower trigger fingers, a longer clock and an extra plate. Scores count half.',
  normal: 'The city as it is.',
  hard: 'Quick on the trigger and short on time. Scores count one and a half times.',
}

let missionShown = 0
function missionScreen(i) {
  screen = 'mission'
  missionShown = i
  const m = MISSIONS[i]
  const st = S.missions[i]
  setBackdrop(m.areas[0])
  const route = m.areas
    .map((a, k) => {
      const open = k <= st.drop
      const words = `${postcard(i, k, 112, 50)}<span><strong>${esc(a.name)}</strong><small>Area ${k + 1} · Salvage <b>x${LOOT_MULT[k]}</b>${k === 2 ? ' · <span class="boss">Boss</span>' : ''}</small></span>${st.stars[k] ? stars([st.stars[k]]) : open ? '' : icon('lock', 14, '')}`
      return `<li>${open ? `<button type="button" class="leg" data-act="deploy" data-i="${i}" data-k="${k}">${words}</button>` : `<div class="leg shut">${words}</div>`}</li>`
    })
    .join('')
  // Before the very first raid: what to do with your hands.
  const quick = S.stats.raids ? '' : `<ol class="quick">${STEPS.slice(0, 3).map((s, k) => `<li><canvas data-step="${k}" width="96" height="60" aria-hidden="true"></canvas><span>${s.short}</span></li>`).join('')}</ol>`
  show(
    panel({
      wide: true,
      kicker: `${nameOf(i)} · ${esc(m.place)}`,
      title: esc(m.title),
      aside: st.best ? `<div class="purse">${num(st.best)}<small>Best full run</small></div>` : '',
      body: `<div class="brief"><div>${m.brief.map(lineHTML).join('')}${quick}</div>
        <div><h3>The way through</h3><ol class="route">${route}</ol>
        <h3>Difficulty</h3>${modePicker('mode', S.mode, ['story', 'normal', 'hard'])}</div></div>`,
      foot: `${backTo()}${btn('deploy', icon('play') + 'Deploy' + (st.drop ? ' at area 1' : ''), 'primary', `data-i="${i}" data-k="0"`)}`,
    }),
  )
  if (quick) playSteps(overlay, STEPS, reduced)
}

function stash() {
  screen = 'stash'
  foot()
  const rows = UPGRADES.map((u) => {
    const lv = nextUpgrade(S, u.key)
    const have = S.up[u.key]
    const shown = lv || u.levels[have - 1]
    const pips = u.levels.map((_, k) => `<i class="${k < have ? 'on' : ''}"></i>`).join('')
    const short = lv && lv.cost > S.credits ? ` · ${money(lv.cost - S.credits)} short` : ''
    return `<li class="${lv ? '' : 'done'}"><span class="pic">${icon(u.key, 36)}</span><div><strong>${esc(shown.name)}</strong><small>${esc(coarse ? shown.desc.replace('Press F to freeze', 'Freezes') : shown.desc)}${short}</small><span class="pips" role="img" aria-label="Level ${have} of ${u.levels.length}">${pips}</span></div>
      ${lv ? btn('buy', money(lv.cost), S.credits >= lv.cost ? 'small gold' : 'small', `data-key="${u.key}" aria-label="Buy ${esc(lv.name.toLowerCase())} for ${money(lv.cost)}" ${S.credits >= lv.cost ? '' : 'disabled'}`) : '<span class="owned">Owned</span>'}</li>`
  }).join('')
  show(
    panel({
      wide: true,
      kicker: 'Mags’s stash',
      title: 'Gear up',
      aside: purse(),
      body: `<p>Salvage you get out with turns into credits here. What you buy, you keep.</p><ul class="list">${rows}</ul>`,
      foot: btn('lantern', icon('back') + 'Back to the Lantern', ''),
    }),
  )
}

// ---------- raids ----------

function deploy(mission, start) {
  unlock()
  S.stats.raids++
  save(S)
  run = { mission, start, area: start, bag: 0, score: 0, kills: 0, results: [], mode: S.mode }
  startArea()
}

// ---------- the arcade run: all fifteen areas, three continues, one score ----------

function arcadeScreen() {
  screen = 'arcade'
  setBackdrop(MISSIONS[4].areas[2])
  const a = S.arcade
  show(
    panel({
      kicker: 'Arcade run',
      title: 'All fifteen areas, back to back',
      body: `<p>From the canal to the gate crown in one go, for the hi-score board. You get ${ARCADE_CONTINUES} continues, at ${num(CONTINUE_COST)} points each. The fights shift a little each day. New stars count; salvage doesn’t.</p>
      <div class="ledger"><div><span>Best arcade run</span><span>${a.best ? num(a.best) : 'None yet'}</span></div><div><span>Runs</span><span>${a.runs}</span></div></div>
      <h3>Difficulty</h3>${modePicker('arcade-mode', a.mode, ['normal', 'hard'])}`,
      foot: `${backTo()}<button type="button" class="btn" data-board="open">Hi-scores</button>${btn('arcade-start', icon('play') + 'Start', 'primary')}`,
    }),
  )
}

function arcadeStart() {
  unlock()
  S.arcade.runs++
  save(S)
  // The day seeds the run's fights; its upgrades and every attempt's inputs
  // make the share code the hi-score board replays.
  run = { arcade: true, index: 0, mission: 0, start: 0, area: 0, bag: 0, score: 0, kills: 0, results: [], mode: S.arcade.mode, continues: ARCADE_CONTINUES, day: localDay(), up: { ...S.up }, logs: [] }
  startArea()
}

function arcadeNext() {
  run.index++
  if (run.index >= ARCADE_AREAS.length) return arcadeEnd(true)
  run.mission = ARCADE_AREAS[run.index].mission
  run.area = ARCADE_AREAS[run.index].area
  startArea()
}

let ended = null // the arcade run that just ended, for its screen
function arcadeEnd(finished) {
  const score = run.score
  const before = S.arcade.best
  const best = score > before
  if (best) S.arcade.best = score
  save(S)
  sound(best && before ? 'best' : finished ? 'win' : 'fail')
  const reached = ARCADE_AREAS[run.index] || ARCADE_AREAS.at(-1)
  ended = { finished, score, best, where: MISSIONS[reached.mission].areas[reached.area].name, day: run.day }
  const code = encodeRun({ mode: run.mode, up: run.up, attempts: run.logs })
  run = null
  raid = null
  setBackdrop(MISSIONS[4].areas[2])
  arcadeEndScreen()
  // The board replays the run and signs it (or offers to, the first time).
  board.finished(ended.day, code)
}

function arcadeEndScreen() {
  const { finished, score, best, where, day } = ended
  screen = 'arcade-end'
  show(
    panel({
      kicker: finished ? 'Arcade run complete' : 'Game over',
      tone: finished ? 'good' : 'bad',
      title: finished ? 'The wall, end to end' : 'Down at ' + esc(where),
      body: `<p class="big">${num(score)}<small class="${best ? 'best' : ''}">${best ? 'Your best arcade run yet' : 'Your best is ' + num(S.arcade.best)}</small></p>
      ${board.line(day)}${nextMachine('floodlight', day, { today: localDay() })}`,
      foot: `${btn('lantern', 'To the Lantern')}${btn('arcade-start', 'Run it again', 'primary')}`,
    }),
  )
  foot()
}

const ARCADE_LAST = MISSIONS[4].areas[2]

// The shared hi-score board: arcade runs only. Each player's best run of the
// day stands; the server replays every attempt before it believes a score.
const board = makeBoard({
  game: 'floodlight',
  onChange: () => screen === 'arcade-end' && ended && arcadeEndScreen(),
  empty: 'Nobody has run the wall today. Be the first.',
  join: 'Finish an arcade run to get on the board: your best of the day stands.',
})

let lastHurt = null // who landed the last hit: { kind, name }
function startArea() {
  const area = MISSIONS[run.mission].areas[run.area]
  raid = newRaid(area, { areaIndex: run.area, gear: loadout(run.arcade ? run.up : S.up), mode: run.mode, seed: run.arcade ? run.day : null })
  view = makeView(area, { mission: run.mission, areaIndex: run.area, reduced, last: area === ARCADE_LAST })
  hintsSeen = new Set()
  rec = recorder()
  pending = null
  flashQueued = false
  duckToggled = false
  lastHurt = null
  hitStop = 0
  paused = false
  acc = 0
  screen = 'raid'
  hideOverlay()
  root.classList.add('raid')
  stage.classList.add('aiming')
  stage.style.setProperty('--cover', `url(${view.cover.toDataURL()})`)
  showPads(byTouch)
  radioQueue.length = 0
  radioNow = null
  handle(raid.events)
  raid.events.length = 0
  startMusic('raid')
  canvas.focus({ preventScroll: true })
  wantLock()
}

// ---------- the thumbs' side of the screen ----------

const duckBtns = [...document.querySelectorAll('[data-duck]')]
const flashBtn = $('#flash-btn')
const pauseBtn = $('#pause-btn')
function showPads(on) {
  touchBox.hidden = pauseBtn.hidden = !on
  gaugeBox.hidden = !on
  flashBtn.hidden = !raid?.gear.flash
  padsWere = gaugesWere = ''
  paintPads()
  paintGauges()
}
// The duck buttons say what ducking would do for you right now. They and the
// gauges are only written to when something on them has changed.
let padsWere = '',
  gaugesWere = ''
function paintPads() {
  if (touchBox.hidden || !raid) return
  const p = raid.player
  const down = ducking()
  const fighting = raid.phase === 'fight'
  const now = fighting && !down && threat(raid) < LATE
  const words = down
    ? p.ammo < raid.gear.mag
      ? 'Reloading'
      : toggleDuck
        ? 'Tap to stand'
        : 'Let go to shoot'
    : p.ammo === 0
      ? 'Reload!'
      : toggleDuck
        ? 'Tap to hide'
        : 'Hold to hide'
  const is = [down && 'held', now && 'now', p.ammo === 0 && !down && 'empty'].filter(Boolean).join(' ')
  const all = is + '|' + words + '|' + p.flashes
  if (all === padsWere) return
  padsWere = all
  for (const b of duckBtns) {
    b.className = 'duck ' + is
    b.lastElementChild.textContent = words
  }
  flashBtn.disabled = !p.flashes
}
function paintGauges() {
  if (gaugeBox.hidden || !raid) return
  const st = raid.stats
  const beats = raid.area.beats
  const mult = LOOT_MULT[run.area]
  const now = standing(st)
  const key = [raid.beat, raid.phase === 'cleared', st.score, st.loot, st.combo, now.stars].join()
  if (key === gaugesWere) return
  gaugesWere = key
  const track = beats.map((b, k) => `<i class="${raid.phase === 'cleared' || k < raid.beat ? 'done' : k === raid.beat ? 'here' : ''} ${k === beats.length - 1 && run.area === 2 ? 'boss' : ''}"></i>`).join('')
  gaugeBox.innerHTML = `<div><span>${run.mission + 1}-${run.area + 1} ${esc(raid.area.name)}</span><span class="track">${track}</span></div>
    <div><span>Score <b>${num(st.score)}</b></span><span class="cash">Bag <b>${money(run.bag + st.loot)}</b>${mult > 1 ? ' x' + mult : ''}</span>${st.combo > 1 ? `<span class="${st.combo >= 5 ? 'hot' : ''}">Combo <b>${st.combo}</b></span>` : ''}</div>
    <div class="standing">${medals(now, true).map((m) => `<span class="${m.won ? 'won' : ''}">${icon('star', 18, '')}${m.text}</span>`).join('')}</div>`
}

let wasClose = false
function tickRaid() {
  const p = raid.player
  const input = hooks.driver ? hooks.driver(raid) : { duck: ducking(), shots: [], flash: flashQueued }
  flashQueued = false
  if (pending && !hooks.driver) {
    if (raid.phase === 'fight' && p.cover < 0.5 && p.gap === 0 && !input.duck) {
      input.shots.push(pending.pt)
      pending = null
    } else if (++pending.age > 12 || input.duck) pending = null
  }
  const wasCover = p.cover
  rec.note(raid.tick + 1, input)
  step(raid, input)
  if (wasCover === 0 && p.cover > 0) {
    sound('duck')
    // Ducking under a closing bracket: the lesson's sinking in.
    if (threat(raid) < 45 && S.learned.duck < 9) S.learned.duck++
  }
  for (const ev of raid.events) {
    if (ev.type === 'loot' && ev.id != null && S.learned.crate < 9) S.learned.crate++
    if (ev.type === 'spawn' && ev.kind === 'scav' && !hintsSeen.has(ev.id) && S.learned.scav < 9) {
      hintsSeen.add(ev.id)
      S.learned.scav++
    }
  }
  view.hints = hintsFor()
  handle(raid.events)
  takeEvents(view, raid, raid.events)
  raid.events.length = 0
  tickView(view)
  tickRadio()
  // The last moment to duck, for ears as well as eyes.
  const close = raid.phase === 'fight' && threat(raid) < LATE
  if (close && !wasClose && !input.duck) sound('lock')
  wasClose = close
  paintPads()
  paintGauges()
  stale = true
  if (raid.result) endArea()
}

// First-time prompts: shown until the player has done each thing a few times.
let hintsSeen = new Set()
function hintsFor() {
  if (run?.arcade) return null
  const L = S.learned
  const h = {
    duck: L.duck < 3 && raid.phase === 'fight' && raid.player.cover < 0.5 && threat(raid) < 36,
    crates: L.crate < 2,
    scavs: L.scav < 4,
    key: byTouch ? 'HOLD THE DUCK BUTTON' : padIndex != null ? 'HOLD B' : 'HOLD SPACE OR RIGHT CLICK',
  }
  return h.duck || h.crates || h.scavs ? h : null
}

// Sounds and radio for what happened this tick.
// What it takes more than a shot or two to bring down.
const HEAVY = new Set(['brute', 'hunter', 'turret', 'chaser'])

function handle(events) {
  for (const ev of events) {
    switch (ev.type) {
      case 'say':
        for (const l of ev.lines) radioQueue.push(l)
        break
      case 'miss':
      case 'hit':
      case 'ping':
        sound('shot')
        if (ev.type === 'hit') sound('hit')
        if (ev.type === 'ping') sound('ping')
        if (ev.type === 'miss') sound('thud')
        break
      case 'kill':
        sound('shot')
        sound(ev.kind === 'rocket' || ev.team === 'tide' ? 'pop' : 'down')
        hold(HEAVY.has(ev.kind) ? 4 : 2)
        rumble(HEAVY.has(ev.kind) ? 0.5 : 0.25, HEAVY.has(ev.kind) ? 110 : 60)
        break
      case 'loot':
        if (ev.id != null) sound('shot')
        sound('loot')
        break
      case 'scav':
        sound('shot')
        sound('scav')
        break
      case 'empty':
        sound('empty')
        break
      case 'reload':
        sound('reload')
        break
      case 'combo':
        sound('combo')
        break
      case 'fire':
        sound('enemyShot')
        kick(1.5)
        break
      case 'block':
        sound('ricochet')
        rumble(0.3, 80)
        break
      case 'hurt':
        sound('hurt')
        lastHurt = raid.enemies.find((e) => e.id === ev.id) || lastHurt
        kick(7)
        hold(5)
        rumble(0.9, 220)
        if (navigator.vibrate && coarse) navigator.vibrate(60)
        break
      case 'contact':
        sound('contact')
        break
      case 'launch':
        sound('launch')
        break
      case 'bonus':
        if (ev.secs) sound('bonus')
        break
      case 'boss':
        sound('boss')
        setMood('boss')
        break
      case 'brace':
        sound('brace')
        break
      case 'slam':
        sound('boom')
        break
      case 'break':
        sound('boom')
        hold(6)
        rumble(0.7, 180)
        break
      case 'bossdown':
        sound('boom')
        slow(50)
        rumble(1, 500)
        setMood('calm')
        break
      case 'flash':
        sound('flash')
        break
      case 'open':
        sound('open')
        break
      case 'cleared':
        sound('clear')
        slow(24)
        break
    }
  }
}

// The last shots of a raid mustn't press the button that comes up under them.
let deafUntil = 0
const deafen = () => (deafUntil = performance.now() + 450)

function endArea() {
  const r = raid.result
  // On an arcade run a failed area doesn't count: a continue plays it again.
  if (r.how === 'clear' || !run.arcade) run.score += r.score
  if (run.arcade) run.logs.push(rec.log)
  run.kills += raid.stats.kills
  S.stats.kills += raid.stats.kills
  stopMusic()
  stage.classList.remove('aiming')
  touchBox.hidden = pauseBtn.hidden = gaugeBox.hidden = true
  hideRadio()
  if (r.how === 'clear') {
    if (!run.arcade) run.bag += r.loot
    const pay = award(S, run.mission, run.area, r.stars)
    save(S)
    run.results.push({ area: raid.area, result: r, stats: { ...raid.stats }, pay })
    // Let the last moment of the area play out under the tally.
    setTimeout(() => (deafen(), tally()), reduced ? 0 : 400)
  } else {
    S.stats.fails++
    save(S)
    sound('fail')
    setTimeout(() => (deafen(), failed()), reduced ? 0 : 500)
  }
}

// Three stars, each over what it's for.
const medalsHTML = (r) => `<ol class="medals">${medals(r).map((m) => `<li class="${m.won ? 'won' : ''}">${icon('star', 48, '')}<span>${m.text}</span></li>`).join('')}</ol>`
const row = (label, value, cls = '') => `<div class="${cls === 'sum' ? cls : ''}"><span>${label}</span><span class="${cls === 'sum' ? '' : cls}">${value}</span></div>`

function tally() {
  screen = 'tally'
  const { area, result: r, stats, pay } = run.results[run.results.length - 1]
  for (let i = 0; i < r.stars; i++) setTimeout(() => screen === 'tally' && sound('star'), reduced ? 0 : 160 + i * 220)
  if (run.arcade) return arcadeTally(area, r, stats, pay)
  const last = run.area === 2
  const next = MISSIONS[run.mission].areas[run.area + 1]
  const ledgers = `<div class="halves"><div class="ledger">
      ${row(`Takedowns · ${stats.kills}`, num(stats.score))}
      ${row(`Time left · ${r.secs}s`, '+' + num(r.bonus.time))}
      ${row(`Aim · ${Math.round(r.accuracy * 100)}%`, '+' + num(r.bonus.aim))}
      ${row('No damage', r.bonus.clean ? '+' + num(r.bonus.clean) : '+0')}
      ${r.mode !== 'normal' ? row(MODES[r.mode].name, 'x' + MODES[r.mode].score) : ''}
      ${row('Area score', num(r.score), 'sum')}
    </div><div class="ledger">
      ${row('Best combo', r.maxCombo)}
      ${row(`Salvage${LOOT_MULT[run.area] > 1 ? ' · x' + LOOT_MULT[run.area] : ''}`, money(r.loot), 'gold')}
      ${pay ? row('New stars, paid at once', '+' + money(pay), 'gold') : ''}
      ${row('In your bag', money(run.bag), 'sum')}
    </div></div>`
  show(
    panel({
      kicker: `Area ${run.area + 1} of 3 clear`,
      tone: 'good',
      title: esc(area.name),
      body: `${medalsHTML(r)}${ledgers}<p class="tip">${starTip(r, stats.hurt)}</p>
      ${last ? '' : `<p>Next: <b>${esc(next.name)}</b>, where salvage pays <b>x${LOOT_MULT[run.area + 1]}</b>${run.area === 1 ? ' and the boss is waiting' : ''}. Go down there and you lose the whole bag.</p>`}`,
      foot: last ? btn('complete', 'Get out under the floodlight', 'primary') : `${btn('extract', 'Get out · bank ' + money(run.bag), 'gold')}${btn('push', 'Push on' + icon('play'), 'primary')}`,
    }),
  )
}

// The arcade tally: no extracting, just the next area.
function arcadeTally(area, r, stats, pay) {
  const next = ARCADE_AREAS[run.index + 1]
  const nextArea = next && MISSIONS[next.mission].areas[next.area]
  show(
    panel({
      kicker: `Area ${run.index + 1} of ${ARCADE_AREAS.length} clear`,
      tone: 'good',
      title: esc(area.name),
      body: `${medalsHTML(r)}<div class="ledger">
      ${row('Takedowns · best combo ' + r.maxCombo, stats.kills)}
      ${row('Area score', num(r.score))}
      ${pay ? row('New stars, paid at once', '+' + money(pay), 'gold') : ''}
      ${row('Continues left', run.continues)}
      ${row('Run score', num(run.score), 'sum')}
    </div>`,
      foot: nextArea ? btn('arcade-next', 'Next: ' + esc(nextArea.name), 'primary') : btn('arcade-done', 'Finish the run', 'primary'),
    }),
  )
}

function extract() {
  const m = S.missions[run.mission]
  const mission = run.mission
  m.drop = Math.max(m.drop, run.area + 1)
  S.credits += run.bag
  S.stats.extracts++
  S.stats.banked += run.bag
  save(S)
  sound('buy')
  const bag = run.bag
  run = null
  raid = null
  screen = 'extracted'
  menuView = titleArt(reduced)
  const n = canAfford()
  show(
    panel({
      kicker: 'Extracted',
      tone: 'good',
      title: 'Up into the light',
      body: `<p>Juno picks you up under the floodlight. Mags counts the haul.</p>
      <p class="big gold">+${money(bag)}<small>${money(S.credits)} in credits</small></p>
      <p class="tip">Next time you can drop straight in at area ${m.drop + 1}, <b>${esc(MISSIONS[mission].areas[m.drop].name)}</b>. A full run from area 1 pays half as much again.</p>`,
      foot: `${btn('stash', 'Stash' + (n ? ` <small>· ${n} in reach</small>` : ''))}${btn('lantern', 'To the Lantern', 'primary')}`,
    }),
  )
  foot()
}

function failed() {
  screen = 'failed'
  const r = raid.result
  const tip = `<p class="tip">${esc(lossTip(r.how, lastHurt))}</p>`
  const kicker = r.how === 'down' ? 'Down' : 'Out of time'
  if (run.arcade) {
    const can = run.continues > 0
    show(
      panel({
        kicker,
        tone: 'bad',
        title: can ? 'Continue?' : 'No continues left',
        body: `${tip}<div class="ledger">${row('Continues left', run.continues)}${row('Run score', num(run.score), 'sum')}</div>`,
        foot: `${btn('arcade-done', can ? 'End the run' : 'See the score', can ? '' : 'primary')}${can ? btn('arcade-continue', 'Continue · −' + num(CONTINUE_COST), 'primary') : ''}`,
      }),
    )
    return
  }
  const lost = run.bag + r.lost
  show(
    panel({
      kicker,
      tone: 'bad',
      title: r.how === 'down' ? 'You went down' : 'Juno had to leave',
      body: `<p>${r.how === 'down' ? 'Juno hauls you out of the water. The bag stays behind.' : 'The Moth can’t hold over a hot zone for ever. You swim for it. The bag stays behind.'}</p>
      ${tip}
      <div class="ledger">${row('Got as far as', `Area ${run.area + 1} · fight ${Math.min(raid.beat + 1, raid.area.beats.length)} of ${raid.area.beats.length}`)}${row('Raid score', num(run.score))}${row('Salvage lost', money(lost), lost ? 'bad' : '')}</div>`,
      foot: `${btn('lantern', 'To the Lantern')}${btn('redeploy', 'Try again', 'primary')}`,
    }),
  )
}

function complete() {
  const i = run.mission
  const m = S.missions[i]
  const first = !m.cleared
  const full = run.start === 0
  const fullBonus = full ? Math.round(run.bag * FULL_RUN) : 0
  const clearBonus = first ? CLEAR_BONUS(i) : 0
  const total = run.bag + fullBonus + clearBonus
  const before = m.best
  const best = full && run.score > before
  S.credits += total
  S.stats.banked += total
  m.cleared = true
  m.clears++
  if (best) m.best = run.score
  save(S)
  sound(best && before ? 'best' : 'win')
  screen = 'complete'
  menuView = titleArt(reduced)
  raid = null
  const note = best ? (before ? `Your best full run, by ${num(run.score - before)}` : 'Your first full run') : full ? 'Your best is ' + num(before) : 'Only a run from area 1 sets a best score'
  show(
    panel({
      wide: true,
      kicker: i < 4 ? nameOf(i) + ' complete' : 'The wall is yours',
      tone: 'good',
      title: esc(MISSIONS[i].title),
      body: `<div class="brief"><div><p class="big">${num(run.score)}<small class="${best ? 'best' : ''}">${note}</small></p>
      <div class="ledger">
        ${row('Salvage', money(run.bag), 'gold')}
        ${full ? row(`Full run · +${Math.round(FULL_RUN * 100)}%`, '+' + money(fullBonus), 'gold') : ''}
        ${first ? row('First clear', '+' + money(clearBonus), 'gold') : ''}
        ${row('Banked', money(total), 'sum')}
      </div></div><div>${MISSIONS[i].debrief.map(lineHTML).join('')}</div></div>`,
      foot: btn(i === 4 ? 'choice' : 'lantern', i === 4 ? 'Turn to the console' : 'To the Lantern', 'primary'),
    }),
  )
  run = null
  foot()
}

function choice() {
  screen = 'choice'
  setBackdrop(MISSIONS[4].areas[2])
  show(
    panel({
      kicker: 'The gate crown',
      title: 'The Keel key is in the console',
      body: '<p>TIDEWATCH waits for an order. On the radio, Meridian makes an offer.</p>',
      foot: `${btn('ending', '<span>Open the drain gates<br><small>Let the low city drain</small></span>', 'primary', 'data-end="open"')}${btn('ending', `<span>Sell the key<br><small>${S.sold ? 'Meridian already paid' : 'Meridian pays ' + money(SELL_PRICE)}</small></span>`, 'gold', 'data-end="sell"')}`,
    }),
  )
}

function ending(which) {
  const e = ENDINGS[which]
  const firstSale = which === 'sell' && !S.sold
  S.ending = which
  if (firstSale) {
    S.sold = true
    S.credits += SELL_PRICE
    S.stats.banked += SELL_PRICE
  }
  save(S)
  screen = 'ending'
  setBackdrop(which === 'open' ? MISSIONS[0].areas[1] : MISSIONS[4].areas[2])
  show(
    panel({
      kicker: which === 'open' ? 'The end' : 'An end',
      title: esc(e.title),
      body: `${e.lines.map((l) => `<p>${esc(l)}</p>`).join('')}${e.radio.map(lineHTML).join('')}
      <p>Thanks for playing. Hard mode and the arcade run are open now. You can replay any mission from the Lantern, and choose again at the wall.</p>`,
      foot: btn('lantern', 'To the Lantern', 'primary'),
    }),
  )
  foot()
}

function pause(on) {
  if (screen !== 'raid' || raid?.result) return
  paused = on
  stale = true
  if (on) {
    stopMusic()
    letGo()
    show(
      panel({
        kicker: 'Paused',
        title: esc(raid.area.name),
        body: `<p>${run.arcade ? 'Quitting ends the run without a score.' : `In your bag: <b>${money(run.bag + raid.stats.loot)}</b>. Quitting loses it.`}</p>
        <div class="setting">${btn('help', 'How to play', 'small')}${btn('sound', 'Sound: ' + getLevel(), 'small')}</div>`,
        foot: `${btn('quit', 'Quit')}${btn('resume', icon('play') + 'Resume', 'primary')}`,
      }),
    )
  } else {
    hideOverlay()
    stage.classList.add('aiming')
    startMusic(raid.enemies.some((e) => e.kind === 'boss' && !e.dead) ? 'boss' : 'raid')
    last = performance.now()
    canvas.focus({ preventScroll: true })
    wantLock()
  }
}

function quitRaid() {
  paused = false
  S.stats.fails++
  save(S)
  run = null
  raid = null
  touchBox.hidden = pauseBtn.hidden = gaugeBox.hidden = true
  hideRadio()
  lantern()
}

// ---------- radio ----------

const radioQueue = []
let radioNow = null // { line, left }
function tickRadio() {
  if (radioNow && --radioNow.left > 0) return
  radioNow = null
  if (!radioQueue.length) return hideRadio()
  const line = radioQueue.shift()
  radioNow = { line, left: Math.round(TPS * (1.6 + line[1].length * 0.045)) }
  radioBox.innerHTML = lineHTML(line)
  radioBox.hidden = false
  sound('radio')
}
function hideRadio() {
  radioBox.hidden = true
  radioBox.innerHTML = ''
  radioNow = null
}

// ---------- the loop ----------

// ---------- gamepads ----------

// Left stick (or right) moves the sight, A or the right trigger fires (hold to
// keep firing), B or the left trigger ducks, X or Y throws a flashbang, Start
// pauses. In the menus the d-pad moves between buttons, A presses and B backs out.
let padIndex = null
let padPrev = []
let padNavAt = 0
window.addEventListener('gamepadconnected', (e) => {
  padIndex = e.gamepad.index
  toast('Controller connected')
})
window.addEventListener('gamepaddisconnected', (e) => {
  if (padIndex === e.gamepad.index) {
    padIndex = null
    duckPad = false
    padPrev = []
  }
})
// The buttons a pad or the arrow keys can move between, and what backs out.
const choices = () => [...document.querySelectorAll($('#sheet').open ? '#sheet button, #sheet summary' : '#overlay button')].filter((b) => !b.disabled && b.offsetParent)
function moveFocus(dir) {
  const all = choices()
  if (!all.length) return
  const i = all.indexOf(document.activeElement)
  const to = all[i < 0 ? (dir > 0 ? 0 : all.length - 1) : (i + dir + all.length) % all.length]
  to.focus()
  to.scrollIntoView({ block: 'nearest' })
}
function goBack() {
  if ($('#sheet').open) return $('#sheet').close()
  if (screen === 'raid' && paused) return pause(false)
  if (['mission', 'stash', 'arcade', 'arcade-end', 'extracted', 'prologue'].includes(screen)) overlay.querySelector('[data-act="lantern"]')?.click()
}
function rumble(strength, ms) {
  const pad = padIndex != null && navigator.getGamepads?.()[padIndex]
  if (!reduced) pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength })?.catch?.(() => {})
}
// A stick or the arrow keys slow down over a target, so it's easier to stay on it.
const drag = () => {
  if (!raid || !mouse) return 1
  const [x, y] = mouse.map(Math.round)
  return hitTest(raid, x, y) || snapTap(raid, x, y, 5).some((v, i) => v !== [x, y][i]) ? 0.55 : 1
}
const deadzone = (v) => (Math.abs(v || 0) < 0.18 ? 0 : v)
function pollPad(dt, now) {
  if (padIndex == null) return
  const gp = navigator.getGamepads?.()[padIndex]
  if (!gp) return
  const down = (i) => !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5)
  const pressed = (i) => down(i) && !padPrev[i]
  const ax = deadzone(gp.axes[0]) || deadzone(gp.axes[2]),
    ay = deadzone(gp.axes[1]) || deadzone(gp.axes[3])
  const sheetOpen = $('#sheet').open
  if (screen === 'raid' && !paused && !sheetOpen) {
    unlock()
    if (!mouse) mouse = [AW / 2, AH / 2]
    // Squared for fine aim near the centre of the stick.
    const sp = 300 * dt * drag()
    mouse = [clamp(mouse[0] + Math.sign(ax) * ax * ax * sp, 0, AW - 1), clamp(mouse[1] + Math.sign(ay) * ay * ay * sp, 0, AH - 1)]
    if (ax || ay) stale = true
    if (down(0) || down(7) || down(5)) pending ||= { pt: [Math.round(mouse[0]), Math.round(mouse[1])], age: 0 }
    const duckNow = down(1) || down(6) || down(4)
    if (toggleDuck) {
      if (duckNow && !(padPrev[1] || padPrev[6] || padPrev[4])) duckToggled = !duckToggled
    } else duckPad = duckNow
    if (pressed(2) || pressed(3)) flashQueued = true
    if (pressed(9)) pause(true)
  } else {
    duckPad = false
    const dir = down(12) || ay < -0.6 ? -1 : down(13) || ay > 0.6 ? 1 : down(14) || ax < -0.6 ? -1 : down(15) || ax > 0.6 ? 1 : 0
    if (dir && now >= padNavAt) {
      moveFocus(dir)
      padNavAt = now + 180
    } else if (!dir) padNavAt = 0
    const at = document.activeElement
    if (pressed(0)) choices().includes(at) ? at.click() : moveFocus(1)
    if (pressed(1)) goBack()
    if (pressed(9) && screen === 'raid' && paused) pause(false)
  }
  padPrev = gp.buttons.map((b) => b.pressed || b.value > 0.5)
}

// The arrow keys aim, picking up speed as they're held; Enter fires, and keeps firing.
const AIM_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const FIRE_KEYS = new Set(['Enter', 'NumpadEnter', 'KeyZ'])
function pollKeys(dt) {
  if (screen !== 'raid' || paused) return
  if (aimKeys.size) {
    mouse ||= [AW / 2, AH / 2]
    aimSpeed = Math.min(330, Math.max(90, aimSpeed + 560 * dt))
    const by = aimSpeed * dt * drag()
    for (const k of aimKeys) mouse = [clamp(mouse[0] + AIM_KEYS[k][0] * by, 0, AW - 1), clamp(mouse[1] + AIM_KEYS[k][1] * by, 0, AH - 1)]
    stale = true
  } else aimSpeed = 0
  if (fireKey && mouse) pending ||= { pt: mouse.map(Math.round), age: 0 }
}

// The picture is only drawn again when something in it has changed. A raid runs
// at 60 ticks a second; the scenes behind the menus at half that, and not at all
// behind a sheet, in a hidden tab, or for someone who'd rather nothing moved.
let stale = true
let hitStop = 0 // ticks the action holds still for, so a hit lands
let slowFor = 0 // ticks of slow motion
function hold(ticks) {
  if (!reduced && !hooks.driver && hooks.speed === 1) hitStop = Math.max(hitStop, ticks)
}
function slow(ticks) {
  if (!reduced && !hooks.driver && hooks.speed === 1) slowFor = ticks
}
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  pollPad(dt, now)
  pollKeys(dt)
  if (screen === 'raid' && raid && !paused && !raid.result) {
    if (hitStop > 0) {
      hitStop -= dt * TPS
      stale = true
    } else {
      acc += dt * hooks.speed * (slowFor > 0 ? 0.35 : 1)
      let n = 0
      while (acc >= 1 / TPS && n++ < 8 * hooks.speed) {
        acc -= 1 / TPS
        slowFor--
        tickRaid()
        if (!raid || raid.result || hitStop > 0) break
      }
    }
  } else if (!paused && !reduced && !document.hidden && !$('#sheet').open) {
    // The finished area keeps smouldering behind the tally.
    acc += dt
    if (acc >= 2 / TPS) {
      const v = raid && view ? view : menuView
      while (acc >= 1 / TPS) {
        acc -= 1 / TPS
        if (v?.title) tickTitle(v)
        else if (v) tickView(v)
      }
      stale = true
    }
  }
  if (stale) {
    stale = false
    render()
  }
  requestAnimationFrame(frame)
}

function render() {
  if (locked() && (screen !== 'raid' || paused || raid?.result)) document.exitPointerLock?.()
  if (raid && view && (screen === 'raid' || screen === 'tally' || screen === 'failed')) {
    const live = screen === 'raid' && !paused
    // A finger's mark fades: the sight is only where it last tapped.
    const since = byTouch && aimedAt ? performance.now() - aimedAt : 0
    draw(g, view, raid, { mouse: live && since < 500 ? mouse : null, ducking: ducking(), paused, touch: byTouch, small: !gaugeBox.hidden && upright.matches })
    if (paused) {
      g.fillStyle = 'rgba(7,6,13,0.5)'
      g.fillRect(0, 0, AW, AH)
    }
  } else if (menuView?.title) drawTitle(g, menuView)
  else if (menuView) backdrop(g, menuView)
}

// ---------- input ----------

function toArt(e) {
  const r = canvas.getBoundingClientRect()
  return [((e.clientX - r.left) / r.width) * AW, ((e.clientY - r.top) / r.height) * AH]
}

const locked = () => document.pointerLockElement === canvas
function wantLock() {
  if (!lockAim || coarse || locked() || screen !== 'raid' || paused || raid?.result) return
  try {
    const p = canvas.requestPointerLock?.()
    p?.catch?.(() => {})
  } catch {
    /* not allowed here */
  }
}
// Knocks the sight off line by about `px` art pixels, in light-gun mode.
function kick(px) {
  if (!locked() || !mouse) return
  const a = Math.random() * Math.PI * 2
  mouse = [clamp(mouse[0] + Math.cos(a) * px, 0, AW - 1), clamp(mouse[1] + Math.sin(a) * px, 0, AH - 1)]
}

canvas.addEventListener('pointermove', (e) => {
  if (screen !== 'raid' || paused) return
  stale = true
  if (locked()) {
    const r = canvas.getBoundingClientRect()
    const m = mouse || [AW / 2, AH / 2]
    mouse = [clamp(m[0] + (e.movementX * AW) / r.width, 0, AW - 1), clamp(m[1] + (e.movementY * AH) / r.height, 0, AH - 1)]
  } else if (e.pointerType === 'mouse') mouse = toArt(e)
})
// Leaving light-gun mode (Esc, or switching tabs) pauses the raid.
document.addEventListener('pointerlockchange', () => {
  if (!locked() && screen === 'raid' && !paused && !raid?.result) pause(true)
})
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse') mouse = null
  stale = true
})
const FINGER = 13 // how far off a tap can be, in screen pixels
canvas.addEventListener('pointerdown', (e) => press(e, e.button))
function press(e, button) {
  unlock()
  if (screen !== 'raid' || paused) return
  e.preventDefault()
  const touch = e.pointerType === 'touch'
  if (touch !== byTouch && (touch || !coarse)) {
    byTouch = touch
    showPads(touch)
  }
  if (!locked()) {
    mouse = toArt(e)
    if (e.pointerType === 'mouse') wantLock()
  }
  if (button === 2) {
    if (toggleDuck) duckToggled = !duckToggled
    else duckMouse = true
    return
  }
  if (button !== 0) return
  let pt = mouse.map((v, i) => clamp(Math.round(v), 0, (i ? AH : AW) - 1))
  if (touch) {
    pt = snapTap(raid, ...pt, Math.min(10, (FINGER * AW) / canvas.getBoundingClientRect().width))
    mouse = pt
    aimedAt = performance.now()
    setTimeout(() => (stale = true), 520)
  }
  pending = { pt, age: 0 }
}
// With one mouse button down, a browser reports a second one going down or up
// only as a move. Go by which are held, or a duck would be missed or left on.
let held = 0
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
  window.addEventListener(
    type,
    (e) => {
      if (e.pointerType !== 'mouse') return
      const second = held && type === 'pointermove' ? e.buttons & ~held : 0
      if (held & ~e.buttons & 2) duckMouse = false
      held = e.buttons
      if (e.target !== canvas) return
      if (second & 2) press(e, 2)
      if (second & 1) press(e, 0)
    },
    true,
  )
canvas.addEventListener('contextmenu', (e) => e.preventDefault())

const DUCK_KEYS = new Set(['Space', 'ShiftLeft', 'ShiftRight', 'KeyS', 'ControlLeft'])
const taken = new Set() // keys the fight has used, until they're let go
window.addEventListener('keydown', (e) => {
  if ($('#sheet').open) return
  if (screen === 'raid' && !paused) {
    taken.add(e.code)
    if (DUCK_KEYS.has(e.code)) {
      e.preventDefault()
      if (e.repeat) return
      if (toggleDuck) duckToggled = !duckToggled
      else duckKeys.add(e.code)
    } else if (AIM_KEYS[e.code]) {
      e.preventDefault()
      aimKeys.add(e.code)
    } else if (FIRE_KEYS.has(e.code)) {
      e.preventDefault()
      mouse ||= [AW / 2, AH / 2]
      // At once, so a quick press between two frames isn't lost.
      if (!e.repeat) pending = { pt: mouse.map(Math.round), age: 0 }
      fireKey = true
    } else if (e.code === 'KeyF') flashQueued = true
    else if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault()
      if (!e.repeat) pause(true)
    }
    return
  }
  // Still held from the fight: it mustn't press the button that has just come up.
  if (e.repeat && taken.has(e.code)) return e.preventDefault()
  // In the menus the arrows move between the buttons, and Esc goes back.
  if (AIM_KEYS[e.code] && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault()
    moveFocus(AIM_KEYS[e.code][0] + AIM_KEYS[e.code][1])
  } else if (e.code === 'Escape' || (e.code === 'KeyP' && screen === 'raid')) {
    e.preventDefault()
    goBack()
  }
})
window.addEventListener('keyup', (e) => {
  taken.delete(e.code)
  duckKeys.delete(e.code)
  aimKeys.delete(e.code)
  if (FIRE_KEYS.has(e.code)) fireKey = false
})
window.addEventListener('blur', () => {
  letGo()
  taken.clear()
  if (screen === 'raid' && !raid?.result) pause(true)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'raid' && !raid?.result) pause(true)
})
// Turning the phone moves everything: hold the fight until it's settled.
const upright = matchMedia('(orientation: portrait)')
upright.addEventListener('change', () => {
  if (coarse && screen === 'raid' && !paused) pause(true)
  stale = true
})

// The touch duck buttons: hold (or tap, in toggle mode), with either thumb.
for (const b of duckBtns) {
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    unlock()
    if (screen !== 'raid' || paused) return
    try {
      b.setPointerCapture?.(e.pointerId)
    } catch {}
    if (toggleDuck) duckToggled = !duckToggled
    else duckFingers.add(e.pointerId)
    paintPads()
  })
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
    b.addEventListener(ev, (e) => {
      duckFingers.delete(e.pointerId)
      paintPads()
    })
  b.addEventListener('contextmenu', (e) => e.preventDefault())
}
flashBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault()
  flashQueued = true
})
pauseBtn.innerHTML = icon('pause', 22)
pauseBtn.addEventListener('click', () => pause(true))

// Buttons everywhere.
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b || b.disabled || (overlay.contains(b) && performance.now() < deafUntil)) return
  unlock()
  const act = b.dataset.act
  const i = +b.dataset.i
  const quiet = ['sound', 'help', 'stats'].includes(act)
  if (!quiet) sound(act === 'lantern' ? 'back' : 'ui')
  switch (act) {
    case 'start':
      return S.prologue ? lantern() : prologue(0)
    case 'prologue':
      return i < PROLOGUE.length ? prologue(i || 0) : lantern()
    case 'lantern':
      return lantern()
    case 'mission':
      return unlocked(S, i) && missionScreen(i)
    case 'deploy':
      return deploy(i, +b.dataset.k)
    case 'stash':
      return stash()
    case 'mode':
      if (b.dataset.mode === 'hard' && !hardOpen(S)) return
      S.mode = b.dataset.mode
      save(S)
      return missionScreen(missionShown)
    case 'arcade':
      return hardOpen(S) && arcadeScreen()
    case 'arcade-mode':
      if (b.dataset.mode === 'hard' && !hardOpen(S)) return
      S.arcade.mode = b.dataset.mode
      save(S)
      return arcadeScreen()
    case 'arcade-start':
      return hardOpen(S) && arcadeStart()
    case 'arcade-next':
      return arcadeNext()
    case 'arcade-continue':
      run.continues--
      run.score = Math.max(0, run.score - CONTINUE_COST)
      return startArea()
    case 'arcade-done':
      return arcadeEnd(run.index >= ARCADE_AREAS.length - 1 && raid?.result?.how === 'clear')
    case 'buy':
      if (buy(S, b.dataset.key)) {
        sound('buy')
        toast('Bought!')
      }
      return stash()
    case 'push':
      run.area++
      return startArea()
    case 'extract':
      return extract()
    case 'complete':
      return complete()
    case 'redeploy': {
      const { mission, start } = run
      return deploy(mission, start)
    }
    case 'choice':
      return choice()
    case 'ending':
      return ending(b.dataset.end)
    case 'resume':
      return pause(false)
    case 'quit':
      return quitRaid()
    case 'help':
      return openSheet(helpHTML())
    case 'stats':
      return openSheet(statsHTML())
    case 'sound':
      pressSound()
      if (b.closest('#overlay')) b.textContent = 'Sound: ' + getLevel()
      return
    case 'toggle-duck':
      toggleDuck = !toggleDuck
      duckToggled = false
      write('floodlight:toggle', toggleDuck)
      return openSheet(helpHTML())
    case 'toggle-lock':
      lockAim = !lockAim
      write('floodlight:lock', lockAim)
      return openSheet(helpHTML())
    case 'close':
      return $('#sheet').close()
  }
})

// ---------- sheets ----------

function openSheet(html) {
  if (screen === 'raid' && !paused && raid && !raid.result) pause(true)
  $('#sheet-body').innerHTML = html
  const d = $('#sheet')
  if (!d.open) d.showModal()
  d.querySelector('h2')?.focus()
  playSteps($('#sheet-body'), STEPS, reduced)
}
$('#sheet').addEventListener('close', () => {
  last = performance.now()
  stale = true
})
$('#sheet').addEventListener('click', (e) => {
  if (e.target === $('#sheet')) $('#sheet').close()
})

// The steps, then how to do each of them with whatever's in your hands, then the rest.
function helpHTML() {
  const keys = coarse
    ? `<kbd>Tap</kbd><span>Shoot there. A tap just beside a target counts.</span>
      <kbd>Duck</kbd><span>The big button${toggleDuck ? ': tap to hide, tap to stand' : ': hold it to hide, let go to stand'}.</span>
      <kbd>Flash</kbd><span>Throws a flashbang, once you’ve bought one at the stash.</span>`
    : `<kbd>Mouse</kbd><span>Aim, and click to shoot. The right button ducks.</span>
      <kbd>Arrows · Enter</kbd><span>Aim and shoot from the keyboard.</span>
      <kbd>Space · Shift</kbd><span>Duck${toggleDuck ? ', and again to stand' : ' for as long as you hold it'}.</span>
      <kbd>F</kbd><span>Flashbang, once you’ve bought one at the stash.</span>
      <kbd>Esc · P</kbd><span>Pause.</span>`
  const rules = `<p>You are Wick, a salvage runner in the drowned city of Saint Brine. Each mission is three areas in a row. The camera moves you from fight to fight; you do the shooting.</p>
    <p>A bracket closes on anyone about to fire. You can only be hit while you’re standing. Rockets, and anything lobbed at you, can be shot out of the air.</p>
    <p>Some take more than one hit: the pips over them show how many are left. A boss’s weak spots are marked. Armour anywhere else just pings.</p>
    <p>The <b>clock</b> only runs while there’s shooting. Clearing each fight adds time. If it runs out, Juno has to leave without you.</p>
    <p>Shoot <b>salvage crates</b> open before the fight ends, or they’re left behind. Don’t shoot the <b>pickers</b> in green: they’re just scavenging, and it costs you.</p>
    <p>After each area you choose: <b>get out</b> and bank your salvage, or <b>push on</b> where salvage pays more. Go down and you lose everything in the bag. Spend credits on upgrades at the Lantern’s stash.</p>
    <p>Takedowns in a row without a miss build a <b>combo</b>: every five raise the points they’re worth, up to three times. A miss or a hit on you ends it.</p>
    <p>Each area gives up to three <b>stars</b>: one for getting out, two for 60% accuracy with no more than one hit, three for 75% with none. Every new star pays credits.</p>
    <p>Pick <b>Story</b>, <b>Normal</b> or <b>Hard</b> on the briefing screen. Hard, and the <b>arcade run</b> through all fifteen areas, open up once you’ve finished the story.</p>
    <p><b>Controller</b>: the left stick aims, A or the right trigger fires, B or the left trigger ducks, X throws a flashbang, Start pauses.</p>
    ${coarse ? '' : '<p><b>Light-gun mode</b> locks the mouse to the screen while you fight, so the sight can’t slip off the edge. Getting hit knocks your aim off line. Press Esc to let go of the mouse (it pauses).</p>'}`
  return `${howTo(STEPS, rules)}
    <div class="keys">${keys}</div>
    <div class="setting">${btn('toggle-duck', toggleDuck ? 'Duck: tap to toggle' : 'Duck: hold', 'small', 'aria-pressed="' + toggleDuck + '"')}${coarse ? '' : btn('toggle-lock', lockAim ? 'Light gun: on' : 'Light gun: off', 'small', 'aria-pressed="' + lockAim + '"')}</div>
    <div class="row">${btn('close', 'Got it', 'primary')}</div>`
}
function statsHTML() {
  const rows = MISSIONS.map((m, i) => {
    const st = S.missions[i]
    return `<div><span>${esc(m.title)}</span><span>${st.cleared ? (st.best ? num(st.best) : 'Cleared') : unlocked(S, i) ? 'Not cleared yet' : 'Locked'}</span></div>`
  }).join('')
  return `<h2 id="sheet-title" tabindex="-1">My stats</h2>
    <div class="stats">
      <div><strong>${cleared(S)}/${MISSIONS.length}</strong><span>Missions</span></div>
      <div><strong>${num(S.stats.kills)}</strong><span>Takedowns</span></div>
      <div><strong>${money(S.stats.banked)}</strong><span>Banked</span></div>
      <div><strong>${S.stats.raids}</strong><span>Raids</span></div>
      <div><strong>${S.stats.extracts}</strong><span>Extracts</span></div>
      <div><strong>${S.stats.fails}</strong><span>Lost</span></div>
    </div>
    <div class="ledger">
      <div><span>Stars</span><span>${totalStars(S)} of 45</span></div>
      <div><span>Best arcade run</span><span>${S.arcade.best ? num(S.arcade.best) : hardOpen(S) ? 'None yet' : 'After the finale'}</span></div>
    </div>
    <h3>Best full runs</h3>
    <div class="ledger">${rows}</div>
    ${S.ending ? `<p>Ending: <b>${S.ending === 'open' ? 'The low city drains' : 'The wall stays shut'}</b></p>` : ''}
    <div class="row">${btn('close', 'Close', 'primary')}</div>`
}

const pressSound = soundButton($('nav [data-act="sound"]'), { size: 22, cue: () => sound('tick'), old: 'floodlight:sound' })
function paintNav() {
  document.querySelector('nav [data-act="help"]').innerHTML = icon('help', 22)
  document.querySelector('nav [data-act="stats"]').innerHTML = icon('stats', 22)
  $('#to-arcade').innerHTML = icon('arcade', 22)
}

// ---------- go ----------

paintNav()
listenForNext()
foot()
title()
requestAnimationFrame(frame)

// For tests: a peek at the state, and a way to play faster with a driver.
Object.defineProperties(hooks, { raid: { get: () => raid }, screen: { get: () => screen }, save: { get: () => S }, run: { get: () => run }, view: { get: () => view } })
window.__floodlight = hooks
