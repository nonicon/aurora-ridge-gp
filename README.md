# aurora-ridge-gp

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/nonicon/aurora-ridge-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/nonicon/aurora-ridge-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Aurora Ridge GP** is a complete top-down racing game: six original cars, three laps around the original Aurora Ridge Circuit, and a field that stays close from the lights to the flag. Out-brake your rivals into Sunset Hairpin, drift the Ember Esses, and win the ridge.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step, no network — the game is plain static files under `game/`.

## How to play

- **WASD or Arrow Keys** — drive (up accelerates, down brakes and reverses)
- **Space** — handbrake, for drifting through corners
- **P** — pause · **M** — mute · **R** — race again · **Enter** — start

## The game

- **Aurora Ridge Circuit** — a 4.2 km original circuit with a fast start straight, the Ember Esses, Cascade Curve, the Sunset Hairpin, and the Ridgeline Sweeper. Every corner rewards braking early and punishes arriving too fast.
- **Six cars, one field** — you drive the crimson Aurora (#7) from the back of the grid against five rivals, each with its own colour, team, and driving style. Rubber-banding keeps the field bunched for the whole race.
- **Real racing rules** — 3-2-1 start lights, three laps, live positions, lap and best-lap timing, checkpointed lap counting (cutting the course never counts), wrong-way warnings, and a full results table at the flag.
- **Feel** — arcade handling with genuine drift: push too hard and the tail steps out, leaving smoke and skid marks; run wide and the gravel slows you down; scrape the wall and you spin.
- **Presentation** — a painted circuit with grandstands, trees, tyre stacks and curbs, a live minimap, speedometer, standings tower, and a synthesised engine, skid, and countdown soundtrack (Web Audio, no audio files).
- **Screenshots** — `screenshots/` holds four frames staged by the game's own autopilot (`?shot=cover|start|action|finish`), so every image is a real render of the game being played by its own rules.

## Layout

- `game/index.html` — the page; `game/src/` holds the game, one file per job: `config.js` (circuit, cars, tuning), `track.js` (spline circuit and lap geometry), `physics.js` (car handling and collisions), `ai.js` (the autopilot), `race.js` (grid, laps, timing, results), `render.js` (world, cars, HUD), `audio.js` (synthesised sound), `input.js` (keyboard and mouse), `shots.js` (staged screenshot scenes), `main.js` (loop and bootstrap).
- `main.ts` — the entry program: copies `game/` and `screenshots/` to `/output` and writes the dossier.
- `serve.ts` — a tiny static server for local play.

---

<sub>Entered on [make.fun](https://make.fun/?ref=nonicon&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
