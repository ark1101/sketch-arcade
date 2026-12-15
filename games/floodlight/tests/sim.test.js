import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newRaid, step, replay, loadout, KIND, TPS, recorder, hitTest, hitBox, MODES, comboMult, starsFor, COMBO_STEP } from '../src/sim.js'
import { BOSS_DEFS, BOSSES } from '../src/bosses.js'
import { MISSIONS_AREAS, AREAS } from '../src/levels.js'
import { MISSIONS, CAST, ENDINGS } from '../src/story.js'
import { UPGRADES } from '../src/store.js'
import { playArea, HUMAN, STEADY } from './bot.js'

const all = MISSIONS_AREAS.flat()

test('five missions of three areas, each ending in a boss', () => {
  assert.equal(MISSIONS_AREAS.length, 5)
  for (const areas of MISSIONS_AREAS) {
    assert.equal(areas.length, 3)
    const last = areas[2].beats.at(-1)
    assert.equal(last.waves[0][0].kind, 'boss')
    assert.ok(last.clock > 0, areas[2].id + ' boss has its own clock')
  }
  assert.equal(new Set(all.map((a) => a.id)).size, 15)
  assert.equal(new Set(all.map((a) => a.scene)).size, 15)
  assert.equal(new Set(MISSIONS_AREAS.map((m) => m[2].beats.at(-1).waves[0][0].boss)).size, 5)
})

test('level data only uses things the engine knows', () => {
  for (const a of all) {
    assert.ok(a.time > 0 && a.beats.length >= 3, a.id)
    assert.equal(a.bonus.length, a.beats.length, a.id + ' bonus per beat')
    for (const b of a.beats)
      for (const w of b.waves) {
        assert.ok(w.length > 0, a.id + ' empty wave')
        assert.ok(w.some((s) => !KIND[s.kind].neutral), a.id + ' every wave has someone to fight')
        for (const s of w) {
          assert.ok(KIND[s.kind], a.id + ' kind ' + s.kind)
          if (s.kind === 'boss') assert.ok(BOSS_DEFS[s.boss], s.boss)
          assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.at), a.id)
          if (!a.scroll && s.kind !== 'boss') assert.ok(s.x >= (b.cam ?? 0) && s.x <= (b.cam ?? 0) + 320, a.id + ' spawn on screen')
          if (KIND[s.kind].how === 'pop') assert.ok(s.y > 40 && s.y < 180, a.id + ' feet on the floor')
        }
      }
  }
})

test('story: every line has a speaker and every mission has a briefing and debrief', () => {
  assert.equal(MISSIONS.length, 5)
  const lines = [...MISSIONS.flatMap((m) => [...m.brief, ...m.debrief]), ...all.flatMap((a) => [...(a.intro || []), ...a.beats.flatMap((b) => b.say || [])]), ...Object.values(ENDINGS).flatMap((e) => e.radio)]
  for (const [who, text] of lines) {
    assert.ok(CAST[who], 'speaker ' + who)
    assert.ok(text.length > 3 && text.length < 160, text)
  }
  for (const m of MISSIONS) assert.ok(m.brief.length && m.debrief.length)
})

test('the same inputs play out the same way', () => {
  const area = AREAS['m1-market']
  const { raid, log } = playArea(area, { gear: loadout(), skill: HUMAN, seed: 3 })
  const a = replay(area, log, { gear: loadout() })
  const b = replay(area, log, { gear: loadout() })
  assert.equal(a.result.score, raid.result.score)
  assert.equal(a.tick, raid.tick)
  assert.deepEqual(a.stats, b.stats)
})

test('a steady player clears every area on the clock', () => {
  const rows = []
  all.forEach((area) => {
    const areaIndex = MISSIONS_AREAS.find((m) => m.includes(area)).indexOf(area)
    for (const seed of [1, 2]) {
      const { raid, log } = playArea(area, { gear: loadout(), areaIndex, skill: HUMAN, seed })
      assert.equal(raid.result?.how, 'clear', `${area.id} seed ${seed}: ${raid.result?.how}`)
      // At this pace there's plenty of clock left; a real player is slower.
      assert.ok(raid.result.secs >= 15, `${area.id} only ${raid.result.secs}s left`)
      const again = replay(area, log, { gear: loadout(), areaIndex })
      assert.equal(again.result.score, raid.result.score, area.id + ' replays the same')
      rows.push(raid.result.secs)
    }
  })
  assert.equal(rows.length, 30)
})

test('standing still gets you knocked down; hiding for ever runs out the clock', () => {
  const area = AREAS['m1-canal']
  const stand = newRaid(area, { gear: loadout() })
  while (!stand.result) step(stand, {})
  assert.equal(stand.result.how, 'down')
  assert.equal(stand.result.loot, 0)
  const hide = newRaid(area, { gear: loadout() })
  while (!hide.result) step(hide, { duck: true })
  assert.equal(hide.result.how, 'timeout')
  assert.equal(hide.stats.hurt, 0, 'nothing hits you in cover')
})

test('ducking reloads, an empty gun clicks, and you cannot shoot from cover', () => {
  const area = AREAS['m1-canal']
  const raid = newRaid(area, { gear: loadout() })
  while (raid.phase !== 'fight') step(raid, {})
  const at = [5, 5]
  for (let i = 0; i < 6; i++) {
    step(raid, { shots: [at] })
    for (let k = 0; k < 7; k++) step(raid, {})
  }
  assert.equal(raid.player.ammo, 0)
  raid.events.length = 0
  step(raid, { shots: [at] })
  assert.ok(raid.events.some((e) => e.type === 'empty'))
  const shots = raid.stats.shots
  for (let i = 0; i < 40; i++) step(raid, { duck: true, shots: [at] })
  assert.equal(raid.stats.shots, shots, 'no shots from cover')
  assert.equal(raid.player.ammo, raid.gear.mag, 'reloaded')
})

test('upgrades change the loadout', () => {
  assert.deepEqual(loadout(), { mag: 6, reload: 26, plates: 3, flash: 0, assist: 2 })
  const max = Object.fromEntries(UPGRADES.map((u) => [u.key, u.levels.length]))
  assert.deepEqual(loadout(max), { mag: 10, reload: 15, plates: 5, flash: 1, assist: 4 })
})

test('flashbangs freeze aiming; shooting a picker costs you', () => {
  const area = AREAS['m1-market']
  const raid = newRaid(area, { gear: loadout({ flash: 1 }) })
  while (raid.phase !== 'fight') step(raid, {})
  while (!raid.enemies.some((e) => e.state === 'aim' && e.aimT > 5)) step(raid, { duck: true })
  const e = raid.enemies.find((e) => e.state === 'aim')
  const before = e.aimT
  step(raid, { flash: true })
  for (let i = 0; i < 30; i++) step(raid, {})
  assert.equal(e.aimT, before, 'aim frozen')
  assert.equal(raid.player.flashes, 0)

  // The market's first picker comes out of a stall and waits there.
  const r2 = newRaid(area, { gear: loadout() })
  while (!r2.enemies.some((e) => e.kind === 'scav' && e.state === 'stay')) step(r2, { duck: true })
  for (let i = 0; i < 10; i++) step(r2, {})
  const scav = r2.enemies.find((e) => e.kind === 'scav')
  const b = hitBox(r2, scav)
  const at = [Math.round(b[0] + b[2] / 2), Math.round(b[1] + 2)]
  assert.equal(hitTest(r2, ...at)?.e, scav)
  r2.stats.score = 500
  step(r2, { shots: [at] })
  assert.equal(r2.stats.scavs, 1)
  assert.equal(r2.stats.score, 300, 'a picker costs 200 points')
})

test('every boss can be beaten, and its parts guard its core', () => {
  for (const [key, def] of Object.entries(BOSS_DEFS)) {
    const core = def.parts.find((p) => p.core)
    assert.ok(core, key + ' has a core')
    assert.ok(core.needs?.length, key + ' core is guarded')
    for (const id of core.needs) assert.ok(def.parts.find((p) => p.id === id && p.hp > 0), key + ' needs ' + id)
    assert.ok(BOSSES[key])
  }
  for (const areas of MISSIONS_AREAS) {
    const { raid } = playArea(areas[2], { gear: loadout(), areaIndex: 2, skill: STEADY, seed: 5 })
    assert.equal(raid.result.how, 'clear', areas[2].id)
    assert.ok(raid.stats.kills > 0)
  }
})

test('input logs only record changes and replay exactly', () => {
  const rec = recorder()
  rec.note(1, { duck: false, shots: [] })
  rec.note(2, { duck: true, shots: [] })
  rec.note(3, { duck: true, shots: [] })
  rec.note(4, { duck: false, shots: [[10, 20]] })
  assert.deepEqual(rec.log, [
    [2, { duck: true }],
    [4, { duck: false, shots: [[10, 20]] }],
  ])
  assert.ok(TPS === 60)
})

test('story is gentler and hard is tougher, and both can be cleared', () => {
  const area = AREAS['m2-signal']
  const story = newRaid(area, { mode: 'story' }),
    normal = newRaid(area),
    hard = newRaid(area, { mode: 'hard' })
  assert.ok(story.timer > normal.timer && normal.timer > hard.timer)
  assert.equal(story.player.plates, normal.player.plates + 1)
  assert.equal(newRaid(area, { mode: 'nonsense' }).modeKey, 'normal')
  for (const mode of ['story', 'hard'])
    for (const id of ['m1-canal', 'm3-deeptank', 'f-crown']) {
      const { raid, log } = playArea(AREAS[id], { gear: loadout(), skill: HUMAN, seed: 4, mode })
      assert.equal(raid.result.how, 'clear', mode + ' ' + id)
      assert.equal(raid.result.mode, mode)
      assert.equal(replay(AREAS[id], log, { gear: loadout(), mode }).result.score, raid.result.score)
    }
})

test('takedowns in a row build a combo; a miss or a hit breaks it', () => {
  assert.equal(comboMult(0), 1)
  assert.equal(comboMult(COMBO_STEP - 1), 1)
  assert.equal(comboMult(COMBO_STEP), 1.5)
  assert.equal(comboMult(1000), 3)
  const raid = newRaid(AREAS['m1-market'])
  while (raid.phase !== 'fight') step(raid, {})
  raid.stats.combo = 7
  for (let i = 0; i < 10; i++) step(raid, {})
  step(raid, { shots: [[2, 2]] })
  assert.equal(raid.stats.combo, 0, 'a miss breaks it')
  assert.ok(raid.events.some((e) => e.type === 'comboLost'))
})

test('stars: one for getting out, three for a perfect area', () => {
  assert.equal(starsFor('down', 1, 0), 0)
  assert.equal(starsFor('clear', 0.3, 3), 1)
  assert.equal(starsFor('clear', 0.65, 1), 2)
  assert.equal(starsFor('clear', 0.8, 1), 2)
  assert.equal(starsFor('clear', 0.8, 0), 3)
})
