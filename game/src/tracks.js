// Tracks for Apex Drift Racing: centreline sampling, lookups and scenery.
// Every track is a closed loop of control points smoothed with Catmull-Rom
// splines, then sampled into a dense polyline with cumulative distances so
// cars, AI and the renderer can all ask "where is distance d on the track".

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleLoop(control, perSeg) {
  const pts = [];
  const n = control.length;
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n];
    const p1 = control[i];
    const p2 = control[(i + 1) % n];
    const p3 = control[(i + 2) % n];
    for (let j = 0; j < perSeg; j++) {
      const t = j / perSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      pts.push({ x, y });
    }
  }
  return pts;
}

export const TRACK_DEFS = [
  {
    id: 'ember-loop',
    name: 'Ember Loop',
    sub: 'Sunset speedway · fast sweepers, one late chicane',
    difficulty: 'Easy',
    laps: 3,
    width: 150,
    seed: 101,
    par: 29, // seconds for a clean lap at a good pace
    grass: '#3d7a3a',
    grassDark: '#356b33',
    asphalt: '#3a3f47',
    edge: '#e8e8e8',
    control: [
      { x: 0, y: -950 }, { x: 650, y: -950 }, { x: 1050, y: -650 },
      { x: 1150, y: -100 }, { x: 950, y: 350 }, { x: 1050, y: 700 },
      { x: 600, y: 950 }, { x: 0, y: 900 }, { x: -650, y: 950 },
      { x: -1050, y: 650 }, { x: -1150, y: 0 }, { x: -950, y: -600 },
    ],
  },
  {
    id: 'serpent-canyon',
    name: 'Serpent Canyon',
    sub: 'Desert esses · a snake that bites if you brake late',
    difficulty: 'Medium',
    laps: 3,
    width: 132,
    seed: 202,
    par: 35,
    grass: '#a97e46',
    grassDark: '#966f3c',
    asphalt: '#41454e',
    edge: '#ffd23e',
    control: [
      { x: 0, y: -1000 }, { x: 550, y: -950 }, { x: 950, y: -650 },
      { x: 650, y: -300 }, { x: 1000, y: -50 }, { x: 750, y: 300 },
      { x: 1000, y: 650 }, { x: 550, y: 900 }, { x: 0, y: 1000 },
      { x: -550, y: 900 }, { x: -1000, y: 650 }, { x: -700, y: 300 },
      { x: -1000, y: -50 }, { x: -650, y: -350 }, { x: -950, y: -700 },
      { x: -450, y: -1000 },
    ],
  },
  {
    id: 'harbor-hairpins',
    name: 'Harbor Hairpins',
    sub: 'Dockside night circuit · two hairpins, zero mercy',
    difficulty: 'Hard',
    laps: 3,
    width: 124,
    seed: 303,
    par: 39,
    grass: '#2e4a68',
    grassDark: '#27405c',
    asphalt: '#33373f',
    edge: '#ff5d5d',
    control: [
      { x: 0, y: -900 }, { x: 700, y: -900 }, { x: 1050, y: -650 },
      { x: 700, y: -450 }, { x: 450, y: -150 }, { x: 950, y: 50 },
      { x: 1050, y: 450 }, { x: 600, y: 550 }, { x: 250, y: 850 },
      { x: -350, y: 900 }, { x: -950, y: 750 }, { x: -1050, y: 350 },
      { x: -600, y: 250 }, { x: -850, y: -150 }, { x: -1000, y: -550 },
      { x: -500, y: -750 },
    ],
  },
];

export class Track {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.laps = def.laps;
    this.width = def.width;
    this.points = sampleLoop(def.control, 24);
    this.count = this.points.length;
    // Cumulative distance along the loop, cum[i] = distance to points[i].
    this.cum = new Float64Array(this.count + 1);
    for (let i = 0; i < this.count; i++) {
      const a = this.points[i];
      const b = this.points[(i + 1) % this.count];
      this.cum[i + 1] = this.cum[i] + Math.hypot(b.x - a.x, b.y - a.y);
    }
    this.length = this.cum[this.count];
    this.bounds = this.computeBounds();
    this.decor = this.scatterDecor(def.seed);
    // Boost pads sit on the racing line at fixed fractions of a lap.
    this.pads = [0.2, 0.52, 0.8].map((f) => ({ along: f * this.length, w: 120, h: this.width - 30 }));
    // Nitro cells: 8 pickups spread around the lap, alternating sides.
    this.pickups = [];
    for (let i = 0; i < 8; i++) {
      const f = (i + 0.5) / 8;
      this.pickups.push({
        along: f * this.length,
        lateral: i % 2 === 0 ? -this.width * 0.22 : this.width * 0.22,
        taken: false,
        respawn: 0,
      });
    }
  }

  computeBounds() {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of this.points) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const m = 750; // margin around the road, so off-track runs stay on grass
    return { minX: minX - m, minY: minY - m, maxX: maxX + m, maxY: maxY + m };
  }

  scatterDecor(seed) {
    const rng = mulberry32(seed);
    const items = [];
    const b = this.bounds;
    for (let i = 0; i < 260; i++) {
      const x = b.minX + rng() * (b.maxX - b.minX);
      const y = b.minY + rng() * (b.maxY - b.minY);
      const near = this.nearest(x, y, 0);
      if (near.dist < this.width / 2 + 46) continue; // keep the road clear
      if (near.dist > this.width / 2 + 520) continue; // keep it near the action
      const r = rng();
      const kind = r < 0.55 ? 'tree' : r < 0.75 ? 'bush' : r < 0.9 ? 'rock' : 'stand';
      items.push({ x, y, kind, s: 0.7 + rng() * 0.9, rot: rng() * Math.PI * 2 });
    }
    return items;
  }

  wrap(d) {
    let v = d % this.length;
    if (v < 0) v += this.length;
    return v;
  }

  // Binary search: index i such that cum[i] <= d < cum[i+1].
  segmentAt(d) {
    const w = this.wrap(d);
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid + 1] <= w) lo = mid + 1;
      else hi = mid;
    }
    return lo % this.count;
  }

  pointAt(d) {
    const i = this.segmentAt(d);
    const w = this.wrap(d);
    const segLen = this.cum[i + 1] - this.cum[i];
    const t = segLen > 0 ? (w - this.cum[i]) / segLen : 0;
    const a = this.points[i];
    const b = this.points[(i + 1) % this.count];
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  tangentAt(d) {
    const a = this.pointAt(d - 3);
    const b = this.pointAt(d + 3);
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  }

  // How sharply the road turns ahead: 0 = straight, 1 = hairpin.
  curvatureAhead(d, look) {
    const t0 = this.tangentAt(d);
    const t1 = this.tangentAt(d + look);
    const cross = Math.abs(t0.x * t1.y - t0.y * t1.x);
    return Math.min(1, cross * 1.6);
  }

  // Closest centreline sample near (x, y), searching a window around `guess`.
  nearest(x, y, guess) {
    const n = this.count;
    let g = ((guess % n) + n) % n;
    let best = -1;
    let bestD2 = Infinity;
    const win = 48;
    for (let k = -win; k <= win; k++) {
      const i = (g + k + n) % n;
      const p = this.points[i];
      const dx = p.x - x;
      const dy = p.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    // A slow car can jump the window after a spin; fall back to a full scan.
    if (bestD2 > (this.width * 2) ** 2) {
      for (let i = 0; i < n; i++) {
        const p = this.points[i];
        const dx = p.x - x;
        const dy = p.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
    }
    return { index: best, dist: Math.sqrt(bestD2), along: this.cum[best] };
  }
}

export function buildTrack(def) {
  return new Track(def);
}
