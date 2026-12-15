// Drawing a raid: the scene, the people and machines in it, cover, effects,
// rain, your own cover when you duck, and the HUD. The simulation never reads
// anything from here.
import { R, P, h3, alpha, shade, drawText, textImage, textWidth, clamp, easeOut, AW, AH } from './pixel.js'
import { KIND, screenPos, hitBox, hitTest, hostile, LOOT_MULT, TPS, SHOT_GAP, COMBO_STEP, comboMult } from './sim.js'
import { bossHp, bossMax, threatPoint } from './bosses.js'
import { paintScene } from './scenes.js'
import { spriteFor, SPRITE, drawProp, drawRide, paintCover, drawBoss } from './sprites.js'
import { BOSS_TITLES } from './story.js'

export function makeView(area, { mission = 0, areaIndex = 0, reduced = false } = {}) {
  const scene = paintScene(area)
  return {
    area,
    mission,
    areaIndex,
    scene,
    cover: paintCover(scene.cover),
    fx: [],
    shake: 0,
    banner: null,
    hurt: 0,
    flash: 0,
    hints: null, // first-time prompts: { duck, crates, scavs, key }
    comboPop: 0,
    lightning: 0,
    born: new Map(),
    t: 0,
    reduced,
    rain: makeRain(scene.rain),
  }
}

function makeRain(n) {
  const drops = []
  for (let i = 0; i < n; i++) drops.push({ x: h3(i, 1) * AW, y: h3(i, 2) * AH, v: 3 + h3(i, 3) * 2, len: 4 + Math.floor(h3(i, 4) * 5) })
  return drops
}

// ---------- events into effects ----------

const fx = (view, f) => view.fx.push({ age: 0, ...f })
function burst(view, x, y, n, colors, { speed = 1.5, life = 20, up = 0.6, size = 1, grav = 0.08 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2
    const v = speed * (0.4 + Math.random())
    fx(view, { kind: 'p', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, life: life * (0.6 + Math.random() * 0.6), color: colors[i % colors.length], size, grav })
  }
}
function popup(view, x, y, text, color, life = 50) {
  fx(view, { kind: 'text', x, y, text, color, life })
}
function banner(view, text, color = '#ffffff', life = 70, sub = '') {
  view.banner = { text, color, life, age: 0, sub }
}

export function takeEvents(view, raid, events) {
  for (const ev of events) {
    switch (ev.type) {
      case 'contact':
        banner(view, 'CONTACT!', '#ffcf6a', 60)
        break
      case 'fire':
        burst(view, ev.x, ev.y - 10, 4, ['#fff2a0', '#ffcf6a'], { speed: 0.8, life: 8, up: 0 })
        break
      case 'hurt':
        view.hurt = 30
        view.shake = 8
        fx(view, { kind: 'crack', x: 60 + Math.random() * 200, y: 40 + Math.random() * 90, life: 50, seed: ev.t })
        break
      case 'graze':
        view.shake = Math.max(view.shake, 2)
        break
      case 'block':
        burst(view, ev.x, ev.y, ev.big ? 14 : 6, ['#ffcf6a', '#ffffff', '#8a8a92'], { speed: ev.big ? 2.4 : 1.4, life: 16 })
        if (ev.big) view.shake = Math.max(view.shake, 4)
        break
      case 'hit':
        burst(view, ev.x, ev.y, 5, ['#ffffff', '#ffcf6a'], { speed: 1.2, life: 10 })
        break
      case 'ping':
        burst(view, ev.x, ev.y, 3, ['#c8e0ff', '#ffffff'], { speed: 1, life: 8 })
        popup(view, ev.x, ev.y - 6, 'ARMOR', '#9ab0c8', 26)
        break
      case 'miss':
        burst(view, ev.x, ev.y, 3, ['#8a8a92', '#5a5a62'], { speed: 0.7, life: 12, up: 0.3 })
        break
      case 'kill': {
        const k = KIND[ev.kind]
        if (ev.kind === 'rocket') {
          burst(view, ev.x, ev.y, 16, ['#ffcf6a', '#ff6a3a', '#ffffff', '#5a5a62'], { speed: 2, life: 22 })
          popup(view, ev.x, ev.y - 8, '+' + (ev.pts ?? k.pts), '#ffcf6a')
        } else {
          const tide = k.team === 'tide'
          burst(view, ev.x, ev.y, tide ? 14 : 6, tide ? ['#ffcf6a', '#ff6a3a', '#d8e2e6', '#5a5a62'] : ['#ffffff', '#ffcf6a'], { speed: tide ? 2 : 1, life: tide ? 24 : 12 })
          popup(view, ev.x, ev.y - 12, '+' + (ev.pts ?? k.pts), ev.mult > 1 ? '#ffcf6a' : '#ffffff')
        }
        break
      }
      case 'loot':
        burst(view, ev.x, ev.y, 10, ['#ffd86a', '#fff2c0', '#e8a02e'], { speed: 1.6, life: 22, up: 1 })
        popup(view, ev.x, ev.y - 10, '+$' + ev.value, '#ffd86a', 60)
        break
      case 'scav':
        popup(view, ev.x, ev.y - 14, ev.fine ? 'A PICKER! -$' + ev.fine : 'A PICKER!', '#ff6a6a', 70)
        break
      case 'empty':
        if (!view.banner || view.banner.text !== 'RELOAD!') banner(view, 'RELOAD!', '#ff6a6a', 40, 'DUCK TO RELOAD')
        break
      case 'launch':
        burst(view, ev.x, ev.y, 6, ['#c8c8c8', '#8a8a92'], { speed: 0.6, life: 20, up: 0.2, grav: -0.02 })
        break
      case 'bonus':
        if (ev.secs > 0) popup(view, AW / 2, 30, '+' + ev.secs + ' SEC', '#7ff0c4', 70)
        break
      case 'clock':
        popup(view, AW / 2, 30, ev.secs + ' SEC ON THE CLOCK', '#7ff0c4', 90)
        break
      case 'cleared':
        banner(view, 'AREA CLEAR', '#7ff0c4', 100)
        break
      case 'boss': {
        const b = raid.enemies.find((e) => e.id === ev.id)
        banner(view, ev.name, '#ff4a4a', 120, BOSS_TITLES[b?.boss] ? 'WARNING · ' + BOSS_TITLES[b.boss] : 'WARNING')
        break
      }
      case 'combo':
        view.comboPop = 40
        popup(view, AW / 2, 44, 'COMBO X' + ev.mult, '#ffcf6a', 60)
        break
      case 'comboLost':
        popup(view, AW / 2, 44, 'COMBO LOST', '#8a90a8', 40)
        break
      case 'brace':
        break
      case 'slam':
        view.shake = 10
        break
      case 'break':
        burst(view, ev.x, ev.y, 22, ['#ffcf6a', '#ff6a3a', '#ffffff', '#3a3a42'], { speed: 2.6, life: 28 })
        popup(view, ev.x, ev.y - 10, 'BROKEN', '#ffcf6a', 50)
        view.shake = Math.max(view.shake, 5)
        break
      case 'phase':
        view.shake = Math.max(view.shake, 4)
        break
      case 'bossdown':
        for (let i = 0; i < 5; i++) fx(view, { kind: 'boom', x: ev.x ?? AW / 2, y: ev.y ?? 70, delay: i * 18, life: 140, seed: i })
        view.shake = 14
        banner(view, 'TARGET DOWN', '#7ff0c4', 130, ev.name)
        break
      case 'flash':
        view.flash = 36
        break
    }
  }
}

// ---------- drawing ----------

export function draw(g, view, raid, { mouse = null, ducking = false, paused = false } = {}) {
  const t = view.t
  const sc = view.scene
  const shakeX = view.shake > 0 && !view.reduced ? Math.round((Math.random() - 0.5) * view.shake) : 0
  const shakeY = view.shake > 0 && !view.reduced ? Math.round((Math.random() - 0.5) * view.shake) : 0
  const camX = raid.camX
  g.save()
  g.translate(shakeX, shakeY)

  sceneLayers(g, view, camX)

  // People, machines and cover, back to front.
  const ground = [],
    air = []
  for (const p of raid.props) {
    const x = p.anchor === 'screen' ? p.x : p.x - camX
    if (x + p.w < -10 || x > AW + 10) continue
    ground.push({ y: p.y + p.h, z: 1, draw: () => drawProp(g, p, x, p.y, t) })
  }
  for (const e of raid.enemies) {
    const k = KIND[e.kind]
    if (!view.born.has(e.id)) view.born.set(e.id, raid.tick)
    const item = { y: e.y + e.dy, z: 0, draw: () => drawEnemy(g, view, raid, e, t) }
    if (k.how === 'fly' || k.how === 'proj' || k.how === 'boss') air.push(item)
    else ground.push(item)
  }
  ground.sort((a, b) => a.y - b.y || a.z - b.z)
  for (const d of ground) d.draw()
  for (const d of air) d.draw()

  // Brackets on whatever is about to fire.
  for (const e of raid.enemies) bracket(g, raid, e, t)

  drawEffects(g, view)
  drawRain(g, view, sc, camX)
  if (view.lightning > 0) {
    g.fillStyle = `rgba(220,230,255,${view.lightning / 30})`
    g.fillRect(-10, -10, AW + 20, AH + 20)
  }
  g.restore()

  // Your own cover.
  const ride = !!raid.area.scroll
  const c = raid.player.cover
  const rise = easeOut(c)
  const top = AH - (ride ? 14 : 0) - rise * 104
  if (top < AH) {
    g.drawImage(view.cover, 0, Math.round(top))
    if (c > 0) {
      g.fillStyle = `rgba(4,3,10,${0.35 * c})`
      g.fillRect(0, 0, AW, Math.round(top))
    }
  }
  if (view.hurt > 0) {
    g.fillStyle = `rgba(255,40,40,${(view.hurt / 30) * 0.45})`
    g.fillRect(0, 0, AW, AH)
  }
  if (view.flash > 0) {
    g.fillStyle = `rgba(255,255,255,${Math.min(1, view.flash / 20)})`
    g.fillRect(0, 0, AW, AH)
  }
  // One plate left: the edges of the screen pulse red.
  if (raid.player.plates === 1 && raid.phase === 'fight' && !view.reduced) {
    const a = 0.18 + 0.12 * Math.sin(t / 7)
    g.fillStyle = `rgba(255,40,40,${a})`
    g.fillRect(0, 0, AW, 3)
    g.fillRect(0, AH - 3, AW, 3)
    g.fillRect(0, 0, 3, AH)
    g.fillRect(AW - 3, 0, 3, AH)
  }
  if (view.hints) hints(g, view, raid, t)
  hud(g, view, raid, t)
  slamWarning(g, raid, t)
  drawBanner(g, view, raid)
  if (mouse && !paused) crosshair(g, raid, mouse, ducking, t)
}

// The scene, layer by layer, with its lights and water moving.
function sceneLayers(g, view, camX) {
  const sc = view.scene,
    t = view.t
  sc.layers.forEach((L, i) => {
    const off = camX * L.speed
    if (L.loop) {
      const x0 = -(((off % L.w) + L.w) % L.w)
      for (let x = x0; x < AW + 8; x += L.w) g.drawImage(L.c, Math.round(x), 0)
    } else g.drawImage(L.c, -Math.round(Math.min(off, L.w - AW)), 0)
    animateLayer(g, sc, i, Math.min(off, L.loop ? off : L.w - AW), L, t)
  })
  if (sc.anim) sc.anim(g, camX, t)
  if (sc.waves) waves(g, t)
}

// A scene with nobody in it, drifting slowly, behind the menus.
export function backdrop(g, view, shade = 0.45) {
  const sc = view.scene
  const t = view.t
  const camX = sc.loop ? t * 0.5 : ((sc.W - AW - 40) * (1 - Math.cos(t / 1400))) / 2
  sceneLayers(g, view, camX)
  drawRain(g, view, sc, camX)
  if (view.lightning > 0) {
    g.fillStyle = `rgba(220,230,255,${view.lightning / 30})`
    g.fillRect(0, 0, AW, AH)
  }
  g.fillStyle = `rgba(7,6,13,${shade})`
  g.fillRect(0, 0, AW, AH)
}

// Overlays a layer's lights and water.
function animateLayer(g, sc, i, off, L, t) {
  const wrap = (x) => {
    if (!L.loop) return [x - off]
    const base = x - (((off % L.w) + L.w) % L.w)
    return [base, base + L.w]
  }
  for (const l of sc.lights) {
    if (l.layer !== i) continue
    for (const x of wrap(l.x)) {
      if (x + l.w < -4 || x > AW + 4) continue
      if (l.kind === 'blink') {
        if ((t + l.seed * 7) % 80 < 40) {
          R(g, x, l.y, l.w, l.h, l.color)
          g.fillStyle = alpha(l.color, 0.25)
          g.fillRect(Math.round(x) - 1, l.y - 1, l.w + 2, l.h + 2)
        }
      } else if (l.kind === 'flicker') {
        const off2 = h3(l.seed, t >> 2) < (l.rare ? 0.01 : 0.025) || (h3(l.seed, t >> 5) < 0.04 && (t >> 1) % 2)
        if (off2) {
          g.fillStyle = 'rgba(5,4,12,0.75)'
          g.fillRect(Math.round(x), l.y, l.w, l.h)
        }
      } else if (l.kind === 'glow') {
        const a = 0.15 + 0.15 * Math.sin(t / 20 + l.seed)
        g.fillStyle = alpha(l.color, a)
        g.fillRect(Math.round(x), l.y, l.w, l.h)
      }
    }
  }
  for (const w of sc.water) {
    if (w.layer !== i) continue
    for (const x0 of wrap(w.x)) {
      if (x0 + w.w < 0 || x0 > AW) continue
      const n = Math.max(1, Math.floor((w.w * w.h) / 500))
      for (let k = 0; k < n; k++) {
        const lx = x0 + ((h3(k, w.y) * w.w + t * (0.2 + h3(k, 3) * 0.3)) % w.w)
        const ly = w.y + Math.floor(h3(k, w.x) * w.h)
        if (lx < x0 || lx > x0 + w.w - 3 || lx < -4 || lx > AW) continue
        g.fillStyle = alpha(w.hi, 0.5 + 0.4 * Math.sin(t / 9 + k))
        g.fillRect(Math.round(lx), ly, 2 + (k % 3), 1)
      }
    }
  }
}

function waves(g, t) {
  // Spray off the top of the wall in a storm.
  if ((t >> 4) % 9 === 0) for (let i = 0; i < 6; i++) P(g, (t * 3 + i * 53) % AW, 112 - ((t * 2 + i * 7) % 20), 'rgba(200,220,240,0.6)')
}

function drawEnemy(g, view, raid, e, t) {
  const k = KIND[e.kind]
  if (k.how === 'boss') return drawBoss(g, raid, e, t)
  const [sx, sy] = screenPos(raid, e)
  const s = e.s * (e.grow || 1)
  if (e.kind === 'rocket') return rocket(g, e, sx, sy, s, t)
  // On a ride: the boat or cart comes alongside first.
  if (e.ride && k.how === 'pop') {
    const age = raid.tick - view.born.get(e.id)
    const dir = e.x < AW / 2 ? -1 : 1
    let slide = age < 30 ? dir * (1 - easeOut(age / 30)) * 200 : 0
    if (e.dead) slide = dir * easeOut(Math.min(1, e.t / 40)) * 200
    drawRide(g, e.ride, sx, sy, e.s, slide)
    if (age < 30 && !e.dead) return
    if (e.dead && e.t > 6) return
  }
  const img = spriteFor(e, t >> 2)
  const w = SPRITE.SW * s,
    h = SPRITE.SH * s
  let x = sx - SPRITE.AX * s,
    y = sy - SPRITE.AY * s
  g.save()
  // Hidden behind cover: show only what's past its edge.
  if (e.clip && !e.ride) {
    const cx = e.anchor === 'screen' ? e.clip.x : e.clip.x - raid.camX
    // Rising from water: nothing shows below the surface. From behind something
    // low: nothing below the floor line (the cover hides the rest).
    if (e.clip.side === 'u') clipRect(g, -50, -50, AW + 100, 50 + (e.spec.prop === 'water' ? e.clip.y + 1 : e.y))
    else if (e.clip.side === 'r') clipRect(g, cx, -50, AW + 100, AH + 100)
    else clipRect(g, -50, -50, cx + 50, AH + 100)
  }
  if (e.dead) {
    if (e.kind === 'crate') return g.restore()
    if (k.how === 'pop' && e.kind !== 'scav') {
      if (k.team === 'tide') {
        // A sentry sinking back into the water.
        y += e.t * 0.8
        g.globalAlpha = 0.8
      } else {
        // Knocked down, then gone.
        if (e.t > 26 && (e.t >> 1) % 2) return g.restore()
        const a = Math.min(1, e.t / 8) * (Math.PI / 2) * (e.face > 0 ? -1 : 1)
        g.translate(Math.round(sx), Math.round(sy))
        g.rotate(a)
        g.drawImage(img, -SPRITE.AX * s, -SPRITE.AY * s, w, h)
        return g.restore()
      }
    } else if (e.kind === 'scav') {
      x += e.face * -e.t * 2.5
    } else {
      // Machines: smoke and sparks as they fall.
      if (t % 3 === 0) burst(view, sx, sy, 1, ['#5a5a62', '#ffcf6a'], { speed: 0.4, life: 16, up: 0.5, grav: -0.03 })
      if (e.t > 34 && (e.t >> 1) % 2) return g.restore()
    }
  }
  g.drawImage(img, Math.round(x), Math.round(y), w, h)
  g.restore()
}

function clipRect(g, x, y, w, h) {
  g.beginPath()
  g.rect(x, y, w, h)
  g.clip()
}

function rocket(g, e, x, y, s, t) {
  if (e.dead) return
  const r = Math.max(1, Math.round(2 * s))
  for (let i = 1; i < 5; i++) {
    const tx = x - (e.target[0] - e.x) * 0.02 * i,
      ty = y - (e.target[1] - e.y) * 0.02 * i + i * 0.5
    g.fillStyle = `rgba(200,200,200,${0.4 - i * 0.07})`
    g.fillRect(Math.round(tx - r), Math.round(ty - r), r * 2, r * 2)
  }
  R(g, x - r, y - r, r * 2, r * 2, '#3a3a42')
  R(g, x - r + 1, y - r + 1, Math.max(1, r * 2 - 2), Math.max(1, r * 2 - 2), (t >> 2) % 2 ? '#ff6a3a' : '#ffcf6a')
}

// A closing bracket on anything about to fire at you: yellow, then red.
function bracket(g, raid, e, t) {
  if (e.dead || e.gone) return
  let cx, cy, u, size
  if (e.state === 'aim' && KIND[e.kind].how !== 'boss') {
    const b = hitBox(raid, e)
    if (!b) return
    cx = b[0] + b[2] / 2
    cy = b[1] + b[3] / 2
    size = Math.max(b[2], b[3]) + 6
    u = e.aimT / e.aim
  } else if (e.threat && e.threat.kind === 'aim') {
    ;[cx, cy] = threatPoint(raid, e)
    size = 18
    u = e.threat.t / e.threat.len
  } else if (e.kind === 'rocket') {
    const [x, y] = screenPos(raid, e)
    cx = x
    cy = y
    size = 6 * e.grow + 4
    u = e.t / e.travel
  } else return
  if (raid.player.stun > 0 && KIND[e.kind].team !== 'boss') return
  const half = Math.round(size / 2 + (1 - u) * 22)
  const late = u > 0.72
  if (late && (t >> 2) % 2) return
  const c = late ? '#ff3b3b' : u > 0.4 ? '#ffb347' : '#ffe86a'
  const L = Math.max(3, Math.round(half / 2.5))
  const x0 = Math.round(cx - half),
    y0 = Math.round(cy - half),
    x1 = Math.round(cx + half),
    y1 = Math.round(cy + half)
  for (const [x, y, dx, dy] of [
    [x0, y0, 1, 1],
    [x1, y0, -1, 1],
    [x0, y1, 1, -1],
    [x1, y1, -1, -1],
  ]) {
    R(g, Math.min(x, x + dx * L), y, L, 1, c)
    R(g, x, Math.min(y, y + dy * L), 1, L, c)
  }
}

function slamWarning(g, raid, t) {
  for (const e of raid.enemies) {
    if (!e.threat || e.threat.kind !== 'slam') continue
    const u = e.threat.t / e.threat.len
    const inset = Math.round((1 - u) * 40)
    if (u > 0.7 && (t >> 2) % 2) continue
    const c = u > 0.7 ? '#ff3b3b' : '#ffb347'
    R(g, inset, inset, AW - inset * 2, 2, c)
    R(g, inset, AH - inset - 2, AW - inset * 2, 2, c)
    R(g, inset, inset, 2, AH - inset * 2, c)
    R(g, AW - inset - 2, inset, 2, AH - inset * 2, c)
    drawText(g, 'BRACE!', AW / 2, AH / 2 + 20, c, { center: true, size: 'big', outline: '#07060d' })
  }
}

function drawEffects(g, view) {
  for (const f of view.fx) {
    if (f.kind === 'p') {
      R(g, f.x, f.y, f.size, f.size, f.color)
    } else if (f.kind === 'text') {
      const u = f.age / f.life
      if (u > 0.75 && (f.age >> 1) % 2) continue
      drawText(g, f.text, f.x, f.y - easeOut(Math.min(1, f.age / 20)) * 10, f.color, { center: true, outline: '#07060d' })
    } else if (f.kind === 'crack') {
      // Cracks on your visor where you were hit.
      const a = 1 - f.age / f.life
      g.fillStyle = `rgba(230,240,255,${0.8 * a})`
      for (let i = 0; i < 6; i++) {
        let x = f.x,
          y = f.y
        const ang = (i / 6) * Math.PI * 2 + h3(f.seed, i) * 0.8
        for (let k = 0; k < 18; k++) {
          x += Math.cos(ang + (h3(f.seed, i, k) - 0.5) * 0.9) * 1.4
          y += Math.sin(ang + (h3(f.seed, i, k) - 0.5) * 0.9) * 1.4
          g.fillRect(Math.round(x), Math.round(y), 1, 1)
        }
      }
    } else if (f.kind === 'boom') {
      const age = f.age - f.delay
      if (age < 0 || age > 40) continue
      const x = f.x + (h3(f.seed, 1) - 0.5) * 70,
        y = f.y + (h3(f.seed, 2) - 0.5) * 50
      const r = Math.round(4 + age * 0.9)
      const c = age < 8 ? '#ffffff' : age < 18 ? '#ffcf6a' : age < 28 ? '#ff6a3a' : '#4a4a52'
      g.fillStyle = c
      for (let j = -r; j <= r; j++) {
        const half = Math.round(Math.sqrt(r * r - j * j))
        if ((j + age) % 2 === 0 || age < 18) g.fillRect(Math.round(x - half), Math.round(y + j), half * 2, 1)
      }
    }
  }
}

function drawRain(g, view, sc, camX) {
  if (!view.rain.length) {
    if (sc.drips) for (let i = 0; i < 6; i++) {
      const x = (h3(i, 7) * AW) | 0
      const y = (view.t * 2 + i * 37) % 200
      R(g, x, y, 1, 2, 'rgba(160,200,220,0.5)')
    }
    return
  }
  g.fillStyle = 'rgba(170,190,230,0.35)'
  const from = sc.rainFrom != null ? sc.rainFrom - camX : -10
  for (const d of view.rain) {
    if (d.x < from) continue
    g.fillRect(Math.round(d.x), Math.round(d.y), 1, d.len)
  }
}

// ---------- HUD ----------

const BIG2 = (g, s, x, y, color, { center = false } = {}) => {
  const img = textImage(s, color, { outline: '#07060d', size: 'big' })
  const w = img.width * 2
  g.drawImage(img, Math.round(center ? x - w / 2 : x), Math.round(y), w, img.height * 2)
}

function hud(g, view, raid, t) {
  const p = raid.player
  const gear = raid.gear
  // Plates.
  for (let i = 0; i < gear.plates; i++) {
    const x = 4 + i * 10,
      y = 4
    const full = i < p.plates
    const c = full ? (p.grace > 0 && (t >> 2) % 2 ? '#ffffff' : '#7ff0ff') : '#2a3440'
    R(g, x, y, 8, 6, '#07060d')
    R(g, x + 1, y + 1, 6, 5, c)
    R(g, x + 2, y + 6, 4, 2, c)
    R(g, x + 1, y + 1, 6, 1, full ? '#e8ffff' : '#3a4a58')
  }
  const label = view.mission + 1 + '-' + (view.areaIndex + 1) + ' ' + raid.area.name
  g.fillStyle = 'rgba(7,6,13,0.6)'
  g.fillRect(2, 14, textWidth(label) + 5, 10)
  drawText(g, label, 4, 16, '#9aa0c0', { outline: '#07060d' })
  if (raid.modeKey !== 'normal') drawText(g, raid.mode.name.toUpperCase(), 4 + textWidth(label) + 6, 16, raid.modeKey === 'hard' ? '#ff6a6a' : '#7ff0c4', { outline: '#07060d' })
  // The combo, once it's going.
  const combo = raid.stats.combo
  if (combo >= 2) {
    const m = comboMult(combo)
    const pop = view.comboPop > 0 && !view.reduced ? 1 : 0
    drawText(g, 'COMBO ' + combo, 4, 26 - pop, m > 1 ? '#ffcf6a' : '#c8cce0', { outline: '#07060d' })
    if (m > 1) drawText(g, 'X' + m, 4 + textWidth('COMBO ' + combo) + 4, 26 - pop, '#ff9a3a', { outline: '#07060d' })
    // Progress to the next step.
    const into = combo % COMBO_STEP
    if (m < 3) for (let i = 0; i < COMBO_STEP; i++) R(g, 4 + i * 4, 34, 3, 2, i < into ? '#ffcf6a' : '#2a2a3a')
  }
  // The clock.
  const secs = raid.timer / TPS
  const fighting = raid.phase === 'fight'
  const low = secs < 6 && fighting
  drawText(g, 'TIME', AW / 2, 3, fighting ? '#9aa0c0' : '#5a6070', { center: true, outline: '#07060d' })
  const whole = Math.floor(secs)
  const tenth = Math.floor((secs - whole) * 10)
  const tc = low ? ((t >> 3) % 2 ? '#ff3b3b' : '#ffffff') : fighting ? '#ffffff' : '#8a90a8'
  BIG2(g, String(whole).padStart(2, '0'), AW / 2 - 2, 10, tc, { center: true })
  drawText(g, '.' + tenth, AW / 2 + 12, 19, tc, { outline: '#07060d' })
  // Score and salvage.
  const sc = String(raid.stats.score)
  drawText(g, 'SCORE ' + sc, AW - 4 - textWidth('SCORE ' + sc), 4, '#ffffff', { outline: '#07060d' })
  const loot = '$' + raid.stats.loot
  drawText(g, loot, AW - 4 - textWidth(loot), 12, '#ffd86a', { outline: '#07060d' })
  const mult = LOOT_MULT[view.areaIndex]
  if (mult > 1) drawText(g, 'X' + mult, AW - 8 - textWidth(loot) - textWidth('X' + mult), 12, '#e8a02e', { outline: '#07060d' })
  // The boss.
  const boss = raid.enemies.find((e) => KIND[e.kind].how === 'boss' && !e.dead && e.entering === 0)
  if (boss) {
    const w = 120,
      x = AW / 2 - w / 2,
      y = 28
    drawText(g, boss.name, AW / 2, y, '#ff6a6a', { center: true, outline: '#07060d' })
    R(g, x - 1, y + 7, w + 2, 5, '#07060d')
    R(g, x, y + 8, w, 3, '#3a1010')
    R(g, x, y + 8, Math.round((w * bossHp(boss)) / bossMax(boss)), 3, '#ff4a4a')
  }
  // Ammo.
  for (let i = 0; i < gear.mag; i++) {
    const x = AW - 6 - i * 5,
      y = AH - 12
    const full = i < p.ammo
    R(g, x - 1, y - 1, 5, 10, '#07060d')
    R(g, x, y + 2, 3, 6, full ? '#d8a040' : '#2a2a30')
    R(g, x, y, 3, 2, full ? '#f0e0b0' : '#2a2a30')
  }
  if (p.ammo === 0 && fighting && (t >> 3) % 2) drawText(g, 'RELOAD', AW - 6 - textWidth('RELOAD'), AH - 20, '#ff6a6a', { outline: '#07060d' })
  if (p.cover > 0.9 && p.ammo < gear.mag) {
    const u = clamp(p.covered / gear.reload, 0, 1)
    R(g, AW - 50, AH - 22, 44, 4, '#07060d')
    R(g, AW - 49, AH - 21, Math.round(42 * u), 2, '#7ff0c4')
    drawText(g, 'RELOADING', AW - 50, AH - 30, '#7ff0c4', { outline: '#07060d' })
  }
  // Flashbangs.
  if (gear.flash) {
    const x = 6,
      y = AH - 14
    R(g, x, y + 2, 7, 8, p.flashes ? '#5a6a5a' : '#2a2a30')
    R(g, x + 2, y, 3, 2, p.flashes ? '#c8c8c8' : '#2a2a30')
    drawText(g, p.flashes ? 'F FLASH' : 'USED', x + 10, y + 3, p.flashes ? '#c8d8c8' : '#5a5a62', { outline: '#07060d' })
  }
  if (raid.phase === 'pan') drawText(g, 'MOVING', AW / 2, 36, '#9aa0c0', { center: true, outline: '#07060d' })
}

function drawBanner(g, view, raid) {
  if (raid.phase === 'intro') {
    const u = raid.phaseT / 100
    if (u < 0.92 || (raid.phaseT >> 1) % 2) {
      drawText(g, 'AREA ' + (view.areaIndex + 1), AW / 2, 66, '#ffcf6a', { center: true, outline: '#07060d' })
      BIG2(g, raid.area.name, AW / 2, 76, '#ffffff', { center: true })
      if (view.areaIndex > 0) drawText(g, 'SALVAGE X' + LOOT_MULT[view.areaIndex], AW / 2, 96, '#ffd86a', { center: true, outline: '#07060d' })
    }
    return
  }
  const b = view.banner
  if (!b) return
  const u = b.age / b.life
  if (u > 0.8 && (b.age >> 1) % 2) return
  const y = 70
  if (b.sub) drawText(g, b.sub, AW / 2, y - 10, b.color, { center: true, outline: '#07060d' })
  BIG2(g, b.text, AW / 2, y, b.color, { center: true })
}

function crosshair(g, raid, [mx, my], ducking, t) {
  const x = Math.round(mx),
    y = Math.round(my)
  const over = !ducking && hitTest(raid, x, y)
  const hot = over && (KIND[over.e.kind].how === 'boss' || hostile(over.e) || over.e.kind === 'rocket')
  const c = ducking ? 'rgba(200,200,220,0.4)' : over?.e.kind === 'scav' ? '#7ff0c4' : over?.e.kind === 'crate' ? '#ffd86a' : hot ? '#ff4a4a' : '#ffffff'
  // The sight kicks open for a moment after each shot.
  const kick = Math.max(0, raid.player.gap - (SHOT_GAP - 4))
  const gap = (hot ? 2 : 3) + kick
  for (const [dx, dy, w, h] of [
    [-gap - 4, 0, 4, 1],
    [gap + 1, 0, 4, 1],
    [0, -gap - 4, 1, 4],
    [0, gap + 1, 1, 4],
  ]) {
    R(g, x + dx - 1, y + dy - 1, w + 2, h + 2, '#07060d')
    R(g, x + dx, y + dy, w, h, c)
  }
  P(g, x, y, c)
}

// First-time prompts, until the player has the hang of it.
function hints(g, view, raid, t) {
  const h = view.hints
  if (h.duck && (t >> 3) % 2 === 0) {
    BIG2(g, 'DUCK!', AW / 2, 46, '#ff4a4a', { center: true })
    drawText(g, h.key, AW / 2, 64, '#ffffff', { center: true, outline: '#07060d' })
  }
  for (const e of raid.enemies) {
    if (e.dead || e.gone) continue
    const label = e.kind === 'crate' && h.crates ? ['SHOOT FOR', 'SALVAGE', '#ffd86a'] : e.kind === 'scav' && h.scavs && e.state !== 'wait' ? ['PICKER', "DON'T SHOOT", '#7ff0c4'] : null
    if (!label) continue
    const b = hitBox(raid, e)
    if (!b) continue
    const cx = Math.round(b[0] + b[2] / 2),
      y = Math.max(40, Math.round(b[1]) - 16)
    drawText(g, label[0], cx, y, label[2], { center: true, outline: '#07060d' })
    drawText(g, label[1], cx, y + 7, label[2], { center: true, outline: '#07060d' })
  }
}

// Ages the effects by one frame.
export function tick(view) {
  view.t++
  if (view.comboPop > 0) view.comboPop--
  if (view.shake > 0) view.shake = Math.max(0, view.shake - 0.6)
  if (view.hurt > 0) view.hurt--
  if (view.flash > 0) view.flash--
  if (view.lightning > 0) view.lightning -= 2
  else if (view.scene.lightning && !view.reduced && Math.random() < 0.004) view.lightning = 26
  if (view.banner && ++view.banner.age > view.banner.life) view.banner = null
  for (const f of view.fx) {
    f.age++
    if (f.kind === 'p') {
      f.x += f.vx
      f.y += f.vy
      f.vy += f.grav
    }
  }
  view.fx = view.fx.filter((f) => f.age < f.life)
  for (const d of view.rain) {
    d.y += d.v
    d.x -= d.v * 0.25
    if (d.y > AH) {
      d.y = -d.len
      d.x = Math.random() * (AW + 40)
    }
  }
}
