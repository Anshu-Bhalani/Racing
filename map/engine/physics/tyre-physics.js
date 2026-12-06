/**
 * Slip-based tyre forces with combined-slip friction-ellipse saturation.
 * All inputs and outputs use SI units; positive longitudinal values are in the
 * direction the wheel is pointing and positive lateral values point right.
 */
import { evaluateTyreCondition } from './endurance.js';

export const TYRE_PHYSICS_STATUS = 'active-four-wheel-slip-model-with-endurance-condition';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

export function createTyrePhysicsState(wheelCount = 4) {
  return Array.from({ length: Math.max(0, wheelCount) }, () => ({
    normalLoadN: 0,
    longitudinalSlipRatio: 0,
    slipAngleRad: 0,
    longitudinalForceN: 0,
    lateralForceN: 0,
    availableGripN: 0,
    frictionUsage: 0,
    wheelAngularVelocityRadps: 0,
    wheelSpin: false,
    wheelLocked: false,
    surfaceType: 'dry-asphalt',
    surfaceGripScale: 1,
    surfaceBrakingGripScale: 1,
    surfaceWetness: 0,
    puddleDepthM: 0,
    tyreTemperatureC: 25,
    tyreHeatPowerW: 0
  }));
}

function frictionEllipseLimit(longitudinalForceN, lateralForceN, maxLongitudinalN, maxLateralN) {
  const longRatio = maxLongitudinalN > 1e-6 ? longitudinalForceN / maxLongitudinalN : 0;
  const latRatio = maxLateralN > 1e-6 ? lateralForceN / maxLateralN : 0;
  const usage = Math.hypot(longRatio, latRatio);
  if (usage <= 1 || usage < 1e-9) return { longitudinalForceN, lateralForceN, usage };
  const scale = 1 / usage;
  return {
    longitudinalForceN: longitudinalForceN * scale,
    lateralForceN: lateralForceN * scale,
    usage: 1
  };
}

/** Evaluate one force result for each wheel, retaining mild tyre relaxation. */
export function evaluateTyrePhysics(wheelInputs, vehicleConfig, previousState = []) {
  const inputs = Array.isArray(wheelInputs) ? wheelInputs : [];
  const tyres = vehicleConfig?.tyres || {};
  const globalGripScale = Math.max(0.1, finite(tyres.frictionScale, 1));
  const minSlipSpeed = Math.max(0.25, finite(tyres.minimumSlipSpeedMps, 2.2));
  const thermal = tyres.thermal || {};

  const wheelForces = inputs.map((input, index) => {
    const axleConfig = input.front ? (tyres.front || {}) : (tyres.rear || {});
    const normalLoadN = Math.max(0, finite(input.normalLoadN));
    const radiusM = Math.max(0.05, finite(input.wheelRadiusM, 0.34));
    const longitudinalSpeedMps = finite(input.longitudinalSpeedMps);
    const lateralSpeedMps = finite(input.lateralSpeedMps);
    const wheelAngularVelocityRadps = finite(input.wheelAngularVelocityRadps);
    const surfaceSpeedMps = wheelAngularVelocityRadps * radiusM;
    const denominator = Math.max(Math.abs(longitudinalSpeedMps), minSlipSpeed);
    const longitudinalSlipRatio = clamp((surfaceSpeedMps - longitudinalSpeedMps) / denominator, -5, 5);
    const slipAngleRad = clamp(
      Math.atan2(lateralSpeedMps, Math.max(Math.abs(longitudinalSpeedMps), 0.65)),
      -1.15,
      1.15
    );

    const surfaceGripScale = clamp(finite(input.surfaceGripScale, 1), 0.1, 1.15);
    const vehicleGripScale = clamp(finite(input.vehicleGripScale, 1), 0.25, 1.05);
    const surfaceBrakingGripScale = clamp(finite(input.surfaceBrakingGripScale, 1), 0.1, 1.15);
    const tyreCondition = input.tyreCondition || {};
    const enduranceGrip = evaluateTyreCondition(tyreCondition, finite(input.surfaceWetness));
    const frictionCoefficient = Math.max(0.2, finite(axleConfig.frictionCoefficient, 1.65) * globalGripScale * surfaceGripScale * vehicleGripScale);
    const loadSensitivity = Math.max(0, finite(axleConfig.loadSensitivityExponent, 0.055));
    const referenceLoadN = Math.max(500, finite(axleConfig.referenceLoadN, 3500));
    const loadFactor = normalLoadN > 1 ? Math.pow(referenceLoadN / normalLoadN, loadSensitivity) : 1;
    const baseMu = frictionCoefficient * loadFactor * enduranceGrip.gripScale;
    const movingDirection = Math.sign(longitudinalSpeedMps || input.driveTorqueNm || 1);
    const propulsiveSlip = longitudinalSlipRatio * movingDirection >= 0;
    const longitudinalGripScale = propulsiveSlip
      ? Math.max(0.2, finite(axleConfig.accelerationGripScale, 1))
      : Math.max(0.2, finite(axleConfig.brakingGripScale, 1));
    const lateralGripScale = Math.max(0.2, finite(axleConfig.lateralGripScale, 1));
    const brakingSurfaceFactor = propulsiveSlip ? 1 : surfaceBrakingGripScale / Math.max(0.1, surfaceGripScale);
    const maxLongitudinalN = normalLoadN * baseMu * longitudinalGripScale * brakingSurfaceFactor;
    const maxLateralN = normalLoadN * baseMu * lateralGripScale;

    const longitudinalStiffness = Math.max(100, finite(axleConfig.longitudinalStiffnessNPerSlip, 10500));
    const corneringStiffness = Math.max(1000, finite(axleConfig.corneringStiffnessNPerRad, 82000));
    const rawLongitudinalForceN = longitudinalStiffness * Math.tanh(longitudinalSlipRatio * 1.8);
    const rawLateralForceN = -corneringStiffness * Math.tan(slipAngleRad);
    const limited = frictionEllipseLimit(
      rawLongitudinalForceN,
      rawLateralForceN,
      maxLongitudinalN,
      maxLateralN
    );

    const previous = previousState[index] || {};
    const thermalAmbientC = finite(thermal.ambientTemperatureC, 25);
    const thermalCapacityJPerC = Math.max(5000, finite(thermal.thermalCapacityJPerC, 36000));
    const coolingCoefficientWPerC = Math.max(0, finite(thermal.coolingCoefficientWPerC, 7.5));
    const heatFraction = clamp(finite(thermal.slipWorkToHeatFraction, 0.18), 0, 1);
    const slipWorkPowerW = Math.abs(limited.longitudinalForceN * (surfaceSpeedMps - longitudinalSpeedMps)) +
      Math.abs(limited.lateralForceN * lateralSpeedMps);
    const tyreTemperatureC = Math.max(thermalAmbientC, finite(previous.tyreTemperatureC, thermalAmbientC));
    const airflowFactor = 1 + Math.min(2.5, Math.abs(finite(input.airSpeedMps)) / 45);
    const coolingPowerW = coolingCoefficientWPerC * airflowFactor * Math.max(0, tyreTemperatureC - thermalAmbientC);
    const nextTyreTemperatureC = clamp(
      tyreTemperatureC + (slipWorkPowerW * heatFraction - coolingPowerW) * Math.max(0, finite(input.dtSeconds, 1 / 120)) / thermalCapacityJPerC,
      thermalAmbientC,
      180
    );
    const relaxationSeconds = Math.max(0.005, finite(axleConfig.relaxationTimeSeconds, 0.035));
    const relaxation = 1 - Math.exp(-Math.max(0, finite(input.dtSeconds, 1 / 120)) / relaxationSeconds);
    const relaxedLongitudinal = finite(previous.longitudinalForceN) +
      (limited.longitudinalForceN - finite(previous.longitudinalForceN)) * relaxation;
    const relaxedLateral = finite(previous.lateralForceN) +
      (limited.lateralForceN - finite(previous.lateralForceN)) * relaxation;
    const finalForces = frictionEllipseLimit(
      relaxedLongitudinal,
      relaxedLateral,
      maxLongitudinalN,
      maxLateralN
    );
    const availableGripN = normalLoadN * baseMu;
    const frictionUsage = Math.hypot(
      maxLongitudinalN > 1e-6 ? finalForces.longitudinalForceN / maxLongitudinalN : 0,
      maxLateralN > 1e-6 ? finalForces.lateralForceN / maxLateralN : 0
    );
    const wheelSpin = Math.abs(longitudinalSlipRatio) > Math.max(0.16, finite(axleConfig.wheelSpinSlipThreshold, 0.24)) &&
      Math.abs(input.driveTorqueNm || 0) > 10;
    const wheelLocked = Math.abs(wheelAngularVelocityRadps) < 1.25 &&
      Math.abs(longitudinalSpeedMps) > 3 && Math.abs(input.brakeTorqueNm || 0) > 30;

    return {
      normalLoadN,
      longitudinalSlipRatio,
      slipAngleRad,
      longitudinalForceN: finalForces.longitudinalForceN,
      lateralForceN: finalForces.lateralForceN,
      availableGripN,
      frictionUsage: clamp(frictionUsage, 0, 1.000001),
      wheelAngularVelocityRadps,
      wheelSpin,
      wheelLocked,
      surfaceType: String(input.surfaceType || 'dry-asphalt'),
      surfaceGripScale,
      vehicleGripScale,
      surfaceBrakingGripScale,
      surfaceWetness: clamp(finite(input.surfaceWetness), 0, 1),
      puddleDepthM: Math.max(0, finite(input.puddleDepthM)),
      tyreTemperatureC: nextTyreTemperatureC,
      tyreHeatPowerW: slipWorkPowerW * heatFraction,
      groundTravelSpeedMps: Math.hypot(longitudinalSpeedMps, lateralSpeedMps),
      tyreCompound: String(tyreCondition.compound || previous.tyreCompound || 'standard'),
      tyreWearFraction: clamp(finite(tyreCondition.wearFraction, finite(previous.tyreWearFraction)), 0, 1),
      tyrePressureKPa: Math.max(0, finite(tyreCondition.pressureKPa, finite(previous.tyrePressureKPa))),
      tyreTemperatureGripScale: enduranceGrip.temperatureGripScale,
      tyreWearGripScale: enduranceGrip.wearGripScale,
      tyrePressureGripScale: enduranceGrip.pressureGripScale,
      tyreDamageGripScale: enduranceGrip.damageGripScale,
      maxLongitudinalForceN: maxLongitudinalN,
      maxLateralForceN: maxLateralN
    };
  });

  return { implemented: true, wheelForces };
}
