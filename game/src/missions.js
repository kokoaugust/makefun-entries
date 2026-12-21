// missions.js — the mail route's three jobs and their scoring:
// parcel drops judged by where the parcel lands, low photo passes judged
// by speed and bank, and the ice-runway landing judged by touchdown.

import { ROUTE, groundHeightFt, isOnRunway } from './terrain.js';
import { spawnParcel, stepParcel, headingDifferenceDeg } from './plane.js';

export const SCORE = {
  dropBullseye: 300,
  dropNear: 150,
  dropMiss: 0,
  photoSharp: 200,
  photoBlurred: 50,
  landingSmooth: 500,
  landingRough: 200,
  bullseyeRadiusM: 28,
  nearRadiusM: 75,
  fuelPerDelivery: 7,
};

export function createMissionState(parcelCount) {
  return {
    parcelsLeft: parcelCount,
    parcelsTotal: parcelCount,
    deliveries: 0,
    dropsAttempted: 0,
    photosTaken: 0,
    photoResults: {},
    dropResults: {},
    activeParcels: [],
    landedParcels: [],
    landing: null,
    score: 0,
    lastEvent: '',
  };
}

export function nextDropStation(missions) {
  return ROUTE.dropStations.find((s) => !missions.dropResults[s.id]) ?? null;
}

export function nextPhotoLandmark(missions) {
  return ROUTE.photoLandmarks.find((l) => !missions.photoResults[l.id]) ?? null;
}

export function missionsComplete(missions) {
  return missions.deliveries >= ROUTE.dropStations.length
    && missions.photosTaken >= ROUTE.photoLandmarks.length;
}

export function currentObjective(missions) {
  const station = nextDropStation(missions);
  const landmark = nextPhotoLandmark(missions);
  if (station && landmark) {
    return station.z <= landmark.z
      ? { kind: 'drop', target: station, label: `Drop a parcel at ${station.name}` }
      : { kind: 'photo', target: landmark, label: `Photograph ${landmark.name} low and steady` };
  }
  if (station) return { kind: 'drop', target: station, label: `Drop a parcel at ${station.name}` };
  if (landmark) return { kind: 'photo', target: landmark, label: `Photograph ${landmark.name} low and steady` };
  return { kind: 'land', target: ROUTE.runway, label: 'Land on the ice runway' };
}

// Release a parcel. Returns the parcel, or null when the rack is empty.
export function releaseParcel(missions, plane) {
  if (missions.parcelsLeft <= 0) return null;
  missions.parcelsLeft -= 1;
  missions.dropsAttempted += 1;
  const parcel = spawnParcel(plane);
  missions.activeParcels.push(parcel);
  missions.lastEvent = 'Parcel away!';
  return parcel;
}

export function judgeDropDistance(distanceM) {
  if (distanceM <= SCORE.bullseyeRadiusM) return { grade: 'bullseye', points: SCORE.dropBullseye };
  if (distanceM <= SCORE.nearRadiusM) return { grade: 'delivered', points: SCORE.dropNear };
  return { grade: 'missed', points: SCORE.dropMiss };
}

// Step falling parcels; a parcel that touches ground is judged against
// the nearest undelivered station.
export function stepParcels(missions, plane, windEastKt, dt) {
  const events = [];
  for (const parcel of missions.activeParcels) {
    stepParcel(parcel, windEastKt, dt);
    const ground = groundHeightFt(parcel.x, parcel.z);
    if (parcel.altitudeFt > ground) continue;
    parcel.altitudeFt = ground;
    parcel.landed = true;
    missions.landedParcels.push(parcel);
    const station = nearestOpenStation(missions, parcel.x, parcel.z);
    if (station) {
      const distance = Math.hypot(parcel.x - station.x, parcel.z - station.z);
      const verdict = judgeDropDistance(distance);
      if (verdict.points > 0) {
        missions.dropResults[station.id] = verdict.grade;
        missions.deliveries += 1;
        missions.score += verdict.points;
        plane.fuel = Math.min(100, plane.fuel + SCORE.fuelPerDelivery);
        missions.lastEvent = verdict.grade === 'bullseye'
          ? `Bullseye at ${station.name}! +${verdict.points}`
          : `Delivered to ${station.name}. +${verdict.points}`;
        events.push({ type: 'drop', grade: verdict.grade, station, points: verdict.points });
      } else {
        missions.lastEvent = `Parcel lost in the snow near ${station.name}.`;
        events.push({ type: 'drop', grade: 'missed', station, points: 0 });
      }
    } else {
      missions.lastEvent = 'Parcel down — no post nearby.';
      events.push({ type: 'drop', grade: 'missed', station: null, points: 0 });
    }
  }
  missions.activeParcels = missions.activeParcels.filter((p) => !p.landed);
  return events;
}

function nearestOpenStation(missions, x, z) {
  let best = null;
  let bestDistance = Infinity;
  for (const station of ROUTE.dropStations) {
    if (missions.dropResults[station.id]) continue;
    const d = Math.hypot(x - station.x, z - station.z);
    if (d < bestDistance) { bestDistance = d; best = station; }
  }
  return best;
}

export function photoWindowOpen(plane, landmark) {
  return Math.abs(plane.z - landmark.z) <= 260
    && Math.abs(plane.x - landmark.x) <= 220
    && plane.altitudeFt <= landmark.maxAltitudeFt
    && plane.altitudeFt > groundHeightFt(plane.x, plane.z) + 40;
}

export function judgePhoto(plane) {
  const steady = plane.speedKt < 160 && Math.abs(plane.bankDeg) < 12;
  return steady
    ? { grade: 'sharp', points: SCORE.photoSharp }
    : { grade: 'blurred', points: SCORE.photoBlurred };
}

// Take a photo. Returns the verdict, or null when no landmark is in frame.
export function takePhoto(missions, plane) {
  const landmark = ROUTE.photoLandmarks.find(
    (l) => !missions.photoResults[l.id] && photoWindowOpen(plane, l),
  );
  if (!landmark) {
    missions.lastEvent = 'No landmark in frame.';
    return null;
  }
  const verdict = judgePhoto(plane);
  missions.photoResults[landmark.id] = verdict.grade;
  missions.photosTaken += 1;
  missions.score += verdict.points;
  missions.lastEvent = verdict.grade === 'sharp'
    ? `Sharp photo of ${landmark.name}! +${verdict.points}`
    : `Blurred photo of ${landmark.name}. +${verdict.points}`;
  return { landmark, ...verdict };
}

// Judge a touchdown at the moment the plane reaches ground height.
export function judgeTouchdown(plane) {
  const onRunway = isOnRunway(plane.x, plane.z);
  const aligned = Math.abs(headingDifferenceDeg(plane.headingDeg, ROUTE.runway.headingDeg)) <= 18;
  const sink = plane.verticalSpeedFps;
  if (!onRunway) return { outcome: 'crash', reason: 'Touched down off the ice runway.', points: 0, hullDamage: 100 };
  if (!aligned) return { outcome: 'crash', reason: 'Landed across the runway.', points: 0, hullDamage: 100 };
  if (plane.speedKt >= 88) return { outcome: 'crash', reason: `Too fast on touchdown (${Math.round(plane.speedKt)} kt).`, points: 0, hullDamage: 100 };
  if (sink <= -15) return { outcome: 'crash', reason: 'Slammed into the ice.', points: 0, hullDamage: 100 };
  if (sink > -7 && plane.speedKt < 76) {
    return { outcome: 'smooth', reason: 'Greased it onto the ice.', points: SCORE.landingSmooth, hullDamage: 0 };
  }
  return { outcome: 'rough', reason: 'Rough arrival — the skis held.', points: SCORE.landingRough, hullDamage: 18 };
}

export function starRating(score, won) {
  if (!won) return 0;
  if (score >= 2350) return 3;
  if (score >= 1750) return 2;
  return 1;
}

export function maxPossibleScore() {
  return ROUTE.dropStations.length * SCORE.dropBullseye
    + ROUTE.photoLandmarks.length * SCORE.photoSharp
    + SCORE.landingSmooth;
}
