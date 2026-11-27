// Skyline Courier — missions: three sorties with different goals, plus
// free flight. A mission is a list of rings to fly through in order, then
// (sometimes) a landing. Rings are golden circles in the sky; flying
// through the next one scores and arms the one after it.

import { mulberry32 } from './random.js';

// A ring: centre, radius, and the direction its face points (the course
// direction when you reach it).
function ring(x, y, z, nx, ny, nz, r = 14) {
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x, y, z, nx: nx / len, ny: ny / len, nz: nz / len, r, passed: false };
}

function courseRings(points, radius = 14) {
  const rings = [];
  for (let i = 0; i < points.length; i++) {
    const [x, y, z] = points[i];
    const next = points[(i + 1) % points.length];
    rings.push(ring(x, y, z, next[0] - x, next[1] - y, next[2] - z, radius));
  }
  return rings;
}

export const MISSIONS = [
  {
    id: 'rings',
    name: 'Ring Run',
    short: '8 rings around the island',
    description: 'Thread all 8 golden rings in order. Quick passes build a combo multiplier — smooth, fast flying pays.',
    timeLimit: 0,
    fuelStart: 100,
    rings: courseRings([
      [280, 130, -380], [520, 160, -880], [60, 150, -1250], [-420, 140, -920],
      [-520, 170, -320], [-260, 130, 260], [240, 120, 480], [40, 100, 140],
    ]),
    landAt: null,
    reward: 1000,
  },
  {
    id: 'island',
    name: 'Island Hop',
    short: '4 rings, then land up north',
    description: 'Follow the ring trail north across the island and put the plane down on the North Strip. A smooth touchdown is worth more than speed.',
    timeLimit: 0,
    fuelStart: 100,
    rings: courseRings([
      [150, 130, -520], [-170, 150, -920], [210, 140, -1320], [0, 120, -1520],
    ]),
    landAt: 'North Strip',
    reward: 1500,
  },
  {
    id: 'storm',
    name: 'Storm Timer',
    short: '10 rings against the clock',
    description: 'Ten rings, 180 seconds, and a tight fuel load. Every ring buys 15 more seconds — fly clean and the clock is yours.',
    timeLimit: 180,
    fuelStart: 62,
    rings: courseRings([
      [300, 140, -300], [-200, 160, -600], [480, 170, -1000], [-480, 150, -1100],
      [100, 130, -1400], [-350, 180, -300], [420, 120, 250], [-120, 150, 500],
      [350, 170, -700], [0, 110, -60],
    ], 13),
    landAt: null,
    reward: 1200,
  },
];

// Fresh per-sortie mission state (a copy of the mission's rings, so the
// shared definitions never mutate).
export function newMissionRun(mission) {
  return {
    mission,
    rings: mission.rings.map((r) => ({ ...r })),
    nextRing: 0,
    score: 0,
    combo: 0,
    comboTimer: 0,
    timeLeft: mission.timeLimit,
    elapsed: 0,
    complete: false,
    failed: false,
    message: null,
    messageTimer: 0,
  };
}

export function freeFlightRun() {
  return {
    mission: null,
    rings: [],
    nextRing: 0,
    score: 0,
    combo: 0,
    comboTimer: 0,
    timeLeft: 0,
    elapsed: 0,
    complete: false,
    failed: false,
    message: null,
    messageTimer: 0,
  };
}

// Score for passing a ring: base 100, times a combo that grows when rings
// come within 12 seconds of each other (x1, x2, x3).
export function ringScore(run) {
  run.combo = run.comboTimer > 0 ? Math.min(3, run.combo + 1) : 1;
  run.comboTimer = 12;
  return 100 * run.combo;
}

// Advance the mission clock and the combo timer by dt seconds.
export function stepMission(run, dt) {
  run.elapsed += dt;
  if (run.comboTimer > 0) {
    run.comboTimer -= dt;
    if (run.comboTimer <= 0) run.combo = 0;
  }
  if (run.messageTimer > 0) {
    run.messageTimer -= dt;
    if (run.messageTimer <= 0) run.message = null;
  }
  if (run.timeLeft > 0) {
    run.timeLeft -= dt;
    if (run.timeLeft <= 0) {
      run.timeLeft = 0;
      run.failed = true;
      run.message = 'OUT OF TIME';
      run.messageTimer = 5;
    }
  }
}

// Did the plane just fly through the next ring? The test is geometric:
// the plane crossed the ring's plane within its radius this step.
export function checkRingPass(run, prev, cur) {
  const ring = run.rings[run.nextRing];
  if (!ring) return null;
  const dPrev = (prev.x - ring.x) * ring.nx + (prev.y - ring.y) * ring.ny + (prev.z - ring.z) * ring.nz;
  const dCur = (cur.x - ring.x) * ring.nx + (cur.y - ring.y) * ring.ny + (cur.z - ring.z) * ring.nz;
  if (dPrev > 0 && dCur <= 0) {
    const dx = cur.x - ring.x;
    const dy = cur.y - ring.y;
    const dz = cur.z - ring.z;
    const radial = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - dCur * dCur));
    if (radial < ring.r) {
      ring.passed = true;
      run.nextRing += 1;
      const gained = ringScore(run);
      run.score += gained;
      if (run.mission && run.mission.id === 'storm') run.timeLeft += 15;
      const last = run.nextRing >= run.rings.length;
      run.message = last
        ? 'ALL RINGS CLEAR'
        : `RING ${run.nextRing}/${run.rings.length}  +${gained}`;
      run.messageTimer = 2.5;
      return { ring, gained, last };
    }
  }
  return null;
}

// Deterministic cloud puffs, so the sky looks the same every run.
export function makeClouds(seed = 1337) {
  const rng = mulberry32(seed);
  const clouds = [];
  for (let i = 0; i < 42; i++) {
    clouds.push({
      x: (rng() - 0.5) * 5200,
      y: 300 + rng() * 260,
      z: (rng() - 0.5) * 5200,
      rx: 60 + rng() * 130,
      ry: 14 + rng() * 22,
    });
  }
  return clouds;
}
