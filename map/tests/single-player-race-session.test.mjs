import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSoloRaceSession,
  startSoloRaceSession,
  updateSoloRaceSession,
  interpolateGhostPose,
  createSoloRaceRecordKey,
  createSoloGhostKey,
  abandonSoloRaceSession,
} from '../engine/race-session.js';

function makeCircuit(radius = 180, count = 720) {
  const points = [];
  const cumulative = [0];
  for (let i = 0; i <= count; i += 1) {
    const angle = Math.PI * 2 * i / count;
    const point = { x: radius * (1 - Math.cos(angle)), z: radius * Math.sin(angle) };
    points.push(point);
    if (i) cumulative.push(cumulative[i - 1] + Math.hypot(point.x - points[i - 1].x, point.z - points[i - 1].z));
  }
  const length = cumulative.at(-1);
  return {
    points,
    cumulative,
    length,
    roadWidth: 10,
    closed: true,
    start: { x: 0, z: 0, tx: 0, tz: 1 },
    spawn: { x: 0, z: -3.2 },
  };
}

function pointOnCircuit(radius, angle) {
  const x = radius * (1 - Math.cos(angle));
  const z = radius * Math.sin(angle);
  const tx = Math.sin(angle);
  const tz = Math.cos(angle);
  return { x, z, velocityX: tx * 25, velocityZ: tz * 25, speedMps: 25, heading: Math.atan2(tx, tz) };
}

function driveOneLap(session, geometry, startAt = 0, nowStart = 0, radius = 180) {
  let now = nowStart;
  const angleStep = Math.PI * 2 / 360;
  // Cross the start line from the grid position before entering the route.
  now += 200;
  updateSoloRaceSession(session, geometry, { ...pointOnCircuit(radius, 0.01), y: 0 }, now);
  for (let i = 1; i <= 360; i += 1) {
    now += 200;
    const angle = angleStep * i;
    updateSoloRaceSession(session, geometry, { ...pointOnCircuit(radius, angle), y: 0 }, now);
  }
  return now;
}

test('solo race session starts on green and times a valid lap from the route start line', () => {
  const geometry = makeCircuit();
  const session = createSoloRaceSession({ mode: 'time-trial', lapCount: 2, geometry, startPosition: geometry.spawn });
  assert.equal(session.phase, 'ready');
  startSoloRaceSession(session, 1000);
  assert.equal(session.phase, 'running');
  const events = [];
  let now = 1000;
  now += 200;
  events.push(...updateSoloRaceSession(session, geometry, { ...pointOnCircuit(180, 0.01), y: 0 }, now));
  assert.equal(events[0]?.type, 'lap-start');
  for (let i = 1; i <= 360; i += 1) {
    now += 200;
    events.push(...updateSoloRaceSession(session, geometry, { ...pointOnCircuit(180, Math.PI * 2 * i / 360), y: 0 }, now));
  }
  const finish = events.find(event => event.type === 'lap-complete');
  assert.ok(finish, 'a finish-line crossing should complete the lap');
  assert.equal(finish.lap.valid, true, JSON.stringify(finish.lap.invalidReasons));
  assert.equal(finish.lap.sectorTimesMs.length, 3);
  assert.ok(finish.lap.durationMs > 1000);
  assert.equal(session.bestLapMs, finish.lap.durationMs);
});

test('solo timing plane is offset to the painted start stripe without changing multiplayer route geometry', () => {
  const geometry = makeCircuit();
  const originalStart = { ...geometry.start };
  const offset = 5.5;
  const session = createSoloRaceSession({
    mode: 'time-trial',
    geometry,
    startPosition: geometry.spawn,
    startLineOffsetM: offset,
  });
  const distanceFromSeam = Math.hypot(session.startLine.x - geometry.start.x, session.startLine.z - geometry.start.z);
  assert.ok(Math.abs(distanceFromSeam - offset) < 0.02, `expected ${offset} m stripe offset, got ${distanceFromSeam}`);
  assert.deepEqual(geometry.start, originalStart, 'the shared route start used by multiplayer must remain unchanged');
  assert.ok(Math.abs(Math.hypot(session.startLine.tx, session.startLine.tz) - 1) < 1e-9);
});

test('off-road excursion invalidates the current lap and prevents a record', () => {
  const geometry = makeCircuit();
  const session = createSoloRaceSession({ mode: 'practice', geometry, startPosition: geometry.spawn });
  startSoloRaceSession(session, 0);
  updateSoloRaceSession(session, geometry, { ...pointOnCircuit(180, 0.01) }, 200);
  const offRoad = pointOnCircuit(180, 0.08);
  offRoad.x += 7;
  updateSoloRaceSession(session, geometry, offRoad, 400);
  assert.equal(session.lapValid, false);
  assert.ok(session.lapInvalidReasons.includes('left-road'));
});

test('wrong-way velocity is detected against the generated route tangent', () => {
  const geometry = makeCircuit();
  const session = createSoloRaceSession({ mode: 'practice', geometry, startPosition: geometry.spawn });
  startSoloRaceSession(session, 0);
  updateSoloRaceSession(session, geometry, { ...pointOnCircuit(180, 0.01) }, 200);
  const reverse = pointOnCircuit(180, 0.03);
  reverse.velocityX *= -1;
  reverse.velocityZ *= -1;
  updateSoloRaceSession(session, geometry, reverse, 400);
  assert.ok(session.lapInvalidReasons.includes('wrong-way'));
});

test('implausible position jump invalidates a lap as a shortcut or missed checkpoint', () => {
  const geometry = makeCircuit();
  const session = createSoloRaceSession({ mode: 'practice', geometry, startPosition: geometry.spawn });
  startSoloRaceSession(session, 0);
  updateSoloRaceSession(session, geometry, { ...pointOnCircuit(180, 0.01) }, 200);
  updateSoloRaceSession(session, geometry, { ...pointOnCircuit(180, 0.8) }, 400);
  assert.ok(session.lapInvalidReasons.includes('invalid-shortcut') || session.lapInvalidReasons.includes('missed-checkpoint'));
});

test('circuit race finishes after the configured number of completed laps', () => {
  const geometry = makeCircuit();
  const session = createSoloRaceSession({ mode: 'circuit-race', lapCount: 1, geometry, startPosition: geometry.spawn });
  startSoloRaceSession(session, 0);
  let now = driveOneLap(session, geometry, 0, 0);
  assert.equal(session.phase, 'finished');
  assert.equal(session.completedLaps, 1);
  assert.ok(session.finishedAtMs <= now);
});

test('hot lap challenge is constrained to one lap and practice remains active', () => {
  const geometry = makeCircuit();
  const hotLap = createSoloRaceSession({ mode: 'hot-lap-challenge', lapCount: 9, geometry, startPosition: geometry.spawn });
  assert.equal(hotLap.lapCount, 1);
  startSoloRaceSession(hotLap, 0);
  driveOneLap(hotLap, geometry);
  assert.equal(hotLap.phase, 'finished');
  const practice = createSoloRaceSession({ mode: 'practice', lapCount: 1, geometry, startPosition: geometry.spawn });
  startSoloRaceSession(practice, 0);
  driveOneLap(practice, geometry);
  assert.equal(practice.phase, 'running');
});

test('free drive has no lap timer or required racing geometry', () => {
  const session = createSoloRaceSession({ mode: 'free-drive' });
  assert.equal(session.phase, 'free-drive');
  assert.deepEqual(updateSoloRaceSession(session, null, { x: 0, z: 0 }, 1000), []);
});

test('ghost interpolation preserves position, speed and shortest-path heading', () => {
  const samples = [
    { t: 0, x: 0, y: 0, z: 0, heading: Math.PI - 0.1, speedMps: 10 },
    { t: 100, x: 10, y: 1, z: 20, heading: -Math.PI + 0.1, speedMps: 20 },
  ];
  const pose = interpolateGhostPose(samples, 50);
  assert.equal(pose.x, 5);
  assert.equal(pose.z, 10);
  assert.equal(pose.speedMps, 15);
  assert.ok(Math.abs(Math.abs(pose.heading) - Math.PI) < 0.01);
  assert.equal(interpolateGhostPose(samples, 200), null);
});

test('records and ghost storage keys are isolated by vehicle and circuit', () => {
  assert.notEqual(createSoloRaceRecordKey('laferrari', 'circuit-a'), createSoloRaceRecordKey('porsche992', 'circuit-a'));
  assert.notEqual(createSoloRaceRecordKey('laferrari', 'circuit-a'), createSoloRaceRecordKey('laferrari', 'circuit-b'));
  assert.notEqual(createSoloGhostKey('laferrari', 'circuit-a'), createSoloGhostKey('porsche992', 'circuit-a'));
});

test('abandoning a session discards a partial ghost lap', () => {
  const geometry = makeCircuit();
  const session = createSoloRaceSession({ mode: 'practice', geometry, startPosition: geometry.spawn });
  startSoloRaceSession(session, 0);
  updateSoloRaceSession(session, geometry, { ...pointOnCircuit(180, 0.01) }, 200);
  abandonSoloRaceSession(session, 500);
  assert.equal(session.phase, 'abandoned');
  assert.equal(session.currentLapSamples.length, 0);
});
