// sim.test.mjs — headless verification of Kestrel Ridge Run's rules.
// Flies whole sorties through stepFlight (the same code the browser runs)
// and asserts the win/lose paths and scoring the briefing promises.
// Run: node test/sim.test.mjs

import { RINGS, RUNWAY, makeRng } from '../game/src/world.js';
import {
  createFlight,
  createMission,
  stepFlight,
  autopilotInput,
  TUNING,
} from '../game/src/aircraft.js';

const DT = 1 / 60;
let failures = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`PASS ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function flyUntilOutcome(flight, mission, controlFn, maxSeconds = 420) {
  const rng = makeRng(4242);
  let steps = 0;
  while (!mission.outcome && steps < maxSeconds * 60) {
    stepFlight(flight, mission, controlFn(flight, mission), DT, rng);
    mission.events.length = 0;
    steps++;
  }
  return steps;
}

// 1. Full winning sortie: autopilot threads all 12 rings and lands safely.
{
  const flight = createFlight('breezy');
  const mission = createMission();
  flyUntilOutcome(flight, mission, (f, m) => autopilotInput(f, m));
  check('win: outcome is won', mission.outcome === 'won', mission.outcomeReason);
  check('win: all 12 rings cleared', mission.ringsCleared === 12, `cleared=${mission.ringsCleared}`);
  check('win: landing graded', mission.landingGrade === 'smooth' || mission.landingGrade === 'rough');
  check('win: stars awarded', mission.stars >= 1 && mission.stars <= 3, `stars=${mission.stars}`);
  const ringScore = mission.ringsCleared * TUNING.ringPoints + mission.centerBonuses * TUNING.centerBonusPoints;
  const landingScore = mission.landingGrade === 'smooth' ? TUNING.smoothLandingPoints : TUNING.roughLandingPoints;
  check('win: score = rings + bonuses + landing', mission.score === ringScore + landingScore,
    `score=${mission.score} expected=${ringScore + landingScore}`);
  console.log(`     (score=${mission.score}, centres=${mission.centerBonuses}, landing=${mission.landingGrade}, time=${Math.round(flight.time)}s, fuel left=${Math.round(flight.fuel)})`);
}

// 2. Terrain crash: hold the nose down from cruise.
{
  const flight = createFlight('calm');
  const mission = createMission();
  flyUntilOutcome(flight, mission, () => ({ pitch: -1, roll: 0, throttleDelta: 0, airbrake: false }));
  check('crash: outcome is lost', mission.outcome === 'lost');
  check('crash: reason names the crash', /[Cc]rashed/.test(mission.outcomeReason), mission.outcomeReason);
}

// 3. Fuel exhaustion: start nearly dry.
{
  const flight = createFlight('calm');
  const mission = createMission();
  flight.fuel = 1.2;
  flyUntilOutcome(flight, mission, (f, m) => autopilotInput(f, m));
  check('fuel: outcome is lost', mission.outcome === 'lost');
  check('fuel: reason names fuel', /fuel/i.test(mission.outcomeReason), mission.outcomeReason);
}

// 4. Landing too fast is a crash.
{
  const flight = createFlight('calm');
  const mission = createMission();
  mission.phase = 'landing';
  mission.nextRing = RINGS.length;
  flight.z = 5280;
  flight.y = 9;
  flight.speed = 132;
  flight.throttle = 0.9;
  flyUntilOutcome(flight, mission, () => ({ pitch: -0.45, roll: 0, throttleDelta: 1, airbrake: false }));
  check('fast landing: outcome is lost', mission.outcome === 'lost', mission.outcomeReason);
  check('fast landing: reason names speed', /fast/i.test(mission.outcomeReason), mission.outcomeReason);
}

// 5. Ring scoring: centred pass pays 100 + 50, off-centre pass pays 100.
{
  const centred = createFlight('calm');
  const centredMission = createMission();
  const ring = RINGS[0];
  centred.x = ring.x;
  centred.y = ring.y;
  centred.z = ring.z - 3;
  const rng = makeRng(7);
  for (let i = 0; i < 30 && centredMission.nextRing === 0; i++) {
    stepFlight(centred, centredMission, { pitch: 0, roll: 0, throttleDelta: 0, airbrake: false }, DT, rng);
  }
  check('scoring: centred ring pays 150', centredMission.score === 150, `score=${centredMission.score}`);
  check('scoring: centre bonus counted', centredMission.centerBonuses === 1);

  const offset = createFlight('calm');
  const offsetMission = createMission();
  offset.x = ring.x + 11; // inside the ring, outside the centre circle
  offset.y = ring.y;
  offset.z = ring.z - 3;
  for (let i = 0; i < 30 && offsetMission.nextRing === 0; i++) {
    stepFlight(offset, offsetMission, { pitch: 0, roll: 0, throttleDelta: 0, airbrake: false }, DT, rng);
  }
  check('scoring: off-centre ring pays 100', offsetMission.score === 100, `score=${offsetMission.score}`);
}

// 6. Smooth landing pays 500, rough pays 200.
function landingFrom(speed, vy) {
  const flight = createFlight('calm');
  const mission = createMission();
  mission.phase = 'landing';
  mission.nextRing = RINGS.length;
  flight.x = RUNWAY.x;
  flight.z = RUNWAY.thresholdZ + 60;
  flight.y = 1.1;
  flight.speed = speed;
  flight.vy = vy;
  flight.throttle = 0.2;
  const rng = makeRng(11);
  for (let i = 0; i < 240 && !mission.outcome; i++) {
    // Hold the approach attitude that preserves the test's sink rate.
    const pitch = vy < -3 ? -0.55 : -0.12;
    stepFlight(flight, mission, { pitch, roll: 0, throttleDelta: -0.2, airbrake: false }, DT, rng);
    mission.events.length = 0;
  }
  return mission;
}
{
  const smooth = landingFrom(70, -1.4);
  check('landing: smooth arrival wins', smooth.outcome === 'won', smooth.outcomeReason);
  check('landing: smooth pays 500', smooth.score === TUNING.smoothLandingPoints, `score=${smooth.score}`);
  const rough = landingFrom(84, -3.4);
  check('landing: rough arrival wins', rough.outcome === 'won', rough.outcomeReason);
  check('landing: rough pays 200', rough.score === TUNING.roughLandingPoints, `score=${rough.score}`);
}

// 7. Determinism: the same sortie flown twice ends identically.
{
  const run = () => {
    const flight = createFlight('stormy');
    const mission = createMission();
    flyUntilOutcome(flight, mission, (f, m) => autopilotInput(f, m));
    return `${mission.outcome}|${mission.score}|${mission.ringsCleared}|${flight.z.toFixed(3)}|${flight.time.toFixed(3)}`;
  };
  check('determinism: stormy sortie repeats exactly', run() === run());
}

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} TEST(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
