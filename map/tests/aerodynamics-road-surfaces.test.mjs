import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ferrariConfig from '../cars/ferrari/js/physics-config.js';
import porscheConfig from '../cars/porsche/js/physics-config.js';
import { evaluateAerodynamics } from '../engine/physics/aerodynamics.js';
import {
  createWeatherState,
  stepWeatherState,
  evaluateRoadSurface,
  getDeterministicPuddleDepth,
  ROAD_SURFACE_DEFINITIONS
} from '../engine/physics/road-surfaces.js';
import { createVehicleDynamicsState, stepVehicleDynamics } from '../engine/physics/vehicle-dynamics.js';
import { createTrackSurfaceMetadata, findTrackSurfaceMetadata } from '../map/js/core/track-surface-metadata.js';
import { createRandomTrackPlan, hashRandomTrackPlan } from '../map/js/generation/random-track-layout.js';

const DT = 1 / 120;
function makeWheelLayout(config) {
  return [
    { name: 'front-left', front: true, xM: -config.trackWidthFrontM / 2, zM: config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusFrontM },
    { name: 'front-right', front: true, xM: config.trackWidthFrontM / 2, zM: config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusFrontM },
    { name: 'rear-left', front: false, xM: -config.trackWidthRearM / 2, zM: -config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusRearM },
    { name: 'rear-right', front: false, xM: config.trackWidthRearM / 2, zM: -config.wheelbaseM / 2, wheelRadiusM: config.wheelRadiusRearM }
  ];
}

function surfaceRun(config, surfaceType, { speed = 25, brake = 0, steering = 0, rain = 0, wetness = 0 } = {}) {
  const wheels = makeWheelLayout(config);
  const state = createVehicleDynamicsState({ wheelCount: 4 });
  state.velocityMps.z = speed;
  state.speedMps = speed;
  state.initialized = true;
  state.wheels.forEach((wheel, index) => { wheel.angularVelocityRadps = speed / wheels[index].wheelRadiusM; });
  const wheelSurfaceSamples = wheels.map((_, index) => ({
    surfaceType,
    worldX: index * 3,
    worldZ: 0
  }));
  if (wetness > 0) {
    state.weatherState = createWeatherState({ wetness, rainIntensity: rain, waterDepthM: wetness * 0.006, seed: 901 });
  }
  let result;
  for (let index = 0; index < 120; index++) {
    result = stepVehicleDynamics(state, {
      wheelPositionsM: wheels,
      wheelSurfaceSamples,
      rainIntensity: rain,
      dryingEnabled: false,
      trackSeed: 901,
      brake,
      brakeForceN: brake * config.massKg * 10,
      absLevel: 0,
      tcLevel: 0,
      stabilityControl: false,
      steeringAngleRad: steering
    }, config, DT);
  }
  return { state, result };
}

test('aerodynamic drag and downforce scale with the square of speed for both cars', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const at30 = evaluateAerodynamics(30, 1.225, config, { rearWingAdjustment: 0.5 }).forces;
    const at60 = evaluateAerodynamics(60, 1.225, config, { rearWingAdjustment: 0.5 }).forces;
    assert.ok(Math.abs(at60.dragForceN / at30.dragForceN - 4) < 1e-9);
    assert.ok(Math.abs(at60.downforceN / at30.downforceN - 4) < 1e-9);
    assert.ok(at60.downforceN > at30.downforceN);
  }
});

test('high-speed aerodynamic side force and yaw moment oppose sideslip and increase with speed squared', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const low = evaluateAerodynamics(30, 1.225, config, {
      rearWingAdjustment: 0.5, lateralVelocityMps: 3, longitudinalVelocityMps: 30
    }).forces;
    const high = evaluateAerodynamics(60, 1.225, config, {
      rearWingAdjustment: 0.5, lateralVelocityMps: 6, longitudinalVelocityMps: 60
    }).forces;
    assert.ok(low.sideForceN < 0);
    assert.ok(high.sideForceN < low.sideForceN);
    assert.ok(Math.abs(high.sideForceN / low.sideForceN - 4) < 1e-8);
    assert.ok(Math.abs(high.yawMomentNm / low.yawMomentNm - 4) < 1e-8);
  }
});

test('rear-wing adjustment changes drag, downforce and aerodynamic balance', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const low = evaluateAerodynamics(55, 1.225, config, { rearWingAdjustment: 0 }).forces;
    const high = evaluateAerodynamics(55, 1.225, config, { rearWingAdjustment: 1 }).forces;
    assert.ok(high.dragForceN > low.dragForceN);
    assert.ok(high.downforceN > low.downforceN);
    assert.ok(high.rearDownforceN > low.rearDownforceN);
    assert.ok(high.aerodynamicBalance < low.aerodynamicBalance);
  }
});

test('aerodynamic downforce increases the total tyre normal load in the four-wheel solver', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const wheels = makeWheelLayout(config);
    const state = createVehicleDynamicsState({ wheelCount: 4 });
    state.velocityMps.z = 65;
    state.initialized = true;
    state.wheels.forEach((wheel, index) => { wheel.angularVelocityRadps = 65 / wheels[index].wheelRadiusM; });
    const result = stepVehicleDynamics(state, {
      wheelPositionsM: wheels,
      wheelSurfaceSamples: wheels.map(() => ({ surfaceType: 'dry-asphalt' })),
      rearWingAdjustment: 1
    }, config, DT);
    const totalNormal = state.wheels.reduce((sum, wheel) => sum + wheel.normalLoadN, 0);
    assert.ok(result.diagnostics.aerodynamics.downforceN > 0);
    assert.ok(Math.abs(totalNormal - (config.massKg * 9.80665 + result.diagnostics.aerodynamics.downforceN)) < 0.1);
    assert.ok(result.diagnostics.aerodynamics.dragForceN > 0);
  }
});

test('dry asphalt, wet asphalt, gravel, grass, kerbs and puddles have distinct grip/rolling properties', () => {
  assert.deepEqual(Object.keys(ROAD_SURFACE_DEFINITIONS).sort(), ['asphalt', 'dry-asphalt', 'gravel', 'grass', 'kerb', 'puddle', 'wet-asphalt'].sort());
  const dry = createWeatherState({ seed: 12 });
  const wet = createWeatherState({ seed: 12, wetness: 0.9, rainIntensity: 1, waterDepthM: 0.008 });
  const dryAsphalt = evaluateRoadSurface('dry-asphalt', dry, { x: 1, z: 2 }, 12);
  const wetAsphalt = evaluateRoadSurface('dry-asphalt', wet, { x: 1, z: 2 }, 12);
  const gravel = evaluateRoadSurface('gravel', dry, { x: 1, z: 2 }, 12);
  const grass = evaluateRoadSurface('grass', dry, { x: 1, z: 2 }, 12);
  const kerb = evaluateRoadSurface('kerb', dry, { x: 1, z: 2 }, 12);
  const puddle = evaluateRoadSurface('puddle', wet, { x: 1, z: 2 }, 12);
  assert.ok(dryAsphalt.gripScale > wetAsphalt.gripScale);
  assert.ok(wetAsphalt.brakingGripScale < wetAsphalt.gripScale);
  assert.ok(dryAsphalt.gripScale > kerb.gripScale);
  assert.ok(kerb.gripScale > gravel.gripScale);
  assert.ok(gravel.gripScale > grass.gripScale);
  assert.ok(grass.gripScale > puddle.gripScale);
  assert.ok(gravel.rollingResistanceCoefficient > dryAsphalt.rollingResistanceCoefficient);
  assert.ok(grass.rollingResistanceCoefficient > gravel.rollingResistanceCoefficient);
  assert.ok(puddle.puddleDepthM > 0);
});

test('rain gradually wets the route and the drying model gradually removes water', () => {
  const weather = createWeatherState({ seed: 89 });
  stepWeatherState(weather, 1, { rainIntensity: 1, dryingEnabled: true, airTemperatureC: 24 });
  assert.ok(weather.wetness > 0 && weather.wetness < 0.1, 'wetting must be gradual, not an instant state switch');
  for (let index = 0; index < 2400; index++) stepWeatherState(weather, DT, { rainIntensity: 1, dryingEnabled: true });
  const rainyWetness = weather.wetness;
  const rainyWater = weather.waterDepthM;
  assert.ok(rainyWetness > 0.8 && rainyWater > 0);
  for (let index = 0; index < 12000; index++) stepWeatherState(weather, DT, { rainIntensity: 0, dryingEnabled: true, airTemperatureC: 30 });
  assert.ok(weather.wetness < rainyWetness);
  assert.ok(weather.waterDepthM < rainyWater);
});

test('puddle locations are deterministic for the same track seed and world coordinates', () => {
  const weather = createWeatherState({ seed: 0x12345678, wetness: 1, rainIntensity: 1, waterDepthM: 0.01 });
  let found = null;
  for (let x = -100; x < 100 && !found; x += 1) {
    for (let z = -100; z < 100; z += 1) {
      const first = getDeterministicPuddleDepth(x, z, weather, 0x12345678);
      if (first > 0) { found = { x, z, depth: first }; break; }
    }
  }
  assert.ok(found, 'expected seeded puddle cells in the sampled area');
  assert.equal(getDeterministicPuddleDepth(found.x, found.z, weather, 0x12345678), found.depth);
  assert.notEqual(getDeterministicPuddleDepth(found.x, found.z, weather, 0x87654321), found.depth);
});

test('wet surfaces reduce driven tyre force and wet braking grip for both cars', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const dry = surfaceRun(config, 'dry-asphalt');
    const wet = surfaceRun(config, 'dry-asphalt', { wetness: 0.95, rain: 1, brake: 1 });
    const drySurface = evaluateRoadSurface('dry-asphalt', createWeatherState(), { x: 0, z: 0 }, 901);
    const wetSurface = evaluateRoadSurface('dry-asphalt', createWeatherState({ wetness: 0.95, rainIntensity: 1, waterDepthM: 0.006 }), { x: 0, z: 0 }, 901);
    assert.ok(wetSurface.gripScale < drySurface.gripScale);
    assert.ok(wetSurface.brakingGripScale < drySurface.brakingGripScale);
    assert.ok(wet.result.diagnostics.wheelForces.every(wheel => wheel.surfaceWetness > 0));
    assert.ok(wet.state.speedMps < 25);
    assert.ok(dry.state.wheels.every(wheel => wheel.surfaceType === 'dry-asphalt'));
  }
});

test('combined wet braking and cornering loses tyre force compared with the same dry manoeuvre', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const dry = surfaceRun(config, 'dry-asphalt', { speed: 28, brake: 0.65, steering: 0.11 });
    const wet = surfaceRun(config, 'dry-asphalt', { speed: 28, brake: 0.65, steering: 0.11, wetness: 0.9 });
    const dryForce = dry.result.diagnostics.wheelForces.reduce((sum, wheel) => sum + Math.hypot(wheel.longitudinalForceN, wheel.lateralForceN), 0);
    const wetForce = wet.result.diagnostics.wheelForces.reduce((sum, wheel) => sum + Math.hypot(wheel.longitudinalForceN, wheel.lateralForceN), 0);
    assert.ok(wetForce < dryForce);
    assert.ok(wet.state.surfaceState.every(surface => surface.wetness > 0.8));
  }
});

test('road-surface metadata must be explicit; scenery without a tag is not driveable', () => {
  const root = { userData: { physicsSurface: createTrackSurfaceMetadata('gravel') }, parent: null };
  const mesh = { userData: {}, parent: root };
  const scenery = { userData: {}, parent: null };
  assert.equal(findTrackSurfaceMetadata(mesh).type, 'gravel');
  assert.equal(findTrackSurfaceMetadata(scenery), null);
  assert.throws(() => createTrackSurfaceMetadata('concrete-wall'), /Unsupported track physics surface/);
});

test('generated-track seed, 1–20 km limits and layout fingerprint remain deterministic', () => {
  const first = createRandomTrackPlan(1, { seed: 0x1a2b3c4d });
  const second = createRandomTrackPlan(1, { seed: 0x1a2b3c4d });
  const maximumLength = createRandomTrackPlan(20, { seed: 0x1a2b3c4d });
  assert.equal(first.seed, second.seed);
  assert.equal(hashRandomTrackPlan(first), hashRandomTrackPlan(second));
  assert.equal(first.targetLength, 1000);
  assert.equal(maximumLength.targetLength, 20000);
  assert.equal(first.length, second.length);
  assert.throws(() => createRandomTrackPlan(0.99, { seed: 1 }), /between 1 km and 20 km/);
  assert.throws(() => createRandomTrackPlan(20.1, { seed: 1 }), /between 1 km and 20 km/);
});

test('generated asphalt, gravel and grass have explicit driveable physics tags; visible generic meshes do not', async () => {
  const components = await readFile(new URL('../map/js/rendering/track-components.js', import.meta.url), 'utf8');
  const generator = await readFile(new URL('../map/js/generation/random-track-generator.js', import.meta.url), 'utf8');
  const layout = await readFile(new URL('../map/js/generation/random-track-layout.js', import.meta.url), 'utf8');
  assert.match(components, /createTrackSurfaceMetadata\(surfaceType\)/);
  assert.match(components, /'dry-asphalt',/);
  assert.match(components, /'gravel'\s*,/);
  assert.match(generator, /createTrackSurfaceMetadata\('grass'\)/);
  assert.match(layout, /schema:\s*2/);
  assert.doesNotMatch(layout, /physicsSurfaceCatalog/);
});

test('wheel surface sampling falls back to low-grip grass instead of carrying an old asphalt tag off-road', async () => {
  const engine = await readFile(new URL('../engine/game-engine.js', import.meta.url), 'utf8');
  assert.match(engine, /surfaceType:\s*metadata\?\.type\s*\|\|\s*'grass'/);
  assert.match(engine, /fallback-off-track-grass/);
});

test('Settings sheet exposes persistent rain intensity, drying and rear-wing adjustment controls', async () => {
  const markup = await readFile(new URL('../ui/js/markup.js', import.meta.url), 'utf8');
  const main = await readFile(new URL('../ui/js/main.js', import.meta.url), 'utf8');
  const engine = await readFile(new URL('../engine/game-engine.js', import.meta.url), 'utf8');
  assert.match(markup, /id="rainIntensity"/);
  assert.match(markup, /id="weatherDrying"/);
  assert.match(markup, /id="rearWingAdjustment"/);
  assert.match(main, /ferrari-porsche-environment-settings-v1/);
  assert.match(engine, /rainIntensity:\s*rainControl/);
  assert.match(engine, /rearWingAdjustment:\s*rearWingControl/);
});
