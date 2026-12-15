import { prettyDay } from './rng.js'

export const MARKS = {
  clean: { square: '🟩', label: 'Every painting' },
  partial: { square: '🟨', label: 'Escaped with some' },
  empty: { square: '⬜', label: 'Escaped empty-handed' },
  caught: { square: '🟥', label: 'Caught' },
}

export function shareText({ day, practice, scores, total, stolen, hung, url }) {
  return [
    'Frame Job · ' + (practice ? 'Practice' : prettyDay(day)),
    scores.map((s) => MARKS[s.mark].square).join('') + '  ' + total,
    stolen + '/' + hung + ' paintings',
    url,
  ].join('\n')
}

export async function share(text) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
