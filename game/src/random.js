// Skyline Courier — seeded random numbers and value noise.
// Every random choice in the game comes from here, so one seed rebuilds
// the same island, the same ring course and the same clouds every run.

// mulberry32: a small fast seeded PRNG.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Integer hash -> [0, 1). Stable for any integer lattice point.
export function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

// 2D value noise in [-1, 1], bilinear-smoothed lattice noise.
export function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const a = hash2(ix, iz) * 2 - 1;
  const b = hash2(ix + 1, iz) * 2 - 1;
  const c = hash2(ix, iz + 1) * 2 - 1;
  const d = hash2(ix + 1, iz + 1) * 2 - 1;
  const ux = smooth(fx);
  const uz = smooth(fz);
  const top = a + (b - a) * ux;
  const bottom = c + (d - c) * ux;
  return top + (bottom - top) * uz;
}

// Fractal Brownian motion: 3 octaves of value noise.
export function fbm(x, z) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum;
}

// Pick a deterministic element from an array with a seeded RNG.
export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}
