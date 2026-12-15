// Three-letter initials for the shared hi-score table, arcade style.
// The hi-score server imports this file too, so the game and the server
// always agree on what's allowed.

// A few combinations an arcade wouldn't print on its high-score screen.
const BLOCKED = new Set(
  'ASS CUM CNT COK DIC DIK DIX FAG FCK FKU FUC FUK FUQ FUX HOE JIZ KKK KNT KUM NAZ NGR NIG PIS SEX SHT SUC SUK TIT TWT VAG WTF'.split(' '),
)

// Whatever was typed, as capital letters, at most three.
export function cleanInitials(s) {
  return String(s ?? '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3)
}

export function okInitials(s) {
  return /^[A-Z]{3}$/.test(s) && !BLOCKED.has(s)
}
