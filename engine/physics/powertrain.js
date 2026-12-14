/**
 * Engine, clutch, gearbox and hybrid power model.
 *
 * All calculations use SI units. The game controls remain authoritative for
 * engine start/stall, selected gear and the driver's clutch pedal; this module
 * converts those inputs into per-wheel drive/regen torque and engine RPM.
 */
import { ENGINE_MAP_PROFILES, HYBRID_DEPLOYMENT_PROFILES } from './vehicle-setup.js';

export const POWERTRAIN_STATUS = 'active-engine-clutch-gearbox-and-hybrid-model';

const TAU = Math.PI * 2;

const RPM_TO_RADPS = TAU / 60;
const RADPS_TO_RPM = 60 / TAU;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

function transmissionConfig(vehicleConfig) {
  return vehicleConfig?.powertrain?.transmission || {};
}

function engineConfig(vehicleConfig) {
  return vehicleConfig?.powertrain?.engine || {};
}

function hybridConfig(vehicleConfig) {
  return vehicleConfig?.powertrain?.hybrid || { enabled: false };
}

export function createPowertrainState(vehicleConfig = {}) {
  const hybrid = hybridConfig(vehicleConfig);
  const initialRpm = Math.max(0, finite(engineConfig(vehicleConfig).idleRpm, 1000));
  return {
    engineOmegaRadps: initialRpm * RPM_TO_RADPS,
    engineRPM: initialRpm,
    engineTorqueNm: 0,
    clutchTorqueNm: 0,
    clutchEngagement: 0,
    clutchSlipRadps: 0,
    gearboxInputOmegaRadps: 0,
    gearboxOutputTorqueNm: 0,
    wheelTorqueNm: [0, 0, 0, 0],
    shiftTimerSeconds: 0,
    shiftTargetGear: null,
    revMatchTargetOmegaRadps: null,
    revLimiterActive: false,
    engineBrakingTorqueNm: 0,
    motorTorqueNm: 0,
    motorPowerW: 0,
    regenPowerW: 0,
    regenBrakeForceN: 0,
    batteryCapacityJ: Math.max(1, finite(hybrid.batteryCapacityKWh, 0) * 3.6e6),
    batterySoc: hybrid.enabled ? clamp(finite(hybrid.initialStateOfCharge, 0.78), 0, 1) : 0,
    batteryEnergyJ: hybrid.enabled
      ? Math.max(1, finite(hybrid.batteryCapacityKWh, 0) * 3.6e6) * clamp(finite(hybrid.initialStateOfCharge, 0.78), 0, 1)
      : 0,
    lastShiftWasDownshift: false
  };
}

/** Linear interpolation through a torque map ordered by ascending engine RPM. */
export function sampleEngineTorque(curve, rpm) {
  if (!Array.isArray(curve) || curve.length === 0) return 0;
  const points = curve;
  const r = Math.max(0, finite(rpm));
  if (r <= points[0].rpm) return Math.max(0, finite(points[0].torqueNm));
  for (let index = 1; index < points.length; index++) {
    const right = points[index];
    if (r <= right.rpm) {
      const left = points[index - 1];
      const span = Math.max(1, finite(right.rpm) - finite(left.rpm));
      const t = clamp((r - left.rpm) / span, 0, 1);
      return Math.max(0, finite(left.torqueNm) + (finite(right.torqueNm) - finite(left.torqueNm)) * t);
    }
  }
  return Math.max(0, finite(points[points.length - 1].torqueNm));
}

/** Positive values are forward ratios; reverse is represented by a negative ratio. */
export function getGearRatio(vehicleConfig, gear) {
  const transmission = transmissionConfig(vehicleConfig);
  const selected = Math.trunc(finite(gear));
  if (selected === 0) return 0;
  if (selected < 0) return -Math.abs(finite(transmission.reverseRatio, 2.9));
  const ratios = Array.isArray(transmission.gearRatios) ? transmission.gearRatios : [];
  return Math.max(0, finite(ratios[selected - 1]));
}

export function getGearSpeedAtRPM(vehicleConfig, gear, wheelRadiusM, rpm) {
  const ratio = Math.abs(getGearRatio(vehicleConfig, gear));
  const finalDrive = Math.max(0.1, finite(transmissionConfig(vehicleConfig).finalDriveRatio, 1));
  const radius = Math.max(0.05, finite(wheelRadiusM, 0.35));
  if (ratio < 1e-6) return Infinity;
  const wheelOmega = Math.max(0, finite(rpm)) * RPM_TO_RADPS / (ratio * finalDrive);
  return wheelOmega * radius;
}

/** Engine-to-wheel torque multiplication for the selected gear (before tyre grip limits). */
export function getGearWheelTorqueMultiplier(vehicleConfig, gear) {
  // Keep reverse signed so its wheel torque reverses direction while engine
  // crank speed remains positive.
  const ratio = getGearRatio(vehicleConfig, gear);
  const transmission = transmissionConfig(vehicleConfig);
  const finalDrive = Math.max(0.1, finite(transmission.finalDriveRatio, 1));
  const efficiency = clamp(finite(transmission.efficiency, 0.92), 0.5, 1);
  return ratio * finalDrive * efficiency;
}

export function getEngineRPMFromWheelSpeed(vehicleConfig, gear, wheelRadiusM, speedMps) {
  const ratio = Math.abs(getGearRatio(vehicleConfig, gear));
  const finalDrive = Math.max(0.1, finite(transmissionConfig(vehicleConfig).finalDriveRatio, 1));
  const radius = Math.max(0.05, finite(wheelRadiusM, 0.35));
  if (ratio < 1e-6) return 0;
  return Math.abs(finite(speedMps)) / radius * ratio * finalDrive * RADPS_TO_RPM;
}

/**
 * Prepare an authentic paddle shift. Over-rev downshifts are rejected. The
 * engine-speed target is used for the Porsche sequential rev-match blip.
 */
export function requestTransmissionShift(state, {
  direction,
  currentGear,
  drivenWheelAngularVelocityRadps = 0,
  config,
  wheelRadiusM = 0.35
} = {}) {
  if (!state || !config) return { accepted: false, reason: 'missing-state-or-config' };
  const transmission = transmissionConfig(config);
  const ratios = Array.isArray(transmission.gearRatios) ? transmission.gearRatios : [];
  const maxGear = ratios.length;
  const delta = Math.sign(finite(direction));
  if (!delta || maxGear < 1) return { accepted: false, reason: 'invalid-shift' };
  const current = Math.trunc(finite(currentGear));
  const target = current <= 0
    ? (delta > 0 ? 1 : 0)
    : clamp(current + delta, 1, maxGear);
  if (target === current) return { accepted: false, reason: 'gear-limit', targetGear: current };

  const engine = engineConfig(config);
  const targetRatio = getGearRatio(config, target);
  const wheelOmega = Math.abs(finite(drivenWheelAngularVelocityRadps));
  const targetRpm = wheelOmega * Math.abs(targetRatio) * Math.max(0.1, finite(transmission.finalDriveRatio, 1)) * RADPS_TO_RPM;
  const redline = Math.max(1000, finite(engine.limiterRpm, finite(engine.redlineRpm, 9000)));
  if (target < current && target > 0 && targetRpm > redline * 1.005) {
    return { accepted: false, reason: 'downshift-over-rev-protection', targetGear: target, targetRPM: targetRpm };
  }

  state.shiftTimerSeconds = Math.max(0.02, finite(transmission.shiftTimeSeconds, 0.12));
  state.shiftTargetGear = target;
  state.lastShiftWasDownshift = target < current;
  state.revMatchTargetOmegaRadps = transmission.revMatching && target > 0 ? targetRpm * RPM_TO_RADPS : null;
  return {
    accepted: true,
    targetGear: target,
    shiftTimeSeconds: state.shiftTimerSeconds,
    targetRPM: targetRpm,
    revMatch: Boolean(transmission.revMatching && target < current)
  };
}

function getClutchEngagement(pedal) {
  // Retains the existing clutch pedal's progressive bite range and direction.
  return clamp((0.82 - clamp(finite(pedal), 0, 1)) / 0.62, 0, 1);
}

/**
 * Advance engine rotational dynamics and produce individual wheel torques.
 * driverInputs: throttle/brake/clutchPedal [0..1], gear, engineRunning,
 * drivenWheelAngularVelocityRadps, wheelRadiusM, wheelCount, vehicleSpeedMps,
 * brakeForceN and transmissionMode ('training' | 'authentic').
 */
export function stepPowertrain(state, driverInputs, vehicleConfig, dtSeconds) {
  if (!state || !vehicleConfig) throw new TypeError('Powertrain state and vehicle configuration are required.');
  const dt = clamp(finite(dtSeconds, 1 / 120), 1e-4, 0.05);
  const powertrain = vehicleConfig.powertrain || {};
  const engine = engineConfig(vehicleConfig);
  const transmission = transmissionConfig(vehicleConfig);
  const hybrid = hybridConfig(vehicleConfig);
  const rawThrottle = clamp(finite(driverInputs?.throttle), 0, 1);
  const engineMapId = ENGINE_MAP_PROFILES[driverInputs?.engineMap] ? driverInputs.engineMap : 'road';
  const engineMap = ENGINE_MAP_PROFILES[engineMapId];
  // Map the pedal before it enters the engine and hybrid models. Sport sharpens
  // partial-pedal response without inventing extra peak engine power; Wet limits
  // delivered torque and softens the first part of the pedal travel.
  const throttle = clamp(Math.pow(rawThrottle, engineMap.throttleExponent) * engineMap.torqueScale, 0, 1);
  const hybridDeploymentId = HYBRID_DEPLOYMENT_PROFILES[driverInputs?.hybridDeploymentMode]
    ? driverInputs.hybridDeploymentMode : 'boost';
  const hybridDeployment = HYBRID_DEPLOYMENT_PROFILES[hybridDeploymentId];
  const brake = clamp(finite(driverInputs?.brake), 0, 1);
  const pedal = clamp(finite(driverInputs?.clutchPedal), 0, 1);
  const gear = Math.trunc(finite(driverInputs?.gear));
  const engineRunning = Boolean(driverInputs?.engineRunning);
  const fuelAvailable = driverInputs?.fuelAvailable !== false;
  const transmissionMode = driverInputs?.transmissionMode === 'authentic' ? 'authentic' : 'training';
  const speedMps = finite(driverInputs?.vehicleSpeedMps);
  const wheelRadiusM = Math.max(0.05, finite(driverInputs?.wheelRadiusM, 0.35));
  const wheelOmega = finite(driverInputs?.drivenWheelAngularVelocityRadps);
  const drivenWheelIndices = Array.isArray(driverInputs?.drivenWheelIndices)
    ? driverInputs.drivenWheelIndices.filter(index => Number.isInteger(index) && index >= 0 && index < 4)
    : [2, 3];
  const drivenWheelCount = Math.max(1, drivenWheelIndices.length);
  const ratio = getGearRatio(vehicleConfig, gear);
  const finalDrive = Math.max(0.1, finite(transmission.finalDriveRatio, finite(powertrain.finalDriveRatio, 1)));
  // Engine/crank speed remains positive in reverse; only gearbox output torque reverses.
  const inputShaftOmega = Math.abs(wheelOmega) * Math.abs(ratio) * finalDrive;
  const idleRPM = Math.max(500, finite(engine.idleRpm, 1000));
  const redlineRPM = Math.max(idleRPM + 500, finite(engine.redlineRpm, 9000));
  const limiterRPM = clamp(finite(engine.limiterRpm, redlineRPM - 100), idleRPM + 100, redlineRPM + 100);
  const inertia = Math.max(0.05, finite(engine.inertiaKgM2, 0.6));
  const rpmBefore = Math.max(0, state.engineOmegaRadps * RADPS_TO_RPM);

  const shiftActive = state.shiftTimerSeconds > 0;
  state.shiftTimerSeconds = Math.max(0, state.shiftTimerSeconds - dt);
  if (state.shiftTimerSeconds === 0 && state.revMatchTargetOmegaRadps !== null) {
    state.revMatchTargetOmegaRadps = null;
  }

  if (!engineRunning) {
    state.engineOmegaRadps = Math.max(0, state.engineOmegaRadps - 28 * dt);
    state.engineRPM = state.engineOmegaRadps * RADPS_TO_RPM;
    state.engineTorqueNm = 0;
    state.clutchTorqueNm = 0;
    state.clutchEngagement = 0;
    state.clutchSlipRadps = 0;
    state.gearboxInputOmegaRadps = inputShaftOmega;
    state.gearboxOutputTorqueNm = 0;
    state.motorTorqueNm = 0;
    state.motorPowerW = 0;
    state.regenPowerW = 0;
    state.regenBrakeForceN = 0;
    state.wheelTorqueNm = [0, 0, 0, 0];
    state.engineBrakingTorqueNm = 0;
    state.revLimiterActive = false;
    return {
      implemented: true,
      engineRPM: state.engineRPM,
      engineTorqueNm: 0,
      combustionPowerW: 0,
      fuelStarved: !fuelAvailable,
      clutchTorqueNm: 0,
      clutchEngagement: 0,
      clutchSlipRadps: 0,
      wheelTorqueNm: state.wheelTorqueNm,
      driveForceN: 0,
      regenBrakeForceN: 0,
      regenPowerW: 0,
      batterySoc: state.batterySoc,
      stallRisk: false,
      revLimiterActive: false,
      shiftActive
    };
  }

  let rpm = rpmBefore;
  if (rpm < idleRPM * 0.65 && gear === 0) {
    state.engineOmegaRadps = idleRPM * RPM_TO_RADPS;
    rpm = idleRPM;
  }
  if (state.revLimiterActive && rpm < limiterRPM - 260) state.revLimiterActive = false;
  if (rpm >= limiterRPM) state.revLimiterActive = true;

  let clutchEngagement = getClutchEngagement(pedal);
  if (transmissionMode === 'authentic' && shiftActive) clutchEngagement = 0;
  // The driver-operated clutch pedal remains authoritative in every mode.
  // A pressed clutch disconnects the engine; a fully released clutch couples
  // engine speed to the gearbox's kinematic road-speed requirement.
  const gearSelected = gear !== 0 && Math.abs(ratio) > 1e-6;
  const coupledEngineRPM = inputShaftOmega * RADPS_TO_RPM;
  const stallSpeedRPM = Math.max(450, finite(engine.stallRecoveryRPM, idleRPM * 0.58));
  const stronglyCoupled = gearSelected && clutchEngagement > 0.84 && !shiftActive;
  const vehicleSpeedAbsForLugging = Math.abs(speedMps);
  const selfManagingDualClutch = transmissionMode === 'authentic' && transmission.kind === 'dual-clutch';
  // The speed/gear relation determines the engine speed required by a locked
  // clutch: RPM = (v / r) * gearRatio * finalDrive * 60 / (2*pi).
  // A high gear that demands less than stallRecoveryRPM mechanically lugs the
  // engine. The Ferrari DCT's self-managed clutch may slip to protect it;
  // manual H-pattern and the Porsche sequential gearbox cannot do that.
  const luggingApplies = stronglyCoupled && gear > 2 && vehicleSpeedAbsForLugging > 0.8 && !selfManagingDualClutch;
  const luggingThresholdRPM = stallSpeedRPM * 1.30;
  const luggingSeverity = luggingApplies
    ? clamp((luggingThresholdRPM - coupledEngineRPM) / Math.max(1, luggingThresholdRPM), 0, 1)
    : 0;
  const luggingTorqueScale = luggingApplies
    ? clamp(1 - luggingSeverity * 0.72, 0.18, 1)
    : 1;

  const torqueAtRPM = sampleEngineTorque(engine.torqueCurve, rpm);
  const limiterCut = state.revLimiterActive || rpm >= limiterRPM;
  const fuelScale = fuelAvailable ? 1 : 0;
  const combustionTorqueNm = limiterCut ? 0 : torqueAtRPM * throttle * fuelScale;
  const idleErrorRPM = idleRPM - rpm;
  let idleControlTorqueNm = fuelAvailable
    ? clamp(idleErrorRPM * Math.max(0.15, finite(engine.idleGovernorNmPerRPM, 0.9)), 0, finite(engine.idleGovernorMaxTorqueNm, 180))
    : 0;
  // The idle governor cannot magically hold idle against a mechanically
  // over-tall gear with the clutch locked. It remains available while the
  // clutch is slipped or disconnected.
  if (luggingApplies) idleControlTorqueNm *= 1 - luggingSeverity * 0.72;
  const frictionTorqueNm = Math.max(0, finite(engine.frictionBaseTorqueNm, 18) + rpm * Math.max(0, finite(engine.frictionTorquePerRPM, 0.0018)));
  const engineBrakeTorqueNm = Math.max(0, finite(engine.engineBrakeTorqueNm, 38)) * (1 - throttle);
  const revMatchError = state.revMatchTargetOmegaRadps === null ? 0 : state.revMatchTargetOmegaRadps - state.engineOmegaRadps;
  const revMatchTorqueNm = fuelAvailable && shiftActive && transmission.revMatching && revMatchError > 0
    ? Math.min(finite(transmission.revMatchBlipMaxTorqueNm, 140), revMatchError * finite(transmission.revMatchGainNmPerRadps, 0.45))
    : 0;
  const preClutchTorqueNm = combustionTorqueNm + idleControlTorqueNm + revMatchTorqueNm - frictionTorqueNm - engineBrakeTorqueNm;
  const canCouple = gearSelected && clutchEngagement > 1e-4 && !shiftActive;
  const clutchSlipRadps = state.engineOmegaRadps - inputShaftOmega;
  const clutchCapacityNm = Math.max(0, finite(transmission.clutchCapacityNm, 1000)) * clutchEngagement;
  const clutchDamping = Math.max(0, finite(transmission.clutchDampingNmPerRadps, 12));
  let clutchTorqueNm = 0;
  let nextEngineOmega;
  const lockedClutch = luggingApplies && clutchEngagement >= 0.98;
  if (engineRunning && canCouple && lockedClutch) {
    // In the lugging band the clutch is treated as locked: the crankshaft must
    // follow wheel speed, and only net engine torque is available at the input
    // shaft. This avoids the old slip-damper behaviour letting the engine rev
    // independently of a tall gear that has already pulled it below idle.
    clutchTorqueNm = clamp(preClutchTorqueNm, -clutchCapacityNm, clutchCapacityNm);
    nextEngineOmega = inputShaftOmega;
  } else {
    if (engineRunning && canCouple) {
      const requestedClutchTorqueNm = clutchSlipRadps * clutchDamping;
      // Limit ordinary clutch transfer to the current engine reaction plus a
      // small launch reserve. This avoids a torque impulse during normal starts.
      const launchReserveNm = Math.max(0, finite(transmission.clutchLaunchReserveNm, 12));
      const transferLimitNm = Math.min(clutchCapacityNm, Math.abs(preClutchTorqueNm) + launchReserveNm);
      clutchTorqueNm = clamp(requestedClutchTorqueNm, -transferLimitNm, transferLimitNm);
    }
    const engineNetTorqueNm = preClutchTorqueNm - clutchTorqueNm;
    nextEngineOmega = state.engineOmegaRadps + engineNetTorqueNm / inertia * dt;
  }
  const maxOmega = limiterRPM * RPM_TO_RADPS;
  nextEngineOmega = clamp(nextEngineOmega, 0, maxOmega);
  if (nextEngineOmega >= maxOmega - 1e-5) state.revLimiterActive = true;
  state.engineOmegaRadps = nextEngineOmega;
  state.engineRPM = nextEngineOmega * RADPS_TO_RPM;
  state.engineTorqueNm = combustionTorqueNm;
  state.clutchTorqueNm = clutchTorqueNm;
  state.clutchEngagement = clutchEngagement;
  state.clutchSlipRadps = clutchSlipRadps;
  state.gearboxInputOmegaRadps = inputShaftOmega;
  state.engineBrakingTorqueNm = engineBrakeTorqueNm;

  // HY-KERS motor torque is added on the gearbox input side, while regen is
  // returned as negative driven-wheel torque and replaces part of friction braking.
  let motorTorqueNm = 0;
  let motorPowerW = 0;
  let regenPowerW = 0;
  let regenBrakeForceN = 0;
  let regenWheelTorqueNm = 0;
  const batteryCapacityJ = Math.max(1, state.batteryCapacityJ);
  const soc = hybrid.enabled ? clamp(state.batteryEnergyJ / batteryCapacityJ, 0, 1) : 0;
  const motorOmega = Math.max(24, Math.abs(inputShaftOmega || wheelOmega * finalDrive || state.engineOmegaRadps));
  const motorPowerLimitW = Math.max(0, finite(hybrid.motorPowerW, 0));
  const motorTorqueLimitNm = Math.max(0, finite(hybrid.motorPeakTorqueNm, 0));
  if (hybrid.enabled && engineRunning && gearSelected && clutchEngagement > 1e-4 && !shiftActive && throttle > 0.015 && soc > finite(hybrid.minimumAssistSoc, 0.12)) {
    const socScale = clamp((soc - finite(hybrid.minimumAssistSoc, 0.12)) / Math.max(0.05, 1 - finite(hybrid.minimumAssistSoc, 0.12)), 0, 1);
    motorTorqueNm = Math.min(motorTorqueLimitNm, motorPowerLimitW / motorOmega) * throttle * socScale * hybridDeployment.assistScale;
    motorPowerW = Math.min(motorPowerLimitW, motorTorqueNm * motorOmega);
  }

  const gearSpeedLimitMps = gearSelected ? getGearSpeedAtRPM(vehicleConfig, gear, wheelRadiusM, limiterRPM) : Infinity;
  const gearSpeedMarginMps = Number.isFinite(gearSpeedLimitMps) ? Math.max(0.5, gearSpeedLimitMps * 0.018) : 1;
  const gearSpeedTorqueScale = Number.isFinite(gearSpeedLimitMps)
    ? clamp((gearSpeedLimitMps - Math.abs(speedMps)) / gearSpeedMarginMps, 0, 1)
    : 1;
  const gearTorqueMultiplier = getGearWheelTorqueMultiplier(vehicleConfig, gear);
  const rawEngineOutputTorqueNm = (clutchTorqueNm + motorTorqueNm) * gearTorqueMultiplier;
  // A forward gear has a physical speed ceiling at the engine limiter. Fade
  // positive propulsion into that ceiling while retaining engine braking.
  // Tall-gear lugging further reduces positive output as the mechanically
  // coupled engine speed falls below its stable operating band.
  const engineOutputTorqueNm = rawEngineOutputTorqueNm >= 0
    ? rawEngineOutputTorqueNm * gearSpeedTorqueScale * luggingTorqueScale
    : rawEngineOutputTorqueNm;
  const brakeForceN = Math.max(0, finite(driverInputs?.brakeForceN));
  const regenPowerLimitW = Math.max(0, finite(hybrid.regenMaxPowerW, 0)) * hybridDeployment.regenPowerScale * brake;
  const batteryChargeHeadroomScale = clamp((1 - soc) / Math.max(0.04, finite(hybrid.regenTaperSocRange, 0.18)), 0, 1);
  const vehicleSpeedAbs = Math.max(0, Math.abs(speedMps));
  if (hybrid.enabled && engineRunning && gearSelected && !shiftActive && brake > 0.01 && vehicleSpeedAbs > 1.0 && soc < 0.999) {
    const regenerativePowerAvailableW = Math.min(regenPowerLimitW, motorPowerLimitW) * batteryChargeHeadroomScale;
    const regenBrakeShare = clamp(finite(hybrid.regenBrakeShare, 0.42) * hybridDeployment.regenShareScale, 0, 0.8);
    regenBrakeForceN = Math.min(brakeForceN * regenBrakeShare, regenerativePowerAvailableW / Math.max(1.5, vehicleSpeedAbs));
    regenPowerW = regenBrakeForceN * vehicleSpeedAbs;
    regenWheelTorqueNm = regenBrakeForceN * wheelRadiusM;
  }

  const totalOutputTorqueNm = engineOutputTorqueNm - Math.sign(speedMps || wheelOmega || 1) * regenWheelTorqueNm;
  const wheelTorqueNm = [0, 0, 0, 0];
  for (const index of drivenWheelIndices) wheelTorqueNm[index] = totalOutputTorqueNm / drivenWheelCount;
  const wheelForceSumN = wheelTorqueNm.reduce((sum, torque) => sum + torque, 0) / wheelRadiusM;

  const motorEfficiency = clamp(finite(hybrid.motorEfficiency, 0.92), 0.5, 1);
  const regenEfficiency = clamp(finite(hybrid.regenEfficiency, 0.78), 0.5, 1);
  state.batteryEnergyJ = clamp(
    state.batteryEnergyJ - motorPowerW / motorEfficiency * dt + regenPowerW * regenEfficiency * dt,
    0,
    batteryCapacityJ
  );
  state.batterySoc = hybrid.enabled ? state.batteryEnergyJ / batteryCapacityJ : 0;
  state.motorTorqueNm = motorTorqueNm;
  state.motorPowerW = motorPowerW;
  state.regenPowerW = regenPowerW;
  state.regenBrakeForceN = regenBrakeForceN;
  state.gearboxOutputTorqueNm = engineOutputTorqueNm;
  state.wheelTorqueNm = wheelTorqueNm;
  state.revLimiterActive = state.revLimiterActive || state.engineRPM >= limiterRPM - 1e-3;

  const lowRoadSpeedTallGearStall = luggingApplies && coupledEngineRPM < stallSpeedRPM;
  const lowRPMIdleStall = gearSelected && clutchEngagement > 0.72
    && state.engineRPM < stallSpeedRPM && throttle < 0.28;
  // A high gear at a road speed that forces the crank below sustainable RPM
  // can stall even at high throttle. The clutch must be released for this to
  // happen; pressing it removes the mechanical coupling and clears the risk.
  const stallRisk = (lowRoadSpeedTallGearStall || lowRPMIdleStall) && !selfManagingDualClutch;
  return {
    implemented: true,
    engineRPM: state.engineRPM,
    engineTorqueNm: combustionTorqueNm,
    combustionPowerW: Math.max(0, combustionTorqueNm * state.engineOmegaRadps),
    fuelStarved: !fuelAvailable,
    clutchTorqueNm,
    clutchEngagement,
    clutchSlipRadps,
    gearboxInputOmegaRadps: inputShaftOmega,
    gearboxOutputTorqueNm: engineOutputTorqueNm,
    wheelTorqueNm,
    driveForceN: wheelForceSumN,
    motorTorqueNm,
    motorPowerW,
    regenBrakeForceN,
    regenPowerW,
    batterySoc: state.batterySoc,
    stallRisk,
    revLimiterActive: state.revLimiterActive,
    shiftActive,
    gearSpeedLimitMps,
    gearSpeedTorqueScale,
    gearTorqueMultiplier,
    coupledEngineRPM,
    lockedClutch,
    luggingSeverity,
    luggingTorqueScale,
    engineMap: engineMapId,
    mappedThrottle: throttle,
    hybridDeployment: hybrid.enabled ? hybridDeploymentId : 'not-applicable'
  };
}
