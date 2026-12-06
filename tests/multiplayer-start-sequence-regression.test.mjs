import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const game = read('../engine/game-engine.js');
const multiplayer = read('../engine/multiplayer.js');
const modernUi = read('../ui/css/modern-ui.css');
const responsive = read('../ui/css/responsive.css');

function section(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `Missing source marker: ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `Missing end marker: ${end}`);
  return source.slice(from, to);
}

test('multiplayer Ready action remains visible after the engine-running CSS normally hides the engine CTA', () => {
  assert.match(responsive, /\.gear-pod\[data-engine-running="true"\] \.engine-cta\s*\{\s*display:\s*none\s*!important/);
  assert.match(modernUi, /\.app\.mp-grid-prestart \.gear-pod\[data-engine-running="true"\] #startEngineDriveMode\s*\{[^}]*display:\s*flex\s*!important;[^}]*pointer-events:\s*auto\s*!important/s);
  const render = section(game, 'function renderControlUI() {', 'function clutchIsCommanded()');
  assert.match(render, /const canMarkReady = multiplayerGridPreparation && engineRunning && !engineStarting && !engineStalled/);
  assert.match(render, /canMarkReady\s*\?\s*\(mpClient\?\.localReady\s*\?\s*"READY ✓ · CANCEL"\s*:\s*"READY"\)/);
  assert.match(render, /startEngineDriveButton\.hidden = false/);
  assert.match(game, /startEngineDriveButton\.addEventListener\("click", \(\) => \{[\s\S]*?toggleLocalMultiplayerReady\(\)/);
});

test('Ready is accepted only after the engine starts and automatically advances when every active room member is ready', () => {
  const ready = section(game, 'function toggleLocalMultiplayerReady() {', 'function renderControlUI()');
  assert.match(ready, /!engineRunning \|\| engineStarting \|\| engineStalled/);
  assert.match(ready, /mpClient\.setReady\(nextReady\)/);
  const gate = section(multiplayer, '  tryAutoStartRace() {', '  sendWorldConfig(peerId)');
  assert.match(gate, /const activeUserIds = new Set\(\[this\.userId, \.\.\.this\.getConnectedUserIds\(\)\]/);
  assert.match(gate, /Array\.from\(activeUserIds\)\.every\(\(userId\) => profiles\[userId\]\?\.ready === true\)/);
  assert.match(gate, /kind: "race-countdown"/);
  assert.match(gate, /this\.callbacks\.onCountdown\?\.\(\{ laps, durationMs: 3000, startAt, participants \}\)/);
  const peerJoin = section(multiplayer, 'this.room.onPeerJoin(', 'this.room.onPeerLeave(');
  assert.match(peerJoin, /this\.tryAutoStartRace\(\)/);
});

test('the countdown cannot skip green after a long frame or browser resume', () => {
  const countdown = section(game, 'function updateMultiplayerCountdown(now) {', 'function enterMultiplayerGrid()');
  assert.match(countdown, /const desiredPhase = elapsed < 1000 \? "red" : elapsed < 2000 \? "yellow" : "green"/);
  assert.match(countdown, /phaseOrder\[desiredPhase\]/);
  assert.match(countdown, /elapsed >= 3000 && multiplayerCountdownPhase === "green"/);
  assert.match(countdown, /greenVisibleFor >= 700/);
  assert.match(game, /if \(phase === "green"\) \{[\s\S]*?multiplayerRaceStarted = true/);
});

test('red, yellow and green phases each select a distinct camera view and green releases the grid', () => {
  const phases = section(game, 'function setRaceStartPhase(phase) {', 'function updateMultiplayerCountdown');
  const red = section(phases, 'if (phase === "red") {', 'if (phase === "yellow") {');
  const yellow = section(phases, 'if (phase === "yellow") {', 'if (phase === "green") {');
  const green = phases.slice(phases.indexOf('if (phase === "green") {'));
  assert.match(red, /startRaceCameraTransition\(position, target, 440\)/);
  assert.match(yellow, /setCockpit\(true, true\)/);
  assert.match(yellow, /front three-quarter view/);
  assert.match(green, /startRaceCameraTransition\(chasePosition, chaseTarget, 520/);
  assert.match(green, /multiplayerGridLocked = false/);
  assert.match(green, /multiplayerRaceStarted = true/);
});

test('cinematic camera tween follows the car and does not fight OrbitControls during a start shot', () => {
  assert.match(game, /function startRaceCameraTransition\(worldPosition, worldTarget/);
  assert.match(game, /fromPositionOffset: camera\.position\.clone\(\)\.sub\(base\)/);
  assert.match(game, /camera\.position\.copy\(carPos\)\.add\(positionOffset\)/);
  assert.match(game, /updateRaceCameraTransition\(time\)/);
  assert.match(game, /if \(!raceCameraTransition && !\(cockpit && cockpit\.active\)/);
});
