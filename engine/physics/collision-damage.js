/**
 * Impact-based collision response and persistent component damage.
 *
 * The vehicle state uses body-local velocities (x = lateral, z = forward),
 * while collision normals are supplied in world X/Z coordinates. Impulses are
 * resolved at a local contact lever arm, including yaw inertia. Track objects
 * are treated as static bodies; multiplayer contacts may supply a second
 * network-driven body so the effective mass is shared symmetrically.
 */
export const COLLISION_DAMAGE_STATUS = 'active-impact-impulse-contact-tracking-and-component-damage';

export const DAMAGE_CATEGORIES = Object.freeze([
  'frontBody',
  'rearBody',
  'leftSide',
  'rightSide',
  'suspension',
  'wheelAlignment',
  'tyres',
  'engine',
  'steering'
]);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const ZERO_WHEEL_DAMAGE = () => [0, 0, 0, 0];

function freshContactLedger() {
  return new Map();
}

export function createCollisionDamageState() {
  return {
    categories: Object.fromEntries(DAMAGE_CATEGORIES.map(category => [category, 0])),
    wheelDamage: {
      suspension: ZERO_WHEEL_DAMAGE(),
      alignment: ZERO_WHEEL_DAMAGE(),
      tyres: ZERO_WHEEL_DAMAGE()
    },
    wheelAlignmentOffsetRad: [0, 0, 0, 0],
    steeringBiasRad: 0,
    totalDamage: 0,
    lastImpactImpulseNs: 0,
    lastImpactEnergyJ: 0,
    lastImpactPositionM: null,
    lastImpactRegion: null,
    lastImpactSeverity: 0,
    simulationTimeSeconds: 0,
    stepIndex: 0,
    contacts: freshContactLedger(),
    disabled: false
  };
}

export function resetCollisionDamageState(state) {
  const fresh = createCollisionDamageState();
  if (!state) return fresh;
  Object.assign(state, fresh);
  return state;
}

/** Repair component and individual wheel damage during a stationary pit service. */
export function repairCollisionDamageState(state, repairPoints = 0) {
  if (!state) return 0;
  const amount = Math.max(0, finite(repairPoints));
  if (amount <= 0) return 0;
  const before = DAMAGE_CATEGORIES.reduce((sum, category) => sum + finite(state.categories?.[category]), 0);
  const oldSteering = finite(state.categories?.steering);
  const oldAlignment = finite(state.categories?.wheelAlignment);
  for (const category of DAMAGE_CATEGORIES) {
    state.categories[category] = clamp(finite(state.categories[category]) - amount, 0, 100);
  }
  for (const key of ['suspension', 'alignment', 'tyres']) {
    if (!Array.isArray(state.wheelDamage?.[key])) continue;
    state.wheelDamage[key] = state.wheelDamage[key].map(value => clamp(finite(value) - amount, 0, 100));
  }
  const steeringRatio = oldSteering > 1e-6 ? finite(state.categories.steering) / oldSteering : 0;
  const alignmentRatio = oldAlignment > 1e-6 ? finite(state.categories.wheelAlignment) / oldAlignment : 0;
  state.steeringBiasRad = finite(state.steeringBiasRad) * steeringRatio;
  state.wheelAlignmentOffsetRad = (state.wheelAlignmentOffsetRad || [0, 0, 0, 0]).map(value => finite(value) * alignmentRatio);
  state.totalDamage = clamp(
    DAMAGE_CATEGORIES.reduce((sum, category) => sum + finite(state.categories[category]), 0),
    0,
    100
  );
  const after = DAMAGE_CATEGORIES.reduce((sum, category) => sum + finite(state.categories[category]), 0);
  return Math.max(0, before - after);
}

/** Advance contact episode bookkeeping once per fixed physics tick. */
export function advanceCollisionDamageStep(state, dtSeconds) {
  if (!state) return;
  state.simulationTimeSeconds += Math.max(0, finite(dtSeconds));
  state.stepIndex += 1;
  for (const [key, contact] of state.contacts) {
    if (state.stepIndex - contact.lastSeenStep > 240) state.contacts.delete(key);
  }
}

/**
 * Returns true only on a new contact episode after the re-impact cooldown.
 * Physical impulses can still be resolved on every tick while the contact is
 * active, but damage is registered only once for a sustained contact.
 */
export function registerCollisionContact(state, contactKey, cooldownSeconds = 0.32) {
  if (!state || !contactKey) return false;
  const key = String(contactKey);
  const existing = state.contacts.get(key);
  const isNewEpisode = !existing || state.stepIndex - existing.lastSeenStep > 1;
  const cooldownElapsed = !existing ||
    state.simulationTimeSeconds - existing.lastImpactTime >= Math.max(0, cooldownSeconds);
  const shouldApplyDamage = isNewEpisode && cooldownElapsed;
  const entry = existing || { lastImpactTime: -Infinity, lastSeenStep: -1, impactCount: 0 };
  entry.lastSeenStep = state.stepIndex;
  if (shouldApplyDamage) {
    entry.lastImpactTime = state.simulationTimeSeconds;
    entry.impactCount += 1;
  }
  state.contacts.set(key, entry);
  return shouldApplyDamage;
}

function axesForHeading(headingRad) {
  const cosine = Math.cos(finite(headingRad));
  const sine = Math.sin(finite(headingRad));
  return {
    right: { x: cosine, z: -sine },
    forward: { x: sine, z: cosine }
  };
}

function bodyToWorldVelocity(body, headingRad) {
  const axes = axesForHeading(headingRad);
  const vx = finite(body?.velocityMps?.x);
  const vz = finite(body?.velocityMps?.z);
  return {
    x: axes.right.x * vx + axes.forward.x * vz,
    z: axes.right.z * vx + axes.forward.z * vz
  };
}

function worldToBodyVelocity(worldVelocity, headingRad) {
  const axes = axesForHeading(headingRad);
  return {
    x: worldVelocity.x * axes.right.x + worldVelocity.z * axes.right.z,
    z: worldVelocity.x * axes.forward.x + worldVelocity.z * axes.forward.z
  };
}

function localLeverToWorld(lever, headingRad) {
  const axes = axesForHeading(headingRad);
  return {
    x: axes.right.x * finite(lever?.x) + axes.forward.x * finite(lever?.z),
    z: axes.right.z * finite(lever?.x) + axes.forward.z * finite(lever?.z)
  };
}

function contactPointVelocity(bodyVelocity, yawRate, leverWorld) {
  // Positive yaw rotates the forward axis toward vehicle-right.
  return {
    x: bodyVelocity.x + yawRate * leverWorld.z,
    z: bodyVelocity.z - yawRate * leverWorld.x
  };
}

function impulseMomentArm(leverWorld, directionWorld) {
  // Y component of r x J in the simulator's X-right/Z-forward coordinates.
  return leverWorld.z * directionWorld.x - leverWorld.x * directionWorld.z;
}

/**
 * Find the approximate body contact point on a tapered/rectangular vehicle
 * footprint. The point is expressed in vehicle-local metres.
 */
export function getVehicleContactPointLocal(normalWorld, headingRad, halfWidthM = 0.98, halfLengthM = 2.2) {
  const axes = axesForHeading(headingRad);
  const nx = finite(normalWorld?.x);
  const nz = finite(normalWorld?.z);
  const localNormalX = nx * axes.right.x + nz * axes.right.z;
  const localNormalZ = nx * axes.forward.x + nz * axes.forward.z;
  const width = Math.max(0.1, finite(halfWidthM, 0.98));
  const length = Math.max(0.1, finite(halfLengthM, 2.2));
  const localX = Math.abs(localNormalX) < 0.2 ? 0 : clamp(-Math.sign(localNormalX) * width, -width, width);
  const localZ = Math.abs(localNormalZ) < 0.2 ? 0 : clamp(-Math.sign(localNormalZ) * length, -length, length);
  return { x: localX, z: localZ, normalLocalX: localNormalX, normalLocalZ: localNormalZ };
}

function bodyInverseEffectiveMass(body, massKg, inertiaKgM2, leverWorld, directionWorld) {
  const mass = Math.max(1, finite(massKg, 1500));
  const inertia = Math.max(1, finite(inertiaKgM2, 2500));
  const momentArm = impulseMomentArm(leverWorld, directionWorld);
  return 1 / mass + momentArm * momentArm / inertia;
}

/**
 * Resolve a collision impulse on the local vehicle. `normalX/Z` point from
 * the obstacle/other vehicle toward the local vehicle. The function returns
 * zero impulse when the bodies are separating or only resting in contact.
 */
export function resolveCollisionImpulse(physicsState, contact, vehicleConfig, otherBody = null) {
  if (!physicsState?.velocityMps || !vehicleConfig) {
    throw new TypeError('Vehicle physics state and configuration are required for collision response.');
  }
  let normalX = finite(contact?.normalX);
  let normalZ = finite(contact?.normalZ);
  const normalLength = Math.hypot(normalX, normalZ);
  if (normalLength < 1e-8) {
    return { applied: false, closingSpeedMps: 0, normalImpulseNs: 0, tangentialImpulseNs: 0, impactImpulseNs: 0, impactEnergyJ: 0 };
  }
  normalX /= normalLength;
  normalZ /= normalLength;
  const normal = { x: normalX, z: normalZ };
  const tangent = { x: -normalZ, z: normalX };
  const headingRad = finite(physicsState.headingRad);
  const localLever = contact.contactPointLocal || getVehicleContactPointLocal(
    normal,
    headingRad,
    contact.halfWidthM,
    contact.halfLengthM
  );
  const localLeverWorld = localLeverToWorld(localLever, headingRad);
  const localBodyVelocity = bodyToWorldVelocity(physicsState, headingRad);
  const localPointVelocity = contactPointVelocity(localBodyVelocity, finite(physicsState.yawRateRadps), localLeverWorld);

  let otherPointVelocity = { x: 0, z: 0 };
  let otherInvMassNormal = 0;
  let otherInvMassTangent = 0;
  if (otherBody) {
    const otherHeading = finite(otherBody.headingRad);
    const otherLever = otherBody.contactPointLocal || getVehicleContactPointLocal(
      { x: -normalX, z: -normalZ },
      otherHeading,
      otherBody.halfWidthM,
      otherBody.halfLengthM
    );
    const otherLeverWorld = localLeverToWorld(otherLever, otherHeading);
    const otherVelocity = otherBody.velocityWorld || bodyToWorldVelocity(otherBody, otherHeading);
    otherPointVelocity = contactPointVelocity(otherVelocity, finite(otherBody.yawRateRadps), otherLeverWorld);
    otherInvMassNormal = bodyInverseEffectiveMass(
      otherBody,
      otherBody.massKg,
      otherBody.yawInertiaKgM2,
      otherLeverWorld,
      normal
    );
    otherInvMassTangent = bodyInverseEffectiveMass(
      otherBody,
      otherBody.massKg,
      otherBody.yawInertiaKgM2,
      otherLeverWorld,
      tangent
    );
  }

  const relativeVelocity = {
    x: localPointVelocity.x - otherPointVelocity.x,
    z: localPointVelocity.z - otherPointVelocity.z
  };
  const normalVelocity = relativeVelocity.x * normalX + relativeVelocity.z * normalZ;
  const closingSpeedMps = Math.max(0, -normalVelocity);
  const noImpulse = {
    applied: false,
    closingSpeedMps,
    normalImpulseNs: 0,
    tangentialImpulseNs: 0,
    impactImpulseNs: 0,
    impactEnergyJ: 0,
    impactSeverity: 0,
    collisionVelocityWorld: { ...relativeVelocity },
    collisionDirectionWorld: { x: 0, z: 0 },
    collisionNormalWorld: { ...normal },
    contactPointLocal: { x: finite(localLever.x), z: finite(localLever.z) },
    normal: { ...normal }
  };
  if (closingSpeedMps < Math.max(0.05, finite(contact.minimumClosingSpeedMps, 0.18))) return noImpulse;

  const localInvMassNormal = bodyInverseEffectiveMass(
    physicsState,
    vehicleConfig.massKg,
    vehicleConfig.yawInertiaKgM2,
    localLeverWorld,
    normal
  );
  const inverseMassNormal = localInvMassNormal + otherInvMassNormal;
  if (inverseMassNormal <= 1e-12) return noImpulse;

  const restitution = clamp(finite(contact.restitution, 0.08), 0, 0.35);
  const normalImpulseNs = (1 + restitution) * closingSpeedMps / inverseMassNormal;
  const tangentVelocity = relativeVelocity.x * tangent.x + relativeVelocity.z * tangent.z;
  const localInvMassTangent = bodyInverseEffectiveMass(
    physicsState,
    vehicleConfig.massKg,
    vehicleConfig.yawInertiaKgM2,
    localLeverWorld,
    tangent
  );
  const inverseMassTangent = localInvMassTangent + otherInvMassTangent;
  const rawTangentImpulse = inverseMassTangent > 1e-12 ? -tangentVelocity / inverseMassTangent : 0;
  const frictionCoefficient = clamp(finite(contact.frictionCoefficient, 0.32), 0, 1.2);
  const tangentialImpulseNs = clamp(
    rawTangentImpulse,
    -frictionCoefficient * normalImpulseNs,
    frictionCoefficient * normalImpulseNs
  );

  const impulseWorld = {
    x: normalX * normalImpulseNs + tangent.x * tangentialImpulseNs,
    z: normalZ * normalImpulseNs + tangent.z * tangentialImpulseNs
  };
  const massKg = Math.max(1, finite(vehicleConfig.massKg, 1500));
  const nextWorldVelocity = {
    x: localBodyVelocity.x + impulseWorld.x / massKg,
    z: localBodyVelocity.z + impulseWorld.z / massKg
  };
  const nextBodyVelocity = worldToBodyVelocity(nextWorldVelocity, headingRad);
  const deltaVelocityWorld = {
    x: nextWorldVelocity.x - localBodyVelocity.x,
    z: nextWorldVelocity.z - localBodyVelocity.z
  };
  physicsState.velocityMps.x = nextBodyVelocity.x;
  physicsState.velocityMps.z = nextBodyVelocity.z;

  const yawInertia = Math.max(1, finite(vehicleConfig.yawInertiaKgM2, massKg * 1.7));
  const yawImpulse = localLeverWorld.z * impulseWorld.x - localLeverWorld.x * impulseWorld.z;
  const deltaYawRateRadps = yawImpulse / yawInertia;
  physicsState.yawRateRadps = finite(physicsState.yawRateRadps) + deltaYawRateRadps;

  const totalImpulse = Math.hypot(normalImpulseNs, tangentialImpulseNs);
  const effectiveMassKg = 1 / inverseMassNormal;
  const impactEnergyJ = 0.5 * effectiveMassKg * closingSpeedMps * closingSpeedMps;
  const relativeSpeedMps = Math.hypot(relativeVelocity.x, relativeVelocity.z);
  const collisionDirectionWorld = relativeSpeedMps > 1e-8
    ? { x: relativeVelocity.x / relativeSpeedMps, z: relativeVelocity.z / relativeSpeedMps }
    : { x: 0, z: 0 };
  const severityReferenceJ = Math.max(1000, finite(vehicleConfig.collisionDamage?.severeImpactEnergyJ, 180000));
  return {
    applied: true,
    closingSpeedMps,
    collisionVelocityWorld: { ...relativeVelocity },
    collisionDirectionWorld,
    collisionNormalWorld: { ...normal },
    normalImpulseNs,
    tangentialImpulseNs,
    impactImpulseNs: totalImpulse,
    impactEnergyJ,
    impactSeverity: clamp(impactEnergyJ / severityReferenceJ, 0, 1),
    effectiveMassKg,
    deltaVelocityWorld,
    deltaYawRateRadps,
    contactPointLocal: { x: finite(localLever.x), z: finite(localLever.z) },
    normal: { ...normal },
    impulseWorld,
    yawImpulseNmSeconds: yawImpulse
  };
}

/**
 * Resolve one physical impact and gate component damage by contact episode.
 * The returned impulse can be applied every physics tick while overlapping,
 * but damage is only recorded for the first real impact in that episode.
 */
export function resolveCollisionEvent(state, contactKey, physicsState, contact, vehicleConfig, otherBody = null) {
  const response = resolveCollisionImpulse(physicsState, contact, vehicleConfig, otherBody);
  if (!response.applied) {
    return { response, damageEpisode: false, damageResult: { implemented: true, applied: false, damagePoints: 0, state } };
  }
  const damageEpisode = registerCollisionContact(state, contactKey);
  const damageResult = damageEpisode
    ? resolveCollisionDamage(state, {
      ...contact,
      ...response,
      positionM: contact?.positionM,
      impactEnergyJ: response.impactEnergyJ,
      impactImpulseNs: response.impactImpulseNs
    }, vehicleConfig)
    : { implemented: true, applied: false, damagePoints: 0, state };
  return { response, damageEpisode, damageResult };
}

function classifyImpactRegion(contact) {
  const x = finite(contact?.contactPointLocal?.x);
  const z = finite(contact?.contactPointLocal?.z);
  const halfWidth = Math.max(0.1, finite(contact?.halfWidthM, 0.98));
  const halfLength = Math.max(0.1, finite(contact?.halfLengthM, 2.2));
  const normalizedX = Math.abs(x) / halfWidth;
  const normalizedZ = Math.abs(z) / halfLength;
  if (normalizedZ >= normalizedX * 0.72 && z >= halfLength * 0.32) return 'front';
  if (normalizedZ >= normalizedX * 0.72 && z <= -halfLength * 0.32) return 'rear';
  return x < 0 ? 'left' : 'right';
}

function impactCategoryShares(region) {
  if (region === 'front') {
    return { frontBody: 0.51, suspension: 0.12, wheelAlignment: 0.1, tyres: 0.08, steering: 0.05, engine: 0.14 };
  }
  if (region === 'rear') {
    return { rearBody: 0.58, suspension: 0.12, wheelAlignment: 0.1, tyres: 0.08, engine: 0.12 };
  }
  if (region === 'left') {
    return { leftSide: 0.58, suspension: 0.13, wheelAlignment: 0.11, tyres: 0.08, steering: 0.07, engine: 0.03 };
  }
  return { rightSide: 0.58, suspension: 0.13, wheelAlignment: 0.11, tyres: 0.08, steering: 0.07, engine: 0.03 };
}

function chooseImpactedWheels(contact, region) {
  if (Array.isArray(contact?.impactedWheelIndices) && contact.impactedWheelIndices.length) {
    return [...new Set(contact.impactedWheelIndices.map(index => clamp(Math.round(index), 0, 3)))];
  }
  const x = finite(contact?.contactPointLocal?.x);
  const front = region === 'front' || (region !== 'rear' && finite(contact?.contactPointLocal?.z) > 0);
  const leftIndex = front ? 0 : 2;
  const rightIndex = front ? 1 : 3;
  return [x < 0 ? leftIndex : rightIndex];
}

/** Convert an impact energy into per-area damage while retaining category data. */
export function resolveCollisionDamage(state, contact, vehicleConfig) {
  if (!state || !contact || !vehicleConfig) throw new TypeError('Damage state, impact contact and vehicle config are required.');
  const energyJ = Math.max(0, finite(contact.impactEnergyJ));
  const impulseNs = Math.max(0, finite(contact.impactImpulseNs));
  if (energyJ < Math.max(180, finite(contact.minimumDamageEnergyJ, 450)) || impulseNs < 1) {
    return { implemented: true, applied: false, damagePoints: 0, state };
  }

  // Saturating energy curve: small parking taps remain cosmetic, while a
  // genuinely high-energy impact can damage several systems without instantly
  // setting every category to 100 percent.
  const damagePoints = clamp(46 * (1 - Math.exp(-energyJ / 125000)), 0, 46);
  const region = classifyImpactRegion(contact);
  const shares = impactCategoryShares(region);
  for (const [category, share] of Object.entries(shares)) {
    state.categories[category] = clamp(
      finite(state.categories[category]) + damagePoints * share,
      0,
      100
    );
  }

  const wheelIndices = chooseImpactedWheels(contact, region);
  const wheelShare = 1 / wheelIndices.length;
  const suspensionPoints = damagePoints * (shares.suspension || 0) * 1.25 * wheelShare;
  const alignmentPoints = damagePoints * (shares.wheelAlignment || 0) * 1.45 * wheelShare;
  const tyrePoints = damagePoints * (shares.tyres || 0) * 1.4 * wheelShare;
  const x = finite(contact.contactPointLocal?.x);
  const alignmentDirection = Math.sign(x || (region === 'left' ? -1 : 1));
  for (const index of wheelIndices) {
    state.wheelDamage.suspension[index] = clamp(state.wheelDamage.suspension[index] + suspensionPoints, 0, 100);
    state.wheelDamage.alignment[index] = clamp(state.wheelDamage.alignment[index] + alignmentPoints, 0, 100);
    state.wheelDamage.tyres[index] = clamp(state.wheelDamage.tyres[index] + tyrePoints, 0, 100);
    const steeringOffset = alignmentDirection * alignmentPoints * 0.00055;
    state.wheelAlignmentOffsetRad[index] = clamp(state.wheelAlignmentOffsetRad[index] + steeringOffset, -0.055, 0.055);
  }
  if (region === 'left' || region === 'right') {
    const sideSign = region === 'left' ? -1 : 1;
    state.steeringBiasRad = clamp(
      state.steeringBiasRad + sideSign * damagePoints * 0.00035,
      -0.045,
      0.045
    );
  }

  state.totalDamage = clamp(
    DAMAGE_CATEGORIES.reduce((sum, category) => sum + finite(state.categories[category]), 0),
    0,
    100
  );
  state.lastImpactImpulseNs = impulseNs;
  state.lastImpactEnergyJ = energyJ;
  state.lastImpactPositionM = contact.positionM
    ? { x: finite(contact.positionM.x), y: finite(contact.positionM.y), z: finite(contact.positionM.z) }
    : null;
  state.lastImpactRegion = region;
  state.lastImpactSeverity = clamp(damagePoints / 46, 0, 1);
  return { implemented: true, applied: true, damagePoints, region, wheelIndices, state };
}

/** Damage-derived modifiers consumed by powertrain, suspension, tyres and steering. */
export function getCollisionDamageEffects(state) {
  const categories = state?.categories || {};
  const wheelDamage = state?.wheelDamage || {};
  const engine = clamp(finite(categories.engine), 0, 100);
  const steering = clamp(finite(categories.steering), 0, 100);
  const suspension = clamp(finite(categories.suspension), 0, 100);
  const alignment = clamp(finite(categories.wheelAlignment), 0, 100);
  const tyres = clamp(finite(categories.tyres), 0, 100);
  const suspensionByWheel = Array.from({ length: 4 }, (_, index) => clamp(finite(wheelDamage.suspension?.[index]), 0, 100));
  const alignmentByWheel = Array.from({ length: 4 }, (_, index) => clamp(finite(wheelDamage.alignment?.[index]), 0, 100));
  const tyresByWheel = Array.from({ length: 4 }, (_, index) => clamp(finite(wheelDamage.tyres?.[index]), 0, 100));
  const meanWheelDamage = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const vibrationDamage = clamp(
    (meanWheelDamage(suspensionByWheel) * 0.38 + meanWheelDamage(alignmentByWheel) * 0.34 + meanWheelDamage(tyresByWheel) * 0.28) / 100,
    0,
    1
  );
  return {
    enginePowerScale: clamp(1 - engine * 0.0062, 0.38, 1),
    steeringResponseScale: clamp(1 - steering * 0.0034 - alignment * 0.0011, 0.48, 1),
    steeringBiasRad: clamp(finite(state?.steeringBiasRad), -0.045, 0.045),
    wheelAlignmentOffsetRad: Array.from({ length: 4 }, (_, index) => clamp(finite(state?.wheelAlignmentOffsetRad?.[index]), -0.055, 0.055)),
    wheelSpringRateScale: suspensionByWheel.map(value => clamp(1 - value * 0.0038, 0.58, 1)),
    wheelDampingScale: suspensionByWheel.map(value => clamp(1 - value * 0.0025, 0.68, 1)),
    tyreGripScaleByWheel: tyresByWheel.map(value => clamp(1 - value * 0.0052 - tyres * 0.0011, 0.38, 1)),
    vibrationScale: vibrationDamage,
    engineSmoke: engine >= 6,
    headlightDamage: finite(categories.frontBody) >= 8,
    warningCategories: DAMAGE_CATEGORIES.filter(category => finite(categories[category]) >= 8)
  };
}
