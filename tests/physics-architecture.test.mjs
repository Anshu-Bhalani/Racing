import test from 'node:test';
import assert from 'node:assert/strict';
import { FixedStepClock } from '../engine/physics/fixed-step-clock.js';
import { createPhysicsVehicleContext, PHYSICS_SYSTEMS } from '../engine/physics/index.js';
import ferrariConfig from '../cars/ferrari/js/physics-config.js';
import porscheConfig from '../cars/porsche/js/physics-config.js';

function countStepsAtRenderRate(frameRate) {
  const clock = new FixedStepClock({ hz: 120, maxSubSteps: 12, maxFrameDelta: 0.1 });
  let calls = 0;
  for (let frame = 0; frame < frameRate; frame++) clock.advance(1 / frameRate, () => calls++);
  return { calls, alpha: clock.accumulator / clock.stepSeconds };
}

test('120 Hz physics performs 120 fixed steps during one second at 60 FPS', () => {
  const result = countStepsAtRenderRate(60);
  assert.equal(result.calls, 120);
  assert.ok(result.alpha >= 0 && result.alpha < 1);
});

test('120 Hz physics performs 120 fixed steps during one second at 30 FPS', () => {
  const result = countStepsAtRenderRate(30);
  assert.equal(result.calls, 120);
  assert.ok(result.alpha >= 0 && result.alpha < 1);
});

test('long frames are bounded to 12 catch-up substeps', () => {
  const clock = new FixedStepClock({ hz: 120, maxSubSteps: 12, maxFrameDelta: 0.1 });
  let calls = 0;
  const result = clock.advance(0.5, () => calls++);
  assert.equal(calls, 12);
  assert.equal(result.steps, 12);
  assert.ok(result.droppedSeconds >= 0.4);
  assert.ok(result.alpha >= 0 && result.alpha < 1);
});

test('reset clears the accumulator and prevents a resume catch-up', () => {
  const clock = new FixedStepClock();
  clock.advance(0.004, () => assert.fail('No complete step should run.'));
  clock.reset();
  let calls = 0;
  clock.advance(1 / 120, () => calls++);
  assert.equal(calls, 1);
});

test('Ferrari and Porsche have independent SI vehicle and tyre configurations', () => {
  assert.equal(ferrariConfig.units, 'SI');
  assert.equal(porscheConfig.units, 'SI');
  assert.notEqual(ferrariConfig.massKg, porscheConfig.massKg);
  assert.notEqual(ferrariConfig.wheelbaseM, porscheConfig.wheelbaseM);
  assert.notEqual(ferrariConfig.tyres.front.frictionCoefficient, porscheConfig.tyres.front.frictionCoefficient);
  assert.equal(porscheConfig.wheelbaseM, 2.507);
  assert.equal(ferrariConfig.powertrain.drivenAxle, 'rear');
  assert.equal(porscheConfig.powertrain.drivenAxle, 'rear');
  assert.equal(ferrariConfig.powertrain.engine.maximumRpm, 9250);
  assert.equal(porscheConfig.powertrain.engine.maximumRpm, 9250);
  assert.equal(createPhysicsVehicleContext('laferrari', ferrariConfig).units, 'SI');
  assert.equal(createPhysicsVehicleContext('porsche992', porscheConfig).units, 'SI');
  assert.throws(() => createPhysicsVehicleContext('invalid-car', {
    ...ferrariConfig,
    suspension: { ...ferrariConfig.suspension, frontSpringRateNPerM: 0 }
  }), /suspension spring rate/);
  assert.throws(() => createPhysicsVehicleContext('invalid-car', {
    ...ferrariConfig,
    powertrain: { ...ferrariConfig.powertrain, transmission: { ...ferrariConfig.powertrain.transmission, gearRatios: [] } }
  }), /transmission ratio/);
});

test('vehicle dynamics, tyres, braking, suspension, differential and driver assists are active', () => {
  const byId = Object.fromEntries(PHYSICS_SYSTEMS.map(system => [system.id, system.status]));
  assert.equal(byId['vehicle-dynamics'], 'active-four-wheel-force-solver');
  assert.equal(byId['tyre-physics'], 'active-four-wheel-slip-model-with-endurance-condition');
  assert.equal(byId.braking, 'active-per-wheel-braking-abs-thermal-fade');
  assert.equal(byId.differential, 'active-rear-limited-slip-differential');
  assert.equal(byId['driver-assists'], 'active-slip-based-tc-and-yaw-stability-control');
  assert.equal(byId.suspension, 'active-four-corner-sprung-mass');
  assert.equal(byId.powertrain, 'active-engine-clutch-gearbox-and-hybrid-model');
  assert.equal(byId.aerodynamics, 'active-speed-squared-drag-downforce-and-wing-balance');
  assert.equal(byId['road-surfaces-weather'], 'active-per-wheel-surface-and-weather-physics');
  assert.equal(byId['collision-damage'], 'active-impact-impulse-contact-tracking-and-component-damage');
});

test('physics configuration rejects an engine limiter above its published maximum RPM', () => {
  assert.throws(() => createPhysicsVehicleContext('invalid-car', {
    ...ferrariConfig,
    powertrain: {
      ...ferrariConfig.powertrain,
      engine: { ...ferrariConfig.powertrain.engine, limiterRpm: 9600 }
    }
  }), /must not exceed its declared maximum RPM/);
});
