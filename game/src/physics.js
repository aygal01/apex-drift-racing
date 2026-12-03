// Arcade car physics for Apex Drift Racing: acceleration, braking, steering
// that bites harder at low speed, handbrake drift with lateral slide, grass
// slowdown, nitro boost and simple car-to-car collisions.

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Display speed: internal units are roughly 1.6 units per km/h.
export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.62);
}

export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// One physics step for a car. `input` is { throttle 0..1, brake 0..1,
// steer -1..1, handbrake bool, boost bool }. Returns nothing; the car is
// mutated in place. Race progress (lap/total) is advanced here too.
export function stepCar(car, input, dt, track) {
  const spec = car.spec;
  const top = spec.topSpeed * (car.offTrack ? 0.55 : 1);

  // --- longitudinal ---
  if (input.throttle > 0 && car.speed < top) {
    car.speed += spec.accel * input.throttle * dt * (car.boostActive > 0 ? 1.5 : 1);
  }
  if (input.brake > 0) {
    if (car.speed > 12) {
      car.speed -= 520 * input.brake * dt;
    } else {
      car.speed -= 170 * input.brake * dt; // reverse, capped below
      if (car.speed < -110) car.speed = -110;
    }
  }
  // Rolling drag + a little extra when sliding sideways.
  const drag = 26 + Math.abs(car.driftVel) * 0.55;
  car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), drag * dt);
  if (Math.abs(car.speed) < 2 && input.throttle === 0 && input.brake === 0) car.speed = 0;

  // --- nitro boost ---
  if (car.boostCooldown > 0) car.boostCooldown -= dt;
  if (car.boostActive > 0) {
    car.boostActive -= dt;
    if (car.speed < top * 1.38) car.speed += 260 * dt;
  } else if (input.boost && car.boost > 0 && car.boostCooldown <= 0 && car.speed > 40) {
    car.boost -= 1;
    car.boostActive = 1.6;
    car.boostCooldown = 0.6;
  }

  // --- steering ---
  const speedN = clamp(Math.abs(car.speed) / spec.topSpeed, 0, 1);
  const steerAuthority = 2.35 * (1 - speedN * 0.62) * spec.grip;
  const dir = car.speed >= 0 ? 1 : -1;
  car.heading += input.steer * steerAuthority * dt * dir * (0.35 + 0.65 * speedN);
  car.steerVis += (input.steer - car.steerVis) * Math.min(1, dt * 10);

  // --- drift ---
  const wantDrift = input.handbrake && Math.abs(car.speed) > 170;
  car.drifting = wantDrift;
  if (wantDrift) {
    // Extra rotation plus lateral slide; the slide bleeds a little speed.
    car.heading += input.steer * 1.5 * spec.drift * dt * dir;
    car.driftVel += input.steer * 260 * spec.drift * dt;
    car.speed -= Math.abs(car.speed) * 0.22 * dt;
  }
  car.driftVel *= Math.exp(-3.2 * dt * (wantDrift ? 0.45 : 1));
  car.driftVel = clamp(car.driftVel, -190, 190);

  // --- integrate ---
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const nx = -fy;
  const ny = fx;
  car.x += (fx * car.speed + nx * car.driftVel) * dt;
  car.y += (fy * car.speed + ny * car.driftVel) * dt;

  // --- track position ---
  const near = track.nearest(car.x, car.y, car.nearestIndex);
  car.nearestIndex = near.index;
  car.prevAlong = car.along;
  car.along = near.along;
  car.offTrack = near.dist > track.width / 2 - 6;
  if (car.offTrack) car.offTrackTime += dt;
  else car.offTrackTime = 0;

  // Progress along the loop, handling the wrap at the start/finish line.
  let delta = car.along - car.prevAlong;
  if (delta < -track.length / 2) delta += track.length;
  else if (delta > track.length / 2) delta -= track.length;
  // Ignore wild jumps (respawn/teleport) so they cannot fake a lap.
  // Progress only counts while on the road: cutting across the infield
  // moves the nearest centreline point, but earns no race distance.
  if (Math.abs(delta) < 260 && !car.offTrack) car.total += delta;

  // Wrong-way: moving backwards along the track for a while.
  if (car.speed > 60 && delta < -0.5) car.wrongWayTime += dt;
  else if (delta > 0.5) car.wrongWayTime = Math.max(0, car.wrongWayTime - dt * 2);
  car.wrongWay = car.wrongWayTime > 0.8;

  if (car.padCooldown > 0) car.padCooldown -= dt;
}

// Push overlapping cars apart and trade a little speed, so the field can
// bump and rub without anyone getting stuck inside another car.
export function collideCars(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 36;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = avg * 0.96 + (a.speed - avg) * 0.4;
        b.speed = avg * 0.96 + (b.speed - avg) * 0.4;
        a.driftVel += -ux * 30;
        b.driftVel += ux * 30;
      }
    }
  }
}
