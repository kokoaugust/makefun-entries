// hud.js — the instrument layer drawn over the chase view: compass strip,
// altitude / speed / heading readouts, score and fuel, the lit instrument
// panel with attitude ball and throttle bar, radio calls and the guide
// arrow that keeps the next ring findable.

import { headingDegrees, altitudeFeet, TUNING } from './aircraft.js';
import { RINGS, clamp } from './world.js';

const PANEL_BG = 'rgba(16,22,30,0.78)';
const PANEL_EDGE = 'rgba(255,214,140,0.35)';
const TEXT_MAIN = '#ffeecb';
const TEXT_DIM = '#b8c4cf';
const ACCENT = '#ffd24d';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL_BG;
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function label(ctx, text, x, y, size, colour, align = 'left', bold = false) {
  ctx.fillStyle = colour;
  ctx.font = `${bold ? 'bold ' : ''}${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Compass strip across the top: ticks every 15 degrees, cardinal letters,
// the current heading boxed in the middle.
export function drawCompassStrip(ctx, view, flight) {
  const hdg = headingDegrees(flight);
  const w = Math.min(view.width * 0.52, 560);
  const x0 = (view.width - w) / 2;
  const y = 12;
  panel(ctx, x0, y, w, 34);
  const pxPerDeg = w / 120; // 120 degrees of compass in view
  const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 2, y + 2, w - 4, 30);
  ctx.clip();
  for (let d = -75; d <= 75; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = x0 + w / 2 + (deg - hdg > 180 ? deg - hdg - 360 : deg - hdg < -180 ? deg - hdg + 360 : deg - hdg) * pxPerDeg;
    if (x < x0 || x > x0 + w) continue;
    if (cardinals[deg]) {
      label(ctx, cardinals[deg], x, y + 17, 13, ACCENT, 'center', true);
    } else if (deg % 30 === 0) {
      label(ctx, String(deg / 10), x, y + 17, 11, TEXT_DIM, 'center');
    } else {
      ctx.strokeStyle = 'rgba(255,238,203,0.4)';
      ctx.beginPath();
      ctx.moveTo(x, y + 12);
      ctx.lineTo(x, y + 22);
      ctx.stroke();
    }
  }
  ctx.restore();
  // Centre lubber line + numeric heading.
  ctx.fillStyle = ACCENT;
  ctx.beginPath();
  ctx.moveTo(x0 + w / 2 - 6, y + 2);
  ctx.lineTo(x0 + w / 2 + 6, y + 2);
  ctx.lineTo(x0 + w / 2, y + 10);
  ctx.closePath();
  ctx.fill();
  label(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, x0 + w / 2, y + 44, 13, TEXT_MAIN, 'center', true);
}

// Left readout stack: ALT / SPD / HDG big and readable at thumbnail size.
export function drawFlightReadouts(ctx, view, flight) {
  const x = 14;
  const y = 58;
  panel(ctx, x, y, 158, 118);
  label(ctx, 'ALT', x + 12, y + 20, 11, TEXT_DIM, 'left', true);
  label(ctx, `${altitudeFeet(flight)} ft`, x + 146, y + 20, 19, TEXT_MAIN, 'right', true);
  label(ctx, 'SPD', x + 12, y + 56, 11, TEXT_DIM, 'left', true);
  const spdColour = flight.stalled ? '#ff7a5c' : TEXT_MAIN;
  label(ctx, `${Math.round(flight.speed)} kt`, x + 146, y + 56, 19, spdColour, 'right', true);
  label(ctx, 'HDG', x + 12, y + 92, 11, TEXT_DIM, 'left', true);
  label(ctx, `${String(Math.round(headingDegrees(flight))).padStart(3, '0')}°`, x + 146, y + 92, 19, TEXT_MAIN, 'right', true);
  if (flight.stalled) {
    label(ctx, 'STALL', x + 79, y + 132, 13, '#ff7a5c', 'center', true);
  }
}

// Right readout stack: score, rings, fuel bar, elapsed time.
export function drawMissionReadouts(ctx, view, flight, mission) {
  const w = 178;
  const x = view.width - w - 14;
  const y = 58;
  panel(ctx, x, y, w, 132);
  label(ctx, 'SCORE', x + 12, y + 20, 11, TEXT_DIM, 'left', true);
  label(ctx, String(mission.score), x + w - 12, y + 20, 20, ACCENT, 'right', true);
  label(ctx, 'RINGS', x + 12, y + 50, 11, TEXT_DIM, 'left', true);
  label(ctx, `${mission.ringsCleared} / ${RINGS.length}`, x + w - 12, y + 50, 17, TEXT_MAIN, 'right', true);
  label(ctx, 'TIME', x + 12, y + 78, 11, TEXT_DIM, 'left', true);
  label(ctx, formatTime(flight.time), x + w - 12, y + 78, 16, TEXT_MAIN, 'right', true);
  // Fuel bar with a low-fuel warning colour.
  label(ctx, 'FUEL', x + 12, y + 104, 11, TEXT_DIM, 'left', true);
  const barX = x + 56;
  const barW = w - 68;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(barX, y + 98, barW, 11);
  const frac = clamp(flight.fuel / TUNING.fuelStart, 0, 1);
  ctx.fillStyle = frac < 0.22 ? '#ff7a5c' : frac < 0.45 ? '#ffb84d' : '#7fd08a';
  ctx.fillRect(barX, y + 98, barW * frac, 11);
  label(ctx, `${Math.round(flight.fuel)}`, x + w - 12, y + 122, 11, TEXT_DIM, 'right');
}

// Bottom instrument panel: attitude ball, throttle bar, warning lights.
export function drawInstrumentPanel(ctx, view, flight, mission) {
  const w = Math.min(view.width * 0.62, 560);
  const h = 92;
  const x = (view.width - w) / 2;
  const y = view.height - h - 12;
  panel(ctx, x, y, w, h);

  // Attitude indicator: sky/ground ball that rolls and pitches with the plane.
  const ballR = 30;
  const bx = x + 52;
  const by = y + h / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(bx, by, ballR, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(bx, by);
  ctx.rotate(-flight.bank);
  const pitchOffset = flight.pitchVisual * 14;
  ctx.fillStyle = '#7fb2c9';
  ctx.fillRect(-ballR - 6, -ballR - 6 + pitchOffset, (ballR + 6) * 2, ballR + 6);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-ballR - 6, pitchOffset, (ballR + 6) * 2, ballR + 6);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-ballR, pitchOffset);
  ctx.lineTo(ballR, pitchOffset);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.beginPath();
  ctx.arc(bx, by, ballR, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed aircraft symbol over the ball.
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(bx - 18, by);
  ctx.lineTo(bx - 6, by);
  ctx.lineTo(bx, by + 4);
  ctx.lineTo(bx + 6, by);
  ctx.lineTo(bx + 18, by);
  ctx.stroke();
  label(ctx, 'ATT', bx, y + h - 12, 9, TEXT_DIM, 'center', true);

  // Throttle bar.
  const tx = x + 108;
  const tw = w - 108 - 150;
  label(ctx, 'THROTTLE', tx, y + 20, 10, TEXT_DIM, 'left', true);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(tx, y + 30, tw, 13);
  ctx.fillStyle = '#ffb84d';
  ctx.fillRect(tx, y + 30, tw * flight.throttle, 13);
  label(ctx, `${Math.round(flight.throttle * 100)}%`, tx + tw - 6, y + 37, 12, TEXT_MAIN, 'right', true);
  if (flight.airbrake) label(ctx, 'AIRBRAKE', tx, y + 58, 11, '#ff7a5c', 'left', true);

  // Vertical speed needle readout as text.
  const fpm = Math.round(flight.vy * 12 * 60);
  label(ctx, 'V/S', tx, y + 74, 10, TEXT_DIM, 'left', true);
  label(ctx, `${fpm > 0 ? '+' : ''}${fpm} fpm`, tx + 34, y + 74, 12, TEXT_MAIN, 'left', true);

  // Warning / status lights.
  const lights = [
    { text: 'STALL', on: flight.stalled, colour: '#ff4b3e' },
    { text: 'FUEL', on: flight.fuel < 22, colour: '#ffb84d' },
    { text: 'GEAR', on: mission.phase === 'landing', colour: '#7fd08a' },
    { text: 'TURB', on: flight.gustActive > 0, colour: '#ffb84d' },
  ];
  const lx = x + w - 132;
  lights.forEach((light, i) => {
    const ly = y + 18 + i * 19;
    ctx.fillStyle = light.on ? light.colour : 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(lx, ly, 5, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, light.text, lx + 12, ly, 10, light.on ? TEXT_MAIN : TEXT_DIM, 'left', true);
  });
}

// Radio calls: the newest message sits above the instrument panel.
export function drawRadioMessage(ctx, view, message, ageSeconds) {
  if (!message || ageSeconds > 5) return;
  const alpha = ageSeconds > 4 ? 5 - ageSeconds : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 15px system-ui, sans-serif';
  const w = ctx.measureText(message).width + 36;
  const x = (view.width - w) / 2;
  const y = view.height - 150;
  panel(ctx, x, y, w, 32);
  label(ctx, `RADIO · ${message}`, view.width / 2, y + 16, 15, TEXT_MAIN, 'center', true);
  ctx.restore();
}

// Guide arrow: points toward the next ring (or the runway) whenever the
// target is off-screen or far away; shows the distance in metres.
export function drawGuideArrow(ctx, view, targetPos, distance, labelText) {
  if (!targetPos) return;
  const margin = 54;
  const offScreen =
    targetPos.x < margin || targetPos.x > view.width - margin ||
    targetPos.y < margin || targetPos.y > view.height - margin;
  if (!offScreen && distance < 500) return;
  const cx = clamp(targetPos.x, margin, view.width - margin);
  const cy = clamp(targetPos.y, margin + 30, view.height - margin - 90);
  const angle = Math.atan2(targetPos.y - view.height / 2, targetPos.x - view.width / 2);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = ACCENT;
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-8, -9);
  ctx.lineTo(-8, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  label(ctx, `${labelText} · ${Math.round(distance)} m`, cx, cy + 24, 12, ACCENT, 'center', true);
}

// Landing-phase helper: the approach speed band the pilot must hit.
export function drawApproachHint(ctx, view, flight, mission) {
  if (mission.phase !== 'landing') return;
  const speed = Math.round(flight.speed);
  const ok = flight.speed < TUNING.landingMaxSpeed;
  const text = ok ? `APPROACH ${speed} kt — good, settle her down` : `APPROACH ${speed} kt — slow below ${TUNING.landingMaxSpeed} kt!`;
  label(ctx, text, view.width / 2, 96, 15, ok ? '#7fd08a' : '#ff7a5c', 'center', true);
}
