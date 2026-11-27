// Skyline Courier — input: keyboard, mouse drag steering and the wheel
// throttle. One job: turn device events into a pilot input each frame.
// Keys: W/S throttle, arrows pitch and bank, G gear, F flaps, P pause,
// R restart, M mute. Mouse: drag to steer, wheel for throttle.

export function newInput() {
  return {
    keys: new Set(),
    // Mouse steering: drag deltas accumulate into pitch/roll targets.
    dragPitch: 0,
    dragRoll: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    wheelThrottle: 0,
    pressed: new Set(), // edge-triggered keys, consumed by the game
  };
}

export function attachInput(input, element) {
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
      e.preventDefault();
    }
    if (!e.repeat) input.pressed.add(e.key.toLowerCase());
    input.keys.add(e.key.toLowerCase());
  });
  window.addEventListener('keyup', (e) => {
    input.keys.delete(e.key.toLowerCase());
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.dragging = false;
  });
  element.addEventListener('pointerdown', (e) => {
    input.dragging = true;
    input.lastX = e.clientX;
    input.lastY = e.clientY;
    element.setPointerCapture(e.pointerId);
  });
  element.addEventListener('pointermove', (e) => {
    if (!input.dragging) return;
    const dx = e.clientX - input.lastX;
    const dy = e.clientY - input.lastY;
    input.lastX = e.clientX;
    input.lastY = e.clientY;
    input.dragRoll += dx * 0.004;
    input.dragPitch += dy * 0.004;
    input.dragRoll = Math.max(-1, Math.min(1, input.dragRoll));
    input.dragPitch = Math.max(-1, Math.min(1, input.dragPitch));
  });
  const endDrag = () => {
    input.dragging = false;
  };
  element.addEventListener('pointerup', endDrag);
  element.addEventListener('pointercancel', endDrag);
  element.addEventListener('wheel', (e) => {
    e.preventDefault();
    input.wheelThrottle += -Math.sign(e.deltaY) * 0.06;
  }, { passive: false });
}

// Read the current pilot input for one frame. Returns
// { pitch, roll, throttle, gear, flaps } plus edge events consumed here.
// pitch: +1 climb, -1 dive. roll: +1 bank right, -1 bank left.
// throttle: -1..1 change per second.
export function readInput(input, flight) {
  const k = input.keys;
  let pitch = 0;
  let roll = 0;
  if (k.has('arrowup')) pitch += 1;
  if (k.has('arrowdown')) pitch -= 1;
  if (k.has('arrowleft')) roll -= 1;
  if (k.has('arrowright')) roll += 1;
  // Mouse drag adds to the stick, then decays back to centre.
  pitch -= input.dragPitch;
  roll += input.dragRoll;
  input.dragPitch *= 0.92;
  input.dragRoll *= 0.92;

  let throttle = 0;
  if (k.has('w') || k.has('shift')) throttle += 1;
  if (k.has('s') || k.has('control')) throttle -= 1;
  if (input.wheelThrottle !== 0) {
    throttle += input.wheelThrottle * 8;
    input.wheelThrottle = 0;
  }

  const out = {
    pitch: Math.max(-1, Math.min(1, pitch)),
    roll: Math.max(-1, Math.min(1, roll)),
    throttle,
    gear: flight.gearDown,
    flaps: flight.flaps,
  };
  if (input.pressed.has('g')) out.gear = !flight.gearDown;
  if (input.pressed.has('f')) out.flaps = !flight.flaps;
  input.pressed.clear();
  return out;
}

// Edge-triggered keys the game loop checks once per frame.
export function wasPressed(input, key) {
  return input.pressed.has(key.toLowerCase());
}

export function clearPressed(input) {
  input.pressed.clear();
}
