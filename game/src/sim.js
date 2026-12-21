// sim.js — the whole sortie as a pure simulation: plane physics,
// missions, collisions, weather and win/lose judging in one step
// function. The browser loop renders it; the Node tests fly it.

import { createPlane, stepPlane, clamp } from './plane.js';
import { ROUTE, groundHeightFt, isOnRunway, inCloudBand, nearestPineHeightFt } from './terrain.js';
import {
  createMissionState, stepParcels, judgeTouchdown, missionsComplete,
  currentObjective, releaseParcel, takePhoto, starRating,
} from './missions.js';

export const DIFFICULTIES = [
  { name: 'Calm', windEastKt: 4, gustFps: 1.6, crystalDamagePerSec: 1.1, startFuel: 100, parcels: 7, fuelBurnScale: 0.92 },
  { name: 'Breezy', windEastKt: -9, gustFps: 3.4, crystalDamagePerSec: 2.1, startFuel: 96, parcels: 7, fuelBurnScale: 1.0 },
  { name: 'Blizzard', windEastKt: 14, gustFps: 5.8, crystalDamagePerSec: 3.3, startFuel: 92, parcels: 6, fuelBurnScale: 1.08 },
];

export function createGame(difficultyIndex) {
  const difficulty = DIFFICULTIES[difficultyIndex] ?? DIFFICULTIES[0];
  return {
    difficulty,
    plane: createPlane({ altitudeFt: 1350, speedKt: 116, fuel: difficulty.startFuel }),
    missions: createMissionState(difficulty.parcels),
    state: 'flying', // flying | won | lost
    loseReason: '',
    elapsedSec: 0,
    windEastKt: difficulty.windEastKt,
    gustFps: 0,
    radio: 'Aurora Tower: mail plane cleared for the north route.',
    shake: 0,
    onGround: false,
    pineStrikeCooldown: 0,
    stars: 0,
    events: [],
  };
}

export function effectiveGroundFt(x, z) {
  const r = ROUTE.runway;
  const nearStrip = z >= r.zStart - 60 && z <= r.zEnd + 60 && Math.abs(x - r.x) <= r.halfWidthM + 18;
  return nearStrip ? 6 : groundHeightFt(x, z);
}

function say(game, text) {
  game.radio = text;
}

export function stepGame(game, input, dt) {
  game.events = [];
  if (game.state !== 'flying') return game;
  const { plane, missions, difficulty } = game;
  game.elapsedSec += dt;

  // Weather: a steady crosswind plus slow gust waves.
  game.windEastKt = difficulty.windEastKt + Math.sin(game.elapsedSec * 0.11) * difficulty.gustFps * 1.4;
  game.gustFps = Math.sin(game.elapsedSec * 0.83) * difficulty.gustFps
    + Math.sin(game.elapsedSec * 2.7) * difficulty.gustFps * 0.35;
  game.shake = Math.max(0, game.shake - dt * 2.2);

  if (input.drop) {
    const parcel = releaseParcel(missions, plane);
    if (parcel) {
      say(game, 'Parcel away!');
      game.events.push('drop');
    } else {
      say(game, 'Parcel rack is empty.');
      game.events.push('bad');
    }
  }
  if (input.photo) {
    const verdict = takePhoto(missions, plane);
    if (verdict) {
      say(game, missions.lastEvent);
      game.events.push('photo');
    } else {
      say(game, 'No landmark in frame — get low over the beacon.');
      game.events.push('bad');
    }
  }

  if (game.onGround) {
    stepGroundRoll(game, input, dt);
    return game;
  }

  stepPlane(plane, input, {
    windEastKt: game.windEastKt,
    gustFps: game.gustFps,
    fuelBurnScale: difficulty.fuelBurnScale,
  }, dt);
  plane.z = clamp(plane.z, -700, ROUTE.lengthM + 1600);

  const dropEvents = stepParcels(missions, plane, game.windEastKt, dt);
  for (const event of dropEvents) {
    say(game, missions.lastEvent);
    game.events.push(event.points > 0 ? 'good' : 'bad');
  }
  if (missions.parcelsLeft <= 0 && missions.activeParcels.length === 0
    && missions.deliveries < ROUTE.dropStations.length) {
    return loseGame(game, 'Out of parcels — the north route went undelivered.');
  }

  // Ice crystals in the low cloud bands scour the airframe.
  if (inCloudBand(plane.altitudeFt, plane.z)) {
    plane.hull -= difficulty.crystalDamagePerSec * dt;
    game.shake = Math.min(1, game.shake + dt * 1.6);
    if (game.elapsedSec % 3 < dt) say(game, 'Ice crystals! Climb or descend out of the cloud band.');
  }

  const ground = effectiveGroundFt(plane.x, plane.z);
  const pineTop = nearestPineHeightFt(plane.x, plane.z);
  game.pineStrikeCooldown = Math.max(0, game.pineStrikeCooldown - dt);
  if (pineTop > ground + 4 && plane.altitudeFt <= pineTop && plane.altitudeFt > ground + 3
    && game.pineStrikeCooldown <= 0) {
    plane.hull -= 13;
    plane.speedKt = Math.max(52, plane.speedKt - 9);
    plane.altitudeFt = pineTop + 26;
    game.pineStrikeCooldown = 1.2;
    game.shake = 1;
    say(game, 'Pine strike! Hull damaged.');
    game.events.push('bad');
  }

  if (plane.hull <= 0) return loseGame(game, 'The airframe gave up under the damage.');

  if (plane.altitudeFt <= ground + 1 && plane.verticalSpeedFps <= 0) {
    return handleTouchdown(game);
  }
  if (plane.altitudeFt <= ground + 1) plane.altitudeFt = ground + 1;
  return game;
}

function handleTouchdown(game) {
  const { plane, missions } = game;
  const verdict = judgeTouchdown(plane);
  plane.hull -= verdict.hullDamage;
  if (verdict.outcome === 'crash' || plane.hull <= 0) {
    return loseGame(game, verdict.outcome === 'crash' ? verdict.reason : 'The rough arrival broke the airframe.');
  }
  missions.score += verdict.points;
  missions.landing = verdict;
  game.onGround = true;
  plane.altitudeFt = effectiveGroundFt(plane.x, plane.z);
  plane.verticalSpeedFps = 0;
  if (missionsComplete(missions)) {
    game.state = 'won';
    game.stars = starRating(missions.score, true);
    say(game, 'Route complete. Welcome home, mail plane.');
    game.events.push('win');
  } else {
    plane.fuel = 100;
    plane.hull = Math.min(100, plane.hull + 24);
    say(game, `${verdict.reason} Refuelled and patched — the route is not finished.`);
    game.events.push('good');
  }
  return game;
}

function stepGroundRoll(game, input, dt) {
  const plane = game.plane;
  plane.throttle = clamp(plane.throttle + (input.throttleDelta ?? 0) * dt * 0.55, 0, 1);
  const target = plane.fuel > 0 ? plane.throttle * 118 : 0;
  plane.speedKt += (target - plane.speedKt) * Math.min(1, dt * 0.5);
  const ms = plane.speedKt * 0.514444;
  plane.z += ms * dt;
  plane.altitudeFt = effectiveGroundFt(plane.x, plane.z);
  if (plane.speedKt >= 74 && (input.pitch ?? 0) > 0.15) {
    game.onGround = false;
    plane.altitudeFt += 14;
    plane.verticalSpeedFps = 6;
    say(game, 'Airborne again. Finish the route.');
    game.events.push('good');
  }
  if (plane.z > ROUTE.runway.zEnd + 240) {
    return loseGame(game, 'Ran off the end of the ice strip.');
  }
  return game;
}

function loseGame(game, reason) {
  game.state = 'lost';
  game.loseReason = reason;
  game.shake = 1;
  say(game, reason);
  game.events.push('bad');
  return game;
}

export function objectiveFor(game) {
  return currentObjective(game.missions);
}
