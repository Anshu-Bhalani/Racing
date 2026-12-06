import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areMultiplayerRaceResultsComplete,
  buildMultiplayerRaceResults,
  hasValidRaceFinish,
} from '../engine/multiplayer-race-results.js';
import { createRaceProgressTracker, rankRaceParticipants } from '../engine/race-positions.js';
import { normaliseTrackGeometry } from '../map/js/navigation/minimap.js';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const profiles = {
  host: { name: 'Host', modelId: 'laferrari', color: '#e34b4b', spawnSlot: 0, finished: true, finishTimeMs: 91234 },
  driver2: { name: 'Driver 2', modelId: 'porsche992', color: '#35c9e8', spawnSlot: 1, finished: true, finishTimeMs: 88765 },
  driver3: { name: 'Driver 3', modelId: 'laferrari', color: '#edc84b', spawnSlot: 2, finished: false, finishTimeMs: null },
};

test('race completion waits until every grid participant has finished or disconnected', () => {
  const ids = ['host', 'driver2', 'driver3'];
  assert.equal(areMultiplayerRaceResultsComplete(ids, profiles), false);
  assert.equal(areMultiplayerRaceResultsComplete(ids, profiles, new Set(['driver3'])), true);
  assert.equal(areMultiplayerRaceResultsComplete(ids, { ...profiles, driver3: { ...profiles.driver3, finished: true, finishTimeMs: 101000 } }), true);
  assert.equal(areMultiplayerRaceResultsComplete([], profiles), false);
});

test('finish time must be a finite non-negative value attached to a finished profile', () => {
  assert.equal(hasValidRaceFinish({ finished: true, finishTimeMs: 0 }), true);
  assert.equal(hasValidRaceFinish({ finished: true, finishTimeMs: -1 }), false);
  assert.equal(hasValidRaceFinish({ finished: true, finishTimeMs: Infinity }), false);
  assert.equal(hasValidRaceFinish({ finished: false, finishTimeMs: 5000 }), false);
  assert.equal(hasValidRaceFinish({ finished: true, finishTimeMs: '5000' }), false);
});

test('shared classification sorts finishers by synchronized elapsed time and lists DNFs after them', () => {
  const result = buildMultiplayerRaceResults(
    ['host', 'driver2', 'driver3'],
    profiles,
    new Set(['driver3']),
  );
  assert.deepEqual(result.map((entry) => [entry.id, entry.position, entry.status, entry.finishTimeMs]), [
    ['driver2', 1, 'FINISHED', 88765],
    ['host', 2, 'FINISHED', 91234],
    ['driver3', null, 'DNF', null],
  ]);
  assert.equal(result[0].modelId, 'porsche992');
  assert.equal(result[0].name, 'Driver 2');
});

test('last replicated finish survives a finisher disconnecting before the room classification is displayed', () => {
  const latestSnapshot = new Map([
    ['host', { ...profiles.host }],
    ['driver2', { ...profiles.driver2 }],
    ['driver3', { ...profiles.driver3 }],
  ]);
  const liveProfilesAfterDisconnect = { host: profiles.host, driver3: profiles.driver3 };
  const result = buildMultiplayerRaceResults(
    ['host', 'driver2', 'driver3'],
    liveProfilesAfterDisconnect,
    new Set(['driver2']),
    latestSnapshot,
  );
  assert.equal(result[0].id, 'driver2');
  assert.equal(result[0].status, 'FINISHED');
  assert.equal(result[0].finishTimeMs, 88765);
  assert.equal(result[0].position, 1);
});

test('live multiplayer order switches to immutable finish-time order after a driver finishes', () => {
  const result = rankRaceParticipants([
    { id: 'leader-by-distance', progress: 900, slot: 0, finished: false },
    { id: 'second-finisher', progress: 500, slot: 2, finished: true, finishTimeMs: 95000 },
    { id: 'first-finisher', progress: 300, slot: 1, finished: true, finishTimeMs: 90000 },
  ]);
  assert.deepEqual(result.map((entry) => [entry.id, entry.position]), [
    ['first-finisher', 1],
    ['second-finisher', 2],
    ['leader-by-distance', 3],
  ]);
});

test('multiplayer progress starts relative to the painted start/finish stripe, not the route seam', () => {
  const geometry = normaliseTrackGeometry({
    centerline: [
      { x: 0, z: 0 },
      { x: 100, z: 0 },
      { x: 100, z: 100 },
      { x: 0, z: 100 },
    ],
    closed: true,
    startFinishS: 20,
  });
  assert.ok(geometry);
  assert.equal(geometry.startFinishS, 20);
  const tracker = createRaceProgressTracker(geometry, { x: 10, z: 0 }, 1000);
  assert.ok(tracker);
  assert.ok(tracker.startProgressM < 0);
  assert.ok(Math.abs(tracker.startProgressM + 10) < 0.1);
});

test('multiplayer race engine stores finish times, syncs the official start and waits for all players', () => {
  const game = read('../engine/game-engine.js');
  const multiplayer = read('../engine/multiplayer.js');
  const markup = read('../ui/js/markup.js');
  const style = read('../ui/css/modern-ui.css');
  assert.match(game, /mpClient\?\.setRaceFinished\?\.\(true, finishTimeMs\)/);
  assert.match(game, /multiplayerRaceStartAtPerf = multiplayerCountdownStartedAt \+ 2000/);
  assert.match(game, /getLocalTimeForHostTimestamp\?\.\(hostScheduledStartAt\)/);
  assert.match(game, /rememberMultiplayerRaceProfiles\(profiles\)/);
  assert.match(game, /areMultiplayerRaceResultsComplete\(raceParticipantIds, profiles, departed\)/);
  assert.match(game, /buildMultiplayerRaceResults\(raceParticipantIds, profiles, departed, raceParticipantSnapshots\)/);
  assert.match(game, /mpRaceResultsButton\?\.addEventListener\("click"/);
  assert.match(game, /mpRaceResultsClose\?\.addEventListener\("click"/);
  assert.match(game, /raceParticipantSnapshots\.set\(userId, \{ \.\.\.\(previousSnapshot \|\| \{\}\), \.\.\.profile \}\)/);
  assert.match(multiplayer, /finishTimeMs: null/);
  assert.match(multiplayer, /setRaceFinished\(finished = true, finishTimeMs = null\)/);
  assert.match(multiplayer, /getDepartedUsers\(\)/);
  assert.match(multiplayer, /getLocalTimeForHostTimestamp\(hostTimestamp\)/);
  assert.match(markup, /id="mpRaceResultsOverlay"/);
  assert.match(markup, /id="mpRaceResultsRows"/);
  assert.match(markup, /OFFICIAL CLASSIFICATION/);
  assert.match(style, /\.mp-race-results-overlay\[hidden\]/);
});
