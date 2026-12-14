/**
 * Deterministic endurance state for fuel and four individual tyres.
 * All quantities use SI units except fuel volume (litres) and tyre pressure (kPa).
 * Tyre wear is driven by travelled distance, measured slip work and friction use;
 * no random degradation is applied.
 */
export const ENDURANCE_PHYSICS_STATUS = 'active-fuel-tyre-wear-pressure-and-compound-model';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export const TYRE_COMPOUNDS = Object.freeze({
  soft: Object.freeze({ label: 'Soft', dryGripScale: 1.055, wetGripScale: 0.73, optimalTemperatureC: 94, temperatureWindowC: 32, wearFractionPerKm: 0.0075, slipWearFractionPerMJ: 0.0012 }),
  medium: Object.freeze({ label: 'Medium', dryGripScale: 1.015, wetGripScale: 0.81, optimalTemperatureC: 88, temperatureWindowC: 38, wearFractionPerKm: 0.0048, slipWearFractionPerMJ: 0.00085 }),
  hard: Object.freeze({ label: 'Hard', dryGripScale: 0.975, wetGripScale: 0.84, optimalTemperatureC: 82, temperatureWindowC: 44, wearFractionPerKm: 0.0028, slipWearFractionPerMJ: 0.00055 }),
  intermediate: Object.freeze({ label: 'Intermediate', dryGripScale: 0.965, wetGripScale: 1.025, optimalTemperatureC: 72, temperatureWindowC: 34, wearFractionPerKm: 0.0044, slipWearFractionPerMJ: 0.00075 }),
  wet: Object.freeze({ label: 'Wet', dryGripScale: 0.89, wetGripScale: 1.075, optimalTemperatureC: 62, temperatureWindowC: 30, wearFractionPerKm: 0.0052, slipWearFractionPerMJ: 0.0009 })
});

function enduranceConfig(vehicleConfig = {}) {
  return vehicleConfig.endurance || {};
}

function tyreConfig(vehicleConfig = {}) {
  return vehicleConfig.tyres || {};
}

function coldPressureFor(config, index) {
  const pressure = config.tyres?.coldPressureKPa;
  if (typeof pressure === 'number') return pressure;
  if (Array.isArray(pressure)) return finite(pressure[index], 205);
  return finite(index < 2 ? pressure?.front : pressure?.rear, 205);
}

function hotPressureFor(config, index) {
  const pressure = config.tyres?.targetHotPressureKPa;
  if (typeof pressure === 'number') return pressure;
  return finite(index < 2 ? pressure?.front : pressure?.rear, 225);
}

function makeTyre(index, config, compoundId) {
  const cold = Math.max(100, coldPressureFor(config, index));
  const compound = TYRE_COMPOUNDS[compoundId] ? compoundId : 'medium';
  const ambient = finite(tyreConfig(config).thermal?.ambientTemperatureC, 25);
  return {
    index,
    compound,
    wearFraction: 0,
    damageFraction: 0,
    temperatureC: ambient,
    coldPressureKPa: cold,
    targetHotPressureKPa: Math.max(120, hotPressureFor(config, index)),
    pressureKPa: cold,
    distanceM: 0,
    slipWorkJ: 0
  };
}

export function createEnduranceState(vehicleConfig = {}, {
  enabled = false,
  startFuelFraction = 1,
  compound = enduranceConfig(vehicleConfig).defaultTyreCompound || 'medium'
} = {}) {
  const fuel = enduranceConfig(vehicleConfig).fuel || {};
  const capacityL = Math.max(1, finite(fuel.tankCapacityL, 80));
  const initialFraction = clamp(finite(startFuelFraction, 1), 0, 1);
  const selectedCompound = TYRE_COMPOUNDS[compound] ? compound : 'medium';
  return {
    implemented: true,
    enabled: Boolean(enabled),
    vehicleId: String(vehicleConfig.vehicleId || vehicleConfig.modelId || 'vehicle'),
    fuel: {
      capacityL,
      remainingL: capacityL * initialFraction,
      usedL: 0,
      consumptionLps: 0,
      distanceM: 0,
      lastConsumptionLps: 0,
      reserveL: Math.max(0, finite(fuel.reserveL, capacityL * 0.12)),
      fuelStarved: false,
      bsfcGPerKWh: Math.max(100, finite(fuel.brakeSpecificFuelConsumptionGPerKWh, 285)),
      densityKgPerL: Math.max(0.5, finite(fuel.densityKgPerL, 0.745)),
      idleConsumptionLph: Math.max(0, finite(fuel.idleConsumptionLph, 0.7)),
      refuelRateLps: Math.max(0.1, finite(fuel.refuelRateLps, 2.0))
    },
    selectedCompound,
    tyres: Array.from({ length: 4 }, (_, index) => makeTyre(index, { ...vehicleConfig, tyres: tyreConfig(vehicleConfig) }, selectedCompound)),
    lastUpdatedSeconds: 0,
    totalTyreWearFraction: 0
  };
}

export function resetEnduranceState(state, vehicleConfig = {}, options = {}) {
  const fresh = createEnduranceState(vehicleConfig, {
    enabled: options.enabled ?? state?.enabled ?? false,
    startFuelFraction: options.startFuelFraction ?? 1,
    compound: options.compound ?? state?.selectedCompound ?? enduranceConfig(vehicleConfig).defaultTyreCompound
  });
  if (!state) return fresh;
  Object.assign(state, fresh);
  return state;
}

export function setEnduranceEnabled(state, enabled, vehicleConfig = {}, options = {}) {
  if (!state) return createEnduranceState(vehicleConfig, { enabled, ...options });
  const next = Boolean(enabled);
  if (next && !state.enabled && options.resetOnEnable !== false) {
    resetEnduranceState(state, vehicleConfig, {
      enabled: true,
      startFuelFraction: options.startFuelFraction ?? 1,
      compound: options.compound ?? state.selectedCompound
    });
  } else {
    state.enabled = next;
  }
  return state;
}

export function selectPitTyreCompound(state, compoundId) {
  if (!state || !TYRE_COMPOUNDS[compoundId]) return false;
  state.selectedCompound = compoundId;
  return true;
}

/** Return the current per-wheel condition consumed by the force-based tyre solver. */
export function getTyreConditionInputs(state, wheelDamage = null, options = {}) {
  const includeWhenDisabled = options?.includeWhenDisabled === true;
  if (!state || !Array.isArray(state.tyres) || (!state.enabled && !includeWhenDisabled)) return null;
  const vehicleConfig = options?.vehicleConfig || {};
  const ambientC = finite(vehicleConfig.tyres?.thermal?.ambientTemperatureC, 25);
  const pressureTemperatureRatio = clamp(finite(vehicleConfig.endurance?.tyres?.pressureTemperatureRatio, 0.42), 0.05, 1);
  const ambientK = ambientC + 273.15;
  const atmosphereKPa = 101.325;
  return state.tyres.map((tyre, index) => {
    const wheelTemperatureC = finite(options?.wheelStates?.[index]?.tyreTemperatureC, finite(tyre.temperatureC, ambientC));
    const coldPressureKPa = finite(tyre.coldPressureKPa, 205);
    const targetHotPressureKPa = finite(tyre.targetHotPressureKPa, 225);
    // Even with endurance wear/fuel disabled, the selected tyre compound and
    // cold pressure remain real setup variables. Temperature growth is
    // estimated from ideal-gas pressure and the same configured thermal ratio.
    const gasTemperatureC = ambientC + (wheelTemperatureC - ambientC) * pressureTemperatureRatio;
    const actualPressureKPa = state.enabled
      ? finite(tyre.pressureKPa, coldPressureKPa)
      : clamp((coldPressureKPa + atmosphereKPa) * ((gasTemperatureC + 273.15) / ambientK) - atmosphereKPa, 100, 360);
    return {
      compound: tyre.compound || state.selectedCompound || 'medium',
      wearFraction: state.enabled ? clamp(finite(tyre.wearFraction), 0, 1) : 0,
      damageFraction: clamp(Math.max(finite(tyre.damageFraction), finite(wheelDamage?.tyres?.[index]) / 100), 0, 1),
      temperatureC: wheelTemperatureC,
      coldPressureKPa,
      pressureKPa: actualPressureKPa,
      targetHotPressureKPa,
      enabled: true
    };
  });
}

/** Consume fuel from measured combustion power, not a speed-based drain. */
export function advanceFuelState(state, dtSeconds, {
  combustionPowerW = 0,
  engineRunning = false,
  engineRPM = 0,
  speedMps = 0
} = {}) {
  if (!state?.enabled) return state?.fuel || null;
  const fuel = state.fuel;
  const dt = clamp(finite(dtSeconds), 0, 0.1);
  if (dt <= 0) return fuel;
  const powerKW = Math.max(0, finite(combustionPowerW)) / 1000;
  const idleLps = engineRunning && engineRPM > 400 ? fuel.idleConsumptionLph / 3600 : 0;
  const gramsPerSecond = powerKW * fuel.bsfcGPerKWh / 3600;
  const litresPerSecond = gramsPerSecond / (fuel.densityKgPerL * 1000) + idleLps;
  const available = Math.max(0, fuel.remainingL);
  const consumed = Math.min(available, litresPerSecond * dt);
  fuel.remainingL = Math.max(0, available - consumed);
  fuel.usedL += consumed;
  fuel.lastConsumptionLps = consumed / dt;
  // Smoothed consumption supports a range estimate based only on measured use.
  fuel.consumptionLps = fuel.consumptionLps === 0
    ? fuel.lastConsumptionLps
    : fuel.consumptionLps * 0.96 + fuel.lastConsumptionLps * 0.04;
  fuel.distanceM += Math.max(0, Math.abs(finite(speedMps)) * dt);
  fuel.fuelStarved = fuel.remainingL <= 1e-6;
  return fuel;
}

export function addFuel(state, litres) {
  if (!state?.fuel) return 0;
  const amount = Math.max(0, finite(litres));
  const added = Math.min(amount, Math.max(0, state.fuel.capacityL - state.fuel.remainingL));
  state.fuel.remainingL += added;
  state.fuel.fuelStarved = state.fuel.remainingL <= 1e-6;
  return added;
}

export function getEstimatedFuelRangeKm(state) {
  if (!state?.enabled || !state.fuel) return null;
  const fuel = state.fuel;
  const litresPerKm = fuel.distanceM > 50 ? fuel.usedL / (fuel.distanceM / 1000) : 0;
  if (!(litresPerKm > 1e-4)) return null;
  return fuel.remainingL / litresPerKm;
}

/** Advance pressure, temperature and deterministic wear from the prior wheel-force step. */
export function advanceTyreEndurance(state, wheelStates = [], dtSeconds, vehicleConfig = {}) {
  if (!state?.enabled) return state?.tyres || [];
  const dt = clamp(finite(dtSeconds), 0, 0.1);
  const ambient = finite(tyreConfig(vehicleConfig).thermal?.ambientTemperatureC, 25);
  const ambientPressureKPa = 101.325;
  state.tyres.forEach((tyre, index) => {
    const wheel = wheelStates[index] || {};
    const compound = TYRE_COMPOUNDS[tyre.compound] || TYRE_COMPOUNDS.medium;
    const temperature = Math.max(ambient, finite(wheel.tyreTemperatureC, tyre.temperatureC));
    const angularSpeed = Math.abs(finite(wheel.angularVelocityRadps));
    const radius = Math.max(0.05, finite(enduranceConfig(vehicleConfig).wheelRadiusM, index < 2 ? vehicleConfig.wheelRadiusFrontM : vehicleConfig.wheelRadiusRearM));
    // Use actual ground-relative wheel-centre travel so a locked/skidding tyre
    // still wears while sliding even when its angular speed approaches zero.
    const groundTravelSpeed = Math.max(0, finite(wheel.groundTravelSpeedMps, angularSpeed * radius));
    const distanceM = groundTravelSpeed * dt;
    const slipWorkJ = Math.max(0, finite(wheel.tyreHeatPowerW)) * dt;
    const frictionFactor = 0.72 + clamp(finite(wheel.frictionUsage), 0, 1.5) * 0.65;
    const distanceWear = distanceM / 1000 * compound.wearFractionPerKm * frictionFactor;
    const slipWear = slipWorkJ / 1e6 * compound.slipWearFractionPerMJ;
    tyre.wearFraction = clamp(tyre.wearFraction + distanceWear + slipWear, 0, 1);
    tyre.temperatureC = temperature;
    tyre.distanceM += distanceM;
    tyre.slipWorkJ += slipWorkJ;
    // Ideal-gas pressure rise from a fixed cold fill; no random pressure loss.
    const pressureTemperatureRatio = clamp(finite(enduranceConfig(vehicleConfig).tyres?.pressureTemperatureRatio, 0.42), 0.05, 1);
    const tyreGasTemperatureC = ambient + (temperature - ambient) * pressureTemperatureRatio;
    const absoluteColdK = ambient + 273.15;
    const absoluteHotK = tyreGasTemperatureC + 273.15;
    const coldAbsolutePressure = tyre.coldPressureKPa + ambientPressureKPa;
    const calculatedGaugePressure = coldAbsolutePressure * absoluteHotK / absoluteColdK - ambientPressureKPa;
    tyre.pressureKPa = clamp(calculatedGaugePressure, 100, 360);
  });
  state.totalTyreWearFraction = state.tyres.reduce((sum, tyre) => sum + tyre.wearFraction, 0) / Math.max(1, state.tyres.length);
  state.lastUpdatedSeconds += dt;
  return state.tyres;
}

/** Replace all four tyres with the selected compound and a fresh wear state. */
export function replaceTyres(state, vehicleConfig = {}, compoundId = state?.selectedCompound) {
  if (!state) return false;
  const selected = TYRE_COMPOUNDS[compoundId] ? compoundId : 'medium';
  state.selectedCompound = selected;
  state.tyres = Array.from({ length: 4 }, (_, index) => makeTyre(index, vehicleConfig, selected));
  state.totalTyreWearFraction = 0;
  return true;
}

/** Convert tyre condition into deterministic grip multipliers for UI and tests. */
export function evaluateTyreCondition(condition = {}, surfaceWetness = 0) {
  if (!condition?.enabled) return { gripScale: 1, temperatureGripScale: 1, wearGripScale: 1, pressureGripScale: 1, damageGripScale: 1 };
  const compound = TYRE_COMPOUNDS[condition.compound] || TYRE_COMPOUNDS.medium;
  const wetness = clamp(finite(surfaceWetness), 0, 1);
  const dryWetGrip = compound.dryGripScale + (compound.wetGripScale - compound.dryGripScale) * wetness;
  const tempDelta = Math.abs(finite(condition.temperatureC, compound.optimalTemperatureC) - compound.optimalTemperatureC);
  const temperatureGripScale = clamp(1 - 0.23 * tempDelta / Math.max(1, compound.temperatureWindowC), 0.72, 1.03);
  const wearGripScale = clamp(1 - clamp(finite(condition.wearFraction), 0, 1) * 0.30, 0.70, 1);
  const targetPressure = Math.max(100, finite(condition.targetHotPressureKPa, 225));
  const pressureError = Math.abs(finite(condition.pressureKPa, targetPressure) - targetPressure) / targetPressure;
  const pressureGripScale = clamp(1 - pressureError * 0.55, 0.82, 1);
  const damageGripScale = clamp(1 - clamp(finite(condition.damageFraction), 0, 1) * 0.52, 0.48, 1);
  return {
    gripScale: clamp(dryWetGrip * temperatureGripScale * wearGripScale * pressureGripScale * damageGripScale, 0.35, 1.15),
    compoundGripScale: dryWetGrip,
    temperatureGripScale,
    wearGripScale,
    pressureGripScale,
    damageGripScale
  };
}
