// Skyline Courier — the HUD: lit instruments drawn on an overlay canvas.
// Altitude, airspeed and heading on tapes, throttle, fuel and damage
// gauges, an attitude indicator, the mission line and the score.

const AMBER = '#ffb84d';
const CYAN = '#7fe3ff';
const GREEN = '#7dff9a';
const RED = '#ff6b5e';
const PANEL = 'rgba(10,16,24,0.62)';
const PANEL_EDGE = 'rgba(127,227,255,0.35)';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
}

function label(ctx, text, x, y, color, size = 10) {
  ctx.fillStyle = color;
  ctx.font = `600 ${size}px ui-monospace, "SF Mono", Menlo, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(text, x, y);
}

function big(ctx, text, x, y, color, size = 22) {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px ui-monospace, "SF Mono", Menlo, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(text, x, y);
}

// A vertical tape: a scale with the current value centred and boxed.
function tape(ctx, x, y, w, h, value, step, format, color) {
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const pxPerUnit = h / (step * 6);
  const centre = y + h / 2;
  const base = Math.round(value / step) * step;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 10px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let v = base - step * 3; v <= base + step * 3; v += step) {
    const yy = centre - (v - value) * pxPerUnit;
    if (yy < y + 4 || yy > y + h - 4) continue;
    ctx.beginPath();
    ctx.moveTo(x + w - 14, yy);
    ctx.lineTo(x + w - 4, yy);
    ctx.stroke();
    ctx.fillText(format(v), x + 6, yy);
  }
  ctx.restore();
  // Current value box.
  ctx.fillStyle = '#101820';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - 2, centre - 13, w + 4, 26, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = '700 15px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(format(value), x + w / 2, centre + 1);
}

function bar(ctx, x, y, w, h, frac, color, bg = 'rgba(255,255,255,0.12)') {
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 3);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w * Math.min(1, Math.max(0, frac))), h, 3);
  ctx.fill();
}

function headingTape(ctx, cx, y, w, headingDeg) {
  panel(ctx, cx - w / 2, y, w, 34);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - w / 2, y, w, 34);
  ctx.clip();
  const pxPerDeg = w / 90;
  ctx.font = '600 11px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = 0; d < 360; d += 15) {
    let rel = ((d - headingDeg + 540) % 360) - 180;
    const xx = cx + rel * pxPerDeg;
    if (xx < cx - w / 2 - 20 || xx > cx + w / 2 + 20) continue;
    const major = d % 45 === 0;
    ctx.strokeStyle = major ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.moveTo(xx, y + 22);
    ctx.lineTo(xx, y + (major ? 12 : 17));
    ctx.stroke();
    // Labels only where they fit inside the tape, so none is cut in half.
    if (major && Math.abs(rel) <= 38) {
      ctx.fillStyle = '#e8f4ff';
      ctx.fillText(names[d] || String(d).padStart(3, '0'), xx, y + 8);
    }
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx, y + 30);
  ctx.lineTo(cx - 5, y + 22);
  ctx.lineTo(cx + 5, y + 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = AMBER;
  ctx.font = '700 13px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(((headingDeg % 360) + 360) % 360)).padStart(3, '0')}°`, cx, y + 36);
}

// Attitude indicator: a little ball with a horizon that rolls and pitches.
function attitude(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const py = pitch * r * 1.4;
  ctx.fillStyle = '#2f6fb2';
  ctx.fillRect(-r, -r + py, r * 2, r - py);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-r, py, r * 2, r - py + r);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, py);
  ctx.lineTo(r, py);
  ctx.stroke();
  ctx.rotate(roll);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-r * 0.45, 0);
  ctx.lineTo(-r * 0.12, 0);
  ctx.moveTo(r * 0.12, 0);
  ctx.lineTo(r * 0.45, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fillStyle = AMBER;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
}

// Draw the whole HUD. state: { flight, mission, score, phase }.
export function drawHud(ctx, w, h, state) {
  const { flight: f, mission: run } = state;
  ctx.clearRect(0, 0, w, h);

  const altM = Math.max(0, Math.round(f.y * 3.28)); // feet, pilots read feet
  const spdKt = Math.round(f.speed * 1.94);
  const hdgDeg = ((f.heading * 180) / Math.PI % 360 + 360) % 360;

  // Left tape: altitude (ft). Right tape: airspeed (kt).
  tape(ctx, 14, h / 2 - 90, 86, 180, altM, 100, (v) => String(Math.round(v)), CYAN);
  label(ctx, 'ALT FT', 16, h / 2 - 108, CYAN);
  tape(ctx, w - 100, h / 2 - 90, 86, 180, spdKt, 20, (v) => String(Math.round(v)), GREEN);
  label(ctx, 'SPD KT', w - 98, h / 2 - 108, GREEN);
  // Vertical speed under the altimeter.
  const vs = Math.round(f.verticalSpeed * 3.28 * 10) / 10;
  label(ctx, `V/S ${vs >= 0 ? '+' : ''}${vs} ft/s`, 16, h / 2 + 96, vs < -8 ? RED : '#e8f4ff', 11);

  // Heading tape across the top.
  headingTape(ctx, w / 2, 12, 300, hdgDeg);

  // Attitude indicator, bottom centre-left.
  attitude(ctx, w / 2 - 190, h - 64, 42, f.pitch, f.roll);
  label(ctx, 'ATT', w / 2 - 204, h - 16, '#e8f4ff');

  // Bottom-left: throttle, fuel, damage, gear, flaps.
  const bx = 14;
  const by = h - 118;
  panel(ctx, bx, by, 210, 104);
  label(ctx, 'THROTTLE', bx + 10, by + 8, '#e8f4ff');
  bar(ctx, bx + 10, by + 24, 130, 12, f.throttle, AMBER);
  big(ctx, `${Math.round(f.throttle * 100)}%`, bx + 148, by + 20, AMBER, 15);
  label(ctx, 'FUEL', bx + 10, by + 44, '#e8f4ff');
  bar(ctx, bx + 10, by + 60, 130, 12, f.fuel / 100, f.fuel < 20 ? RED : GREEN);
  big(ctx, `${Math.round(f.fuel)}%`, bx + 148, by + 56, f.fuel < 20 ? RED : GREEN, 15);
  label(ctx, 'DMG', bx + 10, by + 78, '#e8f4ff');
  bar(ctx, bx + 10, by + 80, 130, 12, f.damage / 100, f.damage > 60 ? RED : '#e8f4ff');
  const gear = f.gearDown ? 'GEAR DOWN' : 'GEAR UP';
  label(ctx, gear, bx + 148, by + 78, f.gearDown ? GREEN : AMBER, 10);
  label(ctx, f.flaps ? 'FLAPS' : '', bx + 148, by + 92, CYAN, 10);

  // Bottom-right: score and mission line.
  const sx = w - 224;
  panel(ctx, sx, by, 210, 104);
  label(ctx, 'SCORE', sx + 10, by + 8, '#e8f4ff');
  big(ctx, String(run.score), sx + 10, by + 26, AMBER, 26);
  if (run.combo > 1) {
    label(ctx, `COMBO x${run.combo}`, sx + 120, by + 34, RED, 12);
  }
  const missionLine = run.mission
    ? run.mission.name.toUpperCase()
    : 'FREE FLIGHT';
  label(ctx, missionLine, sx + 10, by + 58, CYAN, 11);
  if (run.mission) {
    const rings = run.mission.rings.length;
    const done = run.nextRing;
    label(ctx, `RINGS ${done}/${rings}`, sx + 10, by + 76, '#e8f4ff', 11);
    if (run.timeLeft > 0) {
      label(ctx, `TIME ${Math.ceil(run.timeLeft)}s`, sx + 110, by + 76, run.timeLeft < 30 ? RED : '#e8f4ff', 11);
    }
    if (run.mission.landAt) {
      label(ctx, `LAND: ${run.mission.landAt.toUpperCase()}`, sx + 10, by + 90, '#e8f4ff', 10);
    }
  } else {
    label(ctx, 'FLY FREE — LAND ON ANY STRIP', sx + 10, by + 76, '#e8f4ff', 10);
  }

  // Centre message banner.
  if (run.message) {
    ctx.font = '700 34px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(run.message).width;
    const cx = w / 2;
    const cy = h * 0.3;
    ctx.fillStyle = PANEL;
    ctx.strokeStyle = AMBER;
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2 - 22, cy - 26, tw + 44, 52, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = AMBER;
    ctx.fillText(run.message, cx, cy + 1);
  }

  // Stall and fuel warnings.
  if (f.state === 'flying' && f.speed < 30) {
    ctx.fillStyle = RED;
    ctx.font = '700 18px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('STALL — THROTTLE UP, NOSE DOWN', w / 2, h * 0.42);
  }
  if (f.fuel <= 0 && f.state === 'flying') {
    ctx.fillStyle = RED;
    ctx.font = '700 18px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FUEL EMPTY — GLIDE TO A STRIP', w / 2, h * 0.42 + 24);
  }

  // Crosshair.
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 12, h / 2);
  ctx.lineTo(w / 2 + 12, h / 2);
  ctx.moveTo(w / 2, h / 2 - 12);
  ctx.lineTo(w / 2, h / 2 + 12);
  ctx.stroke();
}
