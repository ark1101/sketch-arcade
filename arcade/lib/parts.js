// Two parts every game's sheets and results share: the way on to the next
// machine, and a how-to-play you can take in at a glance. Their looks are in
// parts.css. The text that makes them is plain, so the tests need no browser.
import { nextUp, goTo, doneOn, dueOn, DAILIES } from './today.js'

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// ---------- on to the next machine ----------

// The button for a day's results: the next daily not yet played, in its
// cabinet's colour. Once they're all done, the way back to Today's round.
// Nothing at all for a day that's gone: only today's has a round to finish.
export function nextMachine(id, day, { today = day, store } = {}) {
  if (day !== today) return ''
  const next = nextUp(id, day, store)
  if (next) {
    const { of, done } = roundOn(day, store)
    return `<button type="button" class="btn next-up" data-next="${next.id}"><i style="--c:${next.color}" aria-hidden="true"></i><span>Next: <b>${esc(next.title)}</b><small>${done} of ${of} played today</small></span></button>`
  }
  return `<button type="button" class="btn next-up" data-next="round"><i style="--c:#ffd36b" aria-hidden="true"></i><span><b>That’s the lot!</b><small>See today’s round</small></span></button>`
}

export function roundOn(day, store) {
  const done = doneOn(day, store)
  const due = DAILIES.filter((d) => dueOn(d, day))
  return { of: due.length, done: due.filter((d) => d.id in done).length }
}

// Listens for the button wherever it's drawn. Call it once, when the page loads.
export function listenForNext(root = document) {
  root.addEventListener('click', (e) => {
    const to = e.target.closest?.('[data-next]')?.dataset.next
    if (to === 'round') location.href = new URL('../../#today', import.meta.url).href
    else if (to) goTo(to)
  })
}

// ---------- how to play ----------

export const STEP_W = 96
export const STEP_H = 60

// The sheet's words: a few steps, each a moving picture and one short line, then
// the full rules folded away under them. `steps` is [{ text, draw, still }], where
// `text` and `rules` are HTML and `draw(g, t)` paints a STEP_W x STEP_H picture t
// seconds in. `still` is the moment to show to someone who'd rather nothing moved.
export function howTo(steps, rules, { title = 'How to play', more = 'All the rules' } = {}) {
  return `<h2 id="sheet-title" tabindex="-1" autofocus>${title}</h2>
<ol class="how">${steps.map((s, i) => `<li><canvas data-step="${i}" width="${STEP_W}" height="${STEP_H}" aria-hidden="true"></canvas><p>${s.text}</p></li>`).join('')}</ol>
<details class="how-more"><summary>${more}</summary>${rules}</details>`
}

// Keeps the pictures moving for as long as they're on screen. Call it once the
// words are on the page. Twelve frames a second: they're little loops, not films.
export function playSteps(root, steps, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const pictures = [...root.querySelectorAll('canvas[data-step]')].map((c) => ({ c, g: c.getContext('2d'), step: steps[c.dataset.step] }))
  const paint = (t) => {
    for (const { g, step } of pictures) {
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, STEP_W, STEP_H)
      g.save()
      step.draw(g, reduced ? (step.still ?? 0) : t)
      g.restore()
    }
  }
  paint(0)
  if (reduced) return
  const from = performance.now()
  const timer = setInterval(() => {
    // Gone from the page, or its sheet closed: stop for good.
    if (!pictures.some(({ c }) => c.isConnected && c.closest('dialog')?.open !== false)) return clearInterval(timer)
    if (!document.hidden) paint((performance.now() - from) / 1000)
  }, 1000 / 12)
}
