// One car on the circuit: arcade handling with real drift. The car has a
// heading, a forward speed and a lateral slip velocity; steering rotates the
// heading, grip scrubs the slip away, and hard steering at speed keeps the
// slip alive — that is the drift, and it leaves smoke and skid marks behind.
import { PHYSICS } from './config.js';
import { angleDelta, clamp } from './random.js';

export class Car {
  constructor(def, track) {
    this.def = def;
    this.track = track;
    this.x = 0;
    this.y = 0;
    this.heading = 0;
    this.speed = 0;      // forward speed along the heading
    this.slip = 0;       // lateral velocity, positive to the car's left
    this.steer = 0;      // smoothed steering input, -1..1
    this.sampleIndex = 0;
    this.lateral = 0;
    this.offTrack = false;
    this.drifting = false;
    this.wallHit = false;
    this.spin = 0;       // remaining spin time after a hard wall hit
  }

  reset(x, y, heading) {
    this.x = x;
    this.y = y;
    this.heading = heading;
    this.speed = 0;
    this.slip = 0;
    this.steer = 0;
    this.spin = 0;
    const near = this.track.nearest(x, y);
    this.sampleIndex = near.index;
    this.lateral = near.lateral;
  }

  // input: { throttle 0..1, brake 0..1, steer -1..1, handbrake bool }
  // events: an object the caller reads for smoke, sparks and skid marks.
  step(dt, input, events) {
    const p = PHYSICS;
    const onTrack = !this.offTrack;
    const speedAbs = Math.abs(this.speed);

    // Steering: less lock at speed, more while drifting; smooth the input so
    // the wheel does not snap.
    const steerRange = speedAbs < 8 ? p.steerRate : p.steerRate - ((speedAbs - 8) / (p.maxSpeed - 8)) * (p.steerRate - p.steerAtSpeed);
    const targetSteer = clamp(input.steer, -1, 1);
    const steerSpeed = this.drifting ? 7 : 9;
    this.steer += clamp(targetSteer - this.steer, -steerSpeed * dt, steerSpeed * dt);
    const steerAmount = this.steer * (this.drifting ? p.driftSteerBoost : 1);

    // The heading follows the steering, scaled by how fast the car moves —
    // but only up to what the tyres can hold. Ask for more turn than the
    // grip allows and the car understeers wide instead of rotating: that is
    // why the tight corners reward braking early.
    const direction = this.speed >= 0 ? 1 : -1;
    const demandedTurn = steerAmount * steerRange * clamp(speedAbs / 12, 0, 1) * direction;
    const maxTurnRate = p.maxLatAccel / Math.max(10, speedAbs);
    const turnRate = clamp(demandedTurn, -maxTurnRate, maxTurnRate);
    const excessTurn = demandedTurn - turnRate;
    if (this.spin > 0) {
      this.spin -= dt;
      this.heading += 5.5 * dt * (this.spin > 0 ? 1 : 0);
    } else {
      this.heading += turnRate * dt;
      // Overdriving the grip slides the tail out.
      if (Math.abs(excessTurn) > 0.05 && speedAbs > 18) {
        this.slip += Math.sign(excessTurn) * speedAbs * 0.9 * dt;
      }
    }

    // Longitudinal forces.
    let accel = 0;
    if (input.throttle > 0 && this.speed < p.maxSpeed) accel += p.accel * input.throttle;
    if (input.brake > 0) {
      if (this.speed > 0.5) accel -= p.brake * input.brake;
      else if (this.speed > -p.maxReverse) accel -= p.reverseAccel * input.brake;
    }
    // Drag grows with speed; off the track the car is also dragged hard.
    const drag = p.rollingDrag + p.drag * speedAbs + (onTrack ? 0 : p.offTrackDrag);
    accel -= Math.sign(this.speed) * drag * Math.min(1, speedAbs / 10 + 0.15) * 0.35;
    this.speed += accel * dt;
    const cap = onTrack ? p.maxSpeed : p.offTrackMaxSpeed;
    this.speed = clamp(this.speed, -p.maxReverse, cap);

    // Lateral slip: steering at speed throws the tail out — the velocity
    // lags behind the heading, so the car slides wide. Grip scrubs it away;
    // the handbrake (or a big slide) lowers the grip, so the drift holds.
    const slipFromSteer = steerAmount * speedAbs * 0.12 * dt * 8;
    this.slip += slipFromSteer;
    let grip = onTrack ? p.grip : p.offTrackGrip;
    if (input.handbrake || this.drifting) grip = p.driftGrip;
    this.slip -= this.slip * Math.min(1, grip * dt);
    this.slip = clamp(this.slip, -26, 26);
    this.drifting = Math.abs(this.slip) > 7 && speedAbs > 22;

    // Integrate: forward plus sideways.
    const fx = Math.cos(this.heading);
    const fy = Math.sin(this.heading);
    const lx = -fy;
    const ly = fx;
    this.x += (fx * this.speed + lx * this.slip) * dt;
    this.y += (fy * this.speed + ly * this.slip) * dt;

    // Track limits: the nearest centreline point tells us how far off the
    // road we are; beyond the edge the wall pushes the car back in.
    const near = this.track.nearest(this.x, this.y, this.sampleIndex);
    this.sampleIndex = near.index;
    this.lateral = near.lateral;
    this.offTrack = Math.abs(near.lateral) > this.track.halfWidth - 2;
    this.wallHit = false;
    const edge = this.track.halfWidth - 9;
    if (Math.abs(near.lateral) > edge) {
      const over = Math.abs(near.lateral) - edge;
      const sign = near.lateral > 0 ? 1 : -1;
      // Push the car back inside the wall along the track normal.
      const h = near.heading;
      const nx = -Math.sin(h);
      const ny = Math.cos(h);
      this.x -= nx * sign * over;
      this.y -= ny * sign * over;
      this.slip *= 0.4;
      if (Math.abs(this.speed) > 18) {
        this.speed *= p.wallBounce;
        this.wallHit = true;
        if (events) events.sparks = true;
        if (Math.abs(this.speed) > 34 && Math.abs(near.lateral) > edge + 6) this.spin = 0.45;
      }
    }
    if (events) {
      events.smoke = this.drifting;
      events.offTrack = this.offTrack;
    }
  }

  // Where the car is on the racing line, for the AI and the minimap.
  progress() {
    return this.sampleIndex;
  }

  // Steer the car toward a world point, returning a -1..1 steering input.
  steerToward(tx, ty, ahead) {
    const desired = Math.atan2(ty - this.y, tx - this.x);
    const d = angleDelta(this.heading, desired);
    const gain = ahead > 0 ? 1.6 : 1.2;
    return clamp(d * gain, -1, 1);
  }
}

// Resolve a simple circle collision between two cars: push them apart and
// trade a little speed so a bump costs both drivers.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = PHYSICS.carRadius * 2;
  if (dist >= min || dist < 0.001) return;
  const push = (min - dist) / 2;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const swap = (a.speed - b.speed) * 0.12;
  a.speed -= swap;
  b.speed += swap;
}
