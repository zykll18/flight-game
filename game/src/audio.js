// Skyline Courier — sound, all synthesized with WebAudio. No audio files:
// the engine is a filtered sawtooth, the wind is shaped noise, and the
// events are short oscillator and noise bursts.

export function newAudio() {
  return {
    ctx: null, master: null, engineOsc: null, engineGain: null,
    engineFilter: null, windSrc: null, windGain: null, windFilter: null,
    muted: false, started: false,
  };
}

// Must be called from a user gesture (click or keypress) at least once.
export function startAudio(a) {
  if (a.started) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    a.ctx = new Ctx();
    a.master = a.ctx.createGain();
    a.master.gain.value = a.muted ? 0 : 0.5;
    a.master.connect(a.ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    a.engineOsc = a.ctx.createOscillator();
    a.engineOsc.type = 'sawtooth';
    a.engineOsc.frequency.value = 55;
    const osc2 = a.ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.value = 55.7;
    a.engineFilter = a.ctx.createBiquadFilter();
    a.engineFilter.type = 'lowpass';
    a.engineFilter.frequency.value = 420;
    a.engineGain = a.ctx.createGain();
    a.engineGain.gain.value = 0;
    a.engineOsc.connect(a.engineFilter);
    osc2.connect(a.engineFilter);
    a.engineFilter.connect(a.engineGain);
    a.engineGain.connect(a.master);
    a.engineOsc.start();
    osc2.start();
    a.engineOsc2 = osc2;

    // Wind: looped white noise through a bandpass, gain follows speed.
    const len = a.ctx.sampleRate * 2;
    const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    a.windSrc = a.ctx.createBufferSource();
    a.windSrc.buffer = buf;
    a.windSrc.loop = true;
    a.windFilter = a.ctx.createBiquadFilter();
    a.windFilter.type = 'bandpass';
    a.windFilter.frequency.value = 700;
    a.windFilter.Q.value = 0.6;
    a.windGain = a.ctx.createGain();
    a.windGain.gain.value = 0;
    a.windSrc.connect(a.windFilter);
    a.windFilter.connect(a.windGain);
    a.windGain.connect(a.master);
    a.windSrc.start();

    a.started = true;
  } catch (err) {
    // Audio is decoration: a failure here never stops the game.
    a.started = false;
  }
}

// Per-frame: engine pitch/gain from throttle, wind from airspeed.
export function updateAudio(a, throttle, speed) {
  if (!a.started || !a.ctx) return;
  const t = a.ctx.currentTime;
  const rpm = 42 + throttle * 88;
  a.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
  a.engineOsc2.frequency.setTargetAtTime(rpm * 1.013, t, 0.08);
  a.engineFilter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
  a.engineGain.gain.setTargetAtTime(0.02 + throttle * 0.075, t, 0.1);
  const wind = Math.max(0, (speed - 12) / 90);
  a.windGain.gain.setTargetAtTime(wind * 0.11, t, 0.15);
  a.windFilter.frequency.setTargetAtTime(500 + speed * 9, t, 0.15);
}

function tone(a, freq, dur, type, gain, when = 0) {
  if (!a.started || !a.ctx) return;
  const t = a.ctx.currentTime + when;
  const osc = a.ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(a.master);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noiseBurst(a, dur, gain, freq) {
  if (!a.started || !a.ctx) return;
  const t = a.ctx.currentTime;
  const len = Math.floor(a.ctx.sampleRate * dur);
  const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  const flt = a.ctx.createBiquadFilter();
  flt.type = 'lowpass';
  flt.frequency.value = freq;
  const g = a.ctx.createGain();
  g.gain.value = gain;
  src.connect(flt);
  flt.connect(g);
  g.connect(a.master);
  src.start(t);
}

export function playRing(a) {
  tone(a, 880, 0.35, 'sine', 0.22);
  tone(a, 1318, 0.45, 'sine', 0.18, 0.07);
}

export function playClick(a) {
  tone(a, 660, 0.08, 'square', 0.08);
}

export function playTouchdown(a) {
  tone(a, 70, 0.35, 'sine', 0.4);
  noiseBurst(a, 0.18, 0.2, 500);
}

export function playCrash(a) {
  noiseBurst(a, 0.8, 0.5, 320);
  tone(a, 48, 0.9, 'sine', 0.4);
}

export function playFanfare(a) {
  tone(a, 523, 0.22, 'triangle', 0.2);
  tone(a, 659, 0.22, 'triangle', 0.2, 0.16);
  tone(a, 784, 0.4, 'triangle', 0.22, 0.32);
}

export function setMuted(a, muted) {
  a.muted = muted;
  if (a.master && a.ctx) {
    a.master.gain.setTargetAtTime(muted ? 0 : 0.5, a.ctx.currentTime, 0.05);
  }
}
