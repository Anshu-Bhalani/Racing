const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

function torqueAtRpm(curve, rpm) {
  if (!Array.isArray(curve) || !curve.length) return 1;
  if (rpm <= curve[0].rpm) return Math.max(1, curve[0].torqueNm);
  for (let index = 1; index < curve.length; index++) {
    const next = curve[index];
    if (rpm <= next.rpm) {
      const previous = curve[index - 1];
      const fraction = clamp((rpm - previous.rpm) / Math.max(1, next.rpm - previous.rpm), 0, 1);
      return Math.max(1, previous.torqueNm + (next.torqueNm - previous.torqueNm) * fraction);
    }
  }
  return Math.max(1, curve[curve.length - 1].torqueNm);
}

/** Convert live solver state into bounded audio controls. No signal is inferred from input alone. */
export function derivePhysicsAudioSignals({
  physicsState,
  powertrainState,
  vehicleConfig,
  throttlePct = 0,
  brakePct = 0,
  clutchPct = 0,
  speedMps = 0,
  engineRunning = false,
  engineStalled = false,
  engineTemperature = null
} = {}) {
  const wheels = Array.isArray(physicsState?.wheels) ? physicsState.wheels : [];
  const engine = vehicleConfig?.powertrain?.engine || {};
  const rpm = Math.max(0, finite(powertrainState?.engineRPM));
  const availableTorque = torqueAtRpm(engine.torqueCurve, rpm);
  const engineLoad = clamp(Math.abs(finite(powertrainState?.engineTorqueNm)) / availableTorque, 0, 1.4);
  const maxLongitudinalSlip = wheels.reduce((value, wheel) => Math.max(value, Math.abs(finite(wheel.longitudinalSlipRatio))), 0);
  const maxSlipAngleRad = wheels.reduce((value, wheel) => Math.max(value, Math.abs(finite(wheel.slipAngleRad))), 0);
  const maxFrictionUsage = wheels.reduce((value, wheel) => Math.max(value, clamp(finite(wheel.frictionUsage), 0, 1.5)), 0);
  const wheelSpinCount = wheels.filter(wheel => wheel.wheelSpin === true).length;
  const lockedWheelCount = wheels.filter(wheel => wheel.wheelLocked === true).length;
  const kerbWheelCount = wheels.filter(wheel => String(wheel.surfaceType || '').toLowerCase().includes('kerb')).length;
  const brakingState = physicsState?.brakingState || {};
  const absActive = (brakingState.absActive || wheels.map(wheel => Boolean(wheel.absActive))).some(Boolean);
  const brakeWorkW = wheels.reduce((sum, wheel) => sum + Math.max(0,
    Math.abs(finite(wheel.brakeTorqueNm)) * Math.abs(finite(wheel.angularVelocityRadps))), 0);
  const brakeThermalPowerW = (brakingState.brakePowerW || []).reduce((sum, value) => sum + Math.max(0, finite(value)), 0);
  const suspensionWheels = physicsState?.suspensionState?.wheels || [];
  const suspensionCompressionRateMps = suspensionWheels.reduce((value, wheel) => Math.max(value, Math.max(0, finite(wheel.compressionRateMps))), 0);
  const suspensionReboundRateMps = suspensionWheels.reduce((value, wheel) => Math.max(value, Math.max(0, -finite(wheel.compressionRateMps))), 0);
  const suspensionMotion = suspensionWheels.reduce((sum, wheel) => sum + Math.abs(finite(wheel.compressionRateMps)), 0) / Math.max(1, suspensionWheels.length);
  const aero = physicsState?.aerodynamicsState || {};
  const dragN = Math.max(0, finite(aero.dragForceN, finite(aero.dragN)));
  const downforceN = Math.max(0, finite(aero.downforceN));
  const engineBrakeNm = Math.max(0, Math.abs(finite(powertrainState?.engineBrakingTorqueNm)));
  const hybrid = vehicleConfig?.powertrain?.hybrid || {};
  const motorTorqueNm = hybrid.enabled ? Math.max(0, finite(powertrainState?.motorTorqueNm)) : 0;
  const motorPowerW = hybrid.enabled ? Math.max(0, finite(powertrainState?.motorPowerW)) : 0;
  const regenPowerW = hybrid.enabled ? Math.max(0, finite(powertrainState?.regenPowerW)) : 0;
  const motorSpeedRPM = Math.abs(finite(powertrainState?.gearboxInputOmegaRadps)) * 60 / (Math.PI * 2);
  const hybridMotorActivity = hybrid.enabled
    ? clamp(Math.max(
      motorTorqueNm / Math.max(1, finite(hybrid.motorPeakTorqueNm, 1)),
      motorPowerW / Math.max(1, finite(hybrid.motorPowerW, 1))
    ), 0, 1)
    : 0;
  const hybridRegenActivity = hybrid.enabled
    ? clamp(regenPowerW / Math.max(1, finite(hybrid.regenMaxPowerW, finite(hybrid.motorPowerW, 1))), 0, 1)
    : 0;
  const maxWheelBrakeTempC = wheels.reduce((value, wheel) => Math.max(value, finite(wheel.brakeTemperatureC)), 0);
  const maxTyreTempC = wheels.reduce((value, wheel) => Math.max(value, finite(wheel.tyreTemperatureC)), 0);
  const speed = Math.max(0, finite(speedMps, finite(physicsState?.speedMps)));
  return {
    engineLoad,
    throttle: clamp(finite(throttlePct) / 100, 0, 1),
    brake: clamp(finite(brakePct) / 100, 0, 1),
    clutch: clamp(finite(clutchPct) / 100, 0, 1),
    speedMps: speed,
    speedKmh: speed * 3.6,
    engineBraking: clamp(engineBrakeNm / Math.max(40, availableTorque), 0, 1),
    motorTorqueNm,
    motorPowerW,
    motorSpeedRPM,
    hybridMotorActivity,
    hybridRegenActivity,
    wheelSpin: clamp(wheelSpinCount / 2 + maxLongitudinalSlip * 0.7, 0, 1),
    wheelSpinCount,
    kerbWheelCount,
    wheelLock: clamp(lockedWheelCount / 2 + (lockedWheelCount ? maxLongitudinalSlip * 0.2 : 0), 0, 1),
    lockedWheelCount,
    tyreSqueal: clamp(maxSlipAngleRad / 0.20 * maxFrictionUsage, 0, 1),
    tyreScrub: clamp(maxSlipAngleRad / 0.28 + maxFrictionUsage * 0.25, 0, 1),
    maxLongitudinalSlip,
    maxSlipAngleRad,
    maxFrictionUsage,
    absActive,
    absLevel: absActive ? clamp((brakingState.absPressureScale || []).reduce((value, scale) => Math.max(value, 1 - finite(scale, 1)), 0), 0, 1) : 0,
    brakeWorkW,
    brakeThermalPowerW,
    suspensionCompressionRateMps,
    suspensionReboundRateMps,
    suspensionMotion,
    dragN,
    downforceN,
    aeroNoise: clamp((dragN / Math.max(100, vehicleConfig?.massKg * 2.5)) + speed / 100, 0, 1),
    maxWheelBrakeTempC,
    maxTyreTempC,
    engineTemperatureC: finite(engineTemperature?.temperatureC, null),
    engineRunning: Boolean(engineRunning && !engineStalled),
    rpm
  };
}

export function getPhysicsAudioTransitionSignals(previous = {}, current = {}) {
  return {
    wheelLockStarted: !previous.wheelLocked && current.lockedWheelCount > 0,
    wheelSpinStarted: !previous.wheelSpinning && current.wheelSpinCount > 0,
    kerbStarted: (previous.kerbWheelCount || 0) === 0 && current.kerbWheelCount > 0,
    absStarted: !previous.absActive && current.absActive,
    strongSuspensionCompression: current.suspensionCompressionRateMps > 1.35 && finite(previous.suspensionCompressionRateMps) <= 1.35,
    strongSuspensionRebound: current.suspensionReboundRateMps > 1.1 && finite(previous.suspensionReboundRateMps) <= 1.1
  };
}
