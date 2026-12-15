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

## The arcade, later

- **Hi-score extras:** a weekly board (best total across the week), a "your
  history" page of every board you've signed, and a gold rank badge on the cabinet
  of any game where you hold today's top spot.
- **Board housekeeping:** a rate limit on the submit function, and a way to pull an
  entry (offensive initials that slip past the list, or a bot).

- **More prizes:** cabinet colour schemes, a second cat that visits on weekends,
  and a disco ball for the ceiling.
- **Ticket streaks:** bonus tickets for finishing every game on the same day.

## Other games to explore

Every game from the original list is built: Firebreak, Snowplow, Herd, Downhill
Line, Ant Trail, Tide Moat and Minnow (see the README). New ideas should keep the
same core loop as Frame Job: draw on the board, watch a predictable simulation play
it out, pause and redraw, and share a daily score.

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

## Firebreak, later

- **Hints in practice:** the solver already finds decent breaks; it could suggest one
  after a bad run, like Frame Job's hints.
- **Share picture:** a PNG of the burnt valley with your breaks, like Frame Job's card.
- **More weather:** gusts that change the wind's strength mid-burn, or a second
  lightning strike.

## Snowplow, later

- **A call on the radio.** Halfway through the night, a tree comes down or a
  hospital calls for a street, and the rest of the route has to be redrawn, like
  Firebreak's wind shift.
- **Salt.** A limited load of salt that keeps a street clear of new snow.
- **Share picture.** A small image of the cleared town for the share card.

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
- **Share picture.** The garden at sunset with both trails, for the share card.

## Tide Moat, later

- **Driftwood.** A plank washed up on the beach that you can drag into place as a
  dam, once per day.
- **A storm day.** Waves that come in at an angle, so one side of the castle takes
  the worst of it.
- **Share picture.** The beach at high tide with your trenches, for the share card.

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

## Floodlight, later

- **Shared hi-scores.** Raids are deterministic and already record their input, so
  the server could replay a full mission run to check its score, like the daily
  games. It needs a weekly or all-time board, since there's no daily seed.
- **Light-gun feel**: the mouse locked to the screen (pointer lock), with the
  sight drifting a touch under fire.
- **More stash**: a second sidearm for bosses, a scope that slows the bracket you
  aim at.

## Minnow, later

- **Night reef.** A dark day where only the glowing plankton near the minnow lights
  the way, and the barracuda's eyes shine.
- **A turtle.** A big slow turtle on a path of its own that the school can hide
  beside, like a moving rock.
- **Share picture.** The reef with the minnow's path and a fish for each one home,
  for the share card.
