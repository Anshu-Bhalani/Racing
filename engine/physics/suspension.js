/**
 * Four-corner sprung-mass suspension model.
 *
 * Positive compression is wheel movement upward relative to the chassis.
 * Vehicle and wheel dimensions are SI metres, forces are newtons, and all
 * angular quantities are radians.  Road heights are supplied per wheel so
 * kerbs and uneven track meshes can act on each corner independently.
 */
export const SUSPENSION_STATUS = 'active-four-corner-sprung-mass';

const GRAVITY_MPS2 = 9.80665;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

function makeWheelState() {
  return {
    compressionM: 0,
    compressionRateMps: 0,
    travelM: 0,
    springForceN: 0,
    damperForceN: 0,
    bumpStopForceN: 0,
    antiRollForceN: 0,
    normalLoadN: 0,
    roadHeightM: 0,
    visualTravelM: 0,
    inContact: true
  };
}

export function createSuspensionState(wheelCount = 4) {
  const count = Math.max(0, Math.floor(finite(wheelCount, 4)));
  return {
    wheels: Array.from({ length: count }, makeWheelState),
    body: {
      heaveM: 0,
      heaveVelocityMps: 0,
      pitchRad: 0,
      pitchRateRadps: 0,
      pitchAccelerationRadps2: 0,
      rollRad: 0,
      rollRateRadps: 0,
      rollAccelerationRadps2: 0
    },
    meanRoadHeightM: 0,
    meanCompressionM: 0,
    totalNormalLoadN: 0,
    initialized: false
  };
}

export function resetSuspensionState(state) {
  if (!state) return createSuspensionState(4);
  state.wheels = Array.from({ length: state.wheels?.length || 4 }, makeWheelState);
  Object.assign(state.body, {
    heaveM: 0,
    heaveVelocityMps: 0,
    pitchRad: 0,
    pitchRateRadps: 0,
    pitchAccelerationRadps2: 0,
    rollRad: 0,
    rollRateRadps: 0,
    rollAccelerationRadps2: 0
  });
  state.meanRoadHeightM = 0;
  state.meanCompressionM = 0;
  state.totalNormalLoadN = 0;
  state.initialized = false;
  return state;
}

function integrateSecondOrder(current, velocity, target, naturalFrequencyHz, dampingRatio, dt) {
  const omega = 2 * Math.PI * Math.max(0.1, naturalFrequencyHz);
  const acceleration = omega * omega * (target - current) - 2 * dampingRatio * omega * velocity;
  const nextVelocity = velocity + acceleration * dt;
  const nextPosition = current + nextVelocity * dt;
  return { position: nextPosition, velocity: nextVelocity, acceleration };
}

function axleSpringConfig(suspension, front) {
  return {
    springRate: Math.max(1000, finite(front ? suspension.frontSpringRateNPerM : suspension.rearSpringRateNPerM, 100000)),
    damping: Math.max(0, finite(front ? suspension.frontDampingNsPerM : suspension.rearDampingNsPerM, 7000)),
    antiRoll: Math.max(0, finite(front ? suspension.frontAntiRollRateNPerM : suspension.rearAntiRollRateNPerM, 24000)),
    maxCompression: Math.max(0.025, finite(front ? suspension.frontMaxCompressionM : suspension.rearMaxCompressionM, 0.105)),
    maxDroop: Math.max(0.02, finite(front ? suspension.frontMaxDroopM : suspension.rearMaxDroopM, 0.075)),
    bumpStart: clamp(finite(front ? suspension.frontBumpStopStartM : suspension.rearBumpStopStartM, 0.085), 0.01, 0.95),
    bumpRate: Math.max(0, finite(front ? suspension.frontBumpStopRateNPerM : suspension.rearBumpStopRateNPerM, 900000))
  };
}

/**
 * Advance all four suspension corners and return the dynamic tyre normal loads.
 * The wheel list must use the original loaded wheel-rig order and measured
 * xM/zM positions. Each entry may optionally contain roadHeightM.
 */
export function stepSuspension(state, wheelInputs, vehicleConfig, dtSeconds, inputs = {}) {
  if (!state || !vehicleConfig) throw new TypeError('Suspension state and vehicle configuration are required.');
  const wheels = Array.isArray(wheelInputs) ? wheelInputs : [];
  if (wheels.length !== 4) throw new TypeError(`Four measured wheel positions are required; received ${wheels.length}.`);
  if (state.wheels.length !== wheels.length) state.wheels = Array.from({ length: wheels.length }, makeWheelState);

  const dt = clamp(finite(dtSeconds, 1 / 120), 1 / 1000, 0.05);
  const massKg = Math.max(1, finite(vehicleConfig.massKg, 1500));
  const suspension = vehicleConfig.suspension || {};
  const wheelbaseM = Math.max(0.5, finite(vehicleConfig.wheelbaseM, 2.6));
  const cgHeightM = Math.max(0.1, finite(vehicleConfig.centreOfGravityHeightM, 0.45));
  const frontFraction = clamp(finite(vehicleConfig.staticFrontWeightFraction, 0.42), 0.2, 0.8);
  const frontStaticAxleN = massKg * GRAVITY_MPS2 * frontFraction;
  const rearStaticAxleN = massKg * GRAVITY_MPS2 * (1 - frontFraction);
  const staticLoads = wheels.map(wheel => (wheel.front ? frontStaticAxleN : rearStaticAxleN) / 2);
  const roadHeights = wheels.map(wheel => finite(wheel.roadHeightM));
  const meanRoadHeightM = roadHeights.reduce((sum, height) => sum + height, 0) / roadHeights.length;

  const longitudinalAcceleration = finite(inputs.longitudinalAccelerationMps2);
  const lateralAcceleration = finite(inputs.lateralAccelerationMps2);
  const longitudinalTransferN = massKg * longitudinalAcceleration * cgHeightM / wheelbaseM;
  const frontTrackM = Math.max(0.8, finite(vehicleConfig.trackWidthFrontM, 1.65));
  const rearTrackM = Math.max(0.8, finite(vehicleConfig.trackWidthRearM, 1.65));
  const meanTrackM = (frontTrackM + rearTrackM) * 0.5;
  const lateralTransferN = massKg * Math.abs(lateralAcceleration) * cgHeightM / meanTrackM;
  const frontRollShare = clamp(finite(suspension.frontRollStiffnessFraction, 0.52), 0.25, 0.75);

  const speedMps = Math.max(0, finite(inputs.speedMps));
  const aero = vehicleConfig.aerodynamics || {};
  const fallbackDownforceN = 0.5 * 1.225 * speedMps * speedMps *
    Math.max(0, finite(aero.downforceCoefficient)) *
    Math.max(0, finite(aero.referenceAreaM2 || aero.frontalAreaM2));
  const downforceN = Math.max(0, finite(inputs.aerodynamicDownforceN, fallbackDownforceN));
  const frontDownforceFraction = clamp(finite(inputs.frontDownforceN, downforceN *
    clamp(finite(aero.frontDownforceFraction, frontFraction), 0.1, 0.9)) / Math.max(1e-6, downforceN), 0.1, 0.9);
  const frontDownforceN = Math.max(0, finite(inputs.frontDownforceN, downforceN * frontDownforceFraction));
  const rearDownforceN = Math.max(0, finite(inputs.rearDownforceN, downforceN - frontDownforceN));

  const targetLoads = wheels.map((wheel, index) => {
    const axleBase = wheel.front
      ? frontStaticAxleN / 2 - longitudinalTransferN / 2
      : rearStaticAxleN / 2 + longitudinalTransferN / 2;
    const share = wheel.front ? frontRollShare : 1 - frontRollShare;
    const sideTransfer = lateralTransferN * share / 2;
    // With positive body-lateral acceleration the left-hand tyres are the
    // outside tyres and gain normal load.
    const sideDelta = -Math.sign(lateralAcceleration) * Math.sign(finite(wheel.xM)) * sideTransfer;
    const downforceShare = wheel.front ? frontDownforceN / 2 : rearDownforceN / 2;
    return Math.max(0, axleBase + sideDelta + downforceShare);
  });

  const axleConfigs = wheels.map((wheel, index) => {
    const axle = axleSpringConfig(suspension, Boolean(wheel.front));
    const springScale = clamp(finite(inputs.wheelSpringRateScale?.[index], 1), 0.45, 1.05);
    const dampingScale = clamp(finite(inputs.wheelDampingScale?.[index], 1), 0.55, 1.05);
    return {
      ...axle,
      springRate: axle.springRate * springScale,
      damping: axle.damping * dampingScale
    };
  });
  const targetCompression = wheels.map((wheel, index) => {
    const springRate = axleConfigs[index].springRate;
    // Road height relative to the mean acts as wheel input; load transfer
    // changes the spring deflection from its static ride-height equilibrium.
    return clamp((targetLoads[index] - staticLoads[index]) / springRate +
      (roadHeights[index] - meanRoadHeightM),
    -axleConfigs[index].maxDroop, axleConfigs[index].maxCompression);
  });

  const unsprungMassKg = Math.max(18, finite(suspension.unsprungMassPerWheelKg, 42));
  const wheelTelemetry = state.wheels;
  for (let index = 0; index < wheelTelemetry.length; index++) {
    const wheelState = wheelTelemetry[index];
    const axle = axleConfigs[index];
    const acceleration = (axle.springRate * (targetCompression[index] - wheelState.compressionM) -
      axle.damping * wheelState.compressionRateMps) / unsprungMassKg;
    wheelState.compressionRateMps += acceleration * dt;
    wheelState.compressionM += wheelState.compressionRateMps * dt;
    if (wheelState.compressionM >= axle.maxCompression) {
      wheelState.compressionM = axle.maxCompression;
      wheelState.compressionRateMps = Math.min(0, wheelState.compressionRateMps);
    } else if (wheelState.compressionM <= -axle.maxDroop) {
      wheelState.compressionM = -axle.maxDroop;
      wheelState.compressionRateMps = Math.max(0, wheelState.compressionRateMps);
    }

    const compression = wheelState.compressionM;
    const bumpExcess = Math.max(0, compression - axle.bumpStart);
    wheelState.springForceN = staticLoads[index] + axle.springRate * compression;
    wheelState.damperForceN = axle.damping * wheelState.compressionRateMps;
    wheelState.bumpStopForceN = axle.bumpRate * bumpExcess * bumpExcess;
    wheelState.roadHeightM = roadHeights[index];
    wheelState.travelM = compression;
    wheelState.inContact = true;
  }

  // Anti-roll bars transfer load across each axle without changing axle load.
  const antiRollForces = Array(wheels.length).fill(0);
  for (const front of [true, false]) {
    const axleIndices = wheels.map((wheel, index) => wheel.front === front ? index : -1).filter(index => index >= 0);
    if (axleIndices.length !== 2) continue;
    const leftIndex = axleIndices.find(index => finite(wheels[index].xM) < 0);
    const rightIndex = axleIndices.find(index => finite(wheels[index].xM) >= 0);
    if (leftIndex === undefined || rightIndex === undefined) continue;
    const antiRollRate = axleConfigs[leftIndex].antiRoll;
    const deltaCompression = wheelTelemetry[leftIndex].compressionM - wheelTelemetry[rightIndex].compressionM;
    const transfer = clamp(antiRollRate * deltaCompression,
      -Math.min(targetLoads[leftIndex], targetLoads[rightIndex]) * 0.45,
      Math.min(targetLoads[leftIndex], targetLoads[rightIndex]) * 0.45);
    antiRollForces[leftIndex] = -transfer;
    antiRollForces[rightIndex] = transfer;
  }

  const rawLoads = wheels.map((wheel, index) => {
    const axle = axleConfigs[index];
    const telemetry = wheelTelemetry[index];
    telemetry.antiRollForceN = antiRollForces[index];
    return Math.max(0,
      telemetry.springForceN + telemetry.damperForceN +
      telemetry.bumpStopForceN + telemetry.antiRollForceN);
  });

  // Maintain vertical force balance while preserving the spring/ARB load
  // distribution. Downforce is included in the total tyre normal load.
  const desiredTotalLoadN = massKg * GRAVITY_MPS2 + downforceN;
  const rawTotal = rawLoads.reduce((sum, load) => sum + load, 0);
  const loadScale = rawTotal > 1 ? desiredTotalLoadN / rawTotal : 0;
  const normalLoadsN = rawLoads.map((load, index) => {
    const normalLoad = load * loadScale;
    wheelTelemetry[index].normalLoadN = normalLoad;
    wheelTelemetry[index].inContact = normalLoad > 50;
    return normalLoad;
  });

  const meanCompressionM = wheelTelemetry.reduce((sum, wheel) => sum + wheel.compressionM, 0) / wheelTelemetry.length;
  const frontIndices = wheels.map((wheel, index) => wheel.front ? index : -1).filter(index => index >= 0);
  const rearIndices = wheels.map((wheel, index) => !wheel.front ? index : -1).filter(index => index >= 0);
  const leftIndices = wheels.map((wheel, index) => finite(wheel.xM) < 0 ? index : -1).filter(index => index >= 0);
  const rightIndices = wheels.map((wheel, index) => finite(wheel.xM) >= 0 ? index : -1).filter(index => index >= 0);
  const average = (indices) => indices.length
    ? indices.reduce((sum, index) => sum + wheelTelemetry[index].compressionM, 0) / indices.length
    : 0;
  const frontCompression = average(frontIndices);
  const rearCompression = average(rearIndices);
  const leftCompression = average(leftIndices);
  const rightCompression = average(rightIndices);
  const frontZ = frontIndices.reduce((sum, index) => sum + finite(wheels[index].zM), 0) / Math.max(1, frontIndices.length);
  const rearZ = rearIndices.reduce((sum, index) => sum + finite(wheels[index].zM), 0) / Math.max(1, rearIndices.length);
  const measuredWheelbase = Math.max(0.5, Math.abs(frontZ - rearZ) || wheelbaseM);
  const measuredTrack = Math.max(0.8, (frontTrackM + rearTrackM) / 2);
  const pitchTargetRad = clamp(-(rearCompression - frontCompression) / measuredWheelbase, -0.12, 0.12);
  const rollTargetRad = clamp((leftCompression - rightCompression) / measuredTrack, -0.14, 0.14);

  const body = state.body;
  const heaveTargetM = meanRoadHeightM - meanCompressionM;
  const heave = integrateSecondOrder(body.heaveM, body.heaveVelocityMps, heaveTargetM,
    finite(suspension.heaveNaturalFrequencyHz, 8), finite(suspension.bodyDampingRatio, 0.92), dt);
  const pitch = integrateSecondOrder(body.pitchRad, body.pitchRateRadps, pitchTargetRad,
    finite(suspension.pitchNaturalFrequencyHz, 7), finite(suspension.bodyDampingRatio, 0.95), dt);
  const roll = integrateSecondOrder(body.rollRad, body.rollRateRadps, rollTargetRad,
    finite(suspension.rollNaturalFrequencyHz, 8), finite(suspension.bodyDampingRatio, 0.95), dt);

  body.heaveM = clamp(heave.position, -0.25, 0.4);
  body.heaveVelocityMps = clamp(heave.velocity, -3, 3);
  body.pitchRad = clamp(pitch.position, -0.10, 0.10);
  body.pitchRateRadps = clamp(pitch.velocity, -2.5, 2.5);
  body.pitchAccelerationRadps2 = pitch.acceleration;
  body.rollRad = clamp(roll.position, -0.12, 0.12);
  body.rollRateRadps = clamp(roll.velocity, -2.5, 2.5);
  body.rollAccelerationRadps2 = roll.acceleration;

  state.meanRoadHeightM = meanRoadHeightM;
  state.meanCompressionM = meanCompressionM;
  state.totalNormalLoadN = normalLoadsN.reduce((sum, load) => sum + load, 0);
  state.initialized = true;

  // Visual correction is applied against the chassis pose in the render
  // layer. This estimate is useful to telemetry and bounded by each damper's
  // available travel; it does not alter tyre force calculations.
  wheelTelemetry.forEach((wheel, index) => {
    const axle = axleConfigs[index];
    wheel.visualTravelM = clamp(wheel.compressionM,
      -axle.maxDroop, axle.maxCompression);
  });

  return {
    implemented: true,
    state,
    normalLoadsN,
    downforceN,
    body,
    diagnostics: {
      meanRoadHeightM,
      meanCompressionM,
      longitudinalTransferN,
      lateralTransferN,
      downforceN,
      normalLoadsN,
      frontCompressionM: frontCompression,
      rearCompressionM: rearCompression,
      leftCompressionM: leftCompression,
      rightCompressionM: rightCompression,
      pitchTargetRad,
      rollTargetRad,
      pitchRad: body.pitchRad,
      rollRad: body.rollRad,
      wheelTravelM: wheelTelemetry.map(wheel => wheel.travelM),
      bumpStopForceN: wheelTelemetry.map(wheel => wheel.bumpStopForceN),
      antiRollForceN: wheelTelemetry.map(wheel => wheel.antiRollForceN)
    }
  };
}
