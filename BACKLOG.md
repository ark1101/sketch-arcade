# Backlog

## The arcade, shipped

- **Home page:** an arcade floor you browse by dragging, scrolling or the keys, with
  a cabinet per game, each running an attract demo of its game.
- **Into the machine:** insert a coin and the view falls into the cabinet's screen;
  the game powers on like a CRT. Its arcade button zooms back out.
- **One folder per game** (`games/frame-job/`), and old Frame Job links redirect.
- **Coming-soon cabinets** spit your coin back out (all ten are playable now, but
  the code's still there for the next one).
- **Firebreak** is the second playable cabinet.
- **Snowplow** is the third, **Herd** the fourth, **Downhill Line** the fifth,
  **Ant Trail** the sixth, **Tide Moat** the seventh and **Minnow** the eighth.
- **Floodlight** is the ninth, and the first story game: a rail shooter with an
  extraction twist, four missions and a finale. Its cabinet shows missions cleared
  and best run, and each mission cleared prints tickets.
- **Lamplighter** is the tenth, and the first daily game that goes a turn at a
  time: one step to light the town's lamps, then the wind takes its turn. It
  counts towards the every-game-finished ticket bonus only from 17 December, so a
  new cabinet never takes back a day you'd already earned.
- **Things to play with:** daily tokens, a prize claw with a prize shelf, a jukebox
  with three original songs, dropped tokens on the carpet, a napping cat, a neon sign
  and an LED ticker with your stats.
- **Prize counter:** tickets for every daily puzzle and claw prize, spent on cat
  coats, neon colours, carpets and a bonus jukebox song, tried on while you browse.
- **High-score attract loop:** each playable cabinet's screen wipes from its demo to
  a HI SCORE page with your best and today's score (or NEW TODAY / PLAY ME!), at
  staggered times along the floor.
- **Shared hi-scores:** a board for every daily puzzle that every visitor can see:
  sign it with three-letter initials, see your place, browse today's top ten and the
  all-time best, and watch any entry. A server replays each run before it goes up,
  so scores can't be faked. The hub shows each game's leaders on its card, cabinet
  screen and ticker.
- **Your boards:** a *Yours* tab on every hi-score sheet lists the days this browser
  signed, with the place each run took and a button to watch it.
- **Floodlight on the board:** every arcade run goes on the shared board (best of
  the day stands). The server replays all fifteen areas, continues and all, from a
  bit-packed code; the day seeds the fights' small chances, so a copied code is
  worth nothing on another day. The hub shows its champ, week leader and strip.
- **Long codes fit:** the board's "same run twice" rule indexed whole share codes,
  and Postgres can't index a value over about 2.7 kB, so a busy live run (up to
  4,500 characters for Herd) was turned away with an error. It indexes a hash now.
- **More prizes:** woodgrain and chrome cabinet finishes, and a weekend visitor (a
  fluffy white cat who naps on the machines on Saturdays and Sundays and shows up
  whenever you look at her on the counter). The counter grew a sixth column of hooks.
- **Shared modules:** the seeded random numbers, dates, pixel helpers, fonts and
  save helpers that were copied word for word into each game now live once in
  `arcade/lib/` (`rng.js`, `pixel.js`, `store.js`). Each game's own file imports
  them and keeps only what's its own, so a fix there is a one-place fix. 2,200
  copied lines went; every level and bot score is unchanged.
- **Weekly board:** a *Week* tab on every hi-score sheet: each player's best five
  days of the Monday-to-Sunday week added up (Downhill: more days finished, then
  the lowest total time). A security-definer `weekly` function sums by player in
  the database, so ids stay private; the hub's ticker names each week's leaders.
- **Top spot:** hold today's first place and the game's cabinet wears a gold crown,
  its screen says YOU #1, its card says so and the ticker brags about it.
- **Full-day bonus:** finish every daily puzzle on the same day for 25 more tickets.
- **Board housekeeping:** a rate limit on the submit function (20 tries a minute per
  address, stored only as a keyed hash for an hour), and a `hidden` flag to pull an
  entry off every board.
- **Mirror ball:** a prize that hangs over the floor and throws light everywhere.
- **Share pictures:** every daily game makes a framed PNG of the finished map, to
  save or share, like Frame Job's card.

## Special days, shipped

From Friday 18 December 2026, each daily game except Frame Job has one day a
week when its level comes with something extra. Days before then never do, so
old runs replay exactly; practice levels never do either. The schedule lives in
`arcade/specials.js`, and each extra comes from its own random numbers, so the
level is otherwise the one the day would have had.

- **Picnic Sunday** (Ant Trail): a dropped sandwich between the pebble rows. Ants
  on the trail out that pass it take a sandwich crumb home, worth two, while the
  24 last.
- **Gusty Monday** (Firebreak): three gusts a fire, each swinging the wind 45° and
  whipping it up to a gale for two and a half seconds, with three seconds'
  warning in the panel.
- **Black Sheep Tuesday** (Herd): the black sheep won't flock. She drifts off on
  her own and only runs when the dog is close. Penning her is worth 100 extra.
- **Mogul Wednesday** (Downhill Line): two fields of bumps across the piste. Hit
  one fast and you fly over trees and rocks with no steering; slow, it knocks
  speed off.
- **Storm Thursday** (Tide Moat): the sea stands higher on one side of the beach
  and every surge comes in bigger. Rain, and a marker for the swell's side.
- **Turtle Friday** (Minnow): a sea turtle cruises a slow loop up the reef and
  back. Fish in her shadow are safe from barracudas and morays alike.
- **Salt Saturday** (Snowplow): heavier snow all night, but the first six streets
  cleared get salted and stay clear.
- **Wet Wednesday** (Lamplighter): two showers drift across town a tile a turn,
  from turns 8 and 21. Lamps under the rain go out, except the one she's at. It
  shares Wednesday with Downhill Line's moguls.
- The hub announces the day's special on the ticker and flashes it on that
  cabinet's screen; every cabinet's card says when its next one is.

## Polish pass (researched 2026-12-16), shipped

An audit of the whole repo: every page loaded on a desktop and a phone with
console errors, overflow, tap-target sizes and axe accessibility checks, plus a
read through the metadata, saves, deploys and docs. Pages already loaded clean. What
it found, and what was done:

1. **Fresh code after every deploy.** Only each page's entry script carried a
   hand-bumped `?v=`, so right after a deploy a visitor could get a new `main.js`
   with an old `board.js`. Now `npm run stamp` pins every file a page loads to a
   hash of its contents (an import map for the modules), and a test fails while a
   stamp is stale.
2. **Tests on every pull request.** A GitHub Actions workflow runs the unit tests,
   checks the stamps, and loads every page in a browser (`scripts/smoke.mjs`),
   desktop and phone, failing on any script error.
3. **Link previews.** Every page has an `og:image` (a 1200×630 picture of the page,
   from `scripts/previews.mjs`) and a large Twitter card.
4. **Copy that still said "draw".** The hub's title and description,
   `package.json`, the README's opening, three games' page descriptions and the
   hub's "You draw" lines now match games that are played live.
5. **One sound switch** for the whole arcade, set from anywhere.
6. **Storage housekeeping** (`arcade/tidy.js`): after 60 days a live game's save
   and a signed board entry shrink to the score, so a year of daily play fits.
7. **A 404 page**: an out-of-order cabinet and a way back to the arcade.
8. **Accessibility.** A main landmark on the hub, a hi-score label that matches
   its text, Floodlight in the hidden list of games, and bigger tap targets for
   the hub's dots and every game's *How to play* link.
9. **Install and offline.** A web manifest and home-screen icons, and a
   network-first service worker: online nothing changes, offline every game played
   before still works.
10. **README picture.** The README opens with a link to play and a picture of the
    floor and eight games.
11. **A licence.** MIT for the code, art, music and words (`LICENSE`); the two
    fonts keep their own SIL Open Font License.

## The whole-arcade pass (December 2026), shipped

An audit of everything, then every part of the arcade reworked and reviewed.

Shared:

- **Today's round:** a sheet with every daily on it, days in a row, the day to share as
  words or a picture, and a button from each game's results to the next machine.
- **One look:** the ten games' stylesheets were nearly copies of each other. What they
  share is one theme now, with the buttons docked under your thumb on a phone.
- **Lettering:** capitals and figures that were hard to tell apart are redrawn.
- **Sound desk:** one volume for the whole arcade (full, quiet, off), a limiter, and
  nothing running while the page is hidden.
- **How to play** in four small moving pictures, with the rules folded away under them.
- **Seasons:** the floor dresses for the time of year, and two prizes for the cat are
  sold only in their month. Every cabinet has its own roof figure, side art and neon.
- **Offline:** updates keep the games already on a device, and a broken browser storage
  never stands between a visitor and a page.
- **Hi-score server:** a route redrawn at a doorway in Frame Job is held to the walls,
  odd requests are turned away before any work is done, and the rate limit counts the
  address the network saw.
- **Checks:** every game is played through in a browser on a desktop and two phones,
  offline and accessibility checks run on every pull request, and the hi-score function
  has tests of its own.

Games:

- **Frame Job:** real torchlight, paintings worth stealing, routes by tap or keyboard,
  and who saw you.
- **Firebreak:** new fire, a wind countdown, and results that say what cost the most.
- **Snowplow:** redraw from any corner of your line, a warning before a wasted night, and
  a night crew to beat.
- **Herd:** redrawn, with true-size rings, second-finger barking and results that say
  where the time went.
- **Downhill Line:** relief, skier poses, a forerunner to chase, and where the time went.
- **Ant Trail:** redrawn, playable by keyboard, with a forecast before you send the ants
  and results that show a better way.
- **Tide Moat:** keyboard digging, a stream and wave forecast, a redrawn beach, and
  results that say which wave did the damage.
- **Minnow:** new animals and water, danger drawn where it really is, and what became of
  each of the family.
- **Lamplighter:** a town you can read at dusk, light that warms it, numbered wind signs,
  and undo in practice.
- **Floodlight:** fills a phone, warns you in time, hits harder, and plays by keyboard.

## Hi-scores, later

- **The day's runs kept back.** Hide today's entries' runs, on the server too, until
  you've played that puzzle yourself, so a leader's run can't be borrowed.

## Other games to explore

Every game from the original list is built: Firebreak, Snowplow, Herd, Downhill
Line, Ant Trail, Tide Moat and Minnow (see the README). The arcade now has three
kinds of daily game: plan-then-watch (Frame Job, Snowplow, Ant Trail, Tide Moat:
draw a plan, watch it play out, redraw), live (Firebreak, Herd, Downhill Line,
Minnow: steer in real time on a deterministic clock that records every input) and
turn by turn (Lamplighter: one move, then the world's move, all of it shown in
advance). A new game should have a loop of its own rather than reskin one of those,
and must still be deterministic so the board can replay its runs.

Loops not tried yet: a game you build up over the week, a two-player daily where
you race a friend's ghost on the same board, and a game played on a single screen
with no map at all (a word or number puzzle).

## Daily games, reworked to play live

- **Firebreak:** you command the crew while the fire burns. Marked cells are dug in
  order, cells too hot to dig get skipped, and two water drops put out a patch.
- **Herd:** you run the sheepdog in real time and bark to turn the flock.
- **Downhill Line:** you steer the skier live through seven gates, tucking for
  speed.
- **Minnow:** you steer the fish live across the reef, darting clear of lunges and
  hiding in kelp and shoals.
- Old saves keep their score; runs from before the rework replay as "just for fun".

## Frame Job, shipped since launch

- **Ghost links:** the share link carries your routes. Friends get a verified score
  to beat and can watch your run. Practice links carry their museum.
- **Highlight picture and clips:** a PNG of the night's three maps with your routes,
  and a GIF of any wing, made in the browser.
- **Hints:** after two failed runs of a wing, practice tries show a safe way through
  the current gallery, from the in-browser solver.
- **Endless mode:** wing after wing, one try each, until you're caught. Guards speed
  up to a cap, every wing is solver-checked, and the best run is saved.
- **Security cameras:** wall cameras that sweep on a timer, can't hear and never
  react. They start with the night of 2026-12-16, so earlier nights replay unchanged.
- **Vault and staircase layouts:** a strongroom with one way in and its painting
  inside, and display cases stepped across the room so you go round one end.
- **Locked doors and keys:** from the second wing on, a padlocked shortcut door that
  opens once you've walked over its gold key in the gallery below.

## Frame Job, later

- **Hall of mirrors:** flashlight beams that bounce off mirrored walls. It needs
  reflected sight cones in the simulation and the renderer, so it's left for later.

## Firebreak, shipped since the rework

- **Hints:** after a practice fight, or once today's fight has counted, *Watch a
  hint* shows the crew boss (the bot) fighting the same valley.

## Firebreak, later

- **More weather:** a second lightning strike.

## Snowplow, shipped since the rework

- **A call on the radio** (from 1 January 2027, and in every practice town). At 5:30
  a tree comes down across the bus's way, or an ambulance needs a street opened by
  6:20, and the rest of the route can be redrawn. Nights before that date have no
  call, so their runs and links replay as they were.

## Herd, later

- **Weather.** Rain makes the flock bunch up; a gusty day spooks them.
- **More fields.** Three gates, a stream with a bridge, or a lane between hedges.

## Downhill Line, later

- **Weather.** Flat light that hides the ice until you're on it, or fresh snow that
  slows the whole run.
- **Course types.** A giant slalom with wider gates and faster turns, or a super-G
  with only four gates and a big jump.

## Ant Trail, later

- **Ants that learn.** Trails that fade unless ants walk them, so a long detour
  weakens over the day.

## Tide Moat, later

- **Driftwood.** A plank washed up on the beach that you can drag into place as a
  dam, once per day.

## Floodlight, shipped since launch

- **Difficulty**: Story, Normal and Hard (after the finale), each scaling wind-ups,
  the clock, armour and score.
- **Combos** for takedowns in a row, with a meter in the HUD.
- **Stars** per area (up to 45), each new one paying credits.
- **Arcade run** after the finale: all fifteen areas, three continues, one score.
- **First-time hints** for ducking, crates and pickers.
- **Controllers**: stick aiming, triggers to fire and duck, d-pad menus.
- **Boss warning cards** that say what each boss is, and a red pulse at the edges
  of the screen on your last plate.
- **Light-gun mode**: the mouse locked to the screen during a fight; hits knock
  the sight off line and enemy fire makes it twitch.

## Floodlight, later

- **More stash**: a second sidearm for bosses, a scope that slows the bracket you
  aim at.

## Lamplighter, later

- **More weather.** Fog that hides the dim arrows, or a lull where nothing blows
  for three turns, as other special days if Wednesday gets crowded.
- **A lamp that's hard to light:** an oil lamp that needs two turns beside it.

## Minnow, shipped since launch

- **A clear start.** On about one day in six, the second barracuda patrolled right by
  the start and ate a minnow that waited there, sometimes within a second. From 28
  December 2026, and in every practice reef, a beat by the start keeps at least
  52 px off it (out of sight), from the same random numbers, so nothing else about
  the reef changes. Older days are untouched, and the hi-score server moved to the
  new rules in the same change.

## Minnow, later

- **Night reef.** A dark day where only the glowing plankton near the minnow lights
  the way, and the barracuda's eyes shine.
