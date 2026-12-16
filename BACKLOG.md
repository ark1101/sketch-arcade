# Backlog

## The arcade, shipped

- **Home page:** an arcade floor you browse by dragging, scrolling or the keys, with
  a cabinet per game, each running an attract demo of its game.
- **Into the machine:** insert a coin and the view falls into the cabinet's screen;
  the game powers on like a CRT. Its arcade button zooms back out.
- **One folder per game** (`games/frame-job/`), and old Frame Job links redirect.
- **Coming-soon cabinets** spit your coin back out (all nine are playable now, but
  the code's still there for the next one).
- **Firebreak** is the second playable cabinet.
- **Snowplow** is the third, **Herd** the fourth, **Downhill Line** the fifth,
  **Ant Trail** the sixth, **Tide Moat** the seventh and **Minnow** the eighth.
- **Floodlight** is the ninth, and the first story game: a rail shooter with an
  extraction twist, four missions and a finale. Its cabinet shows missions cleared
  and best run, and each mission cleared prints tickets.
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
- **Top spot:** hold today's first place and the game's cabinet wears a gold crown,
  its screen says YOU #1, its card says so and the ticker brags about it.
- **Full-day bonus:** finish every daily puzzle on the same day for 25 more tickets.
- **Board housekeeping:** a rate limit on the submit function (20 tries a minute per
  address, stored only as a keyed hash for an hour), and a `hidden` flag to pull an
  entry off every board.
- **Mirror ball:** a prize that hangs over the floor and throws light everywhere.
- **Share pictures:** every daily game makes a framed PNG of the finished map, to
  save or share, like Frame Job's card.

## The arcade, later

- **Weekly board:** each player's best total across the week. Player ids are
  private, so it needs a security-definer function that sums by player and hands
  back only initials and totals, and a fair rule for Downhill's times (best five
  days of seven, say).
- **More prizes:** cabinet colour schemes, and a second cat that visits on weekends.

## Polish pass (researched 2026-12-16)

An audit of the whole repo: every page loaded on a desktop and a phone with
console errors, overflow, tap-target sizes and axe accessibility checks, plus a
read through the metadata, saves, deploys and docs. Pages load clean, with no
console errors and nothing wider than a phone. What's worth doing:

1. **Fresh code after every deploy.** Each page bumps `?v=` on its entry script by
   hand, but the modules it imports aren't versioned. GitHub Pages lets browsers
   keep files for ten minutes, so right after a deploy a returning visitor can get
   a new `main.js` with an old `board.js` and a broken page. Fix: an import map in
   every page that pins each module to a hash of its contents, written by
   `npm run stamp`, with a test that fails when a stamp is stale.
2. **Tests on every pull request.** There's no CI, so nothing runs the 128 tests
   (or catches a stale stamp) before a merge. Add a GitHub Actions workflow.
3. **Link previews.** Sharing is the point of the dailies, but no page has an
   `og:image`, so a shared link shows no picture. Add a 1200×630 preview per game
   (made from the game itself) and Twitter card tags.
4. **Copy that still says "draw".** The hub's title and description, the
   `package.json` description, the README's opening line and the Herd, Downhill
   Line and Minnow page descriptions still describe drawing a plan, but those games
   are played live now.
5. **One sound switch.** Muting the hub doesn't mute the games, and each game
   remembers its own setting. One arcade-wide switch, set from anywhere.
6. **Storage housekeeping.** Live games save every input, and each signed board
   keeps its share code. A daily player fills a good part of the browser's ~5 MB in
   a year, and then saves quietly fail. Trim saves older than 60 days to their
   scores (they still count everywhere; only the replay goes).
7. **A 404 page** that sends lost visitors back to the arcade.
8. **Accessibility.** The hub's content isn't in a `main` landmark, the hi-score
   strip's label doesn't match its text, and on phones the hub's dots (12×20 px)
   and every game's *How to play* link (17 px tall) are small to tap.
9. **Install and offline.** No web manifest or home-screen icons. The dailies run
   entirely in the browser, so a network-first service worker would let them be
   installed and played offline (the hi-score board excepted).
10. **README screenshots.** The repo page is all text; a picture of the floor and
    the games would say more.

Later:

- **Shared modules.** `pixel.js`, `rng.js`, `audio.js` and `store.js` exist in all
  nine games and have drifted apart. Folding the common parts into `arcade/` would
  make the next fix a one-place fix.
- **A browser smoke test in CI** that loads every page in Playwright and fails on a
  console error.
- **A licence.** The repo has none, so by default nobody else may reuse it. That's
  the owner's call.

## Other games to explore

Every game from the original list is built: Firebreak, Snowplow, Herd, Downhill
Line, Ant Trail, Tide Moat and Minnow (see the README). The arcade now has two kinds
of daily game: plan-then-watch (Frame Job, Snowplow, Ant Trail, Tide Moat: draw a
plan, watch it play out, redraw) and live (Firebreak, Herd, Downhill Line, Minnow:
steer in real time on a deterministic clock that records every input). A new game
should have a loop of its own rather than reskin one of those, and must still be
deterministic so the board can replay its runs.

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

- **More weather:** gusts that change the wind's strength mid-burn, or a second
  lightning strike.

## Snowplow, later

- **A call on the radio.** Halfway through the night, a tree comes down or a
  hospital calls for a street, and the rest of the route has to be redrawn, like
  Firebreak's wind shift.
- **Salt.** A limited load of salt that keeps a street clear of new snow.

## Herd, later

- **A stubborn sheep.** The black sheep wanders off on its own unless the dog
  keeps an eye on it.
- **Weather.** Rain makes the flock bunch up; a gusty day spooks them.
- **More fields.** Three gates, a stream with a bridge, or a lane between hedges.

## Downhill Line, later

- **Moguls.** A bumpy band that throws you in the air if you hit it fast, and you
  can't turn while you're flying.
- **Weather.** Flat light that hides the ice until you're on it, or fresh snow that
  slows the whole run.
- **Course types.** A giant slalom with wider gates and faster turns, or a super-G
  with only four gates and a big jump.

## Ant Trail, later

- **Two foods.** A second, smaller treat on the far side of the garden, worth a
  detour once the first runs low.
- **Ants that learn.** Trails that fade unless ants walk them, so a long detour
  weakens over the day.

## Tide Moat, later

- **Driftwood.** A plank washed up on the beach that you can drag into place as a
  dam, once per day.
- **A storm day.** Waves that come in at an angle, so one side of the castle takes
  the worst of it.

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

- **Shared hi-scores.** Raids are deterministic and already record their input, so
  the server could replay a full mission run to check its score, like the daily
  games. It needs a weekly or all-time board, since there's no daily seed.
- **More stash**: a second sidearm for bosses, a scope that slows the bracket you
  aim at.

## Minnow, later

- **Night reef.** A dark day where only the glowing plankton near the minnow lights
  the way, and the barracuda's eyes shine.
- **A turtle.** A big slow turtle on a path of its own that the school can hide
  beside, like a moving rock.
