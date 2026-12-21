// autopilot.js — a simple route-flying pilot used by the demo mode and
// the self-tests. It reads the same objective the HUD shows and steers
// with the same input shape a human produces.

import { headingDifferenceDeg, simulateParcelDrop, clamp } from './plane.js';
import { ROUTE } from './terrain.js';
import { currentObjective, photoWindowOpen } from './missions.js';
import { effectiveGroundFt } from './sim.js';

function bearingToDeg(fromX, fromZ, toX, toZ) {
  return (Math.atan2(toX - fromX, toZ - fromZ) * 180) / Math.PI;
}

function steerToward(plane, targetX, targetZ) {
  const wanted = bearingToDeg(plane.x, plane.z, targetX, targetZ);
  const diff = headingDifferenceDeg(wanted, plane.headingDeg);
  return clamp(diff / 34, -1, 1);
}

// Heading that produces a desired ground track once the crosswind's
// drift is cancelled (crabbing into the wind).
function headingForTrackDeg(plane, windEastKt, trackDeg) {
  const speedMs = Math.max(20, plane.speedKt * 0.514444);
  const windMs = (windEastKt ?? 0) * 0.514444;
  const sinHeading = clamp(Math.sin((trackDeg * Math.PI) / 180) - windMs / speedMs, -1, 1);
  return (Math.asin(sinHeading) * 180) / Math.PI;
}

function crossTrackRoll(plane, windEastKt, lineX) {
  const trackDeg = clamp((Math.atan2(lineX - plane.x, 550) * 180) / Math.PI, -38, 38);
  const wanted = headingForTrackDeg(plane, windEastKt, trackDeg);
  return clamp(headingDifferenceDeg(wanted, plane.headingDeg) / 30, -1, 1);
}

function altitudePitch(plane, wantedAltFt) {
  const altError = wantedAltFt - plane.altitudeFt;
  return clamp(altError / 90 - plane.verticalSpeedFps / 38, -1, 1);
}

function throttleForSpeed(plane, wantedKt) {
  return clamp((wantedKt - plane.speedKt) / 16, -1, 1);
}

export function autopilotInput(game) {
  const { plane, missions } = game;
  const objective = currentObjective(missions);
  const input = { pitch: 0, roll: 0, throttleDelta: 0, airbrake: false, drop: false, photo: false };

  if (game.onGround) {
    input.throttleDelta = 1;
    input.pitch = plane.speedKt > 70 ? 0.7 : 0;
    return input;
  }

  if (objective.kind === 'drop') {
    const station = objective.target;
    // Steer for the release point, not the station: a parcel falls for
    // seconds and travels hundreds of metres with the plane's speed.
    const fallSeconds = Math.sqrt(Math.max(0.4, (2 * Math.max(80, plane.altitudeFt - 40)) / 32.174));
    const releaseZ = station.z - plane.speedKt * 0.514444 * fallSeconds;
    const releaseX = station.x - game.windEastKt * 0.514444 * fallSeconds * 0.45;
    input.pitch = altitudePitch(plane, 640);
    input.throttleDelta = throttleForSpeed(plane, 108);
    // Overshot the station without a delivery: fly back south and set
    // up a fresh run-in instead of orbiting the post.
    const southbound = Math.abs(headingDifferenceDeg(plane.headingDeg, 180)) < 70;
    const overshot = plane.z > station.z + 40;
    const returning = southbound && plane.z > station.z - 700 && plane.z > releaseZ - 100;
    if ((overshot || returning) && missions.activeParcels.length === 0) {
      input.roll = steerToward(plane, releaseX, station.z - 1100);
      return input;
    }
    // Fly the station's meridian: hold the line where a parcel released
    // now would land on the station (station minus the parcel's own
    // predicted drift, crab included), so the landing spot sweeps
    // straight across the post on the run-in.
    const predicted = simulateParcelDrop(plane, game.windEastKt, effectiveGroundFt);
    const releaseLineX = station.x - (predicted.x - plane.x);
    input.roll = crossTrackRoll(plane, game.windEastKt, releaseLineX);
    const distance = Math.hypot(predicted.x - station.x, predicted.z - station.z);
    const approaching = station.z - plane.z > -60;
    const rackBusy = missions.activeParcels.length > 0;
    if (distance < 40 && approaching && plane.altitudeFt > 320 && !rackBusy) input.drop = true;
    return input;
  }

  if (objective.kind === 'photo') {
    const landmark = objective.target;
    const southbound = Math.abs(headingDifferenceDeg(plane.headingDeg, 180)) < 70;
    if (plane.z > landmark.z + 300 || (southbound && plane.z > landmark.z - 700 && plane.z > landmark.z - 100)) {
      input.roll = steerToward(plane, landmark.x, landmark.z - 1100);
      input.pitch = altitudePitch(plane, 620);
      input.throttleDelta = throttleForSpeed(plane, 128);
      return input;
    }
    input.roll = crossTrackRoll(plane, game.windEastKt, landmark.x);
    input.pitch = altitudePitch(plane, 620);
    input.throttleDelta = throttleForSpeed(plane, 128);
    if (photoWindowOpen(plane, landmark) && (Math.abs(plane.bankDeg) < 10 || Math.abs(plane.z - landmark.z) < 70)) input.photo = true;
    return input;
  }

  // Landing: line up on the strip centre, stay safely above the snow
  // until the threshold, then flare gently onto the ice.
  const runway = ROUTE.runway;
  input.roll = crossTrackRoll(plane, game.windEastKt, runway.x);
  const distanceToThreshold = Math.max(0, runway.zStart - plane.z);
  const ground = effectiveGroundFt(plane.x, plane.z);
  if (plane.z < runway.zStart) {
    const glideAlt = Math.min(900, ground + 30 + distanceToThreshold * 0.24);
    input.pitch = clamp(altitudePitch(plane, glideAlt), -0.85, 1);
  } else {
    // Flare: sink firmly until close to the ice, then soften so the
    // touchdown itself stays gentle. Kick the crab off near the
    // ground so the fuselage meets the strip aligned.
    input.pitch = plane.altitudeFt > ground + 16 ? -0.5 : -0.2;
    if (plane.altitudeFt < ground + 13) {
      input.roll = clamp(headingDifferenceDeg(runway.headingDeg, plane.headingDeg) / 25, -1, 1);
    }
  }
  const wantedSpeed = plane.z > runway.zStart - 900 ? 67 : 96;
  input.throttleDelta = throttleForSpeed(plane, wantedSpeed);
  input.airbrake = plane.speedKt > 90 && plane.z > runway.zStart - 1100;
  return input;
}
