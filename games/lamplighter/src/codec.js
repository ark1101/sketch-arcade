// Share codes: a version digit, then the night's moves, one letter a turn
// (n, e, s, w, or z to wait). 37 characters for a whole night.
import { validLog } from './night.js'

export const encodeLog = (log) => '1' + log
export function decodeLog(code) {
  if (typeof code !== 'string' || code[0] !== '1') return null
  const log = code.slice(1)
  return validLog(log) ? log : null
}
