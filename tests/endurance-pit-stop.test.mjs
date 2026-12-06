import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ferrariPhysicsConfig from '../cars/ferrari/js/physics-config.js';
import porschePhysicsConfig from '../cars/porsche/js/physics-config.js';
import {
  TYRE_COMPOUNDS,
  createEnduranceState,
  resetEnduranceState,
  setEnduranceEnabled,
  getTyreConditionInputs,
  advanceFuelState,
  addFuel,
  getEstimatedFuelRangeKm,
  advanceTyreEndurance,
  replaceTyres,
  evaluateTyreCondition
} from '../engine/physics/endurance.js';
import {
  createPitLaneLayout,
  getPitLanePosition,
  createPitStopState,
  requestPitStop,
  updatePitStopState,
  buildPitLaneLineData
} from '../engine/physics/pit-stop.js';
import { createCollisionDamageState, resolveCollisionEvent } from '../engine/physics/collision-damage.js';
import { createPowertrainState, stepPowertrain } from '../engine/physics/powertrain.js';
import { normaliseTrackGeometry } from '../map/js/navigation/minimap.js';

function makeSquareCircuit(side = 250, roadWidth = 12) {
  const centerline = [
    { x: 0, z: 0 },
    { x: side, z: 0 },
    { x: side, z: side },
    { x: 0, z: side }
  ];
  return normaliseTrackGeometry({
    name: `TEST ${side}M SQUARE`,
    centerline,
    closed: true,
    roadWidth,
    start: { x: 0, z: 0, tx: 1, tz: 0 }
  });
}

test('endurance state is four-wheel, vehicle-specific and disabled by default', () => {
  const ferrari = createEnduranceState(ferrariPhysicsConfig);
  const porsche = createEnduranceState(porschePhysicsConfig);
  assert.equal(ferrari.enabled, false);
  assert.equal(porsche.enabled, false);
  assert.equal(ferrari.tyres.length, 4);
  assert.equal(porsche.tyres.length, 4);
  assert.equal(ferrari.fuel.capacityL, 86);
  assert.equal(porsche.fuel.capacityL, 110);
  assert.notEqual(ferrari.fuel.capacityL, porsche.fuel.capacityL);
  assert.equal(ferrari.tyres.every(tyre => tyre.wearFraction === 0), true);
});

test('reset restores starting fuel, compound, tyre wear, temperature and pressure', () => {
  const state = createEnduranceState(ferrariPhysicsConfig, { enabled: true, startFuelFraction: 0.5, compound: 'soft' });
  state.fuel.remainingL = 2;
  state.tyres.forEach(tyre => { tyre.wearFraction = 0.8; tyre.temperatureC = 145; tyre.pressureKPa = 300; });
  resetEnduranceState(state, ferrariPhysicsConfig, { enabled: true, startFuelFraction: 0.75, compound: 'wet' });
  assert.equal(state.enabled, true);
  assert.equal(state.fuel.remainingL, state.fuel.capacityL * 0.75);
  assert.equal(state.selectedCompound, 'wet');
  assert.ok(state.tyres.every(tyre => tyre.compound === 'wet' && tyre.wearFraction === 0 && tyre.damageFraction === 0));
  assert.ok(state.tyres.every(tyre => tyre.temperatureC === 25 && tyre.pressureKPa === tyre.coldPressureKPa));
});

test('enabling endurance initializes requested starting fuel and selected compound', () => {
  const state = createEnduranceState(ferrariPhysicsConfig);
  setEnduranceEnabled(state, true, ferrariPhysicsConfig, {
    startFuelFraction: 0.5,
    compound: 'hard'
  });
  assert.equal(state.enabled, true);
  assert.equal(state.selectedCompound, 'hard');
  assert.equal(state.fuel.remainingL, 43);
  assert.ok(state.tyres.every(tyre => tyre.compound === 'hard'));
});

test('combustion power, not vehicle speed, drives deterministic fuel consumption', () => {
  const state = createEnduranceState(porschePhysicsConfig, { enabled: true });
  const before = state.fuel.remainingL;
  advanceFuelState(state, 0.1, { combustionPowerW: 180000, engineRunning: true, engineRPM: 5000, speedMps: 30 });
  assert.ok(state.fuel.remainingL < before);
  assert.ok(state.fuel.usedL > 0);
  assert.ok(state.fuel.lastConsumptionLps > 0);
  const afterPower = state.fuel.remainingL;
  advanceFuelState(state, 0.1, { combustionPowerW: 0, engineRunning: false, engineRPM: 0, speedMps: 30 });
  assert.equal(state.fuel.remainingL, afterPower);
});

test('fuel shortage starves combustion powertrain output and prevents refuel overflow', () => {
  const state = createEnduranceState(porschePhysicsConfig, { enabled: true, startFuelFraction: 0 });
  assert.equal(state.fuel.fuelStarved, false);
  advanceFuelState(state, 1 / 120, { combustionPowerW: 100000, engineRunning: true, engineRPM: 5000, speedMps: 20 });
  assert.equal(state.fuel.fuelStarved, true);
  const powertrain = createPowertrainState(porschePhysicsConfig);
  const result = stepPowertrain(powertrain, {
    throttle: 1,
    brake: 0,
    clutchPedal: 0,
    gear: 1,
    engineRunning: true,
    fuelAvailable: false,
    vehicleSpeedMps: 12,
    drivenWheelAngularVelocityRadps: 30,
    wheelRadiusM: 0.35,
    drivenWheelIndices: [2, 3]
  }, porschePhysicsConfig, 1 / 120);
  assert.equal(result.fuelStarved, true);
  assert.equal(result.engineTorqueNm, 0);
  assert.ok(result.driveForceN <= 0, "fuel starvation must remove positive drive torque while preserving engine braking");
  assert.equal(addFuel(state, 1000), state.fuel.capacityL);
  assert.equal(state.fuel.remainingL, state.fuel.capacityL);
});

test('fuel range is unavailable until measured consumption and distance exist', () => {
  const state = createEnduranceState(ferrariPhysicsConfig, { enabled: true });
  assert.equal(getEstimatedFuelRangeKm(state), null);
  advanceFuelState(state, 0.1, { combustionPowerW: 240000, engineRunning: true, engineRPM: 6000, speedMps: 35 });
  for (let index = 0; index < 100; index++) {
    advanceFuelState(state, 0.1, { combustionPowerW: 240000, engineRunning: true, engineRPM: 6000, speedMps: 35 });
  }
  assert.ok(getEstimatedFuelRangeKm(state) > 0);
});

test('all defined tyre compounds provide different dry and wet performance profiles', () => {
  assert.deepEqual(Object.keys(TYRE_COMPOUNDS), ['soft', 'medium', 'hard', 'intermediate', 'wet']);
  const wetDry = evaluateTyreCondition({
    enabled: true, compound: 'wet', temperatureC: 62, pressureKPa: 215,
    targetHotPressureKPa: 215, wearFraction: 0
  }, 0);
  const wetRain = evaluateTyreCondition({
    enabled: true, compound: 'wet', temperatureC: 62, pressureKPa: 215,
    targetHotPressureKPa: 215, wearFraction: 0
  }, 0.9);
  const softDry = evaluateTyreCondition({
    enabled: true, compound: 'soft', temperatureC: 94, pressureKPa: 215,
    targetHotPressureKPa: 215, wearFraction: 0
  }, 0);
  assert.ok(wetRain.gripScale > wetDry.gripScale);
  assert.ok(softDry.gripScale > wetDry.gripScale);
});

test('temperature, pressure and wear all change calculated tyre grip', () => {
  const baseline = {
    enabled: true, compound: 'medium', temperatureC: 88,
    pressureKPa: 226, targetHotPressureKPa: 226, wearFraction: 0
  };
  const baselineGrip = evaluateTyreCondition(baseline, 0.1).gripScale;
  const coldGrip = evaluateTyreCondition({ ...baseline, temperatureC: 25 }, 0.1).gripScale;
  const wornGrip = evaluateTyreCondition({ ...baseline, wearFraction: 0.8 }, 0.1).gripScale;
  const lowPressureGrip = evaluateTyreCondition({ ...baseline, pressureKPa: 145 }, 0.1).gripScale;
  assert.ok(coldGrip < baselineGrip);
  assert.ok(wornGrip < baselineGrip);
  assert.ok(lowPressureGrip < baselineGrip);
});

test('collision tyre damage is passed to the actual per-wheel tyre condition input', async () => {
  const state = createEnduranceState(ferrariPhysicsConfig, { enabled: true });
  const damage = { tyres: [15, 0, 30, 0] };
  const inputs = getTyreConditionInputs(state, damage);
  assert.equal(inputs.length, 4);
  assert.equal(inputs[0].damageFraction, 0.15);
  assert.equal(inputs[2].damageFraction, 0.30);
  const source = await readFile(new URL('../engine/physics/vehicle-dynamics.js', import.meta.url), 'utf8');
  assert.match(source, /tyreCondition:\s*inputs\.tyreConditions\?\.\[index\]/);
  assert.match(source, /inputs\.enduranceEnabled\s*\?\s*1\s*:/);
});

test('locked tyre still accumulates distance wear while sliding over the road', () => {
  const state = createEnduranceState(ferrariPhysicsConfig, { enabled: true, compound: 'soft' });
  const wheels = Array.from({ length: 4 }, () => ({
    angularVelocityRadps: 0,
    groundTravelSpeedMps: 24,
    tyreTemperatureC: 105,
    tyreHeatPowerW: 9000,
    frictionUsage: 0.95
  }));
  advanceTyreEndurance(state, wheels, 1 / 120, ferrariPhysicsConfig);
  assert.ok(state.tyres.every(tyre => tyre.distanceM > 0));
  assert.ok(state.tyres.every(tyre => tyre.wearFraction > 0));
});

test('tyre temperature, pressure and wear advance deterministically from actual wheel heat and speed', () => {
  const stateA = createEnduranceState(porschePhysicsConfig, { enabled: true });
  const stateB = createEnduranceState(porschePhysicsConfig, { enabled: true });
  const wheels = Array.from({ length: 4 }, (_, index) => ({
    angularVelocityRadps: 105 + index * 2,
    tyreTemperatureC: 112 + index,
    tyreHeatPowerW: 18000 + index * 700,
    frictionUsage: 0.88
  }));
  advanceTyreEndurance(stateA, wheels, 0.1, porschePhysicsConfig);
  advanceTyreEndurance(stateB, wheels, 0.1, porschePhysicsConfig);
  assert.deepEqual(stateA.tyres, stateB.tyres);
  assert.ok(stateA.tyres.every(tyre => tyre.wearFraction > 0));
  assert.ok(stateA.tyres.every(tyre => tyre.temperatureC > 100));
  assert.ok(stateA.tyres.every(tyre => tyre.pressureKPa > tyre.coldPressureKPa));
});

test('pit tyre replacement installs selected compound and resets wear and impact tyre damage', () => {
  const endurance = createEnduranceState(ferrariPhysicsConfig, { enabled: true, compound: 'hard' });
  endurance.tyres.forEach(tyre => { tyre.wearFraction = 0.7; tyre.damageFraction = 0.25; });
  const damage = { categories: { tyres: 25, frontBody: 0, rearBody: 0, leftSide: 0, rightSide: 0, suspension: 0, wheelAlignment: 0, engine: 0, steering: 0 }, wheelDamage: { tyres: [25, 25, 25, 25] }, totalDamage: 25 };
  const geometry = makeSquareCircuit();
  const layout = createPitLaneLayout(geometry);
  const pit = createPitStopState(layout);
  const pos = { x: layout.pitBox.x, z: layout.pitBox.z };
  requestPitStop(pit);
  updatePitStopState(pit, layout, geometry, {
    position: pos, speedMps: 0, dtSeconds: 0.1, enduranceState: endurance,
    collisionDamageState: damage, vehicleConfig: ferrariPhysicsConfig,
    serviceOptions: { tyres: true, fuel: false, repairs: false }
  });
  for (let index = 0; index < 36; index++) updatePitStopState(pit, layout, geometry, {
    position: pos, speedMps: 0, dtSeconds: 0.1, enduranceState: endurance,
    collisionDamageState: damage, vehicleConfig: ferrariPhysicsConfig,
    serviceOptions: { tyres: true, fuel: false, repairs: false }
  });
  assert.ok(pit.serviceComplete);
  assert.ok(endurance.tyres.every(tyre => tyre.compound === 'hard' && tyre.wearFraction === 0));
  assert.deepEqual(damage.wheelDamage.tyres, [0, 0, 0, 0]);
  assert.equal(damage.categories.tyres, 0);
});

test('pit lane is derived from current generated route geometry without mutating it', () => {
  const geometry = makeSquareCircuit(250, 12);
  const before = JSON.stringify({ points: geometry.points, cumulative: geometry.cumulative, length: geometry.length });
  const layout = createPitLaneLayout(geometry, { startReferenceS: 0, parallelLengthM: 180, pitSpeedLimitKmh: 60 });
  assert.ok(layout);
  assert.equal(layout.source, 'generated-route-runtime-pit-lane');
  assert.equal(layout.pitSpeedLimitKmh, 60);
  assert.ok(layout.entryS >= 0 && layout.exitS <= geometry.length);
  assert.ok(layout.laneOffsetM < geometry.roadWidth / 2);
  assert.equal(JSON.stringify({ points: geometry.points, cumulative: geometry.cumulative, length: geometry.length }), before);
  assert.ok(buildPitLaneLineData(layout, 0).length >= 2);
});

test('pit entry detection and speed limiter request actual brake demand and cut excess throttle', () => {
  const geometry = makeSquareCircuit();
  const layout = createPitLaneLayout(geometry);
  const pit = createPitStopState(layout);
  const endurance = createEnduranceState(porschePhysicsConfig, { enabled: true });
  const lanePoint = layout.pathPoints[Math.min(2, layout.pathPoints.length - 1)];
  updatePitStopState(pit, layout, geometry, {
    position: { x: lanePoint.x, z: lanePoint.z },
    speedMps: 30,
    dtSeconds: 1 / 120,
    enduranceState: endurance,
    vehicleConfig: porschePhysicsConfig
  });
  assert.equal(pit.inPitLane, true);
  assert.ok(pit.brakeDemand > 0);
  assert.equal(pit.throttleScale, 0);
});

test('pit request, stationary box service, refuelling, tyre change, repairs and timer complete', () => {
  const geometry = makeSquareCircuit();
  const layout = createPitLaneLayout(geometry);
  const pit = createPitStopState(layout);
  const endurance = createEnduranceState(porschePhysicsConfig, { enabled: true, startFuelFraction: 0.8, compound: 'intermediate' });
  endurance.tyres.forEach(tyre => { tyre.wearFraction = 0.2; });
  const damage = createCollisionDamageState();
  damage.categories.engine = 20;
  damage.categories.steering = 10;
  damage.wheelDamage.suspension[0] = 10;
  damage.wheelDamage.alignment[1] = 10;
  damage.totalDamage = 40;
  const position = { x: layout.pitBox.x, z: layout.pitBox.z };
  assert.equal(requestPitStop(pit), true);
  let steps = 0;
  while (!pit.serviceComplete && steps < 500) {
    updatePitStopState(pit, layout, geometry, {
      position,
      speedMps: 0,
      dtSeconds: 0.1,
      enduranceState: endurance,
      collisionDamageState: damage,
      vehicleConfig: porschePhysicsConfig,
      serviceOptions: { tyres: true, fuel: true, repairs: true }
    });
    steps++;
  }
  assert.ok(pit.serviceComplete, pit.serviceStatus);
  assert.ok(pit.serviceElapsedSeconds >= 3.6);
  assert.ok(pit.lastServiceSummary.fuelAddedL > 0);
  assert.ok(pit.lastServiceSummary.tyresChanged);
  assert.ok(pit.lastServiceSummary.repairPoints > 0);
  assert.ok(endurance.fuel.remainingL >= endurance.fuel.capacityL - 0.01);
  assert.equal(endurance.tyres[0].compound, 'intermediate');
  assert.ok(damage.totalDamage < 1);
  const exitPoint = geometry.points[0];
  updatePitStopState(pit, layout, geometry, {
    position: { x: exitPoint.x, z: exitPoint.z }, speedMps: 8, dtSeconds: 0.1,
    enduranceState: endurance, collisionDamageState: damage, vehicleConfig: porschePhysicsConfig
  });
  assert.equal(pit.inPitLane, false);
  assert.equal(pit.phase, 'track');
});

test('short tracks without a safe straight do not get a pit lane', () => {
  const tinyGeometry = makeSquareCircuit(40, 9);
  assert.equal(createPitLaneLayout(tinyGeometry), null);
});

test('endurance settings and compact HUD are separate from the multiplayer race protocol', async () => {
  const [markup, engine, main, multiplayer] = await Promise.all([
    readFile(new URL('../ui/js/markup.js', import.meta.url), 'utf8'),
    readFile(new URL('../engine/game-engine.js', import.meta.url), 'utf8'),
    readFile(new URL('../ui/js/main.js', import.meta.url), 'utf8'),
    readFile(new URL('../engine/multiplayer.js', import.meta.url), 'utf8')
  ]);
  for (const id of ['enduranceEnabled', 'enduranceTyreCompound', 'enduranceStartingFuel', 'pitChangeTyres', 'pitRefuel', 'pitRepair', 'enduranceHUD', 'fuelLevelValue', 'tyreWearValue', 'pitRequestButton']) {
    assert.ok(markup.includes(`id="${id}"`), `missing UI control ${id}`);
  }
  assert.match(engine, /advanceFuelState\(enduranceState/);
  assert.match(engine, /advanceTyreEndurance\(enduranceState/);
  assert.match(engine, /tyreConditions:\s*currentExperience === "open-world"/);
  assert.match(engine, /updatePitStopState\(pitStopState/);
  assert.match(engine, /currentExperience === "open-world" && options\.enabled/);
  assert.match(main, /ferrari-porsche-endurance-settings-v1/);
  assert.match(multiplayer, /class MultiplayerClient/);
  assert.doesNotMatch(multiplayer, /enduranceState|pitStopState|createPitLaneLayout/);
});
