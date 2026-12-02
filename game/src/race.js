// The race itself: grid, countdown, laps, positions, timing, results —
// plus the smoke, sparks and skid marks the cars leave behind. The race
// owns the cars and the clock; the renderer only draws what it reports.
import { CARS, COUNTDOWN_SECONDS, FIXED_STEP, RACE_LAPS } from './config.js';
import { Car, collideCars } from './physics.js';
import { Autopilot } from './ai.js';
import { clamp } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACING = 'racing';
export const SCREEN_FINISHED = 'finished';

export class Race {
  constructor(track) {
    this.track = track;
    this.cars = CARS.map((def) => new Car(def, track));
    this.pilots = this.cars.map((car) => new Autopilot(car, track, car.def.skill));
    this.screen = SCREEN_TITLE;
    this.raceTime = 0;
    this.countdown = 0;
    this.lights = 0;
    this.message = '';
    this.messageTimer = 0;
    this.wrongWay = false;
    this.wrongWayTimer = 0;
    this.playerFinishedAt = null;
    this.finishWait = 0;
    this.results = null;
    this.particles = [];
    this.skids = [];
    this.smokeTick = 0;
    this.autopilotPlayer = false; // staged screenshots drive every car
    this.shotPlayerPace = 1;     // staged shots may let the player push harder
    this.bestLap = null;
    this.lastLap = null;
    this.perCar = this.cars.map(() => ({
      s: 0,               // unwrapped along-track distance, 0 at the line
      s0: 0,              // s where the car started (just behind the line)
      prevRaw: 0,         // centreline distance at the previous step
      linesPassed: 0,     // start/finish lines passed (with hysteresis)
      crossings: 0,       // counted crossings (all four checkpoints visited)
      lapStart: 0,        // race time when the current lap began
      gridSlot: 0,        // starting position on the grid
      checkpoints: new Set(),
      lapTimes: [],
      finishTime: null,
      lastProgress: 0,
      wrongWayFor: 0,
    }));
    this.placeCarsOnGrid();
  }

  placeCarsOnGrid() {
    // Grid order: fastest rival on pole, the player at the back — the race
    // is won by fighting through the field.
    const order = [5, 1, 2, 3, 4, 0]; // Onyx, Vex, Juno, Mara, Kip, You (by CARS index)
    const start = this.track.pointAhead(0, 0, 0);
    order.forEach((carIndex, slot) => {
      const row = Math.floor(slot / 2);
      const col = slot % 2;
      const behind = 34 + row * 30;
      const lateral = col === 0 ? -19 : 19;
      const spot = this.track.pointAhead(0, -behind, lateral);
      const car = this.cars[carIndex];
      car.reset(spot.x, spot.y, spot.heading);
      const state = this.perCar[carIndex];
      state.gridSlot = slot;
      // Unwrapped distance, 0 at the line: the grid sits just behind it.
      state.prevRaw = this.track.distance[car.sampleIndex];
      state.s = state.prevRaw - this.track.length;
      state.s0 = state.s;
      state.lastProgress = this.totalProgress(carIndex);
    });
  }

  player() {
    return this.cars[0];
  }

  playerState() {
    return this.perCar[0];
  }

  startCountdown() {
    this.screen = SCREEN_COUNTDOWN;
    this.countdown = COUNTDOWN_SECONDS;
    this.lights = 0;
    this.raceTime = 0;
  }

  startRace() {
    this.screen = SCREEN_RACING;
    this.showMessage('GO!', 1.2);
  }

  showMessage(text, seconds) {
    this.message = text;
    this.messageTimer = seconds;
  }

  reset() {
    const fresh = new Race(this.track);
    Object.assign(this, fresh);
  }

  // One fixed step of the race. `input` is the player's keyboard input.
  step(dt, input) {
    if (this.messageTimer > 0) this.messageTimer -= dt;

    if (this.screen === SCREEN_COUNTDOWN) {
      this.countdown -= dt;
      const lit = Math.min(3, Math.floor((COUNTDOWN_SECONDS - this.countdown) / 1) + 1);
      this.lights = this.countdown > 0 ? lit : 0;
      if (this.countdown <= 0) this.startRace();
      return;
    }
    if (this.screen !== SCREEN_RACING && this.screen !== SCREEN_FINISHED) return;

    this.raceTime += dt;
    const playerProgress = this.totalProgress(0);
    for (let i = 0; i < this.cars.length; i += 1) {
      this.cars[i]._s = this.perCar[i].s;
    }

    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i];
      const events = {};
      let carInput;
      if (i === 0 && !this.autopilotPlayer && this.screen === SCREEN_RACING && this.playerState().finishTime === null) {
        carInput = input;
      } else {
        // Rivals, and the player after finishing, are driven by autopilot.
        const gap = playerProgress - this.totalProgress(i);
        let pace = clamp(1 + (gap / 1400) * 0.14, 0.93, 1.06);
        if (i === 0 && this.autopilotPlayer) pace = this.shotPlayerPace;
        carInput = this.pilots[i].drive(dt, pace, this.cars);
      }
      const prevX = car.x;
      const prevY = car.y;
      car.step(dt, carInput, events);
      this.spawnEffects(car, prevX, prevY, events, dt);
      this.updateLap(i);
    }

    // Car-to-car contact.
    for (let i = 0; i < this.cars.length; i += 1) {
      for (let j = i + 1; j < this.cars.length; j += 1) {
        collideCars(this.cars[i], this.cars[j]);
      }
    }

    // Wrong-way detection for the player.
    const ps = this.playerState();
    const progressNow = this.totalProgress(0);
    if (progressNow < ps.lastProgress - 0.5 && Math.abs(this.player().speed) > 8) {
      ps.wrongWayFor += dt;
    } else {
      ps.wrongWayFor = 0;
    }
    ps.lastProgress = progressNow;
    this.wrongWay = ps.wrongWayFor > 1.2;

    // The player's finish: keep racing until every car is home (or 60 s
    // pass), then show the results.
    if (this.screen === SCREEN_RACING && ps.finishTime !== null) {
      this.playerFinishedAt = ps.finishTime;
      this.screen = SCREEN_FINISHED;
      this.finishWait = 0;
    }
    if (this.screen === SCREEN_FINISHED) {
      this.finishWait += dt;
      const allHome = this.perCar.every((s) => s.finishTime !== null);
      if ((allHome || this.finishWait > 60) && this.results === null) {
        this.buildResults();
      }
    }

    this.updateParticles(dt);
  }

  spawnEffects(car, prevX, prevY, events, dt) {
    if (events.smoke) {
      // Smoke puffs from the rear wheels while drifting, every other step
      // so the cloud reads as smoke, not a wall.
      const back = -12;
      this.smokeTick = (this.smokeTick + 1) % 2;
      if (this.smokeTick === 0) {
        const fx = Math.cos(car.heading);
        const fy = Math.sin(car.heading);
        for (const side of [-1, 1]) {
          const wx = car.x - fx * back + -fy * side * 7;
          const wy = car.y - fy * back + fx * side * 7;
          if (this.particles.length < 320) {
            this.particles.push({
              kind: 'smoke', x: wx, y: wy,
              vx: -fx * car.speed * 0.25 + (Math.random() - 0.5) * 6,
              vy: -fy * car.speed * 0.25 + (Math.random() - 0.5) * 6,
              life: 0.7, maxLife: 0.7, size: 5 + Math.random() * 4,
            });
          }
        }
      }
      // Skid marks: a short dark segment from each rear wheel.
      if (this.skids.length < 500) {
        for (const side of [-1, 1]) {
          const fx2 = Math.cos(car.heading);
          const fy2 = Math.sin(car.heading);
          this.skids.push({
            x1: prevX - fx2 * back + -fy2 * side * 7,
            y1: prevY - fy2 * back + fx2 * side * 7,
            x2: car.x - fx2 * back + -fy2 * side * 7,
            y2: car.y - fy2 * back + fx2 * side * 7,
            life: 14,
          });
        }
      }
    }
    if (events.sparks) {
      for (let k = 0; k < 6; k += 1) {
        this.particles.push({
          kind: 'spark', x: car.x, y: car.y,
          vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60,
          life: 0.4, maxLife: 0.4, size: 2,
        });
      }
    }
    if (events.offTrack && Math.abs(car.speed) > 20 && this.particles.length < 320) {
      this.particles.push({
        kind: 'dust', x: car.x, y: car.y,
        vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10,
        life: 0.6, maxLife: 0.6, size: 6 + Math.random() * 5,
      });
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.skids.length - 1; i >= 0; i -= 1) {
      this.skids[i].life -= dt;
      if (this.skids[i].life <= 0) this.skids.splice(i, 1);
    }
  }

  // Distance the car has driven since the lights went out: monotonic from
  // the grid, so positions stay comparable through every line crossing.
  totalProgress(i) {
    const state = this.perCar[i];
    return state.s - state.s0;
  }

  updateLap(i) {
    const state = this.perCar[i];
    const car = this.cars[i];
    // Advance the unwrapped along-track distance. The per-step change is
    // wrap-corrected, so the nearest-sample flicker right at the line (the
    // last sample and the first are neighbours) moves it by a few units at
    // most — never a whole lap.
    const raw = this.track.distance[car.sampleIndex];
    let ds = raw - state.prevRaw;
    const half = this.track.length / 2;
    if (ds > half) ds -= this.track.length;
    if (ds < -half) ds += this.track.length;
    state.prevRaw = raw;
    state.s += ds;
    state.checkpoints.add(this.track.quarter(car.sampleIndex));

    // Lines passed, counted 20 units past the line so a wobble on the line
    // itself never counts. The first line starts lap 1 and always counts —
    // the car has only just left the grid, so it cannot have visited every
    // quarter yet. Every later line counts only when the car visited all
    // four quarters since the last one, so cutting the course never makes a
    // lap. The (RACE_LAPS + 1)-th counted line is the finish.
    const linesPassed = Math.floor((state.s - 20) / this.track.length) + 1;
    if (linesPassed > state.linesPassed) {
      state.linesPassed = linesPassed;
      const countsAsLap = state.crossings === 0 || state.checkpoints.size >= 4;
      if (countsAsLap) {
        state.crossings += 1;
        state.checkpoints.clear();
        if (state.crossings === 1) {
          state.lapStart = this.raceTime;
        } else if (state.crossings <= RACE_LAPS + 1) {
          const lapTime = this.raceTime - state.lapStart;
          state.lapStart = this.raceTime;
          state.lapTimes.push(lapTime);
          if (i === 0) {
            this.lastLap = lapTime;
            if (this.bestLap === null || lapTime < this.bestLap) this.bestLap = lapTime;
          }
          if (state.crossings === RACE_LAPS + 1) {
            state.finishTime = this.raceTime;
            if (i === 0) this.showMessage(`FINISH — P${this.positionOf(0)}`, 3);
          } else if (i === 0) {
            if (state.crossings === RACE_LAPS) this.showMessage('FINAL LAP', 2.5);
            else this.showMessage(`LAP ${state.crossings}/${RACE_LAPS}`, 1.6);
          }
        }
      } else {
        // The car cut the course: this line does not count as a lap.
        state.checkpoints.clear();
      }
    } else if (linesPassed < state.linesPassed) {
      // The car reversed back across the line: forget the pass, keep the
      // lap times already recorded.
      state.linesPassed = linesPassed;
      state.checkpoints.clear();
    }
  }

  positionOf(i) {
    // Before anyone has moved, the position is the grid slot.
    if (this.perCar.every((s, j) => this.totalProgress(j) < 5)) {
      return this.perCar[i].gridSlot + 1;
    }
    const myProgress = this.totalProgress(i);
    let place = 1;
    for (let j = 0; j < this.cars.length; j += 1) {
      if (j === i) continue;
      if (this.totalProgress(j) > myProgress) place += 1;
    }
    return place;
  }

  standings() {
    const entries = this.cars
      .map((car, i) => ({ car, i, progress: this.totalProgress(i), finish: this.perCar[i].finishTime }));
    // Before anyone has moved, the standings are the grid order.
    if (entries.every((e) => e.progress < 5)) {
      return entries.sort((a, b) => this.perCar[a.i].gridSlot - this.perCar[b.i].gridSlot);
    }
    return entries.sort((a, b) => {
        if (a.finish !== null && b.finish !== null) return a.finish - b.finish;
        if (a.finish !== null) return -1;
        if (b.finish !== null) return 1;
        return b.progress - a.progress;
      });
  }

  buildResults() {
    const rows = this.standings().map((entry, place) => ({
      place: place + 1,
      name: entry.car.def.name,
      team: entry.car.def.team,
      color: entry.car.def.color,
      number: entry.car.def.number,
      time: entry.finish !== null ? entry.finish : this.projectedFinish(entry.i),
      finished: entry.finish !== null,
      bestLap: entry.i === 0 ? this.bestLap : null,
    }));
    this.results = rows;
  }

  projectedFinish(i) {
    const remaining = (RACE_LAPS + 1) * this.track.length - this.perCar[i].s;
    const avg = Math.max(20, Math.abs(this.cars[i].speed));
    return this.raceTime + Math.max(0, remaining) / avg;
  }
}

export { FIXED_STEP };
