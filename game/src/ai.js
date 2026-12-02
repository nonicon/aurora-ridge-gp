// The autopilot: drives a car around the racing line, braking for corners
// before it reaches them. The same driver steers the AI rivals and, in the
// staged screenshots, the player's car — so every screenshot shows the game
// being played by its own rules, not posed by hand.
import { clamp, mulberry32 } from './random.js';

export class Autopilot {
  constructor(car, track, skill) {
    this.car = car;
    this.track = track;
    this.skill = skill;
    // Each driver picks a slightly different line through the corners.
    this.rng = mulberry32(1000 + Math.round(skill * 10000) + car.def.number);
    this.lineOffset = (this.rng() - 0.5) * 34;
    this.brakePoint = 0.9 + this.rng() * 0.25;
    this.reaction = 0;
  }

  // Rubber-banding: `pace` is 1 when the car is exactly on its target pace,
  // above 1 when it should push (it is behind) and below 1 when it should
  // ease off (it is ahead). `others` is the field, for overtaking.
  // Returns { throttle, brake, steer, handbrake }.
  drive(dt, pace, others) {
    const car = this.car;
    const track = this.track;
    const speed = Math.abs(car.speed);

    // Look ahead: further when fast, so the braking point stays ahead.
    const lookAhead = 26 + speed * 0.85;
    const corner = track.curvatureAhead(car.sampleIndex, lookAhead * this.brakePoint);
    // The fastest speed a corner of this curvature allows (lateral grip).
    const cornerSpeed = Math.sqrt(18 / Math.max(0.00012, corner));
    const targetSpeed = Math.min(58, cornerSpeed * (0.92 + this.skill * 0.1) * pace);

    // Aim at a point on the racing line ahead, cutting toward the inside of
    // the coming corner.
    let lineOffset = this.lineOffset * (corner > 0.004 ? 0.4 : 1);
    // Overtaking: when a rival sits directly ahead on the line, move off it
    // and pass them instead of sitting on their gearbox.
    if (others) {
      for (const other of others) {
        if (other === car) continue;
        const gapAhead = (other._s ?? 0) - (car._s ?? 0);
        if (gapAhead > 0 && gapAhead < 60 && Math.abs(other.lateral - car.lateral) < 24) {
          const side = other.lateral >= car.lateral ? -1 : 1;
          lineOffset = clamp(other.lateral + side * 28, -34, 34);
          break;
        }
      }
    }
    const aheadPoint = track.pointAhead(car.sampleIndex, lookAhead, lineOffset);
    const steer = car.steerToward(aheadPoint.x, aheadPoint.y, lookAhead);

    // Do not fight the car when it is sliding: ease the wheel, let it grip.
    const steerOut = car.drifting ? steer * 0.55 : steer;

    let throttle = 1;
    let brake = 0;
    if (speed > targetSpeed + 1.5) {
      throttle = 0;
      brake = clamp((speed - targetSpeed) / 14, 0.25, 1);
    }
    // If the car is pointing the wrong way, brake and turn around.
    const headingError = Math.abs(((Math.atan2(aheadPoint.y - car.y, aheadPoint.x - car.x) - car.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (headingError > 2.2 && speed < 6) {
      throttle = 0;
      brake = 1;
    }
    // Wall scrape: lift off and steer back to the centre.
    if (Math.abs(car.lateral) > 40) {
      throttle = Math.min(throttle, 0.55);
    }
    return { throttle, brake, steer: steerOut, handbrake: false };
  }
}

// A fixed racing line for the staged screenshots: drive flat out with a
// steady hand, the way a careful player would.
export function autopilotInput(car, track) {
  const pilot = car._shotPilot;
  return pilot.drive(1 / 60, 1.0);
}
