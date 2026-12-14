/** Four-wheel chassis force and yaw integration in SI units. */
import { evaluateTyrePhysics, createTyrePhysicsState } from './tyre-physics.js';
import { createBrakingState, stepBraking } from './braking.js';
import { createSuspensionState, resetSuspensionState, stepSuspension } from './suspension.js';
import { applyLimitedSlipDifferential, createDifferentialState } from './differential.js';
import { createDriverAssistState, stepDriverAssists } from './driver-assists.js';
import { evaluateAerodynamics } from './aerodynamics.js';
import { createWeatherState, stepWeatherState, evaluateRoadSurface } from './road-surfaces.js';

export const VEHICLE_DYNAMICS_STATUS = 'active-four-wheel-force-solver';

const GRAVITY_MPS2 = 9.80665;
const AIR_DENSITY_KG_M3 = 1.225;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const smoothStep = (edge0, edge1, value) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function createVehicleDynamicsState({ positionM, headingRad = 0, wheelCount = 4 } = {}) {
  const count = Math.max(0, Math.floor(wheelCount));
  return {
    positionM: {
      x: finite(positionM?.x),
      y: finite(positionM?.y),
      z: finite(positionM?.z)
    },
    velocityMps: { x: 0, y: 0, z: 0 }, // x = body lateral, z = body forward
    accelerationMps2: { x: 0, y: 0, z: 0 },
    headingRad: finite(headingRad),
    yawRateRadps: 0,
    yawAccelerationRadps2: 0,
    wheels: Array.from({ length: count }, () => ({
      angularVelocityRadps: 0,
      rotationAngleRad: 0,
      normalLoadN: 0,
      longitudinalSlipRatio: 0,
      slipAngleRad: 0,
      longitudinalForceN: 0,
      lateralForceN: 0,
      availableGripN: 0,
      frictionUsage: 0,
      wheelSpin: false,
      wheelLocked: false,
      driveTorqueNm: 0,
      brakeTorqueNm: 0,
      brakePressurePa: 0,
      brakeTemperatureC: 25,
      tyreTemperatureC: 25,
      tyreHeatPowerW: 0,
      brakeFadeFactor: 1,
      absActive: false,
      absPressureScale: 1,
      suspensionCompressionM: 0,
      suspensionTravelM: 0,
      suspensionSpringForceN: 0,
      suspensionDamperForceN: 0
    })),
    brakingState: createBrakingState(count),
    assistState: createDriverAssistState(count),
    differentialState: createDifferentialState(),
    tyreState: createTyrePhysicsState(count),
    suspensionState: createSuspensionState(count),
    totalForceN: { x: 0, z: 0 },
    totalYawMomentNm: 0,
    speedMps: 0,
    aerodynamicsState: null,
    weatherState: createWeatherState(),
    surfaceState: [],
    initialized: false
  };
}

export function resetVehicleDynamicsState(state, { positionM, headingRad } = {}) {
  if (!state) return createVehicleDynamicsState({ positionM, headingRad, wheelCount: 4 });
  state.positionM.x = finite(positionM?.x, state.positionM.x);
  state.positionM.y = finite(positionM?.y, state.positionM.y);
  state.positionM.z = finite(positionM?.z, state.positionM.z);
  state.headingRad = finite(headingRad, state.headingRad);
  state.velocityMps.x = 0;
  state.velocityMps.y = 0;
  state.velocityMps.z = 0;
  state.accelerationMps2.x = 0;
  state.accelerationMps2.y = 0;
  state.accelerationMps2.z = 0;
  state.yawRateRadps = 0;
  state.yawAccelerationRadps2 = 0;
  state.speedMps = 0;
  state.totalForceN.x = 0;
  state.totalForceN.z = 0;
  state.totalYawMomentNm = 0;
  state.initialized = false;
  state.wheels.forEach(wheel => {
    wheel.angularVelocityRadps = 0;
    wheel.rotationAngleRad = 0;
    wheel.normalLoadN = 0;
    wheel.longitudinalSlipRatio = 0;
    wheel.slipAngleRad = 0;
    wheel.longitudinalForceN = 0;
    wheel.lateralForceN = 0;
    wheel.availableGripN = 0;
    wheel.frictionUsage = 0;
    wheel.wheelSpin = false;
    wheel.wheelLocked = false;
    wheel.driveTorqueNm = 0;
    wheel.brakeTorqueNm = 0;
    wheel.brakePressurePa = 0;
    wheel.brakeTemperatureC = 25;
    wheel.tyreTemperatureC = 25;
    wheel.tyreHeatPowerW = 0;
    wheel.brakeFadeFactor = 1;
    wheel.absActive = false;
    wheel.absPressureScale = 1;
    wheel.suspensionCompressionM = 0;
    wheel.suspensionTravelM = 0;
    wheel.suspensionSpringForceN = 0;
    wheel.suspensionDamperForceN = 0;
  });
  state.tyreState = createTyrePhysicsState(state.wheels.length);
  state.brakingState = createBrakingState(state.wheels.length);
  state.assistState = createDriverAssistState(state.wheels.length);
  state.differentialState = createDifferentialState();
  state.suspensionState = resetSuspensionState(state.suspensionState || createSuspensionState(state.wheels.length));
  return state;
}

function isDrivenWheel(wheel, vehicleConfig) {
  const driveLayout = String(vehicleConfig.powertrain?.layout || '').toLowerCase();
  if (vehicleConfig.powertrain?.drivenAxle === 'all' || driveLayout.includes('all-wheel') || driveLayout.includes('four-wheel')) return true;
  if (vehicleConfig.powertrain?.drivenAxle === 'front') return Boolean(wheel.front);
  if (vehicleConfig.powertrain?.drivenAxle === 'rear') return !wheel.front;
  return !wheel.front;
}

/**
 * Advance a local player's chassis from the summed forces of its four wheel
 * assemblies. The wheel positions must be measured from the loaded vehicle rig.
 */
export function stepVehicleDynamics(state, inputs, vehicleConfig, dtSeconds) {
  if (!state || !vehicleConfig) throw new TypeError('Vehicle state and physics configuration are required.');
  const dt = Math.max(1e-5, finite(dtSeconds, 1 / 120));
  const massKg = Math.max(1, finite(vehicleConfig.massKg, 1500));
  const wheelInputs = Array.isArray(inputs?.wheelPositionsM) ? inputs.wheelPositionsM : [];
  if (wheelInputs.length !== 4) throw new TypeError(`Four measured wheel positions are required; received ${wheelInputs.length}.`);
  if (state.wheels.length !== wheelInputs.length) {
    state.wheels = createVehicleDynamicsState({ wheelCount: wheelInputs.length }).wheels;
    state.tyreState = createTyrePhysicsState(wheelInputs.length);
    state.brakingState = createBrakingState(wheelInputs.length);
    state.assistState = createDriverAssistState(wheelInputs.length);
    state.differentialState = createDifferentialState();
    state.suspensionState = createSuspensionState(wheelInputs.length);
  }

  const speedBefore = Math.hypot(state.velocityMps.x, state.velocityMps.z);
  const steerInput = finite(inputs.steeringAngleRad);
  const speedSteerScale = 1 - 0.24 * smoothStep(8, 55, speedBefore);
  state.weatherState ||= createWeatherState({ seed: inputs.trackSeed || 0 });
  state.weatherState.seed = Number(inputs.trackSeed ?? state.weatherState.seed) >>> 0;
  stepWeatherState(state.weatherState, dt, {
    rainIntensity: inputs.rainIntensity,
    airTemperatureC: inputs.airTemperatureC,
    dryingEnabled: inputs.dryingEnabled !== false
  });
  const surfaceSamples = Array.isArray(inputs.wheelSurfaceSamples) ? inputs.wheelSurfaceSamples : [];
  const wheelSurfaces = wheelInputs.map((wheel, index) => {
    const sample = surfaceSamples[index] || wheel.surfaceSample || {};
    return evaluateRoadSurface(
      sample.surfaceType || wheel.surfaceType || 'dry-asphalt',
      state.weatherState,
      { x: finite(sample.worldX, finite(wheel.surfaceWorldX)), z: finite(sample.worldZ, finite(wheel.surfaceWorldZ)) },
      state.weatherState.seed
    );
  });
  const aeroResult = evaluateAerodynamics(speedBefore, finite(inputs.airDensityKgM3, 1.225), vehicleConfig, {
    rearWingAdjustment: inputs.rearWingAdjustment,
    lateralVelocityMps: state.velocityMps.x,
    longitudinalVelocityMps: state.velocityMps.z
  });
  const aeroForces = aeroResult.forces;
  state.aerodynamicsState = aeroForces;
  state.surfaceState = wheelSurfaces;
  const suspensionResult = stepSuspension(
    state.suspensionState,
    wheelInputs,
    vehicleConfig,
    dt,
    {
      longitudinalAccelerationMps2: state.accelerationMps2.z,
      lateralAccelerationMps2: state.accelerationMps2.x,
      speedMps: speedBefore,
      aerodynamicDownforceN: aeroForces.downforceN,
      frontDownforceN: aeroForces.frontDownforceN,
      rearDownforceN: aeroForces.rearDownforceN,
      wheelSpringRateScale: inputs.damageEffects?.wheelSpringRateScale,
      wheelDampingScale: inputs.damageEffects?.wheelDampingScale
    }
  );
  const normalLoads = suspensionResult.normalLoadsN;
  const wheelRadii = wheelInputs.map(wheel => Math.max(0.05, finite(wheel.wheelRadiusM, 0.34)));
  const drivenIndices = wheelInputs.map((wheel, index) => isDrivenWheel(wheel, vehicleConfig) ? index : -1).filter(index => index >= 0);
  const suppliedWheelTorques = Array.isArray(inputs.wheelDriveTorquesNm) && inputs.wheelDriveTorquesNm.length === wheelInputs.length
    ? inputs.wheelDriveTorquesNm.map(value => finite(value))
    : null;
  const driveForceN = finite(inputs.driveForceN);
  const baseDriveTorques = suppliedWheelTorques || wheelInputs.map((wheel, index) => drivenIndices.includes(index)
    ? driveForceN * wheelRadii[index] / Math.max(1, drivenIndices.length)
    : 0);

  // Transform body velocities into each steered wheel's local frame once. The
  // same measured contact speeds feed ABS, TC, differential and tyre physics.
  const wheelKinematics = wheelInputs.map((wheel, index) => {
    const xM = finite(wheel.xM), zM = finite(wheel.zM);
    const cornerLateralVelocity = state.velocityMps.x + state.yawRateRadps * zM;
    const cornerLongitudinalVelocity = state.velocityMps.z - state.yawRateRadps * xM;
    const alignmentOffset = finite(inputs.damageEffects?.wheelAlignmentOffsetRad?.[index]);
    const steerAngle = (wheel.front ? steerInput * speedSteerScale : 0) + alignmentOffset;
    const cosine = Math.cos(steerAngle), sine = Math.sin(steerAngle);
    return {
      ...wheel,
      xM,
      zM,
      wheelRadiusM: wheelRadii[index],
      steerAngleRad: steerAngle,
      longitudinalSpeedMps: cornerLateralVelocity * sine + cornerLongitudinalVelocity * cosine,
      lateralSpeedMps: cornerLateralVelocity * cosine - cornerLongitudinalVelocity * sine,
      wheelAngularVelocityRadps: finite(state.wheels[index]?.angularVelocityRadps),
      driveTorqueNm: baseDriveTorques[index]
    };
  });

  const assistResult = stepDriverAssists(
    state.assistState,
    {
      tcLevel: inputs.tcLevel,
      stabilityControl: inputs.stabilityControl,
      throttle: inputs.throttle,
      steeringAngleRad: steerInput,
      speedMps: speedBefore,
      yawRateRadps: state.yawRateRadps,
      lateralSpeedMps: state.velocityMps.x
    },
    wheelKinematics,
    state.wheels,
    vehicleConfig,
    dt
  );
  // The game-loop powertrain already receives the previous assist scale at its
  // throttle input. Apply only the change from that scale to avoid double-cutting.
  const previousDriveTorqueScale = clamp(finite(inputs.driveTorqueScaleApplied, 1), 0.1, 1);
  const incrementalAssistScale = clamp(assistResult.driveTorqueScale / previousDriveTorqueScale, 0.1, 1.5);
  const assistAdjustedTorques = baseDriveTorques.map(torque => torque * incrementalAssistScale);
  const differentialResult = applyLimitedSlipDifferential(
    assistAdjustedTorques,
    wheelKinematics,
    state.wheels,
    vehicleConfig,
    { throttle: inputs.throttle, brake: inputs.brake },
    state.differentialState
  );
  state.differentialState = differentialResult.state;
  const driveTorques = differentialResult.wheelTorqueNm;

  const brakeResult = stepBraking(
    state.brakingState,
    {
      brake: inputs.brake,
      brakeForceN: inputs.brakeForceN,
      absLevel: inputs.absLevel,
      brakeBalance: inputs.brakeBalance,
      stabilityBrakeTorquesNm: assistResult.stabilityBrakeTorquesNm
    },
    wheelKinematics,
    vehicleConfig,
    dt
  );

  const tyreInputs = wheelKinematics.map((wheel, index) => {
    const wheelState = state.wheels[index];
    if (!state.initialized) wheelState.angularVelocityRadps = state.velocityMps.z / wheelRadii[index];
    return {
      front: Boolean(wheel.front),
      normalLoadN: normalLoads[index],
      longitudinalSpeedMps: wheel.longitudinalSpeedMps,
      lateralSpeedMps: wheel.lateralSpeedMps,
      wheelAngularVelocityRadps: wheelState.angularVelocityRadps,
      wheelRadiusM: wheelRadii[index],
      driveTorqueNm: driveTorques[index],
      brakeTorqueNm: brakeResult.wheelBrakeTorqueNm[index] || 0,
      surfaceType: wheelSurfaces[index]?.surfaceType || 'dry-asphalt',
      surfaceGripScale: wheelSurfaces[index]?.gripScale ?? 1,
      vehicleGripScale: inputs.tyreConditions?.[index] ? 1 : (inputs.damageEffects?.tyreGripScaleByWheel?.[index] ?? 1),
      surfaceBrakingGripScale: wheelSurfaces[index]?.brakingGripScale ?? 1,
      surfaceWetness: wheelSurfaces[index]?.wetness ?? 0,
      puddleDepthM: wheelSurfaces[index]?.puddleDepthM ?? 0,
      tyreCondition: inputs.tyreConditions?.[index] || null,
      airSpeedMps: speedBefore,
      surfaceRollingResistanceCoefficient: wheelSurfaces[index]?.rollingResistanceCoefficient ?? vehicleConfig.rollingResistanceCoefficient,
      dtSeconds: dt
    };
  });
  const tyreResult = evaluateTyrePhysics(tyreInputs, vehicleConfig, state.tyreState);

  let totalLateralForceN = 0;
  let totalLongitudinalForceN = 0;
  let totalYawMomentNm = 0;
  const wheelTelemetry = [];
  wheelInputs.forEach((wheel, index) => {
    const wheelState = state.wheels[index];
    const tyre = tyreResult.wheelForces[index];
    const steerAngle = wheelKinematics[index].steerAngleRad;
    const cosine = Math.cos(steerAngle), sine = Math.sin(steerAngle);
    const bodyLateralForceN = tyre.lateralForceN * cosine + tyre.longitudinalForceN * sine;
    const bodyLongitudinalForceN = -tyre.lateralForceN * sine + tyre.longitudinalForceN * cosine;
    const xM = finite(wheel.xM), zM = finite(wheel.zM);
    totalLateralForceN += bodyLateralForceN;
    totalLongitudinalForceN += bodyLongitudinalForceN;
    totalYawMomentNm += zM * bodyLateralForceN - xM * bodyLongitudinalForceN;

    const radiusM = wheelRadii[index];
    const driveTorqueNm = driveTorques[index];
    const brakeTorqueMagnitudeNm = brakeResult.wheelBrakeTorqueNm[index] || 0;
    const rollingDirection = Math.sign(wheelState.angularVelocityRadps || tyreInputs[index].longitudinalSpeedMps || driveTorqueNm || 1);
    const signedBrakeTorqueNm = brakeTorqueMagnitudeNm * rollingDirection;
    const wheelInertia = Math.max(0.15, finite(vehicleConfig.wheelInertiaKgM2, 1.35));
    const angularAcceleration = (driveTorqueNm - tyre.longitudinalForceN * radiusM - signedBrakeTorqueNm) / wheelInertia;
    const previousOmega = wheelState.angularVelocityRadps;
    let nextOmega = previousOmega + angularAcceleration * dt;
    if (brakeTorqueMagnitudeNm > 0 && previousOmega * nextOmega < 0) nextOmega = 0;
    const tyreReactionTorqueNm = tyre.longitudinalForceN * radiusM;
    const wheelDrivingTorqueNm = driveTorqueNm - tyreReactionTorqueNm;
    if (brakeTorqueMagnitudeNm > Math.abs(wheelDrivingTorqueNm) &&
        Math.abs(previousOmega) < 1.5 && Math.abs(tyreInputs[index].longitudinalSpeedMps) > 0.5) {
      nextOmega = 0;
    }
    if (Math.abs(previousOmega) < 0.02 && brakeTorqueMagnitudeNm > Math.abs(driveTorqueNm) &&
        Math.abs(tyreInputs[index].longitudinalSpeedMps) < 0.5) nextOmega = 0;
    nextOmega = clamp(nextOmega, -420, 420);
    wheelState.angularVelocityRadps = nextOmega;
    wheelState.rotationAngleRad -= (previousOmega + nextOmega) * 0.5 * dt;
    if (Math.abs(wheelState.rotationAngleRad) > 1e6) wheelState.rotationAngleRad %= Math.PI * 2;
    const wheelLocked = Math.abs(nextOmega) < 1.25 &&
      Math.abs(tyreInputs[index].longitudinalSpeedMps) > 3 && brakeTorqueMagnitudeNm > 30;
    Object.assign(wheelState, tyre, {
      wheelAngularVelocityRadps: nextOmega,
      wheelLocked,
      driveTorqueNm,
      brakeTorqueNm: brakeTorqueMagnitudeNm,
      brakePressurePa: brakeResult.wheelPressurePa[index] || 0,
      brakeTemperatureC: brakeResult.state.temperatureC[index],
      brakeFadeFactor: brakeResult.state.fadeFactor[index],
      absActive: brakeResult.state.absActive[index],
      absPressureScale: brakeResult.state.absPressureScale[index],
      suspensionCompressionM: state.suspensionState.wheels[index].compressionM,
      suspensionTravelM: state.suspensionState.wheels[index].travelM,
      suspensionSpringForceN: state.suspensionState.wheels[index].springForceN,
      suspensionDamperForceN: state.suspensionState.wheels[index].damperForceN,
      surfaceType: tyre.surfaceType,
      surfaceGripScale: tyre.surfaceGripScale,
      surfaceWetness: tyre.surfaceWetness,
      puddleDepthM: tyre.puddleDepthM
    });
    wheelTelemetry.push(wheelState);
  });

  const velocityMagnitude = Math.max(0.01, speedBefore);
  const aerodynamicDragN = Math.max(0, finite(aeroForces.dragForceN));
  const rollingResistanceN = wheelSurfaces.reduce((sum, surface, index) => {
    const loadN = Math.max(0, finite(normalLoads[index]));
    const coefficient = Math.max(0.003, finite(surface?.rollingResistanceCoefficient, vehicleConfig.rollingResistanceCoefficient || 0.014));
    return sum + loadN * coefficient;
  }, 0);
  totalLateralForceN -= aerodynamicDragN * state.velocityMps.x / velocityMagnitude;
  totalLongitudinalForceN -= aerodynamicDragN * state.velocityMps.z / velocityMagnitude;
  totalLateralForceN -= rollingResistanceN * state.velocityMps.x / velocityMagnitude;
  totalLongitudinalForceN -= rollingResistanceN * state.velocityMps.z / velocityMagnitude;
  totalLateralForceN += finite(aeroForces.sideForceN);

  const yawInertia = Math.max(100, finite(vehicleConfig.yawInertiaKgM2,
    massKg * (vehicleConfig.wheelbaseM ** 2 + (vehicleConfig.trackWidthFrontM || 1.6) ** 2) / 10));
  const yawDampingMoment = state.yawRateRadps * Math.max(0, finite(vehicleConfig.yawDampingNmPerRadps, 180));
  totalYawMomentNm -= yawDampingMoment;
  totalYawMomentNm += finite(aeroForces.yawMomentNm);
  const accelerationLateral = totalLateralForceN / massKg;
  const accelerationLongitudinal = totalLongitudinalForceN / massKg;
  const velocityLateralDerivative = accelerationLateral - state.yawRateRadps * state.velocityMps.z;
  const velocityLongitudinalDerivative = accelerationLongitudinal + state.yawRateRadps * state.velocityMps.x;
  const yawAcceleration = clamp(totalYawMomentNm / yawInertia, -18, 18);

  state.velocityMps.x += velocityLateralDerivative * dt;
  state.velocityMps.z += velocityLongitudinalDerivative * dt;
  state.yawAccelerationRadps2 = yawAcceleration;
  state.yawRateRadps = clamp(state.yawRateRadps + yawAcceleration * dt, -5.5, 5.5);

  const averageYaw = state.yawRateRadps;
  const headingMid = state.headingRad + averageYaw * dt * 0.5;
  const forwardX = Math.sin(headingMid), forwardZ = Math.cos(headingMid);
  const rightX = Math.cos(headingMid), rightZ = -Math.sin(headingMid);
  const worldVelocityX = forwardX * state.velocityMps.z + rightX * state.velocityMps.x;
  const worldVelocityZ = forwardZ * state.velocityMps.z + rightZ * state.velocityMps.x;
  state.positionM.x += worldVelocityX * dt;
  state.positionM.z += worldVelocityZ * dt;
  state.headingRad += averageYaw * dt;

  state.accelerationMps2.x = accelerationLateral;
  state.accelerationMps2.z = accelerationLongitudinal;
  state.positionM.y = suspensionResult.body.heaveM;
  state.totalForceN.x = totalLateralForceN;
  state.totalForceN.z = totalLongitudinalForceN;
  state.totalYawMomentNm = totalYawMomentNm;
  state.speedMps = Math.hypot(state.velocityMps.x, state.velocityMps.z);
  state.tyreState = tyreResult.wheelForces;
  state.initialized = true;

  return {
    implemented: true,
    state,
    diagnostics: {
      speedMps: state.speedMps,
      forwardSpeedMps: state.velocityMps.z,
      lateralSpeedMps: state.velocityMps.x,
      accelerationLateralMps2: accelerationLateral,
      accelerationLongitudinalMps2: accelerationLongitudinal,
      yawRateRadps: state.yawRateRadps,
      yawAccelerationRadps2: yawAcceleration,
      totalLateralForceN,
      totalLongitudinalForceN,
      totalYawMomentNm,
      suspension: suspensionResult.diagnostics,
      wheelForces: wheelTelemetry,
      wheelSpinCount: wheelTelemetry.filter(wheel => wheel.wheelSpin).length,
      lockedWheelCount: wheelTelemetry.filter(wheel => wheel.wheelLocked).length,
      brakingState: brakeResult.state,
      driverAssists: assistResult,
      differential: differentialResult.state,
      aerodynamics: aeroForces,
      weather: { rainIntensity: state.weatherState.rainIntensity, wetness: state.weatherState.wetness, waterDepthM: state.weatherState.waterDepthM },
      wheelSurfaces,
      absActiveWheelCount: brakeResult.state.absActive.filter(Boolean).length,
      brakeTemperaturesC: [...brakeResult.state.temperatureC],
      brakeFadeFactors: [...brakeResult.state.fadeFactor]
    }
  };
}
