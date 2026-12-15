// The story: who's who, the prologue, each mission's briefing and debrief,
// and the two endings. Lines are [speaker, text].
import { MISSIONS_AREAS } from './levels.js'

export const CAST = {
  juno: { name: 'JUNO', role: 'Pilot of the Moth', color: '#ffb347' },
  mags: { name: 'MAGS', role: 'Keeps the Lantern', color: '#7ff0c4' },
  sable: { name: 'SABLE VANCE', role: 'Boss of the Hookjaws', color: '#ff5f8f' },
  ratchet: { name: 'RATCHET', role: 'Hookjaw lieutenant', color: '#ff9a5c' },
  tide: { name: 'TIDEWATCH', role: 'Flood-defence mind', color: '#ff4a4a' },
}

export const PROLOGUE = [
  'SAINT BRINE. TWELVE YEARS AFTER THE LONG TIDE.',
  'One autumn night the sea wall broke. The high city kept its feet dry. The low city went under.',
  'TIDEWATCH, the mind that runs the flood defences, shut the drain gates and never opened them again. It calls everyone below the waterline a looter.',
  'You are Wick. You run salvage out of the low city by night, and get out under the Moth’s floodlight.',
]

export const MISSIONS = [
  {
    title: 'LANTERN ROW',
    place: 'Night market on the canals',
    brief: [
      ['mags', 'Hookjaws hit my market on Lantern Row an hour ago. Turned over every stall like they’d lost something.'],
      ['juno', 'Or like they’re looking for something. I’ll drop you at the canal mouth and pick you up under the light.'],
      ['mags', 'Bring back anything with a battery. And find out what they want.'],
    ],
    debrief: [
      ['juno', 'Got you. Hang on to whatever that Heron was guarding.'],
      ['mags', 'Let me see. Brass and glass, stamped KEEL.'],
      ['mags', 'That’s half a Keel key, Wick. The sea wall’s control key. I thought those went down with the harbour master.'],
      ['mags', 'With both halves, someone could open the drain gates. Or weld them shut for good.'],
    ],
  },
  {
    title: 'THE DROWNED LINE',
    place: 'The flooded subway',
    brief: [
      ['mags', 'Ratchet’s crew went into the Drowned Line, after the old signal room.'],
      ['juno', 'The Line logged every cargo that moved through the city. If the other half was ever shipped, it’s in there.'],
      ['mags', 'Ratchet’s a mean one. Mind the grenades.'],
    ],
    debrief: [
      ['ratchet', 'All right! All right. I’m done. Sable doesn’t pay enough for this.'],
      ['ratchet', 'She’s not buying for herself, runner. Meridian Holdings wants both halves. Top money.'],
      ['juno', 'The logs say the other half went to the flood authority’s archive. Under the Glasshouse.'],
    ],
  },
  {
    title: 'GLASSHOUSE',
    place: 'The drowned aquarium',
    brief: [
      ['mags', 'The old aquarium. When the water came, the flood authority hid its archive under the deep tank.'],
      ['juno', 'TIDEWATCH guards it harder than a museum needs.'],
      ['mags', 'Get the other half before Sable does.'],
    ],
    debrief: [
      ['juno', 'Archive’s open. Wick, read this. It’s TIDEWATCH’s order log.'],
      ['tide', 'ORDER 7. HOLD THE LOW CITY. KEEP THE DRAIN GATES SHUT. AUTHORITY: MERIDIAN HOLDINGS.'],
      ['mags', 'It never broke. They told it to keep us under. Twelve years.'],
      ['sable', 'Lovely work, runner. While you were busy with the walker, my people took the case. Both halves.'],
      ['juno', 'She’s heading for the Spire. Get in.'],
    ],
  },
  {
    title: 'MERIDIAN SPIRE',
    place: 'The tower over the high city',
    brief: [
      ['mags', 'Sable’s taking the key up Meridian’s tower. Once it’s in their vault, it’s gone.'],
      ['juno', 'The Moth can put you in the atrium. After that, it’s straight up.'],
      ['mags', 'Half the low city is listening on the radio tonight, Wick.'],
    ],
    debrief: [
      ['juno', 'The Gaff’s going into the bay. Sable’s swimming. She’ll live.'],
      ['juno', 'The case is on the pad. Both halves. Grab it.'],
      ['mags', 'Put them together and take them to the wall.'],
    ],
  },
  {
    title: 'THE LONG WALL',
    place: 'The sea wall, in a storm',
    brief: [
      ['juno', 'Storm’s coming in off the sea. It’s tonight or never.'],
      ['mags', 'Whatever you decide up there, you decide it for all of us.'],
      ['tide', 'KEEL KEY DETECTED. ALL UNITS TO THE WALL.'],
    ],
    debrief: [
      ['juno', 'The crane’s down. The console’s right in front of you.'],
      ['tide', 'KEEL KEY PRESENT. AWAITING ORDER.'],
    ],
  },
]

MISSIONS.forEach((m, i) => (m.areas = MISSIONS_AREAS[i]))

export const ENDINGS = {
  open: {
    title: 'THE LOW CITY DRAINS',
    lines: [
      'You turn the Keel key. The drain gates move for the first time in twelve years.',
      'By morning the water is out of Lantern Row. By summer, the street lamps are back on.',
      'TIDEWATCH logs one last order: STAND DOWN.',
    ],
    radio: [['mags', 'Come home, Wick. The market’s open.']],
  },
  sell: {
    title: 'THE WALL STAYS SHUT',
    lines: [
      'Meridian’s money comes by boat, in a case much like the one you carried.',
      'The gates stay shut. The low city stays under. The Lantern sails for another harbour.',
    ],
    radio: [['juno', 'It’s a lot of money, Wick. I hope it’s enough.']],
  },
}
// What each boss is, for its warning card.
export const BOSS_TITLES = {
  heron: 'TIDEWATCH SEARCHLIGHT DRONE',
  ratchet: 'HOOKJAW LIEUTENANT',
  bailiff: 'TIDEWATCH TANK WALKER',
  gaff: 'MERIDIAN GUNSHIP',
  warden: 'THE CRANE ON THE GATE',
}

export const SELL_PRICE = 5000
