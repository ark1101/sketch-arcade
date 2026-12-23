// Drawing a raid: the scene, the people and machines in it, cover, effects,
// rain, your own cover when you duck, and the HUD. The simulation never reads
// anything from here.
import { R, P, h3, alpha, dither, drawText, textImage, textWidth, clamp, easeOut, makeCanvas, ctx2d, AW, AH } from './pixel.js'
import { KIND, screenPos, hitBox, hitTest, hostile, LOOT_MULT, TPS, SHOT_GAP, COMBO_STEP, comboMult } from './sim.js'
import { bossHp, bossMax, threatPoint, locked, partBox } from './bosses.js'
import { paintScene, animateLayer, FORE_SPEED } from './scenes.js'
import { spriteFor, SPRITE, drawProp, drawRide, paintCover, drawBoss } from './sprites.js'
import { BOSS_TITLES } from './story.js'
import { drawGun, gunAt, streak } from './gun.js'
import { beam, pool } from './light.js'
import { ring, moth } from './title.js'

export function makeView(area, { mission = 0, areaIndex = 0, reduced = false, last = false } = {}) {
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
    aim: [AW / 2, 90], // where the gun points
    muzzle: 0, // ticks of flash left
    kick: 0,
    marker: null, // the cross on the sight when a shot lands
    lostPlate: null, // the plate that just broke, as it flies off
    refill: 0, // the magazine clicking full
    barWas: null, // the boss's bar, catching up with its loss
    lift: 0, // the floodlight at the end
    last, // the last area of an arcade run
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

// With this many ticks to go, a shot's too close to do anything but duck.
export const LATE = 21

// ---------- events into effects ----------

const fx = (view, f) => view.fx.push({ age: 0, ...f })
function burst(view, x, y, n, colors, { speed = 1.5, life = 20, up = 0.6, size = 1, grav = 0.08, over = false } = {}) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2
    const v = speed * (0.4 + Math.random())
    fx(view, { kind: 'p', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, life: life * (0.6 + Math.random() * 0.6), color: colors[i % colors.length], size, grav, over })
  }
}
function popup(view, x, y, text, color, life = 50) {
  fx(view, { kind: 'text', x, y, text, color, life })
}
function banner(view, text, color = '#ffffff', life = 70, sub = '') {
  view.banner = { text, color, life, age: 0, sub }
}

// Your shot: the gun kicks, a streak goes out and a case drops.
function fired(view, x, y) {
  view.aim = [x, y]
  view.muzzle = 4
  view.kick = 5
  const at = gunAt(x, y)
  fx(view, { kind: 'streak', x: at.mx, y: at.my, to: [x, y], life: 4, color: '#fff2c0' })
  fx(view, { kind: 'p', x: at.fx + 5, y: AH - 14, vx: 1 + Math.random(), vy: -2.2 - Math.random(), life: 26, color: '#e8b84a', size: 2, grav: 0.2 })
}
const mark = (view, kill, color) => (view.marker = { age: 0, kill, color })
// Whether a shot at this height lands in the water.
const splashes = (view, x, y) => view.scene.water.some((w) => w.w > 300 && y >= w.y && y < w.y + w.h)

const SHOTS = new Set(['miss', 'hit', 'ping', 'kill', 'scav', 'loot', 'break'])

export function takeEvents(view, raid, events) {
  // One pull of the trigger can set off several of these: the first is where it went.
  const shot = events.find((ev) => SHOTS.has(ev.type))
  if (shot) fired(view, shot.x, shot.y)
  for (const ev of events) {
    switch (ev.type) {
      case 'contact':
        banner(view, 'CONTACT!', '#ffcf6a', 60)
        break
      case 'fire':
        burst(view, ev.x, ev.y - 10, 5, ['#fff2a0', '#ffcf6a'], { speed: 0.9, life: 8, up: 0 })
        if (!ev.boss) fx(view, { kind: 'flare', x: ev.x, y: ev.y - 12, life: 5 })
        fx(view, { kind: 'streak', x: ev.x, y: ev.y - 12, to: [AW / 2 + (ev.x - AW / 2) * 0.3 + (Math.random() - 0.5) * 60, AH + 20], life: 7, color: '#ff9a5a' })
        break
      case 'hurt': {
        const by = raid.enemies.find((e) => e.id === ev.id)
        const x = by ? screenPos(raid, by)[0] : AW / 2
        view.hurt = 34
        view.hurtFrom = x < 110 ? -1 : x > 210 ? 1 : 0
        view.shake = 9
        view.lostPlate = { i: ev.plates, age: 0 }
        fx(view, { kind: 'crack', x: clamp(x, 50, 270) + (Math.random() - 0.5) * 40, y: 50 + Math.random() * 70, life: 60, seed: ev.t })
        if (ev.plates > 0) popup(view, AW / 2, 52, ev.plates === 1 ? 'LAST PLATE' : ev.plates + ' PLATES LEFT', '#ff8a8a', 80)
        break
      }
      case 'graze':
        view.shake = Math.max(view.shake, 2)
        break
      case 'block':
        // Stopped by your cover: chips fly off it and the dent stays.
        burst(view, ev.x, ev.y, ev.big ? 22 : 10, ['#ffcf6a', '#ffffff', '#c8a070', '#8a8a92'], { speed: ev.big ? 2.6 : 1.7, life: 18, over: true })
        fx(view, { kind: 'dent', x: ev.x, y: ev.y, r: ev.big ? 5 : 2, life: 400, seed: ev.t })
        if (ev.big) fx(view, { kind: 'pop', x: ev.x, y: ev.y, r: 16, life: 14, seed: ev.t, over: true })
        view.shake = Math.max(view.shake, ev.big ? 6 : 2.5)
        break
      case 'hit':
        burst(view, ev.x, ev.y, 8, ['#ffffff', '#ffcf6a', '#ff9a3a'], { speed: 1.6, life: 12 })
        mark(view, false, '#ffffff')
        break
      case 'ping':
        burst(view, ev.x, ev.y, 3, ['#c8e0ff', '#ffffff'], { speed: 1, life: 8 })
        popup(view, ev.x, ev.y - 6, 'ARMOUR', '#9ab0c8', 26)
        break
      case 'miss':
        if (splashes(view, ev.x, ev.y)) {
          burst(view, ev.x, ev.y, 6, ['#d8f0ff', '#7ab8d8'], { speed: 0.7, life: 16, up: 1.3 })
          fx(view, { kind: 'ring', x: ev.x, y: ev.y, r: 12, life: 22, color: '200,232,250' })
        } else {
          burst(view, ev.x, ev.y, 6, ['#c8c8d0', '#8a8a92', '#5a5a62'], { speed: 1.1, life: 14, up: 0.4 })
          // The hole stays in the wall, and goes by with it.
          fx(view, { kind: 'hole', x: ev.x + raid.camX, y: ev.y, life: 260 })
        }
        break
      case 'kill': {
        const k = KIND[ev.kind]
        const machine = k.team === 'tide'
        const big = ev.kind === 'rocket' || ev.kind === 'hunter' || ev.kind === 'turret' || ev.kind === 'chaser'
        mark(view, true, '#ffcf6a')
        if (big || machine) {
          fx(view, { kind: 'pop', x: ev.x, y: ev.y, r: big ? 15 : 10, life: 14, seed: ev.t })
          fx(view, { kind: 'ring', x: ev.x, y: ev.y, r: big ? 24 : 15, life: 14, color: '255,226,160', round: true })
          burst(view, ev.x, ev.y, big ? 20 : 13, ['#ffcf6a', '#ff6a3a', '#ffffff', '#d8e2e6'], { speed: 2.1, life: 22 })
          burst(view, ev.x, ev.y, big ? 9 : 5, ['#3a3e46', '#5a5e68', '#22252c'], { speed: 1.7, life: 40, up: 1.2, size: 2, grav: 0.12 })
          for (let i = 0; i < (big ? 5 : 3); i++) fx(view, { kind: 'p', x: ev.x + (Math.random() - 0.5) * 8, y: ev.y, vx: (Math.random() - 0.5) * 0.4, vy: -0.3 - Math.random() * 0.4, life: 30 + Math.random() * 16, color: i % 2 ? '#4a4a54' : '#34343e', size: 3, grav: -0.01 })
          if (big) view.shake = Math.max(view.shake, 4)
        } else {
          burst(view, ev.x, ev.y, 12, ['#ffffff', '#ffcf6a', '#c86a30', '#7a4a2a'], { speed: 1.7, life: 18 })
          // The gun they drop.
          fx(view, { kind: 'p', x: ev.x, y: ev.y, vx: (Math.random() - 0.5) * 2, vy: -2.4, life: 34, color: '#7a8390', size: 3, grav: 0.14 })
        }
        popup(view, ev.x, ev.y - 12, '+' + (ev.pts ?? k.pts), ev.mult > 1 || ev.kind === 'rocket' ? '#ffcf6a' : '#ffffff')
        break
      }
      case 'loot':
        burst(view, ev.x, ev.y, 14, ['#ffd86a', '#fff2c0', '#e8a02e'], { speed: 1.7, life: 26, up: 1.2 })
        mark(view, true, '#ffd86a')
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
      case 'reload':
        view.refill = 18
        break
      case 'bonus':
        if (ev.secs > 0) popup(view, AW / 2, 30, '+' + ev.secs + ' SEC', '#7ff0c4', 70)
        break
      case 'clock':
        popup(view, AW / 2, 30, ev.secs + ' SEC ON THE CLOCK', '#7ff0c4', 90)
        break
      case 'cleared':
        view.lift = 1
        banner(view, 'AREA CLEAR', '#ffe9b0', 100)
        break
      case 'boss': {
        const b = raid.enemies.find((e) => e.id === ev.id)
        banner(view, ev.name, '#ff4a4a', 120, BOSS_TITLES[b?.boss] ? 'WARNING · ' + BOSS_TITLES[b.boss] : 'WARNING')
        break
      }
      case 'combo':
        view.comboPop = 40
        fx(view, { kind: 'text', x: AW / 2, y: 46, text: 'COMBO X' + ev.mult, color: '#ffcf6a', life: 60, big: true })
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
        burst(view, ev.x, ev.y, 26, ['#ffcf6a', '#ff6a3a', '#ffffff', '#3a3a42'], { speed: 2.8, life: 30 })
        burst(view, ev.x, ev.y, 10, ['#5a5e68', '#8a8e98', '#2a2e34'], { speed: 2, life: 46, up: 1.4, size: 3, grav: 0.13 })
        fx(view, { kind: 'pop', x: ev.x, y: ev.y, r: 20, life: 18, seed: ev.t })
        fx(view, { kind: 'ring', x: ev.x, y: ev.y, r: 36, life: 18, color: '255,226,160', round: true })
        mark(view, true, '#ffcf6a')
        popup(view, ev.x, ev.y - 10, 'BROKEN', '#ffcf6a', 50)
        view.shake = Math.max(view.shake, 7)
        break
      case 'phase':
        view.shake = Math.max(view.shake, 4)
        break
      case 'bossdown':
        for (let i = 0; i < 8; i++) fx(view, { kind: 'boom', x: bossX(raid, ev)[0], y: bossX(raid, ev)[1], delay: i * 14, life: 140, seed: i })
        view.shake = 14
        banner(view, 'TARGET DOWN', '#7ff0c4', 130, ev.name)
        break
      case 'flash':
        view.flash = 36
        break
    }
  }
}

const bossX = (raid, ev) => {
  const e = raid.enemies.find((b) => b.id === ev.id)
  return e ? screenPos(raid, e) : [AW / 2, 70]
}

// ---------- drawing ----------

// `touch` is a finger rather than a mouse; `small` leaves out the words a phone
// held upright shows beside the picture instead.
export function draw(g, view, raid, { mouse = null, ducking = false, paused = false, touch = false, small = false } = {}) {
  const t = view.t
  const sc = view.scene
  const jolt = () => (view.shake > 0 && !view.reduced ? Math.round((Math.random() - 0.5) * view.shake) : 0)
  const camX = raid.camX
  g.save()
  g.translate(jolt(), jolt())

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

  if (sc.fore && !view.reduced) for (const at of sc.fore.at) {
    const x = Math.round(at - FORE_SPEED * camX - sc.fore.c.width / 2)
    if (x > -sc.fore.c.width - 8 && x < AW + 8) g.drawImage(sc.fore.c, x, 0)
  }
  drawEffects(g, view, camX, false)
  drawRain(g, view, sc, camX)
  if (view.lift) pickUp(g, view, t)
  if (view.lightning > 0) {
    g.fillStyle = `rgba(220,230,255,${view.lightning / 30})`
    g.fillRect(-10, -10, AW + 20, AH + 20)
  }

  yourCover(g, view, raid)
  // Over your cover, so you can see from behind it when it's safe to stand.
  if (!paused && !raid.result) for (const e of raid.enemies) {
    healthBars(g, raid, e)
    bracket(g, raid, e, t)
  }
  drawEffects(g, view, camX, true)
  if (!raid.result) {
    const at = gunAt(view.aim[0], view.aim[1], { cover: Math.max(raid.player.cover, view.lift ? Math.min(1, view.lift / 20) : 0), kick: view.kick })
    drawGun(g, at, view.muzzle)
  }
  g.restore()

  if (view.hurt > 0) redEdge(g, Math.min(3, Math.ceil(view.hurt / 9)), view.hurtFrom)
  // One plate left: the edges of the screen stay red.
  else if (raid.player.plates === 1 && raid.phase === 'fight') redEdge(g, !view.reduced && (t >> 4) % 2 ? 2 : 1, 0)
  if (view.flash > 0) {
    g.fillStyle = `rgba(255,255,255,${Math.min(1, view.flash / 20)})`
    g.fillRect(0, 0, AW, AH)
  }
  if (view.hints) hints(g, view, raid, t)
  hud(g, view, raid, t, small, touch)
  slamWarning(g, raid, t)
  drawBanner(g, view, raid)
  if (mouse && !paused) touch ? tapMark(g, view, mouse) : crosshair(g, raid, mouse, ducking, t)
  if (view.marker) hitMark(g, view)
}

// Whatever you're hiding behind comes up over the bottom of the screen.
function yourCover(g, view, raid) {
  const c = raid.player.cover
  const top = Math.round(AH - (raid.area.scroll ? 14 : 0) - easeOut(c) * 104)
  if (top >= AH) return
  if (c > 0) {
    g.fillStyle = `rgba(4,3,10,${0.35 * c})`
    g.fillRect(-10, -10, AW + 20, top + 10)
  }
  g.drawImage(view.cover, 0, top)
  for (const f of view.fx) {
    if (f.kind !== 'dent') continue
    const y = top + f.y - 76
    if (y < top + 6) continue
    R(g, f.x - f.r, y - f.r, f.r * 2, f.r * 2, '#0a0810')
    R(g, f.x - f.r, y + f.r - 1, f.r * 2, 1, '#c8a070')
    for (let i = 0; i < 4; i++) R(g, f.x + (h3(f.seed, i) - 0.5) * f.r * 7, y + (h3(f.seed, i, 2) - 0.5) * f.r * 5, 2, 1, '#0a0810')
  }
  if (c < 0.9 || raid.phase === 'cleared') return
  // The magazine, big enough to read while you wait on it.
  const { ammo, covered } = raid.player
  const { mag, reload } = raid.gear
  const full = ammo >= mag
  const w = mag * 9 - 2
  const x0 = Math.round(AW / 2 - w / 2)
  drawText(g, full ? 'LOADED' : 'RELOADING', AW / 2, 112, full ? '#7ff0c4' : '#ffcf6a', { center: true, outline: '#07060d' })
  const loaded = full ? mag : Math.floor(clamp(covered / reload, 0, 1) * mag)
  for (let i = 0; i < mag; i++) shell(g, x0 + i * 9, 122, full || i < loaded, 2)
}

// The Moth over the finished area, with its light on you.
function pickUp(g, view, t) {
  const u = view.reduced ? 1 : easeOut(Math.min(1, view.lift / 46))
  const y = Math.round(-26 + u * 30)
  const lit = view.reduced || view.lift > 14
  if (lit) {
    const w = 34 + Math.round((view.reduced ? 1 : Math.min(1, (view.lift - 14) / 24)) * 5) * 8
    const b = beam(AH, 7, w, '#ffe9b0', 0.85)
    g.drawImage(b, Math.round(AW / 2 - b.width / 2), y + 18)
    const p = pool(w, 18, '#ffe9b0', 0.9)
    g.drawImage(p, Math.round(AW / 2 - p.width / 2), AH - 32)
  }
  moth(g, AW / 2, y, t)
}

// Red closing in from the edges, heavier on the side the shot came from.
const edges = new Map()
function redEdge(g, level, from = 0) {
  const key = level + '|' + from
  let c = edges.get(key)
  if (!c) {
    c = makeCanvas(AW, AH)
    const e = ctx2d(c)
    const reach = 8 + level * 10
    for (let y = 0; y < AH; y++)
      for (let x = 0; x < AW; x++) {
        const l = from < 0 ? 1.7 : from > 0 ? 0.5 : 1
        const r = from > 0 ? 1.7 : from < 0 ? 0.5 : 1
        const d = Math.min(x / l, (AW - 1 - x) / r, y * 1.4, (AH - 1 - y) * 1.4)
        const v = 1 - d / reach
        if (v > dither(x, y)) R(e, x, y, 1, 1, v > 0.8 ? 'rgba(236,44,52,0.72)' : 'rgba(200,24,40,0.6)')
      }
    edges.set(key, c)
  }
  g.drawImage(c, 0, 0)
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

// A corner of a scene, for a postcard.
export function snapshot(g, view, cam, x, y) {
  g.save()
  g.translate(-Math.round(x), -Math.round(y))
  sceneLayers(g, { ...view, t: 90 }, cam)
  g.restore()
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
  const img = outlined(spriteFor(e, t >> 2))
  if (k.how === 'pop' && !e.ride && !e.dead && e.spec.prop !== 'water') shadow(g, sx, Math.round(e.y), 7 * s)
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

// A dark line round a sprite, so it stands clear of whatever's behind it.
const lined = new WeakMap()
function outlined(img) {
  let c = lined.get(img)
  if (c) return c
  c = makeCanvas(img.width, img.height)
  const g = ctx2d(c)
  for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.drawImage(img, x, y)
  g.globalCompositeOperation = 'source-in'
  g.fillStyle = '#07060d'
  g.fillRect(0, 0, c.width, c.height)
  g.globalCompositeOperation = 'source-over'
  g.drawImage(img, 0, 0)
  lined.set(img, c)
  return c
}
function shadow(g, x, y, r) {
  for (let j = -1; j <= 1; j++) {
    const half = Math.round(r - Math.abs(j) * 2)
    R(g, x - half, y + j, half * 2, 1, 'rgba(4,3,10,0.45)')
  }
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
  let cx, cy, u, size, left
  if (e.state === 'aim' && KIND[e.kind].how !== 'boss') {
    const b = hitBox(raid, e)
    if (!b) return
    cx = b[0] + b[2] / 2
    cy = b[1] + b[3] / 2
    size = Math.max(b[2], b[3]) + 6
    u = e.aimT / e.aim
    left = e.aim - e.aimT
  } else if (e.threat && e.threat.kind === 'aim') {
    ;[cx, cy] = threatPoint(raid, e)
    size = 18
    u = e.threat.t / e.threat.len
    left = e.threat.len - e.threat.t
  } else if (e.kind === 'rocket') {
    const [x, y] = screenPos(raid, e)
    cx = x
    cy = y
    size = 6 * e.grow + 4
    u = e.t / e.travel
    left = e.travel - e.t
  } else return
  if (raid.player.stun > 0 && KIND[e.kind].team !== 'boss') return
  const half = Math.round(size / 2 + (1 - u) * 22)
  const late = left <= LATE
  // It never blinks off: a red bracket is the one thing you mustn't lose.
  const c = late ? ((t >> 2) % 2 ? '#ffffff' : '#ff3b3b') : u > 0.4 ? '#ffb347' : '#ffe86a'
  corners(g, cx, cy, half + 1, '#07060d')
  corners(g, cx, cy, half, c)
  if (late) corners(g, cx, cy, half - 1, c)
}

// What's left of anything that takes more than one shot: a white bar under it,
// which on a boss also says which parts can be hurt just now.
function healthBars(g, raid, e) {
  if (e.dead || e.gone) return
  if (KIND[e.kind].how === 'boss') {
    if (e.entering > 0) return
    for (const p of e.parts) {
      if (p.dead || locked(e, p)) continue
      const [x, y, w, h] = partBox(raid, e, p)
      const bw = Math.round(clamp(w, 10, 26))
      bar(g, Math.round(x + w / 2 - bw / 2), Math.round(clamp(y + h + 2, 44, AH - 24)), bw, p.hp / p.max)
    }
  } else if (KIND[e.kind].hp > 1) {
    const b = hitBox(raid, e)
    if (!b) return
    const n = KIND[e.kind].hp
    const x = Math.round(b[0] + b[2] / 2 - (n * 5 - 1) / 2)
    const y = Math.round(b[1] - 5)
    R(g, x - 1, y - 1, n * 5 + 1, 4, '#07060d')
    for (let i = 0; i < n; i++) R(g, x + i * 5, y, 4, 2, i < e.hp ? '#ffffff' : '#4a2030')
  }
}
function bar(g, x, y, w, u) {
  R(g, x - 1, y - 1, w + 2, 4, '#07060d')
  R(g, x, y, w, 2, '#4a2030')
  R(g, x, y, Math.max(1, Math.round(w * u)), 2, '#ffffff')
}

// Four corners round a point.
export function corners(g, cx, cy, half, c) {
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

const ABOVE = new Set(['text', 'crack'])
// `over` picks out what's nearer than your cover: words, cracks and flying chips.
function drawEffects(g, view, camX, over) {
  for (const f of view.fx) {
    if (over !== (f.over || ABOVE.has(f.kind))) continue
    if (f.kind === 'p') {
      R(g, f.x, f.y, f.size, f.size, f.color)
    } else if (f.kind === 'streak') {
      streak(g, f.x, f.y, f.to[0], f.to[1], f.age / f.life, f.color)
    } else if (f.kind === 'flare') {
      const s = 7 - f.age
      R(g, f.x - s, f.y - 1, s * 2, 2, '#ffcf6a')
      R(g, f.x - 1, f.y - s, 2, s * 2, '#ffcf6a')
      R(g, f.x - 2, f.y - 2, 4, 4, '#ffffff')
    } else if (f.kind === 'ring') {
      const u = f.age / f.life
      const r = 2 + f.r * easeOut(u)
      ring(g, f.x, f.y, r, f.round ? r * 0.8 : r * 0.3, `rgba(${f.color},${0.8 * (1 - u)})`)
    } else if (f.kind === 'hole') {
      const x = f.x - camX
      if (f.age > f.life - 40 && f.age % 4 < 2) continue
      R(g, x - 1, f.y - 1, 2, 2, '#07060d')
      R(g, x - 1, f.y + 1, 2, 1, 'rgba(200,200,210,0.5)')
    } else if (f.kind === 'pop') {
      blast(g, f)
    } else if (f.kind === 'text') {
      const u = f.age / f.life
      if (u > 0.75 && (f.age >> 1) % 2) continue
      if (f.big) BIG2(g, f.text, f.x, f.y - (view.reduced ? 0 : easeOut(Math.min(1, f.age / 12)) * 6), f.color, { center: true })
      else drawText(g, f.text, f.x, f.y - easeOut(Math.min(1, f.age / 20)) * 10, f.color, { center: true, outline: '#07060d' })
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

// A small explosion: white, then gold, then red, then a ragged ring of smoke.
function blast(g, f) {
  const u = f.age / f.life
  const r = Math.round(f.r * (0.45 + easeOut(u) * 0.55))
  const c = u < 0.2 ? '#ffffff' : u < 0.45 ? '#ffe9a0' : u < 0.7 ? '#ff9a3a' : '#7a3a34'
  const inner = u > 0.35 ? r * (u - 0.35) * 1.5 : 0
  g.fillStyle = c
  for (let j = -r; j <= r; j++)
    for (let i = -r; i <= r; i++) {
      const d = Math.hypot(i, j) + (h3(f.seed, i >> 1, j >> 1) - 0.5) * r * 0.45
      if (d <= r * 0.9 && d >= inner && (u < 0.6 || dither(i + 64, j + 64) > (u - 0.6) * 2.4)) g.fillRect(Math.round(f.x) + i, Math.round(f.y) + j, 1, 1)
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
  const from = sc.rainFrom != null ? sc.rainFrom - camX : -10
  // Splashes where it lands, each in a new place every few ticks.
  const splash = view.rain.length >> 2
  for (let i = 0; i < splash; i++) {
    const k = view.t + i * 5
    const n = Math.floor(k / 14),
      age = k % 14
    const x = Math.round(((h3(i, n) * (AW + 40) - camX) % AW + AW) % AW),
      y = 108 + Math.floor(h3(n, i) ** 0.7 * 68)
    if (age > 6 || x < from) continue
    g.fillStyle = age < 3 ? 'rgba(200,215,245,0.6)' : 'rgba(170,190,230,0.3)'
    if (age < 3) g.fillRect(x, y - 1 - age, 1, 1)
    g.fillRect(x - 1 - (age >> 1), y, 1, 1)
    g.fillRect(x + 1 + (age >> 1), y, 1, 1)
  }
  view.rain.forEach((d, i) => {
    if (d.x < from) return
    // One in five is close to you: longer and brighter.
    const near = i % 5 === 0
    g.fillStyle = near ? 'rgba(200,215,245,0.5)' : 'rgba(170,190,230,0.3)'
    g.fillRect(Math.round(d.x), Math.round(d.y), 1, near ? d.len + 4 : d.len)
  })
}

// ---------- HUD ----------

const BIG2 = (g, s, x, y, color, { center = false } = {}) => {
  const img = textImage(s, color, { outline: '#07060d', size: 'big' })
  const w = img.width * 2
  g.drawImage(img, Math.round(center ? x - w / 2 : x), Math.round(y), w, img.height * 2)
}

// A round in the magazine, or the gap where one was.
function shell(g, x, y, full, k = 1) {
  const w = k * 3
  R(g, x - 1, y - 1, w + 2, k * 8 + 2, '#07060d')
  R(g, x, y + k * 2, w, k * 6, full ? '#d8a040' : '#2a2a30')
  R(g, x, y, w, k * 2, full ? '#f0e0b0' : '#2a2a30')
  if (full) R(g, x, y + k * 2, k, k * 6, '#f0c86a')
}

const OUT = { outline: '#07060d' }
function hud(g, view, raid, t, small, touch) {
  const p = raid.player
  const gear = raid.gear
  const fighting = raid.phase === 'fight'
  // Plates.
  for (let i = 0; i < gear.plates; i++) {
    const x = 4 + i * 12,
      y = 4
    const full = i < p.plates
    const c = full ? (p.grace > 0 && (t >> 2) % 2 ? '#ffffff' : '#7ff0ff') : '#2a3440'
    R(g, x, y, 10, 8, '#07060d')
    R(g, x + 1, y + 1, 8, 6, c)
    R(g, x + 2, y + 7, 6, 2, c)
    R(g, x + 1, y + 1, 8, 1, full ? '#e8ffff' : '#3a4a58')
    if (full) R(g, x + 7, y + 2, 2, 5, '#3a9ab8')
  }
  // The one that just went, in pieces.
  const lost = view.lostPlate
  if (lost && !view.reduced) {
    const u = lost.age
    for (const [dx, dy, vx, vy] of [[0, 0, -0.5, 0.2], [5, 0, 0.7, 0], [0, 4, -0.3, 0.7], [5, 4, 0.5, 0.9]]) R(g, 5 + lost.i * 12 + dx + vx * u, 5 + dy + vy * u + u * u * 0.03, 4, 3, u < 5 ? '#ffffff' : '#7ff0ff')
  }
  if (!small) {
    const label = view.mission + 1 + '-' + (view.areaIndex + 1) + ' ' + raid.area.name
    const beats = raid.area.beats.length
    g.fillStyle = 'rgba(7,6,13,0.6)'
    g.fillRect(2, 15, textWidth(label) + 5, 14)
    drawText(g, label, 4, 17, '#aab0cc', OUT)
    // How far through the area you are, a pip a fight.
    for (let i = 0; i < beats; i++) R(g, 4 + i * 8, 25, 6, 2, raid.phase === 'cleared' || i < raid.beat ? '#ffcf6a' : i === raid.beat ? ((t >> 4) % 2 || view.reduced ? '#ffffff' : '#8a90a8') : '#3a3f58')
    if (raid.modeKey !== 'normal') drawText(g, raid.mode.name.toUpperCase(), 4 + textWidth(label) + 6, 17, raid.modeKey === 'hard' ? '#ff6a6a' : '#7ff0c4', OUT)
    // Score and salvage.
    const sc = 'SCORE ' + raid.stats.score
    drawText(g, sc, AW - 4 - textWidth(sc), 4, '#ffffff', OUT)
    const loot = '$' + raid.stats.loot
    drawText(g, loot, AW - 4 - textWidth(loot), 12, '#ffd86a', OUT)
    const mult = LOOT_MULT[view.areaIndex]
    if (mult > 1) drawText(g, 'X' + mult, AW - 8 - textWidth(loot) - textWidth('X' + mult), 12, '#e8a02e', OUT)
  }
  // The combo, once it's going.
  const combo = raid.stats.combo
  if (combo >= 2) {
    const m = comboMult(combo)
    const y = (small ? 16 : 32) - (view.comboPop > 0 && !view.reduced ? 1 : 0)
    drawText(g, 'COMBO ' + combo, 4, y, m > 1 ? '#ffcf6a' : '#c8cce0', OUT)
    if (m > 1) drawText(g, 'X' + m, 4 + textWidth('COMBO ' + combo) + 4, y, '#ff9a3a', OUT)
    // Progress to the next step.
    const into = combo % COMBO_STEP
    if (m < 3) for (let i = 0; i < COMBO_STEP; i++) R(g, 4 + i * 5, (small ? 24 : 40), 4, 2, i < into ? '#ffcf6a' : '#3a3f58')
  }
  // The clock, until the Moth comes down where it was.
  if (raid.phase === 'cleared') return
  const secs = raid.timer / TPS
  const low = secs < 6 && fighting
  if (!small) drawText(g, 'TIME', AW / 2, 3, fighting ? '#9aa0c0' : '#5a6070', { center: true, ...OUT })
  const whole = Math.floor(secs)
  const tenth = Math.floor((secs - whole) * 10)
  const tc = low ? ((t >> 3) % 2 ? '#ff3b3b' : '#ffffff') : fighting ? '#ffffff' : '#8a90a8'
  const ty = small ? 4 : 10
  BIG2(g, String(whole).padStart(2, '0'), AW / 2 - 2, ty, tc, { center: true })
  if (!small) drawText(g, '.' + tenth, AW / 2 + 12, ty + 9, tc, OUT)
  bossBar(g, view, raid, small)
  // Ammo.
  for (let i = 0; i < gear.mag; i++) shell(g, AW - 7 - i * 6, AH - 13 - (view.refill > 10 && i % 2 === 0 ? 1 : 0), i < p.ammo || (view.refill > 12))
  if (p.ammo === 0 && fighting && p.cover < 0.5) {
    const on = (t >> 3) % 2 || view.reduced
    if (small) BIG2(g, 'RELOAD', AW - 44, AH - 32, on ? '#ff6a6a' : '#ffffff', { center: true })
    else drawText(g, 'RELOAD', AW - 6 - textWidth('RELOAD'), AH - 22, on ? '#ff6a6a' : '#ffffff', OUT)
  }
  // Flashbangs.
  if (gear.flash && !touch) {
    const x = 6,
      y = AH - 14
    R(g, x, y + 2, 7, 8, p.flashes ? '#5a6a5a' : '#2a2a30')
    R(g, x + 2, y, 3, 2, p.flashes ? '#c8c8c8' : '#2a2a30')
    drawText(g, p.flashes ? 'F FLASH' : 'USED', x + 10, y + 3, p.flashes ? '#c8d8c8' : '#5a5a62', OUT)
  }
  if (raid.phase === 'pan') drawText(g, 'MOVING UP', AW / 2, small ? 26 : 32, '#ffcf6a', { center: true, ...OUT })
}

// The boss: its name, a bar that shows what you've just taken off it, and a
// notch for each part still to break.
function bossBar(g, view, raid, small) {
  const boss = raid.enemies.find((e) => KIND[e.kind].how === 'boss' && !e.dead && e.entering === 0)
  // Its name's already across the screen while it arrives.
  if (!boss || view.banner?.text === boss.name) return
  const w = 128,
    x = AW / 2 - w / 2,
    y = small ? 24 : 30
  const now = (w * bossHp(boss)) / bossMax(boss)
  view.barWas = Math.max(now, (view.barWas ?? w) - 0.6)
  drawText(g, boss.name, AW / 2, y, '#ff8a8a', { center: true, ...OUT })
  R(g, x - 1, y + 8, w + 2, 6, '#07060d')
  R(g, x, y + 9, w, 4, '#3a1010')
  R(g, x, y + 9, Math.round(view.barWas), 4, '#ffe0a0')
  R(g, x, y + 9, Math.round(now), 4, '#ff4a4a')
  R(g, x, y + 9, Math.round(now), 1, '#ff9a8a')
}

function drawBanner(g, view, raid) {
  if (raid.phase === 'intro') {
    const u = raid.phaseT / 100
    if (u < 0.92 || (raid.phaseT >> 1) % 2) {
      drawText(g, view.last ? 'LAST AREA' : 'AREA ' + (view.areaIndex + 1), AW / 2, 66, '#ffcf6a', { center: true, outline: '#07060d' })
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
  sight(g, x, y, c, (hot ? -1 : 0) + Math.max(0, raid.player.gap - (SHOT_GAP - 4)))
}
// Where a finger last tapped.
function tapMark(g, view, [x, y]) {
  corners(g, x, y, 5 + view.kick, '#ffffff')
}
// A cross on the shot that landed; gold when it was enough.
function hitMark(g, view) {
  const { age, color, kill } = view.marker
  const [x, y] = view.aim.map(Math.round)
  const from = 4 + (kill ? Math.min(3, age >> 1) : 0)
  for (let i = from; i < from + (kill ? 4 : 3); i++) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    R(g, x + a * i - 1, y + b * i - 1, 3, 3, 'rgba(7,6,13,0.55)')
  }
  for (let i = from; i < from + (kill ? 4 : 3); i++) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P(g, x + a * i, y + b * i, color)
}

export function sight(g, x, y, c, kick = 0) {
  x = Math.round(x)
  y = Math.round(y)
  const gap = 3 + kick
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
  if (view.muzzle > 0) view.muzzle--
  if (view.kick > 0) view.kick--
  if (view.refill > 0) view.refill--
  if (view.lift) view.lift++
  if (view.marker && ++view.marker.age > 12) view.marker = null
  if (view.lostPlate && ++view.lostPlate.age > 26) view.lostPlate = null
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
  view.rain.forEach((d, i) => {
    const v = i % 5 ? d.v : d.v * 1.5
    d.y += v
    d.x -= v * 0.25
    if (d.y > AH) {
      d.y = -d.len
      d.x = Math.random() * (AW + 40)
    }
  })
}
