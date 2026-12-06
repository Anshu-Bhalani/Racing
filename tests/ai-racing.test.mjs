import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AI_DIFFICULTY,
  createAiRaceField,
  startAiRaceField,
  updateAiRaceField,
  stopAiRaceField,
} from '../engine/ai-racing.js';
import ferrariConfig from '../cars/ferrari/js/physics-config.js';
import porscheConfig from '../cars/porsche/js/physics-config.js';

function makeOval({ radiusX = 160, radiusZ = 115, count = 900, roadWidth = 11 } = {}) {
  const points = [];
  const cumulative = [0];
  for (let index = 0; index <= count; index += 1) {
    const angle = Math.PI * 2 * index / count;
    points.push({ x: radiusX * (1 - Math.cos(angle)), z: radiusZ * Math.sin(angle) });
    if (index) cumulative.push(cumulative[index - 1] + Math.hypot(
      points[index].x - points[index - 1].x,
      points[index].z - points[index - 1].z,
    ));
  }
  return {
    points,
    cumulative,
    length: cumulative.at(-1),
    roadWidth,
    closed: true,
    spawn: { x: 0, z: 0, heading: 0 },
  };
}

function runField(field, geometry, seconds, player = null, rainIntensity = 0) {
  const steps = Math.ceil(seconds * 120);
  for (let index = 0; index < steps; index += 1) {
    updateAiRaceField(field, { geometry, dtSeconds: 1 / 120, player, rainIntensity });
  }
}

test('AI field requires and uses the active generated closed-route geometry', () => {
  const geometry = makeOval();
  const field = createAiRaceField({ geometry, count: 3, vehicleConfig: ferrariConfig, seed: 19 });
  assert.equal(field.opponents.length, 3);
  assert.equal(field.trackLengthM, geometry.length);
  assert.throws(() => createAiRaceField({ geometry: { ...geometry, closed: false }, count: 2, vehicleConfig: ferrariConfig }), /closed generated-circuit/);
  assert.throws(() => createAiRaceField({ geometry, count: 2 }), /vehicle physics configuration/);
});


test('AI starting grid places first-row opponents alongside the player with staggered rear rows', () => {
  const geometry = makeOval();
  const field = createAiRaceField({ geometry, count: 4, vehicleConfig: ferrariConfig, playerStart: geometry.spawn, seed: 33 });
  const [left, right, rearLeft, rearRight] = field.opponents;
  assert.equal(left.routeS, right.routeS);
  assert.ok(left.laneOffsetM < 0 && right.laneOffsetM > 0);
  assert.ok(Math.abs(rearLeft.routeS - left.routeS) > 6);
  assert.ok(Math.abs(rearRight.routeS - right.routeS) > 6);
  assert.ok(Math.abs(left.laneOffsetM) < geometry.roadWidth / 2 - 1.2);
});

test('AI count supports zero through six opponents without creating a field for zero', () => {
  const geometry = makeOval();
  assert.equal(createAiRaceField({ geometry, count: 0, vehicleConfig: ferrariConfig }), null);
  for (const count of [1, 2, 3, 4, 5, 6]) {
    const field = createAiRaceField({ geometry, count, vehicleConfig: ferrariConfig });
    assert.equal(field.opponents.length, count);
  }
});

test('continuous AI mode keeps free-drive opponents circulating beyond the configured lap count', () => {
  const geometry = makeOval({ radiusX: 75, radiusZ: 52, count: 360 });
  const field = createAiRaceField({
    geometry,
    count: 2,
    lapCount: 1,
    continuous: true,
    vehicleConfig: ferrariConfig,
    seed: 23,
  });
  assert.equal(field.continuous, true);
  startAiRaceField(field);
  runField(field, geometry, 55);
  assert.equal(field.phase, 'running');
  assert.ok(field.opponents.every(opponent => opponent.distanceTravelledM > geometry.length));
  assert.ok(field.opponents.every(opponent => opponent.finished === false));
});

test('difficulty changes cornering, reaction and consistency decisions without changing vehicle speed ceiling', () => {
  const geometry = makeOval({ radiusX: 75, radiusZ: 52, count: 720 });
  const make = difficulty => createAiRaceField({ geometry, count: 1, difficulty, vehicleConfig: porscheConfig, seed: 4 });
  const easy = make('easy');
  const pro = make('professional');
  assert.ok(pro.settings.maxLateralG > easy.settings.maxLateralG);
  assert.ok(pro.settings.reactionSeconds < easy.settings.reactionSeconds);
  assert.equal(pro.opponents[0].maxSpeedMps, easy.opponents[0].maxSpeedMps);
  startAiRaceField(easy);
  startAiRaceField(pro);
  runField(easy, geometry, 5);
  runField(pro, geometry, 5);
  assert.ok(pro.opponents[0].controlSpeedTargetMps > easy.opponents[0].controlSpeedTargetMps);
});

test('AI accelerates, brakes for tight corners, selects gears and remains on the generated road', () => {
  const geometry = makeOval({ radiusX: 72, radiusZ: 46, count: 1000 });
  const field = createAiRaceField({ geometry, count: 2, difficulty: 'normal', vehicleConfig: ferrariConfig, seed: 11 });
  startAiRaceField(field);
  runField(field, geometry, 9);
  for (const opponent of field.opponents) {
    assert.ok(opponent.speedMps > 5);
    assert.ok(opponent.gear >= 1 && opponent.gear <= ferrariConfig.powertrain.transmission.gearRatios.length);
    assert.ok(Number.isFinite(opponent.steering));
    assert.ok(Number.isFinite(opponent.x) && Number.isFinite(opponent.z));
    assert.ok(opponent.progressM > 0);
    assert.ok(Math.abs(opponent.laneOffsetM) < geometry.roadWidth / 2);
  }
});

test('AI follows short and long generated circuits without a circuit-specific waypoint list', () => {
  const shortTrack = makeOval({ radiusX: 95, radiusZ: 68, count: 720 });
  const longTrack = makeOval({ radiusX: 3180, radiusZ: 3180, count: 7200, roadWidth: 12 });
  for (const geometry of [shortTrack, longTrack]) {
    const field = createAiRaceField({ geometry, count: 3, vehicleConfig: porscheConfig, seed: 77 });
    startAiRaceField(field);
    runField(field, geometry, 4);
    assert.ok(field.opponents.every(opponent => Number.isFinite(opponent.x) && Number.isFinite(opponent.z) && opponent.progressM > 0));
    assert.equal(field.trackLengthM, geometry.length);
  }
});

test('AI uses actual wet grip to lower safe corner speed', () => {
  const geometry = makeOval({ radiusX: 62, radiusZ: 43, count: 900 });
  const create = () => {
    const field = createAiRaceField({ geometry, count: 1, vehicleConfig: ferrariConfig, seed: 8 });
    startAiRaceField(field);
    return field;
  };
  const dry = create();
  const wet = create();
  runField(dry, geometry, 3, null, 0);
  runField(wet, geometry, 3, null, 1);
  assert.ok(wet.opponents[0].controlSpeedTargetMps < dry.opponents[0].controlSpeedTargetMps);
});

test('AI chooses a passing lane when a slower car occupies its current lane', () => {
  const geometry = makeOval();
  const field = createAiRaceField({ geometry, count: 2, vehicleConfig: ferrariConfig, seed: 2 });
  const [follower, leader] = field.opponents;
  follower.routeS = 100;
  follower.speedMps = 24;
  follower.controlSpeedTargetMps = 30;
  follower.laneOffsetM = 0;
  follower.baseLaneOffsetM = 0;
  follower.targetLaneOffsetM = 0;
  leader.routeS = 110;
  leader.speedMps = 8;
  leader.laneOffsetM = 0;
  field.phase = 'running';
  updateAiRaceField(field, { geometry, dtSeconds: 1 / 120 });
  assert.notEqual(follower.targetLaneOffsetM, follower.baseLaneOffsetM);
});

test('AI follows a slower player with safe spacing instead of trying to drive through it', () => {
  const geometry = makeOval();
  const field = createAiRaceField({ geometry, count: 1, vehicleConfig: ferrariConfig, playerStart: { x: 0, z: 0 }, seed: 3 });
  const opponent = field.opponents[0];
  opponent.routeS = 300;
  opponent.speedMps = 20;
  opponent.controlSpeedTargetMps = 20;
  opponent.laneOffsetM = 0;
  opponent.targetLaneOffsetM = 0;
  const playerRouteDistance = (opponent.routeS + 7) % geometry.length;
  const point = geometry.points[0];
  // Locate a player position on the generated route seven metres ahead.
  const segment = geometry.points.length - 1;
  let target = null;
  for (let index = 0; index < segment; index += 1) {
    if (geometry.cumulative[index] <= playerRouteDistance && geometry.cumulative[index + 1] >= playerRouteDistance) {
      const t = (playerRouteDistance - geometry.cumulative[index]) / (geometry.cumulative[index + 1] - geometry.cumulative[index]);
      target = {
        x: geometry.points[index].x + (geometry.points[index + 1].x - geometry.points[index].x) * t,
        z: geometry.points[index].z + (geometry.points[index + 1].z - geometry.points[index].z) * t,
      };
      break;
    }
  }
  assert.ok(target);
  field.phase = 'running';
  updateAiRaceField(field, { geometry, dtSeconds: 1 / 120, player: { ...target, speedMps: 5, progressM: 0 } });
  assert.ok(opponent.targetSpeedMps < opponent.maxSpeedMps);
  assert.ok(opponent.brake > 0.9, 'AI should brake firmly until the passing lane is physically clear');
  assert.ok(opponent.controlSpeedTargetMps <= 6.5, 'close traffic should trigger an immediate safe-following target');
});

test('AI biases its racing line from the live curvature of left and right generated corners', () => {
  const geometry = makeOval({ radiusX: 75, radiusZ: 52, count: 900 });
  const field = createAiRaceField({ geometry, count: 1, vehicleConfig: ferrariConfig, seed: 13 });
  const opponent = field.opponents[0];
  field.phase = 'running';
  updateAiRaceField(field, { geometry, dtSeconds: 1 / 120 });
  assert.notEqual(opponent.targetLaneOffsetM, opponent.baseLaneOffsetM);
  assert.ok(Math.abs(opponent.targetLaneOffsetM) < geometry.roadWidth / 2 - 1.2);
});

test('AI brakes before a tight corner using generated-route curvature', () => {
  const geometry = makeOval({ radiusX: 72, radiusZ: 46, count: 1000 });
  const field = createAiRaceField({ geometry, count: 1, vehicleConfig: ferrariConfig, seed: 1 });
  const opponent = field.opponents[0];
  opponent.speedMps = 35;
  opponent.controlSpeedTargetMps = 35;
  field.phase = 'running';
  updateAiRaceField(field, { geometry, dtSeconds: 1 / 120 });
  assert.ok(opponent.targetSpeedMps < 35);
  assert.ok(opponent.brake > 0);
});

test('AI defends a predictable line when another opponent approaches from behind', () => {
  const geometry = makeOval();
  const field = createAiRaceField({ geometry, count: 2, vehicleConfig: ferrariConfig, seed: 17 });
  const defender = field.opponents[0];
  const challenger = field.opponents[1];
  defender.routeS = 100;
  challenger.routeS = 90;
  challenger.laneOffsetM = defender.laneOffsetM;
  field.phase = 'running';
  updateAiRaceField(field, { geometry, dtSeconds: 1 / 120 });
  assert.equal(defender.defending, true);
  assert.equal(defender.targetLaneOffsetM, defender.baseLaneOffsetM);
});

test('AI detects off-road state and gradually recovers toward the centreline', () => {
  const geometry = makeOval();
  const field = createAiRaceField({ geometry, count: 1, vehicleConfig: ferrariConfig, seed: 5 });
  const opponent = field.opponents[0];
  opponent.laneOffsetM = geometry.roadWidth;
  opponent.targetLaneOffsetM = geometry.roadWidth;
  const route = geometry.points[0];
  const next = geometry.points[1];
  const dx = next.x - route.x;
  const dz = next.z - route.z;
  const length = Math.hypot(dx, dz) || 1;
  opponent.x = route.x - (dz / length) * geometry.roadWidth;
  opponent.z = route.z + (dx / length) * geometry.roadWidth;
  field.phase = 'running';
  updateAiRaceField(field, { geometry, dtSeconds: 1 / 120 });
  assert.equal(opponent.recovery, true);
  assert.equal(opponent.targetLaneOffsetM, 0);
});

test('AI can finish configured race distance and reports standings', () => {
  const geometry = makeOval({ radiusX: 65, radiusZ: 50, count: 720 });
  const field = createAiRaceField({ geometry, count: 1, vehicleConfig: porscheConfig, seed: 22, lapCount: 1 });
  startAiRaceField(field);
  runField(field, geometry, 90);
  assert.equal(field.opponents[0].finished, true);
  assert.equal(field.opponents[0].status, 'FINISHED');
  assert.ok(field.standings.length === 2);
});

test('mistake and spin-recovery behaviour is seeded and difficulty-dependent', () => {
  const geometry = makeOval();
  const easy = createAiRaceField({ geometry, count: 1, difficulty: 'easy', vehicleConfig: ferrariConfig, seed: 1 });
  const pro = createAiRaceField({ geometry, count: 1, difficulty: 'professional', vehicleConfig: ferrariConfig, seed: 1 });
  assert.ok(easy.settings.spinChance > pro.settings.spinChance);
  assert.equal(easy.opponents[0].randomState, pro.opponents[0].randomState);
  easy.opponents[0].elapsedSeconds = easy.opponents[0].nextMistakeAtSeconds;
  easy.phase = 'running';
  updateAiRaceField(easy, { geometry, dtSeconds: 1 / 120 });
  assert.ok(easy.opponents[0].mistakeTimer > 0);
});

test('AI field stops independently and does not connect to multiplayer race networking', () => {
  const geometry = makeOval();
  const field = createAiRaceField({ geometry, count: 2, vehicleConfig: porscheConfig });
  stopAiRaceField(field);
  assert.equal(field.phase, 'stopped');
  assert.ok(field.opponents.every(opponent => opponent.throttle === 0 && opponent.brake === 1));
  const engine = readFileSync(new URL('../engine/game-engine.js', import.meta.url), 'utf8');
  assert.match(engine, /currentExperience !== "open-world" \|\| !soloAiField/);
  assert.match(engine, /removeSoloAiOpponents\(\)/);
  assert.match(engine, /root\.userData\.isSoloAiOpponent = true/);
  assert.match(engine, /root\.userData\.nonCollidable = true/);
});

test('solo race setup exposes an editable 0–6 AI count in every single-player mode', () => {
  const markup = readFileSync(new URL('../ui/js/markup.js', import.meta.url), 'utf8');
  const engine = readFileSync(new URL('../engine/game-engine.js', import.meta.url), 'utf8');
  for (const id of ['soloAiCount', 'soloAiDifficulty']) assert.match(markup, new RegExp(`id="${id}"`));
  for (const count of [0, 1, 2, 3, 4, 5, 6]) assert.match(markup, new RegExp(`<option value="${count}"`));
  for (const difficulty of Object.keys(AI_DIFFICULTY)) assert.match(markup, new RegExp(`value="${difficulty}"`));
  assert.match(engine, /soloAiCountControl\.disabled = false/);
  assert.match(engine, /const selectedAiCount = clamp\(Math\.round\(Number\(aiCount\) \|\| 0\), 0, 6\)/);
  assert.match(engine, /continuous: mode === "free-drive" \|\| mode === "practice"/);
  assert.match(engine, /if \(mode === "free-drive"\) startAiRaceField\(soloAiField\)/);
  assert.match(engine, /createAiRaceField\(/);
  assert.match(engine, /startAiRaceField\(soloAiField\)/);
  assert.match(engine, /stepSoloAiRacing\(fixedDt\)/);
  assert.match(engine, /front: Boolean\(wheel\.front\)/);
  assert.doesNotMatch(engine, /soloRaceSession\.mode !== "circuit-race"\) return/);
  assert.equal((engine.match(/soloRaceModeControl\?\.addEventListener\("change"/g) || []).length, 1);
});
