import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ferrariConfig from '../cars/ferrari/js/physics-config.js';
import porscheConfig from '../cars/porsche/js/physics-config.js';
import { createBrakingState, stepBraking } from '../engine/physics/braking.js';
import { applyLimitedSlipDifferential, createDifferentialState } from '../engine/physics/differential.js';
import { createDriverAssistState, stepDriverAssists } from '../engine/physics/driver-assists.js';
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

function brakeRun(config, absLevel, steer = 0) {
  const state = createVehicleDynamicsState({ wheelCount: 4 });
  const wheelPositionsM = makeWheelLayout(config);
  state.velocityMps.z = 30;
  state.speedMps = 30;
  state.initialized = true;
  state.wheels.forEach((wheel, index) => {
    wheel.angularVelocityRadps = 30 / wheelPositionsM[index].wheelRadiusM;
  });
  let absActiveSteps = 0;
  let maxFrictionUsage = 0;
  const lowGripConfig = { ...config, tyres: { ...config.tyres, frictionScale: 0.4 } };
  for (let i = 0; i < 120; i++) {
    const result = stepVehicleDynamics(state, {
      wheelPositionsM,
      brakeForceN: config.massKg * 14,
      brake: 1,
      absLevel,
      tcLevel: 3,
      stabilityControl: false,
      steeringAngleRad: steer
    }, lowGripConfig, DT);
    if (result.diagnostics.absActiveWheelCount > 0) absActiveSteps++;
    maxFrictionUsage = Math.max(maxFrictionUsage, ...state.wheels.map(wheel => wheel.frictionUsage));
  }
  return { state, absActiveSteps, maxFrictionUsage };
}

test('ABS OFF permits wheel lock on low grip while active ABS modulates individual wheel pressure', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const off = brakeRun(config, 0);
    const on = brakeRun(config, 5);
    const offPeakSlip = Math.max(...off.state.wheels.map(wheel => Math.abs(wheel.longitudinalSlipRatio)));
    const onPeakSlip = Math.max(...on.state.wheels.map(wheel => Math.abs(wheel.longitudinalSlipRatio)));
    assert.ok(on.absActiveSteps > 0, `${config.powertrain.layout}: ABS did not activate`);
    assert.ok(on.state.brakingState.absPressureScale.some(scale => scale < 0.95), 'ABS pressure did not modulate');
    assert.ok(onPeakSlip < offPeakSlip, `${config.powertrain.layout}: ABS did not reduce peak braking slip`);
    assert.ok(on.state.velocityMps.z < 30, 'ABS braking did not decelerate the vehicle');
    assert.ok(on.maxFrictionUsage <= 1.001, 'combined tyre force exceeded the friction ellipse');
  }
});

test('braking balance changes front/rear wheel brake torque distribution', () => {
  const wheels = makeWheelLayout(ferrariConfig).map(wheel => ({ ...wheel, longitudinalSpeedMps: 25, wheelAngularVelocityRadps: 25 / wheel.wheelRadiusM }));
  const lowBias = stepBraking(createBrakingState(4), { brake: 1, brakeForceN: 20000, absLevel: 0, brakeBalance: 0.56 }, wheels, ferrariConfig, DT);
  const highBias = stepBraking(createBrakingState(4), { brake: 1, brakeForceN: 20000, absLevel: 0, brakeBalance: 0.72 }, wheels, ferrariConfig, DT);
  const frontSum = result => result.wheelBrakeTorqueNm[0] + result.wheelBrakeTorqueNm[1];
  assert.ok(frontSum(highBias) > frontSum(lowBias));
  assert.ok(highBias.frontBias > lowBias.frontBias);
});

test('brake discs heat under repeated braking and fade reduces delivered torque', () => {
  const state = createBrakingState(4);
  const wheels = makeWheelLayout(ferrariConfig).map(wheel => ({
    ...wheel, longitudinalSpeedMps: 33, wheelAngularVelocityRadps: 95
  }));
  const initial = stepBraking(state, { brake: 1, brakeForceN: ferrariConfig.massKg * 14, absLevel: 0 }, wheels, ferrariConfig, DT);
  for (let i = 0; i < 3000; i++) {
    stepBraking(state, { brake: 1, brakeForceN: ferrariConfig.massKg * 14, absLevel: 0 }, wheels, ferrariConfig, DT);
  }
  assert.ok(state.temperatureC.some(temp => temp > ferrariConfig.braking.fadeStartTemperatureC));
  assert.ok(state.fadeFactor.some(factor => factor < 1));
  assert.ok(state.wheelBrakeTorqueNm.some((torque, index) => torque < initial.wheelBrakeTorqueNm[index]));
});

test('rear limited-slip differential transfers acceleration torque toward the slower wheel', () => {
  const wheels = makeWheelLayout(ferrariConfig);
  const wheelStates = wheels.map((_, index) => ({ angularVelocityRadps: index === 3 ? 80 : 35 }));
  const result = applyLimitedSlipDifferential([0, 0, 500, 500], wheels, wheelStates, ferrariConfig, { throttle: 1, brake: 0 }, createDifferentialState());
  assert.equal(result.state.lockingMode, 'acceleration-lock');
  assert.ok(result.torqueTransferNm > 0);
  assert.ok(result.wheelTorqueNm[2] > result.wheelTorqueNm[3], 'slower rear wheel did not receive more drive torque');
  assert.equal(result.wheelTorqueNm[2] + result.wheelTorqueNm[3], 1000);
});

test('Porsche GT3 R differential has a stronger locking calibration than LaFerrari', () => {
  const wheels = makeWheelLayout(porscheConfig);
  const wheelStates = wheels.map((_, index) => ({ angularVelocityRadps: index === 3 ? 78 : 36 }));
  const ferrariWheels = makeWheelLayout(ferrariConfig);
  const ferrariStates = ferrariWheels.map((_, index) => ({ angularVelocityRadps: index === 3 ? 78 : 36 }));
  const porsche = applyLimitedSlipDifferential([0, 0, 500, 500], wheels, wheelStates, porscheConfig, { throttle: 1 }, createDifferentialState());
  const ferrari = applyLimitedSlipDifferential([0, 0, 500, 500], ferrariWheels, ferrariStates, ferrariConfig, { throttle: 1 }, createDifferentialState());
  assert.ok(porsche.torqueTransferNm > ferrari.torqueTransferNm);
});

test('traction control cuts driven-wheel torque when real tyre slip exceeds its target', () => {
  const wheels = makeWheelLayout(ferrariConfig).map((wheel, index) => ({
    ...wheel,
    longitudinalSpeedMps: 12,
    lateralSpeedMps: 0,
    driveTorqueNm: index >= 2 ? 600 : 0
  }));
  const wheelStates = wheels.map((_, index) => ({ angularVelocityRadps: index === 3 ? 72 : 12 / wheels[index].wheelRadiusM }));
  const state = createDriverAssistState(4);
  const result = stepDriverAssists(state, { tcLevel: 5, stabilityControl: false, speedMps: 12 }, wheels, wheelStates, ferrariConfig, DT);
  assert.equal(result.tcActive, true);
  assert.ok(result.tcMaximumSlip > 0.5);
  assert.ok(result.tcTorqueScale < 1);
  const offState = createDriverAssistState(4);
  const off = stepDriverAssists(offState, { tcLevel: 0, stabilityControl: false, speedMps: 12 }, wheels, wheelStates, ferrariConfig, DT);
  assert.equal(off.tcTorqueScale, 1);
  assert.equal(off.tcActive, false);
});

test('stability control applies an individual corrective wheel brake and torque intervention', () => {
  const wheels = makeWheelLayout(ferrariConfig).map((wheel, index) => ({
    ...wheel,
    wheelAngularVelocityRadps: 20 / wheel.wheelRadiusM,
    longitudinalSpeedMps: 20,
    lateralSpeedMps: 1.5,
    driveTorqueNm: index >= 2 ? 250 : 0
  }));
  const state = createDriverAssistState(4);
  const result = stepDriverAssists(state, {
    tcLevel: 0,
    stabilityControl: true,
    speedMps: 20,
    lateralSpeedMps: 1.5,
    yawRateRadps: 1.8,
    steeringAngleRad: 0
  }, wheels, wheels.map(wheel => ({ angularVelocityRadps: wheel.wheelAngularVelocityRadps })), ferrariConfig, DT);
  assert.equal(result.stabilityActive, true);
  assert.ok(result.stabilityBrakeTorquesNm.some(torque => torque > 0));
  assert.ok(result.stabilityTorqueScale < 1);
});

test('combined braking and cornering remains tyre-force limited with assists enabled', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    const wheels = makeWheelLayout(config);
    state.velocityMps.z = 28;
    state.initialized = true;
    state.wheels.forEach((wheel, index) => { wheel.angularVelocityRadps = 28 / wheels[index].wheelRadiusM; });
    for (let i = 0; i < 180; i++) {
      stepVehicleDynamics(state, {
        wheelPositionsM: wheels,
        brake: 0.65,
        brakeForceN: config.massKg * 14 * 0.65,
        steeringAngleRad: 0.18,
        absLevel: 4,
        tcLevel: 4,
        stabilityControl: true
      }, config, DT);
    }
    assert.ok(state.speedMps < 28, 'vehicle did not slow under combined braking and cornering');
    assert.ok(state.wheels.every(wheel => wheel.frictionUsage <= 1.001));
    assert.ok(state.wheels.some(wheel => Math.abs(wheel.lateralForceN) > 50));
    assert.ok(Number.isFinite(state.yawRateRadps));
  }
});

test('Settings sheet exposes ABS, TC, stability control and brake balance without new key bindings', async () => {
  const markup = await readFile(new URL('../ui/js/markup.js', import.meta.url), 'utf8');
  const main = await readFile(new URL('../ui/js/main.js', import.meta.url), 'utf8');
  const engine = await readFile(new URL('../engine/game-engine.js', import.meta.url), 'utf8');
  assert.match(markup, /id="absLevel"/);
  assert.match(markup, /id="tcLevel"/);
  assert.match(markup, /id="stabilityControl"/);
  assert.match(markup, /id="brakeBalance"/);
  assert.match(main, /ferrari-porsche-driver-assists-v1/);
  assert.match(engine, /readDriverAssistSettings/);
  assert.match(engine, /driveTorqueScaleApplied/);
});

test('traction-control intervention reaches the four-wheel solver and reduces total rear drive torque', () => {
  const run = tcLevel => {
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    const wheels = makeWheelLayout(ferrariConfig);
    state.velocityMps.z = 10;
    state.initialized = true;
    state.wheels.forEach((wheel, index) => {
      wheel.angularVelocityRadps = index === 3 ? 72 : 10 / wheels[index].wheelRadiusM;
    });
    const result = stepVehicleDynamics(state, {
      wheelPositionsM: wheels,
      wheelDriveTorquesNm: [0, 0, 600, 600],
      throttle: 1,
      brake: 0,
      tcLevel,
      absLevel: 3,
      stabilityControl: false
    }, ferrariConfig, DT);
    return {
      totalRearTorque: result.diagnostics.wheelForces[2].driveTorqueNm + result.diagnostics.wheelForces[3].driveTorqueNm,
      tcActive: result.diagnostics.driverAssists.tcActive
    };
  };
  const withTc = run(5);
  const withoutTc = run(0);
  assert.equal(withTc.tcActive, true);
  assert.ok(withTc.totalRearTorque < withoutTc.totalRearTorque);
});

test('stability control assists recovery from an oversteer slide without an artificial speed cut', () => {
  const run = enabled => {
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    const wheels = makeWheelLayout(ferrariConfig);
    state.velocityMps.z = 20;
    state.velocityMps.x = 2;
    state.yawRateRadps = 1.8;
    state.initialized = true;
    state.wheels.forEach((wheel, index) => { wheel.angularVelocityRadps = 20 / wheels[index].wheelRadiusM; });
    let active = false;
    for (let i = 0; i < 30; i++) {
      const result = stepVehicleDynamics(state, {
        wheelPositionsM: wheels,
        steeringAngleRad: 0,
        brake: 0,
        brakeForceN: 0,
        absLevel: 3,
        tcLevel: 3,
        stabilityControl: enabled
      }, ferrariConfig, DT);
      active ||= result.diagnostics.driverAssists.stabilityActive;
    }
    return { lateralSpeed: Math.abs(state.velocityMps.x), yawRate: Math.abs(state.yawRateRadps), speed: state.speedMps, active };
  };
  const without = run(false);
  const withStability = run(true);
  assert.equal(withStability.active, true);
  assert.ok(withStability.lateralSpeed < without.lateralSpeed);
  assert.ok(withStability.yawRate < without.yawRate);
  assert.ok(withStability.speed > 15, 'stability control must not simulate recovery by cutting vehicle speed');
});

test('traction control does not mistake engine braking for driven-wheel spin', () => {
  const wheels = makeWheelLayout(ferrariConfig).map((wheel, index) => ({
    ...wheel,
    longitudinalSpeedMps: 24,
    wheelRadiusM: wheel.wheelRadiusM,
    driveTorqueNm: index >= 2 ? -240 : 0
  }));
  const wheelStates = wheels.map((wheel, index) => ({ angularVelocityRadps: 48 / wheel.wheelRadiusM }));
  const result = stepDriverAssists(createDriverAssistState(4), {
    tcLevel: 5,
    throttle: 0,
    stabilityControl: false,
    speedMps: 24
  }, wheels, wheelStates, ferrariConfig, DT);
  assert.equal(result.tcActive, false);
  assert.equal(result.tcTorqueScale, 1);
});

test('released brakes cool the discs after a hot braking cycle', () => {
  const state = createBrakingState(4);
  state.temperatureC = [420, 420, 380, 380];
  const wheels = makeWheelLayout(ferrariConfig).map(wheel => ({
    ...wheel,
    longitudinalSpeedMps: 35,
    wheelAngularVelocityRadps: 100
  }));
  const before = [...state.temperatureC];
  for (let i = 0; i < 120; i++) {
    stepBraking(state, { brake: 0, brakeForceN: 0, absLevel: 3 }, wheels, ferrariConfig, DT);
  }
  assert.ok(state.temperatureC.every((temperature, index) => temperature < before[index]));
});
