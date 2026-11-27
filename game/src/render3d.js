// Skyline Courier — the 3D view. A small software renderer: project the
// world into camera space, sort the triangles by depth (painter's
// algorithm) and fill them on a 2D canvas. No library, no WebGL — the
// whole picture is drawn from triangles the game builds itself.

import { buildTerrainMesh, runwayQuads, airfieldBuildings, windsock } from './terrain.js';
import { forwardVector } from './flight.js';

// The aircraft, built from triangles in its own local space:
// +z forward (nose), +y up, +x right. About 12 m long.
const PLANE = (() => {
  const tris = [];
  const add = (a, b, c, color) => tris.push({ p: [a, b, c], c: color });
  const quad = (a, b, c, d, color) => {
    add(a, b, c, color);
    add(a, c, d, color);
  };
  const ORANGE = [232, 116, 44];
  const CREAM = [244, 238, 224];
  const DARK = [52, 58, 66];
  const GLASS = [38, 84, 128];
  // Fuselage: a tapered diamond section, nose tip to tail tip.
  const secs = [
    { z: 6.0, r: 0.02 }, { z: 4.6, r: 0.5 }, { z: 1.5, r: 0.85 },
    { z: -2.5, r: 0.78 }, { z: -4.8, r: 0.5 }, { z: -5.6, r: 0.06 },
  ];
  for (let i = 0; i < secs.length - 1; i++) {
    const s0 = secs[i];
    const s1 = secs[i + 1];
    const top0 = [0, s0.r * 0.95, s0.z];
    const top1 = [0, s1.r * 0.95, s1.z];
    const rgt0 = [s0.r, -0.08, s0.z];
    const rgt1 = [s1.r, -0.08, s1.z];
    const bot0 = [0, -s0.r * 0.8, s0.z];
    const bot1 = [0, -s1.r * 0.8, s1.z];
    const lft0 = [-s0.r, -0.08, s0.z];
    const lft1 = [-s1.r, -0.08, s1.z];
    const belly = i >= 2 ? DARK : ORANGE;
    quad(top0, rgt0, rgt1, top1, i < 2 ? CREAM : ORANGE);
    quad(top0, top1, lft1, lft0, i < 2 ? CREAM : ORANGE);
    quad(rgt0, bot0, bot1, rgt1, belly);
    quad(lft0, lft1, bot1, bot0, belly);
  }
  // Canopy: a low glasshouse over the front fuselage.
  quad([0, 0.95, 4.1], [0.42, 0.45, 3.4], [0.42, 0.45, 1.2], [0, 0.95, 1.0], GLASS);
  quad([0, 0.95, 4.1], [0, 0.95, 1.0], [-0.42, 0.45, 1.2], [-0.42, 0.45, 3.4], GLASS);
  quad([-0.42, 0.45, 3.4], [-0.42, 0.45, 1.2], [0.42, 0.45, 1.2], [0.42, 0.45, 3.4], GLASS);
  // Main wings: flat, tapered, slight dihedral.
  quad([-5.6, 0.02, -0.6], [-0.7, 0.05, 1.6], [-0.7, 0.05, -1.8], [-5.2, 0.02, -2.2], CREAM);
  quad([5.6, 0.02, -0.6], [5.2, 0.02, -2.2], [0.7, 0.05, -1.8], [0.7, 0.05, 1.6], CREAM);
  // Wingtip stripes.
  quad([-5.6, 0.03, -0.6], [-4.9, 0.03, -0.9], [-4.85, 0.03, -2.05], [-5.2, 0.03, -2.2], ORANGE);
  quad([5.6, 0.03, -0.6], [5.2, 0.03, -2.2], [4.85, 0.03, -2.05], [4.9, 0.03, -0.9], ORANGE);
  // Tailplane and fin.
  quad([-2.1, 0.12, -4.6], [-0.3, 0.14, -4.2], [-0.3, 0.14, -5.4], [-1.9, 0.12, -5.5], CREAM);
  quad([2.1, 0.12, -4.6], [1.9, 0.12, -5.5], [0.3, 0.14, -5.4], [0.3, 0.14, -4.2], CREAM);
  quad([0, 0.3, -4.4], [0, 1.7, -5.2], [0.02, 1.7, -5.2], [0, 0.3, -5.5], ORANGE);
  quad([0, 0.3, -4.4], [0, 0.3, -5.5], [-0.02, 1.7, -5.2], [0, 1.7, -5.2], ORANGE);
  return tris;
})();

// Rotate a local point by heading (yaw), pitch, roll — the plane's attitude.
// Local space: +z forward (nose), +y up, +x right. Built from the basis
// vectors so it agrees with forwardVector exactly: heading 0 is north
// (-z) and grows clockwise; pitch > 0 is nose up; roll > 0 banks right.
export function rotatePoint(p, heading, pitch, roll) {
  const [x, y, z] = p;
  const ch = Math.cos(heading);
  const sh = Math.sin(heading);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  // Base axes, no roll: forward from forwardVector, right 90 deg clockwise
  // of it, up = right x forward.
  const fwd = [sh * cp, sp, -ch * cp];
  const rgt = [ch, 0, sh];
  const up = [-sh * sp, cp, ch * sp];
  // Roll about the forward axis: right wing dips, canopy top leans right.
  const rgt2 = [rgt[0] * cr - up[0] * sr, rgt[1] * cr - up[1] * sr, rgt[2] * cr - up[2] * sr];
  const up2 = [rgt[0] * sr + up[0] * cr, rgt[1] * sr + up[1] * cr, rgt[2] * sr + up[2] * cr];
  return [
    rgt2[0] * x + up2[0] * y + fwd[0] * z,
    rgt2[1] * x + up2[1] * y + fwd[1] * z,
    rgt2[2] * x + up2[2] * y + fwd[2] * z,
  ];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// A camera: position, and the forward / right / up basis vectors.
export function makeCamera(flight, dt, prev) {
  const fwd = forwardVector(flight.heading, flight.pitch);
  // Chase position: behind and above the plane, eased toward its target.
  const tx = flight.x - fwd[0] * 18;
  const ty = flight.y - fwd[1] * 18 + 5.2;
  const tz = flight.z - fwd[2] * 18;
  const k = prev ? Math.min(1, dt * 4.5) : 1;
  const pos = prev
    ? [prev.pos[0] + (tx - prev.pos[0]) * k, prev.pos[1] + (ty - prev.pos[1]) * k, prev.pos[2] + (tz - prev.pos[2]) * k]
    : [tx, ty, tz];
  // Look ahead of the plane.
  const look = [flight.x + fwd[0] * 32, flight.y + fwd[1] * 32, flight.z + fwd[2] * 32];
  let f = [look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]];
  const fl = Math.hypot(f[0], f[1], f[2]) || 1;
  f = [f[0] / fl, f[1] / fl, f[2] / fl];
  // The camera rolls with the plane, a little, so banks feel like banks.
  const upWorld = [Math.sin(flight.roll) * 0.55, 1, 0];
  let r = [
    f[1] * upWorld[2] - f[2] * upWorld[1],
    f[2] * upWorld[0] - f[0] * upWorld[2],
    f[0] * upWorld[1] - f[1] * upWorld[0],
  ];
  const rl = Math.hypot(r[0], r[1], r[2]) || 1;
  r = [r[0] / rl, r[1] / rl, r[2] / rl];
  const u = [
    r[1] * f[2] - r[2] * f[1],
    r[2] * f[0] - r[0] * f[2],
    r[0] * f[1] - r[1] * f[0],
  ];
  return { pos, f, r, u };
}

// Project a world point into screen space. Returns null behind the camera.
export function project(cam, p, w, h) {
  const c = toCamera(cam, p);
  if (c[2] < 0.5) return null;
  const f = (h * 0.5) / Math.tan((70 * Math.PI) / 360);
  return [w / 2 + (c[0] * f) / c[2], h / 2 - (c[1] * f) / c[2], c[2]];
}

// World point -> camera space [right, up, forward]. Forward depth below
// NEAR is behind the near plane.
export function toCamera(cam, p) {
  const dx = p[0] - cam.pos[0];
  const dy = p[1] - cam.pos[1];
  const dz = p[2] - cam.pos[2];
  return [
    dx * cam.r[0] + dy * cam.r[1] + dz * cam.r[2],
    dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2],
    dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2],
  ];
}

const NEAR = 0.5;

// Clip a polygon (in camera space) against the near plane, so triangles
// that straddle it are cut instead of dropped whole — dropping them
// leaves holes at the bottom and edges of the screen.
export function clipNear(poly) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const aIn = a[2] >= NEAR;
    const bIn = b[2] >= NEAR;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (NEAR - a[2]) / (b[2] - a[2]);
      out.push([
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        NEAR,
      ]);
    }
  }
  return out;
}

function rgb(c) {
  return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
}

function shade(c, s) {
  return [c[0] * s, c[1] * s, c[2] * s];
}

// The sun direction, fixed for the whole island (afternoon light).
const SUN = [0.62, 0.47, -0.62];

// Draw one frame. view: { flight, mission, clouds, time }.
export function renderFrame(ctx, w, h, view) {
  const { flight, mission, clouds, time } = view;
  // Sky: a vertical gradient, deep blue above, pale at the horizon.
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#1e5fa8');
  sky.addColorStop(0.45, '#7db4dd');
  sky.addColorStop(0.62, '#cfe6f2');
  sky.addColorStop(1, '#e8f1f5');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const cam = makeCamera(flight, view.dt, view.prevCam);
  view.prevCam = cam;

  // Sun disc: a point far along the sun direction from the camera.
  const sunAt = [
    cam.pos[0] + SUN[0] * 3000,
    cam.pos[1] + SUN[1] * 3000,
    cam.pos[2] + SUN[2] * 3000,
  ];
  const sunP = project(cam, sunAt, w, h);
  if (sunP) {
    const glow = ctx.createRadialGradient(sunP[0], sunP[1], 4, sunP[0], sunP[1], 90);
    glow.addColorStop(0, 'rgba(255,244,200,0.95)');
    glow.addColorStop(0.25, 'rgba(255,230,150,0.55)');
    glow.addColorStop(1, 'rgba(255,230,150,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunP[0], sunP[1], 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    ctx.arc(sunP[0], sunP[1], 20, 0, Math.PI * 2);
    ctx.fill();
  }

  // Clouds: soft ellipses, drawn far to near.
  const cloudItems = [];
  for (const c of clouds) {
    const s = project(cam, [c.x, c.y, c.z], w, h);
    if (!s) continue;
    const scale = (h * 0.5) / Math.tan((70 * Math.PI) / 360) / s[2];
    cloudItems.push({ s, scale, c });
  }
  cloudItems.sort((a, b) => b.s[2] - a.s[2]);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const item of cloudItems) {
    const rx = item.c.rx * item.scale;
    const ry = item.c.ry * item.scale;
    if (rx < 2) continue;
    ctx.beginPath();
    ctx.ellipse(item.s[0], item.s[1], rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Collect every triangle: terrain, runway, buildings, rings, plane.
  const tris = [];
  const tx = Math.round(flight.x / 50) * 50;
  const tz = Math.round(flight.z / 50) * 50;
  for (const t of buildTerrainMesh(tx, tz, 50, 13)) {
    // Simple sun shading from the triangle's normal.
    const [a, b, c] = t.p;
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const lam = clamp(0.72 + 0.38 * (nx * SUN[0] + ny * SUN[1] + nz * SUN[2]), 0.55, 1.1);
    tris.push({ p: t.p, c: shade(t.c, lam), water: t.water });
  }
  for (const q of runwayQuads()) {
    tris.push({ p: [q.p[0], q.p[1], q.p[2]], c: q.c });
    tris.push({ p: [q.p[0], q.p[2], q.p[3]], c: q.c });
  }
  for (const b of airfieldBuildings()) {
    const x0 = b.cx - b.w / 2;
    const x1 = b.cx + b.w / 2;
    const y0 = 0;
    const y1 = b.h;
    const z0 = b.cz - b.d / 2;
    const z1 = b.cz + b.d / 2;
    const col = b.c;
    const top = shade(col, 1.12);
    const side = shade(col, 0.9);
    tris.push({ p: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1]], c: top });
    tris.push({ p: [[x0, y1, z0], [x1, y1, z1], [x0, y1, z1]], c: top });
    tris.push({ p: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1]], c: side });
    tris.push({ p: [[x0, y0, z1], [x1, y1, z1], [x0, y1, z1]], c: side });
    tris.push({ p: [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1]], c: shade(col, 0.78) });
    tris.push({ p: [[x1, y0, z0], [x1, y1, z1], [x1, y1, z0]], c: shade(col, 0.78) });
  }
  // Windsock: pole and a little orange cone.
  const ws = windsock();
  tris.push({
    p: [[ws.x - 0.2, 0, ws.z], [ws.x + 0.2, 0, ws.z], [ws.x + 0.2, ws.height, ws.z]],
    c: [220, 220, 220],
  });
  tris.push({
    p: [[ws.x - 0.2, 0, ws.z], [ws.x + 0.2, ws.height, ws.z], [ws.x - 0.2, ws.height, ws.z]],
    c: [220, 220, 220],
  });
  tris.push({
    p: [[ws.x, ws.height - 0.4, ws.z], [ws.x + 5, ws.height - 1.6, ws.z], [ws.x + 5, ws.height - 0.2, ws.z]],
    c: [232, 116, 44],
  });

  // Rings: the next one glows gold, passed ones turn green.
  if (mission) {
    for (let i = 0; i < mission.rings.length; i++) {
      const ring = mission.rings[i];
      const isNext = i === mission.nextRing;
      const done = ring.passed;
      const col = done ? [64, 200, 110] : isNext ? [255, 196, 60] : [255, 226, 140];
      const alpha = isNext ? 0.95 : 0.75;
      const segs = 28;
      const pts = [];
      // A circle in the plane perpendicular to the ring normal.
      let ax = [1, 0, 0];
      if (Math.abs(ring.nx) > 0.9) ax = [0, 0, 1];
      const u = [
        ax[1] * ring.nz - ax[2] * ring.ny,
        ax[2] * ring.nx - ax[0] * ring.nz,
        ax[0] * ring.ny - ax[1] * ring.nx,
      ];
      const ul = Math.hypot(u[0], u[1], u[2]) || 1;
      const uu = [u[0] / ul, u[1] / ul, u[2] / ul];
      const v = [
        ring.ny * uu[2] - ring.nz * uu[1],
        ring.nz * uu[0] - ring.nx * uu[2],
        ring.nx * uu[1] - ring.ny * uu[0],
      ];
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        pts.push([
          ring.x + (uu[0] * ca + v[0] * sa) * ring.r,
          ring.y + (uu[1] * ca + v[1] * sa) * ring.r,
          ring.z + (uu[2] * ca + v[2] * sa) * ring.r,
        ]);
      }
      // A faint translucent disc so the ring reads at a glance.
      const centre = project(cam, [ring.x, ring.y, ring.z], w, h);
      const edge = project(cam, pts[0], w, h);
      if (centre && edge) {
        const rr = Math.hypot(edge[0] - centre[0], edge[1] - centre[1]);
        ctx.fillStyle = done
          ? 'rgba(64,200,110,0.10)'
          : isNext ? 'rgba(255,196,60,0.13)' : 'rgba(255,226,140,0.07)';
        ctx.beginPath();
        ctx.arc(centre[0], centre[1], rr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`;
      ctx.lineWidth = isNext ? 5 : 3;
      ctx.beginPath();
      let started = false;
      for (const p of pts) {
        const s = project(cam, p, w, h);
        if (!s) { started = false; continue; }
        if (!started) { ctx.moveTo(s[0], s[1]); started = true; }
        else ctx.lineTo(s[0], s[1]);
      }
      ctx.stroke();
    }
  }

  // The plane itself, transformed into world space.
  for (const t of PLANE) {
    const p = t.p.map((pt) => {
      const r = rotatePoint(pt, flight.heading, flight.pitch, flight.roll);
      return [flight.x + r[0], flight.y + r[1], flight.z + r[2]];
    });
    tris.push({ p, c: t.c });
  }
  // Spinning propeller disc at the nose.
  const propCentre = rotatePoint([0, 0, 6.15], flight.heading, flight.pitch, flight.roll);
  const propC = [flight.x + propCentre[0], flight.y + propCentre[1], flight.z + propCentre[2]];
  const propEdge = rotatePoint([1.1, 0, 6.15], flight.heading, flight.pitch, flight.roll);
  const propE = [flight.x + propEdge[0], flight.y + propEdge[1], flight.z + propEdge[2]];
  const pc = project(cam, propC, w, h);
  const pe = project(cam, propE, w, h);
  const propR = pc && pe ? Math.hypot(pe[0] - pc[0], pe[1] - pc[1]) : 0;

  // Painter's algorithm: clip against the near plane, project, sort far
  // to near, and fill. Clipping (not dropping) keeps the ground solid at
  // the bottom and edges of the screen.
  const focal = (h * 0.5) / Math.tan((70 * Math.PI) / 360);
  const drawn = [];
  for (const t of tris) {
    const camPoly = clipNear(t.p.map((p) => toCamera(cam, p)));
    if (camPoly.length < 3) continue;
    const depth = camPoly.reduce((s, p) => s + p[2], 0) / camPoly.length;
    const s = camPoly.map((p) => [w / 2 + (p[0] * focal) / p[2], h / 2 - (p[1] * focal) / p[2], p[2]]);
    drawn.push({ s, c: t.c, depth });
  }
  drawn.sort((a, b) => b.depth - a.depth);
  for (const d of drawn) {
    ctx.fillStyle = rgb(d.c);
    ctx.beginPath();
    ctx.moveTo(d.s[0][0], d.s[0][1]);
    for (let i = 1; i < d.s.length; i++) ctx.lineTo(d.s[i][0], d.s[i][1]);
    ctx.closePath();
    ctx.fill();
  }
  // Propeller disc over the top, translucent, so it never hides the nose.
  if (pc && propR > 1) {
    ctx.fillStyle = 'rgba(40,44,52,0.28)';
    ctx.beginPath();
    ctx.arc(pc[0], pc[1], propR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,44,52,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(pc[0], pc[1], propR, 0, Math.PI * 2);
    ctx.stroke();
    // Two blade hints, spinning with time.
    const a = time * 22;
    ctx.strokeStyle = 'rgba(30,34,40,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pc[0] - Math.cos(a) * propR, pc[1] - Math.sin(a) * propR);
    ctx.lineTo(pc[0] + Math.cos(a) * propR, pc[1] + Math.sin(a) * propR);
    ctx.stroke();
  }
  return cam;
}
