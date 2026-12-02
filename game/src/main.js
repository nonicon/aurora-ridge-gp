// Aurora Ridge GP — bootstrap and game loop. A fixed-step simulation keeps
// the physics identical at any frame rate; the renderer draws the latest
// state. With ?shot=<name> in the URL the game stages a deterministic
// screenshot scene instead of waiting for the player.
import { Track } from './track.js';
import { Race, SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_RACING, SCREEN_TITLE } from './race.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';
import { FIXED_STEP } from './config.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');

const track = new Track();
const race = new Race(track);
const renderer = new Renderer(track);
const input = new Input();
const sound = new SoundEngine();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
let shotMode = false;
let paused = false;
let nowMs = 0;

function announce(text) {
  statusLine.textContent = text;
}

if (shotName) {
  // Staged screenshot: play the race forward synchronously, then draw one
  // frame at once so a headless screenshot catches the finished scene.
  shotMode = true;
  stageShot(shotName, race);
  nowMs = 60000;
  renderer.draw(ctx, race, nowMs);
  announce(`Aurora Ridge GP — screenshot scene ${shotName}`);
}

let last = performance.now();
let accumulator = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  nowMs = now;

  if (!shotMode) {
    // Screen transitions from keys and clicks.
    if (race.screen === SCREEN_TITLE && (input.wasPressed('enter') || input.clicked())) {
      sound.ensure();
      race.startCountdown();
      announce('Aurora Ridge GP — lights out in three seconds');
    } else if ((race.screen === SCREEN_RACING || race.screen === SCREEN_FINISHED)
      && input.wasPressed('r')) {
      race.reset();
      race.startCountdown();
      announce('Aurora Ridge GP — lights out in three seconds');
    }
    if (input.wasPressed('p') && (race.screen === SCREEN_RACING || race.screen === SCREEN_COUNTDOWN)) {
      paused = !paused;
      announce(paused ? 'Paused' : 'Aurora Ridge GP — racing');
    }
    if (input.wasPressed('m')) {
      sound.ensure();
      const muted = sound.toggleMute();
      announce(muted ? 'Sound muted' : 'Sound on');
    }
    if (input.clicked()) sound.ensure();

    // Countdown beeps, one per light.
    if (race.screen === SCREEN_COUNTDOWN) {
      const lit = race.lights;
      if (lit !== frame.lastLights) {
        frame.lastLights = lit;
        if (lit > 0) sound.countdownBeep(false);
      }
    }

    if (!paused) {
      accumulator += dt;
      let guard = 0;
      while (accumulator >= FIXED_STEP && guard < 8) {
        const before = race.screen;
        race.step(FIXED_STEP, input.driving());
        accumulator -= FIXED_STEP;
        guard += 1;
        if (before === SCREEN_COUNTDOWN && race.screen === SCREEN_RACING) {
          sound.countdownBeep(true);
          announce('Go! Aurora Ridge GP — lap 1 of 3');
        }
        if (race.message === 'FINISH — P1' || race.message.startsWith('FINISH')) {
          // Fanfare once, when the finish message first appears.
          if (!frame.fanfarePlayed) {
            frame.fanfarePlayed = true;
            sound.finishFanfare();
          }
        }
        if (race.message.startsWith('LAP') || race.message === 'FINAL LAP') {
          if (frame.lastLapMessage !== race.message) {
            frame.lastLapMessage = race.message;
            sound.lapChime();
          }
        }
      }
      if (guard >= 8) accumulator = 0;
    }

    const player = race.player();
    sound.update(Math.abs(player.speed), player.drifting,
      race.screen === SCREEN_RACING || race.screen === SCREEN_FINISHED);
    renderer.draw(ctx, race, nowMs);
    input.endFrame();
  }
  requestAnimationFrame(frame);
}
frame.lastLights = 0;
frame.fanfarePlayed = false;
frame.lastLapMessage = '';

requestAnimationFrame(frame);
