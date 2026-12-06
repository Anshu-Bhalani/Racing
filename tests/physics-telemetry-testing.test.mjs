import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ferrariConfig from '../cars/ferrari/js/physics-config.js';
import porscheConfig from '../cars/porsche/js/physics-config.js';
import { createVehicleDynamicsState } from '../engine/physics/vehicle-dynamics.js';
import { createPowertrainState } from '../engine/physics/powertrain.js';
import { stepBraking } from '../engine/physics/braking.js';
import { createPhysicsTelemetrySnapshot } from '../engine/physics/telemetry.js';
import { createPhysicsDiagnosticsState, inspectPhysicsFrame } from '../engine/physics/physics-diagnostics.js';
import { PHYSICS_TEST_SCENARIOS, runPhysicsTestScenario, runPhysicsTestComparison, runDryWetComparison } from '../engine/physics/testing.js';

const configs = [
  ['laferrari', ferrariConfig],
  ['porsche992', porscheConfig]
];

test('live telemetry projects solver values and scales pedal percentages correctly', () => {
  const state = createVehicleDynamicsState({ wheelCount: 4 });
  state.speedMps = 30;
  state.accelerationMps2.x = 4.903325;
  state.accelerationMps2.z = -9.80665;
  state.brakingState.frontBias = 0.62;
  state.brakingState.absPressureScale = [1, 0.8, 1, 1];
  state.brakingState.wheelPressurePa = [7_000_000, 5_600_000, 7_000_000, 7_000_000];
  state.wheels.forEach((wheel, index) => {
    wheel.angularVelocityRadps = 32 + index;
    wheel.longitudinalSlipRatio = 0.1 + index * 0.01;
    wheel.slipAngleRad = 0.02;
    wheel.longitudinalForceN = 1000 + index;
    wheel.lateralForceN = -500 - index;
    wheel.normalLoadN = 3500;
    wheel.tyreTemperatureC = 72 + index;
    wheel.brakeTemperatureC = 190 + index;
    wheel.suspensionCompressionM = 0.035;
    wheel.suspensionTravelM = 0.04;
    wheel.brakeFadeFactor = 0.95;
  });
  const powertrain = createPowertrainState(ferrariConfig);
  powertrain.engineRPM = 7200;
  powertrain.engineTorqueNm = 610;
  powertrain.motorTorqueNm = 90;
  powertrain.batterySoc = 0.73;
  const wheelLayout = [
    { name: 'FL', front: true, xM: -0.82, yM: -0.2, zM: 1.25, wheelRadiusM: 0.34 },
    { name: 'FR', front: true, xM: 0.82, yM: -0.2, zM: 1.25, wheelRadiusM: 0.34 },
    { name: 'RL', front: false, xM: -0.79, yM: -0.2, zM: -1.3, wheelRadiusM: 0.35 },
    { name: 'RR', front: false, xM: 0.79, yM: -0.2, zM: -1.3, wheelRadiusM: 0.35 }
  ];
  const snapshot = createPhysicsTelemetrySnapshot({
    state,
    powertrainState: powertrain,
    vehicleConfig: ferrariConfig,
    modelId: 'laferrari',
    gear: 4,
    controls: { throttle: 70, brake: 50, clutch: 15, steeringAngleDeg: 8, wheelLayout },
    damage: { engine: 12, tyres: 8 },
    vehicleDamage: 10,
    elapsedSeconds: 6.2,
    stepCostMs: 2.5
  });
  assert.equal(snapshot.speedKmh, 108);
  assert.equal(snapshot.throttlePct, 70);
  assert.equal(snapshot.brakePct, 50);
  assert.equal(snapshot.clutchPositionPct, 15);
  assert.equal(snapshot.engineRPM, 7200);
  assert.equal(snapshot.engineTorqueNm, 610);
  assert.equal(snapshot.batteryChargePct, 73);
  assert.equal(snapshot.longitudinalG, -1);
  assert.equal(snapshot.lateralG, 0.5);
  assert.equal(snapshot.damageCategories.engine, 12);
  assert.equal(snapshot.wheels.length, 4);
  assert.equal(snapshot.wheels[0].name, 'FL');
  assert.equal(snapshot.wheels[0].tyreTemperatureC, 72);
  assert.equal(snapshot.wheels[0].brakeTemperatureC, 190);
  assert.equal(snapshot.wheelPositionsM[2].zM, -1.3);
  const expectedFrontPressure = 70;
  assert.ok(Math.abs(snapshot.wheels[0].brakePressureBar - expectedFrontPressure) < 1e-9);
  assert.equal(snapshot.wheels[1].brakePressureBar, 56);
});

test('braking solver records per-wheel hydraulic pressure after ABS modulation', () => {
  const state = createVehicleDynamicsState({ wheelCount: 4 });
  const wheels = [true, true, false, false].map((front, index) => ({
    front,
    wheelRadiusM: 0.34,
    longitudinalSpeedMps: 20,
    wheelAngularVelocityRadps: index === 1 ? 20 / 0.34 * 0.7 : 20 / 0.34
  }));
  const result = stepBraking(state.brakingState, {
    brake: 0.5,
    brakeForceN: ferrariConfig.massKg * ferrariConfig.braking.maximumDecelerationMps2 * 0.5,
    absLevel: 3
  }, wheels, ferrariConfig, 1 / 120);
  assert.equal(result.wheelPressurePa.length, 4);
  assert.equal(result.wheelPressurePa[0], ferrariConfig.braking.maximumHydraulicPressurePa * 0.5);
  assert.ok(result.wheelPressurePa[1] <= result.wheelPressurePa[0]);
  assert.equal(state.brakingState.wheelPressurePa[0], result.wheelPressurePa[0]);
});

test('developer diagnostics identify non-finite values, unsafe ranges and 120 Hz overruns', () => {
  const diagnostics = createPhysicsDiagnosticsState();
  const state = createVehicleDynamicsState({ wheelCount: 4 });
  state.velocityMps.x = Number.NaN;
  state.velocityMps.z = 170;
  state.speedMps = 170;
  state.yawRateRadps = 9;
  state.wheels[2].longitudinalSlipRatio = 4.9;
  const result = inspectPhysicsFrame(diagnostics, {
    state,
    powertrainState: createPowertrainState(porscheConfig),
    dtSeconds: 1 / 30,
    stepCostMs: 12
  });
  assert.equal(result.status, 'invalid');
  assert.ok(result.invalidValues.includes('velocityMps.x'));
  assert.ok(result.warnings.includes('vehicle-speed-over-155-mps'));
  assert.ok(result.warnings.includes('yaw-rate-over-8-radps'));
  assert.ok(result.warnings.includes('wheel-2-extreme-longitudinal-slip'));
  assert.ok(result.warnings.includes('physics-step-exceeds-120-hz-budget'));
  assert.equal(result.counters.performanceOverruns, 1);
});

test('the testing runner exposes the eight requested deterministic scenarios', () => {
  assert.deepEqual(PHYSICS_TEST_SCENARIOS.map(item => item.id), [
    'accel-0-100', 'brake-100-0', 'brake-200-0', 'constant-radius', 'slalom', 'wheel-spin', 'suspension-kerb', 'dry-wet'
  ]);
});

for (const [modelId, config] of configs) {
  test(`${modelId} 0–100 scenario measures acceleration from the real powertrain and tyre solver`, () => {
    const result = runPhysicsTestScenario({ scenarioId: 'accel-0-100', modelId, vehicleConfig: config });
    assert.ok(Number.isFinite(result.accelerationTimeSeconds));
    assert.ok(result.accelerationTimeSeconds > 0 && result.accelerationTimeSeconds < 25);
    assert.ok(result.maximumLongitudinalG > 0.1);
    assert.ok(result.steps > 100);
    assert.ok(Number.isFinite(result.finalEngineRPM));
    assert.ok(result.gearShiftHistory.length <= 2, '0–100 run must not cascade through multiple gears while the clutch is open');
    for (let index = 0; index < result.gearShiftHistory.length; index++) {
      const shift = result.gearShiftHistory[index];
      assert.equal(shift.toGear, shift.fromGear + 1);
      if (index > 0) assert.ok(shift.atSeconds - result.gearShiftHistory[index - 1].atSeconds >= 0.18);
    }
  });

  test(`${modelId} 100–0 and 200–0 scenarios record stopping distance and deceleration`, () => {
    const normal = runPhysicsTestScenario({ scenarioId: 'brake-100-0', modelId, vehicleConfig: config });
    const high = runPhysicsTestScenario({ scenarioId: 'brake-200-0', modelId, vehicleConfig: config });
    assert.ok(normal.brakingDistanceM > 0);
    assert.ok(high.brakingDistanceM > normal.brakingDistanceM);
    assert.ok(normal.maximumLongitudinalG > 0.5);
    assert.ok(high.maximumSpeedKmh >= 200);
  });

  test(`${modelId} cornering and slalom scenarios measure lateral G and tyre slip`, () => {
    const corner = runPhysicsTestScenario({ scenarioId: 'constant-radius', modelId, vehicleConfig: config });
    const slalom = runPhysicsTestScenario({ scenarioId: 'slalom', modelId, vehicleConfig: config });
    assert.ok(corner.maximumLateralG > 0.3);
    assert.ok(slalom.maximumLateralG > 0.3);
    assert.ok(corner.maximumSlipAngleDeg > 0);
    assert.ok(slalom.maximumTyreSlip >= 0);
  });

  test(`${modelId} wheel-spin and kerb scenarios measure slip and suspension travel`, () => {
    const spin = runPhysicsTestScenario({ scenarioId: 'wheel-spin', modelId, vehicleConfig: config });
    const kerb = runPhysicsTestScenario({ scenarioId: 'suspension-kerb', modelId, vehicleConfig: config });
    assert.ok(spin.maximumTyreSlip > 0.2);
    assert.ok(Math.max(...spin.state.wheels.map(wheel => wheel.tyreTemperatureC)) > 25);
    assert.ok(kerb.maximumSuspensionTravelMm > 10);
  });

  test(`${modelId} wet asphalt produces a longer 100–0 stop than dry asphalt`, () => {
    const [dry, wet] = runDryWetComparison({ modelId, vehicleConfig: config });
    assert.equal(dry.surfaceCondition, 'dry-asphalt');
    assert.equal(wet.surfaceCondition, 'wet-asphalt');
    assert.ok(wet.brakingDistanceM > dry.brakingDistanceM);
  });
}

test('testing scenarios use loaded four-wheel rig geometry when supplied', () => {
  const wheelPositionsM = [
    { name: 'FL', front: true, xM: -0.80, zM: 1.28, wheelRadiusM: 0.335 },
    { name: 'FR', front: true, xM: 0.80, zM: 1.28, wheelRadiusM: 0.335 },
    { name: 'RL', front: false, xM: -0.78, zM: -1.27, wheelRadiusM: 0.345 },
    { name: 'RR', front: false, xM: 0.78, zM: -1.27, wheelRadiusM: 0.345 }
  ];
  const result = runPhysicsTestScenario({ scenarioId: 'brake-100-0', modelId: 'laferrari', vehicleConfig: ferrariConfig, wheelPositionsM });
  assert.equal(result.wheelLayoutSource, 'loaded-model-wheel-rigs');
  assert.ok(Math.abs(result.wheelbaseUsedM - 2.55) < 1e-9);
});

test('Ferrari/Porsche comparison produces two isolated model results', () => {
  const results = runPhysicsTestComparison({ scenarioId: 'constant-radius', ferrariConfig, porscheConfig });
  assert.equal(results.length, 2);
  assert.deepEqual(results.map(result => result.modelId), ['laferrari', 'porsche992']);
  assert.notEqual(results[0].maximumLateralG, results[1].maximumLateralG);
});

test('Physics Testing remains a separate local-only overlay and blocks multiplayer runs', async () => {
  const [markup, main, gameEngine, runner] = await Promise.all([
    readFile(new URL('../ui/js/markup.js', import.meta.url), 'utf8'),
    readFile(new URL('../ui/js/main.js', import.meta.url), 'utf8'),
    readFile(new URL('../engine/game-engine.js', import.meta.url), 'utf8'),
    readFile(new URL('../engine/physics/testing.js', import.meta.url), 'utf8')
  ]);
  assert.match(markup, /id="physicsTestingOverlay"/);
  assert.match(markup, /id="openPhysicsTesting"/);
  assert.match(markup, /id="physicsTestHistory"/);
  assert.match(main, /app\.dataset\.mode === 'multiplayer'/);
  assert.match(main, /localStorage\.setItem\(physicsResultsStorageKey/);
  assert.match(main, /simulator:physics-telemetry/);
  assert.match(main, /physicsDevEnabled/);
  assert.match(gameEngine, /new CustomEvent\(\"simulator:physics-telemetry\"/);
  assert.doesNotMatch(runner, /multiplayer\.js|network\.js/);
});
