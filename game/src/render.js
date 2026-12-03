// Renderer for Apex Drift Racing: a top-down camera that follows the
// player car (always pointing up), a pre-rendered track background, and
// dynamic cars, skid marks, particles and speed effects drawn each frame.

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.bg = null;
    this.track = null;
    this.vignette = null;
  }

  // Pre-render everything static (grass, decor, asphalt) once per track so
  // the per-frame work stays cheap.
  prerender(track) {
    this.track = track;
    const b = track.bounds;
    const w = Math.ceil(b.maxX - b.minX);
    const h = Math.ceil(b.maxY - b.minY);
    const bg = document.createElement('canvas');
    bg.width = w;
    bg.height = h;
    const c = bg.getContext('2d');
    c.translate(-b.minX, -b.minY);
    // Grass with two tones and speckles.
    c.fillStyle = track.def.grass;
    c.fillRect(b.minX, b.minY, w, h);
    const rng = (() => {
      let s = track.def.seed * 7 + 13;
      return () => {
        s = (s * 16807) % 2147483647;
        return s / 2147483647;
      };
    })();
    c.fillStyle = track.def.grassDark;
    for (let i = 0; i < 900; i++) {
      const x = b.minX + rng() * w;
      const y = b.minY + rng() * h;
      c.globalAlpha = 0.25 + rng() * 0.3;
      c.beginPath();
      c.arc(x, y, 3 + rng() * 14, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    // Decor: trees, bushes, rocks, grandstands.
    for (const d of track.decor) {
      c.save();
      c.translate(d.x, d.y);
      c.rotate(d.rot);
      if (d.kind === 'tree') {
        c.fillStyle = '#1f4d24';
        c.beginPath();
        c.arc(0, 0, 20 * d.s, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#2f6b34';
        c.beginPath();
        c.arc(-4 * d.s, -4 * d.s, 13 * d.s, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#5a3d22';
        c.beginPath();
        c.arc(0, 0, 5 * d.s, 0, Math.PI * 2);
        c.fill();
      } else if (d.kind === 'bush') {
        c.fillStyle = '#2a5c2e';
        c.beginPath();
        c.arc(0, 0, 11 * d.s, 0, Math.PI * 2);
        c.fill();
      } else if (d.kind === 'rock') {
        c.fillStyle = '#8b8f96';
        c.beginPath();
        c.arc(0, 0, 9 * d.s, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#6d7178';
        c.beginPath();
        c.arc(2 * d.s, 2 * d.s, 5 * d.s, 0, Math.PI * 2);
        c.fill();
      } else {
        c.fillStyle = '#c8ccd4';
        c.fillRect(-34 * d.s, -16 * d.s, 68 * d.s, 32 * d.s);
        c.fillStyle = '#e23b3b';
        c.fillRect(-34 * d.s, -16 * d.s, 68 * d.s, 8 * d.s);
      }
      c.restore();
    }
    // Track: coloured edge, then asphalt, then a dashed centre line.
    const path = new Path2D();
    track.points.forEach((p, i) => {
      if (i === 0) path.moveTo(p.x, p.y);
      else path.lineTo(p.x, p.y);
    });
    path.closePath();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = track.def.edge;
    c.lineWidth = track.width + 14;
    c.stroke(path);
    c.strokeStyle = track.def.asphalt;
    c.lineWidth = track.width;
    c.stroke(path);
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 3;
    c.setLineDash([26, 30]);
    c.stroke(path);
    c.setLineDash([]);
    // Start/finish line: a checkered band across the road at distance 0.
    const sp = track.pointAt(0);
    const st = track.tangentAt(0);
    const nx = -st.y;
    const ny = st.x;
    const cell = 9;
    const half = track.width / 2;
    for (let i = -half; i < half; i += cell) {
      for (let j = 0; j < 2; j++) {
        const even = (Math.round(i / cell) + j) % 2 === 0;
        c.fillStyle = even ? '#f5f5f5' : '#141414';
        const cx = sp.x + nx * (i + cell / 2) + st.x * (j * cell - cell);
        const cy = sp.y + ny * (i + cell / 2) + st.y * (j * cell - cell);
        c.save();
        c.translate(cx, cy);
        c.rotate(Math.atan2(st.y, st.x));
        c.fillRect(-cell / 2, -cell / 2, cell, cell);
        c.restore();
      }
    }
    this.bg = bg;
    this.bgBounds = b;
  }

  draw(game) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const player = game.player;
    ctx.clearRect(0, 0, W, H);
    // Base grass everywhere, so the camera never shows void outside the
    // pre-rendered background.
    ctx.fillStyle = this.track.def.grass;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    // Camera: player centred, pointing up.
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 2 - player.heading);
    ctx.translate(-player.x, -player.y);
    const b = this.bgBounds;
    ctx.drawImage(this.bg, b.minX, b.minY);
    this.drawPads(ctx, game);
    this.drawPickups(ctx, game);
    this.drawSkids(ctx, game);
    for (const car of game.cars) this.drawCar(ctx, car);
    this.drawParticles(ctx, game);
    ctx.restore();
    // Screen-space speed lines when flat out.
    const speedN = Math.abs(player.speed) / player.spec.topSpeed;
    if (speedN > 0.82 && game.state === 'race') {
      ctx.save();
      ctx.globalAlpha = (speedN - 0.82) * 2.2;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const a = (i * 137.5) % 360;
        const r0 = 330 + ((i * 53) % 90);
        const x0 = W / 2 + Math.cos(a) * r0;
        const y0 = H / 2 + Math.sin(a) * r0;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(W / 2 + Math.cos(a) * (r0 + 46), H / 2 + Math.sin(a) * (r0 + 46));
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawPads(ctx, game) {
    const now = performance.now() / 1000;
    for (const pad of game.track.pads) {
      const p = game.track.pointAt(pad.along);
      const t = game.track.tangentAt(pad.along);
      const pulse = 0.55 + 0.35 * Math.sin(now * 5 + pad.along);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(t.y, t.x));
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#ff7a1a';
      ctx.fillRect(-pad.w / 2, -pad.h / 2, pad.w, pad.h);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffd23e';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 36 - 12, -pad.h / 2 + 12);
        ctx.lineTo(i * 36 + 12, -pad.h / 2 + 12);
        ctx.lineTo(i * 36, pad.h / 2 - 12);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawPickups(ctx, game) {
    const now = performance.now() / 1000;
    for (const pk of game.track.pickups) {
      if (pk.taken) continue;
      const p = game.track.pointAt(pk.along);
      const t = game.track.tangentAt(pk.along);
      const x = p.x - t.y * pk.lateral;
      const y = p.y + t.x * pk.lateral;
      const bob = Math.sin(now * 4 + pk.along) * 2;
      ctx.save();
      ctx.translate(x, y + bob);
      ctx.fillStyle = 'rgba(255,210,62,0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.strokeStyle = '#b8860b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7a5200';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', 0, 1);
      ctx.restore();
    }
  }

  drawSkids(ctx, game) {
    ctx.save();
    ctx.strokeStyle = 'rgba(15,15,18,0.5)';
    ctx.lineCap = 'round';
    for (const s of game.skids) {
      ctx.globalAlpha = Math.max(0, s.life / s.maxLife) * 0.6;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawParticles(ctx, game) {
    for (const p of game.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a * (p.kind === 'smoke' ? 0.5 : 0.9);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (p.kind === 'smoke' ? 2 - a : 1), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawCar(ctx, car) {
    const spec = car.spec;
    const len = spec.shape === 'long' ? 50 : spec.shape === 'boxy' ? 42 : 46;
    const wid = spec.shape === 'round' ? 24 : 22;
    ctx.save();
    ctx.translate(car.x, car.y);
    // Name tag for rivals (world-aligned, not rotated with the car).
    if (!car.isPlayer) {
      ctx.fillStyle = 'rgba(8,10,16,0.75)';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      const w = ctx.measureText(car.name).width + 10;
      roundedRect(ctx, -w / 2, -len / 2 - 24, w, 15, 7);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(car.name, 0, -len / 2 - 13);
    }
    ctx.rotate(car.heading + Math.PI / 2);
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 3;
      roundedRect(ctx, -wid / 2 - 4, -len / 2 - 4, wid + 8, len + 8, 10);
      ctx.stroke();
      // Gold chevron ahead of the player's car so it reads at a glance.
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(0, -len / 2 - 16);
      ctx.lineTo(-7, -len / 2 - 6);
      ctx.lineTo(7, -len / 2 - 6);
      ctx.closePath();
      ctx.fill();
    }
    // Wheels (front pair steers visually).
    ctx.fillStyle = '#111';
    const wy = -len / 2 + 8;
    const ry = len / 2 - 10;
    for (const [wx, wyy, steer] of [
      [-wid / 2 - 2, wy, car.steerVis],
      [wid / 2 - 2, wy, car.steerVis],
      [-wid / 2 - 2, ry, 0],
      [wid / 2 - 2, ry, 0],
    ]) {
      ctx.save();
      ctx.translate(wx + 2, wyy);
      ctx.rotate(steer * 0.4);
      ctx.fillRect(-3, -7, 6, 14);
      ctx.restore();
    }
    // Body.
    const grad = ctx.createLinearGradient(0, -len / 2, 0, len / 2);
    grad.addColorStop(0, spec.color);
    grad.addColorStop(1, spec.dark);
    ctx.fillStyle = grad;
    roundedRect(ctx, -wid / 2, -len / 2, wid, len, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Windshield + roof + spoiler, shaped per silhouette.
    ctx.fillStyle = 'rgba(10,18,30,0.85)';
    if (spec.shape === 'wedge') {
      ctx.beginPath();
      ctx.moveTo(-wid / 2 + 3, -len / 2 + 12);
      ctx.lineTo(wid / 2 - 3, -len / 2 + 12);
      ctx.lineTo(wid / 2 - 6, -4);
      ctx.lineTo(-wid / 2 + 6, -4);
      ctx.closePath();
      ctx.fill();
    } else {
      roundedRect(ctx, -wid / 2 + 3, -len / 2 + 11, wid - 6, 12, 4);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundedRect(ctx, -wid / 2 + 4, 2, wid - 8, 10, 4);
    ctx.fill();
    ctx.fillStyle = spec.dark;
    ctx.fillRect(-wid / 2 - 1, len / 2 - 5, wid + 2, 4);
    // Headlights.
    ctx.fillStyle = '#fff8c9';
    ctx.beginPath();
    ctx.arc(-wid / 2 + 5, -len / 2 + 3, 2.4, 0, Math.PI * 2);
    ctx.arc(wid / 2 - 5, -len / 2 + 3, 2.4, 0, Math.PI * 2);
    ctx.fill();
    // Boost flame.
    if (car.boostActive > 0) {
      ctx.fillStyle = '#ff9d00';
      ctx.beginPath();
      ctx.moveTo(-6, len / 2 + 2);
      ctx.lineTo(0, len / 2 + 20 + Math.random() * 8);
      ctx.lineTo(6, len / 2 + 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
