// Floodlight: the story, the Lantern, raids, input, menus and saving.
import { newRaid, step, recorder, TPS, loadout, LOOT_MULT, MODES, threat } from './sim.js'
import { makeView, takeEvents, draw, backdrop, tick as tickView } from './render.js'
import { MISSIONS, PROLOGUE, CAST, ENDINGS, SELL_PRICE } from './story.js'
import { load, save, UPGRADES, unlocked, cleared, nextUpgrade, buy, CLEAR_BONUS, FULL_RUN, read, write } from './store.js'
import { hardOpen, totalStars, award, STAR_PAY, ARCADE_CONTINUES, CONTINUE_COST } from './store.js'
import { face } from './sprites.js'
import { sound, setSound, unlock, startMusic, stopMusic, setMood } from './audio.js'
import { ctx2d, clamp, AW, AH } from './pixel.js'
import { encodeRun } from './code.js'
import { ARCADE_AREAS } from './arcade.js'
import { makeBoard, localDay } from '../../../arcade/board.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#game')
const g = ctx2d(canvas)
const stage = $('#stage')
const overlay = $('#overlay')
const radioBox = $('#radio')
const touchBox = $('#touch')
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse = matchMedia('(pointer: coarse)').matches

// 9 x 9 pixel icons.
const ICONS = {
  help: ['..#####..', '.##...##.', '.....##..', '....##...', '...##....', '...##....', '.........', '...##....', '...##....'],
  stats: ['.........', '......##.', '......##.', '...##.##.', '...##.##.', '##.##.##.', '##.##.##.', '##.##.##.', '########.'],
  soundOn: ['...#.....', '..##...#.', '####.#..#', '####..#.#', '####..#.#', '####..#.#', '####.#..#', '..##...#.', '...#.....'],
  soundOff: ['...#.....', '..##.....', '####.#..#', '####..##.', '####..##.', '####.#..#', '####.....', '..##.....', '...#.....'],
  arcade: ['...###...', '...###...', '....#....', '....#....', '....#....', '.#######.', '##.....##', '#########', '.........'],
  pause: ['.........', '.##..##..', '.##..##..', '.##..##..', '.##..##..', '.##..##..', '.##..##..', '.##..##..', '.........'],
  play: ['..#......', '..##.....', '..###....', '..####...', '..#####..', '..####...', '..###....', '..##.....', '..#......'],
  back: ['.........', '...#.....', '..##.....', '.########', '#########', '.########', '..##.....', '...#.....', '.........'],
}
const iconPaths = {}
for (const [name, rows] of Object.entries(ICONS))
  iconPaths[name] = rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')
const icon = (name, size = 18) =>
  `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${iconPaths[name]}"/></svg>`
const btn = (act, label, cls = '', attrs = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${label}</button>`
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const money = (n) => '$' + Math.round(n).toLocaleString('en-US')
const starRow = (n, of = 3) => '★'.repeat(n) + '☆'.repeat(Math.max(0, of - n))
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
// One sound switch for the whole arcade (each game used to keep its own).
let soundOn = read('arcade:sound') ?? read('floodlight:sound') ?? true
let toggleDuck = read('floodlight:toggle') ?? false
// Light-gun mode: the mouse is locked to the screen and moves the sight, which
// gets knocked off line when you're hit.
let lockAim = read('floodlight:lock') ?? false
const views = new Map() // painted scenes for the menus, by area id
let menuView = null
const hooks = { driver: null, speed: 1 }

// Input.
let mouse = null
let duckKey = false,
  duckMouse = false,
  duckTouch = false,
  duckToggled = false
let pending = null // a shot waiting for the gun to be ready
let flashQueued = false
let duckPad = false
const ducking = () => duckKey || duckMouse || duckTouch || duckToggled || duckPad

// ---------- helpers ----------

function show(html, { focus = true } = {}) {
  overlay.innerHTML = html
  overlay.hidden = false
  stage.classList.remove('aiming')
  if (focus) (overlay.querySelector('[data-focus]') || overlay.querySelector('.btn.primary') || overlay.querySelector('.btn'))?.focus({ preventScroll: true })
  overlay.scrollTop = 0
}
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
  $('#foot').textContent = `Missions cleared ${cleared(S)} of ${MISSIONS.length} · ★ ${totalStars(S)} of 45 · Credits ${money(S.credits)}`
}

// ---------- screens ----------

function title() {
  screen = 'title'
  setBackdrop(MISSIONS[0].areas[0])
  const started = S.prologue
  show(`<div class="menu clear">
    <p class="logo">FLOODLIGHT</p>
    <p class="logo-sub">A salvage story of Saint Brine</p>
    <div class="row">${btn('start', icon('play') + (started ? 'Continue' : 'Start'), 'primary')}</div>
    <div class="row">${btn('help', 'How to play')}</div>
  </div>`)
}

function prologue(i = 0) {
  screen = 'prologue'
  setBackdrop(MISSIONS[0].areas[0])
  const lastCard = i === PROLOGUE.length - 1
  show(`<div class="menu clear">
    <p class="card-text">${esc(PROLOGUE[i])}</p>
    <div class="row">${btn(lastCard ? 'lantern' : 'prologue', lastCard ? 'To the Lantern' : 'Next', 'primary', `data-i="${i + 1}"`)}${lastCard ? '' : btn('lantern', 'Skip', 'small')}</div>
  </div>`)
}

function lantern() {
  screen = 'lantern'
  stopMusic()
  S.prologue = true
  save(S)
  foot()
  setBackdrop(MISSIONS[0].areas[1])
  const rows = MISSIONS.map((m, i) => {
    const st = S.missions[i]
    const open = unlocked(S, i)
    const bits = [m.place]
    if (st.cleared) bits.push('Cleared')
    if (st.best) bits.push('Best ' + num(st.best))
    const stars = st.stars.reduce((a, b) => a + b, 0)
    if (stars) bits.push(stars + '/9 ★')
    if (!st.cleared && st.drop) bits.push('Drop point: area ' + (st.drop + 1))
    return `<li class="${st.cleared ? 'done' : ''} ${open ? '' : 'locked'}">
      <span class="num">${i < 4 ? i + 1 : 'F'}</span>
      <div><strong>${esc(m.title)}</strong><small>${open ? esc(bits.join(' · ')) : 'Locked'}</small></div>
      ${open ? btn('mission', st.cleared ? 'Replay' : 'Deploy', st.cleared ? 'small' : 'small gold', `data-i="${i}"`) : ''}
    </li>`
  }).join('')
  const ending = S.ending ? `<p>${S.ending === 'open' ? 'The drain gates are open. The low city is drying out.' : 'You sold the key. The low city is still under.'}</p>` : ''
  show(`<div class="menu wide">
    <span class="credits">${money(S.credits)}</span>
    <div class="kicker">The Lantern · Mags’s floating market</div>
    <h2>Where to tonight?</h2>
    ${ending}
    <ul class="list">${rows}</ul>
    <div class="row">${btn('stash', 'Stash · upgrades')}${btn('arcade', hardOpen(S) ? 'Arcade run' : 'Arcade run · after the finale', '', hardOpen(S) ? '' : 'disabled')}${btn('prologue', 'The story so far', '', 'data-i="0"')}</div>
  </div>`)
}

// The difficulty buttons, on the mission and arcade screens.
function modePicker(act, current, keys) {
  return `<div class="row modes" role="group" aria-label="Difficulty">${keys
    .map((k) => {
      const locked = k === 'hard' && !hardOpen(S)
      const label = MODES[k].name + (locked ? ' · after the finale' : '')
      return btn(act, label, 'small', `data-mode="${k}" aria-pressed="${k === current}" ${locked ? 'disabled' : ''}`)
    })
    .join('')}</div>`
}
const MODE_NOTES = {
  story: 'Story: slower trigger fingers, a longer clock and an extra plate. Scores count half.',
  normal: 'Normal: the city as it is.',
  hard: 'Hard: quick on the trigger and short on time. Scores count one and a half times.',
}

let missionShown = 0
function missionScreen(i) {
  screen = 'mission'
  missionShown = i
  const m = MISSIONS[i]
  const st = S.missions[i]
  setBackdrop(m.areas[0])
  const deploy = m.areas
    .map((a, k) =>
      k <= st.drop ? btn('deploy', `Area ${k + 1} · ${esc(a.name)}${st.stars[k] ? ` <span class="stars">${starRow(st.stars[k])}</span>` : ''}`, k === 0 ? 'primary' : '', `data-i="${i}" data-k="${k}"`) : '',
    )
    .join('')
  show(`<div class="menu wide">
    <div class="kicker">${i < 4 ? 'Mission ' + (i + 1) : 'Finale'} · ${esc(m.place)}</div>
    <h2>${esc(m.title)}</h2>
    ${m.brief.map(lineHTML).join('')}
    <h3>Difficulty</h3>
    ${modePicker('mode', S.mode, ['story', 'normal', 'hard'])}
    <p><small>${esc(MODE_NOTES[S.mode])}</small></p>
    <h3>Deploy at</h3>
    <div class="row">${deploy}</div>

    <p style="margin-top:8px"><small>${st.drop ? 'You can start where you last got out, but only a run from area 1 earns the full-run bonus and a best score.' : 'Three areas, one raid. Get out after any area to keep your salvage, or push on for more.'}</small></p>
    <div class="row">${btn('lantern', icon('back') + 'Back', 'small')}</div>
  </div>`)
}

function stash() {
  screen = 'stash'
  foot()
  const rows = UPGRADES.map((u) => {
    const lv = nextUpgrade(S, u.key)
    const have = S.up[u.key]
    const owned = have ? u.levels[have - 1].name : ''
    if (!lv)
      return `<li class="done"><span class="num">✔</span><div><strong>${esc(owned)}</strong><small>${esc(u.levels[have - 1].desc)}</small></div><span class="owned">Owned</span></li>`
    return `<li><span class="num">${have + 1}</span><div><strong>${esc(lv.name)}</strong><small>${esc(lv.desc)}${owned ? ' · You have ' + esc(owned) : ''}</small></div>
      ${btn('buy', money(lv.cost), S.credits >= lv.cost ? 'small gold' : 'small', `data-key="${u.key}" ${S.credits >= lv.cost ? '' : 'disabled'}`)}</li>`
  }).join('')
  show(`<div class="menu wide">
    <span class="credits">${money(S.credits)}</span>
    <div class="kicker">Mags’s stash</div>
    <h2>Gear up</h2>
    <p>Salvage you get out with turns into credits here.</p>
    <ul class="list">${rows}</ul>
    <div class="row">${btn('lantern', icon('back') + 'Back to the Lantern', 'small')}</div>
  </div>`)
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
  show(`<div class="menu wide">
    <div class="kicker">Arcade run</div>
    <h2>All fifteen areas, back to back</h2>
    <p>From the canal to the gate crown in one go, for score. You get ${ARCADE_CONTINUES} continues, and each one costs ${num(CONTINUE_COST)} points. Salvage isn't banked on an arcade run, but stars are. Every run goes on the arcade's shared hi-score board, and the fights shift a little each day.</p>
    <div class="ledger"><div><span>Best arcade run</span><span>${a.best ? num(a.best) : '·'}</span></div><div><span>Runs</span><span>${a.runs}</span></div></div>
    <h3>Difficulty</h3>
    ${modePicker('arcade-mode', a.mode, ['normal', 'hard'])}
    <div class="row">${btn('arcade-start', icon('play') + 'Start the run', 'primary')}<button type="button" class="btn" data-board="open">Hi-scores</button>${btn('lantern', icon('back') + 'Back', 'small')}</div>
  </div>`)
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
  const best = score > S.arcade.best
  if (best) S.arcade.best = score
  save(S)
  sound(finished ? 'win' : 'fail')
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
  show(`<div class="menu">
    <div class="kicker ${finished ? 'good' : 'bad'}">${finished ? 'Arcade run complete' : 'Game over'}</div>
    <h2>${finished ? 'The wall, end to end' : 'Down at ' + esc(where)}</h2>
    <div class="ledger">
      <div class="sum"><span>Run score${best ? ' · new best!' : ''}</span><span>${num(score)}</span></div>
      <div><span>Best arcade run</span><span>${num(S.arcade.best)}</span></div>
    </div>
    ${board.line(day)}
    <div class="row">${btn('arcade-start', 'Run it again', 'primary')}${btn('lantern', 'To the Lantern')}</div>
  </div>`)
  foot()
}

// The shared hi-score board: arcade runs only. Each player's best run of the
// day stands; the server replays every attempt before it believes a score.
const board = makeBoard({
  game: 'floodlight',
  onChange: () => screen === 'arcade-end' && ended && arcadeEndScreen(),
  empty: 'Nobody has run the wall today. Be the first.',
  join: 'Finish an arcade run to get on the board: your best of the day stands.',
})

function startArea() {
  const area = MISSIONS[run.mission].areas[run.area]
  raid = newRaid(area, { areaIndex: run.area, gear: loadout(run.arcade ? run.up : S.up), mode: run.mode, seed: run.arcade ? run.day : null })
  view = makeView(area, { mission: run.mission, areaIndex: run.area, reduced })
  hintsSeen = new Set()
  rec = recorder()
  pending = null
  flashQueued = false
  duckToggled = false
  paused = false
  acc = 0
  screen = 'raid'
  hideOverlay()
  stage.classList.add('aiming')
  touchBox.hidden = !coarse
  $('#flash-btn').hidden = !raid.gear.flash
  $('#pause-btn').hidden = !coarse
  radioQueue.length = 0
  radioNow = null
  handle(raid.events)
  raid.events.length = 0
  if (soundOn) startMusic('raid')
  canvas.focus({ preventScroll: true })
  wantLock()
}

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
    key: coarse ? 'HOLD DUCK' : padIndex != null ? 'HOLD B' : 'HOLD SPACE OR RIGHT CLICK',
  }
  return h.duck || h.crates || h.scavs ? h : null
}

// Sounds and radio for what happened this tick.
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
        break
      case 'kill':
        sound('shot')
        sound(ev.kind === 'rocket' || ev.team === 'tide' ? 'pop' : 'down')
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
        break
      case 'hurt':
        sound('hurt')
        kick(7)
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
        break
      case 'bossdown':
        sound('boom')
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
        break
    }
  }
}

function endArea() {
  const r = raid.result
  // On an arcade run a failed area doesn't count: a continue plays it again.
  if (r.how === 'clear' || !run.arcade) run.score += r.score
  if (run.arcade) run.logs.push(rec.log)
  run.kills += raid.stats.kills
  S.stats.kills += raid.stats.kills
  stopMusic()
  stage.classList.remove('aiming')
  touchBox.hidden = true
  $('#pause-btn').hidden = true
  hideRadio()
  if (r.how === 'clear') {
    if (!run.arcade) run.bag += r.loot
    const pay = award(S, run.mission, run.area, r.stars)
    save(S)
    run.results.push({ area: raid.area, result: r, stats: { ...raid.stats }, pay })
    // Let the last moment of the area play out under the tally.
    setTimeout(() => tally(), reduced ? 0 : 400)
  } else {
    S.stats.fails++
    save(S)
    sound('fail')
    setTimeout(() => failed(), reduced ? 0 : 500)
  }
}

function tally() {
  screen = 'tally'
  const { area, result: r, stats, pay } = run.results[run.results.length - 1]
  if (r.stars) sound('star')
  if (run.arcade) return arcadeTally(area, r, stats, pay)
  const last = run.area === 2
  const pct = Math.round(r.accuracy * 100)
  const ledger = `<div class="ledger">
    <div><span>Takedowns</span><span>${stats.kills}</span></div>
    <div><span>Accuracy</span><span>${pct}%</span></div>
    <div><span>Time left · ${r.secs}s</span><span>+${num(r.bonus.time)}</span></div>
    <div><span>Aim bonus</span><span>+${num(r.bonus.aim)}</span></div>
    <div><span>No damage</span><span>${r.bonus.clean ? '+' + num(r.bonus.clean) : '·'}</span></div>
    ${r.mode !== 'normal' ? `<div><span>${MODES[r.mode].name} · x${MODES[r.mode].score}</span><span>${num(r.raw)} → ${num(r.score)}</span></div>` : ''}
    <div class="sum"><span>Area score</span><span>${num(r.score)}</span></div>
    <div><span>Stars <span class="stars">${starRow(r.stars)}</span>${pay ? ' · new' : ''}</span><span class="gold">${pay ? '+' + money(pay) : r.maxCombo >= 5 ? 'Best combo ' + r.maxCombo : ''}</span></div>
    <div><span>Salvage here${LOOT_MULT[run.area] > 1 ? ' · x' + LOOT_MULT[run.area] : ''}</span><span class="gold">${money(r.loot)}</span></div>
    <div class="sum"><span>In your bag</span><span class="gold">${money(run.bag)}</span></div>
  </div>`
  if (last) {
    show(`<div class="menu">
      <div class="kicker good">Area clear</div>
      <h2>${esc(area.name)}</h2>
      ${ledger}
      <div class="row">${btn('complete', 'Get out under the floodlight', 'primary')}</div>
    </div>`)
    return
  }
  const next = MISSIONS[run.mission].areas[run.area + 1]
  show(`<div class="menu">
    <div class="kicker good">Area clear</div>
    <h2>${esc(area.name)}</h2>
    ${ledger}
    <p>Next: <b>${esc(next.name)}</b>, where salvage pays <b>x${LOOT_MULT[run.area + 1]}</b>. Go down there and the whole bag is lost.</p>
    <div class="row">${btn('extract', 'Extract · bank ' + money(run.bag), 'gold')}${btn('push', 'Push on', 'primary')}</div>
  </div>`)
}

// The arcade tally: no extracting, just the next area.
function arcadeTally(area, r, stats, pay) {
  const next = ARCADE_AREAS[run.index + 1]
  const nextArea = next && MISSIONS[next.mission].areas[next.area]
  show(`<div class="menu">
    <div class="kicker good">Area clear · ${run.index + 1} of ${ARCADE_AREAS.length}</div>
    <h2>${esc(area.name)}</h2>
    <div class="ledger">
      <div><span>Takedowns · best combo ${r.maxCombo}</span><span>${stats.kills}</span></div>
      <div><span>Area score</span><span>${num(r.score)}</span></div>
      <div><span>Stars <span class="stars">${starRow(r.stars)}</span></span><span class="gold">${pay ? '+' + money(pay) : ''}</span></div>
      <div class="sum"><span>Run score</span><span>${num(run.score)}</span></div>
      <div><span>Continues left</span><span>${run.continues}</span></div>
    </div>
    <div class="row">${nextArea ? btn('arcade-next', 'Next: ' + esc(nextArea.name), 'primary') : btn('arcade-done', 'Finish the run', 'primary')}</div>
  </div>`)
}

function extract() {
  const m = S.missions[run.mission]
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
  setBackdrop(MISSIONS[0].areas[1])
  show(`<div class="menu">
    <div class="kicker good">Extracted</div>
    <h2>Back at the Lantern</h2>
    <p>Juno picks you up under the floodlight. Mags counts the haul.</p>
    <div class="ledger"><div class="sum"><span>Banked</span><span class="gold">${money(bag)}</span></div><div><span>Credits</span><span class="gold">${money(S.credits)}</span></div></div>
    <p>Next time you can deploy straight to area ${m.drop + 1}.</p>
    <div class="row">${btn('lantern', 'To the Lantern', 'primary')}${btn('stash', 'Stash')}</div>
  </div>`)
  foot()
}

function failed() {
  screen = 'failed'
  const r = raid.result
  if (run.arcade) {
    const can = run.continues > 0
    show(`<div class="menu">
      <div class="kicker bad">${r.how === 'down' ? 'Down' : 'Out of time'}</div>
      <h2>${can ? 'Continue?' : 'No continues left'}</h2>
      <div class="ledger"><div class="sum"><span>Run score</span><span>${num(run.score)}</span></div><div><span>Continues left</span><span>${run.continues}</span></div></div>
      <div class="row">${can ? btn('arcade-continue', 'Continue · −' + num(CONTINUE_COST), 'primary') : ''}${btn('arcade-done', can ? 'End the run' : 'See the score', can ? '' : 'primary')}</div>
    </div>`)
    return
  }
  const lost = run.bag + r.lost
  show(`<div class="menu">
    <div class="kicker bad">${r.how === 'down' ? 'Down' : 'Out of time'}</div>
    <h2>${r.how === 'down' ? 'You went down' : 'Juno had to leave'}</h2>
    <p>${r.how === 'down' ? 'Juno hauls you out of the water. The bag stays behind.' : 'The Moth can’t hold over a hot zone for ever. You swim for it. The bag stays behind.'}</p>
    <div class="ledger"><div><span>Raid score</span><span>${num(run.score)}</span></div><div class="sum"><span>Salvage lost</span><span class="bad">${money(lost)}</span></div></div>
    <div class="row">${btn('redeploy', 'Redeploy', 'primary')}${btn('lantern', 'Back to the Lantern')}</div>
  </div>`)
}

function complete() {
  const i = run.mission
  const m = S.missions[i]
  const first = !m.cleared
  const full = run.start === 0
  const fullBonus = full ? Math.round(run.bag * FULL_RUN) : 0
  const clearBonus = first ? CLEAR_BONUS(i) : 0
  const total = run.bag + fullBonus + clearBonus
  const best = full && run.score > m.best
  S.credits += total
  S.stats.banked += total
  m.cleared = true
  m.clears++
  if (best) m.best = run.score
  save(S)
  sound('win')
  screen = 'complete'
  const lines = MISSIONS[i].debrief
  show(`<div class="menu wide">
    <div class="kicker good">${i < 4 ? 'Mission complete' : 'The wall is yours'}</div>
    <h2>${esc(MISSIONS[i].title)}</h2>
    <div class="ledger">
      <div><span>Raid score${best ? ' · new best!' : ''}</span><span>${num(run.score)}</span></div>
      <div><span>Salvage</span><span class="gold">${money(run.bag)}</span></div>
      ${full ? `<div><span>Full run · +${Math.round(FULL_RUN * 100)}%</span><span class="gold">+${money(fullBonus)}</span></div>` : ''}
      ${first ? `<div><span>First clear</span><span class="gold">+${money(clearBonus)}</span></div>` : ''}
      <div class="sum"><span>Banked</span><span class="gold">${money(total)}</span></div>
    </div>
    ${lines.map(lineHTML).join('')}
    <div class="row">${btn(i === 4 ? 'choice' : 'lantern', i === 4 ? 'Turn to the console' : 'To the Lantern', 'primary')}</div>
  </div>`)
  run = null
  foot()
}

function choice() {
  screen = 'choice'
  show(`<div class="menu wide">
    <div class="kicker">The gate crown</div>
    <h2>The Keel key is in the console</h2>
    <p>TIDEWATCH waits for an order. On the radio, Meridian makes an offer.</p>
    <div class="choice">
      ${btn('ending', 'Open the drain gates<small>Let the low city drain</small>', 'primary', 'data-end="open"')}
      ${btn('ending', 'Sell the key<small>' + (S.sold ? 'Meridian already paid' : 'Meridian pays ' + money(SELL_PRICE)) + '</small>', 'gold', 'data-end="sell"')}
    </div>
  </div>`)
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
  show(`<div class="menu clear">
    <div class="kicker">${which === 'open' ? 'The end' : 'An end'}</div>
    <p class="logo" style="font-size:clamp(28px,6vw,54px)">${esc(e.title)}</p>
    ${e.lines.map((l) => `<p class="card-text">${esc(l)}</p>`).join('')}
    <div style="max-width:460px;margin:10px auto;text-align:left">${e.radio.map(lineHTML).join('')}</div>
    <p>Thanks for playing. You can replay any mission from the Lantern, and choose again at the wall.</p>
    <div class="row">${btn('lantern', 'To the Lantern', 'primary')}</div>
  </div>`)
  foot()
}

function pause(on) {
  if (screen !== 'raid' || raid?.result) return
  paused = on
  if (on) {
    stopMusic()
    duckKey = duckMouse = duckTouch = false
    show(`<div class="menu">
      <div class="kicker">Paused</div>
      <h2>${esc(raid.area.name)}</h2>
      <p>In your bag: <b>${money(run.bag + raid.stats.loot)}</b>. Quitting loses it.</p>
      <div class="row">${btn('resume', icon('play') + 'Resume', 'primary')}${btn('quit', 'Quit the raid')}</div>
    </div>`)
  } else {
    hideOverlay()
    stage.classList.add('aiming')
    if (soundOn) startMusic(raid.enemies.some((e) => e.kind === 'boss' && !e.dead) ? 'boss' : 'raid')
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
  touchBox.hidden = true
  $('#pause-btn').hidden = true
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
  }
})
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
    const sp = 300 * dt
    mouse = [clamp(mouse[0] + Math.sign(ax) * ax * ax * sp, 0, AW - 1), clamp(mouse[1] + Math.sign(ay) * ay * ay * sp, 0, AH - 1)]
    if (down(0) || down(7) || down(5)) pending ||= { pt: [Math.round(mouse[0]), Math.round(mouse[1])], age: 0 }
    const duckNow = down(1) || down(6) || down(4)
    if (toggleDuck) {
      if (duckNow && !(padPrev[1] || padPrev[6] || padPrev[4])) duckToggled = !duckToggled
    } else duckPad = duckNow
    if (pressed(2) || pressed(3)) flashQueued = true
    if (pressed(9)) pause(true)
  } else {
    duckPad = false
    const buttons = [...document.querySelectorAll(sheetOpen ? '#sheet .btn' : '#overlay .btn')].filter((b) => !b.disabled && b.offsetParent)
    const dir = down(12) || ay < -0.6 ? -1 : down(13) || ay > 0.6 ? 1 : down(14) || ax < -0.6 ? -1 : down(15) || ax > 0.6 ? 1 : 0
    if (dir && buttons.length && now >= padNavAt) {
      const i = buttons.indexOf(document.activeElement)
      buttons[(i + dir + buttons.length) % buttons.length].focus()
      padNavAt = now + 180
    } else if (!dir) padNavAt = 0
    if (pressed(0) && buttons.includes(document.activeElement)) document.activeElement.click()
    else if (pressed(0) && buttons.length) buttons[0].focus()
    if (pressed(1)) {
      if (sheetOpen) $('#sheet').close()
      else document.querySelector('#overlay [data-act="lantern"]')?.click()
    }
    if (pressed(9) && screen === 'raid' && paused) pause(false)
  }
  padPrev = gp.buttons.map((b) => b.pressed || b.value > 0.5)
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  pollPad(dt, now)
  if (screen === 'raid' && raid && !paused && !raid.result) {
    acc += dt * hooks.speed
    let n = 0
    while (acc >= 1 / TPS && n++ < 8 * hooks.speed) {
      acc -= 1 / TPS
      tickRaid()
      if (!raid || raid.result) break
    }
  } else if (view && raid && (screen === 'tally' || screen === 'failed' || screen === 'raid')) {
    // The finished area keeps smouldering behind the tally.
    acc += dt
    while (acc >= 1 / TPS) {
      acc -= 1 / TPS
      tickView(view)
    }
  } else if (menuView) {
    acc += dt
    while (acc >= 1 / TPS) {
      acc -= 1 / TPS
      tickView(menuView)
    }
  }
  render()
  requestAnimationFrame(frame)
}

function render() {
  if (locked() && (screen !== 'raid' || paused || raid?.result)) document.exitPointerLock?.()
  if (raid && view && (screen === 'raid' || screen === 'tally' || screen === 'failed')) {
    draw(g, view, raid, { mouse: screen === 'raid' && !paused ? mouse : null, ducking: ducking(), paused })
    if (paused) {
      g.fillStyle = 'rgba(7,6,13,0.5)'
      g.fillRect(0, 0, AW, AH)
    }
  } else if (menuView) backdrop(g, menuView)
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
  if (locked()) {
    const r = canvas.getBoundingClientRect()
    const m = mouse || [AW / 2, AH / 2]
    mouse = [clamp(m[0] + (e.movementX * AW) / r.width, 0, AW - 1), clamp(m[1] + (e.movementY * AH) / r.height, 0, AH - 1)]
  } else mouse = toArt(e)
})
// Leaving light-gun mode (Esc, or switching tabs) pauses the raid.
document.addEventListener('pointerlockchange', () => {
  if (!locked() && screen === 'raid' && !paused && !raid?.result) pause(true)
})
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse') mouse = null
})
canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (screen !== 'raid' || paused) return
  e.preventDefault()
  if (!locked()) {
    mouse = toArt(e)
    if (e.pointerType === 'mouse') wantLock()
  }
  if (e.button === 2) {
    if (toggleDuck) duckToggled = !duckToggled
    else duckMouse = true
    return
  }
  if (e.button !== 0) return
  const [x, y] = mouse
  pending = { pt: [Math.round(x), Math.round(y)], age: 0 }
})
window.addEventListener('pointerup', (e) => {
  if (e.button === 2) duckMouse = false
})
canvas.addEventListener('contextmenu', (e) => e.preventDefault())

const DUCK_KEYS = new Set(['Space', 'ShiftLeft', 'ShiftRight', 'KeyS', 'ArrowDown', 'ControlLeft'])
window.addEventListener('keydown', (e) => {
  if ($('#sheet').open) return
  if (screen === 'raid' && !paused) {
    if (DUCK_KEYS.has(e.code)) {
      e.preventDefault()
      if (e.repeat) return
      if (toggleDuck) duckToggled = !duckToggled
      else duckKey = true
      return
    }
    if (e.code === 'KeyF') {
      flashQueued = true
      return
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault()
      return pause(true)
    }
  } else if (screen === 'raid' && paused && (e.code === 'Escape' || e.code === 'KeyP')) {
    e.preventDefault()
    return pause(false)
  }
})
window.addEventListener('keyup', (e) => {
  if (DUCK_KEYS.has(e.code)) duckKey = false
})
window.addEventListener('blur', () => {
  duckKey = duckMouse = duckTouch = false
  if (screen === 'raid' && !raid?.result) pause(true)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'raid' && !raid?.result) pause(true)
})

// The touch duck button: hold (or tap, in toggle mode).
const duckBtn = $('#duck-btn')
duckBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault()
  unlock()
  try {
    duckBtn.setPointerCapture?.(e.pointerId)
  } catch {}
  if (toggleDuck) duckToggled = !duckToggled
  else duckTouch = true
  duckBtn.classList.toggle('held', toggleDuck ? duckToggled : true)
})
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
  duckBtn.addEventListener(ev, () => {
    duckTouch = false
    if (!toggleDuck) duckBtn.classList.remove('held')
  })
duckBtn.addEventListener('contextmenu', (e) => e.preventDefault())
$('#flash-btn').addEventListener('pointerdown', (e) => {
  e.preventDefault()
  flashQueued = true
})
$('#pause-btn').innerHTML = icon('pause')
$('#pause-btn').addEventListener('click', () => pause(true))

// Buttons everywhere.
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b || b.disabled) return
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
      soundOn = !soundOn
      write('arcade:sound', soundOn)
      setSound(soundOn)
      if (soundOn && screen === 'raid' && !paused) startMusic('raid')
      paintNav()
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
}
$('#sheet').addEventListener('click', (e) => {
  if (e.target === $('#sheet')) $('#sheet').close()
})

function helpHTML() {
  return `<h2 id="sheet-title" tabindex="-1">How to play</h2>
    <p>You are Wick, a salvage runner in the drowned city of Saint Brine. Each mission is three areas in a row. The camera moves you from fight to fight; you do the shooting.</p>
    <div class="keys">
      <kbd>Aim + click</kbd><span>Shoot. On a phone, tap where you want to shoot.</span>
      <kbd>Space · right click</kbd><span>Duck behind cover. Ducking ${toggleDuck ? 'toggles on and off' : 'lasts while you hold'}. ${coarse ? 'On a phone, use the DUCK button.' : ''}</span>
      <kbd>Duck to reload</kbd><span>Stay down for a moment and your magazine fills up.</span>
      <kbd>F</kbd><span>Flashbang, once you've bought one at the stash.</span>
      <kbd>Esc · P</kbd><span>Pause.</span>
      <kbd>Controller</kbd><span>Left stick aims, A or the right trigger fires, B or the left trigger ducks, X throws a flashbang, Start pauses.</span>
    </div>
    <p>A bracket closes on anyone about to fire. When it turns <b>red</b>, get down, or take them out first. Rockets, and anything lobbed at you, can be shot out of the air. You can only be hit while you're standing.</p>
    <p>The <b>clock</b> only runs while there's shooting. Clearing each fight adds time. If it runs out, Juno has to leave without you.</p>
    <p>Shoot <b>salvage crates</b> open before the fight ends, or they're left behind. Don't shoot the <b>pickers</b> in green: they're just scavenging, and it costs you.</p>
    <p>After each area you choose: <b>extract</b> and bank your salvage, or <b>push on</b> where salvage pays more. Go down and you lose everything in the bag. Spend credits on upgrades at the Lantern's stash.</p>
    <p>Takedowns in a row without a miss build a <b>combo</b>: every ${5} raise the points they're worth, up to three times. A miss or a hit on you ends it.</p>
    <p>Each area gives up to three <b>stars</b>: one for getting out, two for 60% accuracy with no more than one hit, three for 75% with none. Every new star pays credits.</p>
    <p>Pick <b>Story</b>, <b>Normal</b> or <b>Hard</b> on the briefing screen. Hard, and the <b>arcade run</b> through all fifteen areas, open up once you've finished the story.</p>
    ${coarse ? '' : `<p><b>Light-gun mode</b> locks the mouse to the screen while you fight, so the sight can't slip off the edge. Getting hit knocks your aim off line. Press Esc to let go of the mouse (it pauses).</p>`}
    <div class="row">${btn('toggle-duck', toggleDuck ? 'Duck: tap to toggle' : 'Duck: hold', 'small', 'aria-pressed="' + toggleDuck + '"')}${coarse ? '' : btn('toggle-lock', lockAim ? 'Light gun: on' : 'Light gun: off', 'small', 'aria-pressed="' + lockAim + '"')}${btn('close', 'Got it', 'primary')}</div>`
}

function statsHTML() {
  const rows = MISSIONS.map((m, i) => {
    const st = S.missions[i]
    return `<div><span>${esc(m.title)}</span><span>${st.cleared ? (st.best ? num(st.best) : 'Cleared') : unlocked(S, i) ? '·' : 'Locked'}</span></div>`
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
      <div><span>Best arcade run</span><span>${S.arcade.best ? num(S.arcade.best) : hardOpen(S) ? '·' : 'After the finale'}</span></div>
    </div>
    <h3>Best full runs</h3>
    <div class="ledger">${rows}</div>
    ${S.ending ? `<p>Ending: <b>${S.ending === 'open' ? 'The low city drains' : 'The wall stays shut'}</b></p>` : ''}
    <div class="row">${btn('close', 'Close', 'primary')}</div>`
}

function paintNav() {
  const b = document.querySelector('nav [data-act="sound"]')
  b.innerHTML = icon(soundOn ? 'soundOn' : 'soundOff', 22)
  b.setAttribute('aria-pressed', String(soundOn))
  document.querySelector('nav [data-act="help"]').innerHTML = icon('help', 22)
  document.querySelector('nav [data-act="stats"]').innerHTML = icon('stats', 22)
  $('#to-arcade').innerHTML = icon('arcade', 22)
}

// ---------- go ----------

setSound(soundOn)
paintNav()
foot()
title()
requestAnimationFrame(frame)

// For tests: a peek at the state, and a way to play faster with a driver.
Object.defineProperties(hooks, { raid: { get: () => raid }, screen: { get: () => screen }, save: { get: () => S }, run: { get: () => run }, view: { get: () => view } })
window.__floodlight = hooks
