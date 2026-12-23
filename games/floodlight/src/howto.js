// How to play, in four moving pictures: the game's own people, brackets and
// cover on a 96 x 60 stage. `t` is seconds; each picture is a little loop.
import { R, P, drawText, h3, clamp } from './pixel.js'
import { spriteFor, SPRITE, drawProp } from './sprites.js'
import { corners, sight } from './render.js'

function street(g) {
  R(g, 0, 0, 96, 42, '#17122c')
  for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) R(g, 3 + i * 12, 4 + j * 12, 7, 8, h3(i, j) < 0.35 ? ['#8a7038', '#3f7484', '#8a4570'][(i + j) % 3] : '#0b0816')
  R(g, 0, 42, 96, 18, '#2c1f1c')
  for (let j = 45; j < 60; j += 5) R(g, 0, j, 96, 1, '#1d1412')
}
const who = (g, e, x, y, s = 1) => g.drawImage(spriteFor({ look: 0, face: 1, flash: 0, t: 0, state: 'idle', ...e }), Math.round(x - SPRITE.AX * s), Math.round(y - SPRITE.AY * s), SPRITE.SW * s, SPRITE.SH * s)
const cover = (g, x, y) => drawProp(g, { side: 'u', style: 'stall', w: 26, h: 13 }, x - 13, y, 0)
// One of them behind a stall: `up` is how far out they are, `u` how far the bracket has closed.
function gunman(g, x, up, u, state = 'aim', flash = 0) {
  g.save()
  g.beginPath()
  g.rect(0, 0, 96, 41)
  g.clip()
  who(g, { kind: 'raider', state, flash }, x, 60 - up * 14, 1.5)
  g.restore()
  cover(g, x, 40)
  if (u > 0) corners(g, x, 32, Math.round(12 + (1 - u) * 14), u > 0.72 ? '#ff3b3b' : u > 0.4 ? '#ffb347' : '#ffe86a')
}
const bullets = (g, n, y = 50) => {
  for (let i = 0; i < 6; i++) {
    R(g, 86 - i * 6, y - 1, 5, 9, '#07060d')
    R(g, 87 - i * 6, y, 3, 7, i < n ? '#d8a040' : '#2a2a30')
    if (i < n) R(g, 87 - i * 6, y, 3, 2, '#f0e0b0')
  }
}
const lip = (g, up) => {
  const y = 60 - Math.round(up * 30)
  R(g, 0, y, 96, 40, '#3a2a24')
  R(g, 0, y, 96, 2, '#7a5a40')
  for (let x = 6; x < 96; x += 18) R(g, x, y + 5, 3, 2, '#8a7a5a')
}
const spark = (g, x, y, k) => {
  for (let i = 0; i < 7; i++) P(g, x + Math.cos(i * 0.9) * k * 2, y + Math.sin(i * 0.9) * k * 2, i % 2 ? '#ffcf6a' : '#ffffff')
}

export const STEPS = [
  {
    short: '<b>Shoot</b> them before the bracket turns red.',
    text: '<b>Shoot</b> anyone taking aim. The bracket is how long you’ve got.',
    still: 1.2,
    draw(g, t) {
      const k = t % 2.6
      street(g)
      const shot = 1.35
      if (k < shot) gunman(g, 58, clamp(k * 5, 0, 1), k / 1.9)
      else {
        // Down behind the stall.
        gunman(g, 58, clamp(1 - (k - shot) * 2.4, 0, 1), 0, 'idle', k - shot < 0.12 ? 3 : 0)
        if (k - shot < 0.3) spark(g, 58, 30, (k - shot) * 18 + 1)
        if (k - shot < 1) drawText(g, '+100', 58, 16 - Math.min(6, (k - shot) * 16), '#ffffff', { center: true, outline: '#07060d' })
      }
      const u = clamp((k - 0.4) / 0.7, 0, 1)
      sight(g, 16 + 42 * u, 50 - 20 * u, k > 0.9 && k < shot ? '#ff4a4a' : '#ffffff', k > shot && k < shot + 0.1 ? 3 : 0)
    },
  },
  {
    short: '<b>Duck</b> when it does.',
    text: '<b>Duck</b> when it turns red. Nothing can hit you down there.',
    still: 1.45,
    draw(g, t) {
      const k = t % 2.6
      street(g)
      gunman(g, 48, 1, k < 1.6 ? 0.45 + (k / 1.6) * 0.55 : 0, k > 1.6 && k < 1.75 ? 'fired' : 'aim')
      const up = clamp((k - 1.1) * 7, 0, 1) - clamp((k - 2.2) * 6, 0, 1)
      lip(g, up)
      if (k > 1.6 && k < 1.95) spark(g, 40, 32, (k - 1.6) * 18 + 1)
      if (k > 0.9 && k < 1.5 && Math.floor(k * 10) % 2) drawText(g, 'DUCK!', 48, 4, '#ff4a4a', { center: true, size: 'big', outline: '#07060d' })
    },
  },
  {
    short: '<b>Stay down</b> a moment to reload.',
    text: '<b>Stay down</b> a moment and your gun reloads.',
    still: 1.4,
    draw(g, t) {
      const k = t % 2.6
      street(g)
      const up = clamp((k - 0.5) * 7, 0, 1) - clamp((k - 2) * 6, 0, 1)
      lip(g, Math.max(0.16, up))
      if (k > 0.7 && k < 1.25) {
        R(g, 57, 42, 34, 4, '#07060d')
        R(g, 58, 43, Math.round(((k - 0.7) / 0.55) * 32), 2, '#7ff0c4')
      }
      bullets(g, k < 0.3 ? 1 : k < 1.25 ? 0 : 6)
      if (k > 1.25 && k < 1.9) drawText(g, 'READY', 72, 40, '#7ff0c4', { center: true, outline: '#07060d' })
      else if (k < 0.5) drawText(g, 'RELOAD', 72, 40, '#ff6a6a', { center: true, outline: '#07060d' })
    },
  },
  {
    text: '<b>Crates</b> are money. <b>Pickers</b> in green aren’t your fight. Go down and you lose the bag, so get out while you’re ahead.',
    still: 0.5,
    draw(g, t) {
      const k = t % 2.4
      street(g)
      who(g, { kind: 'scav' }, 24, 56, 1.5)
      if (k < 1.1) who(g, { kind: 'crate' }, 68, 56, 1.5)
      else if (k < 1.5) for (let i = 0; i < 9; i++) R(g, 68 + Math.cos(i) * (k - 1.1) * 60, 48 + Math.sin(i * 2) * (k - 1.1) * 40 - 4, 2, 2, i % 2 ? '#ffd86a' : '#fff2c0')
      if (k > 1.1) drawText(g, '+$20', 68, 36 - Math.min(8, (k - 1.1) * 14), '#ffd86a', { center: true, outline: '#07060d' })
      if (k < 1.1) sight(g, 48 + 20 * clamp(k * 1.6, 0, 1), 44 + 4 * clamp(k * 1.6, 0, 1), '#ffd86a', 0)
      drawText(g, 'NO!', 24, 14, '#7ff0c4', { center: true, outline: '#07060d' })
    },
  },
]
