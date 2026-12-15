// Every area of every mission. Each beat is one camera position (or one stretch
// of a ride) and a list of waves; a wave starts when the last one is down.
// Spawn x is in screen pixels for that beat; `beat()` moves it into the world.
//
// Rows: far enemies stand with their feet around y 104-112 at scale 1, near
// ones around y 160-168 at scale 2. Flyers hover between y 30 and 90.

const at = (n, spec) => ({ ...spec, at: n })
const R = (x, y, o = {}) => ({ kind: 'raider', x, y, ...o })
const B = (x, y, o = {}) => ({ kind: 'brute', x, y, ...o })
const L = (x, y, o = {}) => ({ kind: 'launcher', x, y, ...o })
const D = (x, y, o = {}) => ({ kind: 'diver', x, y, prop: 'water', cover: 5, ...o })
const F = (x, y, o = {}) => ({ kind: 'drone', x, y, ...o })
const H = (x, y, o = {}) => ({ kind: 'hunter', x, y, ...o })
const T = (x, y, o = {}) => ({ kind: 'turret', x, y, ...o })
const C = (x, y, o = {}) => ({ kind: 'chaser', x, y, ...o })
const S = (x, y, o = {}) => ({ kind: 'scav', x, y, ...o })
const X = (x, y, loot = 20, o = {}) => ({ kind: 'crate', x, y, loot, ...o })
const near = { s: 2 }
const boss = (name) => ({ kind: 'boss', boss: name, x: 0, y: 0, screen: true, at: 0 })

// Turns a beat written in screen pixels into world pixels.
function beat(b) {
  const cam = b.cam ?? 0
  const waves = b.waves.map((w) => w.map((s) => ({ at: 0, ...s, x: s.screen || s.kind === 'boss' ? s.x : s.x + cam })))
  return { ...b, waves }
}
// `time` is the clock at the first contact; `bonus[k]` is the seconds added for
// clearing beat k. A boss beat's `clock` gives the fight a fresh clock.
// (Sized at about three times the pace of the test bot's human mode.)
function area(a) {
  return { ...a, beats: a.beats.map((b, k) => ({ ...(a.scroll ? b : beat(b)), bonus: a.bonus[k] ?? 0 })) }
}

// ---------------- Mission 1: Lantern Row ----------------

const m1a1 = area({
  id: 'm1-canal',
  name: 'CANAL APPROACH',
  scene: 'canal',
  scroll: 0.9,
  time: 17,
  bonus: [14, 14, 5],
  intro: [
    ['juno', 'Two bends to Lantern Row. The skiff steers itself. Keep your head down and your hands busy.'],
    ['mags', 'Salvage floats, Wick. Shoot the crates open before they drift past.'],
  ],
  beats: [
    {
      pan: 60,
      waves: [
        [at(0, C(70, 132)), at(40, C(250, 138)), at(10, X(300, 150, 20))],
        [at(0, R(90, 110, { hide: 60 })), at(30, R(230, 108)), at(20, X(320, 152, 30))],
      ],
    },
    {
      pan: 80,
      say: [['juno', 'Herons over the water. TIDEWATCH has the canal on its list tonight.']],
      waves: [
        [at(0, F(80, 50)), at(30, F(240, 44)), at(60, F(160, 34))],
        [at(0, X(310, 148, 25)), at(10, R(120, 162, near)), at(40, X(330, 155, 25))],
      ],
    },
    {
      pan: 80,
      waves: [
        [at(0, L(250, 108)), at(20, R(70, 166, near))],
        [at(0, C(60, 140)), at(30, C(260, 134)), at(50, F(170, 40))],
      ],
    },
  ],
})

const m1a2 = area({
  id: 'm1-market',
  name: 'NIGHT MARKET',
  scene: 'market',
  props: 'stall',
  time: 15,
  bonus: [13, 13, 16, 5],
  intro: [
    ['mags', 'That\'s my market they\'re turning over. Hookjaws, a dozen at least.'],
    ['mags', 'The pickers in the stalls are hungry, not hostile. Leave them be.'],
  ],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, R(80, 108)), at(30, R(230, 106)), at(0, X(150, 112, 20)), at(80, S(300, 110, { stay: 150 }))],
        [at(0, R(130, 166, near)), at(40, R(270, 108))],
      ],
    },
    {
      cam: 340,
      pan: 80,
      waves: [
        [at(0, R(60, 110, { side: 'l', prop: 'pillar' })), at(20, R(260, 110, { side: 'r', prop: 'pillar' })), at(10, X(170, 160, 30))],
        [at(0, B(160, 166, near)), at(40, S(60, 108, { stay: 140 }))],
      ],
    },
    {
      cam: 700,
      pan: 80,
      say: [['juno', 'Balcony, top left. That one has a launcher. Shoot the rocket if you can\'t duck it.']],
      waves: [
        [at(0, L(70, 70, { prop: 'rail', cover: 8 })), at(30, R(220, 108))],
        [at(0, F(100, 40)), at(30, F(230, 46)), at(10, X(270, 160, 35))],
      ],
    },
    {
      cam: 1040,
      pan: 80,
      waves: [
        [at(0, R(60, 108)), at(10, R(160, 106)), at(20, R(260, 108)), at(0, X(110, 112, 20))],
        [at(0, B(90, 166, near)), at(30, R(240, 166, near))],
      ],
    },
  ],
})

const m1a3 = area({
  id: 'm1-deck',
  name: 'PARKING DECK',
  scene: 'deck',
  props: 'car',
  time: 14,
  bonus: [18, 20, 0, 0],
  intro: [['juno', 'They\'re loading a truck on the top level. Something small, carried like it\'s worth a city.']],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, R(70, 108)), at(20, R(250, 110)), at(40, X(160, 112, 30))],
        [at(0, R(110, 166, near)), at(20, L(220, 106))],
      ],
    },
    {
      cam: 330,
      pan: 80,
      say: [['juno', 'Sentry turret on the pillar. TIDEWATCH bolts those everywhere it can reach.']],
      waves: [
        [at(0, T(160, 60)), at(30, R(60, 110, { side: 'l', prop: 'pillar' }))],
        [at(0, R(250, 108)), at(20, R(80, 166, near)), at(10, X(200, 160, 30))],
      ],
    },
    {
      cam: 680,
      pan: 80,
      waves: [
        [at(0, B(160, 108)), at(20, R(60, 106)), at(40, R(270, 108))],
        [at(0, F(80, 46)), at(20, F(240, 40)), at(40, R(160, 166, near)), at(0, X(60, 160, 40))],
      ],
    },
    {
      cam: 680,
      pan: 30,
      clock: 50,
      outro: 170,
      say: [
        ['juno', 'Heads up. Something big just came off the water.'],
        ['tide', 'LOOTER ACTIVITY. LEVEL FOUR. DEPLOYING HERON.'],
      ],
      waves: [[boss('heron')]],
    },
  ],
})

// ---------------- Mission 2: The Drowned Line ----------------

const m2a1 = area({
  id: 'm2-platform',
  name: 'PLATFORM 9',
  scene: 'platform',
  props: 'bench',
  time: 14,
  bonus: [14, 17, 5],
  intro: [
    ['juno', 'The old Line\'s flooded to the platform edge. Anything that comes out of the water is TIDEWATCH.'],
    ['mags', 'Ratchet\'s crew went down here two nights ago. Find out what they\'re after.'],
  ],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, R(80, 108)), at(20, R(240, 106)), at(10, X(160, 112, 25))],
        [at(0, D(120, 160, { s: 2 })), at(40, D(230, 158, { s: 2 }))],
      ],
    },
    {
      cam: 340,
      pan: 80,
      waves: [
        [at(0, R(60, 110, { side: 'l', prop: 'pillar' })), at(10, R(260, 110, { side: 'r', prop: 'pillar' })), at(60, S(160, 108, { stay: 130 }))],
        [at(0, B(160, 166, near)), at(30, D(60, 160, { s: 2 })), at(0, X(270, 160, 30))],
      ],
    },
    {
      cam: 700,
      pan: 80,
      waves: [
        [at(0, L(240, 104)), at(10, R(70, 108)), at(30, F(160, 40))],
        [at(0, D(90, 162, { s: 2 })), at(20, D(220, 160, { s: 2 })), at(40, R(160, 106)), at(0, X(40, 112, 30))],
      ],
    },
  ],
})

const m2a2 = area({
  id: 'm2-tunnel',
  name: 'TUNNEL RUN',
  scene: 'tunnel',
  scroll: 1.4,
  time: 16,
  bonus: [16, 20, 5],
  intro: [
    ['juno', 'You\'re on a maintenance cart now. Ratchet\'s people are on the next track over.'],
    ['juno', 'Don\'t lean out past the pillars.'],
  ],
  beats: [
    {
      pan: 60,
      waves: [
        [at(0, C(70, 134, { ride: 'cart' })), at(30, C(250, 136, { ride: 'cart' }))],
        [at(0, R(110, 164, { ...near, ride: 'cart' })), at(20, R(230, 108, { ride: 'cart' })), at(10, X(320, 150, 30))],
      ],
    },
    {
      pan: 80,
      waves: [
        [at(0, F(60, 48)), at(20, F(260, 44)), at(40, F(160, 36)), at(60, F(100, 60))],
        [at(0, L(200, 108, { ride: 'cart' })), at(20, R(80, 166, { ...near, ride: 'cart' }))],
      ],
    },
    {
      pan: 80,
      say: [['juno', 'Signal room\'s at the end of the line. Hold on.']],
      waves: [
        [at(0, C(60, 140, { ride: 'cart' })), at(10, C(250, 132, { ride: 'cart' })), at(30, B(160, 108, { ride: 'cart' })), at(0, X(330, 152, 35))],
        [at(0, H(160, 48)), at(30, R(80, 164, { ...near, ride: 'cart' }))],
      ],
    },
  ],
})

const m2a3 = area({
  id: 'm2-signal',
  name: 'SIGNAL ROOM',
  scene: 'signal',
  props: 'console',
  time: 18,
  bonus: [21, 0, 0],
  intro: [['mags', 'Signal room kept the Line\'s records. If something moved through the city, it\'s logged in there.']],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, R(80, 108)), at(10, R(240, 108)), at(30, T(160, 52))],
        [at(0, R(110, 166, near)), at(20, R(220, 166, near)), at(0, X(160, 112, 35))],
      ],
    },
    {
      cam: 340,
      pan: 80,
      waves: [
        [at(0, B(80, 108)), at(20, B(240, 108)), at(40, F(160, 40))],
        [at(0, L(160, 106)), at(30, R(60, 110, { side: 'l', prop: 'pillar' })), at(10, X(270, 160, 40))],
      ],
    },
    {
      cam: 340,
      pan: 30,
      clock: 50,
      outro: 170,
      say: [
        ['ratchet', 'Mags sent a kid? I\'m wearing forty kilos of harbour steel, runner.'],
        ['ratchet', 'Come and knock.'],
      ],
      waves: [[boss('ratchet')]],
    },
  ],
})

// ---------------- Mission 3: Glasshouse ----------------

const m3a1 = area({
  id: 'm3-jelly',
  name: 'JELLY HALL',
  scene: 'jelly',
  props: 'tank',
  time: 17,
  bonus: [13, 16, 5],
  intro: [
    ['juno', 'The aquarium. The flood authority kept its archive under the big tank.'],
    ['mags', 'Gift shop\'s still stocked. Twelve years of plush sharks.'],
  ],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, F(80, 50)), at(20, F(240, 46)), at(0, X(160, 112, 25)), at(70, S(290, 110, { stay: 140 }))],
        [at(0, R(70, 108)), at(20, R(250, 108)), at(40, D(160, 162, { s: 2 }))],
      ],
    },
    {
      cam: 340,
      pan: 80,
      waves: [
        [at(0, R(60, 110, { side: 'l', prop: 'pillar' })), at(10, R(260, 110, { side: 'r', prop: 'pillar' })), at(30, R(160, 166, near))],
        [at(0, H(160, 44)), at(30, X(80, 160, 40))],
      ],
    },
    {
      cam: 690,
      pan: 80,
      waves: [
        [at(0, B(100, 108)), at(20, L(240, 106)), at(30, D(60, 160, { s: 2 }))],
        [at(0, F(80, 40)), at(10, F(160, 34)), at(20, F(240, 40)), at(0, X(290, 112, 35))],
      ],
    },
  ],
})

const m3a2 = area({
  id: 'm3-shark',
  name: 'SHARK TUNNEL',
  scene: 'shark',
  props: 'rail',
  time: 19,
  bonus: [23, 24, 5],
  intro: [['juno', 'Glass tunnel under the main tank. It\'s held for twelve years. Try not to test it.']],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, R(100, 108)), at(20, R(220, 108)), at(40, F(160, 40))],
        [at(0, D(80, 160, { s: 2 })), at(20, D(240, 160, { s: 2 })), at(0, X(160, 112, 30))],
      ],
    },
    {
      cam: 330,
      pan: 80,
      waves: [
        [at(0, H(100, 50)), at(30, H(220, 44))],
        [at(0, B(160, 166, near)), at(20, R(60, 108)), at(30, R(260, 108)), at(0, X(110, 160, 40))],
      ],
    },
    {
      cam: 660,
      pan: 80,
      say: [['mags', 'Archive door\'s past the next bend. Go, go.']],
      waves: [
        [at(0, L(80, 106)), at(10, L(240, 106)), at(20, T(160, 50))],
        [at(0, R(100, 166, near)), at(20, R(220, 166, near)), at(40, D(160, 160, { s: 2 })), at(0, X(40, 112, 40))],
      ],
    },
  ],
})

const m3a3 = area({
  id: 'm3-deeptank',
  name: 'DEEP TANK',
  scene: 'deeptank',
  props: 'console',
  time: 27,
  bonus: [25, 0, 0],
  intro: [['juno', 'Archive\'s on the tank floor. Get in, find the other half of that key, get out.']],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, T(80, 54)), at(20, T(240, 54)), at(0, X(160, 112, 40))],
        [at(0, R(110, 166, near)), at(20, R(220, 166, near)), at(40, F(160, 40))],
      ],
    },
    {
      cam: 340,
      pan: 80,
      waves: [
        [at(0, B(70, 108)), at(10, B(250, 108)), at(30, D(160, 162, { s: 2 }))],
        [at(0, H(100, 44)), at(30, L(240, 106)), at(0, X(60, 160, 45))],
      ],
    },
    {
      cam: 340,
      pan: 30,
      clock: 70,
      outro: 170,
      say: [
        ['tide', 'ARCHIVE ACCESS DENIED. BAILIFF TO THE TANK FLOOR.'],
        ['juno', 'That walker is as tall as the tank. Find its weak joints.'],
      ],
      waves: [[boss('bailiff')]],
    },
  ],
})

// ---------------- Mission 4: Meridian Spire ----------------

const m4a1 = area({
  id: 'm4-atrium',
  name: 'ATRIUM',
  scene: 'atrium',
  props: 'planter',
  time: 17,
  bonus: [18, 19, 5],
  intro: [
    ['juno', 'Meridian Spire. Dry floors, clean air, and every Hookjaw Sable can pay.'],
    ['mags', 'She has both halves. Get them back.'],
  ],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, R(70, 108)), at(10, R(160, 106)), at(20, R(250, 108)), at(0, X(110, 112, 35))],
        [at(0, L(80, 70, { prop: 'rail', cover: 8 })), at(20, L(240, 70, { prop: 'rail', cover: 8 }))],
      ],
    },
    {
      cam: 340,
      pan: 80,
      waves: [
        [at(0, B(100, 166, near)), at(20, B(220, 166, near))],
        [at(0, F(60, 44)), at(10, F(260, 44)), at(20, H(160, 36)), at(0, X(160, 112, 40))],
      ],
    },
    {
      cam: 690,
      pan: 80,
      waves: [
        [at(0, R(60, 110, { side: 'l', prop: 'pillar' })), at(10, R(260, 110, { side: 'r', prop: 'pillar' })), at(20, R(160, 108))],
        [at(0, L(160, 70, { prop: 'rail', cover: 8 })), at(20, R(80, 166, near)), at(30, R(240, 166, near)), at(0, X(40, 160, 45))],
      ],
    },
  ],
})

const m4a2 = area({
  id: 'm4-servers',
  name: 'SERVER FLOOR',
  scene: 'servers',
  props: 'rack',
  time: 24,
  bonus: [25, 25, 5],
  intro: [['juno', 'Server floor. This is where Meridian talks to TIDEWATCH. Everything in here can shoot.']],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, T(100, 50)), at(10, T(220, 50))],
        [at(0, R(60, 110, { side: 'l', prop: 'pillar' })), at(10, R(260, 110, { side: 'r', prop: 'pillar' })), at(30, R(160, 166, near)), at(0, X(160, 112, 40))],
      ],
    },
    {
      cam: 340,
      pan: 80,
      waves: [
        [at(0, H(80, 44)), at(20, H(240, 44))],
        [at(0, B(160, 108)), at(20, L(60, 106)), at(30, L(260, 106)), at(0, X(110, 160, 45))],
      ],
    },
    {
      cam: 680,
      pan: 80,
      say: [['tide', 'MERIDIAN CHANNEL OPEN. ORDER 7 STANDS. HOLD THE LOW CITY.']],
      waves: [
        [at(0, T(160, 48)), at(10, F(60, 50)), at(20, F(260, 50))],
        [at(0, B(90, 166, near)), at(20, B(230, 166, near)), at(40, R(160, 106)), at(0, X(290, 112, 50))],
      ],
    },
  ],
})

const m4a3 = area({
  id: 'm4-helipad',
  name: 'HELIPAD',
  scene: 'helipad',
  props: 'barrier',
  time: 15,
  bonus: [23, 0, 0],
  intro: [['juno', 'Roof. Sable\'s gunship is warming up. If she lifts off with the key, it\'s gone.']],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, R(70, 108)), at(10, R(250, 108)), at(20, L(160, 104))],
        [at(0, R(100, 166, near)), at(20, R(220, 166, near)), at(0, X(160, 112, 45))],
      ],
    },
    {
      cam: 330,
      pan: 80,
      waves: [
        [at(0, B(80, 108)), at(10, B(240, 108)), at(30, H(160, 40))],
        [at(0, L(60, 104)), at(10, L(260, 104)), at(30, R(160, 166, near)), at(0, X(110, 160, 50))],
      ],
    },
    {
      cam: 330,
      pan: 30,
      clock: 60,
      outro: 170,
      say: [
        ['sable', 'You keep turning up, runner. Meridian pays me to make sure you stop.'],
        ['juno', 'She\'s in the air. Take the guns off it first.'],
      ],
      waves: [[boss('gaff')]],
    },
  ],
})

// ---------------- Finale: The Long Wall ----------------

const f1 = area({
  id: 'f-wallwalk',
  name: 'WALL WALK',
  scene: 'wallwalk',
  scroll: 1.2,
  time: 17,
  bonus: [17, 23, 5],
  intro: [
    ['juno', 'Storm\'s on the wall. I can\'t land, so you\'re riding the maintenance tram to the gate crown.'],
    ['tide', 'KEEL KEY DETECTED ON THE WALL. ALL UNITS. HOLD THE LOW CITY.'],
  ],
  beats: [
    {
      pan: 60,
      waves: [
        [at(0, F(60, 46)), at(10, F(260, 46)), at(30, F(160, 34))],
        [at(0, C(80, 138, { ride: 'skimmer' })), at(20, C(240, 134, { ride: 'skimmer' })), at(0, X(320, 150, 40))],
      ],
    },
    {
      pan: 80,
      waves: [
        [at(0, H(100, 44)), at(20, H(220, 40))],
        [at(0, R(110, 164, { ...near, ride: 'tram' })), at(10, L(230, 108, { ride: 'tram' })), at(30, F(160, 40))],
      ],
    },
    {
      pan: 80,
      say: [['mags', 'Pump house is dead ahead. Everyone at the Lantern is watching the lights.']],
      waves: [
        [at(0, C(60, 140, { ride: 'skimmer' })), at(10, C(260, 136, { ride: 'skimmer' })), at(20, H(160, 40)), at(0, X(330, 152, 50))],
        [at(0, B(160, 108, { ride: 'tram' })), at(20, F(60, 50)), at(30, F(260, 50))],
      ],
    },
  ],
})

const f2 = area({
  id: 'f-pumps',
  name: 'PUMP HOUSE',
  scene: 'pumps',
  props: 'pipe',
  time: 26,
  bonus: [19, 30, 5],
  intro: [['juno', 'Pump house. The drain gates are run from the crown above it. Straight through.']],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, T(90, 52)), at(10, T(230, 52)), at(20, D(160, 162, { s: 2 }))],
        [at(0, R(60, 108)), at(10, R(260, 108)), at(30, B(160, 166, near)), at(0, X(110, 112, 45))],
      ],
    },
    {
      cam: 340,
      pan: 80,
      waves: [
        [at(0, D(80, 160, { s: 2 })), at(10, D(240, 160, { s: 2 })), at(30, H(160, 40))],
        [at(0, L(70, 104)), at(10, L(250, 104)), at(20, R(160, 166, near)), at(0, X(290, 160, 50))],
      ],
    },
    {
      cam: 680,
      pan: 80,
      waves: [
        [at(0, B(80, 108)), at(10, B(240, 108)), at(20, T(160, 48))],
        [at(0, R(60, 110, { side: 'l', prop: 'pillar' })), at(10, R(260, 110, { side: 'r', prop: 'pillar' })), at(20, H(160, 40)), at(0, X(160, 112, 55))],
      ],
    },
  ],
})

const f3 = area({
  id: 'f-crown',
  name: 'GATE CROWN',
  scene: 'crown',
  props: 'barrier',
  time: 21,
  bonus: [27, 0, 0],
  intro: [['juno', 'Gate crown. The key goes in the console at the top. Everything between you and it wants you gone.']],
  beats: [
    {
      cam: 0,
      waves: [
        [at(0, R(70, 108)), at(10, R(250, 108)), at(20, F(160, 40)), at(0, X(160, 112, 50))],
        [at(0, B(110, 166, near)), at(20, L(240, 104)), at(30, H(80, 40))],
      ],
    },
    {
      cam: 330,
      pan: 80,
      waves: [
        [at(0, T(80, 50)), at(10, T(240, 50)), at(20, D(160, 162, { s: 2 }))],
        [at(0, H(100, 40)), at(10, H(220, 44)), at(30, R(160, 166, near)), at(0, X(60, 160, 60))],
      ],
    },
    {
      cam: 330,
      pan: 30,
      clock: 75,
      outro: 200,
      say: [
        ['tide', 'YOU ARE A LOOTER. THE LOW CITY IS CLOSED. THE ORDER STANDS.'],
        ['juno', 'The crane. That eye is TIDEWATCH itself. Break the claws and it has to look at you.'],
      ],
      waves: [[boss('warden')]],
    },
  ],
})

export const MISSIONS_AREAS = [
  [m1a1, m1a2, m1a3],
  [m2a1, m2a2, m2a3],
  [m3a1, m3a2, m3a3],
  [m4a1, m4a2, m4a3],
  [f1, f2, f3],
]
export const AREAS = Object.fromEntries(MISSIONS_AREAS.flat().map((a) => [a.id, a]))
