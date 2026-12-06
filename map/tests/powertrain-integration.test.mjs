import test from 'node:test';
import assert from 'node:assert/strict';
import ferrariConfig from '../cars/ferrari/js/physics-config.js';
import porscheConfig from '../cars/porsche/js/physics-config.js';
import { createPowertrainState, requestTransmissionShift, stepPowertrain } from '../engine/physics/powertrain.js';
import { createVehicleDynamicsState, stepVehicleDynamics } from '../engine/physics/vehicle-dynamics.js';

const DT = 1 / 120;

function createLayout(config) {
  return [
    { name: 'front-left', front: true, xM: -config.trackWidthFrontM / 2, zM: config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusFrontM },
    { name: 'front-right', front: true, xM: config.trackWidthFrontM / 2, zM: config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusFrontM },
    { name: 'rear-left', front: false, xM: -config.trackWidthRearM / 2, zM: -config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusRearM },
    { name: 'rear-right', front: false, xM: config.trackWidthRearM / 2, zM: -config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusRearM }
  ];
}

function runAccelerationAndBraking(config) {
  const powertrain = createPowertrainState(config);
  const vehicle = createVehicleDynamicsState({ wheelCount: 4 });
  const wheelPositionsM = createLayout(config);
  let gear = 1;
  let highestGear = gear;
  let shifts = 0;
  let speedAtBrakeStart = 0;
  let maxEngineRpm = 0;

  for (let step = 0; step < 20 * 120; step++) {
    const time = step * DT;
    const drivenWheelOmega = (vehicle.wheels[2].angularVelocityRadps + vehicle.wheels[3].angularVelocityRadps) / 2;
    if (time < 16 && powertrain.shiftTimerSeconds <= DT && powertrain.engineRPM > 8200 && gear < config.powertrain.transmission.gearRatios.length) {
      const shift = requestTransmissionShift(powertrain, {
        direction: 1,
        currentGear: gear,
        drivenWheelAngularVelocityRadps: drivenWheelOmega,
        config,
        wheelRadiusM: config.wheelRadiusRearM
      });
      if (shift.accepted) {
        gear = shift.targetGear;
        highestGear = Math.max(highestGear, gear);
        shifts++;
      }
    }

    const braking = time >= 16 ? 0.75 : 0;
    if (time >= 16 && speedAtBrakeStart === 0) speedAtBrakeStart = Math.abs(vehicle.velocityMps.z);
    const brakeForceN = config.massKg * 14 * braking;
    const result = stepPowertrain(powertrain, {
      throttle: time < 16 ? 0.82 : 0,
      brake: braking,
      brakeForceN,
      clutchPedal: 0,
      gear,
      engineRunning: true,
      transmissionMode: 'authentic',
      vehicleSpeedMps: vehicle.velocityMps.z,
      drivenWheelAngularVelocityRadps: drivenWheelOmega,
      wheelRadiusM: config.wheelRadiusRearM,
      drivenWheelIndices: [2, 3]
    }, config, DT);
    maxEngineRpm = Math.max(maxEngineRpm, result.engineRPM);

    stepVehicleDynamics(vehicle, {
      wheelPositionsM,
      steeringAngleRad: 0,
      driveForceN: result.driveForceN,
      wheelDriveTorquesNm: result.wheelTorqueNm,
      brakeForceN: Math.max(0, brakeForceN - result.regenBrakeForceN),
      brake: braking
    }, config, DT);
  }

  return {
    finalSpeedMps: Math.abs(vehicle.velocityMps.z),
    speedAtBrakeStartMps: speedAtBrakeStart,
    highestGear,
    shifts,
    maxEngineRpm
  };
}

test('Ferrari closed-loop engine, DCT shifts through all seven gears and brakes with HY-KERS', () => {
  const result = runAccelerationAndBraking(ferrariConfig);
  assert.equal(result.highestGear, 7);
  assert.ok(result.shifts >= 6);
  assert.ok(result.speedAtBrakeStartMps > 40);
  assert.ok(result.finalSpeedMps < result.speedAtBrakeStartMps);
  assert.ok(result.maxEngineRpm <= ferrariConfig.powertrain.engine.limiterRpm + 1);
});

test('Porsche closed-loop flat-six and sequential gearbox shift through six gears and brake', () => {
  const result = runAccelerationAndBraking(porscheConfig);
  assert.equal(result.highestGear, 6);
  assert.ok(result.shifts >= 5);
  assert.ok(result.speedAtBrakeStartMps > 35);
  assert.ok(result.finalSpeedMps < result.speedAtBrakeStartMps);
  assert.ok(result.maxEngineRpm <= porscheConfig.powertrain.engine.limiterRpm + 1);
});
