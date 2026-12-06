import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { derivePhysicsAudioSignals, getPhysicsAudioTransitionSignals } from '../engine/audio-physics.js';
import { createEngineThermalState, stepEngineThermal } from '../engine/physics/engine-thermal.js';
import ferrariAudio from '../cars/ferrari/js/audio-manifest.js';
import porscheAudio from '../cars/porsche/js/audio-manifest.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = {
  massKg: 1450,
  powertrain: { engine: { torqueCurve: [{ rpm: 1000, torqueNm: 300 }, { rpm: 7000, torqueNm: 600 }] } }
};

test('physics audio derives load, slip, brake work, temperature and aero from live solver state', () => {
  const physicsState = {
    speedMps: 30,
    wheels: [
      { angularVelocityRadps: 60, longitudinalSlipRatio: 0.45, slipAngleRad: 0.16, frictionUsage: 0.92, wheelSpin: true, wheelLocked: false, brakeTorqueNm: 120, brakeTemperatureC: 260, tyreTemperatureC: 92, surfaceType: 'kerb' },
      { angularVelocityRadps: 50, longitudinalSlipRatio: 0.04, slipAngleRad: 0.08, frictionUsage: 0.72, wheelSpin: false, wheelLocked: true, brakeTorqueNm: 80, brakeTemperatureC: 210, tyreTemperatureC: 88, surfaceType: 'dry-asphalt' }
    ],
    brakingState: { absActive: [true, false], absPressureScale: [0.42, 1], brakePowerW: [9000, 5000] },
    suspensionState: { wheels: [{ compressionRateMps: 2.1 }, { compressionRateMps: -1.4 }] },
    aerodynamicsState: { dragForceN: 820, downforceN: 1350 }
  };
  const signals = derivePhysicsAudioSignals({
    physicsState,
    powertrainState: { engineRPM: 5000, engineTorqueNm: 450, engineBrakingTorqueNm: 90 },
    vehicleConfig: config,
    throttlePct: 72,
    brakePct: 65,
    clutchPct: 10,
    speedMps: 30,
    engineRunning: true,
    engineTemperature: { temperatureC: 108 }
  });
  assert.equal(signals.engineLoad, 0.9);
  assert.equal(signals.throttle, 0.72);
  assert.equal(signals.brake, 0.65);
  assert.equal(signals.clutch, 0.1);
  assert.equal(signals.wheelSpinCount, 1);
  assert.equal(signals.lockedWheelCount, 1);
  assert.equal(signals.kerbWheelCount, 1);
  assert.equal(signals.absActive, true);
  assert.ok(signals.absLevel >= 0.5);
  assert.equal(signals.brakeWorkW, 11200);
  assert.equal(signals.brakeThermalPowerW, 14000);
  assert.equal(signals.suspensionCompressionRateMps, 2.1);
  assert.equal(signals.suspensionReboundRateMps, 1.4);
  assert.equal(signals.dragN, 820);
  assert.equal(signals.downforceN, 1350);
  assert.equal(signals.maxWheelBrakeTempC, 260);
  assert.equal(signals.maxTyreTempC, 92);
  assert.equal(signals.engineTemperatureC, 108);
});

test('audio signals remain zero when real physics state is absent instead of guessing from pedal input', () => {
  const signals = derivePhysicsAudioSignals({
    physicsState: null,
    powertrainState: null,
    vehicleConfig: config,
    throttlePct: 100,
    brakePct: 100,
    speedMps: 0,
    engineRunning: false
  });
  assert.equal(signals.engineLoad, 0);
  assert.equal(signals.wheelSpin, 0);
  assert.equal(signals.tyreSqueal, 0);
  assert.equal(signals.brakeWorkW, 0);
  assert.equal(signals.dragN, 0);
  assert.equal(signals.engineRunning, false);
});

test('physics audio event transitions identify wheel lock, wheelspin, ABS, kerb and suspension impacts', () => {
  const previous = { wheelLocked: false, wheelSpinning: false, absActive: false, kerbWheelCount: 0, suspensionCompressionRateMps: 0, suspensionReboundRateMps: 0 };
  const current = { lockedWheelCount: 1, wheelSpinCount: 2, absActive: true, kerbWheelCount: 1, suspensionCompressionRateMps: 2, suspensionReboundRateMps: 1.4 };
  const transitions = getPhysicsAudioTransitionSignals(previous, current);
  assert.equal(transitions.wheelLockStarted, true);
  assert.equal(transitions.wheelSpinStarted, true);
  assert.equal(transitions.absStarted, true);
  assert.equal(transitions.kerbStarted, true);
  assert.equal(transitions.strongSuspensionCompression, true);
  assert.equal(transitions.strongSuspensionRebound, true);
});


test('Ferrari hybrid audio activity follows actual HY-KERS motor torque and regenerative power', () => {
  const hybridConfig = {
    massKg: 1585,
    powertrain: {
      engine: { torqueCurve: [{ rpm: 1000, torqueNm: 500 }, { rpm: 8000, torqueNm: 650 }] },
      hybrid: { enabled: true, motorPeakTorqueNm: 200, motorPowerW: 120000, regenMaxPowerW: 90000 }
    }
  };
  const signals = derivePhysicsAudioSignals({
    physicsState: { wheels: [], aerodynamicsState: {} },
    powertrainState: { engineRPM: 5000, engineTorqueNm: 400, motorTorqueNm: 80, motorPowerW: 60000, regenPowerW: 9000, gearboxInputOmegaRadps: 500 },
    vehicleConfig: hybridConfig, engineRunning: true
  });
  assert.equal(signals.motorTorqueNm, 80);
  assert.equal(signals.motorPowerW, 60000);
  assert.equal(signals.hybridMotorActivity, 0.5);
  assert.equal(signals.hybridRegenActivity, 0.1);
  assert.ok(signals.motorSpeedRPM > 4700 && signals.motorSpeedRPM < 4800);
  const porscheSignals = derivePhysicsAudioSignals({
    physicsState: { wheels: [], aerodynamicsState: {} },
    powertrainState: { motorTorqueNm: 80, motorPowerW: 60000, regenPowerW: 9000 },
    vehicleConfig: config, engineRunning: true
  });
  assert.equal(porscheSignals.hybridMotorActivity, 0);
  assert.equal(porscheSignals.hybridRegenActivity, 0);
});

test('engine thermal estimate heats under combustion load and cools with engine off and airflow', () => {
  const thermalConfig = {
    powertrain: {
      engine: {
        thermal: {
          calibrationStatus: 'estimated-test-calibration',
          ambientTemperatureC: 25,
          initialTemperatureC: 70,
          thermalCapacityJPerC: 50000,
          combustionHeatFraction: 0.3,
          idleHeatPowerW: 10000,
          baseCoolingWPerC: 100,
          airflowCoolingWPerC: 500,
          warningTemperatureC: 80,
          criticalTemperatureC: 120
        }
      }
    }
  };
  const thermal = createEngineThermalState(thermalConfig);
  const initial = thermal.temperatureC;
  for (let index = 0; index < 1600; index++) {
    stepEngineThermal(thermal, { combustionPowerW: 250000, engineRunning: true, speedMps: 12 }, thermalConfig, 0.05);
  }
  assert.ok(thermal.temperatureC > initial);
  assert.ok(thermal.warning);
  const hot = thermal.temperatureC;
  for (let index = 0; index < 3000; index++) {
    stepEngineThermal(thermal, { combustionPowerW: 0, engineRunning: false, speedMps: 55 }, thermalConfig, 0.05);
  }
  assert.ok(thermal.temperatureC < hot);
  assert.equal(thermal.estimateOnly, true);
});

test('both vehicle audio manifests reference existing clips in their own vehicle folders', () => {
  for (const [carName, manifest] of [['Ferrari', ferrariAudio], ['Porsche', porscheAudio]]) {
    assert.ok(Object.keys(manifest).length > 0, `${carName} audio manifest should not be empty`);
    for (const [key, entry] of Object.entries(manifest)) {
      const assetPath = path.resolve(root, entry.src);
      assert.ok(assetPath.startsWith(path.resolve(root, 'cars', carName.toLowerCase())), `${carName} ${key} must remain in its own audio directory`);
      assert.ok(fs.existsSync(assetPath), `${carName} clip ${key} should exist at ${entry.src}`);
      assert.ok(fs.statSync(assetPath).size > 1000, `${carName} clip ${key} should not be an empty placeholder`);
    }
  }
});

test('Porsche does not borrow missing tyre squeal or aero recordings from Ferrari', () => {
  assert.ok(ferrariAudio.Aero_High_Speed_Airflow);
  assert.ok(ferrariAudio.Tyres_Light_Tyre_Squeal);
  assert.equal(porscheAudio.Aero_High_Speed_Airflow, undefined);
  assert.equal(porscheAudio.Tyres_Light_Tyre_Squeal, undefined);
  const source = fs.readFileSync(path.join(root, 'engine/game-engine.js'), 'utf8');
  assert.match(source, /const keys = Object\.keys\(manifest\[own\] \|\| \{\}\)/);
  assert.doesNotMatch(source, /manifest\[own\]\[key\]\s*\|\|\s*manifest\[/);
});

function readGlbNodes(relativePath) {
  const buffer = fs.readFileSync(path.join(root, relativePath));
  assert.equal(buffer.toString('ascii', 0, 4), 'glTF');
  const jsonChunkLength = buffer.readUInt32LE(12);
  return JSON.parse(buffer.subarray(20, 20 + jsonChunkLength).toString('utf8')).nodes.map(node => node.name).filter(Boolean);
}

test('cockpit lighting and wiper controls are bound only to nodes found in the original GLB models', () => {
  const ferrariNodes = readGlbNodes('cars/ferrari/model/ferrari.glb');
  const porscheNodes = readGlbNodes('cars/porsche/model/porsche.glb');
  assert.ok(ferrariNodes.some(name => name.includes('Front headlights')));
  assert.ok(ferrariNodes.some(name => name.includes('break lights')));
  assert.ok(porscheNodes.includes('WIPER'));
  assert.ok(porscheNodes.includes('WIPER_BASE'));
  assert.ok(porscheNodes.includes('WIPER_RUBBER'));
  assert.ok(!ferrariNodes.some(name => /turn.?signal|indicator/i.test(name)));
  assert.ok(!porscheNodes.some(name => /turn.?signal|indicator/i.test(name)));
});

test('cockpit feedback settings are persistent and haptics are restricted to touch devices', () => {
  const markup = fs.readFileSync(path.join(root, 'ui/js/markup.js'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'ui/js/main.js'), 'utf8');
  const game = fs.readFileSync(path.join(root, 'engine/game-engine.js'), 'utf8');
  for (const id of ['headlightsToggle', 'wipersToggle', 'feedbackIntensity', 'mobileHaptics']) assert.ok(markup.includes(`id="${id}"`));
  assert.ok(main.includes('fp-cockpit-feedback-settings-v1'));
  assert.match(game, /const hapticsAllowed = isTouchDevice && mobileHapticsControl\?\.checked !== false/);
  assert.ok(game.includes('updatePhysicsDrivenFeedback(physicsState)'));
});

test('vehicle template cache, low-resolution mobile mirrors and adaptive rendering remain in place', () => {
  const game = fs.readFileSync(path.join(root, 'engine/game-engine.js'), 'utf8');
  const track = fs.readFileSync(path.join(root, 'map/js/rendering/track-components.js'), 'utf8');
  assert.ok(game.includes('modelSceneTemplateCache'));
  assert.ok(game.includes('getModelSceneTemplate(modelId)'));
  assert.ok(game.includes('textureWidth: isTouchDevice ? 128 : 256'));
  assert.ok(game.includes('function updateAdaptiveRenderScale'));
  assert.ok(game.includes('function applyRenderProfile'));
  assert.ok(track.includes('new THREE.InstancedMesh'));
});
