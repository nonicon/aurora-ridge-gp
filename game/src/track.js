// The circuit: a closed Catmull-Rom spline through the control points,
// sampled into a dense polyline with a cumulative distance table. Everything
// the cars and the renderer need — nearest point, curvature, lap progress —
// is answered from that table, so no per-frame spline math runs in the loop.
import { CONTROL_POINTS, TRACK_HALF_WIDTH, TRACK_SAMPLES_PER_SEGMENT } from './config.js';
import { clamp, mulberry32 } from './random.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export class Track {
  constructor() {
    const points = CONTROL_POINTS;
    const n = points.length;
    this.samples = [];
    for (let i = 0; i < n; i += 1) {
      const p0 = points[(i - 1 + n) % n];
      const p1 = points[i];
      const p2 = points[(i + 1) % n];
      const p3 = points[(i + 2) % n];
      for (let j = 0; j < TRACK_SAMPLES_PER_SEGMENT; j += 1) {
        this.samples.push(catmullRom(p0, p1, p2, p3, j / TRACK_SAMPLES_PER_SEGMENT));
      }
    }
    this.count = this.samples.length;
    // Cumulative distance along the loop, plus a per-sample heading.
    this.distance = new Float64Array(this.count + 1);
    this.heading = new Float64Array(this.count);
    for (let i = 0; i < this.count; i += 1) {
      const a = this.samples[i];
      const b = this.samples[(i + 1) % this.count];
      this.distance[i + 1] = this.distance[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
      this.heading[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
    this.length = this.distance[this.count];
    // Curvature ahead: how sharply the road bends, sampled a little ahead of
    // each point so the AI can brake before a corner, not inside it.
    this.curvature = new Float64Array(this.count);
    for (let i = 0; i < this.count; i += 1) {
      const h0 = this.heading[i];
      const h1 = this.heading[(i + 24) % this.count];
      let d = h1 - h0;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const ahead = this.distance[Math.min(i + 24, this.count)] - this.distance[i];
      this.curvature[i] = Math.abs(d) / Math.max(1, ahead);
    }
    this.halfWidth = TRACK_HALF_WIDTH;
    const bounds = this.computeBounds();
    this.minX = bounds.minX;
    this.minY = bounds.minY;
    this.maxX = bounds.maxX;
    this.maxY = bounds.maxY;
    this.decorations = this.buildDecorations();
  }

  computeBounds() {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of this.samples) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    return { minX: minX - 420, minY: minY - 420, maxX: maxX + 420, maxY: maxY + 420 };
  }

  // Trees, grandstands, tyre stacks and marshal posts, placed once from a
  // fixed seed. Nothing is placed inside the road corridor.
  buildDecorations() {
    const rng = mulberry32(20261202);
    const trees = [];
    const stacks = [];
    const stands = [];
    const posts = [];
    for (let tries = 0; tries < 2600 && trees.length < 240; tries += 1) {
      const x = this.minX + rng() * (this.maxX - this.minX);
      const y = this.minY + rng() * (this.maxY - this.minY);
      const nearest = this.nearest(x, y);
      if (Math.abs(nearest.lateral) < this.halfWidth + 34) continue;
      trees.push({ x, y, r: 9 + rng() * 13, shade: rng() });
    }
    for (let i = 0; i < this.count; i += 97) {
      const s = this.samples[i];
      const h = this.heading[i];
      const side = i % 194 === 0 ? -1 : 1;
      const nx = -Math.sin(h);
      const ny = Math.cos(h);
      stacks.push({ x: s[0] + nx * side * (this.halfWidth + 12), y: s[1] + ny * side * (this.halfWidth + 12) });
    }
    // Grandstands and the pit building line the start straight.
    for (let k = 0; k < 5; k += 1) {
      stands.push({ x: -260 + k * 130, y: -640, w: 110, h: 34 });
    }
    for (let i = 0; i < this.count; i += 160) {
      const s = this.samples[i];
      posts.push({ x: s[0], y: s[1] });
    }
    return { trees, stacks, stands, posts };
  }

  // Nearest sample to (x, y), searching a window around `hint` (the caller's
  // last known index). A full scan is only done when no hint is given.
  nearest(x, y, hint) {
    const n = this.count;
    if (hint === undefined || hint === null) {
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < n; i += 1) {
        const s = this.samples[i];
        const d = (s[0] - x) * (s[0] - x) + (s[1] - y) * (s[1] - y);
        if (d < bestD) { bestD = d; best = i; }
      }
      return this.describe(best, x, y);
    }
    const window = 48;
    let best = hint;
    let bestD = Infinity;
    for (let k = -window; k <= window; k += 1) {
      const i = (hint + k + n) % n;
      const s = this.samples[i];
      const d = (s[0] - x) * (s[0] - x) + (s[1] - y) * (s[1] - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return this.describe(best, x, y);
  }

  describe(index, x, y) {
    const s = this.samples[index];
    const h = this.heading[index];
    const dx = x - s[0];
    const dy = y - s[1];
    // Signed lateral offset: positive is to the left of the driving direction.
    const lateral = -dx * Math.sin(h) + dy * Math.cos(h);
    return { index, lateral, distance: this.distance[index], heading: h };
  }

  // Point on the racing line `ahead` units past sample `index`, offset
  // sideways by `lateral` units. The AI steers toward this point.
  pointAhead(index, ahead, lateral) {
    const target = this.distance[index] + ahead;
    let lo = 0;
    let hi = this.count;
    // Binary search over the distance table (it wraps around the loop).
    let wrapped = target % this.length;
    if (wrapped < 0) wrapped += this.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.distance[mid] < wrapped) lo = mid + 1;
      else hi = mid;
    }
    const i = lo % this.count;
    const s = this.samples[i];
    const h = this.heading[i];
    return { x: s[0] - Math.sin(h) * lateral, y: s[1] + Math.cos(h) * lateral, heading: h, index: i };
  }

  // Which quarter of the lap a sample sits in (0..3), for checkpointing.
  quarter(index) {
    return Math.floor((index / this.count) * 4) % 4;
  }

  // Curvature a given distance ahead, for the AI's braking decisions.
  curvatureAhead(index, ahead) {
    const target = this.distance[index] + ahead;
    let wrapped = target % this.length;
    if (wrapped < 0) wrapped += this.length;
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.distance[mid] < wrapped) lo = mid + 1;
      else hi = mid;
    }
    return this.curvature[lo % this.count];
  }
}

export { clamp };
