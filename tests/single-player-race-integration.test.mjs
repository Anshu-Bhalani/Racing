import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const markup = readFileSync(new URL('../ui/js/markup.js', import.meta.url), 'utf8');
const engine = readFileSync(new URL('../engine/game-engine.js', import.meta.url), 'utf8');
const generator = readFileSync(new URL('../map/js/generation/random-track-generator.js', import.meta.url), 'utf8');
const multiplayerTracker = readFileSync(new URL('../engine/race-positions.js', import.meta.url), 'utf8');

test('solo setup exposes Free Drive, Practice, Time Trial, Circuit Race and Hot Lap Challenge', () => {
  for (const mode of ['free-drive', 'practice', 'time-trial', 'circuit-race', 'hot-lap-challenge']) {
    assert.match(markup, new RegExp(`value="${mode}"`));
  }
  assert.match(markup, /id="soloRaceLaps"/);
  assert.match(markup, /id="soloTrackSeed"/);
  assert.match(markup, /id="soloGhostEnabled"/);
});

test('solo race HUD includes lap, current, previous, best, sectors, timer status and ghost toggle', () => {
  for (const id of [
    'soloRaceHUD', 'soloRaceLapNumber', 'soloRaceCurrentTime', 'soloRacePreviousTime',
    'soloRaceBestTime', 'soloRaceSectorTimes', 'soloRaceStatus', 'soloGhostToggle',
  ]) assert.match(markup, new RegExp(`id="${id}"`));
  assert.match(markup, /id="soloRaceHUD" hidden/);
});

test('generated map exports the measured painted stripe offset as runtime metadata', () => {
  assert.match(generator, /startLineDistance:\s*Number\(startFinishComponent\?\.root\.userData\.startFinish\?\.startLineDistance\)/);
  assert.match(engine, /startLineOffsetM:\s*Number\(circuitMap\?\.startLineDistance\)/);
});

test('solo countdown drives the local gantry while multiplayer retains its own countdown and progress path', () => {
  assert.match(engine, /circuitMap\?\.setTrafficLightState\?\.\(phase\)/);
  assert.match(engine, /updateSoloRaceCountdown\(time\)/);
  assert.match(engine, /updateMultiplayerCountdown\(time\)/);
  assert.match(engine, /updateLocalRaceProgress\(time\)/);
  assert.match(engine, /updateSoloRaceProgress\(time\)/);
  assert.match(multiplayerTracker, /export function createRaceProgressTracker/);
  assert.match(multiplayerTracker, /export function updateRaceProgressTracker/);
  assert.match(multiplayerTracker, /export function rankRaceParticipants/);
});
