# Sketch Arcade

A small web arcade of daily puzzle games. In each one you sketch a plan, then
watch it play out.

| Game | Status |
| --- | --- |
| **Frame Job**: a daily art heist. Draw the thief's route past the guards' flashlights. | Playable |
| More games, and an arcade home page to pick them from | See [BACKLOG.md](BACKLOG.md) |

For now the site opens straight into Frame Job.

## Run it

No build step and no dependencies. Serve the folder with any static server:

```sh
npm start            # python3 -m http.server 8000, then open http://localhost:8000
npm test             # node --test: determinism, level sanity, solvability
```

To publish, turn on GitHub Pages for the repository (Settings → Pages → deploy from
a branch, root folder).

## Frame Job

Draw the thief's route through tonight's museum, slip past the flashlight beams,
lift the paintings, and get out the green exit. Everyone gets the same museum each
night. Practice mode builds a random one, and Endless keeps going until you're caught.

### How to play

- **Draw the route.** Drag from the thief. Tap anywhere to add a straight line.
  Drag a white point to move it, or drag the line to add a bend. A red line hits a wall.
- **Wait.** Tap a point to wait there for 1, 2 or 3 seconds. Tap the thief to wait
  before setting off. In the entrance doorway nobody can see you.
- **Mind the beams.** Guards see only inside their flashlight beam. Walls, plinths
  and display walls block it. A guard who glimpses you shows `?`; stay in the light
  and they turn to stare (`!`), and then you're caught.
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
- **Endless.** Wing after wing, one try each, until you're caught. Guards get a
  little quicker every wing (up to a cap), and each wing is checked by the solver
  before you see it. Your best run is saved.
- **Stuck?** After two failed runs of a wing, practice tries of it offer a hint: a
  safe way through the gallery you're in, found by the same solver the tests use.
- **Scoring.** Escape +150, paintings +100 to +300 each, and +4 for every second
  left of 45. Get caught and the wing scores 0. Only your first run of each wing counts.

Share links look like `#night/2026-12-15/838/HHTBCA…`: the same museum, your score
to beat, and your routes packed into the last part. A friend's game replays those
routes to check the score (a doctored number is ignored) and can play your run back
wing by wing. Practice links (`#practice/k3x9ab12/…`) carry the museum's seed the same way.

At the end of a night, **Picture** saves the three maps with your routes as a PNG,
and can film any wing as a GIF to share.

### How it works

| File | Job |
| --- | --- |
| `src/rng.js` | Seeded random numbers, dates and share links. The date is the seed. |
| `src/grid.js` | The 15 × 19 tile museum: walls, line of sight, collision. |
| `src/level.js` | Builds a night: three wings, each with three galleries chosen from layout templates (hall, divider, colonnade, sentry, alcoves, crossing, vault, staircase), doors, guards, cameras, locked doors and paintings. Content added after launch starts with the night of 2026-12-16, so earlier nights and their links replay unchanged. |
| `src/guards.js` | Patrols are timed loops, so a guard's position is a pure function of time. Guards also hear footsteps and turn to stare. |
| `src/thief.js` | Turns route knots into a path with rounded corners and walks it. Speed builds on straights and drops on turns. |
| `src/sim.js` | A fixed 60 Hz simulation of a whole attempt, recorded frame by frame and played back. It pauses at each gallery; resuming replays the committed choices from the start. |
| `src/editor.js` | Freehand strokes simplified (Ramer–Douglas–Peucker) into knots you can drag, insert, wait on and undo. Knots snap to a 1/64-tile grid. |
| `src/card.js` | The share picture: all three wings side by side with the route walked, under the night's score. |
| `src/clip.js`, `src/gif.js` | A wing's run as a looping GIF: frames from the renderer, a median-cut palette, and a small LZW encoder that stores only what changed. |
| `src/solver.js` | Plans gallery by gallery like a careful player: random waypoints and waits joined by grid pathfinding, keeping what slips through. The tests use it to prove every night can be beaten, and the game uses it for hints. |
| `src/codec.js` | Packs routes into a share link: about 3 characters per knot, exact on the 1/64 grid, in URL-safe base64. |
| `src/pixel.js` | Pixel-art basics: a 240 × 304 art grid (16 pixels per tile), colour helpers, stable noise and a tiny 3 × 5 bitmap font. |
| `src/building.js` | Paints each wing once: parquet, walls seen at a three-quarter angle with wallpaper and wainscot, rugs, plinths with sculptures, doorways and signs. |
| `src/sprites.js` | Guards and thief drawn in code, four facings with a four-frame walk, outlined and cached. |
| `src/render.js` | Composes each frame: dithered darkness with flashlight beams and lamps, people sorted by depth behind plinths and door frames, and the route, ghosts and markers on top. The small canvas is scaled up with square pixels. |
| `src/main.js` | Game flow, panels, input, saving and sharing. |

Saves keep only the routes you drew, never the results. On load the simulation
replays them, so a save can't disagree with the game.

`src/solver.js` (re-exported by `tests/bot.js`) plans gallery by gallery the way a player
does. The test suite uses it to check that every wing of the next 30 nights can be
escaped.

Fonts: [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans) and [Silkscreen](https://github.com/googlefonts/silkscreen), both under the SIL Open Font License (see `assets/fonts/`).
