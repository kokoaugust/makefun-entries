// instruments.js — everything the pilot reads: the top HUD strip with
// altitude, speed and heading, the compass ribbon, the objective beacon,
// and the lit instrument panel along the bottom of the screen.

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function drawHud(ctx, w, state) {
  const { plane, missions, objective, elapsedSec, windEastKt, difficulty } = state;
  ctx.fillStyle = 'rgba(6,16,34,0.78)';
  ctx.fillRect(0, 0, w, 58);
  ctx.strokeStyle = 'rgba(140,200,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(0, 58);
  ctx.lineTo(w, 58);
  ctx.stroke();

  drawReadout(ctx, 18, 'ALT', `${Math.round(plane.altitudeFt)} ft`);
  drawReadout(ctx, 128, 'SPD', `${Math.round(plane.speedKt)} kt`);
  drawReadout(ctx, 238, 'HDG', `${String(Math.round(plane.headingDeg)).padStart(3, '0')}°`);
  drawReadout(ctx, 348, 'SCORE', `${missions.score}`);
  drawReadout(ctx, 468, 'PARCELS', `${missions.deliveries}/5 · ${missions.parcelsLeft} left`);
  drawReadout(ctx, 640, 'PHOTOS', `${missions.photosTaken}/3`);
  drawReadout(ctx, 752, 'TIME', formatClock(elapsedSec));
  drawReadout(ctx, 852, 'WIND', `${windEastKt >= 0 ? 'E' : 'W'} ${Math.abs(Math.round(windEastKt))} kt`);
  drawBar(ctx, w - 250, 12, 104, 10, plane.fuel / 100, plane.fuel < 22 ? '#ff6b6b' : '#ffd166', 'FUEL');
  drawBar(ctx, w - 128, 12, 104, 10, plane.hull / 100, plane.hull < 35 ? '#ff6b6b' : '#7bf1a8', 'HULL');

  drawCompassRibbon(ctx, w, plane.headingDeg);
  drawObjectiveLine(ctx, w, objective, difficulty);
}

function drawReadout(ctx, x, label, value) {
  ctx.fillStyle = '#8fb8e8';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText(label, x, 18);
  ctx.fillStyle = '#f2f8ff';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText(value, x, 40);
}

function drawBar(ctx, x, y, width, height, fraction, colour, label) {
  ctx.fillStyle = '#8fb8e8';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText(label, x, y - 2 + 10);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x, y + 12, width, height);
  ctx.fillStyle = colour;
  ctx.fillRect(x, y + 12, width * Math.max(0, Math.min(1, fraction)), height);
}

export function drawCompassRibbon(ctx, w, headingDeg) {
  const cx = w / 2;
  const y = 66;
  ctx.fillStyle = 'rgba(6,16,34,0.62)';
  ctx.fillRect(cx - 150, y - 4, 300, 24);
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const h = ((Math.round(headingDeg / 15) * 15 + d) % 360 + 360) % 360;
    const x = cx + (d - (headingDeg % 15)) * 2.4;
    const label = h === 0 ? 'N' : h === 90 ? 'E' : h === 180 ? 'S' : h === 270 ? 'W' : `${h}`;
    ctx.fillStyle = h === 0 ? '#ffd166' : '#cfe6ff';
    ctx.fillText(label, x, y + 12);
    ctx.fillRect(x - 0.5, y + 14, 1, 4);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(cx - 5, y - 4);
  ctx.lineTo(cx + 5, y - 4);
  ctx.lineTo(cx, y + 2);
  ctx.closePath();
  ctx.fill();
}

function drawObjectiveLine(ctx, w, objective, difficulty) {
  ctx.fillStyle = 'rgba(6,16,34,0.62)';
  ctx.fillRect(14, 66, 430, 26);
  ctx.fillStyle = '#ffe9a3';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(`▸ ${objective.label}`, 24, 84);
  ctx.fillStyle = '#8fb8e8';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText(difficulty.name, w - 90, 84);
}

// Beacon of light over the active target, plus an edge arrow when the
// target is off-screen so the pilot always knows where to turn.
export function drawTargetBeacon(ctx, view, target, colour) {
  const p = view.project(target.x, target.z, 10);
  if (p) {
    const beamH = 270 * Math.max(0.4, p.scale);
    const grad = ctx.createLinearGradient(p.x, p.y, p.x, p.y - beamH);
    grad.addColorStop(0, colour);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    const half = Math.max(3, 10 * p.scale);
    ctx.fillRect(p.x - half, p.y - beamH, half * 2, beamH);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, Math.max(8, 34 * p.scale), Math.max(3, 10 * p.scale), 0, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  drawEdgeArrow(ctx, view, target);
}

function drawEdgeArrow(ctx, view, target) {
  const bearing = Math.atan2(target.x - view.planeX, target.z - view.planeZ);
  const rel = bearing - (view.headingDeg * Math.PI) / 180;
  const cx = view.w / 2 + Math.sin(rel) * (view.w / 2 - 46);
  const cy = view.h / 2 - Math.cos(rel) * 60;
  ctx.fillStyle = '#ffd166';
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rel);
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(9, 9);
  ctx.lineTo(-9, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawInstrumentPanel(ctx, w, h, plane, radioText) {
  const panelY = h - 104;
  ctx.fillStyle = 'rgba(8,14,28,0.88)';
  ctx.fillRect(0, panelY, w, 104);
  ctx.strokeStyle = 'rgba(140,200,255,0.3)';
  ctx.beginPath();
  ctx.moveTo(0, panelY);
  ctx.lineTo(w, panelY);
  ctx.stroke();

  drawAttitudeIndicator(ctx, 74, panelY + 52, 40, plane);
  drawThrottleLever(ctx, 150, panelY + 16, plane);
  drawWarningLamps(ctx, 210, panelY + 24, plane);

  ctx.fillStyle = '#9fd8ff';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText('RADIO', 330, panelY + 28);
  ctx.fillStyle = '#eaf6ff';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(radioText || 'Aurora Tower: good hunting, mail plane.', 330, panelY + 54);
  ctx.fillStyle = '#8fb8e8';
  ctx.font = '500 12px system-ui, sans-serif';
  ctx.fillText('Space drop parcel · F photo · B airbrake · Shift/Ctrl throttle', 330, panelY + 80);
}

function drawAttitudeIndicator(ctx, cx, cy, r, plane) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate((-plane.bankDeg * Math.PI) / 180);
  const pitchPx = plane.pitchDeg * 1.6;
  ctx.fillStyle = '#2e6db4';
  ctx.fillRect(-r, -r + pitchPx, r * 2, r);
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(-r, pitchPx, r * 2, r);
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 18, cy);
  ctx.lineTo(cx - 6, cy);
  ctx.moveTo(cx + 6, cy);
  ctx.lineTo(cx + 18, cy);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
}

function drawThrottleLever(ctx, x, y, plane) {
  ctx.fillStyle = '#8fb8e8';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText('THR', x, y + 2);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x, y + 8, 16, 62);
  ctx.fillStyle = '#ffd166';
  const fillH = 62 * plane.throttle;
  ctx.fillRect(x, y + 8 + (62 - fillH), 16, fillH);
  ctx.fillStyle = '#f2f8ff';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(`${Math.round(plane.throttle * 100)}%`, x - 2, y + 86);
}

function drawWarningLamps(ctx, x, y, plane) {
  const lamps = [
    { label: 'FUEL', on: plane.fuel < 22, colour: '#ff6b6b' },
    { label: 'HULL', on: plane.hull < 35, colour: '#ff6b6b' },
    { label: 'STALL', on: plane.speedKt < 58, colour: '#ffb703' },
    { label: 'BRK', on: plane.airbrake, colour: '#7bf1a8' },
  ];
  lamps.forEach((lamp, i) => {
    const lx = x + (i % 2) * 52;
    const ly = y + Math.floor(i / 2) * 30;
    ctx.fillStyle = lamp.on ? lamp.colour : 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.arc(lx + 7, ly + 7, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cfe6ff';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillText(lamp.label, lx + 18, ly + 11);
  });
}
