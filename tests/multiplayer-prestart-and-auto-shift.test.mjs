import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const game = source('../engine/game-engine.js');
const markup = source('../ui/js/markup.js');
const styles = source('../ui/css/modern-ui.css');
const keyboard = source('../ui/js/keyboard-bindings.js');
const multiplayer = source('../engine/multiplayer.js');
const readme = source('../README.md');
const ferrariMeta = source('../cars/ferrari/js/config.js');
const porscheMeta = source('../cars/porsche/js/config.js');

function section(text, start, end) {
  const from = text.indexOf(start);
  assert.notEqual(from, -1, `Missing source marker: ${start}`);
  const to = text.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `Missing end marker: ${end}`);
  return text.slice(from, to);
}

test('multiplayer spawn enters the compact grid-preparation control state', () => {
  assert.match(game, /appShell\.classList\.add\("mp-grid-active", "mp-grid-prestart"\)/);
  assert.match(game, /openMultiplayerPanel\(false\)/);
  assert.match(game, /appShell\.classList\.remove\("dock-collapsed", "mp-grid-race-started"\)/);
  assert.match(markup, /id="startEngineDriveMode"/);
  assert.match(markup, /id="clutch"/);
  assert.match(styles, /\.app\.mp-grid-prestart \.hud[\s\S]*?display: none !important/);
  assert.match(styles, /\.app\.mp-grid-prestart \.gear-pod \.gear-box[\s\S]*?display: none !important/);
  assert.match(styles, /\.app\.mp-grid-prestart \.pedals-pod \.brake-column[\s\S]*?display: none !important/);
  assert.match(styles, /\.app\.mp-grid-prestart \.pedals-pod \.accelerator-column[\s\S]*?display: none !important/);
});

test('multiplayer engine action becomes Ready only after a successful engine start', () => {
  assert.match(game, /function isMultiplayerGridPreparation\(\)/);
  assert.match(game, /if \(!engineRunning \|\| engineStarting \|\| engineStalled\)/);
  assert.match(game, /START THE ENGINE BEFORE PRESSING READY/);
  assert.match(game, /const canMarkReady = multiplayerGridPreparation && engineRunning && !engineStarting && !engineStalled/);
  assert.match(game, /canMarkReady\s*\?\s*\(mpClient\?\.localReady \? "READY ✓ · CANCEL" : "READY"\)/);
  assert.match(game, /mpReadyButton\.disabled = Boolean\(mpClient\.sessionStarted\) \|\| !engineRunning \|\| engineStarting \|\| engineStalled/);
  assert.match(game, /startEngineDriveButton\.addEventListener\("click", \(\) => \{[\s\S]*?toggleLocalMultiplayerReady\(\)/);
});

test('full driving controls return only on the synchronized green light', () => {
  const green = section(game, 'if (phase === "green") {', 'function updateMultiplayerCountdown');
  assert.match(green, /appShell\.classList\.remove\("mp-grid-prestart"\)/);
  assert.match(green, /appShell\.classList\.add\("mp-grid-race-started"\)/);
  assert.match(green, /multiplayerRaceStarted = true/);
  assert.match(game, /function updateMultiplayerCountdown\(now\)/);
});

test('automatic gearbox requests move the shifter graphic while keeping drivetrain gear authoritative', () => {
  const gearbox = section(game, 'function updateGearbox(dt) {', 'function requestGear(g) {');
  const request = section(game, 'function requestGear(g) {', 'function updateDrivetrain(dt) {');
  const render = section(game, 'function renderControlUI() {', 'function renderMultiplayerStats');
  assert.match(gearbox, /const automaticVisualShift = autoGear/);
  assert.match(gearbox, /gateStep\(speed \* h, D, pedal\)/);
  assert.match(gearbox, /if \(!automaticVisualShift\) gear = g/);
  assert.match(request, /if \(autoGear\) \{/);
  assert.match(request, /gearOverride = requested === 0[\s\S]*?slotPos\(requested > 0 \? Math\.min\(6, requested\) : requested\)/);
  assert.match(request, /gearOverrideTimer = 1\.6/);
  assert.match(render, /gearKnob\.setAttribute\("transform", `translate\(\$\{knob\.x\.toFixed\(1\)\}/);
  assert.match(render, /knobLabel\.textContent = gl/);
});

test('multiplayer keeps local physics live and remotes network-state driven', () => {
  const motion = section(game, 'function updateMotion(dt, multiplayerRemoteStates = []) {', 'function setRange(r) {');
  const animation = section(game, 'const physicsFrame = physicsClock.advance', 'const renderedPhysics = applyInterpolatedPhysicsState');
  const remoteRead = section(game, 'const multiplayerRemoteStates = mpClient?.room', 'const physicsFrame = physicsClock.advance');
  const publish = section(game, 'if (mpClient?.room) {\n      mpClient.update(', 'applyWheelRotations(');
  assert.match(motion, /stepVehicleDynamics\(/);
  assert.match(animation, /updateMotion\(fixedDt, multiplayerRemoteStates\)/);
  assert.match(remoteRead, /mpClient\.getRemoteStates\(time\)/);
  assert.match(publish, /x: carPos\.x/);
  assert.match(publish, /heading: carHeading/);
  assert.match(publish, /gear,/);
  assert.match(publish, /engineRunning,/);
  assert.match(publish, /damage: vehicleDamage/);
  assert.match(multiplayer, /this\.worldReady && localSnapshot/);
  assert.match(multiplayer, /this\.snapshotQueues/);
});

test('Start Engine keyboard default and all visible instructions consistently use S', () => {
  assert.match(keyboard, /startEngine: 'KeyS'/);
  assert.doesNotMatch(markup, /Press E to start|<kbd>E<\/kbd>\s*start/);
  assert.doesNotMatch(readme, /Press E to start|\bE start\b/);
  assert.match(markup, /Start engine \(S\)/);
  assert.match(readme, /Press S to start in neutral/);
  assert.match(ferrariMeta, /pressing S/);
  assert.match(porscheMeta, /pressing S/);
  assert.doesNotMatch(ferrariMeta, /pressing E|E = start/);
  assert.doesNotMatch(porscheMeta, /pressing E|E = start/);
});
