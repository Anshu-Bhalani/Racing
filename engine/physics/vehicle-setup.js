/**
 * Live, per-car setup adjustments used by the production physics loop.
 * Values are simulator tuning multipliers layered over each car's own base
 * configuration; they are not claimed to be manufacturer setup sheets.
 */
const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export const VEHICLE_SETUP_DEFAULTS = Object.freeze({
  physicsMode: 'custom',
  engineMap: 'road',
  hybridDeployment: 'boost',
  tyreCompound: 'medium',
  suspensionPreset: 'sport',
  differentialPreset: 'balanced'
});

export const ENGINE_MAP_PROFILES = Object.freeze({
  road: Object.freeze({ label: 'Road', throttleExponent: 1, torqueScale: 1 }),
  sport: Object.freeze({ label: 'Sport', throttleExponent: 0.78, torqueScale: 1 }),
  wet: Object.freeze({ label: 'Wet', throttleExponent: 1.18, torqueScale: 0.82 })
});

export const HYBRID_DEPLOYMENT_PROFILES = Object.freeze({
  balanced: Object.freeze({ label: 'Balanced', assistScale: 0.78, regenPowerScale: 1, regenShareScale: 1 }),
  boost: Object.freeze({ label: 'Boost', assistScale: 1, regenPowerScale: 0.82, regenShareScale: 0.9 }),
  harvest: Object.freeze({ label: 'Harvest', assistScale: 0.28, regenPowerScale: 1.35, regenShareScale: 1.3 })
});

export const SUSPENSION_PRESETS = Object.freeze({
  road: Object.freeze({ label: 'Road', springScale: 0.9, dampingScale: 0.92, antiRollScale: 0.88 }),
  sport: Object.freeze({ label: 'Sport', springScale: 1, dampingScale: 1, antiRollScale: 1 }),
  track: Object.freeze({ label: 'Track', springScale: 1.12, dampingScale: 1.08, antiRollScale: 1.18 })
});

export const DIFFERENTIAL_PRESETS = Object.freeze({
  open: Object.freeze({ label: 'Open', enabled: false, accelerationScale: 0, decelerationScale: 0, preloadScale: 0 }),
  balanced: Object.freeze({ label: 'Balanced', enabled: true, accelerationScale: 1, decelerationScale: 1, preloadScale: 1 }),
  locked: Object.freeze({ label: 'High lock', enabled: true, accelerationScale: 1.28, decelerationScale: 1.18, preloadScale: 1.35 })
});

const TYRE_COMPOUNDS = new Set(['soft', 'medium', 'hard', 'intermediate', 'wet']);

/** Stable string/number hash for reproducible session setup generation. */
export function hashPhysicsSeed(value) {
  const text = String(value ?? 'physics-session');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Generate a bounded, reproducible setup for the selected vehicle.
 * Random setups are intentionally within sensible simulator tuning ranges;
 * they do not alter the vehicle's mass, peak power, gear ratios or model.
 */
export function createRandomVehicleSetup(baseConfig, seed = Date.now()) {
  if (!baseConfig || typeof baseConfig !== 'object') {
    throw new TypeError('A base vehicle configuration is required for random setup generation.');
  }
  let state = (Number(seed) >>> 0) || 0x6d2b79f5;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const choose = values => values[Math.floor(random() * values.length)];
  const cold = baseConfig.tyres?.coldPressureKPa || {};
  const pressure = base => {
    const offset = Math.round((random() * 20 - 10) / 2) * 2;
    return clamp(Math.round((finite(base, 210) + offset) / 2) * 2, 150, 280);
  };
  return normalizeVehicleSetup({
    physicsMode: 'random',
    randomSeed: Number(seed) >>> 0,
    engineMap: choose(['road', 'sport', 'wet']),
    hybridDeployment: baseConfig.powertrain?.hybrid?.enabled
      ? choose(['balanced', 'boost', 'harvest'])
      : 'balanced',
    tyreCompound: choose(['soft', 'medium', 'hard', 'intermediate', 'wet']),
    frontTyrePressureKPa: pressure(cold.front),
    rearTyrePressureKPa: pressure(cold.rear),
    suspensionPreset: choose(['road', 'sport', 'track']),
    differentialPreset: choose(['open', 'balanced', 'locked'])
  }, baseConfig);
}


export function normalizeVehicleSetup(settings = {}, baseConfig = {}) {
  const defaults = {
    ...VEHICLE_SETUP_DEFAULTS,
    tyreCompound: baseConfig.tyres?.defaultCompound || VEHICLE_SETUP_DEFAULTS.tyreCompound
  };
  const normalized = { ...defaults, ...settings };
  if (!['custom', 'random'].includes(normalized.physicsMode)) normalized.physicsMode = 'custom';
  if (!ENGINE_MAP_PROFILES[normalized.engineMap]) normalized.engineMap = defaults.engineMap;
  if (!HYBRID_DEPLOYMENT_PROFILES[normalized.hybridDeployment]) normalized.hybridDeployment = defaults.hybridDeployment;
  if (!TYRE_COMPOUNDS.has(normalized.tyreCompound)) normalized.tyreCompound = defaults.tyreCompound;
  if (!SUSPENSION_PRESETS[normalized.suspensionPreset]) normalized.suspensionPreset = defaults.suspensionPreset;
  if (!DIFFERENTIAL_PRESETS[normalized.differentialPreset]) normalized.differentialPreset = defaults.differentialPreset;
  const cold = baseConfig.tyres?.coldPressureKPa || {};
  normalized.frontTyrePressureKPa = clamp(finite(normalized.frontTyrePressureKPa, finite(cold.front, 205)), 150, 280);
  normalized.rearTyrePressureKPa = clamp(finite(normalized.rearTyrePressureKPa, finite(cold.rear, 215)), 150, 280);
  return normalized;
}

/** Create a fresh runtime config so live setup changes never mutate frozen OEM-estimate data. */
export function createVehicleSetupConfig(baseConfig, settings = {}) {
  if (!baseConfig || typeof baseConfig !== 'object') throw new TypeError('A base vehicle physics config is required.');
  const setup = normalizeVehicleSetup(settings, baseConfig);
  const suspensionPreset = SUSPENSION_PRESETS[setup.suspensionPreset];
  const differentialPreset = DIFFERENTIAL_PRESETS[setup.differentialPreset];
  const baseDifferential = baseConfig.differential || {};
  const baseSuspension = baseConfig.suspension || {};
  const coldPressure = baseConfig.tyres?.coldPressureKPa || {};
  const next = {
    ...baseConfig,
    powertrain: {
      ...baseConfig.powertrain,
      engine: { ...baseConfig.powertrain?.engine, torqueCurve: [...(baseConfig.powertrain?.engine?.torqueCurve || [])] },
      transmission: { ...baseConfig.powertrain?.transmission },
      hybrid: { ...baseConfig.powertrain?.hybrid }
    },
    tyres: {
      ...baseConfig.tyres,
      front: { ...baseConfig.tyres?.front },
      rear: { ...baseConfig.tyres?.rear },
      thermal: { ...baseConfig.tyres?.thermal },
      compounds: { ...baseConfig.tyres?.compounds },
      coldPressureKPa: {
        front: setup.frontTyrePressureKPa ?? finite(coldPressure.front, 205),
        rear: setup.rearTyrePressureKPa ?? finite(coldPressure.rear, 215)
      },
      targetHotPressureKPa: {
        front: finite(baseConfig.tyres?.targetHotPressureKPa?.front, 225),
        rear: finite(baseConfig.tyres?.targetHotPressureKPa?.rear, 230)
      },
      setupCompound: setup.tyreCompound
    },
    suspension: { ...baseSuspension },
    differential: { ...baseDifferential }
  };

  for (const axle of ['front', 'rear']) {
    const springKey = `${axle}SpringRateNPerM`;
    const dampingKey = `${axle}DampingNsPerM`;
    const antiRollKey = `${axle}AntiRollRateNPerM`;
    if (Number.isFinite(next.suspension[springKey])) next.suspension[springKey] *= suspensionPreset.springScale;
    if (Number.isFinite(next.suspension[dampingKey])) next.suspension[dampingKey] *= suspensionPreset.dampingScale;
    if (Number.isFinite(next.suspension[antiRollKey])) next.suspension[antiRollKey] *= suspensionPreset.antiRollScale;
  }

  next.differential.enabled = differentialPreset.enabled && baseDifferential.enabled !== false;
  next.differential.accelerationLockFraction = clamp(
    finite(baseDifferential.accelerationLockFraction, 0.45) * differentialPreset.accelerationScale, 0, 0.92
  );
  next.differential.decelerationLockFraction = clamp(
    finite(baseDifferential.decelerationLockFraction, 0.25) * differentialPreset.decelerationScale, 0, 0.85
  );
  next.differential.preloadTorqueNm = Math.max(0,
    finite(baseDifferential.preloadTorqueNm, 70) * differentialPreset.preloadScale
  );
  next.setup = Object.freeze({ ...setup });
  return next;
}
