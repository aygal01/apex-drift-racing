// Race orchestration for Apex Drift Racing: the state machine (menu demo,
// countdown, race, pause, results), lap and position tracking, nitro cells,
// boost pads, skid marks and particles.

import { Track } from './tracks.js';
import { createCar, placeOnGrid, AI_NAMES } from './cars.js';
import { stepCar, collideCars, clamp } from './physics.js';
import { makeAiDriver } from './ai.js';

const AI_SKILLS = [0.92, 0.85, 0.78, 0.7, 0.6];

export class Game {
  constructor(trackDef, carSpec, hud, audio, input, renderer) {
    this.hud = hud;
    this.audio = audio;
    this.input = input;
    this.renderer = renderer;
    this.trackDef = trackDef;
    this.carSpec = carSpec;
    this.track = new Track(trackDef);
    this.renderer.prerender(this.track);
    this.state = 'menu';
    this.demo = true;
    this.autoPlayer = false;
    this.raceTime = 0;
    this.countdownT = 0;
    this.lastCount = 4;
    this.skids = [];
    this.particles = [];
    this.results = null;
    this.finishDelay = 0;
    this._msgCooldown = 0;
    this.buildField();
  }

  buildField() {
    const cars = [];
    const player = createCar(this.carSpec, { isPlayer: true, name: 'You' });
    cars.push(player);
    // Rivals: the other three cars plus a second livery of the player's car,
    // each with its own skill so the field stays close all race.
    const pool = Game.rosterPool(this.carSpec);
    AI_NAMES.forEach((name, i) => {
      const spec = pool[i % pool.length];
      const rival = createCar(spec, {
        name,
        aiSkill: AI_SKILLS[i % AI_SKILLS.length],
        lane: (i % 3 - 1) * 30,
      });
      cars.push(rival);
    });
    this.cars = cars;
    this.player = player;
    this.drivers = cars.map((c) => (c.isPlayer ? null : makeAiDriver(c, this.track)));
    // Grid: rivals ahead, player last — the comeback is the game.
    const order = [...cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    order.forEach((c, i) => placeOnGrid(c, this.track, i));
    this.skids = [];
    this.particles = [];
    this.raceTime = 0;
    this.results = null;
    this.finishDelay = 0;
    for (const c of cars) {
      c.px = c.x;
      c.py = c.y;
    }
  }

  static rosterPool(playerSpec) {
    // Import-free pool: rebuilt by main.js through Game.setRoster.
    return Game._roster.filter((c) => c.id !== playerSpec.id).concat([playerSpec]);
  }

  // Start a fresh race from the menu.
  startRace() {
    this.buildField();
    this.state = 'countdown';
    this.demo = false;
    this.autoPlayer = false;
    this.countdownT = 3.4;
    this.lastCount = 4;
    this.hud.showRace();
    this.hud.setCountdown('3');
    this.hud.setMessage('');
    this.audio.ensure();
  }

  toMenu() {
    this.buildField();
    this.state = 'menu';
    this.demo = true;
    this.autoPlayer = false;
    this.hud.showMenu();
    this.audio.engineOff();
    this.audio.stopMusic();
  }

  togglePause() {
    if (this.state === 'race' || this.state === 'countdown') {
      this._pausedFrom = this.state;
      this.state = 'paused';
      this.hud.showPause(true);
      this.audio.engineOff();
    } else if (this.state === 'paused') {
      this.state = this._pausedFrom;
      this.hud.showPause(false);
      if (this.state === 'race') this.audio.ensure();
    }
  }

  update(dt) {
    if (this.state === 'menu') {
      // Attract mode: the whole field drives itself behind the menu.
      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        if (!this.drivers[i]) this.drivers[i] = makeAiDriver(car, this.track);
        stepCar(car, this.drivers[i](dt), dt, this.track);
      }
      collideCars(this.cars);
      this.updateFx(dt);
      return;
    }
    if (this.state === 'paused') return;
    if (this.state === 'countdown') {
      this.countdownT -= dt;
      const n = Math.ceil(this.countdownT);
      if (n !== this.lastCount && n >= 1) {
        this.lastCount = n;
        this.hud.setCountdown(String(n));
        this.audio.beep(false);
      }
      if (this.countdownT <= 0) {
        this.state = 'race';
        this.hud.setCountdown('GO!');
        this.audio.beep(true);
        this.hud.setMessage('GO!', 900);
        setTimeout(() => this.hud.setCountdown(''), 700);
        this.audio.startMusic();
        for (const c of this.cars) {
          c.lapStart = 0;
          c.prevAlong = c.along;
          c.total = 0;
        }
      }
      return;
    }
    if (this.state === 'finished') return;
    // --- racing ---
    this.raceTime += dt;
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      let input;
      if (car.isPlayer && this.autoPlayer && this.drivers[0]) input = this.drivers[0](dt);
      else if (car.isPlayer) input = this.input.drive();
      else input = this.drivers[i](dt);
      if (car.finished) {
        // Finished cars cruise to a gentle stop past the line.
        input = { throttle: 0.25, brake: 0, steer: 0, handbrake: false, boost: false };
        if (car.speed < 40) input.throttle = 0;
      }
      car.px = car.x;
      car.py = car.y;
      stepCar(car, input, dt, this.track);
      this.checkLap(car);
      this.checkPads(car);
      this.checkPickups(car);
      if (car.drifting) this.spawnSmoke(car);
      if (car.boostActive > 0) this.spawnFlame(car);
    }
    collideCars(this.cars);
    this.updatePositions();
    this.updateFx(dt);
    this.updatePickups(dt);
    // Player audio + messages.
    const p = this.player;
    const speedN = clamp(Math.abs(p.speed) / p.spec.topSpeed, 0, 1);
    this.audio.engine(speedN, this.input.drive().throttle, p.drifting, p.offTrack);
    if (p.wrongWay) this.hud.setMessage('⚠ WRONG WAY!');
    else if (p.offTrack && p.offTrackTime > 1.2) this.hud.setMessage('Off track — slow!');
    else if (this._msgCooldown <= 0) this.hud.setMessage('');
    this._msgCooldown -= dt;
    // Player finished: let the field settle, then show the table.
    if (p.finished && this.finishDelay <= 0) this.finishDelay = 2.2;
    if (this.finishDelay > 0) {
      this.finishDelay -= dt;
      if (this.finishDelay <= 0) this.finishRace();
    }
  }

  checkLap(car) {
    const lap = Math.floor(car.total / this.track.length) + 1;
    if (lap > car.lap && !car.finished) {
      const lapTime = this.raceTime - car.lapStart;
      car.lapStart = this.raceTime;
      car.lapTimes.push(lapTime);
      if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lap = lap;
      if (car.isPlayer) {
        if (lap > this.track.laps) {
          car.finished = true;
          car.finishTime = this.raceTime;
          this.hud.setMessage('🏁 FINISH!', 2000);
          this._msgCooldown = 2;
          this.audio.fanfare();
        } else if (lap === this.track.laps) {
          this.hud.setMessage('FINAL LAP!', 1800);
          this._msgCooldown = 1.8;
          this.audio.beep(true);
        } else {
          this.hud.setMessage(`LAP ${lap}`, 1200);
          this._msgCooldown = 1.2;
          this.audio.beep(false);
        }
      }
      if (lap > this.track.laps && !car.isPlayer) {
        car.finished = true;
        car.finishTime = this.raceTime;
      }
    }
  }

  checkPads(car) {
    if (car.padCooldown > 0) return;
    for (const pad of this.track.pads) {
      let d = Math.abs(car.along - pad.along);
      d = Math.min(d, this.track.length - d);
      if (d < 55) {
        const p = this.track.pointAt(pad.along);
        if (Math.hypot(car.x - p.x, car.y - p.y) < this.track.width / 2) {
          car.speed = Math.min(car.speed + 170, car.spec.topSpeed * 1.45);
          car.padCooldown = 2.5;
          if (car.isPlayer) this.audio.pad();
          for (let i = 0; i < 10; i++) {
            this.particles.push({
              x: car.x, y: car.y,
              vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 120,
              life: 0.5, maxLife: 0.5, size: 5, color: '#ff9d00', kind: 'spark',
            });
          }
          break;
        }
      }
    }
  }

  checkPickups(car) {
    for (const pk of this.track.pickups) {
      if (pk.taken) continue;
      let d = Math.abs(car.along - pk.along);
      d = Math.min(d, this.track.length - d);
      if (d < 42) {
        const p = this.track.pointAt(pk.along);
        const t = this.track.tangentAt(pk.along);
        const x = p.x - t.y * pk.lateral;
        const y = p.y + t.x * pk.lateral;
        if (Math.hypot(car.x - x, car.y - y) < 36) {
          pk.taken = true;
          pk.respawn = 14;
          car.boost = Math.min(3, car.boost + 1);
          if (car.isPlayer) this.audio.pickup();
          for (let i = 0; i < 8; i++) {
            this.particles.push({
              x, y,
              vx: (Math.random() - 0.5) * 160, vy: (Math.random() - 0.5) * 160,
              life: 0.6, maxLife: 0.6, size: 4, color: '#ffd23e', kind: 'spark',
            });
          }
        }
      }
    }
  }

  updatePickups(dt) {
    for (const pk of this.track.pickups) {
      if (pk.taken) {
        pk.respawn -= dt;
        if (pk.respawn <= 0) pk.taken = false;
      }
    }
  }

  updatePositions() {
    const ranked = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.total - a.total;
    });
    ranked.forEach((c, i) => { c.position = i + 1; });
  }

  spawnSmoke(car) {
    const bx = car.x - Math.cos(car.heading) * 18;
    const by = car.y - Math.sin(car.heading) * 18;
    this.particles.push({
      x: bx + (Math.random() - 0.5) * 14, y: by + (Math.random() - 0.5) * 14,
      vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
      life: 0.7, maxLife: 0.7, size: 7, color: '#cfd4da', kind: 'smoke',
    });
    const s = { x1: car.px, y1: car.py, x2: car.x, y2: car.y, life: 2.2, maxLife: 2.2 };
    this.skids.push(s);
    if (this.skids.length > 420) this.skids.splice(0, this.skids.length - 420);
  }

  spawnFlame(car) {
    this.particles.push({
      x: car.x - Math.cos(car.heading) * 24,
      y: car.y - Math.sin(car.heading) * 24,
      vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40,
      life: 0.3, maxLife: 0.3, size: 6, color: '#ff7a1a', kind: 'spark',
    });
  }

  updateFx(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const s of this.skids) s.life -= dt;
    this.skids = this.skids.filter((s) => s.life > 0);
  }

  finishRace() {
    this.state = 'finished';
    this.audio.engineOff();
    this.audio.stopMusic();
    // Unfinished rivals get an estimated total so the table stays honest.
    for (const c of this.cars) {
      if (!c.finished) {
        const remaining = Math.max(0, this.track.laps * this.track.length - c.total);
        c.finishTime = this.raceTime + remaining / 300;
      }
    }
    this.updatePositions();
    this.results = [...this.cars]
      .sort((a, b) => a.position - b.position)
      .map((c) => ({
        pos: c.position,
        name: c.name,
        car: c.spec.name,
        bestLap: c.bestLap,
        total: c.finishTime,
      }));
    this.hud.showResults(this.results, 'You');
  }

  // --- screenshot staging: deterministic race and finish states ---
  setupRaceShot() {
    this.buildField();
    this.state = 'race';
    this.demo = false;
    this.autoPlayer = true;
    // The shot player drives itself, so it stays on the road while the
    // screenshot is taken instead of coasting off into the grass.
    this.player.aiSkill = 0.85;
    this.drivers[0] = makeAiDriver(this.player, this.track);
    this.raceTime = 47.3;
    this.hud.showRace();
    this.hud.setCountdown('');
    // Mid-lap 2, field spread out: the player chasing the leader into a corner.
    const base = this.track.length * 0.45;
    this.cars.forEach((car, i) => {
      const along = this.track.wrap(base + (5 - i) * 72);
      const p = this.track.pointAt(along);
      const t = this.track.tangentAt(along);
      const lat = (i % 2 === 0 ? -1 : 1) * 38;
      car.x = p.x - t.y * lat;
      car.y = p.y + t.x * lat;
      car.heading = Math.atan2(t.y, t.x);
      car.speed = 300 + (5 - i) * 8;
      car.driftVel = car.isPlayer ? 60 : 0;
      car.drifting = car.isPlayer;
      const near = this.track.nearest(car.x, car.y, 0);
      car.nearestIndex = near.index;
      car.along = near.along;
      car.prevAlong = near.along;
      car.total = this.track.length + near.along;
      car.lap = 2;
      car.lapStart = 19.1;
      car.lapTimes = [28.2];
      car.bestLap = 28.2;
      car.boost = car.isPlayer ? 2 : 1;
      car.px = car.x;
      car.py = car.y;
      if (car.isPlayer) this.spawnSmoke(car);
    });
    this.updatePositions();
    this.hud.updateRace(this);
  }

  setupFinishShot() {
    this.setupRaceShot();
    const times = [95.4, 96.8, 98.1, 99.6, 101.2, 104.7];
    this.cars.forEach((car, i) => {
      car.finished = true;
      car.finishTime = times[i];
      car.bestLap = 28.2 + i * 0.4;
    });
    this.raceTime = 104.7;
    this.updatePositions();
    this.finishRace();
    this.hud.updateRace(this);
  }
}

// The full roster, set once by main.js so rival cars can reuse it.
Game._roster = [];
Game.setRoster = function (roster) {
  Game._roster = roster;
};
