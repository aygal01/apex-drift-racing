// AI opponents for Apex Drift Racing. Each driver chases a point up the
// road on its own preferred lane, brakes for corners it can see coming and
// drifts the sharp ones — with a skill spread, so the field stays close
// instead of spreading out into a parade.

import { clamp, angleDiff } from './physics.js';

export function makeAiDriver(car, track) {
  const skill = car.aiSkill; // 0..1, higher = faster and braver
  let lanePhase = Math.random() * Math.PI * 2;
  let boostHeld = 0;
  return function drive(dt) {
    const input = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
    if (car.finished) return input;

    const speed = Math.abs(car.speed);
    const lookAhead = 130 + speed * 0.42;
    // Lane wanders gently so rivals overtake and defend instead of queuing.
    lanePhase += dt * 0.25;
    const lane = car.lane + Math.sin(lanePhase) * 14;
    const target = track.pointAt(car.along + lookAhead);
    const tan = track.tangentAt(car.along + lookAhead);
    const tx = target.x - tan.y * lane;
    const ty = target.y + tan.x * lane;

    const wantHeading = Math.atan2(ty - car.y, tx - car.x);
    const diff = angleDiff(wantHeading, car.heading);
    input.steer = clamp(diff * 2.4, -1, 1);
    car.aiTarget = { x: tx, y: ty };

    // Corner speed: the sharper the road ahead, the slower the target.
    const curveNear = track.curvatureAhead(car.along + 90, 260);
    const curveFar = track.curvatureAhead(car.along + 320, 320);
    const curve = Math.max(curveNear, curveFar * 0.8);
    const top = car.spec.topSpeed * (car.offTrack ? 0.55 : 1);
    const targetSpeed = top * (1 - curve * (0.62 - skill * 0.22));
    if (speed < targetSpeed) input.throttle = 1;
    else if (speed > targetSpeed + 26) input.brake = 0.85;
    else input.throttle = 0.35;

    // Drift the sharp corners when fast enough and skilled enough.
    if (curveNear > 0.55 && speed > 240 && skill > 0.45) {
      input.handbrake = true;
      input.steer = clamp(input.steer * 1.25, -1, 1);
    }

    // Use nitro on a straight when one is carried.
    boostHeld -= dt;
    if (car.boost > 0 && curve < 0.15 && speed > 200 && boostHeld <= 0) {
      input.boost = true;
      boostHeld = 7 + Math.random() * 5;
    }
    return input;
  };
}
