import test from 'node:test';
import assert from 'node:assert/strict';
import ferrariConfig from '../cars/ferrari/js/physics-config.js';
import porscheConfig from '../cars/porsche/js/physics-config.js';
import { createSuspensionState, stepSuspension } from '../engine/physics/suspension.js';
import { createVehicleDynamicsState, stepVehicleDynamics } from '../engine/physics/vehicle-dynamics.js';

const DT = 1 / 120;

function makeWheelLayout(config) {
  return [
    { name: 'front-left', front: true, xM: -config.trackWidthFrontM / 2, zM: config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusFrontM },
    { name: 'front-right', front: true, xM: config.trackWidthFrontM / 2, zM: config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusFrontM },
    { name: 'rear-left', front: false, xM: -config.trackWidthRearM / 2, zM: -config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusRearM },
    { name: 'rear-right', front: false, xM: config.trackWidthRearM / 2, zM: -config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusRearM }
  ];
}

function runSuspension(config, inputs = {}, roadHeights = [0, 0, 0, 0], steps = 240) {
  const state = createSuspensionState(4);
  const wheels = makeWheelLayout(config);
  let result;
  for (let i = 0; i < steps; i++) {
    result = stepSuspension(state, wheels.map((wheel, index) => ({
      ...wheel,
      roadHeightM: roadHeights[index]
    })), config, DT, inputs);
  }
  return { state, result, wheels };
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

test('static suspension support balances vehicle weight for both cars', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const { result, state } = runSuspension(config);
    const expected = config.massKg * 9.80665;
    assert.ok(Math.abs(result.normalLoadsN.reduce((sum, load) => sum + load, 0) - expected) < 1e-5);
    assert.ok(state.wheels.every(wheel => wheel.normalLoadN > 1000));
    assert.ok(state.wheels.every(wheel => Math.abs(wheel.compressionM) < 1e-5));
    assert.ok(Math.abs(state.body.pitchRad) < 1e-5);
    assert.ok(Math.abs(state.body.rollRad) < 1e-5);
  }
});

test('acceleration transfers load rearward and braking transfers load forward', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const accel = runSuspension(config, { longitudinalAccelerationMps2: 5.5 });
    const brake = runSuspension(config, { longitudinalAccelerationMps2: -8 });
    const accelFront = average(accel.result.normalLoadsN.slice(0, 2));
    const accelRear = average(accel.result.normalLoadsN.slice(2, 4));
    const brakeFront = average(brake.result.normalLoadsN.slice(0, 2));
    const brakeRear = average(brake.result.normalLoadsN.slice(2, 4));
    assert.ok(accelRear > accelFront, `${config.powertrain.layout} failed rearward load transfer`);
    assert.ok(brakeFront > brakeRear, `${config.powertrain.layout} failed forward load transfer`);
    assert.ok(accel.state.body.pitchRad < 0, 'acceleration should raise the nose');
    assert.ok(brake.state.body.pitchRad > 0, 'braking should lower the nose');
  }
});

test('left and right cornering move normal load to the outside tyres', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const rightTurn = runSuspension(config, { lateralAccelerationMps2: 5 });
    const leftTurn = runSuspension(config, { lateralAccelerationMps2: -5 });
    const leftSide = rightTurn.result.normalLoadsN[0] + rightTurn.result.normalLoadsN[2];
    const rightSide = rightTurn.result.normalLoadsN[1] + rightTurn.result.normalLoadsN[3];
    const leftTurnRightSide = leftTurn.result.normalLoadsN[1] + leftTurn.result.normalLoadsN[3];
    const leftTurnLeftSide = leftTurn.result.normalLoadsN[0] + leftTurn.result.normalLoadsN[2];
    assert.ok(leftSide > rightSide, 'rightward acceleration should load the left tyres');
    assert.ok(leftTurnRightSide > leftTurnLeftSide, 'leftward acceleration should load the right tyres');
    assert.ok(rightTurn.state.body.rollRad > 0);
    assert.ok(leftTurn.state.body.rollRad < 0);
  }
});

test('combined braking and cornering produces bounded, non-negative corner loads', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const { result } = runSuspension(config, {
      longitudinalAccelerationMps2: -7.5,
      lateralAccelerationMps2: 4.5,
      speedMps: 32
    });
    assert.ok(result.normalLoadsN.every(load => Number.isFinite(load) && load >= 0));
    const expected = config.massKg * 9.80665 + result.downforceN;
    const total = result.normalLoadsN.reduce((sum, load) => sum + load, 0);
    assert.ok(Math.abs(total - expected) < 1e-4);
    assert.ok(Math.max(...result.normalLoadsN) > Math.min(...result.normalLoadsN));
  }
});

test('a raised kerb compresses one corner, engages its bump stop and rolls the body', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const { state, result } = runSuspension(config, {}, [0.12, 0, 0, 0], 360);
    const leftFront = state.wheels[0];
    assert.ok(leftFront.compressionM > state.wheels[1].compressionM + 0.04);
    assert.ok(leftFront.bumpStopForceN > 0, 'bump stop did not engage on the kerb impact');
    assert.ok(Math.abs(state.body.rollRad) > 0.005);
    assert.ok(Math.abs(state.body.pitchRad) > 0.005);
    assert.ok(leftFront.compressionM <= config.suspension.frontMaxCompressionM + 1e-9);
    assert.ok(state.wheels.every(wheel => wheel.compressionM >= -0.12));
    assert.ok(result.diagnostics.wheelTravelM.length === 4);
  }
});

test('suspension damping settles after leaving an uneven surface', () => {
  const config = ferrariConfig;
  const state = createSuspensionState(4);
  const wheels = makeWheelLayout(config);
  for (let i = 0; i < 240; i++) {
    stepSuspension(state, wheels.map((wheel, index) => ({ ...wheel, roadHeightM: index === 0 ? 0.10 : 0 })), config, DT);
  }
  const initialEnergy = state.wheels.reduce((sum, wheel) => sum + wheel.compressionM ** 2 + 0.02 * wheel.compressionRateMps ** 2, 0);
  for (let i = 0; i < 480; i++) {
    stepSuspension(state, wheels.map(wheel => ({ ...wheel, roadHeightM: 0 })), config, DT);
  }
  const settledEnergy = state.wheels.reduce((sum, wheel) => sum + wheel.compressionM ** 2 + 0.02 * wheel.compressionRateMps ** 2, 0);
  assert.ok(settledEnergy < initialEnergy * 0.15, `suspension did not settle: ${settledEnergy} vs ${initialEnergy}`);
});

test('dynamic suspension loads are passed directly into tyre grip calculations', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const wheels = makeWheelLayout(config);
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    state.accelerationMps2.z = -8;
    const result = stepVehicleDynamics(state, {
      wheelPositionsM: wheels,
      steeringAngleRad: 0,
      driveForceN: 0,
      brakeForceN: config.massKg * 8,
      brake: 0.7
    }, config, DT);
    const tyreLoads = result.diagnostics.wheelForces.map(wheel => wheel.normalLoadN);
    assert.ok(tyreLoads[0] + tyreLoads[1] > tyreLoads[2] + tyreLoads[3]);
    assert.deepEqual(tyreLoads, result.diagnostics.suspension.normalLoadsN);
    assert.ok(result.diagnostics.wheelForces.every(wheel => wheel.availableGripN > 0));
    assert.ok(state.positionM.y === state.suspensionState.body.heaveM);
  }
});

test('uneven road heights affect the integrated chassis, wheel loads and tyre grip', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const wheels = makeWheelLayout(config);
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    state.velocityMps.z = 18;
    state.speedMps = 18;
    state.initialized = true;
    state.wheels.forEach((wheel, index) => {
      wheel.angularVelocityRadps = 18 / wheels[index].wheelRadiusM;
    });
    let result;
    for (let step = 0; step < 180; step++) {
      result = stepVehicleDynamics(state, {
        wheelPositionsM: wheels.map((wheel, index) => ({
          ...wheel,
          roadHeightM: index === 0 ? 0.10 : 0
        })),
        steeringAngleRad: -0.12,
        driveForceN: 0,
        brakeForceN: config.massKg * 2,
        brake: 0.15
      }, config, DT);
    }
    assert.ok(state.suspensionState.wheels[0].compressionM > state.suspensionState.wheels[1].compressionM + 0.025);
    assert.ok(Math.abs(state.suspensionState.body.rollRad) > 0.002);
    assert.ok(Math.abs(state.suspensionState.body.pitchRad) > 0.001);
    assert.ok(Math.abs(state.positionM.y) > 0.001);
    assert.ok(result.diagnostics.wheelForces.every(wheel => Number.isFinite(wheel.availableGripN)));
  }
});

test('Ferrari road setup and Porsche GT3 setup have distinct suspension calibrations', () => {
  assert.notEqual(ferrariConfig.suspension.frontSpringRateNPerM, porscheConfig.suspension.frontSpringRateNPerM);
  assert.notEqual(ferrariConfig.suspension.frontAntiRollRateNPerM, porscheConfig.suspension.frontAntiRollRateNPerM);
  assert.ok(porscheConfig.suspension.frontMaxCompressionM < ferrariConfig.suspension.frontMaxCompressionM);
  assert.ok(porscheConfig.suspension.frontAntiRollRateNPerM > ferrariConfig.suspension.frontAntiRollRateNPerM);
});
