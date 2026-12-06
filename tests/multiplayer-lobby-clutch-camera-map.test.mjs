import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const game = source('../engine/game-engine.js');
const multiplayer = source('../engine/multiplayer.js');
const markup = source('../ui/js/markup.js');
const main = source('../ui/js/main.js');
const map = source('../map/js/navigation/minimap.js');
const drivingCss = source('../ui/css/driving.css');
const readme = source('../README.md');

function section(text, start, end) {
  const from = text.indexOf(start);
  assert.notEqual(from, -1, `Missing source marker: ${start}`);
  const to = text.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `Missing end marker: ${end}`);
  return text.slice(from, to);
}

test('Create/Join room stays in a separate lobby until the host starts the game', () => {
  const setup = section(game, 'async function startMultiplayer(isHost)', 'const urlRoomCode');
  const transition = section(game, 'function enterMultiplayerGrid()', 'async function beginMultiplayerCountdown');
  assert.match(setup, /appShell\.classList\.add\("mp-lobby-active"\)/);
  assert.match(setup, /openMultiplayerPanel\(true\)/);
  assert.match(setup, /mpStartGameButton\.hidden = !isHost/);
  assert.match(setup, /mpReadyButton\.hidden = true/);
  assert.match(setup, /multiplayerGridPrepared = true/);
  assert.doesNotMatch(setup, /appShell\.classList\.add\("mp-grid-active", "mp-grid-prestart"\)/);
  assert.match(transition, /mpClient\.gameStarted/);
  assert.match(transition, /mpClient\.setWorldReady\(true\)/);
  assert.match(transition, /appShell\.classList\.add\("mp-grid-active", "mp-grid-prestart"\)/);
  assert.match(transition, /openMultiplayerPanel\(false\)/);
  assert.match(markup, /id="mpStartGameButton"[^>]*hidden[^>]*>START GAME/);
  assert.match(markup, /id="mpReadyButton"[^>]*hidden/);
});

test('host Start Game is gated on two or more players and every assigned spawn slot', () => {
  const api = section(multiplayer, '  canStartGame() {', '  setReady(ready = true)');
  assert.match(api, /stats\.playerCount >= 2/);
  assert.match(api, /activeUsers\.size === stats\.playerCount/);
  assert.match(api, /new Set\(activeSlots\)\.size === stats\.playerCount/);
  assert.match(api, /this\.sendControlWithRetry\("game-start", message\)/);
  assert.match(api, /this\.callbacks\.onGameStart\?\.\(\{ startAt \}\)/);
  assert.match(multiplayer, /message\.kind === "game-start" && !this\.isHost && context\.userId === this\.hostUserId/);
  assert.match(multiplayer, /!this\.gameStarted \|\| this\.hostDisconnected \|\| this\.sessionStarted \|\| !this\.profileState/);
  assert.match(game, /onGameStart: \(\) => \{ enterMultiplayerGrid\(\); \}/);
  assert.match(game, /mpStartGameButton\?\.addEventListener\("click"/);
});

test('lobby roster and player counter show connected drivers before Ready phase', () => {
  assert.match(game, /mpPlayerCount\.textContent = `\$\{playerCount\} \/ 4`/);
  assert.match(game, /mpClient\.gameStarted \? \(selfProfile\.ready === true \? "READY" : "NOT READY"\) : "CONNECTED"/);
  assert.match(game, /mpClient\.gameStarted \? \(profile\.ready === true \? "READY" : "NOT READY"\) : "CONNECTED"/);
  assert.match(game, /You are connected\. Wait for the host to press Start Game\./);
});

test('mobile pointer controls preserve simultaneous clutch, shifter and accelerator inputs', () => {
  for (const id of ['gearGate', 'clutchPedal', 'accelerator', 'brakePedal']) {
    const handlerStart = game.indexOf(`${id}.addEventListener(`);
    const pointerDown = game.indexOf('pointerdown', handlerStart);
    assert.ok(handlerStart >= 0 && pointerDown > handlerStart && pointerDown - handlerStart < 500,
      `${id} must have a nearby Pointer Events handler`);
  }
  assert.match(game, /gearGate\.setPointerCapture\(e\.pointerId\)/);
  assert.match(game, /clutchPedal\.setPointerCapture\(e\.pointerId\)/);
  assert.match(game, /accelerator\.setPointerCapture\(event\.pointerId\)/);
  assert.match(game, /clutchPointers\.get\(e\.pointerId\)/);
  assert.match(game, /gateDrag\.id === e\.pointerId/);
  assert.match(game, /acceleratorPointers\.add\(event\.pointerId\)/);
  assert.match(game, /function releaseTrackedPointer\(e\)/);
  assert.match(drivingCss, /\.pedal\s*\{[^}]*touch-action: none/);
  assert.match(drivingCss, /#gearGate[^}]*touch-action: none/);
});

test('clutch and neutral are mechanically disconnected while engine revs remain active', () => {
  const drivetrain = section(game, 'function updateDrivetrain(dt) {', 'function updateMotion(dt, multiplayerRemoteStates = []) {');
  assert.match(drivetrain, /clutchPedal: clutchPos \/ 100/);
  assert.match(drivetrain, /gear,/);
  assert.match(drivetrain, /requestedDriveForceN = powertrainResult\.driveForceN/);
  const powertrain = source('../engine/physics/powertrain.js');
  assert.match(powertrain, /const canCouple = gearSelected && clutchEngagement > 1e-4 && !shiftActive/);
  assert.match(powertrain, /gearSelected && clutchEngagement > 1e-4 && !shiftActive && throttle/);
  assert.match(powertrain, /const gearSelected = gear !== 0 && Math\.abs\(ratio\) > 1e-6/);
});

test('manual camera movement reveals reset button; Tab resets and Ctrl+Tab remains Settings', () => {
  assert.match(markup, /id="resetCameraButton"[^>]*hidden[\s\S]*?<kbd>Tab<\/kbd>/);
  assert.match(game, /orbit\.addEventListener\("change", \(\) => \{[\s\S]*?manualOrbitInteraction\) setCameraResetVisible\(true\)/);
  assert.match(game, /resetCameraButton\?\.addEventListener\("click", resetCameraView\)/);
  assert.match(game, /if \(e\.code === "Tab" && !e\.ctrlKey && !e\.altKey && !e\.metaKey && !e\.shiftKey\)[\s\S]*?prevent\(\);[\s\S]*?resetCameraView\(\)/);
  assert.ok(game.indexOf('const prevent = () => {', game.indexOf('window.addEventListener("keydown", (e) =>')) < game.indexOf('if (e.code === "Tab"', game.indexOf('window.addEventListener("keydown", (e) =>')));
  assert.match(main, /event\.code !== 'Tab'/);
  assert.match(main, /setToolsOpen\(true\)/);
  assert.match(readme, /Tab: Reset the camera/);
});

test('expanded full map ignores map-surface taps and only the top-right close control collapses it', () => {
  const mapUi = section(map, 'export function initTrackMap', 'window.addEventListener(MAP_EVENT');
  assert.match(markup, /id="trackMapClose" class="track-map-close"/);
  assert.match(mapUi, /if \(expanded\) \{ clearPress\(\); pointer = null; return; \}/);
  assert.match(mapUi, /const shouldToggle = !expanded && !longPressFired && !moved/);
  assert.match(mapUi, /closeButton\?\.addEventListener\('click'[\s\S]*?setExpanded\(false\)/);
  assert.match(drivingCss, /\.track-map-close\s*\{[^}]*top:[^}]*right:/);
  assert.match(drivingCss, /\.track-map-control\.is-expanded \{ cursor: default; \}/);
});
