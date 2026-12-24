# Sketch Arcade

A small pixel-art web arcade: nine daily games and one story game. Four of the
dailies have you sketch a plan and watch it play out, four you play live, and one
goes a turn at a time, with the wind taking its turn after yours. The story game is
a rail shooter in a drowned city. Every daily has a shared hi-score board, every run
can be shared and watched, and it all plays with a mouse, a finger or the keys.

**Play it:** https://ark1101.github.io/sketch-arcade/

![The arcade floor and its ten games](assets/preview/montage.png)

| Game | Status |
| --- | --- |
| **Frame Job**: a daily art heist. Draw the thief's route past the guards' flashlights. | Playable |
| **Firebreak**: a daily wildfire, fought live. Mark breaks for your crew, call in water drops, save the cabins. | Playable |
| **Snowplow**: a daily snowstorm. Route the plow, dig out the town, get the school bus through. | Playable |
| **Herd**: a daily sheepdog trial. Work the dog live, bark to turn the flock, and bring them into the pen. | Playable |
| **Downhill Line**: a daily ski race. Steer live through seven gates and race a friend's ghost. | Playable |
| **Ant Trail**: a daily ant colony. Lay one scent trail out and one home, and keep forty ants out of a traffic jam. | Playable |
| **Tide Moat**: a daily sandcastle. Dig trenches to steer a stream and hold back four rising waves. | Playable |
| **Minnow**: a daily reef. Steer a little fish home live, gather its lost family, and dart past barracudas and morays. | Playable |
| **Lamplighter**: a daily night, turn by turn. Light the town's lamps one step at a time while the wind blows them out, and stand in its way. | Playable |
| **Floodlight**: a story-mode rail shooter. Duck, shoot and loot your way through a drowned neon city, and choose when to get out. Four missions and a finale. | Playable |

## The arcade floor

The home page is a little arcade you walk along, not a menu.

- **Browse** by dragging or swiping the room, scrolling, the arrow keys, or the dots
  and arrows on the card. The room scrolls in parallax and each cabinet leans in
  perspective as it passes.
- **Today's round** (the button in the corner, or the end of any game) lists the nine
  dailies: what you've finished, what's left, how many days you've played in a row,
  and which machine is next. It shares the day as a line of text or as a picture, a
  wall of little cabinets with your scores under them. When you finish a game, its
  results have a button straight to the next one.
- **Every cabinet runs an attract demo** on its screen: a tiny looping preview of
  how its game plays, then a HI SCORE page with your best and today's score (for
  Floodlight, your best run and how many missions you've cleared). A gold star
  lights up on top of each cabinet once you've done its puzzle today. Each has its own
  figure on the roof, side art and neon on the wall behind it.
- **Insert coin** on a playable cabinet: the coin flies into the slot, the screen
  says CREDIT 1, and the view falls into the screen. The game powers on like an old
  CRT. Its arcade button (top left) zooms you back out of the same cabinet.
- **Coming-soon cabinets** spit your coin back out (every game is playable now).
- **Tokens.** Collect 3 free tokens a day from the change machine, and pick up the
  odd token someone dropped on the carpet.
- **Prize claw.** Spend a token, time the drop, and maybe win a plush for the prize
  shelf by the door. The machine holds 9 prizes a day.
- **Prize counter.** Every daily puzzle you finish prints 10 tickets, and so does
  every Floodlight mission you clear. Finish every daily puzzle on the same day for
  25 more. Every claw prize prints 5; new ones spill out of the counter's dispenser
  when you arrive (the ticket button top right walks you there). Tickets buy things
  for the arcade itself: a tuxedo, calico or grey cat, mint or sunset neon for the
  big sign, a starry or checkerboard carpet, a mirror ball for the ceiling, a
  fourth jukebox song, woodgrain or chrome finishes for every cabinet, and a
  weekend visitor: a fluffy white cat who naps on the machines on Saturdays and
  Sundays (poke her and she hops, like the house cat). Browsing a prize tries it
  on, so the cat changes coat in a puff while you look. Two are only sold in their
  month: winter woollies for the cat in December, and a pumpkin bed in October.
- **The seasons** dress the floor for free: snow in winter, blossom in spring, a warm
  evening in summer, falling leaves in autumn and pumpkins in October, and festive
  lights from December to Twelfth Night.
- **Jukebox** with three original chiptune songs (four, with the bonus one),
  synthesised in the browser.
- **And** a cat who naps on the cabinets, a neon sign you can poke, an LED ticker
  with your best scores, and rain on the door.

Sound starts with your first tap or key press, as browsers require. The speaker button
on every page goes from full to quiet to off, for the whole arcade at once. With reduced
motion turned on, the zooms, CRT effects and most of the animation are skipped.

## Run it

No build step and no dependencies. Serve the folder with any static server:

```sh
npm start            # python3 -m http.server 8000, then open http://localhost:8000
npm test             # node --test: determinism, level sanity, solvability, arcade layout
npm run stamp        # after changing any page, script or stylesheet (see below)
npm run smoke        # every page loads, every game plays, and it all works offline
npm run a11y         # axe's accessibility checks on every page
npm run previews     # remake the pictures link previews and the install prompt show
```

The last three drive a real browser, so they need Playwright, which the site itself
doesn't: `npm i --no-save playwright axe-core && npx playwright install chromium`.
They serve the site themselves, the way GitHub Pages does (`scripts/serve.mjs`), and
can't reach the hi-score board. All but the pictures run on every pull request.

**Stamps.** Browsers keep the site's files for ten minutes, so each page pins every
file it loads to a hash of that file's contents: `?v=<hash>` on its script and
stylesheet, and an import map for every module the script pulls in. Change a file
and its URL changes with it, so nobody gets half old code and half new right after a
deploy. The page also lists every module as a preload, so a browser asks for all of
them at once instead of finding them a round trip at a time. `npm run stamp` rewrites
the pages (it's quick and changes nothing if nothing changed); a test fails while any
stamp is stale.

**Install and offline.** `manifest.webmanifest` lets the arcade be added to a home
screen, and `sw.js`, a small service worker, keeps a copy of it on the device. Pages are
asked for afresh each time, so online visitors get the latest version; the files they
name never change, so those come straight from the copy, and a second visit opens at
once. If the network's gone, or hangs for three seconds, the kept page opens instead. A
page is only kept along with every file it names, so old and new code never mix. An
update brings along the games already on the device. After the first game, the other
games are fetched in the background too (about half a megabyte, once), so the whole
arcade works offline: everywhere but on mobile data, a slow line or with Data Saver on,
and in Safari and Firefox, which don't say, only once it's installed. Only the hi-score
board needs a connection.

To publish, turn on GitHub Pages for the repository (Settings → Pages → deploy from
a branch, root folder). The `.nojekyll` file keeps Pages from skipping any files.

### Special days

From Friday 18 December 2026, every daily game but Frame Job has a special day each
week: **Picnic Sunday** in Ant Trail (a sandwich worth double), **Gusty Monday** in
Firebreak (gusts that swing the wind round), **Black Sheep Tuesday** in Herd (a
sheep that won't flock), **Mogul Wednesday** in Downhill Line (bumps that throw you
in the air) and **Wet Wednesday** in Lamplighter (two showers drifting across town),
**Storm Thursday** in Tide Moat (a swell from one side), **Turtle
Friday** in Minnow (a turtle whose shadow is safe) and **Salt Saturday** in
Snowplow (salted streets stay clear). The hub's ticker and that cabinet's screen
say which one is on today.

The extra is part of the day's level, so everyone gets the same one and the
board checks runs with it. Days before the start never have one, and each extra
draws its own random numbers, so every old level and every old run stays exactly
as it was. Practice levels never have one.

### Layout

| Path | What's there |
| --- | --- |
| `index.html`, `arcade/` | The arcade floor (home page). |
| `games/<id>/` | One folder per game, each a standalone page: `games/frame-job/`, `games/firebreak/`, `games/snowplow/`, `games/herd/`, `games/downhill/`, `games/ant-trail/`, `games/tide-moat/`, `games/minnow/`, `games/lamplighter/`, `games/floodlight/`. |
| `assets/` | Shared fonts, icons and the preview pictures. |
| `scripts/` | The stamper, the browser checks and the preview pictures' camera. |
| `sw.js`, `404.html` | The service worker, and an out-of-order cabinet for lost links. |
| `supabase/` | The shared hi-score board's server function and database table. |

Old Frame Job links (`/#night/...`, `/#practice/...`, `/#endless/...`) redirect to
`games/frame-job/` with the same hash, so links shared before the move still work.

### How the arcade works

| File | Job |
| --- | --- |
| `arcade/games.js` | The cabinets: titles, marquees, colours, blurbs and which are playable. Also lays out the floor and the camera. Adding a game means adding its entry here and its folder under `games/`. |
| `arcade/screens.js` | The attract demos, one per game, each a pure function of time on a 38 × 32 screen, and the high-score page each playable cabinet wipes to between demos: today's leader on the shared board with their initials, or else your best, today's score, or a nudge to play. |
| `arcade/scene.js` | Paints the room in low-res pixel art: wallpaper, track lights, neon, carpet, cabinets, claw machine, prize counter, jukebox, change machine, the cats and plush toys, in whichever coat, neon, carpet and cabinet finish you've picked. Static parts are cached sprites. |
| `arcade/pixel.js` | Canvas helpers, easing, an 8 × 8 ordered dither, and two bitmap fonts (3 × 5 and 5 × 7). |
| `arcade/lib/` | Code every game shares, kept in one place: `rng.js` (seeded random numbers, dates and the common link format), `pixel.js` (canvases, colours, stable noise, easing, dither and the bitmap fonts) and `store.js` (saving and sharing). Each game's own `rng.js`, `pixel.js` and `store.js` imports from here and adds what's its own, so the games' modules read as before. |
| `arcade/lib/theme.css`, `fonts.css` | The look every game page shares: frames, header, buttons, the panel, the sheets, and the row of buttons docked at the bottom of a phone. A game's own `style.css` sets its colours and styles what no other game has. |
| `arcade/lib/parts.js`, `parts.css` | Two pieces every game uses: the button to the next machine, and the how-to-play sheet of four small moving pictures with the full rules folded away under them. |
| `arcade/lib/mixer.js`, `soundbutton.js` | The sound desk every cue goes through (one volume, a limiter, asleep while the page is hidden), and the speaker button. |
| `arcade/lib/today.js` | What today holds: which dailies are done and with what score, days in a row, and which machine is next. It only reads the games' own saves. |
| `arcade/round.js`, `daycard.js` | Today's round: the sheet, its words to share, and the day as a picture. |
| `arcade/season.js`, `decor.js` | What the time of year puts on the floor, and what gives each cabinet its own character. |
| `arcade/audio.js` | Sound effects and the jukebox sequencer, all synthesised with Web Audio. |
| `arcade/tidy.js` | Storage housekeeping: once a day is 60 days old, its live-game save and its signed board entry shrink to the score, so a year of daily play stays well inside the browser's storage. |
| `arcade/prizes.js` | The prize counter's catalogue and sums: tickets earned and spent, buying, wearing and trying on. Pure functions, tested. |
| `arcade/main.js` | The loop, camera and input, coins and the zoom into a cabinet, the claw game, tokens and tickets, the prize counter, the cat, and the info card. Saves tokens, prizes and purchases in `localStorage` under `arcade:`. |
| `arcade/hub.css` | The card, buttons and HUD, in the same pixel frames as Frame Job. |
| `arcade/board.js` | The shared hi-score board, used by the hub and every game: reading it, signing a run, initials, and the board sheet (its looks are in `lib/board.css`). A run that can't be sent, offline say, waits and goes up later. |
| `arcade/initials.js` | Which three-letter initials are allowed. The server uses the same file. |
| `arcade/specials.js` | The special days: which game gets which extra on which day of the week, from 18 December 2026. The games' level builders and the server use it. |

## Shared hi-scores

Every daily puzzle has a shared board that anyone visiting the arcade can see and
climb, and so does Floodlight's arcade run.

- **Signing:** finish today's puzzle on your first try and the results panel offers
  to sign the board with three-letter initials, arcade style. They're remembered, so
  after the first time your score signs itself. Retries and practice never count.
- **Reading:** the results panel shows your place; tapping it opens today's top ten
  and an all-time board. The hub's card shows each game's top three, its cabinet's
  HI SCORE page shows today's leader, and the ticker names each game's champ.
- **Watching:** every entry can be replayed, straight from its share code. Today's
  runs stay hidden in the hub until you've played that puzzle yourself.
- **The week:** the sheet's *Week* tab adds up each player's best five days of the
  Monday-to-Sunday week, so a steady week can beat one lucky day. Downhill Line
  ranks more days finished first, then the lowest total time. The hub's ticker
  names each game's leader for the week. Player ids never leave the database: the
  `weekly` function sums them there and hands back initials, totals and places,
  marking only your own row.
- **Your boards:** the sheet's *Yours* tab lists every day this browser signed for
  that game, with the place each run took. Hold today's top spot and the game's
  cabinet wears a gold crown and its screen says YOU #1.

### How it's kept honest

Scores live in a Supabase project (`kfttolqdsjzsqoffwfdc`). The page only ever
sends a run's **share code**, never a score:

1. `supabase/functions/submit` (an edge function) takes the game, day, share code,
   initials and an anonymous player id.
2. It rebuilds that day's level and replays the run with the game's own rules,
   `games/<id>/src/verify.js`, which use the same simulation the page plays. The score
   the replay earns is the score that's stored. A code that doesn't replay to a
   finished run is turned down. (Frame Job's routes get a second check in the
   function itself, so none can be drawn through a wall.)
3. Only today's puzzle is accepted (a day either side, for time zones), one entry
   per player per puzzle, and the exact same run can't be signed twice.
4. Floodlight has no daily puzzle, so its arcade run can be signed as often as you
   like and your best of the day stands. Each run's fights are seeded with the day,
   so a code copied from another day's board replays to a different (usually much
   worse) score. Its codes hold fifteen fights of input, so they may run to 40,000
   characters; the daily games' stop at 8,000.

Anyone can read the `scores` table (the page uses a publishable key that can only
read), but player ids stay hidden and only the function can write. The table and its
rules are in `supabase/migrations/`.

The function imports the games' rules from this repository **at a fixed commit**
(the long hash in each import in `supabase/functions/submit/index.ts`). If you change
how a game is generated or scored, a test fails until you point those imports at a
commit that has the change and redeploy the function (with the Supabase CLI,
`supabase functions deploy submit --no-verify-jwt`, or ask Claude). Old scores keep
the score they were given.

This keeps out faked scores, not bots: a program that solves the puzzle can still
sign it, like a very good player.

### Housekeeping

- **Rate limit:** each address gets 20 tries a minute at the submit function, since
  every try is a full replay. The address is the one Supabase's network saw, not the
  one a caller claims. Only a keyed hash of it is kept, for about an hour
  (`submit_attempts`, which only the function can touch).
- **Testing it:** `arcade/tests/submit.test.js` runs the function against a pretend
  database, so nothing is sent anywhere.
- **Pulling an entry:** for initials that slip past the list, or a bot, run
  `update public.scores set hidden = true where id = <id>;` in the Supabase SQL
  editor. The entry disappears from every board and stops counting towards places,
  but stays in the table, so that player can't sign the same puzzle again.

## Frame Job

Draw the thief's route through tonight's museum, slip past the flashlight beams,
lift the paintings, and get out the green exit. Everyone gets the same museum each
night. Practice mode builds a random one, and Endless keeps going until you're caught.

### How to play

- **Draw the route.** Drag from the thief, or tap where you want to go and the line
  finds its way round the walls. Drag a white point to move it, or drag the line to add
  a bend; draw back over your line to rub it out, or across it to replace that stretch.
  A red line hits a wall.
- **Wait.** Tap a point to wait there for 1, 2 or 3 seconds. Tap the thief to wait
  before setting off. In the entrance doorway nobody can see you.
- **Mind the beams.** Guards see only inside their flashlight beam, which lights
  exactly the floor they can see. Walls, plinths and display walls block it. A guard
  who glimpses you shows `?`; stay in the light and they turn to stare (`!`), and then
  you're caught.
- **Cameras.** From the second wing on, a wall camera may watch a gallery. It sweeps
  on a timer (its view is dotted in blue), can't hear you, and never turns to stare.
- **Locked doors.** Some walls have a second, padlocked door nearer the way on. Walk
  over the gold key in the gallery below and it opens for you. Without the key your
  route stops at the door. Guards can't see through it, open or shut.
- **Stay quiet.** Long straight lines build speed, and speed is loud (orange on your
  route). Nearby guards turn toward footsteps. Bends slow you down.
- **Read ahead.** Hover or drag along your route to see where every guard will be
  when you get there. **Watch** plays the guards' rounds.
- **Pauses.** The run pauses as you step into each new gallery, so you can redraw.
- **Who saw you.** The results list everyone who caught a glimpse of you: who, where,
  when and how sure they were. Press one to see that moment again.
- **Endless.** Wing after wing, one try each, until you're caught. Guards get a
  little quicker every wing (up to a cap), and each wing is checked by the solver
  before you see it. Your best run is saved.
- **Stuck?** After two failed runs of a wing, practice tries of it offer a hint: a
  safe way through the gallery you're in, found by the same solver the tests use.
- **Scoring.** Escape +150, paintings +100 to +300 each, and +4 for every second
  left of 45. Get caught and the wing scores 0. Only your first run of each wing counts.
- **Keys.** Arrows point at a spot, Space goes there or waits on a point, Shift with
  the arrows drags the line, Delete takes a point out. Enter goes, Backspace undoes,
  Esc clears and W watches the guards. The map is read out as you move over it.

Share links look like `#night/2026-12-15/838/HHTBCA…`: the same museum, your score
to beat, and your routes packed into the last part. A friend's game replays those
routes to check the score (a doctored number is ignored) and can play your run back
wing by wing. Practice links (`#practice/k3x9ab12/…`) carry the museum's seed the same way.

At the end of a night, **Picture** saves the three maps with your routes as a PNG,
and can film any wing as a GIF to share.

### How it works

Everything below lives in `games/frame-job/`.

| File | Job |
| --- | --- |
| `src/rng.js` | Seeded random numbers, dates and share links. The date is the seed. |
| `src/grid.js` | The 15 × 19 tile museum: walls, line of sight, collision. |
| `src/level.js` | Builds a night: three wings, each with three galleries chosen from layout templates (hall, divider, colonnade, sentry, alcoves, crossing, vault, staircase), doors, guards, cameras, locked doors and paintings. Content added after launch starts with the night of 2026-12-16, so earlier nights and their links replay unchanged. |
| `src/guards.js` | Patrols are timed loops, so a guard's position is a pure function of time. Guards also hear footsteps and turn to stare. |
| `src/thief.js` | Turns route knots into a path with rounded corners and walks it. Speed builds on straights and drops on turns. |
| `src/sim.js` | A fixed 60 Hz simulation of a whole attempt, recorded frame by frame and played back. It pauses at each gallery; resuming replays the committed choices from the start. |
| `src/editor.js` | Freehand strokes simplified (Ramer–Douglas–Peucker) into knots you can drag, insert, wait on and undo. Knots snap to a 1/64-tile grid. |
| `src/mend.js` | Keeps a hand-drawn route off the walls: finds the way round for a tap, and tidies a line that only clipped a corner. |
| `src/routes.js` | Whether the routes in a save or a friend's link are ones the game would have let you set off on. The hi-score server asks the same. |
| `src/moments.js` | Who saw the thief, where, when and how near they came to being sure, read off the frames of the run. |
| `src/words.js` | The map in words, for anyone steering by keyboard or listening to it. |
| `src/card.js` | The share picture: all three wings side by side with the route walked, under the night's score. |
| `src/clip.js`, `src/gif.js` | A wing's run as a looping GIF: frames from the renderer, a median-cut palette, and a small LZW encoder that stores only what changed. |
| `src/solver.js` | Plans gallery by gallery like a careful player: random waypoints and waits joined by grid pathfinding, keeping what slips through. The tests use it to prove every night can be beaten, and the game uses it for hints. |
| `src/codec.js` | Packs routes into a share link: about 3 characters per knot, exact on the 1/64 grid, in URL-safe base64. |
| `src/pixel.js` | Pixel-art basics: a 240 × 304 art grid (16 pixels per tile), colour helpers, stable noise and a tiny 3 × 5 bitmap font. |
| `src/building.js` | Paints each wing once: parquet, walls seen at a three-quarter angle with wallpaper and wainscot, rugs, plinths with sculptures, doorways and signs. |
| `src/light.js` | Light, pixel by pixel: a blue night everywhere, lamps and moonlight that never move, and the beams, cut to what each guard can see. |
| `src/art.js` | The paintings, each drawn from its title. |
| `src/sprites.js` | Guards and thief drawn in code, four facings with a four-frame walk, outlined and cached. |
| `src/render.js` | Composes each frame: dithered darkness with flashlight beams and lamps, people sorted by depth behind plinths and door frames, and the route, ghosts and markers on top. The small canvas is scaled up with square pixels. |
| `src/help.js` | The how-to-play pictures: a small wing of their own, played by the real rules. |
| `src/main.js` | Game flow, panels, input, saving and sharing. |

Saves keep only the routes you drew, never the results. On load the simulation
replays them, so a save can't disagree with the game.

`src/solver.js` (re-exported by `tests/bot.js`) plans gallery by gallery the way a player
does. The test suite uses it to check that every wing of the next 30 nights can be
escaped.

## Firebreak

Lightning has started a fire in the valley, and you run the crew fighting it. The
fire spreads while you work: mark breaks for the crew to dig, call in water drops,
and get ready for the wind to turn. Everyone gets the same valley each day;
practice valleys are random.

### How to play

- **Mark the breaks.** Drag across the map to mark cells. Your crew digs them one
  after another, in the order you marked them, a few cells a second, while the fire
  burns. Fire can't cross a dug trench. Start a drag on a marked cell to unmark it.
  You can mark the first breaks before you send the crew in.
- **Shovel.** One shovel's worth of digging for the whole fire. Pines cost twice as
  much as meadow or scrub and take twice as long. A cell that's next to the flames
  when the crew reaches it is too hot to dig, and they pass it by. Marked cells the
  crew won't reach in time turn red.
- **Water drops.** Twice a fire, call in a drop (the button, right-click, or W on
  the keyboard cursor). It lands a moment later, puts out what's burning under it
  and soaks the ground round it so it can't catch for half a minute.
- **Read the wind.** The arrow in the corner shows where the wind blows. Fire races
  downwind, creeps sideways and barely moves against the wind. A dotted orange line
  shows where the fire will be in 15 seconds if you give no more orders.
- **Fuel.** Meadow catches fast and burns out fast, scrub is slower, and pines are
  slow to catch but burn long and hot. Rock, water and dirt tracks don't burn.
- **Embers.** In a strong wind, burning pines and cabins throw embers straight
  downwind over a one-cell gap. A two-cell break holds.
- **The wind turns** 15 seconds after you arrive, every time. The bar over the map
  counts down to the next change.
- **Scoring.** Up to 1000 points for the share of the valley still green, plus 150
  for each cabin saved. Only your first fight of the day counts.
- **Hints.** After a practice fight, or once today's fight has counted, *Watch a
  hint* shows the crew boss (the game's own bot) fighting the same valley.
- **Keys.** Arrows move a cursor on the map, Space marks, Shift with an arrow marks as
  you go, U takes your last stroke back, W calls a drop, Enter sends the crew in, 1, 2
  and 4 set the speed, and Esc or P pauses. Leaving the tab pauses too, and a reload
  picks up where you were.

Share links look like `#day/2026-12-15/1118/2~hjBA…`: the same valley, your score to
beat, and every order you gave, tick by tick. A friend's game replays the fight to
check the score and can play it back. The share text includes a 5 × 6 emoji map of
what burned.

### How it works

Everything below lives in `games/firebreak/`.

| File | Job |
| --- | --- |
| `src/land.js` | The 30 × 38 grid, the kinds of land, and a 4-connected line walk. A 4-connected break always stops a fire that spreads to all eight neighbours. |
| `src/valley.js` | Builds a day's valley from its seed: two octaves of noise cut into meadow, scrub and pine, a river or pond, rock outcrops, the strike, the two winds, and cabins with dirt tracks. Cabins go where a trial burn of the bare valley reaches them, and a valley where the fire would fizzle or spare most cabins is redrawn. |
| `src/fire.js` | The fire, in whole numbers at 30 ticks a second. Each burning cell sends heat to its neighbours, weighted by the wind; a cell catches when its heat passes what its fuel needs, burns for a while, then goes out. Ground soaked by a water drop takes no heat until it dries. The fire has an 8-second head start before you can act. |
| `src/crew.js` | The live fight: the crew's queue of marked cells, digging one shovel-load every 6 ticks, passing over cells that are too hot or past the shovel, water drops that land 1.5 s after the call, and the order log (`[tick, kind, cell]`) that replays a fight exactly. |
| `src/solver.js` | A greedy planner that tries short straight breaks near where the fire is heading and keeps the best, and `fight`, which hands that plan to the crew live and calls the drops. The tests use it to check that fighting pays on every valley. |
| `src/codec.js` | Packs the order log into a share link after a `2~` version mark: each order is the ticks since the last one, its kind and the step to its cell, as varints. Codes from the old two-phase game are refused. |
| `src/paint.js` | The ground, painted once per valley with nudged cell edges and shorelines, and the sprites: pines, snags, cabins, flames, scorch, trenches, glow and smoke. |
| `src/render.js` | Composes each frame: scorch, trenches and soaked ground, then trees, cabins and flames row by row, smoke and embers, evening light and the fire's glow, and the overlays (forecast, too-hot ring, marked cells, the crew, incoming drops, wind streaks, the wind rose). |
| `src/wind.js` | What the wind is about to do, for the bar over the map. |
| `src/review.js` | How a finished fight went: what the fire cost and when, and what was left unused. Worked out by playing the orders again. |
| `src/howto.js` | The how-to-play pictures. |
| `src/main.js` | Game flow, orders, pausing, panels, saving and sharing. |

Saves keep the order log and how far the fight got, and the fight is rebuilt by
replaying it. A daily run finished on the old two-phase game keeps its score.

## Snowplow

It snowed all night. You have one plow, from 4:00 until the school bus leaves at
7:00: plan its route to dig out as much of town as you can. Everyone gets the same
town each day; practice towns are random.

### How to play

- **Draw the route.** Drag from the plow along the streets. Tap any corner to drive
  there the quickest way, drag back along your line to take streets off it, or drag
  from any corner on your line to redraw it from there. With a mouse, hovering a
  corner previews the way there and when you'd arrive.
- **Time.** A clear road takes 2 minutes, snow 4, and deep drifts 6. The snow keeps
  falling, so unplowed streets get slower as the night goes on, and cleared ones
  slowly fill back in. Each day's storm has its own shape: easing off, getting
  heavier, steady, or in squalls.
- **Fuel.** Every street uses a block of fuel. Passing the gas station fills the
  tank, which takes 3 minutes.
- **Scoring.** 10 points for every home on a street you clear, 40 for each of the
  three early shifts whose street is open by the time on their tag, and 150 if the bus
  finds cleared streets all the way from its garage to school at 7:00. The board shows
  the score of the route as drawn, so you can tune it before you start, and it checks
  with you if the bus can't get through or there's plenty of night left.
- **The radio.** From 1 January 2027, and in every practice town, the depot calls at
  5:30. Either a tree has come down across the bus's way and nothing gets past it, or
  an ambulance needs a street opened by 6:20, for 100 points. The plow stops at the
  next corner: what it's driven is done, but you can redraw the rest before you carry
  on. Leaving the page doesn't get the night back. After your first run you know
  what's coming, so *Try again* plans the whole night at once.
- **Then watch.** The plow drives the route with the clock running, houses light up
  as their street is cleared, and at 7:00 the bus sets off, or gets stuck.
- **Keys.** Arrows drive one street, Backspace takes one back, Ctrl+Z undoes, and
  Enter starts the plow.

Share links look like `#day/2026-12-15/630/As…`: the same town, your score to beat,
and the route, two bits a street. The share text includes a 6 × 4 emoji map of the
cleared streets.

### How it works

Everything below lives in `games/snowplow/`.

| File | Job |
| --- | --- |
| `src/town.js` | Builds a day's town from its seed: a 7 × 9 grid of corners with a few streets closed (never leaving a dead end or a cut-off corner), houses in a pinwheel of four lots per block, the depot, bus garage, school and gas station, drifts, the storm, and the three early shifts at sensible distances from the depot. |
| `src/plow.js` | The night in whole minutes: how deep each street is at any moment, how long it takes to drive, fuel and refuelling, the bus's way to school, and the score. A route is a list of directions, so it replays exactly. |
| `src/solver.js` | A greedy driver that keeps heading for the best value per minute while keeping enough fuel to reach the gas station. The tests use it to check that every town lets the bus through, and still leaves plenty to beat; in the game it's the night crew, whose route the results compare with yours. |
| `src/plan.js` | Reads a plan: how a street looks at a given minute, who gets out in time, what the bus still needs, and, once the night's over, what would have scored more. |
| `src/codec.js` | Packs a route into a share link: a two-character length, then three moves per character. |
| `src/paint.js` | The town, painted once per day: drifted snow, yards, houses, pines, snowmen and the four buildings, plus a plowed copy of every street with its snowbanks, and the sprites for the plow and the bus. |
| `src/render.js` | Composes each frame: the streets cleared so far (the one being plowed revealed up to the blade), fresh snow settling on them, lit houses, the plow and bus, night light warming to dawn at 7:00, chimney smoke, falling snow, and the route overlays. |
| `src/howto.js` | The how-to-play pictures: a small town of their own, driven by the same code. |
| `src/main.js` | Game flow, route drawing, panels, saving and sharing. |

## Herd

Twelve sheep graze at the bottom of the field. Bring them through two gates and
into the pen at the top, steering only the sheepdog. Everyone gets the same field
each day; practice fields are random.

### How to play

- **Work the dog live.** Hold the mouse button or a finger on the field and the dog
  runs to it (just above your finger, so you can see her); let go and she lies down.
  Fences stop sheep, not the dog. Arrows or WASD steer her too. The clock starts when
  she does.
- **Bark.** Space, the right mouse button, a second finger or the Bark button pushes
  away every sheep near her and puts the wind up them. She needs 2½ seconds between
  barks.
- **The flock.** Sheep run from the dog once she's inside the dotted circle, try to
  stay together, and match each other's pace. Come at them from behind to drive
  them on, from the side to turn them. Alarm spreads through the flock, so a scare
  at the back moves the front.
- **Pause** with Esc or P. A daily run that's interrupted (a reload, a closed tab)
  picks up where it stopped.
- **Scoring.** 100 points for every sheep in the pen. Pen all twelve and every
  second left of the 2½ minutes is worth 5 more. Only your first try of the day
  counts.
- **Keys.** Arrows or WASD run, Space barks, Esc or P pauses.

Share links carry the input log of the whole run (`#day/2026-12-15/1610/2~C0Ek…`),
so a friend's game replays it to check the score and can play your trial back.
Herd used to be a draw-the-path game; links and board entries from that version
start without `2~` and are no longer replayed. The share text is
a row of sheep: one for each penned, a cloud for each stray.

### How it works

Everything below lives in `games/herd/`.

| File | Job |
| --- | --- |
| `src/field.js` | Builds a day's field from its seed: the pen, two tilted fences with gates on opposite sides, the flock's start, and a pond, trees, rocks and bushes kept clear of the gates. Uses squared distances only, so every browser builds the same field. |
| `src/flock.js` | The flock at 30 ticks a second: running from the dog, separation, cohesion and alignment, alarm that spreads and fades, grazing wander, and collisions with fences and obstacles. Only `+ - * /` and `sqrt`, so a run replays exactly from its input log. Also the dog's commands and bark, the recorder that keeps the log small, gates, and the score. |
| `src/solver.js` | A plain sheepdog bot that plays live through the same recorder as you: it circles behind the flock, walks it toward the next gate, settles and re-plans. The tests use it to check that every field can be penned. |
| `src/codec.js` | Packs the input log into a share link: a `2~` version mark, then per entry the tick gap and kind in one varint and zigzag-coded steps for each new target. |
| `src/paint.js` | The field, painted once per day: mown grass, flowers, the pen with its straw and trough, the pond, fences with open gates, trees, rocks and bushes, and the sheep and dog sprites in four directions. |
| `src/sprites.js` | The flock and the dog, from the side, the front and the back. |
| `src/render.js` | Composes each frame: everything sorted by depth, running legs and bobbing wool, dust, drifting cloud shadows, where the dog's heading, her reach and bark, the next gate's chevrons, and sheep names on hover. |
| `src/steer.js` | Turns a pointer into orders for the dog. Nothing in it changes a rule. |
| `src/strays.js` | Who's gone off on their own, only for pointing them out. |
| `src/report.js` | The results in words: where the time went, and what would have scored more. |
| `src/howto.js` | The how-to-play pictures. |
| `src/main.js` | Game flow, live input (pointer, keys, bark), pause and resume, replays, panels, saving and sharing. |

## Downhill Line

A live ski race against the clock. Steer the skier from the start hut through seven
gates to the finish, and the lowest time wins. Everyone gets the same mountain each
day; practice runs are random.

### How to play

- **Steer live.** Hold the mouse button or a finger where you want the skier to go,
  or use ← and →: there are seventeen headings, from straight across the hill to
  straight down it. A countdown starts the clock.
- **Tuck and brake.** Hold ↓ (or Tuck, or the right mouse button) to tuck: faster, but
  the edges hold less. Hold ↑ (or Brake) to snowplough. On a touch screen steer with
  one thumb and tuck or brake with the other; a finger held well ahead tucks too.
- **Speed.** The skier speeds up pointing down the fall line and slows going across
  it. Steep pitches have tightly packed contour lines and darker snow; flats have
  none, so carry your speed into them.
- **Turning.** The faster you go, the wider you turn. Ask for a sharp change of
  heading and the skis come round in a skid that sprays snow and scrubs off speed.
  Ice barely holds an edge, and deep powder slows you right down.
- **Falls.** A tree, a rock or the safety net puts you down for a second and a half.
- **A time to beat.** Every course has one: a forerunner's to start with, then your own
  best, or a friend's. Two splits show the gap, and the results show where the time
  went. Esc or P pauses, and a daily run that's interrupted picks up where it stopped.
- **Gates.** Pass between the two flags, in order. A missed gate adds 10 seconds,
  which is more than any shortcut can save.
- **Keys.** ← → steer, Space points straight down, ↓ tucks, ↑ brakes, Enter drops in,
  Esc or P pauses.

Share links carry the run's input log (`#day/2026-12-15/1281/2~C0Ek…`), so a
friend's game replays it to check the time, and then **races your ghost**: a faint skier going
down beside theirs, with split times showing how far ahead or behind they are. Ski
again and you race your own best. The share text is a row of gates: a flag for each
one made, a white square for a miss. Downhill used to be a draw-the-line game; links
and board entries from that version have no `2~` mark and are no longer replayed.

### How it works

Everything below lives in `games/downhill/`.

| File | Job |
| --- | --- |
| `src/course.js` | Builds a day's mountain from its seed: the piste and its nets, the slope profile with steep pitches and a flat, seven gates that swap sides, two splits, ice near the gates, powder by the edges, and trees and rocks kept off the fair line and out of the gates. |
| `src/ski.js` | The skier at 30 ticks a second: turns toward the heading you ask for as hard as the snow's grip allows at that speed (a sharp change skids), tuck and snowplough, gravity along the skis, snow friction and air drag, falls, gates, splits and the finish time to a fraction of a tick. Also the input recorder and log replay. Only `+ - * /` and `sqrt`, so a run replays exactly from its log. |
| `src/solver.js` | A plain racer that plays live through the same recorder: it points at the next gate, looks a second ahead for a fall or a miss and turns away from trouble, tucks on the straights. The tests use it to check that every course can be skied. |
| `src/pace.js` | How a run measures up: who to compare it with, the clock at every height of the hill, and where the time went and why. |
| `src/steer.js` | What a held finger or mouse button asks of the skier. |
| `src/codec.js` | Packs the input log into a share link: a `2~` version mark, then each entry's tick gap and command as one varint. |
| `src/paint.js` | The mountain, painted once per day: groomed corduroy, contour lines, the forest beyond the orange nets, ice and powder, the start hut, the timing posts and the finish line. |
| `src/skier.js` | The skier in every pose: standing, tucked, ploughing, wobbling, in the air, down in the snow or cheering. |
| `src/render.js` | Composes each frame: tracks cut into the snow (wider where you skidded), gates with flapping flags, trees, the skier leaning into turns, the ghost, the chairlift going up and down, the crowd cheering at the finish arch, snow spray and falling snow. |
| `src/steps.js` | The how-to-play pictures. |
| `src/main.js` | Game flow, live input (pointer, keys, hold buttons), the countdown, pause and resume, the ghost, replays, panels, saving and sharing. |

## Ant Trail

An ant colony against the sunset. Draw a scent trail from the nest to the food and
another back home, and forty ants carry crumbs along them until the sun goes down.
The most crumbs wins. Everyone gets the same garden each day; practice gardens are
random.

### How to play

- **The trail out.** Drag from the nest at the bottom of the garden to the food at
  the top, then send them out. Ants leave one after another and follow your scent,
  wobbling a little as they go. A trail drawn backwards is turned round for you.
- **The trail home.** When the first ant reaches the food, the garden pauses: draw
  the way back to the nest. Ants carry a crumb home, drop it in the mound, and head
  out again.
- **Traffic.** An ant slows down behind other ants, and slows right down for ants
  coming the other way. Each row of pebbles has a narrow, a middle and a wide gap,
  so two trails through the same narrow gap turn into a queue. Grass is slow going.
- **The beetle** walks to and fro on its beat. Any ant it meets is bowled over and
  drops its crumb.
- **Rain.** A shower comes partway through. The dotted circles show where the new
  puddles will form, and the garden pauses so you can redraw either trail.
- **Before you send them.** The panel says when the first ant will arrive, where they'd
  queue and where they'd get stuck, and the button turns to *Go anyway* if none would
  get through.
- **Keys.** Arrows move the pen, Space starts the trail, bends it and finishes it,
  Backspace takes a bend back, Delete clears, T swaps trails after the rain, and Enter
  sends the ants.

Share links carry both trails and every redraw (`#day/2026-12-15/183/o…~h…`), so a
friend's game replays them to check the haul and can watch your colony at work. The
share text is a row of the day's food, one for every 20 crumbs. The results show what
held the ants up, and a better way if the game has found one.

### How it works

Everything below lives in `games/ant-trail/`.

| File | Job |
| --- | --- |
| `src/field.js` | Builds a day's garden from its seed: the nest and the food, two tilted rows of pebbles each with a narrow, a middle and a wide gap, loose pebbles, twigs, grass, a puddle, the beetle's beat, the time of the shower and the puddles it leaves. |
| `src/colony.js` | Forty ants at 30 ticks a second: each one joins the nearest point of its trail, follows it a little way ahead with a wobble, slows for ants ahead and more for ants coming the other way, and is pushed out of pebbles and puddles. Also the beetle, the crumbs and the pauses. Only `+ - * /` and `sqrt`, so a game replays exactly from its trails. |
| `src/solver.js` | A plain forager that finds both trails with A* on a coarse grid, steering clear of the beetle and keeping the way home apart from the way out. The tests use it to check that every garden can be played. |
| `src/insight.js` | What the ants could tell you: where a trail runs into trouble, when the first would get there, and, once it's over, what held them up and what does better. |
| `src/pen.js` | A trail while it's being drawn, by mouse, finger or keys, and words for what's under the pen. |
| `src/codec.js` | Packs the trails, and which pause each was drawn at, into a share link. |
| `src/paint.js` | The garden, painted once per day: soil, grass tufts, leaves, twigs, pebbles, the puddle, the nest mound and the food. |
| `src/render.js` | Composes each frame: the scent trails as faint bands with drifting specks, the ants and their crumbs, the beetle, the rain and its splashes, the puddles growing in, and the evening light. |
| `src/steps.js` | The how-to-play pictures. |
| `src/main.js` | Game flow, drawing both trails, the pauses, panels, saving and sharing. |

## Tide Moat

A sandcastle against the tide. Someone built it right where a stream runs down the
beach, and four waves are coming, each higher than the last. Dig trenches to steer
the water away, and keep as much of the castle standing as you can. Everyone gets
the same beach each day; practice beaches are random.

### How to play

- **Dig.** Drag to dig a trench. The sand from it is heaped into a wall along the
  side facing the castle, so one stroke makes a channel and a wall. You get some
  digging before each wave (the spade bar), and what you don't use carries over.
- **The stream** runs all the time. Water runs downhill, and the faint contour
  lines show which way that is: a trench that keeps going downhill carries the
  stream away, but if it pools against the castle, the castle melts.
- **The waves.** Before each wave, stripes on the sand show how far its biggest surge
  will reach, dots show where the stream will run, and two lines say which side of the
  castle is in danger. They change as you dig. A wave comes over a wall only if it's
  higher than the wall, so the low gully below the castle is the weak spot. Dig a
  second trench beside a wall to heap it twice as high.
- **Sand wears.** Water beating on a wall wears it down, the same way it eats the
  castle, so walls dug early take more of a battering.
- **Keys.** Arrows move the spade (Shift for longer steps). Space starts a trench and
  sets a bend, Enter digs it, Backspace takes back a bend and Esc drops it. Ctrl+Z
  undoes a trench, and Enter with none on the go sends in the next wave.

Share links carry every trench and the wave it was dug before
(`#day/2026-12-15/93/CGB2…~~BeD…~BeD…`), so a friend's game replays the whole tide
to check the score and can watch it. The share text is a row for the four towers
and the keep: standing, slumped or washed away. A reload keeps the trenches you've
drawn, and the results say which wave did the damage, and where.

### How it works

Everything below lives in `games/tide-moat/`.

| File | Job |
| --- | --- |
| `src/beach.js` | Builds a day's beach from its seed on a grid of 4 × 4 pixel cells: the sand sloping to the sea, dunes, gentle humps and hollows, the stream's gully, rocks, a rock pool, the castle (four towers, walls, a courtyard and a keep) standing in the gully, and the heights of the four waves. Also works out which cells a stroke digs and where its wall goes. |
| `src/tide.js` | The water at 30 ticks a second. Each cell passes a share of any difference in water level to its neighbours; the sea floods every cell it can reach below its level, so a wave tops a wall exactly when it's higher; the stream pours in at the top and the sand soaks a little up. Water standing against the castle or a wall washes sand away, faster where it's moving. Only `+ - * /` and `sqrt`, so a tide replays exactly from its trenches. |
| `src/solver.js` | A plain beachcomber: a trench from the stream round the castle, then a wall in front of it, doubled. The tests use it to check that every beach can be saved. |
| `src/plan.js` | Works out a trench before it's dug: how far the spade will go, where the stream will run and what the next wave will touch, by running the real rules on copies. |
| `src/report.js` | Keeps an eye on a tide as it runs: which wave took how much of the castle, from which side. |
| `src/codec.js` | Packs the trenches, wave by wave, into a share link. |
| `src/paint.js` | The beach, painted once per day: sand shaded by its slope with dotted contour lines, damp sand and ripples, dunes with marram grass, a sand fence and a plank bridge, rocks with barnacles and weed, shells, a starfish and footprints. |
| `src/surface.js` | The beach put together pixel by pixel from the tide's grid: trenches, walls, water, foam and the castle. |
| `src/sprites.js` | The builder, the crab, gulls, flags, bucket and spade, and the badges the plan puts up. |
| `src/render.js` | Composes each frame pixel by pixel from the grid: trenches and walls, clear shallow water and deep blue sea with foam at every edge, swell rolling in and ripples running with the stream. Then the castle as columns of sand that slump where the water eats them, its flag, the bucket and spade, a crab on the waterline, gulls, spray and the forecast line. |
| `src/howto.js` | The how-to-play pictures. |
| `src/main.js` | Game flow, digging and the spade, the waves, panels, saving and sharing. |

## Minnow

A little fish a long way from home. Its anemone is at the top of the reef, two coral
ridges stand in the way, and five of its brothers and sisters are lost along the
route. Steer it home live and bring back as many as you can. Everyone gets the same
reef each day; practice reefs are random.

### How to play

- **Steer live.** Hold the mouse button or a finger on the reef and the minnow
  swims to it; let go and it hovers. Arrows or WASD work too. It's a little slower
  through kelp and slides along coral it can't pass: each ridge has three gaps,
  narrow to wide.
- **Dart.** Space, the right mouse button, a second finger or the Dart button gives
  a quick burst that takes the whole line with it. Then it needs three seconds.
- **Gather the family.** Swim close to a lost fish and it joins the line, following
  exactly where the minnow went, evenly spaced. A long line takes a while to get
  past danger.
- **The barracuda** patrols a beat. It sees fish out in the open ahead of it, tenses for
  half a second with a **!**, then lunges. Red stripes are where you can be caught;
  kelp, the silver shoals that loop slowly round the reef, and a dart keep you safe.
  The start is always safe to wait at: from 28 December 2026 no beat comes within
  sight of it.
- **Morays** live in holes by the gaps, and snap at any fish that passes inside their
  striped patch. A long line takes longer to get past.
- **Pause** with Esc or P. A daily swim that's interrupted picks up where it stopped.
- **Score.** A hundred for each fish home, and a point for each second to spare.
- **Keys.** Arrows or WASD swim, Space darts, Esc or P pauses.

Share links carry the swim's input log (`#day/2026-12-13/442/2~CWEe…`), so a
friend's swim replays exactly to check the score and can be watched. Minnow used to
be a draw-the-path game; links and board entries from that version have no `2~`
mark and are no longer replayed. The share text is a fish for each one home, a bone for
each one eaten.

### How it works

Everything below lives in `games/minnow/`.

| File | Job |
| --- | --- |
| `src/reef.js` | Builds a day's reef from its seed: two ridges of coral heads with three gaps each, boulders, the start and the anemone, moray holes beside a gap in each ridge, kelp beds, the barracudas' beats (from 28 December 2026, one by the start keeps out of sight of it: `CLEAR_FROM`), shoals looping on fixed tracks, and the five lost fish, two or one to a section. Also the coral collision test. |
| `src/swim.js` | The swim at 30 ticks a second. The minnow swims to where you point, slides along coral and darts; its wake is marked every 1.1 px and every fish in the line sits eight marks behind the one in front. Lost fish join when the line passes close. Barracudas patrol, spot, wind up and lunge in a straight line; morays wait, wind up and strike. Also the input recorder and log replay. Only `+ - * /` and `sqrt`, so a swim replays exactly from its log. |
| `src/solver.js` | A* across the reef with extra cost near morays and barracuda beats and less in kelp, tried for every subset of the lost fish, then swum live through the same recorder as you. The tests use it to check that every reef can bring most of the family home. |
| `src/codec.js` | Packs the input log into a share link behind a `2~` version mark. |
| `src/paint.js` | The reef, painted once per day: sand tinted by the water, ripples, seagrass, brain coral, staghorn, plate coral and sea fans, boulders, shells and the anemone's rock. |
| `src/sprites.js` | The reef's animals as little pictures, turned to 32 headings. |
| `src/water.js`, `src/effects.js` | The life in the water (light, plankton, bubbles, swaying kelp), and what happens for a moment and is gone (sparks, rings, floating words). |
| `src/render.js` | Each frame: rolling caustic light, bubbles, swaying kelp, the anemone, silver shoals, the lost fish, the line of minnows wagging along the trail, barracudas and morays with their tells, where you're steering, the dart and its cooldown, and the red stripes where you can be caught. |
| `src/steer.js` | How a pointer becomes somewhere to swim. |
| `src/family.js` | Names for the lost fish, what became of everyone, and what there was still to score. |
| `src/help.js` | The how-to-play pictures and the legend. |
| `src/main.js` | Game flow, live input (pointer, keys, dart), pause and resume, replays, panels, saving and sharing. |

## Lamplighter

A town of eight gas lamps, and a long windy night. Light them at dusk and keep as
many burning as you can until dawn. It goes a turn at a time: you take one step,
then the wind takes its turn, and you can see every gust coming. Everyone gets the
same town and the same wind each day; practice towns are random.

### How to play

- **One step a turn.** Step north, south, east or west, or wait. Her pole lights the
  lamp she's standing at and any lamp right beside her. The night is 36 turns, from
  6 PM to 6 AM.
- **Then the wind.** Each gust blows in from the edge of town along one street and
  puts out every lit lamp in its way until it hits a house. Water doesn't stop it.
  The wind gets up as the night goes on, and the side it mostly blows from changes
  every three hours.
- **You can see it coming.** Signs at the edge of town show the next two winds: **1**
  blows after your next step, **2** after the one after that. Lamps about to go out are
  marked **!**, and a flame or a shield marks a step that lights a lamp or saves one.
- **Stand in the way.** A gust stops at her, so the lamps behind her and the one
  she's at stay lit.
- **Glow.** After each turn, every lamp still burning adds one, so light them early
  and keep them lit. Eight lamps burning all night would be 288.
- **Wet Wednesday.** Two showers drift across town, a tile a turn. Lamps under the
  rain go out, except the one she's standing at.
- **Keys.** Arrows or WASD step, Space waits. Or tap a street, or swipe. In a practice
  town, U takes a step back; never in the daily.

Share links carry the night's moves (`#day/2026-12-16/142/1zzneen…`), one letter a
turn, so a friend's night replays exactly to check the score and can be watched at
one, two or four times speed. The share text is a lit bulb for each lamp burning at
dawn and a dark one for each that isn't.

### How it works

Everything below lives in `games/lamplighter/`.

| File | Job |
| --- | --- |
| `src/town.js` | Builds a day's town from its seed on a 7 × 9 grid: streets carved from a few long lines, alleys and a square, sometimes a canal with bridges, the lodge where she starts, and eight lamps on streets the wind can reach, none side by side or corner to corner. Then the whole night's wind: how many gusts each turn and from which side, picking only streets with a lamp in reach and never the same one two turns running. Also Wet Wednesday's showers and where a gust's path stops. |
| `src/night.js` | The rules: a step, lighting, every gust and shower, and the glow. Whole numbers only, so a night replays exactly from its moves. Also what the next turn's wind would put out from any tile, which the telegraph draws. |
| `src/solver.js` | A beam search over the night (where she is and which lamps are lit), and a stroll bot that walks to the nearest dark lamp and ignores the wind. The tests check that reading the wind beats strolling by a clear margin every day. |
| `src/hints.js` | What a step would do, for the marks on the map. It only asks the rules. |
| `src/report.js` | The night in words and numbers: how many lamps burned each turn, what put them out, and a step that would have scored more. |
| `src/codec.js` | The night's moves behind a `1` version mark. |
| `src/verify.js` | Replays a code and returns its glow; the hi-score server uses it. |
| `src/paint.js` | The town, painted once per day: cobbles, terraced roofs with chimneys and skylights, the canal and bridges, the field round the edge; and the lamp posts, the lamplighter and her pole, and the rain clouds. |
| `src/light.js` | Light: the hour tints the town, and every burning lamp paints its own warm patch, down the streets it can see and no further than the walls. |
| `src/sprites.js` | The lamplighter, the cat on the roof and the birds at first light. |
| `src/render.js` | Each frame: the sky darkening, then paling towards dawn, a darkness layer with a pool cut out round every lit lamp and her pole, warm light added back, the wind's signs and paths, the lamps in danger, where she can step, and the gusts, puffs of smoke and sparks as each turn plays out. |
| `src/howto.js` | The how-to-play pictures. |
| `src/main.js` | Game flow, a turn's animation, input (keys, taps, swipes and the pad), replays, panels, saving and sharing. |

## Floodlight

Saint Brine, twelve years after the sea wall broke. The high city kept its feet
dry; the low city went under, and TIDEWATCH, the machine that runs the flood
defences, shut the drain gates and never opened them again. You are Wick, a
salvage runner. Juno flies you in and gets you out under the Moth's floodlight;
Mags buys what you bring back to the Lantern, her floating market. Then a Hookjaw
crew turns Lantern Row over looking for something, and the job gets bigger.

It's a rail shooter: the camera carries you from fight to fight, and you shoot,
duck and reload. It's also an extraction game: every area pays more than the last,
and you decide when to stop pushing your luck.

| Mission | Where | Areas | Boss |
| --- | --- | --- | --- |
| 1. Lantern Row | Night market on the canals | Canal approach (on a skiff), the night market, the parking deck | The Heron, a TIDEWATCH searchlight drone |
| 2. The Drowned Line | The flooded subway | Platform 9, the tunnel run (on a maintenance cart), the signal room | Ratchet, in a harbour-steel rig |
| 3. Glasshouse | The drowned aquarium | Jelly hall, shark tunnel, the deep tank | The Bailiff, a walker as tall as the tank |
| 4. Meridian Spire | The tower over the high city | The atrium, the server floor, the helipad | Gaff, a gunship |
| Finale. The Long Wall | The sea wall, in a storm | The wall walk (on the maintenance tram), the pump house, the gate crown | The Warden, TIDEWATCH's own crane |

At the end you hold the key to the drain gates, and the story has two endings.

### How to play

- **Shoot**: aim and click, or tap where you want to shoot on a phone; a tap just beside
  a target counts as a tap on it. On a keyboard the arrows aim and Enter fires.
- **Duck**: hold Space, Shift, S or the right mouse button (or the big DUCK pad on a
  phone; there's a tap-to-toggle setting in How to play). You can only be hit while
  standing, and staying down a moment reloads.
- **Read the brackets.** A bracket closes on anyone about to fire. When it turns
  red, get down or take them out first. Rockets can be shot out of the air.
- **The clock** only runs while there's shooting, and every fight you clear adds
  time. If it runs out, Juno has to leave without you.
- **Salvage**: shoot crates open before the fight ends. Salvage pays x1 in the
  first area of a mission, x1.5 in the second and x2 in the third.
- **Pickers** in green are just scavenging. Shooting one costs you score and loot.
- **Extract or push on.** After each area, bank the bag and leave, or go deeper.
  Go down and the whole bag is lost. If you extract early, you can deploy straight
  to the next area later. Clearing a whole mission in one raid pays 50% extra.
- **The stash** at the Lantern sells upgrades with your credits: bigger magazines,
  quicker reloads, extra armour plates, a red-dot sight that counts near misses,
  and a flashbang (F) that freezes every gun for two seconds.
- **Score** comes from takedowns, time left, accuracy and taking no damage. Your
  best counts only for a full run of a mission.
- **Combos.** Takedowns in a row without a miss build a combo: every five raise
  the points they're worth by half, up to three times. A miss, or a hit on you,
  ends it.
- **Stars.** Each area gives up to three: one for getting out, two for 60%
  accuracy and no more than one hit, three for 75% and no hits. Every new star
  pays credits.
- **Difficulty.** Story (slower trigger fingers, a longer clock, an extra plate,
  half score), Normal, and Hard (quicker, shorter, score and a half). Hard opens
  up once the story is finished.
- **Arcade run.** After the finale: all fifteen areas back to back for one score,
  with three continues that cost 1,000 points each. Every run goes on the arcade's
  shared hi-score board, and your best run of the day is the one that stands. The
  fights' small chances (where a gunman drifts, where a rocket lands) shift with
  the day, so a run only replays to its score on the day it was played.
- **First-time hints** point out ducking, crates and pickers until they stick.
- **Controllers** work too: the left stick aims, A or the right trigger fires, B
  or the left trigger ducks, X throws a flashbang and Start pauses. The d-pad
  moves through the menus.
- **Light-gun mode** (in How to play, on a computer) locks the mouse to the screen
  while you fight. Getting hit knocks the sight off line, and enemy fire makes it
  twitch. Esc lets go of the mouse and pauses.

Progress, credits and upgrades are saved in `localStorage` under `floodlight:1`.
The game pauses when its tab loses focus.

### How it works

Everything below lives in `games/floodlight/`.

| File | Job |
| --- | --- |
| `src/sim.js` | The fight, at 60 ticks a second and fully deterministic from the area's seed and the player's input (duck, shots, flashbang), so a recorded raid replays exactly. Cover, reloads, enemies popping up from behind props, riding boats or flying in, aim telegraphs, rockets, salvage, pickers, the clock, scoring, and the camera's beats. |
| `src/bosses.js` | The five bosses, each a set of parts (armour, weak points, a core) and phases of attacks: aimed shots, slams to duck under, salvos, adds, hops. |
| `src/levels.js` | The fifteen areas: their beats, who comes from where, crates and pickers, the clock and the bonus time per fight. |
| `src/story.js` | The cast, prologue, briefings and debriefs, radio lines and both endings. |
| `src/store.js` | The save: credits, upgrades, missions cleared, drop points, best runs, the ending, and stats. |
| `src/scenes.js` | Paints each area's backdrop once, in parallax layers: canals and neon, the subway, the aquarium tanks, the tower, the sea wall in a storm. |
| `src/sprites.js` | Raiders, brutes, launchers, divers, drones, turrets, chasers, pickers, crates, cover props, the bosses and the radio portraits. |
| `src/title.js`, `src/pictures.js` | The picture behind the title, and the small ones on the menus: icons, stars, and postcards of the places. |
| `src/light.js` | Beams of light in a few flat steps. |
| `src/gun.js` | Your own gun: it follows the sight, kicks when it fires and drops when you duck. |
| `src/render.js` | Each frame: the scene, enemies and their brackets, effects, rain, the HUD, banners and the crosshair. |
| `src/aim.js` | Gets a finger, a stick or the arrow keys onto a target. It only decides which pixel a shot is fired at. |
| `src/report.js` | What a result has to say for itself: the three stars and what each is for, and one line on what would have gone better. |
| `src/howto.js` | The how-to-play pictures. |
| `src/audio.js` | Gunfire and other effects, and a music loop per mood, synthesised with Web Audio. |
| `src/main.js` | Screens and flow (title, prologue, the Lantern, briefings, the stash, raids, tallies, extraction, the ending), radio, input for mouse, keys and touch, and saving. |
| `src/arcade.js` | The arcade run's rules (fifteen areas in order, three continues and what they cost), shared by the page and the hi-score server. |
| `src/code.js` | Packs an arcade run (difficulty, upgrades, every attempt's inputs) into a share code for the board, and unpacks it. |
| `src/verify.js` | The hi-score server's check: replays every attempt in a code and returns the score the run earns. |
| `tests/` | A bot that plays like a person (reaction time, misses, late ducks) clears every area with time to spare, every raid replays exactly, and a whole arcade run, through its share code, scores the same on the server. |

## Licence

The code, pixel art, music and words are under the [MIT License](LICENSE): use,
change and share them as you like, as long as the copyright notice comes along.

The fonts are the exception: [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans),
Arcade Caps (a few of its letters, redrawn for this arcade by `scripts/caps-font.py`)
and [Silkscreen](https://github.com/googlefonts/silkscreen) are each under the SIL Open
Font License (see `assets/fonts/`).
