/** Per-wheel hydraulic braking, ABS pressure modulation and disc thermal model. */
export const BRAKING_STATUS = 'active-per-wheel-braking-abs-thermal-fade';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

export function createBrakingState(wheelCount = 4) {
  const count = Math.max(0, Math.floor(wheelCount));
  return {
    pedalInput: 0,
    frontBias: 0.62,
    wheelBrakeTorqueNm: Array(count).fill(0),
    wheelPressurePa: Array(count).fill(0),
    stabilityBrakeTorqueNm: Array(count).fill(0),
    absActive: Array(count).fill(false),
    absPressureScale: Array(count).fill(1),
    brakingSlip: Array(count).fill(0),
    temperatureC: Array(count).fill(25),
    fadeFactor: Array(count).fill(1),
    brakePowerW: Array(count).fill(0)
  };
}

/**
 * Apply a requested hydraulic brake force at each wheel. ABS modulates each
 * wheel's pressure independently from measured wheel/road slip. Disc heat and
 * fade are integrated in SI units; tyre forces remain the final grip limit.
 */
export function stepBraking(state, driverInputs, wheelData, vehicleConfig, dtSeconds) {
  const wheels = Array.isArray(wheelData) ? wheelData : [];
  const dt = clamp(finite(dtSeconds, 1 / 120), 1e-5, 0.1);
  const brake = clamp(finite(driverInputs?.brake), 0, 1);
  const massKg = Math.max(1, finite(vehicleConfig?.massKg, 1500));
  const brakeConfig = vehicleConfig?.braking || {};
  const maxDeceleration = Math.max(1, finite(brakeConfig.maximumDecelerationMps2, 14));
  const requestedForceN = Math.max(0, finite(driverInputs?.brakeForceN, brake * massKg * maxDeceleration));
  const configBias = clamp(finite(brakeConfig.frontBias, 0.62), 0.5, 0.8);
  const frontBias = clamp(finite(driverInputs?.brakeBalance, configBias), 0.5, 0.8);
  const frontCount = Math.max(1, wheels.filter(wheel => wheel.front).length);
  const rearCount = Math.max(1, wheels.filter(wheel => !wheel.front).length);
  const maximumTorqueNm = Math.max(300, finite(brakeConfig.maximumWheelTorqueNm, 2600));
  const maximumHydraulicPressurePa = Math.max(0, finite(brakeConfig.maximumHydraulicPressurePa));
  const absLevel = Math.round(clamp(finite(driverInputs?.absLevel, 3), 0, 5));
  const absEnabled = absLevel > 0;
  const ambientC = finite(brakeConfig.ambientTemperatureC, 25);
  const fadeStartC = Math.max(100, finite(brakeConfig.fadeStartTemperatureC, 520));
  const fadeEndC = Math.max(fadeStartC + 50, finite(brakeConfig.fadeEndTemperatureC, 850));
  const minimumFade = clamp(finite(brakeConfig.minimumFadeFactor, 0.55), 0.2, 1);
  const releaseRate = Math.max(1, finite(brakeConfig.absPressureReleasePerSecond, 18));
  const buildRate = Math.max(0.1, finite(brakeConfig.absPressureBuildPerSecond, 3.2));
  const targetSlipBase = clamp(finite(brakeConfig.absTargetSlipRatio, 0.145), 0.08, 0.22);
  const levelTarget = absLevel > 0 ? clamp(targetSlipBase - (absLevel - 3) * 0.012, 0.09, 0.2) : 1;

  const nextState = state || createBrakingState(wheels.length);
  while (nextState.temperatureC.length < wheels.length) nextState.temperatureC.push(ambientC);
  while (nextState.absPressureScale.length < wheels.length) nextState.absPressureScale.push(1);
  while (nextState.wheelPressurePa.length < wheels.length) nextState.wheelPressurePa.push(0);
  nextState.pedalInput = brake;
  nextState.frontBias = frontBias;

  const stabilityTorques = Array.isArray(driverInputs?.stabilityBrakeTorquesNm)
    ? driverInputs.stabilityBrakeTorquesNm : [];
  const torques = wheels.map((wheel, index) => {
    const axleShare = wheel.front ? frontBias / frontCount : (1 - frontBias) / rearCount;
    const radiusM = Math.max(0.05, finite(wheel.wheelRadiusM, 0.34));
    const baseTorque = clamp(requestedForceN * axleShare * radiusM, 0, maximumTorqueNm);
    const speedMps = finite(wheel.longitudinalSpeedMps);
    const omega = finite(wheel.wheelAngularVelocityRadps);
    const rollingSign = Math.sign(speedMps || omega || 1);
    const surfaceSpeed = omega * radiusM;
    const slipRatio = (surfaceSpeed - speedMps) / Math.max(Math.abs(speedMps), 2.2);
    const brakingSlip = clamp(-slipRatio * rollingSign, -0.2, 1.2);
    nextState.brakingSlip[index] = brakingSlip;

    let pressureScale = clamp(finite(nextState.absPressureScale[index], 1), 0, 1);
    let absActive = false;
    if (absEnabled && brake > 0.015 && Math.abs(speedMps) > 2.5 && brakingSlip > levelTarget + 0.015) {
      const excess = brakingSlip - levelTarget;
      pressureScale = clamp(pressureScale - releaseRate * dt * clamp(excess * 4.5, 0.25, 1.8), 0.05, 1);
      absActive = true;
    } else if (absEnabled && brake > 0.015 && Math.abs(speedMps) > 2.5) {
      pressureScale = clamp(pressureScale + buildRate * dt, 0.05, 1);
    } else {
      pressureScale = clamp(pressureScale + buildRate * dt * 2, 0.05, 1);
    }
    if (!absEnabled) pressureScale = 1;
    nextState.absPressureScale[index] = pressureScale;
    nextState.absActive[index] = absActive;
    const hydraulicPressurePa = maximumHydraulicPressurePa * brake * pressureScale;
    nextState.wheelPressurePa[index] = hydraulicPressurePa;

    const temperature = Math.max(ambientC, finite(nextState.temperatureC[index], ambientC));
    const fadeProgress = clamp((temperature - fadeStartC) / (fadeEndC - fadeStartC), 0, 1);
    const fadeFactor = 1 - fadeProgress * (1 - minimumFade);
    nextState.fadeFactor[index] = fadeFactor;
    const stabilityTorque = clamp(finite(stabilityTorques[index]), 0, maximumTorqueNm * 0.35);
    const effectiveTorque = clamp((baseTorque * pressureScale + stabilityTorque) * fadeFactor, 0, maximumTorqueNm);
    const brakePowerW = effectiveTorque * Math.abs(omega);
    nextState.brakePowerW[index] = brakePowerW;

    const discThermalCapacity = Math.max(500, finite(
      wheel.front ? brakeConfig.frontDiscThermalCapacityJPerC : brakeConfig.rearDiscThermalCapacityJPerC,
      wheel.front ? 4600 : 3900
    ));
    const coolingCoefficient = Math.max(0, finite(brakeConfig.coolingCoefficientWPerC, 24));
    const coolingSpeedFactor = 1 + Math.min(2.5, Math.abs(speedMps) / 45);
    const coolingW = coolingCoefficient * coolingSpeedFactor * Math.max(0, temperature - ambientC);
    const nextTemperature = clamp(temperature + (brakePowerW * 0.88 - coolingW) * dt / discThermalCapacity, ambientC, 1100);
    nextState.temperatureC[index] = nextTemperature;

    const stabilityApplied = stabilityTorque * fadeFactor;
    nextState.stabilityBrakeTorqueNm[index] = stabilityApplied;
    return effectiveTorque;
  });

  nextState.wheelBrakeTorqueNm = torques;
  return {
    implemented: true,
    state: nextState,
    requestedForceN,
    frontBias,
    wheelBrakeTorqueNm: torques,
    wheelPressurePa: [...nextState.wheelPressurePa],
    absActive: [...nextState.absActive],
    absPressureScale: [...nextState.absPressureScale],
    brakingSlip: [...nextState.brakingSlip],
    temperatureC: [...nextState.temperatureC],
    fadeFactor: [...nextState.fadeFactor]
  };
}
