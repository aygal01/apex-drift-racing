// HUD and menus for Apex Drift Racing: the DOM overlay (lap, position,
// timer, speed, boost meter, minimap, messages) plus the track/car picker
// and the results table.

export function formatTime(s) {
  if (!isFinite(s) || s <= 0) return '--:--.-';
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, '0')}`;
}

const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

export class Hud {
  constructor() {
    this.el = (id) => document.getElementById(id);
    this.minimap = this.el('minimap');
    this.mmCtx = this.minimap.getContext('2d');
    this._selTrack = 0;
    this._selCar = 0;
  }

  buildMenu(tracks, cars, onStart) {
    const tl = this.el('track-list');
    tl.innerHTML = '';
    tracks.forEach((t, i) => {
      const d = document.createElement('div');
      d.className = 'pick' + (i === this._selTrack ? ' sel' : '');
      d.innerHTML = `<div class="name">${t.name}</div><div class="sub">${t.sub}</div>` +
        `<div class="bars"><span>Difficulty <b>${t.difficulty}</b></span><span>Laps <b>${t.laps}</b></span></div>`;
      d.addEventListener('click', () => {
        this._selTrack = i;
        tl.querySelectorAll('.pick').forEach((el, j) => el.classList.toggle('sel', j === i));
      });
      tl.appendChild(d);
    });
    const cl = this.el('car-list');
    cl.innerHTML = '';
    cars.forEach((c, i) => {
      const d = document.createElement('div');
      d.className = 'pick' + (i === this._selCar ? ' sel' : '');
      d.innerHTML = `<div class="swatch" style="background:${c.color}"></div>` +
        `<div class="name">${c.name}</div><div class="sub">${c.maker} — ${c.desc}</div>` +
        `<div class="bars"><span>Top <b>${Math.round(c.topSpeed * 0.62)} km/h</b></span>` +
        `<span>Accel <b>${'●'.repeat(Math.round(c.accel / 90))}</b></span>` +
        `<span>Drift <b>${'●'.repeat(Math.round(c.drift * 2))}</b></span></div>`;
      d.addEventListener('click', () => {
        this._selCar = i;
        cl.querySelectorAll('.pick').forEach((el, j) => el.classList.toggle('sel', j === i));
      });
      cl.appendChild(d);
    });
    this.el('btn-start').onclick = () => onStart(this._selTrack, this._selCar);
  }

  get selection() {
    return { track: this._selTrack, car: this._selCar };
  }

  set selection(v) {
    this._selTrack = v.track;
    this._selCar = v.car;
  }

  showMenu() {
    this.el('menu').classList.remove('hidden');
    this.el('results').classList.add('hidden');
    this.el('pause').classList.add('hidden');
    this.el('hud').classList.add('hidden');
  }

  showRace() {
    this.el('menu').classList.add('hidden');
    this.el('results').classList.add('hidden');
    this.el('pause').classList.add('hidden');
    this.el('hud').classList.remove('hidden');
  }

  showPause(on) {
    this.el('pause').classList.toggle('hidden', !on);
  }

  showResults(results, playerName) {
    this.el('hud').classList.add('hidden');
    this.el('results').classList.remove('hidden');
    const title = this.el('results-title');
    const sub = this.el('results-sub');
    const me = results.find((r) => r.name === playerName);
    if (me && me.pos === 1) {
      title.textContent = '🏆 You Win!';
      sub.textContent = 'Champion of the grid. The trophy is yours — defend it next race.';
    } else if (me) {
      title.textContent = `Finished ${ORDINAL[me.pos - 1]}`;
      sub.textContent = me.pos <= 3
        ? 'On the podium. One cleaner lap and the win is yours.'
        : 'Race complete. Study the gaps, pick a faster car, go again.';
    } else {
      title.textContent = 'Race Complete';
      sub.textContent = '';
    }
    const body = this.el('results-body');
    body.innerHTML = '';
    for (const r of results) {
      const tr = document.createElement('tr');
      if (r.name === playerName) tr.className = 'me';
      tr.innerHTML = `<td>${r.pos}</td><td>${r.name}</td><td>${r.car}</td>` +
        `<td>${formatTime(r.bestLap)}</td><td>${formatTime(r.total)}</td>`;
      body.appendChild(tr);
    }
  }

  setCountdown(text) {
    this.el('countdown').textContent = text;
  }

  setMessage(text, ms = 0) {
    const m = this.el('hud-msg');
    m.textContent = text;
    if (ms > 0) {
      clearTimeout(this._msgTimer);
      this._msgTimer = setTimeout(() => { m.textContent = ''; }, ms);
    }
  }

  updateRace(game) {
    const p = game.player;
    this.el('hud-lap').querySelector('.val').textContent =
      `${Math.min(p.lap, game.track.laps)}/${game.track.laps}`;
    const posEl = this.el('hud-pos').querySelector('.val');
    const posText = ORDINAL[p.position - 1] || `${p.position}th`;
    if (this._lastPos !== undefined && p.position < this._lastPos) {
      posEl.style.color = '#7dff8a';
      setTimeout(() => { posEl.style.color = ''; }, 900);
    }
    this._lastPos = p.position;
    posEl.textContent = posText;
    this.el('hud-time').textContent = formatTime(game.raceTime);
    this.el('hud-best').textContent = formatTime(p.bestLap);
    const kmh = Math.round(Math.abs(p.speed) * 0.62);
    this.el('hud-speed').innerHTML = `${kmh} <small>km/h</small>`;
    const bars = this.el('boostbar').querySelectorAll('i');
    bars.forEach((b, i) => b.classList.toggle('on', i < p.boost));
    this.drawMinimap(game);
  }

  drawMinimap(game) {
    const ctx = this.mmCtx;
    const W = this.minimap.width;
    const H = this.minimap.height;
    const b = game.track.bounds;
    const sx = W / (b.maxX - b.minX);
    const sy = H / (b.maxY - b.minY);
    const s = Math.min(sx, sy) * 0.94;
    const ox = (W - (b.maxX - b.minX) * s) / 2;
    const oy = (H - (b.maxY - b.minY) * s) / 2;
    ctx.clearRect(0, 0, W, H);
    ctx.beginPath();
    game.track.points.forEach((p, i) => {
      const x = ox + (p.x - b.minX) * s;
      const y = oy + (p.y - b.minY) * s;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = '#8b98ac';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#e8ecf2';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (const car of game.cars) {
      const x = ox + (car.x - b.minX) * s;
      const y = oy + (car.y - b.minY) * s;
      ctx.fillStyle = car.isPlayer ? '#ffd23e' : car.spec.color;
      ctx.beginPath();
      ctx.arc(x, y, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#14100a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }
}
