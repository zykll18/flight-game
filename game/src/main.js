// Skyline Courier — the game itself: boot, the main loop, the state
// machine (title, flying, paused, landed, crashed, complete) and the
// screenshot staging used to take the entry's pictures.
//
// Play it: W/S throttle, arrow keys pitch and bank, drag the mouse to
// steer, wheel for throttle, G gear, F flaps, P pause, R restart, M mute.
// Missions: 1 Ring Run, 2 Island Hop, 3 Storm Timer, 0 free flight.

import { newFlight, stepFlight, resetFlight, overRunway } from './flight.js';
import { MISSIONS, newMissionRun, freeFlightRun, stepMission, checkRingPass } from './missions.js';
import { makeClouds } from './missions.js';
import { renderFrame } from './render3d.js';
import { drawHud } from './hud.js';
import { newAudio, startAudio, updateAudio, playRing, playClick, playTouchdown, playCrash, playFanfare, setMuted } from './audio.js';
import { newInput, attachInput, readInput, wasPressed } from './input.js';

const canvas = document.getElementById('game');
const hudCanvas = document.getElementById('hud');
const ctx = canvas.getContext('2d');
const hudCtx = hudCanvas.getContext('2d');
const titleEl = document.getElementById('title');
const endEl = document.getElementById('end');

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot'); // title | flight | ring | landing

const flight = newFlight();
const audio = newAudio();
const input = newInput();
attachInput(input, canvas);

const clouds = makeClouds(1337);
let missionRun = freeFlightRun();
let phase = 'title'; // title | flying | paused | landed | crashed | complete
let prevCam = null;
let simTime = 0;
let endShown = false;

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (const c of [canvas, hudCanvas]) {
    c.width = w;
    c.height = h;
  }
}
window.addEventListener('resize', resize);
resize();

function showTitle() {
  phase = 'title';
  titleEl.classList.remove('hidden');
  endEl.classList.add('hidden');
  resetFlight(flight);
  missionRun = freeFlightRun();
  endShown = false;
}

function startMission(index) {
  const mission = MISSIONS[index];
  missionRun = mission ? newMissionRun(mission) : freeFlightRun();
  if (missionRun.mission) flight.fuel = missionRun.mission.fuelStart;
  resetFlight(flight);
  titleEl.classList.add('hidden');
  endEl.classList.add('hidden');
  phase = 'flying';
  startAudio(audio);
  playClick(audio);
  missionRun.message = missionRun.mission
    ? `${missionRun.mission.name.toUpperCase()} — GO`
    : 'FREE FLIGHT — GO';
  missionRun.messageTimer = 2.5;
}

function endScreen(title, lines, win) {
  phase = win ? 'complete' : 'crashed';
  document.getElementById('end-title').textContent = title;
  document.getElementById('end-lines').innerHTML = lines.map((l) => `<div>${l}</div>`).join('');
  document.getElementById('end-score').textContent = `SCORE ${missionRun.score}`;
  endEl.classList.remove('hidden');
  endShown = true;
}

// Title screen mission cards.
document.querySelectorAll('[data-mission]').forEach((el) => {
  el.addEventListener('click', () => {
    const index = Number(el.dataset.mission);
    startMission(Number.isNaN(index) ? -1 : index);
  });
});
document.getElementById('free-flight').addEventListener('click', () => startMission(-1));
document.getElementById('play-again').addEventListener('click', () => showTitle());
document.getElementById('retry').addEventListener('click', () => {
  const idx = missionRun.mission ? MISSIONS.indexOf(missionRun.mission) : -1;
  startMission(idx);
});
window.addEventListener('keydown', (e) => {
  if (phase === 'title' && ['1', '2', '3', '0'].includes(e.key)) {
    startMission(e.key === '0' ? -1 : Number(e.key) - 1);
  }
  if ((phase === 'crashed' || phase === 'complete' || phase === 'landed') && e.key.toLowerCase() === 'r') {
    showTitle();
  }
  if (e.key.toLowerCase() === 'm') {
    setMuted(audio, !audio.muted);
  }
});

// --- Screenshot staging -------------------------------------------------
// ?shot=title|flight|ring|landing poses one frozen frame of the game so
// its screenshots are real renders of this code. The game itself is fully
// playable; the staging only sets the opening state and freezes time.
function stageShot() {
  if (!SHOT) {
    // Plain load: the title screen stays up, plane parked on the runway.
    resetFlight(flight);
    return;
  }
  titleEl.classList.add('hidden');
  if (SHOT === 'title') {
    titleEl.classList.remove('hidden');
    resetFlight(flight, 0, 60, 0.5);
    flight.state = 'parked';
    missionRun = newMissionRun(MISSIONS[0]);
    return;
  }
  if (SHOT === 'flight') {
    resetFlight(flight, 280, -420, 0.45);
    flight.state = 'flying';
    flight.y = 135;
    flight.pitch = 0.02;
    flight.speed = 68;
    flight.throttle = 0.7;
    flight.fuel = 78;
    missionRun = newMissionRun(MISSIONS[0]);
    missionRun.nextRing = 1;
    missionRun.rings[0].passed = true;
    missionRun.score = 100;
    return;
  }
  if (SHOT === 'ring') {
    resetFlight(flight, 250, -330, 0.28);
    flight.state = 'flying';
    flight.y = 128;
    flight.pitch = 0.03;
    flight.roll = 0.22;
    flight.speed = 74;
    flight.throttle = 0.8;
    flight.fuel = 64;
    missionRun = newMissionRun(MISSIONS[0]);
    missionRun.nextRing = 1;
    missionRun.rings[0].passed = true;
    missionRun.score = 200;
    missionRun.combo = 2;
    missionRun.message = 'RING 2/8  +200';
    missionRun.messageTimer = 99;
    return;
  }
  if (SHOT === 'landing') {
    // North toward the home strip: the runway (z -260..260) lies ahead.
    resetFlight(flight, 6, 350, 0);
    flight.state = 'flying';
    flight.y = 45;
    flight.pitch = -0.06;
    flight.speed = 46;
    flight.throttle = 0.32;
    flight.gearDown = true;
    flight.flaps = true;
    flight.fuel = 41;
    missionRun = newMissionRun(MISSIONS[1]);
    missionRun.nextRing = 4;
    missionRun.rings.forEach((r) => { r.passed = true; });
    missionRun.score = 400;
    missionRun.message = 'FINAL APPROACH — GEAR DOWN';
    missionRun.messageTimer = 99;
    return;
  }
  // No shot: the title screen, with the plane parked on the runway.
  resetFlight(flight);
}

// --- Main loop ----------------------------------------------------------
let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (SHOT) {
    // Frozen staged frame: render once per animation frame, no physics.
    // The title shot shows the title screen alone, no HUD over it.
    renderFrame(ctx, canvas.width, canvas.height, {
      flight, mission: missionRun, clouds, time: simTime, dt: 0.016, prevCam,
    });
    if (SHOT !== 'title') {
      drawHud(hudCtx, hudCanvas.width, hudCanvas.height, { flight, mission: missionRun, phase });
    }
    return;
  }

  // Edge-triggered keys first (readInput clears them).
  if (wasPressed(input, 'p') || wasPressed(input, 'escape')) {
    if (phase === 'flying') phase = 'paused';
    else if (phase === 'paused') phase = 'flying';
  }

  if (phase === 'title') {
    // A slow orbit around the parked plane while the title is up.
    simTime += dt;
    flight.heading = 0.5 + Math.sin(simTime * 0.08) * 0.5;
    renderFrame(ctx, canvas.width, canvas.height, {
      flight, mission: missionRun, clouds, time: simTime, dt, prevCam,
    });
    return;
  }

  if (phase === 'paused') {
    renderFrame(ctx, canvas.width, canvas.height, {
      flight, mission: missionRun, clouds, time: simTime, dt: 0, prevCam,
    });
    drawHud(hudCtx, hudCanvas.width, hudCanvas.height, { flight, mission: missionRun, phase });
    hudCtx.fillStyle = 'rgba(10,16,24,0.55)';
    hudCtx.fillRect(0, 0, hudCanvas.width, hudCanvas.height);
    hudCtx.fillStyle = '#ffb84d';
    hudCtx.font = '700 40px ui-monospace, Menlo, monospace';
    hudCtx.textAlign = 'center';
    hudCtx.fillText('PAUSED — P TO RESUME', hudCanvas.width / 2, hudCanvas.height / 2);
    return;
  }

  if (phase === 'flying' || phase === 'rolling') {
    simTime += dt;
    const prev = { x: flight.x, y: flight.y, z: flight.z };
    const pilot = readInput(input, flight);
    const event = stepFlight(flight, pilot, dt);
    stepMission(missionRun, dt);
    if (flight.state === 'flying' || flight.state === 'rolling') {
      phase = flight.state === 'rolling' ? 'rolling' : 'flying';
    }
    updateAudio(audio, flight.throttle, flight.speed);

    // Rings.
    const pass = checkRingPass(missionRun, prev, flight);
    if (pass) {
      playRing(audio);
      if (pass.last && !missionRun.mission.landAt) {
        finishMission(true);
      }
    }
    // Mission clock ran out.
    if (missionRun.failed && phase === 'flying') {
      endScreen('OUT OF TIME', [
        `The clock beat you with ${missionRun.nextRing}/${missionRun.rings.length} rings flown.`,
        'Fly cleaner lines — every ring buys 15 seconds.',
      ], false);
      playCrash(audio);
    }

    if (event === 'touchdown') {
      playTouchdown(audio);
      const land = flight.lastLanding;
      const bonus = Math.round(300 + land.smooth * 300 + land.centre * 200);
      missionRun.score += bonus;
      missionRun.message = `TOUCHDOWN +${bonus}`;
      missionRun.messageTimer = 3;
      if (missionRun.mission && missionRun.mission.landAt === land.runway &&
          missionRun.nextRing >= missionRun.rings.length) {
        finishMission(true, bonus);
      } else if (missionRun.mission && missionRun.mission.landAt) {
        missionRun.message = `LANDED AT ${land.runway.toUpperCase()} — FLY THE RINGS FIRST`;
        missionRun.messageTimer = 4;
      }
      phase = 'rolling';
    }
    if (event === 'takeoff') {
      missionRun.message = 'AIRBORNE';
      missionRun.messageTimer = 2;
    }
    if (event === 'bounce') {
      missionRun.message = 'HARD BOUNCE — CHECK DAMAGE';
      missionRun.messageTimer = 2;
    }
    if (event === 'fuel-empty') {
      missionRun.message = 'FUEL EMPTY — GLIDE TO A STRIP';
      missionRun.messageTimer = 4;
    }
    if (event === 'crash') {
      playCrash(audio);
      const ground = flight.y <= 3;
      endScreen(ground ? 'CRASHED' : 'LOST IN THE SEA', [
        ground
          ? 'The island wins this round. Watch your altitude on approach.'
          : 'The sea is not a runway. Keep an eye on the fuel gauge.',
        `Rings flown: ${missionRun.nextRing}/${missionRun.rings.length}`,
      ], false);
    }
    if (flight.state === 'parked' && phase === 'rolling') {
      phase = 'landed';
      if (!endShown) {
        endScreen('PARKED', [
          'A full stop on the strip. The ground crew is already refuelling.',
          `Rings flown: ${missionRun.nextRing}/${missionRun.rings.length}`,
        ], false);
      }
    }
  }

  renderFrame(ctx, canvas.width, canvas.height, {
    flight, mission: missionRun, clouds, time: simTime, dt, prevCam,
  });
  if (phase !== 'title') {
    drawHud(hudCtx, hudCanvas.width, hudCanvas.height, { flight, mission: missionRun, phase });
  }
}

function finishMission(won, landingBonus = 0) {
  const mission = missionRun.mission;
  const timeBonus = mission && mission.timeLimit > 0
    ? Math.round(missionRun.timeLeft) * 5
    : Math.max(0, Math.round(600 - missionRun.elapsed)) * 2;
  const total = (mission ? mission.reward : 0) + timeBonus + landingBonus;
  missionRun.score += mission ? mission.reward : 0;
  missionRun.score += timeBonus;
  missionRun.complete = true;
  playFanfare(audio);
  endScreen(`${mission ? mission.name.toUpperCase() : 'SORTIE'} COMPLETE`, [
    `Mission reward +${mission ? mission.reward : 0} · time bonus +${timeBonus}${landingBonus ? ` · landing +${landingBonus}` : ''}`,
    `Finished in ${Math.round(missionRun.elapsed)}s with ${Math.round(flight.fuel)}% fuel left.`,
  ], true);
}

// Read-only debug handle for automated play-testing: state out, no
// cheats in. Used by the entry's own test runs, never by the game.
window.__sky = () => ({
  phase, x: flight.x, y: flight.y, z: flight.z,
  heading: flight.heading, pitch: flight.pitch, roll: flight.roll,
  speed: flight.speed, throttle: flight.throttle, fuel: flight.fuel,
  damage: flight.damage, state: flight.state,
  score: missionRun.score, nextRing: missionRun.nextRing,
  mission: missionRun.mission ? missionRun.mission.id : 'free',
});

stageShot();
requestAnimationFrame(frame);
