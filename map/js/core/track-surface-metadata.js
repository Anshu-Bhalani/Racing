/**
 * Explicit physics-surface tags for meshes in the generated track.
 * Visual material identity is deliberately not used to infer drivability.
 */
export const TRACK_PHYSICS_SURFACES = Object.freeze({
  'dry-asphalt': Object.freeze({ type: 'dry-asphalt', driveable: true, source: 'generated-asphalt-road-ribbon' }),
  asphalt: Object.freeze({ type: 'dry-asphalt', driveable: true, source: 'generated-asphalt-road-ribbon' }),
  'wet-asphalt': Object.freeze({ type: 'wet-asphalt', driveable: true, source: 'explicit-wet-asphalt-mesh' }),
  gravel: Object.freeze({ type: 'gravel', driveable: true, source: 'generated-gravel-runoff-ribbon' }),
  grass: Object.freeze({ type: 'grass', driveable: true, source: 'generated-grass-ground' }),
  kerb: Object.freeze({ type: 'kerb', driveable: true, source: 'explicit-kerb-mesh' }),
  puddle: Object.freeze({ type: 'puddle', driveable: true, source: 'explicit-puddle-mesh' }),
});

export function createTrackSurfaceMetadata(type, overrides = {}) {
  const key = String(type || '').trim().toLowerCase();
  const metadata = TRACK_PHYSICS_SURFACES[key];
  if (!metadata) throw new RangeError(`Unsupported track physics surface: ${type}`);
  return Object.freeze({ version: 1, ...metadata, ...overrides, type: metadata.type });
}

/** Return the nearest explicitly-tagged driveable surface on an object or parent. */
export function findTrackSurfaceMetadata(object) {
  let current = object;
  while (current) {
    const metadata = current.userData?.physicsSurface;
    if (metadata?.driveable === true && typeof metadata.type === 'string') return metadata;
    current = current.parent || null;
  }
  return null;
}
