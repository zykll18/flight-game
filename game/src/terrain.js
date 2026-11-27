// Skyline Courier — the island: terrain heights, the airfield and the
// far strip. World units are metres. x east, z south, y up. Heading 0 is
// north (-z). The main runway runs north-south through the origin.

import { fbm, valueNoise } from './random.js';

// Airfield layout. Both runways run north-south; the far strip is the
// destination of the Island Hop mission.
export const RUNWAYS = [
  { name: 'Home', cx: 0, cz: 0, length: 520, width: 26 },
  { name: 'North Strip', cx: 0, cz: -1600, length: 420, width: 22 },
];

const SEA_EDGE = -650; // west of here the land falls into the sea
const RIDGE_START = 520; // east of here the mountain ridge rises

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Raw island height before the airfields are flattened into it.
// The island sits on a +26 m base so most of it is dry grassland; only
// the west falloff drops below sea level.
export function rawHeight(x, z) {
  // Rolling hills, 3-octave noise, about +-38 m around the base.
  let h = 26 + fbm(x * 0.004, z * 0.004) * 40;
  // A second, tighter layer for bumps and gullies.
  h += valueNoise(x * 0.02, z * 0.02) * 7;
  // The sea swallows the west edge.
  const sea = smoothstep(SEA_EDGE, SEA_EDGE - 260, x);
  h = h * (1 - sea) + -10 * sea;
  // The mountain ridge climbs to the east.
  const ridge = smoothstep(RIDGE_START, RIDGE_START + 420, x);
  h += ridge * (120 + fbm(x * 0.006 + 40, z * 0.006) * 70);
  // A tall peak far to the north-east, a landmark for navigation.
  const dx = x - 900;
  const dz = z + 1400;
  const d2 = dx * dx + dz * dz;
  h += 210 * Math.exp(-d2 / (420 * 420));
  return h;
}

// Distance from (x, z) to the flat apron of a runway, in metres.
// 0 inside the apron, growing outside it.
function apronDistance(x, z, rwy) {
  const dx = Math.max(0, Math.abs(x - rwy.cx) - (rwy.width / 2 + 70));
  const dz = Math.max(0, Math.abs(z - rwy.cz) - (rwy.length / 2 + 90));
  return Math.sqrt(dx * dx + dz * dz);
}

// The height the plane and the camera actually see: raw island, flattened
// to sea level around each runway so the strips sit on flat ground.
export function heightAt(x, z) {
  let h = rawHeight(x, z);
  for (const rwy of RUNWAYS) {
    const d = apronDistance(x, z, rwy);
    const flat = 1 - smoothstep(0, 140, d);
    h = h * (1 - flat);
  }
  return h;
}

// Colour of terrain by height and slope, as [r, g, b] 0-255.
// Sand only on the shore (west, where the land meets the sea); the flat
// aprons around the runways are grass, not beach.
export function terrainColor(x, z, h, slope) {
  if (h < 1.2 && x < -420) return [224, 196, 132]; // beach sand
  if (h < 2.5 && x < -420) return [238, 222, 160]; // dry sand fringe
  const t = clamp((h - 2) / 90, 0, 1);
  // Grass darkens with height, rock takes over on steep slopes.
  let r = 96 - t * 22;
  let g = 148 - t * 52;
  let b = 74 - t * 18;
  const rock = smoothstep(0.45, 0.9, slope);
  r = r * (1 - rock) + 122 * rock;
  g = g * (1 - rock) + 116 * rock;
  b = b * (1 - rock) + 108 * rock;
  const snow = smoothstep(150, 210, h);
  r = r * (1 - snow) + 238 * snow;
  g = g * (1 - snow) + 240 * snow;
  b = b * (1 - snow) + 246 * snow;
  return [r | 0, g | 0, b | 0];
}

// Build the terrain mesh around (cx, cz): a grid of quads, each split into
// two triangles, with per-triangle colours. Triangles are plain objects
// {p: [[x,y,z] x3], c: [r,g,b], water: bool} ready for the painter.
export function buildTerrainMesh(cx, cz, step, half) {
  const tris = [];
  const n = half * 2;
  const heights = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      heights[j * (n + 1) + i] = heightAt(cx - half * step + i * step, cz - half * step + j * step);
    }
  }
  const at = (i, j) => heights[j * (n + 1) + i];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x0 = cx - half * step + i * step;
      const z0 = cz - half * step + j * step;
      const h00 = at(i, j);
      const h10 = at(i + 1, j);
      const h01 = at(i, j + 1);
      const h11 = at(i + 1, j + 1);
      const mid = (h00 + h10 + h01 + h11) / 4;
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
      const col = terrainColor(x0 + step / 2, z0 + step / 2, mid, slope);
      // Water only where the island itself is below sea level — the flat
      // aprons around the runways sit at 0 m too, but they are dry land.
      const water = rawHeight(x0 + step / 2, z0 + step / 2) < 0.6;
      const c = water ? [38, 110, 168] : col;
      tris.push({
        p: [[x0, h00, z0], [x0 + step, h10, z0], [x0 + step, h11, z0 + step]],
        c, water,
      });
      tris.push({
        p: [[x0, h00, z0], [x0 + step, h11, z0 + step], [x0, h01, z0 + step]],
        c, water,
      });
    }
  }
  return tris;
}

// Runway surface quads (dark asphalt, drawn over the flattened terrain),
// plus centre dashes and threshold bars as thin bright quads.
export function runwayQuads() {
  const quads = [];
  for (const rwy of RUNWAYS) {
    const hw = rwy.width / 2;
    const hl = rwy.length / 2;
    quads.push({
      p: [
        [rwy.cx - hw, 0.4, rwy.cz - hl],
        [rwy.cx + hw, 0.4, rwy.cz - hl],
        [rwy.cx + hw, 0.4, rwy.cz + hl],
        [rwy.cx - hw, 0.4, rwy.cz + hl],
      ],
      c: [52, 54, 60],
    });
    // White edge lines.
    for (const s of [-1, 1]) {
      quads.push({
        p: [
          [rwy.cx + s * (hw - 1.2), 0.5, rwy.cz - hl + 8],
          [rwy.cx + s * (hw - 0.4), 0.5, rwy.cz - hl + 8],
          [rwy.cx + s * (hw - 0.4), 0.5, rwy.cz + hl - 8],
          [rwy.cx + s * (hw - 1.2), 0.5, rwy.cz + hl - 8],
        ],
        c: [235, 235, 228],
      });
    }
    // Centre dashes, one every 40 m.
    for (let z = rwy.cz - hl + 30; z < rwy.cz + hl - 30; z += 40) {
      quads.push({
        p: [
          [rwy.cx - 0.9, 0.5, z],
          [rwy.cx + 0.9, 0.5, z],
          [rwy.cx + 0.9, 0.5, z + 18],
          [rwy.cx - 0.9, 0.5, z + 18],
        ],
        c: [240, 240, 232],
      });
    }
    // Threshold bars at both ends.
    for (const end of [-1, 1]) {
      const z = rwy.cz + end * (hl - 14);
      for (let k = -3; k <= 3; k++) {
        quads.push({
          p: [
            [rwy.cx + k * 3.4 - 1.1, 0.5, z - 9],
            [rwy.cx + k * 3.4 + 1.1, 0.5, z - 9],
            [rwy.cx + k * 3.4 + 1.1, 0.5, z + 9],
            [rwy.cx + k * 3.4 - 1.1, 0.5, z + 9],
          ],
          c: [240, 240, 232],
        });
      }
    }
  }
  return quads;
}

// Airfield buildings: a hangar and a small tower beside the home runway,
// as axis-aligned boxes [cx, cy, cz, w, h, d, color].
export function airfieldBuildings() {
  return [
    { cx: 48, cy: 0, cz: -60, w: 34, h: 11, d: 24, c: [214, 90, 62] }, // hangar
    { cx: 48, cy: 0, cz: -92, w: 18, h: 7, d: 14, c: [226, 214, 188] }, // office
    { cx: -46, cy: 0, cz: 40, w: 8, h: 26, d: 8, c: [200, 205, 210] }, // tower
    { cx: -46, cy: 26, cz: 40, w: 12, h: 6, d: 12, c: [52, 90, 130] }, // tower cab
  ];
}

// A windsock near the home runway threshold, drawn as a pole + cone.
export function windsock() {
  return { x: -34, z: -220, height: 9 };
}
