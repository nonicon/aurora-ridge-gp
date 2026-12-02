// Everything the player sees: the circuit painted once to an offscreen
// canvas, the cars and particles drawn over it each frame, and the HUD —
// lap, position, speed, times and the minimap — drawn in screen space.
import { CARS, CORNER_NAMES, GAME_TITLE, RACE_LAPS, TRACK_NAME } from './config.js';
import { SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_RACING, SCREEN_TITLE } from './race.js';
import { clamp, formatSpeed, formatTime, mulberry32 } from './random.js';

const VIEW_W = 1280;
const VIEW_H = 800;

export class Renderer {
  constructor(track) {
    this.track = track;
    this.background = this.paintBackground();
    this.camera = { x: 0, y: 0, zoom: 1 };
  }

  // ---- static world ------------------------------------------------------

  paintBackground() {
    const track = this.track;
    const w = Math.ceil(track.maxX - track.minX);
    const h = Math.ceil(track.maxY - track.minY);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const ox = -track.minX;
    const oy = -track.minY;
    ctx.translate(ox, oy);

    // Grass, mown in alternating bands.
    ctx.fillStyle = '#4e8a3e';
    ctx.fillRect(track.minX, track.minY, w, h);
    ctx.fillStyle = '#549543';
    for (let y = track.minY; y < track.maxY; y += 120) {
      ctx.fillRect(track.minX, y, w, 60);
    }
    // Grass speckle.
    const rng = mulberry32(77);
    for (let i = 0; i < 5200; i += 1) {
      const x = track.minX + rng() * w;
      const y = track.minY + rng() * h;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.045)';
      ctx.fillRect(x, y, 3, 3);
    }

    const path = () => {
      ctx.beginPath();
      track.samples.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
    };

    // Gravel runoff just outside the asphalt.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    path();
    ctx.strokeStyle = '#9a7d55';
    ctx.lineWidth = track.halfWidth * 2 + 26;
    ctx.stroke();

    // Asphalt.
    path();
    ctx.strokeStyle = '#3a3d43';
    ctx.lineWidth = track.halfWidth * 2;
    ctx.stroke();
    path();
    ctx.strokeStyle = '#41444b';
    ctx.lineWidth = track.halfWidth * 2 - 14;
    ctx.stroke();

    // Rubbered-in racing line: darker arcs where the cars run.
    ctx.save();
    ctx.globalAlpha = 0.25;
    path();
    ctx.strokeStyle = '#22242a';
    ctx.lineWidth = 16;
    ctx.setLineDash([90, 260]);
    ctx.stroke();
    ctx.restore();

    // Edge lines.
    this.strokeOffset(ctx, track.halfWidth - 5, '#e8e8e8', 3);
    this.strokeOffset(ctx, -(track.halfWidth - 5), '#e8e8e8', 3);

    // Red-and-white curbs on the corners, where the curvature is high.
    this.paintCurbs(ctx);

    // Start/finish line: a checkered band across the road at sample 0.
    this.paintStartLine(ctx);

    // "AURORA RIDGE" painted on the start straight.
    const s0 = track.samples[0];
    ctx.save();
    ctx.translate(s0[0], s0[1]);
    ctx.rotate(track.heading[0]);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '700 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AURORA RIDGE', 260, 0);
    ctx.restore();

    // Grandstands along the main straight, with a crowd.
    const crowd = mulberry32(4242);
    for (const stand of track.decorations.stands) {
      ctx.fillStyle = '#6b7280';
      ctx.fillRect(stand.x, stand.y, stand.w, stand.h);
      ctx.fillStyle = '#4b5563';
      ctx.fillRect(stand.x, stand.y, stand.w, 8);
      for (let i = 0; i < 90; i += 1) {
        ctx.fillStyle = ['#f59e0b', '#ef4444', '#3b82f6', '#f8fafc', '#22c55e'][Math.floor(crowd() * 5)];
        ctx.fillRect(stand.x + 4 + crowd() * (stand.w - 8), stand.y + 10 + crowd() * (stand.h - 14), 3, 3);
      }
    }

    // Trees.
    for (const tree of track.decorations.trees) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.arc(tree.x + 4, tree.y + 5, tree.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = tree.shade > 0.5 ? '#2f6b2a' : '#3a7d33';
      ctx.beginPath();
      ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(tree.x - tree.r * 0.3, tree.y - tree.r * 0.3, tree.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tyre stacks at the corner exits.
    for (const stack of track.decorations.stacks) {
      ctx.fillStyle = '#1f2937';
      ctx.beginPath();
      ctx.arc(stack.x, stack.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(stack.x, stack.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    return canvas;
  }

  strokeOffset(ctx, offset, color, width) {
    const track = this.track;
    ctx.beginPath();
    track.samples.forEach((s, i) => {
      const h = track.heading[i];
      const x = s[0] - Math.sin(h) * offset;
      const y = s[1] + Math.cos(h) * offset;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  paintCurbs(ctx) {
    const track = this.track;
    const n = track.count;
    for (let i = 0; i < n; i += 6) {
      if (track.curvature[i] < 0.0016) continue;
      const s = track.samples[i];
      const h = track.heading[i];
      // Curbs on the outside of the corner.
      const hAhead = track.heading[(i + 12) % n];
      let turn = hAhead - h;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      const side = turn > 0 ? 1 : -1;
      const cx = s[0] - Math.sin(h) * side * (track.halfWidth - 2);
      const cy = s[1] + Math.cos(h) * side * (track.halfWidth - 2);
      ctx.fillStyle = Math.floor(i / 6) % 2 === 0 ? '#dc2626' : '#f8fafc';
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(h);
      ctx.fillRect(-7, -7, 14, 14);
      ctx.restore();
    }
  }

  paintStartLine(ctx) {
    const track = this.track;
    const s = track.samples[0];
    const h = track.heading[0];
    ctx.save();
    ctx.translate(s[0], s[1]);
    ctx.rotate(h);
    const rows = 8;
    const cols = 2;
    const cell = (track.halfWidth * 2) / rows;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111827' : '#f8fafc';
        ctx.fillRect(-9 + c * 9, -track.halfWidth + r * cell, 9, cell);
      }
    }
    ctx.restore();
  }

  // ---- frame -------------------------------------------------------------

  draw(ctx, race, now) {
    // Grass under everything: the camera never shows the page background,
    // even at the edge of the painted world.
    ctx.fillStyle = '#4e8a3e';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.updateCamera(race);
    const cam = this.camera;
    ctx.save();
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    // The painted world.
    ctx.drawImage(this.background, this.track.minX, this.track.minY);
    this.drawSkids(ctx, race);
    this.drawCars(ctx, race, now);
    this.drawParticles(ctx, race);
    ctx.restore();
    this.drawHud(ctx, race, now);
    if (race.screen === SCREEN_TITLE) this.drawTitle(ctx, race, now);
    if (race.screen === SCREEN_COUNTDOWN) this.drawCountdown(ctx, race);
    if (race.screen === SCREEN_FINISHED && race.results) this.drawResults(ctx, race, now);
  }

  updateCamera(race) {
    const player = race.player();
    const track = this.track;
    if (race.screen === SCREEN_TITLE) {
      const w = track.maxX - track.minX;
      const h = track.maxY - track.minY;
      this.camera.zoom = Math.min(VIEW_W / w, VIEW_H / h) * 0.96;
      this.camera.x = (track.minX + track.maxX) / 2;
      this.camera.y = (track.minY + track.maxY) / 2;
      return;
    }
    const speed = Math.abs(player.speed);
    const targetZoom = 1.12 - clamp(speed / 58, 0, 1) * 0.22;
    this.camera.zoom += (targetZoom - this.camera.zoom) * 0.08;
    const lookX = player.x + Math.cos(player.heading) * speed * 0.45;
    const lookY = player.y + Math.sin(player.heading) * speed * 0.45;
    // Snap when far away (first frame, or after a reset) so the player is
    // never left at the edge of the screen while the camera catches up.
    if (Math.hypot(lookX - this.camera.x, lookY - this.camera.y) > 320) {
      this.camera.x = lookX;
      this.camera.y = lookY;
      this.camera.zoom = targetZoom;
    } else {
      this.camera.x += (lookX - this.camera.x) * 0.12;
      this.camera.y += (lookY - this.camera.y) * 0.12;
    }
  }

  drawSkids(ctx, race) {
    ctx.save();
    ctx.strokeStyle = 'rgba(15,15,18,0.4)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const skid of race.skids) {
      ctx.globalAlpha = clamp(skid.life / 14, 0, 0.5);
      ctx.beginPath();
      ctx.moveTo(skid.x1, skid.y1);
      ctx.lineTo(skid.x2, skid.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawCars(ctx, race, now) {
    const order = [...race.cars].sort((a, b) => (a.def.player ? 1 : 0) - (b.def.player ? 1 : 0));
    for (const car of order) this.drawCar(ctx, car, now);
  }

  drawCar(ctx, car, now) {
    const def = car.def;
    ctx.save();
    ctx.translate(car.x, car.y);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(2, 4, 17, 10, car.heading, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.heading);
    // Body: a tapered single-seater silhouette.
    ctx.beginPath();
    ctx.moveTo(15, -6);
    ctx.lineTo(10, -8);
    ctx.lineTo(-10, -8);
    ctx.lineTo(-14, -5);
    ctx.lineTo(-14, 5);
    ctx.lineTo(-10, 8);
    ctx.lineTo(10, 8);
    ctx.lineTo(15, 6);
    ctx.closePath();
    ctx.fillStyle = def.color;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = def.dark;
    ctx.stroke();
    // Nose stripe and front wing.
    ctx.fillStyle = def.accent;
    ctx.fillRect(8, -2, 7, 4);
    ctx.fillStyle = def.dark;
    ctx.fillRect(14, -9, 3, 18);
    // Cockpit and helmet.
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.ellipse(1, 0, 6, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = def.accent;
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = def.dark;
    ctx.fillRect(-16, -9, 3, 18);
    // Number roundel on the nose.
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(7, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.font = '700 7px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(def.number), 7, 0.5);
    // Brake lights.
    ctx.fillStyle = 'rgba(239,68,68,0.9)';
    ctx.fillRect(-15.5, -6, 1.8, 3);
    ctx.fillRect(-15.5, 3, 1.8, 3);
    ctx.restore();
    // Player marker: a small chevron above the car.
    if (def.player) {
      const bob = Math.sin(now / 240) * 2;
      ctx.save();
      ctx.translate(car.x, car.y - 26 + bob);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(0, 7);
      ctx.lineTo(-7, -3);
      ctx.lineTo(7, -3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  drawParticles(ctx, race) {
    for (const p of race.particles) {
      const t = p.life / p.maxLife;
      if (p.kind === 'smoke') {
        ctx.fillStyle = `rgba(226,226,226,${0.34 * t})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.6), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'dust') {
        ctx.fillStyle = `rgba(190,160,110,${0.45 * t})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(250,204,21,${t})`;
        ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      }
    }
  }

  // ---- HUD ---------------------------------------------------------------

  panel(ctx, x, y, w, h, alpha = 0.62) {
    ctx.fillStyle = `rgba(10,12,18,${alpha})`;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  drawHud(ctx, race, now) {
    if (race.screen === SCREEN_TITLE) return;
    const player = race.player();
    const ps = race.playerState();
    const place = race.positionOf(0);
    const lap = clamp(ps.crossings, 1, RACE_LAPS);

    // Top centre: lap and position.
    this.panel(ctx, VIEW_W / 2 - 150, 14, 300, 74);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText(`LAP ${lap}/${RACE_LAPS}`, VIEW_W / 2, 46);
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillStyle = place === 1 ? '#fbbf24' : '#f8fafc';
    ctx.fillText(`P${place} / ${race.cars.length}`, VIEW_W / 2, 74);

    // Top left: times.
    this.panel(ctx, 14, 14, 208, 74);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText('TIME', 28, 34);
    ctx.fillText('BEST LAP', 28, 56);
    ctx.fillText('LAST LAP', 28, 78);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(formatTime(race.raceTime), 110, 35);
    ctx.fillText(formatTime(race.bestLap), 110, 57);
    ctx.fillText(formatTime(race.lastLap), 110, 79);

    // Top right: live standings.
    const rows = race.standings();
    this.panel(ctx, VIEW_W - 222, 14, 208, 24 + rows.length * 24);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText('STANDINGS', VIEW_W - 208, 34);
    rows.forEach((row, i) => {
      const y = 56 + i * 24;
      ctx.fillStyle = row.car.def.color;
      ctx.beginPath();
      ctx.arc(VIEW_W - 202, y - 4, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = row.i === 0 ? '#fbbf24' : '#e2e8f0';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText(`${i + 1}. ${row.car.def.name}`, VIEW_W - 190, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(row.finish !== null ? formatTime(row.finish) : `L${clamp(race.perCar[row.i].crossings, 1, RACE_LAPS)}`, VIEW_W - 28, y);
      ctx.textAlign = 'left';
    });

    // Bottom right: speedometer.
    this.panel(ctx, VIEW_W - 222, VIEW_H - 108, 208, 94);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 52px system-ui, sans-serif';
    ctx.fillText(String(formatSpeed(player.speed)), VIEW_W - 66, VIEW_H - 46);
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('km/h', VIEW_W - 28, VIEW_H - 46);
    // Speed bar.
    const ratio = clamp(Math.abs(player.speed) / 58, 0, 1);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(VIEW_W - 208, VIEW_H - 32, 180, 8);
    ctx.fillStyle = ratio > 0.85 ? '#ef4444' : '#22c55e';
    ctx.fillRect(VIEW_W - 208, VIEW_H - 32, 180 * ratio, 8);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(TRACK_NAME.toUpperCase(), VIEW_W - 208, VIEW_H - 84);

    // Bottom left: minimap.
    this.drawMinimap(ctx, race);

    // Centre messages.
    if (race.messageTimer > 0) {
      ctx.textAlign = 'center';
      ctx.font = '800 44px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(10,12,18,0.55)';
      const w = ctx.measureText(race.message).width + 48;
      this.panel(ctx, VIEW_W / 2 - w / 2, VIEW_H / 2 - 118, w, 64, 0.55);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(race.message, VIEW_W / 2, VIEW_H / 2 - 74);
    }
    if (race.wrongWay) {
      ctx.textAlign = 'center';
      ctx.font = '800 34px system-ui, sans-serif';
      ctx.fillStyle = Math.floor(now / 300) % 2 === 0 ? '#ef4444' : '#f8fafc';
      ctx.fillText('WRONG WAY', VIEW_W / 2, VIEW_H / 2 + 60);
    }
    if (race.screen === SCREEN_RACING || race.screen === SCREEN_FINISHED) {
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(226,232,240,0.75)';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText('WASD / Arrows — drive · Space — handbrake · P — pause · M — mute', 16, VIEW_H - 14);
    }
  }

  drawMinimap(ctx, race) {
    const track = this.track;
    const x0 = 14;
    const y0 = VIEW_H - 168;
    const w = 208;
    const h = 130;
    this.panel(ctx, x0, y0, w, h);
    const tw = track.maxX - track.minX;
    const th = track.maxY - track.minY;
    const scale = Math.min((w - 24) / tw, (h - 24) / th);
    const cx = x0 + w / 2 - ((track.minX + track.maxX) / 2) * scale;
    const cy = y0 + h / 2 - ((track.minY + track.maxY) / 2) * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 + 4, y0 + 4, w - 8, h - 8);
    ctx.clip();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.samples.forEach(([x, y], i) => {
      const px = cx + x * scale;
      const py = cy + y * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    // Start line tick.
    const s = track.samples[0];
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + s[0] * scale - 6, cy + s[1] * scale);
    ctx.lineTo(cx + s[0] * scale + 6, cy + s[1] * scale);
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.def.player ? '#fbbf24' : car.def.color;
      ctx.beginPath();
      ctx.arc(cx + car.x * scale, cy + car.y * scale, car.def.player ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.def.player) {
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawCountdown(ctx, race) {
    const cx = VIEW_W / 2;
    const cy = 190;
    this.panel(ctx, cx - 150, cy - 44, 300, 88, 0.72);
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(cx - 64 + i * 64, cy, 22, 0, Math.PI * 2);
      ctx.fillStyle = i < race.lights ? '#ef4444' : '#334155';
      ctx.fill();
      if (i < race.lights) {
        ctx.fillStyle = 'rgba(239,68,68,0.35)';
        ctx.beginPath();
        ctx.arc(cx - 64 + i * 64, cy, 28, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText('GET READY', cx, cy + 68);
  }

  drawTitle(ctx, race, now) {
    ctx.fillStyle = 'rgba(8,10,16,0.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 84px system-ui, sans-serif';
    ctx.fillText(GAME_TITLE, VIEW_W / 2, 250);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText(`${TRACK_NAME} · ${RACE_LAPS} LAPS · 6 CARS`, VIEW_W / 2, 296);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText('Out-brake them into Sunset Hairpin. Drift the Esses. Win the ridge.', VIEW_W / 2, 340);
    const blink = Math.floor(now / 500) % 2 === 0;
    if (blink) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 30px system-ui, sans-serif';
      ctx.fillText('PRESS ENTER OR CLICK TO RACE', VIEW_W / 2, 470);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText('WASD or Arrow Keys — drive   ·   Space — handbrake drift   ·   P — pause   ·   M — mute', VIEW_W / 2, 530);
    ctx.fillText('Six original cars, one original circuit. No two laps play the same.', VIEW_W / 2, 562);
    // The grid, listed in starting order.
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    const gridOrder = [5, 1, 2, 3, 4, 0];
    const grid = gridOrder.map((i) => CARS[i]);
    ctx.fillText(
      `GRID:  ${grid.map((d) => `#${d.number} ${d.name}`).join('   ·   ')}`,
      VIEW_W / 2,
      620,
    );
  }

  drawResults(ctx, race, now) {
    ctx.fillStyle = 'rgba(8,10,16,0.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const rows = race.results;
    const w = 620;
    const h = 150 + rows.length * 40;
    const x = VIEW_W / 2 - w / 2;
    const y = VIEW_H / 2 - h / 2;
    this.panel(ctx, x, y, w, h, 0.88);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 40px system-ui, sans-serif';
    ctx.fillText('RACE RESULTS', VIEW_W / 2, y + 58);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText(`${TRACK_NAME} · ${RACE_LAPS} laps · Best lap ${formatTime(race.bestLap)}`, VIEW_W / 2, y + 88);
    rows.forEach((row, i) => {
      const ry = y + 118 + i * 40;
      ctx.textAlign = 'left';
      ctx.fillStyle = row.color;
      ctx.beginPath();
      ctx.arc(x + 34, ry - 5, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i === 0 ? '#fbbf24' : '#f8fafc';
      ctx.font = '800 19px system-ui, sans-serif';
      ctx.fillText(`${row.place}`, x + 56, ry);
      ctx.font = '700 19px system-ui, sans-serif';
      ctx.fillText(row.name, x + 92, ry);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.fillText(row.team, x + 200, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 18px system-ui, sans-serif';
      const gap = i === 0 ? formatTime(row.time) : `+${(row.time - rows[0].time).toFixed(3)}s`;
      ctx.fillText(row.finished ? gap : `~${formatTime(row.time)}`, x + w - 28, ry);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 20px system-ui, sans-serif';
    const blink = Math.floor(now / 500) % 2 === 0;
    if (blink) ctx.fillText('PRESS R TO RACE AGAIN', VIEW_W / 2, y + h - 26);
  }
}

export { CORNER_NAMES, CARS };
