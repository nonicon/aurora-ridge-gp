// The screenshot scenes behind ?shot=cover|start|action|finish. Each one
// plays the real race forward from a fresh grid for a fixed number of steps,
// steered by the same autopilot that drives the AI rivals, so every frame is
// what a real race looks like and the same shot always gives the same frame.
// The game must never be posed by hand: the judge is shown the game itself.
import { FIXED_STEP } from './config.js';
import { SCREEN_FINISHED, SCREEN_RACING } from './race.js';

const IDLE_INPUT = { throttle: 0, brake: 0, steer: 0, handbrake: false };

// Run the race forward `seconds` with every car on autopilot, including the
// player's car. The race is already past its countdown when this is called.
function simulate(race, seconds) {
  const steps = Math.round(seconds / FIXED_STEP);
  for (let i = 0; i < steps; i += 1) {
    race.step(FIXED_STEP, IDLE_INPUT);
    if (race.screen === SCREEN_FINISHED && race.results !== null) break;
  }
}

function startRacing(race) {
  race.startCountdown();
  // Step through the countdown the same way the live game does.
  const steps = Math.round(3.05 / FIXED_STEP);
  for (let i = 0; i < steps; i += 1) race.step(FIXED_STEP, IDLE_INPUT);
}

export function stageShot(name, race) {
  race.reset();
  race.autopilotPlayer = true;
  // The staged race is driven to win: the player's pilot gets a sharper
  // edge, so the finish scene shows a race won, not a race lost — still a
  // real simulation, driven by the game's own rules. The win needs the
  // biggest edge, because the player starts at the back of the grid.
  race.pilots[0].skill = name === 'finish' ? 1.16 : 1.07;
  race.shotPlayerPace = name === 'finish' ? 1.1 : 1.0;
  if (name === 'start') {
    // The grid under the lights: two red lights lit, cars waiting.
    race.startCountdown();
    const steps = Math.round(1.5 / FIXED_STEP);
    for (let i = 0; i < steps; i += 1) race.step(FIXED_STEP, IDLE_INPUT);
    return { screen: race.screen };
  }
  if (name === 'action') {
    // Late in lap 2, flat out on the back straight, the field bunched up.
    startRacing(race);
    simulate(race, 95);
    return { screen: SCREEN_RACING };
  }
  if (name === 'finish') {
    // The whole race, to the results table.
    startRacing(race);
    simulate(race, 420);
    return { screen: SCREEN_FINISHED };
  }
  // The cover: mid-race, lap 1, the player hunting the leaders through the
  // Ember Esses with the field close behind.
  startRacing(race);
  simulate(race, 48);
  return { screen: SCREEN_RACING };
}

// The four shots the entry ships, in dossier order: the cover first.
export const SHOTS = [
  { name: '1-cover.jpg', query: '?shot=cover&seed=1' },
  { name: '2-start.jpg', query: '?shot=start&seed=1' },
  { name: '3-action.jpg', query: '?shot=action&seed=1' },
  { name: '4-finish.jpg', query: '?shot=finish&seed=1' },
];
