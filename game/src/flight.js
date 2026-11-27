// Skyline Courier — arcade flight physics. One job: turn pilot input into
// a moving aircraft, and decide what the ground does about it.
// Units: metres, seconds, radians. Heading 0 is north (-z), positive
// heading turns clockwise (toward east).

import { heightAt, RUNWAYS } from './terrain.js';

export const MAX_SPEED = 96; // m/s, flat out
export const MIN_FLY_SPEED = 27; // below this the wing stops flying
export const CRUISE_SPEED = 62;

export function newFlight() {
  return {
    // Position and attitude.
    x: 0, y: 1.6, z: 120,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0,
    // Systems.
    fuel: 100, damage: 0,
    gearDown: true, flaps: false,
    // Flight state, read by the game: 'parked' | 'flying' | 'rolling' |
    // 'landed' | 'crashed'.
    state: 'parked',
    verticalSpeed: 0,
    grounded: true,
    // Landing quality, set when a touchdown happens.
    lastLanding: null,
  };
}

// Forward unit vector from heading and pitch.
export function forwardVector(heading, pitch) {
  const cp = Math.cos(pitch);
  return [
    Math.sin(heading) * cp,
    Math.sin(pitch),
    -Math.cos(heading) * cp,
  ];
}

// True if (x, z) is over a runway strip (the flat asphalt).
export function overRunway(x, z) {
  for (const rwy of RUNWAYS) {
    if (Math.abs(x - rwy.cx) <= rwy.width / 2 + 2 &&
        Math.abs(z - rwy.cz) <= rwy.length / 2) {
      return rwy;
    }
  }
  return null;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// One physics step. input: { pitch: -1..1 (1 = climb), roll: -1..1
// (1 = bank right), throttle: -1..1 (change per second), gear, flaps }.
// dt is seconds (clamped by the caller). Returns an event string or null:
// 'takeoff' | 'touchdown' | 'bounce' | 'crash' | 'fuel-empty'.
export function stepFlight(f, input, dt) {
  if (f.state === 'crashed' || f.state === 'landed') return null;

  // Throttle lever.
  f.throttle = clamp(f.throttle + input.throttle * dt * 0.55, 0, 1);
  if (f.fuel <= 0) f.throttle = 0;
  if (input.gear !== undefined) f.gearDown = input.gear;
  if (input.flaps !== undefined) f.flaps = input.flaps;

  const flying = f.state === 'flying';
  const rolling = f.state === 'rolling' || f.state === 'parked';

  // Target speed from the throttle lever; flaps trade speed for lift.
  const flapCut = f.flaps ? 12 : 0;
  const targetSpeed = (f.throttle * (MAX_SPEED - flapCut)) + (f.throttle > 0.02 ? 12 : 0);
  const accel = flying ? 5.5 : 8;
  f.speed += clamp(targetSpeed - f.speed, -accel * dt * 1.6, accel * dt);

  // Pitch and roll answer the stick at every speed, sluggish when slow.
  const authority = clamp(f.speed / 40, 0.35, 1);
  const pitchRate = 0.55 * authority;
  const rollRate = 1.5 * authority;
  f.pitch = clamp(f.pitch + input.pitch * pitchRate * dt, -0.62, 0.62);
  f.roll = clamp(f.roll + input.roll * rollRate * dt, -1.15, 1.15);
  // The stick recentres the wings when released; the nose holds its pitch.
  if (input.roll === 0) f.roll *= Math.max(0, 1 - 2.2 * dt);

  // A banked turn swings the heading around: bank right, turn right.
  const turnRate = f.roll * clamp(f.speed / 55, 0, 1.4) * 0.85;
  f.heading += turnRate * dt;

  // Lift and sink. Below flying speed the wing quits and the nose drops.
  const stalled = f.speed < MIN_FLY_SPEED && flying;
  if (stalled) {
    f.pitch = clamp(f.pitch - 0.5 * dt, -0.62, 0.62);
  }
  const sink = stalled ? 9 : Math.max(0, (MIN_FLY_SPEED - f.speed)) * 0.22;
  const fwd = forwardVector(f.heading, f.pitch);
  f.x += fwd[0] * f.speed * dt;
  f.z += fwd[2] * f.speed * dt;
  f.y += fwd[1] * f.speed * dt - sink * dt;
  f.verticalSpeed = fwd[1] * f.speed - sink;

  // Fuel burns with the throttle; a dead engine means a glide.
  const burn = (0.22 + f.throttle * 0.5) * dt;
  const hadFuel = f.fuel > 0;
  f.fuel = Math.max(0, f.fuel - burn);
  if (hadFuel && f.fuel <= 0) return 'fuel-empty';

  // Takeoff: fast enough on the strip, the wing lifts the plane. Past
  // rotation speed the nose comes up on its own — the pilot only has to
  // hold the climb, not guess the moment.
  if (rolling && f.speed > 40) {
    f.pitch = Math.min(f.pitch + 0.3 * dt, 0.12);
  }
  if (rolling && f.speed > 34 && f.pitch > 0.06) {
    f.state = 'flying';
    f.grounded = false;
    return 'takeoff';
  }

  // Ground contact.
  const ground = heightAt(f.x, f.z) + 1.5;
  if (f.y <= ground) {
    f.y = ground;
    const rwy = overRunway(f.x, f.z);
    const vs = f.verticalSpeed;
    if (!flying) {
      // Still on the ground: roll along the strip (or the grass).
      f.grounded = true;
      f.pitch = 0;
      f.roll *= 0.85;
      if (f.speed < 4 && f.throttle < 0.05 && f.state === 'rolling') {
        f.state = 'parked';
      }
      return null;
    }
    // Coming down out of the air.
    if (rwy && f.gearDown && vs > -4.5 && f.speed < 58) {
      // A landing. Score it on smoothness and centreline.
      const smooth = clamp(1 - Math.abs(vs) / 4.5, 0, 1);
      const centre = clamp(1 - Math.abs(f.x - rwy.cx) / (rwy.width / 2), 0, 1);
      f.lastLanding = { runway: rwy.name, smooth, centre, speed: f.speed };
      f.state = 'rolling';
      f.grounded = true;
      f.pitch = 0;
      f.roll = 0;
      f.fuel = 100; // the ground crew refuels the plane
      return 'touchdown';
    }
    if (vs > -6.5 && f.speed < 75 && f.gearDown) {
      // A hard bounce on grass or a strip: damage, keep flying.
      f.damage = Math.min(100, f.damage + 18);
      f.y = ground + 2;
      f.verticalSpeed = 3;
      f.speed *= 0.82;
      if (f.damage >= 100) {
        f.state = 'crashed';
        return 'crash';
      }
      return 'bounce';
    }
    // Anything harder is a crash.
    f.state = 'crashed';
    f.damage = 100;
    return 'crash';
  }
  f.grounded = false;
  return null;
}

// Reset the plane to the home threshold, parked, for a new sortie.
export function resetFlight(f, x = 0, z = 200, heading = 0) {
  f.x = x;
  f.y = 1.6;
  f.z = z;
  f.heading = heading;
  f.pitch = 0;
  f.roll = 0;
  f.speed = 0;
  f.throttle = 0;
  f.fuel = 100;
  f.damage = 0;
  f.gearDown = true;
  f.flaps = false;
  f.state = 'parked';
  f.verticalSpeed = 0;
  f.grounded = true;
  f.lastLanding = null;
}
