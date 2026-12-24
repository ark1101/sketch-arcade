// Today's round: the hub's sheet with every daily on it, what's done and what's
// left, your days in a row, and the day's scores to share as words or a picture.
// The sums and the words are plain functions, so the tests can check them; the
// page is only touched by makeRound.
import { DAILIES, dueOn, streakOf, nextUp, msToMidnight } from './lib/today.js'
import { fmtScore, place } from './board.js'
import { specialOn } from './specials.js'
import { TICKETS_PER_FULL_DAY } from './prizes.js'
import { share } from './lib/store.js'

// ---------- the day, worked out ----------

// What a score counts, where a game's own page says more than a number.
const UNITS = { 'ant-trail': 'crumbs', lamplighter: 'glow', 'tide-moat': 'standing', downhill: '' }
export const unitOf = (id) => UNITS[id] ?? 'points'

// The picture each game uses for itself in its own share text.
export const EMOJI = {
  'frame-job': '🖼️',
  firebreak: '🔥',
  snowplow: '❄️',
  herd: '🐑',
  downhill: '⛷️',
  'ant-trail': '🐜',
  'tide-moat': '🏰',
  minnow: '🐟',
  lamplighter: '💡',
}
const MEDALS = ['', '🥇', '🥈', '🥉']
// Units worth saying in a message, where a bare number would puzzle.
const SAID = new Set(['crumbs', 'glow'])

// day: the day itself. done: doneOn(day). begun: begunOn(day). days: every day
// with a daily finished. placeOf(id): your place on today's board, or null.
export function roundOf({ day, done, begun = [], days = [], placeOf = () => null }) {
  const rows = DAILIES.filter((d) => dueOn(d, day)).map((d) => {
    const fin = d.id in done
    return {
      ...d,
      done: fin,
      begun: !fin && begun.includes(d.id),
      score: fin ? fmtScore(d.id, done[d.id]) : null,
      unit: unitOf(d.id),
      place: (fin && placeOf(d.id)) || null,
      special: specialOn(d.id, day),
    }
  })
  const count = rows.filter((r) => r.done).length
  return { day, rows, count, total: rows.length, left: rows.length - count, streak: streakOf(days, day) }
}

const longDay = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
const shortDay = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more)
export const inARow = (n) => many(n, 'day') + ' in a row'

// The day to paste to a friend: scores only, so nothing's given away.
export function dayText(r, url) {
  return [
    'Sketch Arcade · ' + shortDay(r.day),
    ...r.rows.filter((x) => x.done).map((x) => [EMOJI[x.id] || '🕹️', x.short, x.score, SAID.has(x.unit) && x.unit, MEDALS[x.place]].filter(Boolean).join(' ')),
    (r.left ? r.count + ' of ' + r.total + ' done' : 'All ' + r.total + ' done ⭐') + (r.streak.current > 1 ? ' · ' + inARow(r.streak.current) : ''),
    url,
  ].join('\n')
}

// Time left until every machine has a new puzzle, as the games say it: 8h 12m.
export function waitFor(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000))
  return (m >= 60 ? Math.floor(m / 60) + 'h ' : '') + (m % 60) + 'm'
}

// ---------- the sheet ----------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
// 9 x 9 pixel icons, as in the games.
const ICONS = {
  star: ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.##...##.', '.#.....#.'],
  flame: ['....#....', '....##...', '..#.##...', '..#####..', '.###.###.', '.##..###.', '.##...##.', '..##.##..', '...###...'],
  clock: ['..#####..', '.#.....#.', '#...#...#', '#...#...#', '#...###.#', '#.......#', '#.......#', '.#.....#.', '..#####..'],
  ticket: ['.........', '#########', '#.......#', '##.###.##', '.#.....#.', '##.###.##', '#.......#', '#########', '.........'],
  share: ['....#....', '...###...', '..#.#.#..', '....#....', '....#....', '#...#...#', '#.......#', '#.......#', '#########'],
  image: ['#########', '#.......#', '#.....#.#', '#.......#', '#..#....#', '#.###.#.#', '#########', '.........', '.........'],
  close: ['#.......#', '##.....##', '.##...##.', '..##.##..', '...###...', '..##.##..', '.##...##.', '##.....##', '#.......#'],
  go: ['..#......', '..##.....', '..###....', '..####...', '..#####..', '..####...', '..###....', '..##.....', '..#......'],
}
const icon = (name, size = 18) =>
  `<svg class="ico ${name}" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${ICONS[name]
    .flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : '')))
    .join('')}"/></svg>`
const button = (act, label, cls = '', pic = null) => `<button type="button" class="btn ${cls}" data-round="${act}">${pic ? icon(pic) : ''}${label}</button>`

// The HUD button's picture: a light for every daily in its machine's colour,
// lit once it's done.
export function lights(r) {
  const across = Math.ceil(Math.sqrt(r.rows.length))
  const w = across * 4 - 1,
    h = Math.ceil(r.rows.length / across) * 4 - 1
  return (
    `<svg aria-hidden="true" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">` +
    r.rows.map((x, i) => `<path fill="${x.done ? x.color : '#46527d'}" d="M${(i % across) * 4} ${Math.floor(i / across) * 4}h3v3h-3z"/>`).join('') +
    '</svg>'
  )
}

// look(): the day as roundOf sees it. from(): the machine in the spotlight.
// play(id): walks there and starts it. blip(): a small sound.
export function makeRound({ look, from, play, blip = () => {} }) {
  const dlg = document.createElement('dialog')
  dlg.id = 'round'
  dlg.setAttribute('aria-labelledby', 'round-title')
  document.body.append(dlg)
  const url = new URL('../', import.meta.url).href
  // Frame Job's icon was the first, so it's simply called icon.
  const iconOf = (id) => url + 'assets/' + (id === 'frame-job' ? 'icon' : id) + '.svg'
  let view = 'list'
  let timer = 0
  // Fetched ahead of time, so the sheet doesn't open with holes in it.
  setTimeout(() => DAILIES.forEach((d) => (new Image().src = iconOf(d.id))), 2000)

  // Said but not shown: the words a row leaves to its colours and stars.
  const said = (text) => `<span class="sr-only">${text}</span>`
  function row(x, next) {
    const right = x.done
      ? `<span class="round-score">${esc(x.score)}${x.unit ? ` <small>${esc(x.unit)}</small>` : ''}</span>${said(', done')}`
      : `<span class="round-go">${x.begun ? 'Carry on' : next ? 'Play next' : 'Play'}</span>`
    return `<li><button type="button" class="round-row${next ? ' next' : ''}" data-round="play" data-id="${x.id}" style="--c:${x.color}">
<img src="${iconOf(x.id)}" width="32" height="32" alt="">
<span class="round-name"><b>${esc(x.title)}</b>${said('. ')}${x.special ? `<i class="round-special">${esc(x.special.name)}</i>${said('. ')}` : ''}</span>
${x.place ? `<span class="round-place${x.place === 1 ? ' first' : ''}">${place(x.place)}${said(' on today’s board, ')}</span>` : ''}${right}${icon(x.done ? 'star' : 'go')}</button></li>`
  }

  function list() {
    const r = look()
    // The machine you're standing at, if it's still to play, or the next along.
    const next = r.rows.find((x) => x.id === from() && !x.done) || nextUp(from(), r.day)
    const bonus = !r.left
      ? `<b>All ${r.total} done!</b> ${TICKETS_PER_FULL_DAY} bonus tickets`
      : r.count
        ? `${r.left} to go for ${TICKETS_PER_FULL_DAY} bonus tickets`
        : `Finish all ${r.total} for ${TICKETS_PER_FULL_DAY} bonus tickets`
    const { current, best } = r.streak
    const run = current && !r.count
      ? `<b>Play one today</b> to make it ${inARow(current + 1)}`
      : current
      ? `${current > 1 ? '<b>' + inARow(current) + '</b>' : '<b>Day 1</b> of a new streak'}${best > current ? ' · best ' + best : current > 1 ? ' · your best yet' : ''}`
      : best
        ? `<b>Start a new streak</b> · best ${best}`
        : '<b>Play one a day</b> for a streak'
    return `<header class="round-head">
<div><h2 id="round-title" tabindex="-1">Today’s round</h2><p>${longDay(r.day)}</p></div>
<p class="round-count"${r.left ? '' : ' data-all'}><b>${r.count}</b><span aria-hidden="true">/</span><span class="sr-only"> of </span>${r.total}<span class="sr-only"> done</span></p>
<button type="button" class="icon" data-round="close" aria-label="Close" title="Close">${icon('close')}</button>
</header>
<div class="round-bar" aria-hidden="true">${r.rows.map((x) => `<i${x.done ? ` class="lit" style="--c:${x.color}"` : ''}></i>`).join('')}</div>
<ol class="round-list">${r.rows.map((x) => row(x, x.id === next?.id)).join('')}</ol>
<ul class="round-facts"><li class="gold">${icon('ticket')}<span>${bonus}</span></li><li class="hot">${icon('flame')}<span>${run}</span></li><li>${icon('clock')}<span>New puzzles in <b id="round-wait">${waitFor(msToMidnight())}</b></span></li></ul>
<p class="round-note" role="status"></p>
${r.count ? `<div class="round-row-btns">${button('share', 'Share', r.left ? '' : 'primary', 'share') + button('picture', 'Picture', '', 'image')}</div>` : ''}`
  }

  // Draws the sheet again where it stands, keeping the scroll and the focus.
  function render() {
    const was = dlg.contains(document.activeElement) ? document.activeElement.dataset : null
    const at = dlg.querySelector('.round-list')?.scrollTop
    const note = dlg.querySelector('.round-note')?.textContent
    dlg.innerHTML = `<div class="round-body">${list()}</div>`
    if (at) dlg.querySelector('.round-list').scrollTop = at
    if (note) say(note)
    if (!was) return
    const same = was.round && dlg.querySelector(`[data-round="${was.round}"]` + (was.id ? `[data-id="${was.id}"]` : ''))
    ;(same || dlg.querySelector('#round-title')).focus({ preventScroll: true })
  }
  const say = (text) => (dlg.querySelector('.round-note').textContent = text)

  function open() {
    if (dlg.open) return
    view = 'list'
    render()
    dlg.showModal()
    // Straight onto the next machine, so T and then Enter plays on.
    ;(dlg.querySelector('.round-row.next') || dlg.querySelector('#round-title')).focus()
    // Have the picture's code to hand, so it's quick, and there offline.
    if (dlg.querySelector('[data-round="picture"]')) import('./daycard.js').catch(() => {})
    clearInterval(timer)
    timer = setInterval(() => {
      const el = dlg.querySelector('#round-wait')
      if (el) el.textContent = waitFor(msToMidnight())
    }, 5000)
  }
  const close = () => dlg.close()
  dlg.addEventListener('close', () => clearInterval(timer))

  async function shareDay() {
    const text = dayText(look(), url)
    const how = await share(text)
    if (!dlg.open) return
    if (how === 'copied') say('Copied! Paste it to a friend.')
    else if (how === 'failed') {
      view = 'copy'
      dlg.innerHTML = `<div class="round-body"><h2 id="round-title" tabindex="-1">Your day</h2><p class="round-lead">Copy this:</p><textarea class="round-copy" readonly rows="${text.split('\n').length}" aria-label="Your day’s scores">${esc(text)}</textarea><div class="round-row-btns">${button('back', 'Back')}</div></div>`
      dlg.querySelector('textarea').select()
    }
  }

  let drawing = false
  async function picture() {
    if (drawing) return
    drawing = true
    say('Drawing…')
    const r = look()
    const pic = await import('./daycard.js').then((m) => m.dayPicture(r, dayText(r, url))).catch(() => null)
    drawing = false
    if (!dlg.open) return
    if (!pic) return say('Could not draw the picture.')
    view = 'picture'
    dlg.innerHTML = `<div class="round-body"><h2 id="round-title" tabindex="-1">Your day, framed</h2><div class="round-pic" tabindex="0">${pic.img}</div><div class="round-row-btns">${pic.buttons(button('back', 'Back'))}</div></div>`
    dlg.querySelector('#round-title').focus()
  }

  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) return close()
    const b = e.target.closest('[data-round]')
    if (!b) return
    switch (b.dataset.round) {
      case 'close':
        return close()
      case 'back':
        view = 'list'
        render()
        return dlg.querySelector('#round-title').focus()
      case 'share':
        return shareDay()
      case 'picture':
        return picture()
      case 'play':
        close()
        return play(b.dataset.id)
    }
  })
  dlg.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.matches('textarea')) return
    if (e.key === 't' || e.key === 'T') {
      e.preventDefault()
      e.stopPropagation() // or the floor would open it again
      return close()
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step || view !== 'list') return
    const all = [...dlg.querySelectorAll('.round-row')]
    const i = all.indexOf(document.activeElement)
    e.preventDefault()
    all[i < 0 ? (step > 0 ? 0 : all.length - 1) : Math.max(0, Math.min(all.length - 1, i + step))].focus()
    blip()
  })

  return {
    open,
    close,
    // Something it shows changed: the scores, the board or the day itself.
    refresh: () => dlg.open && view === 'list' && render(),
    get isOpen() {
      return dlg.open
    },
  }
}
