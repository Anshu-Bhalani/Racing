import test from 'node:test';
import assert from 'node:assert/strict';
import ferrariConfig from '../cars/ferrari/js/physics-config.js';
import porscheConfig from '../cars/porsche/js/physics-config.js';
import { createVehicleDynamicsState, stepVehicleDynamics } from '../engine/physics/vehicle-dynamics.js';
import { evaluateTyrePhysics } from '../engine/physics/tyre-physics.js';

const DT = 1 / 120;

function makeWheelLayout(config) {
  return [
    { name: 'front-left', front: true, xM: -config.trackWidthFrontM / 2, zM: config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusFrontM },
    { name: 'front-right', front: true, xM: config.trackWidthFrontM / 2, zM: config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusFrontM },
    { name: 'rear-left', front: false, xM: -config.trackWidthRearM / 2, zM: -config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusRearM },
    { name: 'rear-right', front: false, xM: config.trackWidthRearM / 2, zM: -config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusRearM }
  ];
}

function simulate(state, config, wheels, count, inputs) {
  let result;
  for (let index = 0; index < count; index++) {
    result = stepVehicleDynamics(state, { wheelPositionsM: wheels, ...inputs }, config, DT);
  }
  return result;
}

test('each wheel obeys the combined longitudinal/lateral friction ellipse', () => {
  const inputs = [0, 1, 2, 3].map((index) => ({
    front: index < 2,
    normalLoadN: 4200,
    longitudinalSpeedMps: 24,
    lateralSpeedMps: index % 2 ? -8 : 8,
    wheelAngularVelocityRadps: 115,
    wheelRadiusM: 0.35,
    driveTorqueNm: 900,
    brakeTorqueNm: 0,
    dtSeconds: DT
  }));
  const result = evaluateTyrePhysics(inputs, ferrariConfig);
  assert.equal(result.wheelForces.length, 4);
  for (const wheel of result.wheelForces) {
    const ellipseUse = Math.hypot(
      wheel.longitudinalForceN / wheel.maxLongitudinalForceN,
      wheel.lateralForceN / wheel.maxLateralForceN
    );
    assert.ok(ellipseUse <= 1.00001, `friction ellipse use was ${ellipseUse}`);
    assert.ok(Number.isFinite(wheel.longitudinalSlipRatio));
    assert.ok(Number.isFinite(wheel.slipAngleRad));
  }
});

test('Ferrari and Porsche configurations deliver engine torque to the rear axle only', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const wheels = makeWheelLayout(config);
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    simulate(state, config, wheels, 1, { driveForceN: 8000, brakeForceN: 0, brake: 0, steeringAngleRad: 0 });
    assert.equal(state.wheels[0].driveTorqueNm, 0, `${config.powertrain.layout} drove front-left`);
    assert.equal(state.wheels[1].driveTorqueNm, 0, `${config.powertrain.layout} drove front-right`);
    assert.ok(state.wheels[2].driveTorqueNm > 0, `${config.powertrain.layout} did not drive rear-left`);
    assert.ok(state.wheels[3].driveTorqueNm > 0, `${config.powertrain.layout} did not drive rear-right`);
  }
});

test('Porsche RWD applies engine torque only to the rear wheels', () => {
  const wheels = makeWheelLayout(porscheConfig);
  const state = createVehicleDynamicsState({ wheelCount: 4 });
  simulate(state, porscheConfig, wheels, 1, { driveForceN: 8000, brakeForceN: 0, brake: 0, steeringAngleRad: 0 });
  assert.ok(state.wheels[0].driveTorqueNm === 0 && state.wheels[1].driveTorqueNm === 0);
  assert.ok(state.wheels[2].driveTorqueNm > 0 && state.wheels[3].driveTorqueNm > 0);
});

test('acceleration creates forward motion and individual wheel angular velocity', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const wheels = makeWheelLayout(config);
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    simulate(state, config, wheels, 120 * 2, {
      driveForceN: config.massKg * 5.5,
      brakeForceN: 0,
      brake: 0,
      steeringAngleRad: 0
    });
    assert.ok(state.velocityMps.z > 5, `${config.powertrain.layout} did not accelerate`);
    assert.ok(state.wheels.every(wheel => Number.isFinite(wheel.angularVelocityRadps)));
    assert.ok(state.wheels.some(wheel => Math.abs(wheel.angularVelocityRadps) > 1));
  }
});

test('low-grip high-torque launch produces wheelspin without scripted chassis drift', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const lowGripConfig = { ...config, tyres: { ...config.tyres, frictionScale: 0.42 } };
    const wheels = makeWheelLayout(config);
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    const result = simulate(state, lowGripConfig, wheels, 60, {
      driveForceN: config.massKg * 20,
      brakeForceN: 0,
      brake: 0,
      steeringAngleRad: 0
    });
    assert.ok(result.diagnostics.wheelSpinCount > 0, `${config.powertrain.layout} did not report wheelspin`);
    assert.ok(state.wheels.some(wheel => Math.abs(wheel.longitudinalSlipRatio) > 0.5));
    assert.ok(Math.abs(state.velocityMps.x) < 0.5, 'straight launch introduced lateral drift');
  }
});

test('low-grip maximum braking can lock all four wheels on both vehicles', () => {
  for (const baseConfig of [ferrariConfig, porscheConfig]) {
    const lowGripConfig = { ...baseConfig, tyres: { ...baseConfig.tyres, frictionScale: 0.4 } };
    const wheels = makeWheelLayout(lowGripConfig);
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    state.velocityMps.z = 30;
    state.speedMps = 30;
    state.initialized = true;
    state.wheels.forEach((wheel, index) => { wheel.angularVelocityRadps = 30 / wheels[index].wheelRadiusM; });
    const result = simulate(state, lowGripConfig, wheels, 120, {
      driveForceN: 0,
      brakeForceN: lowGripConfig.massKg * 14,
      brake: 1,
      absLevel: 0,
      steeringAngleRad: 0
    });
    assert.ok(result.diagnostics.lockedWheelCount >= 2, `${baseConfig.powertrain.layout} did not lock under low grip`);
    assert.ok(state.wheels.every(wheel => Math.abs(wheel.angularVelocityRadps) < 1.25));
    assert.ok(state.wheels.every(wheel => wheel.longitudinalSlipRatio < -0.5));
  }
});

test('both vehicles develop yaw and lateral tyre forces when cornering', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const wheels = makeWheelLayout(config);
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    const result = simulate(state, config, wheels, 120 * 3, {
      driveForceN: config.massKg * 5.5,
      brakeForceN: 0,
      brake: 0,
      steeringAngleRad: -0.2
    });
    assert.ok(Math.abs(state.headingRad) > 0.3, `${config.powertrain.layout} heading did not change`);
    assert.ok(Math.abs(state.yawRateRadps) > 0.1);
    assert.ok(Math.abs(state.velocityMps.x) > 0.05);
    assert.ok(result.diagnostics.wheelForces.some(wheel => Math.abs(wheel.lateralForceN) > 500));
    assert.ok(new Set(state.wheels.map(wheel => Math.round(wheel.lateralForceN))).size > 1);
  }
});

test('both vehicles recover lateral velocity after steering is released', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const wheels = makeWheelLayout(config);
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    state.velocityMps.x = 8;
    state.velocityMps.z = 22;
    state.yawRateRadps = 0.35;
    state.initialized = true;
    state.wheels.forEach((wheel, index) => { wheel.angularVelocityRadps = 22 / wheels[index].wheelRadiusM; });
    const before = Math.abs(state.velocityMps.x);
    simulate(state, config, wheels, 120 * 2, {
      driveForceN: 0,
      brakeForceN: 0,
      brake: 0,
      steeringAngleRad: 0
    });
    assert.ok(Math.abs(state.velocityMps.x) < before * 0.2, `${config.powertrain.layout} did not recover the slide`);
    assert.ok(Number.isFinite(state.headingRad));
  }
});

test('front grip loss increases understeer and rear grip loss increases oversteer', () => {
  const wheels = makeWheelLayout(ferrariConfig);
  const runCorner = (frontMu, rearMu) => {
    const config = {
      ...ferrariConfig,
      tyres: {
        ...ferrariConfig.tyres,
        front: { ...ferrariConfig.tyres.front, frictionCoefficient: frontMu },
        rear: { ...ferrariConfig.tyres.rear, frictionCoefficient: rearMu }
      }
    };
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    simulate(state, config, wheels, 120 * 3, {
      driveForceN: config.massKg * 4,
      brakeForceN: 0,
      brake: 0,
      steeringAngleRad: -0.18
    });
    return Math.abs(state.yawRateRadps);
  };
  const understeerYaw = runCorner(0.7, 1.8);
  const oversteerYaw = runCorner(1.8, 0.7);
  assert.ok(oversteerYaw > understeerYaw + 0.1, `oversteer=${oversteerYaw}, understeer=${understeerYaw}`);
});

test('stationary steering input does not create an unrealistic spin', () => {
  const wheels = makeWheelLayout(porscheConfig);
  const state = createVehicleDynamicsState({ wheelCount: 4 });
  simulate(state, porscheConfig, wheels, 120, {
    driveForceN: 0,
    brakeForceN: 0,
    brake: 0,
    steeringAngleRad: -0.45
  });
  assert.ok(Math.abs(state.yawRateRadps) < 0.02);
  assert.ok(state.speedMps < 0.1);
});
