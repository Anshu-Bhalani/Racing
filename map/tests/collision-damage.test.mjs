import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ferrariConfig from '../cars/ferrari/js/physics-config.js';
import porscheConfig from '../cars/porsche/js/physics-config.js';
import { createVehicleDynamicsState } from '../engine/physics/vehicle-dynamics.js';
import {
  COLLISION_DAMAGE_STATUS,
  DAMAGE_CATEGORIES,
  advanceCollisionDamageStep,
  createCollisionDamageState,
  getCollisionDamageEffects,
  getVehicleContactPointLocal,
  registerCollisionContact,
  resetCollisionDamageState,
  resolveCollisionDamage,
  resolveCollisionEvent,
  resolveCollisionImpulse
} from '../engine/physics/collision-damage.js';
import { resolveVehicleAgainstTrackColliders } from '../map/js/core/track-component-collision.js';
import { PHYSICS_SYSTEMS } from '../engine/physics/index.js';

function makeCarState(config, { vx = 0, vz = 0, heading = 0, yawRate = 0 } = {}) {
  const state = createVehicleDynamicsState({ positionM: { x: 0, y: 0, z: 0 }, headingRad: heading });
  state.velocityMps.x = vx;
  state.velocityMps.z = vz;
  state.yawRateRadps = yawRate;
  state.initialized = true;
  return state;
}

function staticImpact(config, { vx = 0, vz = 0, normalX = 0, normalZ = -1, localPoint = { x: 0, z: 2.2 }, heading = 0 } = {}) {
  const state = makeCarState(config, { vx, vz, heading });
  const response = resolveCollisionImpulse(state, {
    normalX, normalZ,
    contactPointLocal: localPoint,
    restitution: 0.08,
    frictionCoefficient: 0.4
  }, config);
  return { state, response };
}

test('collision-damage module is registered as an active physics system', async () => {
  assert.equal(COLLISION_DAMAGE_STATUS, 'active-impact-impulse-contact-tracking-and-component-damage');
  const byId = Object.fromEntries(PHYSICS_SYSTEMS.map(system => [system.id, system.status]));
  assert.equal(byId['collision-damage'], COLLISION_DAMAGE_STATUS);
});

test('collision impulse reduces approach momentum and preserves separating momentum', () => {
  for (const config of [ferrariConfig, porscheConfig]) {
    const impact = staticImpact(config, { vz: 18, normalZ: -1 });
    assert.equal(impact.response.applied, true);
    assert.ok(impact.response.normalImpulseNs > 0);
    assert.ok(impact.state.velocityMps.z < 18);
    const separating = staticImpact(config, { vz: -8, normalZ: -1 });
    assert.equal(separating.response.applied, false);
    assert.equal(separating.response.impactImpulseNs, 0);
  }
});


test('high-speed impact reports collision velocity, direction, normal, impulse and severity', () => {
  const state = makeCarState(ferrariConfig, { vz: 30 });
  const response = resolveCollisionImpulse(state, {
    normalX: 0, normalZ: -1,
    contactPointLocal: { x: 0, z: 2.2 },
    restitution: 0.08
  }, ferrariConfig);
  assert.equal(response.applied, true);
  assert.ok(response.collisionVelocityWorld.z > 29);
  assert.ok(response.collisionDirectionWorld.z > 0.99);
  assert.deepEqual(response.collisionNormalWorld, { x: 0, z: -1 });
  assert.ok(response.impactImpulseNs > 0);
  assert.ok(response.impactEnergyJ > 100000);
  assert.ok(response.impactSeverity > 0.5);
  assert.ok(Math.abs(response.deltaVelocityWorld.z) > 10);
});

test('off-centre side impact changes yaw rate as well as linear velocity', () => {
  const { state, response } = staticImpact(ferrariConfig, {
    vx: -15,
    normalX: 1,
    normalZ: 0,
    localPoint: { x: -0.98, z: 1.55 }
  });
  assert.equal(response.applied, true);
  assert.ok(Math.abs(state.yawRateRadps) > 0.01);
  assert.ok(state.velocityMps.x > -15);
});

test('moving multiplayer body contributes to relative velocity and effective mass', () => {
  const state = makeCarState(ferrariConfig, { vz: 4 });
  const otherBody = {
    headingRad: Math.PI,
    velocityWorld: { x: 0, z: -12 },
    yawRateRadps: 0,
    massKg: porscheConfig.massKg,
    yawInertiaKgM2: porscheConfig.yawInertiaKgM2,
    contactPointLocal: { x: 0, z: 2.2 }
  };
  const response = resolveCollisionImpulse(state, {
    normalX: 0, normalZ: -1,
    contactPointLocal: { x: 0, z: 2.2 },
    restitution: 0.12
  }, ferrariConfig, otherBody);
  assert.equal(response.applied, true);
  assert.ok(response.closingSpeedMps > 10);
  assert.ok(response.effectiveMassKg < ferrariConfig.massKg);
  assert.ok(state.velocityMps.z < 4);
});


test('multiplayer relative impact records the received peer velocity without locally simulating that peer', () => {
  const damageState = createCollisionDamageState();
  const localState = makeCarState(ferrariConfig, { vz: 8 });
  const remoteBody = {
    headingRad: 0,
    velocityWorld: { x: 0, z: -6 },
    yawRateRadps: 0.1,
    massKg: porscheConfig.massKg,
    yawInertiaKgM2: porscheConfig.yawInertiaKgM2,
    contactPointLocal: { x: 0, z: -2.2 }
  };
  const remoteSnapshot = { ...remoteBody.velocityWorld };
  const event = resolveCollisionEvent(damageState, 'multiplayer:peer-2', localState, {
    normalX: 0, normalZ: -1,
    contactPointLocal: { x: 0, z: 2.2 },
    restitution: 0.12,
    impactImpulseNs: 0
  }, ferrariConfig, remoteBody);
  assert.equal(event.response.applied, true);
  assert.ok(event.response.closingSpeedMps > 13);
  assert.equal(event.damageResult.applied, true);
  assert.deepEqual(remoteBody.velocityWorld, remoteSnapshot);
});

test('front impacts damage front body and front wheel systems independently', () => {
  const state = createCollisionDamageState();
  const result = resolveCollisionDamage(state, {
    impactEnergyJ: 90000,
    impactImpulseNs: 12500,
    contactPointLocal: { x: 0, z: 2.2 },
    halfWidthM: 0.98,
    halfLengthM: 2.2,
    impactedWheelIndices: [0, 1],
    positionM: { x: 3, y: 0, z: 7 }
  }, ferrariConfig);
  assert.equal(result.applied, true);
  assert.equal(result.region, 'front');
  assert.ok(state.categories.frontBody > state.categories.rearBody);
  assert.equal(state.categories.rearBody, 0);
  assert.ok(state.categories.suspension > 0);
  assert.ok(state.wheelDamage.alignment[0] > 0 && state.wheelDamage.alignment[1] > 0);
  assert.equal(state.wheelDamage.alignment[2], 0);
  assert.ok(state.totalDamage > 0);
});

test('rear, left and right impacts map to separate body damage categories', () => {
  const cases = [
    { point: { x: 0, z: -2.2 }, key: 'rearBody' },
    { point: { x: -0.98, z: 0 }, key: 'leftSide' },
    { point: { x: 0.98, z: 0 }, key: 'rightSide' }
  ];
  for (const scenario of cases) {
    const state = createCollisionDamageState();
    const result = resolveCollisionDamage(state, {
      impactEnergyJ: 85000,
      impactImpulseNs: 8000,
      contactPointLocal: scenario.point,
      halfWidthM: 0.98,
      halfLengthM: 2.2
    }, porscheConfig);
    assert.equal(result.applied, true);
    assert.ok(state.categories[scenario.key] > 0);
  }
});

test('low-energy parking taps are physical but do not add damage points', () => {
  const state = createCollisionDamageState();
  const result = resolveCollisionDamage(state, {
    impactEnergyJ: 220,
    impactImpulseNs: 180,
    contactPointLocal: { x: 0, z: 2.2 }
  }, ferrariConfig);
  assert.equal(result.applied, false);
  assert.equal(state.totalDamage, 0);
});

test('damage increases monotonically with impact energy and is capped', () => {
  const low = createCollisionDamageState();
  const high = createCollisionDamageState();
  const extreme = createCollisionDamageState();
  const contact = { impactImpulseNs: 50000, contactPointLocal: { x: 0, z: 2.2 } };
  resolveCollisionDamage(low, { ...contact, impactEnergyJ: 6000 }, ferrariConfig);
  resolveCollisionDamage(high, { ...contact, impactEnergyJ: 180000 }, ferrariConfig);
  resolveCollisionDamage(extreme, { ...contact, impactEnergyJ: 1e9 }, ferrariConfig);
  assert.ok(high.totalDamage > low.totalDamage);
  assert.ok(extreme.totalDamage <= 100);
  assert.ok(extreme.categories.frontBody <= 100);
});

test('sustained contact registers one damage event and cooldown permits a later re-impact', () => {
  const state = createCollisionDamageState();
  advanceCollisionDamageStep(state, 1 / 120);
  assert.equal(registerCollisionContact(state, 'barrier-A'), true);
  advanceCollisionDamageStep(state, 1 / 120);
  assert.equal(registerCollisionContact(state, 'barrier-A'), false);
  for (let i = 0; i < 80; i++) {
    advanceCollisionDamageStep(state, 1 / 120);
    assert.equal(registerCollisionContact(state, 'barrier-A'), false);
  }
  // Leave contact for at least one fixed tick and wait out the re-impact guard.
  advanceCollisionDamageStep(state, 0.4);
  advanceCollisionDamageStep(state, 1 / 120);
  assert.equal(registerCollisionContact(state, 'barrier-A'), true);
});


test('collision event applies impulse on contact but records damage only once until re-impact', () => {
  const damageState = createCollisionDamageState();
  const physicsState = makeCarState(porscheConfig, { vz: 16 });
  const contact = {
    normalX: 0, normalZ: -1,
    contactPointLocal: { x: 0, z: 2.2 },
    halfWidthM: 0.98, halfLengthM: 2.2,
    restitution: 0.05, positionM: { x: 0, y: 0, z: 2 }
  };
  const first = resolveCollisionEvent(damageState, 'barrier:7', physicsState, contact, porscheConfig);
  assert.equal(first.response.applied, true);
  assert.equal(first.damageResult.applied, true);
  const damageAfterFirstImpact = damageState.totalDamage;

  physicsState.velocityMps.z = 9; // repeated drive force while still touching
  advanceCollisionDamageStep(damageState, 1 / 120);
  const sustained = resolveCollisionEvent(damageState, 'barrier:7', physicsState, contact, porscheConfig);
  assert.equal(sustained.response.applied, true);
  assert.equal(sustained.damageResult.applied, false);
  assert.equal(damageState.totalDamage, damageAfterFirstImpact);

  advanceCollisionDamageStep(damageState, 0.4); // clear the contact and cooldown
  advanceCollisionDamageStep(damageState, 1 / 120);
  physicsState.velocityMps.z = 12;
  const reImpact = resolveCollisionEvent(damageState, 'barrier:7', physicsState, contact, porscheConfig);
  assert.equal(reImpact.damageResult.applied, true);
  assert.ok(damageState.totalDamage > damageAfterFirstImpact);
});

test('damage effects reduce power, tyre grip, suspension response and steering', () => {
  const state = createCollisionDamageState();
  resolveCollisionDamage(state, {
    impactEnergyJ: 700000,
    impactImpulseNs: 45000,
    contactPointLocal: { x: -0.98, z: 1.8 },
    impactedWheelIndices: [0]
  }, ferrariConfig);
  const effects = getCollisionDamageEffects(state);
  assert.ok(effects.enginePowerScale < 1);
  assert.ok(effects.steeringResponseScale < 1);
  assert.ok(effects.wheelSpringRateScale[0] < 1);
  assert.ok(effects.tyreGripScaleByWheel[0] < 1);
  assert.ok(effects.wheelAlignmentOffsetRad[0] !== 0);
  assert.equal(effects.headlightDamage, true);
  assert.equal(effects.engineSmoke, true);
});

test('reset clears every damage category, wheel fault and contact cooldown', () => {
  const state = createCollisionDamageState();
  resolveCollisionDamage(state, {
    impactEnergyJ: 500000,
    impactImpulseNs: 35000,
    contactPointLocal: { x: 0, z: 2.2 }
  }, ferrariConfig);
  advanceCollisionDamageStep(state, 1 / 120);
  registerCollisionContact(state, 'reset-me');
  resetCollisionDamageState(state);
  assert.equal(state.totalDamage, 0);
  assert.deepEqual(Object.values(state.categories), Array(DAMAGE_CATEGORIES.length).fill(0));
  assert.deepEqual(state.wheelDamage.suspension, [0, 0, 0, 0]);
  assert.deepEqual(state.wheelDamage.alignment, [0, 0, 0, 0]);
  assert.deepEqual(state.wheelDamage.tyres, [0, 0, 0, 0]);
  assert.deepEqual(state.wheelAlignmentOffsetRad, [0, 0, 0, 0]);
  assert.equal(state.contacts.size, 0);
  assert.equal(state.steeringBiasRad, 0);
});

test('contact point mapping returns the front face for a head-on collision', () => {
  const point = getVehicleContactPointLocal({ x: 0, z: -1 }, 0, 0.98, 2.2);
  assert.equal(point.x, 0);
  assert.equal(point.z, 2.2);
});

test('swept collision still detects fast barrier impacts without tunnelling', () => {
  const barrier = {
    id: 'test-barrier', kind: 'barrier-panel',
    center: { x: 0, y: 0.75, z: 4.2 },
    halfExtents: { x: 2.2, y: 0.75, z: 0.08 },
    yaw: 0, minY: 0, maxY: 1.5
  };
  const result = resolveVehicleAgainstTrackColliders({
    position: { x: 0, z: 12 },
    previousPosition: { x: 0, z: 0 },
    heading: 0,
    colliders: [barrier],
    sweepStep: 0.18
  });
  assert.equal(result.blocked, true);
  assert.equal(result.contact.colliderId, 'test-barrier');
  assert.equal(result.contact.swept, true);
  assert.ok(result.normal.z < 0);
  assert.ok(result.z < 2.2);
});


test('swept high-speed track-barrier contact produces an impact impulse and front damage', () => {
  const barrier = {
    id: 'high-speed-barrier', kind: 'barrier-panel',
    center: { x: 0, y: 0.75, z: 4.2 },
    halfExtents: { x: 2.2, y: 0.75, z: 0.08 },
    yaw: 0, minY: 0, maxY: 1.5
  };
  const collision = resolveVehicleAgainstTrackColliders({
    position: { x: 0, z: 12 }, previousPosition: { x: 0, z: 0 },
    heading: 0, colliders: [barrier], sweepStep: 0.18
  });
  const physicsState = makeCarState(ferrariConfig, { vz: 27 });
  const damageState = createCollisionDamageState();
  const normal = collision.normal;
  const point = getVehicleContactPointLocal(normal, 0, 0.98, 2.2);
  const event = resolveCollisionEvent(damageState, 'track:high-speed-barrier', physicsState, {
    normalX: normal.x, normalZ: normal.z, contactPointLocal: point,
    impactPosition: collision.contact.impactPosition,
    positionM: { x: 0, y: 0, z: collision.contact.impactPosition.z },
    restitution: 0.075, frictionCoefficient: 0.34
  }, ferrariConfig);
  assert.equal(event.response.applied, true);
  assert.ok(event.response.impactImpulseNs > 10000);
  assert.ok(damageState.categories.frontBody > 0);
  assert.ok(physicsState.velocityMps.z < 27);
});

test('vehicle passes beneath elevated traffic-light crossbar but collides with a ground-level pole', () => {
  const crossbar = {
    id: 'signal-crossbar', kind: 'traffic-light-overhead-crossbar',
    center: { x: 0, y: 2.15, z: 4 },
    halfExtents: { x: 5.4, y: 0.08, z: 0.08 },
    yaw: 0, minY: 2.07, maxY: 2.23
  };
  const pole = {
    id: 'signal-pole', kind: 'traffic-light-support-pole',
    center: { x: 1.2, y: 0.82, z: 4 },
    halfExtents: { x: 0.09, y: 0.82, z: 0.09 },
    yaw: 0, minY: 0, maxY: 1.64
  };
  const clear = resolveVehicleAgainstTrackColliders({
    position: { x: 0, z: 8 }, previousPosition: { x: 0, z: 0 },
    heading: 0, colliders: [crossbar]
  });
  const poleHit = resolveVehicleAgainstTrackColliders({
    position: { x: 1.2, z: 8 }, previousPosition: { x: 1.2, z: 0 },
    heading: 0, colliders: [pole]
  });
  assert.equal(clear.blocked, false);
  assert.equal(poleHit.blocked, true);
  assert.equal(poleHit.contact.colliderKind, 'traffic-light-support-pole');
});

test('game engine integrates impact impulses, component warnings and reset restoration', async () => {
  const source = await readFile(new URL('../engine/game-engine.js', import.meta.url), 'utf8');
  assert.match(source, /resolveCollisionEvent/);
  assert.match(source, /handleCollisionImpact\(`track:/);
  assert.match(source, /handleCollisionImpact\(`multiplayer:/);
  assert.match(source, /enginePowerScale/);
  assert.match(source, /wheelAlignmentOffsetRad/);
  assert.match(source, /restoreDamageHeadlightMaterials\(\)/);
  const resetStart = source.indexOf('function resetCar()');
  const resetEnd = source.indexOf('const MULTIPLAYER_CAR_HITBOXES', resetStart);
  const resetBlock = source.slice(resetStart, resetEnd);
  assert.match(resetBlock, /resetCollisionDamageState\(collisionDamageState\)/);
  assert.match(resetBlock, /damageSmokeGroup\.visible = false/);
  assert.match(resetBlock, /updateDamageReadout\(\)/);
  assert.doesNotMatch(source, /vehicleSpeed\s*\*=\s*step\s*===\s*0\s*\?\s*0\.22/);
  const markup = await readFile(new URL('../ui/js/markup.js', import.meta.url), 'utf8');
  assert.match(markup, /id="damageWarning"/);
});
