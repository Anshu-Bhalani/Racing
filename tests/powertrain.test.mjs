import test from 'node:test';
import assert from 'node:assert/strict';
import ferrariConfig from '../cars/ferrari/js/physics-config.js';
import porscheConfig from '../cars/porsche/js/physics-config.js';
import { DEFAULT_KEYBOARD_BINDINGS } from '../ui/js/keyboard-bindings.js';
import {
  createPowertrainState,
  getEngineRPMFromWheelSpeed,
  getGearRatio,
  getGearSpeedAtRPM,
  requestTransmissionShift,
  sampleEngineTorque,
  stepPowertrain
} from '../engine/physics/powertrain.js';

const DT = 1 / 120;

function inputs(overrides = {}) {
  return {
    throttle: 0.65,
    brake: 0,
    brakeForceN: 0,
    clutchPedal: 0,
    gear: 1,
    engineRunning: true,
    transmissionMode: 'training',
    vehicleSpeedMps: 0,
    drivenWheelAngularVelocityRadps: 0,
    wheelRadiusM: 0.35,
    drivenWheelIndices: [2, 3],
    ...overrides
  };
}

test('engine torque is interpolated from each vehicle-specific RPM curve', () => {
  const ferrariMid = sampleEngineTorque(ferrariConfig.powertrain.engine.torqueCurve, 6750);
  const porscheMid = sampleEngineTorque(porscheConfig.powertrain.engine.torqueCurve, 6500);
  assert.equal(ferrariMid, 700);
  assert.equal(porscheMid, 475);
  assert.notEqual(ferrariMid, porscheMid);
});

test('gear ratios create different RPM-to-road-speed relationships by gear', () => {
  const firstGearSpeed = getGearSpeedAtRPM(porscheConfig, 1, 0.35, 9000);
  const sixthGearSpeed = getGearSpeedAtRPM(porscheConfig, 6, 0.35, 9000);
  assert.ok(sixthGearSpeed > firstGearSpeed * 2);
  const roadSpeed = 30;
  const rpm = getEngineRPMFromWheelSpeed(porscheConfig, 4, 0.35, roadSpeed);
  const recoveredSpeed = getGearSpeedAtRPM(porscheConfig, 4, 0.35, rpm);
  assert.ok(Math.abs(recoveredSpeed - roadSpeed) < 1e-9);
  assert.ok(getGearRatio(ferrariConfig, 7) > 0);
  assert.equal(getGearRatio(porscheConfig, 7), 0);
});

test('clutch pedal disconnects the engine and releasing it transmits wheel torque', () => {
  const disconnected = createPowertrainState(porscheConfig);
  const noClutch = stepPowertrain(disconnected, inputs({ clutchPedal: 1, throttle: 0.8 }), porscheConfig, DT);
  assert.equal(noClutch.wheelTorqueNm[2] + noClutch.wheelTorqueNm[3], 0);

  const engaged = createPowertrainState(porscheConfig);
  const withClutch = stepPowertrain(engaged, inputs({ clutchPedal: 0, throttle: 0.8 }), porscheConfig, DT);
  assert.ok(withClutch.wheelTorqueNm[2] > 0);
  assert.ok(withClutch.wheelTorqueNm[3] > 0);
  assert.equal(withClutch.wheelTorqueNm[0], 0);
  assert.equal(withClutch.wheelTorqueNm[1], 0);
  assert.ok(withClutch.clutchSlipRadps > 0);
});

test('holding the clutch lets both engines free-rev without any combustion or hybrid wheel torque', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const state = createPowertrainState(config);
    const initialRPM = state.engineRPM;
    const initialBatteryEnergy = state.batteryEnergyJ;
    let result;
    for (let index = 0; index < 120; index += 1) {
      result = stepPowertrain(state, inputs({
        throttle: 0.85,
        gear: 1,
        clutchPedal: 1,
        drivenWheelAngularVelocityRadps: 0
      }), config, DT);
    }
    assert.ok(result.engineRPM > initialRPM + 1500, 'engine should rev freely with the clutch pressed');
    assert.equal(result.driveForceN, 0);
    assert.deepEqual(result.wheelTorqueNm, [0, 0, 0, 0]);
    assert.equal(result.motorTorqueNm, 0);
    assert.equal(state.batteryEnergyJ, initialBatteryEnergy, 'disconnected hybrid motor must not consume battery energy');
  }
});

test('neutral allows engine revving but never sends propulsion to the wheels', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const state = createPowertrainState(config);
    const initialRPM = state.engineRPM;
    let result;
    for (let index = 0; index < 90; index += 1) {
      result = stepPowertrain(state, inputs({ throttle: 0.8, gear: 0, clutchPedal: 0 }), config, DT);
    }
    assert.ok(result.engineRPM > initialRPM + 800);
    assert.equal(result.driveForceN, 0);
    assert.deepEqual(result.wheelTorqueNm, [0, 0, 0, 0]);
    assert.equal(result.motorTorqueNm, 0);
  }
});

test('Ferrari HY-KERS adds drive torque and reports battery state of charge', () => {
  const state = createPowertrainState(ferrariConfig);
  const result = stepPowertrain(state, inputs({ throttle: 0.9 }), ferrariConfig, DT);
  assert.ok(result.motorTorqueNm > 0);
  assert.ok(result.motorPowerW > 0);
  assert.ok(result.batterySoc > 0 && result.batterySoc < 1);
  assert.ok(result.wheelTorqueNm[2] > 0 && result.wheelTorqueNm[3] > 0);
  assert.equal(result.wheelTorqueNm[0], 0);
  assert.equal(result.wheelTorqueNm[1], 0);
});

test('Ferrari regenerative braking reduces service-brake force and recharges the battery', () => {
  const state = createPowertrainState(ferrariConfig);
  const startingSoc = state.batterySoc;
  let result;
  for (let index = 0; index < 120; index++) {
    result = stepPowertrain(state, inputs({
      throttle: 0,
      brake: 0.8,
      brakeForceN: 18000,
      gear: 3,
      vehicleSpeedMps: 30,
      drivenWheelAngularVelocityRadps: 30 / 0.35
    }), ferrariConfig, DT);
  }
  assert.ok(result.regenBrakeForceN > 0);
  assert.ok(result.regenPowerW > 0);
  assert.ok(state.batterySoc > startingSoc);
});

test('Porsche remains naturally aspirated, non-hybrid and rear-wheel drive', () => {
  const state = createPowertrainState(porscheConfig);
  const result = stepPowertrain(state, inputs({ throttle: 0.9 }), porscheConfig, DT);
  assert.equal(porscheConfig.powertrain.hybrid.enabled, false);
  assert.equal(result.motorTorqueNm, 0);
  assert.equal(result.wheelTorqueNm[0], 0);
  assert.equal(result.wheelTorqueNm[1], 0);
  assert.ok(result.wheelTorqueNm[2] > 0);
  assert.ok(result.wheelTorqueNm[3] > 0);
});

test('reverse delivers reverse wheel torque while engine crank speed remains positive', () => {
  const state = createPowertrainState(porscheConfig);
  const result = stepPowertrain(state, inputs({
    gear: -1,
    throttle: 0.5,
    vehicleSpeedMps: -2,
    drivenWheelAngularVelocityRadps: -2 / 0.35
  }), porscheConfig, DT);
  assert.ok(result.wheelTorqueNm[2] < 0);
  assert.ok(result.wheelTorqueNm[3] < 0);
  assert.ok(state.engineRPM > 0);
  assert.ok(state.gearboxInputOmegaRadps > 0);
});

test('Porsche authentic downshift requests calculate a rev-match target and shift timer', () => {
  const state = createPowertrainState(porscheConfig);
  const result = requestTransmissionShift(state, {
    direction: -1,
    currentGear: 4,
    drivenWheelAngularVelocityRadps: 20 / 0.35,
    config: porscheConfig,
    wheelRadiusM: 0.35
  });
  assert.equal(result.accepted, true);
  assert.equal(result.targetGear, 3);
  assert.equal(result.revMatch, true);
  assert.ok(state.shiftTimerSeconds > 0);
  assert.ok(state.revMatchTargetOmegaRadps > 0);
});

test('authentic downshift is blocked when it would mechanically over-rev the engine', () => {
  const state = createPowertrainState(porscheConfig);
  const result = requestTransmissionShift(state, {
    direction: -1,
    currentGear: 5,
    drivenWheelAngularVelocityRadps: 55 / 0.35,
    config: porscheConfig,
    wheelRadiusM: 0.35
  });
  assert.equal(result.accepted, false);
  assert.equal(result.reason, 'downshift-over-rev-protection');
});

test('engine RPM remains below the configured limiter under full throttle', () => {
  const state = createPowertrainState(ferrariConfig);
  state.engineOmegaRadps = 9300 * 2 * Math.PI / 60;
  const result = stepPowertrain(state, inputs({ gear: 0, throttle: 1 }), ferrariConfig, DT);
  assert.ok(result.engineRPM <= ferrariConfig.powertrain.engine.limiterRpm + 1e-6);
  assert.equal(result.revLimiterActive, true);
});

test('engine-off state produces no drive torque and allows RPM to spin down', () => {
  const state = createPowertrainState(porscheConfig);
  const initialRpm = state.engineRPM;
  const result = stepPowertrain(state, inputs({ engineRunning: false, throttle: 1 }), porscheConfig, DT);
  assert.equal(result.driveForceN, 0);
  assert.deepEqual(result.wheelTorqueNm, [0, 0, 0, 0]);
  assert.ok(result.engineRPM < initialRpm);
});


test('gear-dependent speed limiter fades positive propulsion at the selected ratio limit', () => {
  const nearLimitSpeed = getGearSpeedAtRPM(porscheConfig, 6, 0.35, porscheConfig.powertrain.engine.limiterRpm);
  const state = createPowertrainState(porscheConfig);
  const atLimit = stepPowertrain(state, inputs({
    gear: 6,
    throttle: 1,
    vehicleSpeedMps: nearLimitSpeed,
    drivenWheelAngularVelocityRadps: 0
  }), porscheConfig, DT);
  assert.equal(atLimit.gearSpeedTorqueScale, 0);
  assert.equal(atLimit.gearSpeedLimitMps, nearLimitSpeed);
  assert.equal(atLimit.wheelTorqueNm[2], 0);
  assert.equal(atLimit.wheelTorqueNm[3], 0);
});


test('manual and sequential modes retain stall risk while Ferrari DCT manages its clutch automatically', () => {
  function detectStallRisk(config, mode, clutchPedal = 0) {
    const state = createPowertrainState(config);
    let result;
    for (let index = 0; index < 260; index++) {
      result = stepPowertrain(state, inputs({
        throttle: 0,
        clutchPedal,
        gear: 1,
        vehicleSpeedMps: 0,
        drivenWheelAngularVelocityRadps: 0,
        transmissionMode: mode
      }), config, DT);
      if (result.stallRisk) break;
    }
    return result;
  }
  assert.equal(detectStallRisk(porscheConfig, 'training').stallRisk, true);
  assert.equal(detectStallRisk(porscheConfig, 'authentic').stallRisk, true);
  assert.equal(detectStallRisk(ferrariConfig, 'authentic').stallRisk, false);
  assert.equal(detectStallRisk(porscheConfig, 'authentic', 1).stallRisk, false);
});


test('engine inertia responds to throttle and manual PC H-pattern controls remain the defaults', () => {
  const lowThrottleState = createPowertrainState(porscheConfig);
  const highThrottleState = createPowertrainState(porscheConfig);
  const low = stepPowertrain(lowThrottleState, inputs({ gear: 0, throttle: 0.25 }), porscheConfig, DT);
  const high = stepPowertrain(highThrottleState, inputs({ gear: 0, throttle: 0.9 }), porscheConfig, DT);
  assert.ok(high.engineRPM > low.engineRPM);
  assert.equal(DEFAULT_KEYBOARD_BINDINGS.clutch, 'ShiftLeft');
  assert.equal(DEFAULT_KEYBOARD_BINDINGS.gear1, 'Digit1');
  assert.equal(DEFAULT_KEYBOARD_BINDINGS.gear6, 'Digit6');
  assert.equal(DEFAULT_KEYBOARD_BINDINGS.neutral, 'KeyN');
  assert.equal(DEFAULT_KEYBOARD_BINDINGS.reverse, 'KeyR');
  assert.equal(DEFAULT_KEYBOARD_BINDINGS.toggleTransmissionMode, 'KeyQ');
  assert.equal(DEFAULT_KEYBOARD_BINDINGS.paddleUp, 'PageUp');
  assert.equal(DEFAULT_KEYBOARD_BINDINGS.paddleDown, 'PageDown');
});

test('LaFerrari authentic paddles can select seventh gear beyond the training H-pattern range', () => {
  const state = createPowertrainState(ferrariConfig);
  const result = requestTransmissionShift(state, {
    direction: 1,
    currentGear: 6,
    drivenWheelAngularVelocityRadps: 0,
    config: ferrariConfig,
    wheelRadiusM: 0.35
  });
  assert.equal(result.accepted, true);
  assert.equal(result.targetGear, 7);
  assert.equal(ferrariConfig.powertrain.transmission.gearRatios.length, 7);
});

test('engine braking transfers negative torque through the engaged clutch on overrun', () => {
  const state = createPowertrainState(porscheConfig);
  const result = stepPowertrain(state, inputs({
    throttle: 0,
    gear: 3,
    vehicleSpeedMps: 30,
    drivenWheelAngularVelocityRadps: 30 / 0.35
  }), porscheConfig, DT);
  assert.ok(state.engineBrakingTorqueNm > 0);
  assert.ok(result.wheelTorqueNm[2] < 0);
  assert.ok(result.wheelTorqueNm[3] < 0);
});


test('neutral disconnects all engine torque from the four driven-wheel outputs', () => {
  const state = createPowertrainState(ferrariConfig);
  const result = stepPowertrain(state, inputs({ gear: 0, throttle: 0.9 }), ferrariConfig, DT);
  assert.deepEqual(result.wheelTorqueNm, [0, 0, 0, 0]);
  assert.equal(result.driveForceN, 0);
});
