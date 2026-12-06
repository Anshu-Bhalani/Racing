/**
 * Physics telemetry projection. Every reported value is copied or derived
 * from the live solver state; this module never synthesises vehicle values.
 */
const GRAVITY_MPS2 = 9.80665;
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function createPhysicsTelemetrySnapshot({
  state,
  powertrainState,
  vehicleConfig,
  controls = {},
  gear = 0,
  modelId = 'unknown',
  damage = {},
  vehicleDamage = 0,
  enduranceState = null,
  engineThermalState = null,
  elapsedSeconds = 0,
  stepCostMs = 0,
  diagnostics = null
} = {}) {
  if (!state || !vehicleConfig) return null;
  const wheels = (state.wheels || []).map((wheel, index) => {
    const layout = controls.wheelLayout?.[index] || {};
    const radiusM = Math.max(0.05, finite(layout.wheelRadiusM, layout.front ? vehicleConfig.wheelRadiusFrontM : vehicleConfig.wheelRadiusRearM));
    const brakingState = state.brakingState || {};
    // Read pressure from the braking solver's per-wheel hydraulic circuit state;
    // it already includes driver pedal input and ABS pressure modulation.
    const wheelBrakePressurePa = Math.max(0, finite(brakingState.wheelPressurePa?.[index], finite(wheel.brakePressurePa)));
    return {
      index,
      name: String(layout.name || ['FL', 'FR', 'RL', 'RR'][index] || `W${index + 1}`),
      speedKmh: finite(wheel.angularVelocityRadps) * radiusM * 3.6,
      angularSpeedRadps: finite(wheel.angularVelocityRadps),
      longitudinalSlipRatio: finite(wheel.longitudinalSlipRatio),
      slipAngleDeg: finite(wheel.slipAngleRad) * 180 / Math.PI,
      longitudinalForceN: finite(wheel.longitudinalForceN),
      lateralForceN: finite(wheel.lateralForceN),
      tyreTemperatureC: finite(wheel.tyreTemperatureC, vehicleConfig.tyres?.thermal?.ambientTemperatureC ?? 25),
      brakeTemperatureC: finite(wheel.brakeTemperatureC, vehicleConfig.braking?.ambientTemperatureC ?? 25),
      brakePressureBar: wheelBrakePressurePa / 100000,
      brakeTorqueNm: finite(wheel.brakeTorqueNm),
      suspensionCompressionMm: finite(wheel.suspensionCompressionM) * 1000,
      suspensionTravelMm: finite(wheel.suspensionTravelM) * 1000,
      normalLoadN: finite(wheel.normalLoadN),
      availableGripN: finite(wheel.availableGripN),
      surfaceType: String(wheel.surfaceType || 'unknown'),
      wheelSpin: Boolean(wheel.wheelSpin),
      wheelLocked: Boolean(wheel.wheelLocked)
    };
  });
  const speedMps = Math.max(0, finite(state.speedMps));
  const engine = powertrainState || {};
  const gLong = finite(state.accelerationMps2?.z) / GRAVITY_MPS2;
  const gLat = finite(state.accelerationMps2?.x) / GRAVITY_MPS2;
  const categories = Object.fromEntries(Object.entries(damage || {}).map(([key, value]) => [key, clamp(finite(value), 0, 100)]));
  const brakePressureAverageBar = wheels.length
    ? wheels.reduce((sum, wheel) => sum + wheel.brakePressureBar, 0) / wheels.length
    : 0;

  return {
    modelId,
    wheelPositionsM: (controls.wheelLayout || []).map(wheel => ({ name: String(wheel.name || ''), front: Boolean(wheel.front), xM: finite(wheel.xM), yM: finite(wheel.yM), zM: finite(wheel.zM), wheelRadiusM: Math.max(0.05, finite(wheel.wheelRadiusM)) })),
    elapsedSeconds: Math.max(0, finite(elapsedSeconds)),
    speedKmh: speedMps * 3.6,
    engineRPM: finite(engine.engineRPM),
    gear: Math.trunc(finite(gear)),
    engineTorqueNm: finite(engine.engineTorqueNm),
    engineTemperatureC: engineThermalState && Number.isFinite(engineThermalState.temperatureC) ? engineThermalState.temperatureC : null,
    engineTemperatureWarning: Boolean(engineThermalState?.warning),
    engineTemperatureCritical: Boolean(engineThermalState?.critical),
    motorTorqueNm: finite(engine.motorTorqueNm),
    throttlePct: clamp(finite(controls.throttle), 0, 100),
    brakePct: clamp(finite(controls.brake), 0, 100),
    brakePressureAverageBar,
    brakePressureByWheelBar: wheels.map(wheel => wheel.brakePressureBar),
    clutchPositionPct: clamp(finite(controls.clutch), 0, 100),
    steeringAngleDeg: finite(controls.steeringAngleDeg),
    longitudinalG: gLong,
    lateralG: gLat,
    yawRateRadps: finite(state.yawRateRadps),
    wheels,
    aerodynamicDownforceN: finite(state.aerodynamicsState?.downforceN),
    frontDownforceN: finite(state.aerodynamicsState?.frontDownforceN),
    rearDownforceN: finite(state.aerodynamicsState?.rearDownforceN),
    damagePct: clamp(finite(vehicleDamage), 0, 100),
    damageCategories: categories,
    batteryChargePct: vehicleConfig.powertrain?.hybrid?.enabled ? clamp(finite(engine.batterySoc) * 100, 0, 100) : null,
    endurance: enduranceState?.enabled ? {
      fuelRemainingL: Math.max(0, finite(enduranceState.fuel?.remainingL)),
      fuelCapacityL: Math.max(0, finite(enduranceState.fuel?.capacityL)),
      fuelUsedL: Math.max(0, finite(enduranceState.fuel?.usedL)),
      estimatedRangeKm: enduranceState.fuel?.distanceM > 50 && enduranceState.fuel?.usedL > 0
        ? Math.max(0, finite(enduranceState.fuel.remainingL) / (enduranceState.fuel.usedL / (enduranceState.fuel.distanceM / 1000)))
        : null,
      tyreCompound: String(enduranceState.selectedCompound || 'medium'),
      tyres: (enduranceState.tyres || []).map(tyre => ({
        compound: String(tyre.compound || enduranceState.selectedCompound || 'medium'),
        wearPct: clamp(finite(tyre.wearFraction) * 100, 0, 100),
        temperatureC: finite(tyre.temperatureC),
        pressureKPa: finite(tyre.pressureKPa),
        distanceKm: Math.max(0, finite(tyre.distanceM) / 1000)
      }))
    } : null,
    tyreMaximumSlip: wheels.reduce((maximum, wheel) => Math.max(maximum, Math.abs(wheel.longitudinalSlipRatio)), 0),
    maximumSuspensionTravelMm: wheels.reduce((maximum, wheel) => Math.max(maximum, Math.abs(wheel.suspensionTravelMm)), 0),
    stepCostMs: Math.max(0, finite(stepCostMs)),
    diagnostics
  };
}

export function formatPhysicsTelemetryValue(value, digits = 1) {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}
