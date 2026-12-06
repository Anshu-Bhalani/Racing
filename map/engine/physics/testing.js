/**
 * Isolated, deterministic physics test runner. It advances the same
 * stepPowertrain and stepVehicleDynamics modules as the game loop, but owns
 * independent state and never publishes or simulates multiplayer actors.
 */
import { createVehicleDynamicsState, stepVehicleDynamics } from './vehicle-dynamics.js';
import { createPowertrainState, stepPowertrain, requestTransmissionShift, getGearSpeedAtRPM } from './powertrain.js';
import { createWeatherState } from './road-surfaces.js';

export const PHYSICS_TEST_SCENARIOS = Object.freeze([
  { id: 'accel-0-100', label: '0–100 km/h acceleration', description: 'Full-throttle standing start with automatic test shifts.' },
  { id: 'brake-100-0', label: '100–0 km/h braking', description: 'Full service braking from 100 km/h.' },
  { id: 'brake-200-0', label: '200–0 km/h braking', description: 'High-speed braking from 200 km/h.' },
  { id: 'constant-radius', label: 'Constant-radius cornering', description: 'Steady-state cornering on dry asphalt.' },
  { id: 'slalom', label: 'Slalom handling', description: 'Alternating steering input at constant road speed.' },
  { id: 'wheel-spin', label: 'Wheel-spin test', description: 'Low-grip launch with traction control disabled.' },
  { id: 'suspension-kerb', label: 'Suspension / kerb test', description: 'Individual wheel encounters a repeatable raised kerb.' },
  { id: 'dry-wet', label: 'Dry versus wet surface', description: 'Repeat the same 100–0 braking run on dry and fully wet asphalt.' }
]);

const FIXED_DT = 1 / 120;
const GRAVITY = 9.80665;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

export function createConfiguredWheelLayout(config) {
  const frontZ = config.wheelbaseM * (1 - config.staticFrontWeightFraction);
  const rearZ = -config.wheelbaseM * config.staticFrontWeightFraction;
  return [
    { name: 'FL', front: true, xM: -config.trackWidthFrontM / 2, zM: frontZ, wheelRadiusM: config.wheelRadiusFrontM },
    { name: 'FR', front: true, xM: config.trackWidthFrontM / 2, zM: frontZ, wheelRadiusM: config.wheelRadiusFrontM },
    { name: 'RL', front: false, xM: -config.trackWidthRearM / 2, zM: rearZ, wheelRadiusM: config.wheelRadiusRearM },
    { name: 'RR', front: false, xM: config.trackWidthRearM / 2, zM: rearZ, wheelRadiusM: config.wheelRadiusRearM }
  ];
}

function scenarioInitialState(scenarioId, config, layout) {
  const state = createVehicleDynamicsState({ positionM: { x: 0, y: 0, z: 0 }, wheelCount: 4 });
  const initialSpeed = scenarioId === 'brake-100-0' || scenarioId === 'dry-wet' ? 100 / 3.6
    : scenarioId === 'brake-200-0' ? 200 / 3.6
      : scenarioId === 'constant-radius' ? 24
        : scenarioId === 'slalom' ? 21
          : scenarioId === 'suspension-kerb' ? 16 : 0;
  state.velocityMps.z = initialSpeed;
  state.speedMps = initialSpeed;
  state.wheels.forEach((wheel, index) => {
    const radius = layout[index]?.wheelRadiusM ?? (index < 2 ? config.wheelRadiusFrontM : config.wheelRadiusRearM);
    wheel.angularVelocityRadps = initialSpeed / Math.max(0.05, radius);
  });
  state.initialized = true;
  return state;
}

function testScenarioControls(scenarioId, time, state, config, currentGear) {
  const speedMps = Math.hypot(state.velocityMps.x, state.velocityMps.z);
  if (scenarioId === 'accel-0-100' || scenarioId === 'wheel-spin') {
    return { throttle: 1, brake: 0, steeringAngleRad: 0, gear: currentGear };
  }
  if (scenarioId === 'brake-100-0' || scenarioId === 'brake-200-0' || scenarioId === 'dry-wet') {
    return { throttle: 0, brake: speedMps > 0.2 ? 1 : 0, steeringAngleRad: 0, gear: 4 };
  }
  if (scenarioId === 'constant-radius') {
    const targetSpeed = 24;
    return {
      throttle: clamp((targetSpeed - speedMps) * 0.10 + 0.16, 0, 0.32),
      brake: 0,
      steeringAngleRad: Math.atan(config.wheelbaseM / 72),
      gear: 3
    };
  }
  if (scenarioId === 'slalom') {
    return {
      throttle: clamp((21 - speedMps) * 0.12 + 0.18, 0, 0.38),
      brake: 0,
      steeringAngleRad: Math.sin(time * Math.PI * 1.1) * 0.095,
      gear: 3
    };
  }
  if (scenarioId === 'suspension-kerb') {
    return { throttle: 0.18, brake: 0, steeringAngleRad: 0.005, gear: 3 };
  }
  return { throttle: 0, brake: 0, steeringAngleRad: 0, gear: currentGear };
}

function makeWheelInputs(layout, scenarioId, time, weatherCase) {
  const raisedLeftFront = scenarioId === 'suspension-kerb' && ((time >= 0.8 && time <= 1.25) || (time >= 2.4 && time <= 2.68));
  const raisedLeftRear = scenarioId === 'suspension-kerb' && ((time >= 0.9 && time <= 1.35) || (time >= 2.48 && time <= 2.74));
  const surfaceType = scenarioId === 'wheel-spin' ? 'gravel' : 'dry-asphalt';
  return layout.map((wheel, index) => ({
    ...wheel,
    roadHeightM: index === 0 && raisedLeftFront ? 0.045 : index === 2 && raisedLeftRear ? 0.035 : 0,
    surfaceType: weatherCase === 'wet' && scenarioId === 'dry-wet' ? 'wet-asphalt' : surfaceType,
    surfaceWorldX: wheel.xM,
    surfaceWorldZ: wheel.zM
  }));
}

function getDrivenMetrics(state, layout, config) {
  const drivenAxle = config.powertrain?.drivenAxle || 'rear';
  const indices = layout.map((wheel, index) => drivenAxle === 'all' || drivenAxle === 'front' && wheel.front || drivenAxle === 'rear' && !wheel.front ? index : -1).filter(index => index >= 0);
  const selected = indices.length ? indices : [2, 3];
  return {
    indices: selected,
    omega: selected.reduce((sum, index) => sum + state.wheels[index].angularVelocityRadps, 0) / selected.length,
    radius: selected.reduce((sum, index) => sum + layout[index].wheelRadiusM, 0) / selected.length
  };
}

/** Run a named scenario once using an isolated copy of the selected car physics. */
export function runPhysicsTestScenario({ scenarioId, modelId, vehicleConfig, weatherCase = 'dry', maxDurationSeconds, wheelPositionsM = null } = {}) {
  const scenario = PHYSICS_TEST_SCENARIOS.find(item => item.id === scenarioId);
  if (!scenario) throw new RangeError(`Unknown physics test scenario: ${scenarioId}`);
  if (!vehicleConfig || !modelId) throw new TypeError('A vehicle model ID and physics config are required.');
  const layout = Array.isArray(wheelPositionsM) && wheelPositionsM.length === 4
    ? wheelPositionsM.map((wheel, index) => ({
        name: String(wheel.name || ['FL', 'FR', 'RL', 'RR'][index]),
        front: Boolean(wheel.front),
        xM: finite(wheel.xM),
        zM: finite(wheel.zM),
        wheelRadiusM: Math.max(0.05, finite(wheel.wheelRadiusM, wheel.front ? vehicleConfig.wheelRadiusFrontM : vehicleConfig.wheelRadiusRearM))
      }))
    : createConfiguredWheelLayout(vehicleConfig);
  const measuredLayoutProvided = Array.isArray(wheelPositionsM) && wheelPositionsM.length === 4;
  const frontWheels = layout.filter(wheel => wheel.front);
  const rearWheels = layout.filter(wheel => !wheel.front);
  const average = (items, key) => items.length ? items.reduce((sum, item) => sum + finite(item[key]), 0) / items.length : 0;
  const scenarioConfig = {
    ...vehicleConfig,
    wheelbaseM: Math.max(0.5, Math.abs(average(frontWheels, 'zM') - average(rearWheels, 'zM')) || vehicleConfig.wheelbaseM),
    trackWidthFrontM: Math.max(0.8, (Math.max(...frontWheels.map(wheel => wheel.xM)) - Math.min(...frontWheels.map(wheel => wheel.xM))) || vehicleConfig.trackWidthFrontM),
    trackWidthRearM: Math.max(0.8, (Math.max(...rearWheels.map(wheel => wheel.xM)) - Math.min(...rearWheels.map(wheel => wheel.xM))) || vehicleConfig.trackWidthRearM),
    wheelRadiusFrontM: average(frontWheels, 'wheelRadiusM') || vehicleConfig.wheelRadiusFrontM,
    wheelRadiusRearM: average(rearWheels, 'wheelRadiusM') || vehicleConfig.wheelRadiusRearM
  };
  const state = scenarioInitialState(scenarioId, scenarioConfig, layout);
  const powertrain = createPowertrainState(scenarioConfig);
  const isWet = scenarioId === 'dry-wet' && weatherCase === 'wet';
  state.weatherState = createWeatherState({ seed: 1701, wetness: isWet ? 1 : 0, waterDepthM: 0 });
  const startSpeedMps = state.speedMps;
  const scenarioDefaultDuration = scenarioId === 'accel-0-100' ? 25 : scenarioId === 'wheel-spin' || scenarioId === 'suspension-kerb' ? 4 : scenarioId === 'constant-radius' || scenarioId === 'slalom' ? 8 : 16;
  const durationLimit = Math.max(1, finite(maxDurationSeconds, scenarioDefaultDuration));
  let elapsedSeconds = 0;
  let pathDistanceM = 0;
  let maximumSpeedMps = startSpeedMps;
  let maximumLateralG = 0;
  let maximumLongitudinalG = 0;
  let maximumTyreSlip = 0;
  let maximumSlipAngleDeg = 0;
  let maximumSuspensionTravelM = 0;
  let maximumDownforceN = 0;
  let accelerationTimeSeconds = null;
  let brakingDistanceM = null;
  let gear = scenarioId === 'accel-0-100' || scenarioId === 'wheel-spin' ? 1 : scenarioId.startsWith('brake') || scenarioId === 'dry-wet' ? 4 : 3;
  let nextShiftAllowedAt = 0;
  const gearShiftHistory = [];
  let steps = 0;

  while (elapsedSeconds < durationLimit) {
    const controls = testScenarioControls(scenarioId, elapsedSeconds, state, scenarioConfig, gear);
    const speedBefore = Math.hypot(state.velocityMps.x, state.velocityMps.z);
    const driven = getDrivenMetrics(state, layout, scenarioConfig);
    // Match the production loop's one-tick-lagged assist feedback: the
    // previous tyre-slip TC scale limits combustion and hybrid power before
    // the new wheel-slip sample updates that scale in stepVehicleDynamics.
    const appliedDriveTorqueScale = clamp(finite(state.assistState?.driveTorqueScale, 1), 0.1, 1);
    const powertrainResult = stepPowertrain(powertrain, {
      throttle: controls.throttle * appliedDriveTorqueScale,
      brake: controls.brake,
      brakeForceN: scenarioConfig.massKg * scenarioConfig.braking.maximumDecelerationMps2 * controls.brake,
      clutchPedal: 0,
      gear: controls.gear,
      engineRunning: true,
      transmissionMode: 'authentic',
      vehicleSpeedMps: speedBefore,
      drivenWheelAngularVelocityRadps: driven.omega,
      wheelRadiusM: driven.radius,
      drivenWheelIndices: driven.indices
    }, scenarioConfig, FIXED_DT);

    if (scenarioId === 'accel-0-100' && gear < scenarioConfig.powertrain.transmission.gearRatios.length &&
        elapsedSeconds >= nextShiftAllowedAt && powertrain.shiftTimerSeconds <= FIXED_DT) {
      // During a DCT/dog-box shift the crank can briefly free-rev while the
      // clutch is open. Using engineRPM here causes cascading upshifts through
      // every remaining gear before the driveline has re-engaged. Mirror the
      // game's automatic gearbox instead: shift when road speed reaches the
      // current gear's speed at the chosen upshift RPM, then wait for the shift
      // to complete before considering another ratio.
      const upshiftRPM = scenarioConfig.powertrain.engine.limiterRpm * 0.88;
      const upshiftSpeedMps = getGearSpeedAtRPM(scenarioConfig, gear, driven.radius, upshiftRPM);
      if (speedBefore >= upshiftSpeedMps) {
        const shift = requestTransmissionShift(powertrain, {
          direction: 1,
          currentGear: gear,
          drivenWheelAngularVelocityRadps: Math.max(Math.abs(driven.omega), speedBefore / driven.radius),
          wheelRadiusM: driven.radius,
          config: scenarioConfig
        });
        if (shift.accepted) {
          gearShiftHistory.push({
            atSeconds: elapsedSeconds,
            fromGear: gear,
            toGear: shift.targetGear,
            roadSpeedMps: speedBefore,
            targetEngineRPM: shift.targetRPM
          });
          gear = shift.targetGear;
          nextShiftAllowedAt = elapsedSeconds + Math.max(0.18, shift.shiftTimeSeconds + 0.06);
        }
      }
    }

    const wheelInputs = makeWheelInputs(layout, scenarioId, elapsedSeconds, weatherCase);
    const rainIntensity = 0;
    stepVehicleDynamics(state, {
      wheelPositionsM: wheelInputs,
      steeringAngleRad: controls.steeringAngleRad,
      driveForceN: powertrainResult.driveForceN,
      wheelDriveTorquesNm: powertrainResult.wheelTorqueNm,
      brakeForceN: scenarioConfig.massKg * scenarioConfig.braking.maximumDecelerationMps2 * controls.brake,
      brake: controls.brake,
      throttle: controls.throttle,
      driveTorqueScaleApplied: appliedDriveTorqueScale,
      absLevel: 3,
      tcLevel: scenarioId === 'wheel-spin' ? 0 : 3,
      stabilityControl: true,
      dryingEnabled: false,
      rainIntensity,
      trackSeed: 1701,
      wheelSurfaceSamples: wheelInputs.map(wheel => ({ surfaceType: wheel.surfaceType, worldX: wheel.surfaceWorldX, worldZ: wheel.surfaceWorldZ }))
    }, scenarioConfig, FIXED_DT);

    const speedAfter = Math.hypot(state.velocityMps.x, state.velocityMps.z);
    pathDistanceM += (speedBefore + speedAfter) * 0.5 * FIXED_DT;
    elapsedSeconds += FIXED_DT;
    steps++;
    maximumSpeedMps = Math.max(maximumSpeedMps, speedAfter);
    maximumLateralG = Math.max(maximumLateralG, Math.abs(state.accelerationMps2.x / GRAVITY));
    maximumLongitudinalG = Math.max(maximumLongitudinalG, Math.abs(state.accelerationMps2.z / GRAVITY));
    maximumDownforceN = Math.max(maximumDownforceN, finite(state.aerodynamicsState?.downforceN));
    for (const wheel of state.wheels) {
      maximumTyreSlip = Math.max(maximumTyreSlip, Math.abs(finite(wheel.longitudinalSlipRatio)));
      maximumSlipAngleDeg = Math.max(maximumSlipAngleDeg, Math.abs(finite(wheel.slipAngleRad)) * 180 / Math.PI);
      maximumSuspensionTravelM = Math.max(maximumSuspensionTravelM, Math.abs(finite(wheel.suspensionTravelM)));
    }

    if (scenarioId === 'accel-0-100' && accelerationTimeSeconds === null && speedAfter >= 100 / 3.6) {
      accelerationTimeSeconds = elapsedSeconds;
      break;
    }
    if ((scenarioId.startsWith('brake') || scenarioId === 'dry-wet') && speedAfter <= 0.55 && elapsedSeconds > 0.1) {
      brakingDistanceM = pathDistanceM;
      break;
    }
    if ((scenarioId === 'brake-100-0' || scenarioId === 'brake-200-0' || scenarioId === 'dry-wet') && speedAfter > speedBefore + 0.25 && elapsedSeconds > 0.5) {
      // Defensive stop for a corrupted sign transition; the diagnostic will
      // still reveal the measured run rather than silently fabricating a result.
      break;
    }
    if (scenarioId !== 'accel-0-100' && !scenarioId.startsWith('brake') && scenarioId !== 'dry-wet' && elapsedSeconds >= durationLimit) break;
  }

  if (brakingDistanceM === null && (scenarioId.startsWith('brake') || scenarioId === 'dry-wet')) {
    brakingDistanceM = pathDistanceM;
  }
  return {
    scenarioId,
    scenarioLabel: scenario.label,
    modelId,
    wheelLayoutSource: measuredLayoutProvided ? 'loaded-model-wheel-rigs' : 'vehicle-configuration-geometry',
    wheelbaseUsedM: scenarioConfig.wheelbaseM,
    vehicleName: modelId === 'laferrari' ? 'Ferrari LaFerrari' : 'Porsche 911 GT3 R',
    surfaceCondition: isWet ? 'wet-asphalt' : scenarioId === 'wheel-spin' ? 'gravel' : 'dry-asphalt',
    weatherCase,
    accelerationTimeSeconds,
    brakingDistanceM,
    maximumSpeedKmh: maximumSpeedMps * 3.6,
    maximumLateralG,
    maximumLongitudinalG,
    maximumTyreSlip,
    maximumSlipAngleDeg,
    maximumSuspensionTravelMm: maximumSuspensionTravelM * 1000,
    maximumDownforceN,
    durationSeconds: elapsedSeconds,
    distanceM: scenarioId.startsWith('brake') || scenarioId === 'dry-wet' ? brakingDistanceM : pathDistanceM,
    finalSpeedKmh: Math.hypot(state.velocityMps.x, state.velocityMps.z) * 3.6,
    finalEngineRPM: powertrain.engineRPM,
    finalGear: gear,
    gearShiftHistory,
    finalBatteryChargePct: scenarioConfig.powertrain?.hybrid?.enabled ? powertrain.batterySoc * 100 : null,
    steps,
    state,
    powertrainState: powertrain
  };
}

export function runPhysicsTestComparison({ scenarioId, ferrariConfig, porscheConfig, weatherCase = 'dry', wheelPositionsByModel = {} } = {}) {
  return [
    runPhysicsTestScenario({ scenarioId, modelId: 'laferrari', vehicleConfig: ferrariConfig, weatherCase, wheelPositionsM: wheelPositionsByModel.laferrari }),
    runPhysicsTestScenario({ scenarioId, modelId: 'porsche992', vehicleConfig: porscheConfig, weatherCase, wheelPositionsM: wheelPositionsByModel.porsche992 })
  ];
}

export function runDryWetComparison({ modelId, vehicleConfig, wheelPositionsM = null } = {}) {
  return [
    runPhysicsTestScenario({ scenarioId: 'dry-wet', modelId, vehicleConfig, weatherCase: 'dry', wheelPositionsM }),
    runPhysicsTestScenario({ scenarioId: 'dry-wet', modelId, vehicleConfig, weatherCase: 'wet', wheelPositionsM })
  ];
}
