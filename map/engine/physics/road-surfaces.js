/** Deterministic road-surface grip, rolling resistance and rain/water model. */
export const ROAD_SURFACE_STATUS = 'active-per-wheel-surface-and-weather-physics';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

export const ROAD_SURFACE_DEFINITIONS = Object.freeze({
  'dry-asphalt': Object.freeze({ dryGrip: 1.0, wetGrip: 0.73, wetBrakeGrip: 0.68, rollingResistance: 0.012, wetRollingResistance: 0.015, wettingRate: 1.0, dryingRate: 1.0 }),
  asphalt: Object.freeze({ dryGrip: 1.0, wetGrip: 0.73, wetBrakeGrip: 0.68, rollingResistance: 0.012, wetRollingResistance: 0.015, wettingRate: 1.0, dryingRate: 1.0 }),
  'wet-asphalt': Object.freeze({ dryGrip: 0.79, wetGrip: 0.66, wetBrakeGrip: 0.61, rollingResistance: 0.016, wetRollingResistance: 0.019, wettingRate: 1.0, dryingRate: 0.85 }),
  gravel: Object.freeze({ dryGrip: 0.61, wetGrip: 0.49, wetBrakeGrip: 0.43, rollingResistance: 0.038, wetRollingResistance: 0.052, wettingRate: 0.82, dryingRate: 0.8 }),
  grass: Object.freeze({ dryGrip: 0.38, wetGrip: 0.23, wetBrakeGrip: 0.19, rollingResistance: 0.082, wetRollingResistance: 0.11, wettingRate: 0.72, dryingRate: 0.48 }),
  kerb: Object.freeze({ dryGrip: 0.84, wetGrip: 0.66, wetBrakeGrip: 0.60, rollingResistance: 0.022, wetRollingResistance: 0.028, wettingRate: 0.9, dryingRate: 0.92 }),
  puddle: Object.freeze({ dryGrip: 0.42, wetGrip: 0.30, wetBrakeGrip: 0.25, rollingResistance: 0.068, wetRollingResistance: 0.078, wettingRate: 1.2, dryingRate: 0.35 })
});

export function createWeatherState({ seed = 0, rainIntensity = 0, wetness = 0, waterDepthM = 0 } = {}) {
  return {
    seed: Number(seed) >>> 0,
    rainIntensity: clamp(finite(rainIntensity), 0, 1),
    wetness: clamp(finite(wetness), 0, 1),
    waterDepthM: clamp(finite(waterDepthM), 0, 0.02),
    elapsedSeconds: 0,
    dryingEnabled: true
  };
}

/** Rain wets gradually; clear conditions evaporate water instead of snapping dry. */
export function stepWeatherState(state, dtSeconds, settings = {}) {
  const weather = state || createWeatherState();
  const dt = clamp(finite(dtSeconds, 1 / 120), 0, 0.1);
  const rainIntensity = clamp(finite(settings.rainIntensity, weather.rainIntensity), 0, 1);
  const airTemperatureC = clamp(finite(settings.airTemperatureC, 22), -10, 50);
  const dryingEnabled = settings.dryingEnabled !== false;
  weather.rainIntensity = rainIntensity;
  weather.dryingEnabled = dryingEnabled;
  weather.elapsedSeconds += dt;

  const rainWettingRate = 0.045 * rainIntensity;
  const evaporationRate = dryingEnabled ? 0.0018 * (0.55 + airTemperatureC / 40) * (1 - rainIntensity) : 0;
  weather.wetness = clamp(weather.wetness + (rainWettingRate - evaporationRate) * dt, 0, 1);

  const waterBuildRate = 0.00042 * rainIntensity * (0.25 + weather.wetness);
  const drainageRate = (dryingEnabled ? 0.000055 : 0.000018) * (1 - rainIntensity);
  weather.waterDepthM = clamp(weather.waterDepthM + (waterBuildRate - drainageRate) * dt, 0, 0.018);
  return weather;
}

function hashCell(seed, x, z) {
  let h = (Number(seed) >>> 0) ^ Math.imul(x | 0, 0x9e3779b1) ^ Math.imul(z | 0, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

/** Seeded shallow-water patches; identical world coordinates produce identical puddles on every peer. */
export function getDeterministicPuddleDepth(worldX, worldZ, weatherState, seed = weatherState?.seed || 0) {
  const wetness = clamp(finite(weatherState?.wetness), 0, 1);
  const waterDepth = clamp(finite(weatherState?.waterDepthM), 0, 0.018);
  if (wetness < 0.18 || waterDepth < 0.00015) return 0;
  const cellSizeM = 7.5;
  const cellX = Math.floor(finite(worldX) / cellSizeM);
  const cellZ = Math.floor(finite(worldZ) / cellSizeM);
  const chance = 0.012 + wetness * 0.075;
  const sample = hashCell(seed, cellX, cellZ);
  if (sample >= chance) return 0;
  const depthFactor = 0.35 + hashCell((Number(seed) >>> 0) ^ 0xa5a5a5a5, cellX + 17, cellZ - 29) * 0.65;
  return clamp(Math.max(waterDepth, 0.001) * depthFactor * (0.55 + wetness * 0.65), 0, 0.012);
}

/** Resolve one wheel's drive/brake grip and rolling resistance for the sampled surface. */
export function evaluateRoadSurface(surfaceType, weatherState, position = {}, trackSeed = 0) {
  const requested = String(surfaceType || 'dry-asphalt').toLowerCase();
  const definition = ROAD_SURFACE_DEFINITIONS[requested] || ROAD_SURFACE_DEFINITIONS['dry-asphalt'];
  const weatherWetness = clamp(finite(weatherState?.wetness), 0, 1);
  const intensity = clamp(finite(weatherState?.rainIntensity), 0, 1);
  const wetness = clamp(weatherWetness * definition.wettingRate, 0, 1);
  const puddleDepthM = requested === 'puddle'
    ? Math.max(0.003, finite(weatherState?.waterDepthM))
    : getDeterministicPuddleDepth(position.x, position.z, weatherState, trackSeed);
  const effectiveType = puddleDepthM > 0.0015 && (requested === 'dry-asphalt' || requested === 'asphalt' || requested === 'wet-asphalt')
    ? 'puddle'
    : requested;
  const effective = effectiveType === 'puddle' ? ROAD_SURFACE_DEFINITIONS.puddle : definition;
  const gripScale = effective.dryGrip + (effective.wetGrip - effective.dryGrip) * wetness;
  const brakingGripScale = effective.dryGrip + (effective.wetBrakeGrip - effective.dryGrip) * wetness;
  const rollingResistanceCoefficient = effective.rollingResistance +
    (effective.wetRollingResistance - effective.rollingResistance) * wetness;
  const standingWaterPenalty = clamp(puddleDepthM / 0.012, 0, 1);
  return {
    surfaceType: effectiveType,
    sourceSurfaceType: requested,
    wetness,
    puddleDepthM,
    gripScale: clamp(gripScale * (1 - standingWaterPenalty * 0.12), 0.12, 1.1),
    brakingGripScale: clamp(brakingGripScale * (1 - standingWaterPenalty * 0.22), 0.1, 1.1),
    rollingResistanceCoefficient: Math.max(0.005, rollingResistanceCoefficient),
    waterFilm: wetness > 0.05 || puddleDepthM > 0,
    rainIntensity: intensity
  };
}
