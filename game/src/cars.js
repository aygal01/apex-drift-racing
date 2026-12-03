// The car roster for Apex Drift Racing: four original cars that genuinely
// play differently — top speed, acceleration, grip and drift appetite are
// all tuned apart, so the choice matters on every track.

export const CARS = [
  {
    id: 'comet',
    name: 'Comet S',
    maker: 'Vanta Works',
    desc: 'Balanced all-rounder. Forgiving, quick everywhere.',
    color: '#e23b3b',
    dark: '#8f1d1d',
    shape: 'wedge',
    topSpeed: 430,
    accel: 300,
    grip: 1.0,
    drift: 1.0,
  },
  {
    id: 'falcon',
    name: 'Falcon GT',
    maker: 'Aurel Motors',
    desc: 'Top speed king. Slow off the line, unstoppable on straights.',
    color: '#2f7fe0',
    dark: '#174a8f',
    shape: 'long',
    topSpeed: 472,
    accel: 248,
    grip: 0.95,
    drift: 0.9,
  },
  {
    id: 'badger',
    name: 'Badger X',
    maker: 'Koda Racing',
    desc: 'Rocket launches out of hairpins. Runs out of breath up top.',
    color: '#37b24d',
    dark: '#1d6b2e',
    shape: 'boxy',
    topSpeed: 398,
    accel: 365,
    grip: 1.12,
    drift: 0.85,
  },
  {
    id: 'vortex',
    name: 'Vortex R',
    maker: 'Nadir Lab',
    desc: 'Drift monster. Slides through corners, drinks nitro.',
    color: '#9b5de5',
    dark: '#5b2a9e',
    shape: 'round',
    topSpeed: 445,
    accel: 285,
    grip: 0.85,
    drift: 1.35,
  },
];

export const AI_NAMES = ['Mara Voss', 'Kenji Sato', 'Lena Ortiz', 'Tomas Beck', 'Iris Chen'];

// Cars on the grid: the player plus five rivals.
export const RACERS = 6;

export function carById(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}

// A car on the track: position, heading, speed and race state.
export function createCar(spec, opts = {}) {
  return {
    spec,
    name: opts.name || spec.name,
    isPlayer: !!opts.isPlayer,
    aiSkill: opts.aiSkill || 0,
    x: 0,
    y: 0,
    heading: -Math.PI / 2,
    speed: 0,
    driftVel: 0, // lateral slide speed, positive = sliding right
    steerVis: 0, // smoothed steering for the renderer
    nearestIndex: 0,
    along: 0,
    prevAlong: 0,
    total: 0, // continuous race progress (length * laps + along)
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: 0,
    finished: false,
    finishTime: 0,
    position: 6,
    boost: 1, // nitro cells carried, 0..3
    boostActive: 0, // seconds of boost left
    boostCooldown: 0,
    padCooldown: 0,
    offTrack: false,
    offTrackTime: 0,
    drifting: false,
    wrongWay: false,
    wrongWayTime: 0,
    lane: opts.lane || 0, // AI preferred lateral offset
    aiTarget: null,
  };
}

// Place a car on the starting grid: `slot` 0 is pole, cars sit two abreast
// behind the line so the player starts last and has to fight forward.
export function placeOnGrid(car, track, slot) {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -1 : 1;
  const along = track.wrap(-46 - row * 62);
  const p = track.pointAt(along);
  const t = track.tangentAt(along);
  const nx = -t.y;
  const ny = t.x;
  const lat = side * 34;
  car.x = p.x + nx * lat;
  car.y = p.y + ny * lat;
  car.heading = Math.atan2(t.y, t.x);
  car.speed = 0;
  car.driftVel = 0;
  const near = track.nearest(car.x, car.y, 0);
  car.nearestIndex = near.index;
  car.along = near.along;
  car.prevAlong = near.along;
  car.total = 0;
  car.lap = 1;
}
