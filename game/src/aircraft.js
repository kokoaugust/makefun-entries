// aircraft.js — the Kestrel herself: flight physics, mission rules (rings,
// fuel, landing judgement, win/lose) and the chase-view drawing of the plane.
// stepFlight is pure simulation with no DOM access, so the Node test suite
// can fly whole sorties through it.

import {
  RINGS,
  RING_RADIUS,
  CENTER_BONUS_RADIUS,
  RUNWAY,
  collisionHeight,
  isOnRunway,
  clamp,
  lerp,
} from './world.js';

// ---- tuning -----------------------------------------------------------------

export const TUNING = {
  startSpeed: 98, // knots
  minSpeed: 42,
  maxSpeed: 185,
  stallSpeed: 58,
  speedToWorld: 0.55, // knots -> world units per second
  maxBank: 0.95, // radians of visual bank at full roll
  turnRate: 0.62, // heading radians per second at full bank
  maxClimb: 13, // world units per second at full pitch, cruise speed
  maxSink: -11,
  throttleRate: 0.55, // throttle units per second while a key is held
  fuelStart: 100,
  fuelBurnBase: 0.34, // per second at idle
  fuelBurnFull: 0.62, // extra per second at full throttle
  ringFuelBonus: 6,
  ringPoints: 100,
  centerBonusPoints: 50,
  smoothLandingPoints: 500,
  roughLandingPoints: 200,
  landingMaxSpeed: 90, // knots: faster than this on touchdown is a crash
  smoothMaxSpeed: 76,
  landingMaxSink: -4.6, // world units per second: steeper is a crash
  smoothMaxSink: -2.3,
  landingMaxBank: 0.34, // radians: wings must be near level
};

export const DIFFICULTIES = {
  calm: { label: 'Calm', wind: 0, turbulence: 0, gustEvery: 999 },
  breezy: { label: 'Breezy', wind: 1.6, turbulence: 0.35, gustEvery: 11 },
  stormy: { label: 'Stormy', wind: 3.4, turbulence: 0.8, gustEvery: 7 },
};

// ---- state ------------------------------------------------------------------

export function createFlight(difficultyKey = 'breezy') {
  return {
    x: 0,
    y: 46,
    z: 0,
    heading: 0, // radians, 0 = straight down the valley (+z)
    bank: 0, // radians, positive = banked right
    pitchVisual: 0, // -1..1 for camera and drawing
    speed: TUNING.startSpeed, // knots
    throttle: 0.62,
    vy: 0, // vertical speed, world units per second
    fuel: TUNING.fuelStart,
    airbrake: false,
    stalled: false,
    time: 0, // seconds flown
    gustTimer: 5,
    gustActive: 0, // seconds of turbulence remaining
    gustPhase: 0,
    difficulty: DIFFICULTIES[difficultyKey] ? difficultyKey : 'breezy',
  };
}

export function createMission() {
  return {
    phase: 'rings', // 'rings' -> 'landing' -> 'done'
    nextRing: 0,
    ringStates: RINGS.map(() => 'pending'), // pending | cleared | missed
    ringsCleared: 0,
    centerBonuses: 0,
    score: 0,
    outcome: null, // null | 'won' | 'lost'
    outcomeReason: '',
    landingGrade: null, // 'smooth' | 'rough'
    stars: 0,
    events: [], // { type, text } drained by the UI for radio calls and sound
  };
}

// Heading for the HUD: degrees clockwise from north, valley course = 090.
export function headingDegrees(flight) {
  const deg = 90 + (flight.heading * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

// Altitude in feet for the HUD (world unit = 12 ft in this valley).
export function altitudeFeet(flight) {
  return Math.max(0, Math.round(flight.y * 12));
}

// ---- simulation -------------------------------------------------------------

// One physics + mission step. input: { pitch, roll, throttleDelta, airbrake }
// with pitch/roll in [-1, 1] (pitch +1 = climb, roll +1 = bank right).
// rng: () => [0,1) for turbulence timing; pass a seeded rng for tests.
export function stepFlight(flight, mission, input, dt, rng) {
  if (mission.outcome) return;
  const diff = DIFFICULTIES[flight.difficulty];
  const prevZ = flight.z;
  flight.time += dt;

  // Turbulence: scheduled gusts shake the airframe and nudge the bank.
  flight.gustTimer -= dt;
  if (flight.gustTimer <= 0 && diff.turbulence > 0) {
    flight.gustActive = 1.4 + rng() * 0.8;
    flight.gustTimer = diff.gustEvery * (0.7 + rng() * 0.6);
    mission.events.push({ type: 'radio', text: 'Turbulence ahead — hold her steady.' });
  }
  let gustRoll = 0;
  let gustPitch = 0;
  if (flight.gustActive > 0) {
    flight.gustActive -= dt;
    flight.gustPhase += dt * 22;
    gustRoll = Math.sin(flight.gustPhase) * 0.28 * diff.turbulence;
    gustPitch = Math.cos(flight.gustPhase * 0.8) * 0.16 * diff.turbulence;
  }

  // Bank follows the roll input; bank turns the aircraft.
  const targetBank = clamp(input.roll, -1, 1) * TUNING.maxBank;
  flight.bank = lerp(flight.bank, targetBank + gustRoll, clamp(dt * 5.5, 0, 1));
  const speedFactor = clamp(flight.speed / 110, 0.45, 1.5);
  flight.heading += (flight.bank / TUNING.maxBank) * TUNING.turnRate * speedFactor * dt;
  flight.heading = clamp(flight.heading, -1.15, 1.15); // stay in the valley's airspace

  // Throttle and speed. Pitch trades speed for height; the airbrake dumps it.
  flight.throttle = clamp(flight.throttle + (input.throttleDelta || 0) * TUNING.throttleRate * dt, 0, 1);
  flight.airbrake = !!input.airbrake;
  let targetSpeed = 46 + flight.throttle * 128;
  if (flight.airbrake) targetSpeed = Math.min(targetSpeed, 58);
  const accel = flight.airbrake ? 26 : 9;
  flight.speed += clamp(targetSpeed - flight.speed, -accel * dt, accel * dt);
  flight.speed -= clamp(input.pitch, -1, 1) * 5.5 * dt; // climbing bleeds speed
  flight.speed = clamp(flight.speed, TUNING.minSpeed, TUNING.maxSpeed);
  flight.stalled = flight.speed < TUNING.stallSpeed;

  // Vertical speed from pitch, scaled by airspeed; a stall drops the nose.
  const pitch = clamp(input.pitch, -1, 1) + gustPitch;
  let targetVy = pitch >= 0 ? pitch * TUNING.maxClimb : pitch * -TUNING.maxSink;
  targetVy *= clamp(flight.speed / 100, 0.35, 1.25);
  if (flight.stalled) targetVy = Math.min(targetVy, -6.5);
  flight.vy = lerp(flight.vy, targetVy, clamp(dt * 3.2, 0, 1));
  flight.pitchVisual = lerp(flight.pitchVisual, clamp(pitch, -1, 1), clamp(dt * 4, 0, 1));

  // Move through the world. Crosswind pushes the aircraft sideways.
  const wind = diff.wind * Math.sin(flight.time * 0.35 + flight.z * 0.0009);
  const v = flight.speed * TUNING.speedToWorld;
  flight.x += (Math.sin(flight.heading) * v + wind) * dt;
  flight.z += Math.cos(flight.heading) * v * dt;
  flight.y += flight.vy * dt;
  flight.x = clamp(flight.x, -150, 150);
  flight.y = Math.min(flight.y, 150);

  // Fuel burn; running dry ends the sortie.
  flight.fuel -= (TUNING.fuelBurnBase + TUNING.fuelBurnFull * flight.throttle) * dt;
  if (flight.fuel <= 22 && flight.fuel + (TUNING.fuelBurnBase + TUNING.fuelBurnFull * flight.throttle) * dt > 22) {
    mission.events.push({ type: 'radio', text: 'Fuel is low — mind the gauge.' });
  }
  if (flight.fuel <= 0) {
    flight.fuel = 0;
    endMission(mission, 'lost', 'Out of fuel — the Kestrel glided down short of the strip.');
    return;
  }

  // Ring gates: judged when the aircraft crosses the ring's plane.
  if (mission.phase === 'rings' && mission.nextRing < RINGS.length) {
    const ring = RINGS[mission.nextRing];
    if (prevZ < ring.z && flight.z >= ring.z) {
      judgeRing(flight, mission, ring);
    }
  }

  // Ground contact: a landing on the strip, or a crash everywhere else.
  const ground = collisionHeight(flight.x, flight.z);
  if (flight.y <= ground + 0.6) {
    flight.y = ground + 0.6;
    judgeTouchdown(flight, mission);
  }
}

function judgeRing(flight, mission, ring) {
  const dx = flight.x - ring.x;
  const dy = flight.y - ring.y;
  const dist = Math.hypot(dx, dy);
  const index = mission.nextRing;
  if (dist <= RING_RADIUS) {
    mission.ringStates[index] = 'cleared';
    mission.ringsCleared += 1;
    mission.score += TUNING.ringPoints;
    flight.fuel = Math.min(TUNING.fuelStart, flight.fuel + TUNING.ringFuelBonus);
    if (dist <= CENTER_BONUS_RADIUS) {
      mission.centerBonuses += 1;
      mission.score += TUNING.centerBonusPoints;
      mission.events.push({ type: 'ring-center', text: `Ring ${index + 1} — dead centre! +${TUNING.ringPoints + TUNING.centerBonusPoints}` });
    } else {
      mission.events.push({ type: 'ring', text: `Ring ${index + 1} cleared. +${TUNING.ringPoints}` });
    }
  } else {
    mission.ringStates[index] = 'missed';
    mission.events.push({ type: 'ring-missed', text: `Ring ${index + 1} missed — press on.` });
  }
  mission.nextRing += 1;
  if (mission.nextRing >= RINGS.length) {
    mission.phase = 'landing';
    mission.events.push({ type: 'radio', text: 'All rings done. Runway ahead — slow to under 90 knots and settle her down.' });
  }
}

function judgeTouchdown(flight, mission) {
  const onStrip = isOnRunway(flight.x, flight.z);
  if (!onStrip) {
    endMission(mission, 'lost', 'Crashed into the valley floor.');
    return;
  }
  if (mission.phase !== 'landing') {
    endMission(mission, 'lost', 'Touched down on the strip with rings still to fly — the sortie is void.');
    return;
  }
  if (flight.speed >= TUNING.landingMaxSpeed) {
    endMission(mission, 'lost', `Touched down at ${Math.round(flight.speed)} knots — far too fast. The gear folded.`);
    return;
  }
  if (flight.vy <= TUNING.landingMaxSink) {
    endMission(mission, 'lost', 'Slammed in with a steep sink rate. The airframe broke.');
    return;
  }
  if (Math.abs(flight.bank) > TUNING.landingMaxBank) {
    endMission(mission, 'lost', 'Touched down banked over — a wingtip dug in and she cartwheeled.');
    return;
  }
  const smooth = flight.speed < TUNING.smoothMaxSpeed && flight.vy > TUNING.smoothMaxSink;
  mission.landingGrade = smooth ? 'smooth' : 'rough';
  mission.score += smooth ? TUNING.smoothLandingPoints : TUNING.roughLandingPoints;
  endMission(
    mission,
    'won',
    smooth
      ? `A greaser of a landing at ${Math.round(flight.speed)} knots. +${TUNING.smoothLandingPoints}`
      : `A firm arrival at ${Math.round(flight.speed)} knots — she will fly again. +${TUNING.roughLandingPoints}`,
  );
}

function endMission(mission, outcome, reason) {
  mission.outcome = outcome;
  mission.outcomeReason = reason;
  mission.phase = 'done';
  if (outcome === 'won') {
    mission.stars = mission.score >= 1900 ? 3 : mission.score >= 1350 ? 2 : 1;
  }
  mission.events.push({ type: outcome === 'won' ? 'win' : 'lose', text: reason });
}

// Remaining distance to the current target (ring or runway threshold).
export function distanceToTarget(flight, mission) {
  if (mission.nextRing < RINGS.length) {
    const ring = RINGS[mission.nextRing];
    return Math.hypot(ring.x - flight.x, ring.y - flight.y, ring.z - flight.z);
  }
  return Math.hypot(RUNWAY.x - flight.x, RUNWAY.thresholdZ - flight.z);
}

// ---- autopilot (attract mode + automated tests) ------------------------------

// A simple proportional pilot: steer for the next ring (or the runway aim
// point), hold a glide path, and manage speed with throttle and airbrake.
// Used by the title-screen attract flight and by the automated test suite.
export function autopilotInput(flight, mission) {
  let targetX;
  let targetY;
  let targetZ;
  let targetSpeed;
  if (mission.phase === 'landing') {
    targetX = RUNWAY.x;
    targetZ = RUNWAY.thresholdZ + 90;
    const distance = targetZ - flight.z;
    // Glide to the aim point, then settle: past it, hold a gentle sink
    // until the wheels meet the strip instead of floating down its length.
    targetY = distance > 0 ? clamp(distance * 0.055, 0, 34) : 0;
    targetSpeed = 69;
  } else {
    const ring = RINGS[Math.min(mission.nextRing, RINGS.length - 1)];
    targetX = ring.x;
    targetY = ring.y;
    targetZ = ring.z;
    targetSpeed = 104;
  }
  const desiredHeading = Math.atan2(targetX - flight.x, Math.max(20, targetZ - flight.z));
  const headingError = desiredHeading - flight.heading;
  const roll = clamp(headingError * 2.1 - flight.bank * 0.35, -1, 1);
  let desiredVy = clamp((targetY - flight.y) * 0.32, -7.5, 7.5);
  if (mission.phase === 'landing' && flight.z > RUNWAY.thresholdZ) {
    desiredVy = clamp(-flight.y * 0.45, -2.0, -0.55); // flare: sink gently onto the strip
  }
  const pitch = clamp((desiredVy - flight.vy) * 0.2 + (targetY - flight.y) * 0.02, -1, 1);
  const throttleDelta = clamp((targetSpeed - flight.speed) / 18, -1, 1);
  const airbrake = mission.phase === 'landing' && flight.speed > targetSpeed + 16;
  return { pitch, roll, throttleDelta, airbrake };
}

// ---- aircraft rendering -----------------------------------------------------

// Draw the Kestrel from the chase camera: rear three-quarter view, wings and
// tail clear, nav lights lit, prop disc shimmering ahead of the canopy.
export function drawAircraft(ctx, view, flight, timeMs) {
  const cx = view.width / 2 + flight.bank * view.width * 0.03;
  const cy = view.height * 0.6 + flight.pitchVisual * view.height * 0.02;
  const s = Math.min(view.width, view.height) / 392; // aircraft scale unit
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(flight.bank * 0.82);

  // Wing: one swept plank with warm sunset tips.
  const wingSpan = 150 * s;
  const wingY = 6 * s;
  ctx.fillStyle = '#f2e7d3';
  ctx.beginPath();
  ctx.moveTo(-wingSpan, wingY + 10 * s);
  ctx.lineTo(-30 * s, wingY - 8 * s);
  ctx.lineTo(30 * s, wingY - 8 * s);
  ctx.lineTo(wingSpan, wingY + 10 * s);
  ctx.lineTo(wingSpan - 14 * s, wingY + 20 * s);
  ctx.lineTo(-wingSpan + 14 * s, wingY + 20 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e07840';
  ctx.fillRect(-wingSpan, wingY + 6 * s, 20 * s, 12 * s);
  ctx.fillRect(wingSpan - 20 * s, wingY + 6 * s, 20 * s, 12 * s);

  // Fuselage tapering to the tail.
  ctx.fillStyle = '#f7efdd';
  ctx.beginPath();
  ctx.moveTo(-16 * s, -34 * s);
  ctx.lineTo(16 * s, -34 * s);
  ctx.lineTo(9 * s, 34 * s);
  ctx.lineTo(-9 * s, 34 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e07840';
  ctx.fillRect(-16 * s, -6 * s, 32 * s, 7 * s); // cheatline stripe

  // Canopy glint and the shimmering prop disc just beyond the nose.
  ctx.fillStyle = '#274b5c';
  ctx.beginPath();
  ctx.ellipse(0, -18 * s, 8 * s, 11 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,220,240,0.55)';
  ctx.beginPath();
  ctx.ellipse(-2.5 * s, -22 * s, 3 * s, 5.5 * s, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(240,240,235,0.3)';
  ctx.lineWidth = 2.5 * s;
  ctx.beginPath();
  ctx.ellipse(0, -34 * s, 21 * s, 4 * s, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#e07840';
  ctx.beginPath();
  ctx.arc(0, -34 * s, 3.2 * s, 0, Math.PI * 2);
  ctx.fill();

  // Tailplane and fin.
  ctx.fillStyle = '#f2e7d3';
  ctx.beginPath();
  ctx.moveTo(-46 * s, 30 * s);
  ctx.lineTo(46 * s, 30 * s);
  ctx.lineTo(40 * s, 38 * s);
  ctx.lineTo(-40 * s, 38 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e07840';
  ctx.beginPath();
  ctx.moveTo(-6 * s, 36 * s);
  ctx.lineTo(0, 12 * s);
  ctx.lineTo(6 * s, 36 * s);
  ctx.closePath();
  ctx.fill();

  // Navigation lights: red port, green starboard, strobing tail white.
  const strobe = (timeMs % 1100) < 90;
  drawLight(ctx, -wingSpan + 4 * s, wingY + 12 * s, 4.5 * s, '#ff4b3e');
  drawLight(ctx, wingSpan - 4 * s, wingY + 12 * s, 4.5 * s, '#46e07a');
  if (strobe) drawLight(ctx, 0, 37 * s, 5 * s, '#ffffff');

  ctx.restore();
}

function drawLight(ctx, x, y, r, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.4, 0, Math.PI * 2);
  ctx.fill();
}
