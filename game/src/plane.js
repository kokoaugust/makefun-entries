// plane.js — flight physics for the twin-engine mail plane.
// Pure functions only: the browser loop and the Node simulation tests
// drive the exact same step function, so a tested flight is a flown one.

export const PLANE_LIMITS = {
  stallSpeedKt: 55,
  maxSpeedKt: 215,
  ceilingFt: 3200,
  lateralLimitM: 900,
};

export function createPlane(start) {
  return {
    x: start?.x ?? 0, // lateral metres from the fjord centre line
    z: start?.z ?? 0, // metres along the route, north is positive
    altitudeFt: start?.altitudeFt ?? 1400,
    speedKt: start?.speedKt ?? 118,
    headingDeg: start?.headingDeg ?? 0, // 0 = north, 90 = east
    bankDeg: 0,
    pitchDeg: 0,
    verticalSpeedFps: 0,
    throttle: 0.62,
    fuel: start?.fuel ?? 100,
    hull: 100,
    engineOn: true,
    airbrake: false,
    propPhase: 0,
    distanceFlownM: 0,
  };
}

export function headingVector(headingDeg) {
  const rad = (headingDeg * Math.PI) / 180;
  return { east: Math.sin(rad), north: Math.cos(rad) };
}

export function wrapHeading(deg) {
  let h = deg % 360;
  if (h < 0) h += 360;
  return h;
}

export function headingDifferenceDeg(a, b) {
  let d = wrapHeading(a) - wrapHeading(b);
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

// One physics step. input: {pitch, roll, throttleDelta, airbrake} each in
// [-1, 1] (throttleDelta is a rate). env: {windEastKt, gustFps, groundFt}.
export function stepPlane(plane, input, env, dt) {
  const p = plane;
  p.throttle = clamp(p.throttle + (input.throttleDelta ?? 0) * dt * 0.55, 0, 1);
  p.airbrake = Boolean(input.airbrake);

  const targetBank = clamp((input.roll ?? 0), -1, 1) * 42;
  p.bankDeg += (targetBank - p.bankDeg) * Math.min(1, dt * 3.2);
  const targetPitch = clamp((input.pitch ?? 0), -1, 1) * 14;
  p.pitchDeg += (targetPitch - p.pitchDeg) * Math.min(1, dt * 2.6);

  p.engineOn = p.fuel > 0;
  const thrustKt = p.engineOn ? p.throttle * 128 : 0;
  const dragKt = 34 + (p.airbrake ? 46 : 0) + Math.abs(p.bankDeg) * 0.35;
  const climbCostKt = p.pitchDeg * 1.15;
  const targetSpeed = clamp(58 + thrustKt - dragKt * 0.32 - climbCostKt, 38, PLANE_LIMITS.maxSpeedKt);
  p.speedKt += (targetSpeed - p.speedKt) * Math.min(1, dt * 0.55);

  const stalled = p.speedKt < PLANE_LIMITS.stallSpeedKt;
  const liftFps = stalled ? -26 : p.pitchDeg * 1.55 * (p.speedKt / 120);
  const glideSinkFps = p.engineOn ? 0 : -7;
  p.verticalSpeedFps = liftFps + glideSinkFps + (env.gustFps ?? 0);
  p.altitudeFt = clamp(p.altitudeFt + p.verticalSpeedFps * dt, 0, PLANE_LIMITS.ceilingFt);

  const turnRateDegPerSec = p.bankDeg * 0.85 * (110 / Math.max(60, p.speedKt));
  p.headingDeg = wrapHeading(p.headingDeg + turnRateDegPerSec * dt);

  const metresPerSecond = p.speedKt * 0.514444;
  const v = headingVector(p.headingDeg);
  const windMs = (env.windEastKt ?? 0) * 0.514444;
  p.x = clamp(p.x + (v.east * metresPerSecond + windMs) * dt, -PLANE_LIMITS.lateralLimitM, PLANE_LIMITS.lateralLimitM);
  p.z += v.north * metresPerSecond * dt;
  p.distanceFlownM += metresPerSecond * dt;

  if (p.engineOn) {
    // Sized for the 13 km route: cruising near 70% throttle burns about
    // a quarter unit per second, so deliveries and throttle discipline
    // decide whether the tanks last.
    const burn = (0.09 + p.throttle * 0.2) * (env.fuelBurnScale ?? 1);
    p.fuel = Math.max(0, p.fuel - burn * dt);
  }
  p.propPhase += dt * (p.engineOn ? 14 + p.throttle * 30 : 3);
  return p;
}

export function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

// ---- painting: the mail plane from behind and slightly above ----------

export function drawMailPlane(ctx, cx, cy, plane, timeSec) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((plane.bankDeg * Math.PI) / 180);
  const bob = Math.sin(timeSec * 2.1) * 1.6;
  ctx.translate(0, bob);

  // Tailplane and fin.
  ctx.fillStyle = '#b3313f';
  ctx.fillRect(-52, 18, 104, 9);
  ctx.beginPath();
  ctx.moveTo(-5, 20);
  ctx.lineTo(0, -16);
  ctx.lineTo(9, 20);
  ctx.closePath();
  ctx.fillStyle = '#d64550';
  ctx.fill();

  // Main wing with red tips.
  ctx.fillStyle = '#e9eef5';
  ctx.beginPath();
  ctx.moveTo(-118, 6);
  ctx.lineTo(-30, -6);
  ctx.lineTo(30, -6);
  ctx.lineTo(118, 6);
  ctx.lineTo(112, 16);
  ctx.lineTo(-112, 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c33d4e';
  ctx.fillRect(-118, 5, 26, 10);
  ctx.fillRect(92, 5, 26, 10);

  // Engine nacelles and spinning propellers.
  for (const side of [-1, 1]) {
    const ex = side * 46;
    ctx.fillStyle = '#39496b';
    ctx.fillRect(ex - 9, -4, 18, 22);
    const blur = 0.35 + Math.abs(Math.sin(plane.propPhase + side)) * 0.4;
    ctx.fillStyle = `rgba(210,225,245,${blur})`;
    ctx.beginPath();
    ctx.ellipse(ex, 4, 5, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(ex, 4, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fuselage, cockpit glass and mail stripe.
  const body = ctx.createLinearGradient(0, -26, 0, 26);
  body.addColorStop(0, '#f4f7fb');
  body.addColorStop(1, '#b9c6da');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 2, 21, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c33d4e';
  ctx.fillRect(-21, 8, 42, 7);
  ctx.fillStyle = '#79c7e8';
  ctx.beginPath();
  ctx.ellipse(0, -12, 11, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-3, -15, 4, 3, -0.5, 0, Math.PI * 2);
  ctx.fill();

  // Ski landing gear for the ice strip.
  ctx.strokeStyle = '#2b3550';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-12, 22);
  ctx.lineTo(-16, 36);
  ctx.moveTo(12, 22);
  ctx.lineTo(16, 36);
  ctx.stroke();
  ctx.fillStyle = '#2b3550';
  ctx.fillRect(-26, 35, 22, 4);
  ctx.fillRect(5, 35, 22, 4);

  // Navigation lights: red port, green starboard, white strobe aft.
  const blink = Math.sin(timeSec * 6) > 0.55;
  ctx.fillStyle = '#ff5252';
  ctx.beginPath(); ctx.arc(-116, 10, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4dff88';
  ctx.beginPath(); ctx.arc(116, 10, 3.4, 0, Math.PI * 2); ctx.fill();
  if (blink) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(0, 30, 3.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function drawFallingParcel(ctx, x, y, scale, sway) {
  const s = Math.max(0.25, scale);
  ctx.save();
  ctx.translate(x + sway * 4 * s, y);
  ctx.strokeStyle = 'rgba(240,248,255,0.85)';
  ctx.lineWidth = Math.max(1, 1.4 * s);
  ctx.beginPath();
  ctx.arc(0, -8 * s, 9 * s, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-9 * s, -8 * s);
  ctx.lineTo(-3 * s, 2 * s);
  ctx.moveTo(9 * s, -8 * s);
  ctx.lineTo(3 * s, 2 * s);
  ctx.stroke();
  ctx.fillStyle = '#d9a05b';
  ctx.fillRect(-5 * s, 2 * s, 10 * s, 8 * s);
  ctx.fillStyle = '#b3313f';
  ctx.fillRect(-5 * s, 5 * s, 10 * s, 2 * s);
  ctx.restore();
}

// Parcel ballistics: released with the plane's velocity, then gravity and
// wind take over. Altitudes are feet, distances metres; one foot is
// 0.3048 m. Returns where the parcel meets the ground.
export function simulateParcelDrop(plane, windEastKt, groundFtAt) {
  const parcel = spawnParcel(plane);
  let guard = 0;
  while (guard++ < 4000) {
    stepParcel(parcel, windEastKt, 0.05);
    if (parcel.altitudeFt <= groundFtAt(parcel.x, parcel.z)) break;
  }
  return parcel;
}

export function spawnParcel(plane) {
  const v = headingVector(plane.headingDeg);
  const ms = plane.speedKt * 0.514444;
  return {
    x: plane.x,
    z: plane.z,
    altitudeFt: plane.altitudeFt,
    vxMs: v.east * ms,
    vzMs: v.north * ms,
    vyFps: plane.verticalSpeedFps,
    landed: false,
  };
}

export function stepParcel(parcel, windEastKt, dt) {
  if (parcel.landed) return parcel;
  parcel.vyFps -= 32.174 * dt; // gravity, ft/s^2
  const windMs = (windEastKt ?? 0) * 0.514444;
  parcel.vxMs += (windMs - parcel.vxMs) * Math.min(1, dt * 0.22); // drift toward the wind
  parcel.x += parcel.vxMs * dt;
  parcel.z += parcel.vzMs * dt;
  parcel.altitudeFt += parcel.vyFps * dt;
  return parcel;
}
