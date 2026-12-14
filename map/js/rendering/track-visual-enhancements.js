import { createTrackSurfaceMetadata } from '../core/track-surface-metadata.js';

const DEFAULT_PAINT = Object.freeze({
  edgeInsetM: 0.10,
  edgeWidthM: 0.14,
  edgeHeightM: 0.021,
  kerbInnerM: 4.20,
  kerbOuterM: 4.72,
  kerbHeightM: 0.026,
  kerbBlockLengthM: 1.35,
});

function pointNormal(point) {
  const heading = Number.isFinite(point.heading) ? point.heading : 0;
  return {
    x: Number.isFinite(point.nx) ? point.nx : Math.cos(heading),
    z: Number.isFinite(point.nz) ? point.nz : -Math.sin(heading),
  };
}

function pointAtOffset(point, lateral, y) {
  const normal = pointNormal(point);
  return [point.x + normal.x * lateral, y, point.z + normal.z * lateral];
}

function routeSegments(alignment) {
  const points = alignment?.points;
  if (!Array.isArray(points) || points.length < 2) return [];
  const closed = alignment.closed === true;
  const count = closed ? points.length : points.length - 1;
  const result = new Array(count);
  for (let index = 0; index < count; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    const nextS = index === points.length - 1 ? Number(alignment.length) : Number(b.s);
    result[index] = {
      a,
      b,
      startS: Number(a.s),
      endS: Number.isFinite(nextS) ? nextS : Number(a.s) + Number(alignment.sampleSpacing || 0),
    };
  }
  return result;
}

function appendQuad(positions, indices, a0, a1, b0, b1) {
  const base = positions.length / 3;
  positions.push(...a0, ...b0, ...a1, ...b1);
  // Winding matches the source road ribbon: upward-facing triangles.
  indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
}

/** Pure buffer builder: two continuous, white edge lines in one batched mesh. */
export function buildTrackEdgeMarkingData(alignment, options = {}) {
  const settings = { ...DEFAULT_PAINT, ...options };
  const roadHalfWidth = Number(alignment?.roadWidth) * 0.5;
  if (!(roadHalfWidth > settings.edgeInsetM + settings.edgeWidthM)) {
    return { positions: new Float32Array(), indices: new Uint32Array() };
  }

  const positions = [];
  const indices = [];
  const outer = roadHalfWidth - settings.edgeInsetM;
  const inner = outer - settings.edgeWidthM;
  for (const segment of routeSegments(alignment)) {
    for (const side of [-1, 1]) {
      const low = side < 0 ? -outer : inner;
      const high = side < 0 ? -inner : outer;
      appendQuad(
        positions,
        indices,
        pointAtOffset(segment.a, low, settings.edgeHeightM),
        pointAtOffset(segment.a, high, settings.edgeHeightM),
        pointAtOffset(segment.b, low, settings.edgeHeightM),
        pointAtOffset(segment.b, high, settings.edgeHeightM),
      );
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

/**
 * Pure buffer builder: red/white kerbs are generated only over real curve
 * sections. The mesh is tagged as kerb so the visual strip and tyre-surface
 * sampler agree. Each stripe is a separate quad, avoiding interpolated colours.
 */
export function buildTrackKerbData(alignment, corners = [], options = {}) {
  const settings = { ...DEFAULT_PAINT, ...options };
  const roadHalfWidth = Number(alignment?.roadWidth) * 0.5;
  if (!(roadHalfWidth > 0) || !Array.isArray(corners) || !corners.length) {
    return { positions: new Float32Array(), colors: new Float32Array(), indices: new Uint32Array() };
  }

  const sortedCorners = [...corners]
    .filter(corner => Number.isFinite(corner.startS) && Number.isFinite(corner.endS) && corner.endS > corner.startS)
    .sort((a, b) => a.startS - b.startS);
  const positions = [];
  const colors = [];
  const indices = [];
  const segments = routeSegments(alignment);
  let cornerIndex = 0;
  const curbInner = Math.min(settings.kerbInnerM, roadHalfWidth - 0.8);
  const curbOuter = Math.min(settings.kerbOuterM, roadHalfWidth - 0.12);
  if (!(curbOuter > curbInner)) {
    return { positions: new Float32Array(), colors: new Float32Array(), indices: new Uint32Array() };
  }

  for (const segment of segments) {
    const midS = (segment.startS + segment.endS) * 0.5;
    while (cornerIndex < sortedCorners.length && midS > sortedCorners[cornerIndex].endS) cornerIndex += 1;
    const corner = sortedCorners[cornerIndex];
    if (!corner || midS < corner.startS || midS > corner.endS) continue;

    const stripeIsRed = Math.floor(midS / settings.kerbBlockLengthM) % 2 === 0;
    const color = stripeIsRed ? [0.72, 0.075, 0.065] : [0.86, 0.86, 0.82];
    for (const side of [-1, 1]) {
      const low = side < 0 ? -curbOuter : curbInner;
      const high = side < 0 ? -curbInner : curbOuter;
      const a0 = pointAtOffset(segment.a, low, settings.kerbHeightM);
      const a1 = pointAtOffset(segment.a, high, settings.kerbHeightM);
      const b0 = pointAtOffset(segment.b, low, settings.kerbHeightM);
      const b1 = pointAtOffset(segment.b, high, settings.kerbHeightM);
      const base = positions.length / 3;
      positions.push(...a0, ...b0, ...a1, ...b1);
      for (let vertex = 0; vertex < 4; vertex += 1) colors.push(...color);
      indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
  }

  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
  };
}

function makeGeometry(THREE, data, includeColors = false) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  if (includeColors) geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Add high-value track detail with only two draw calls for the entire circuit:
 * one batched paint mesh and one batched kerb mesh. No shadows or post-effects.
 */
export function createTrackVisualEnhancements(THREE, alignment, corners = []) {
  const group = new THREE.Group();
  group.name = 'track-visual-enhancements';
  const resources = [];

  const edgeData = buildTrackEdgeMarkingData(alignment);
  if (edgeData.indices.length) {
    const geometry = makeGeometry(THREE, edgeData);
    const material = new THREE.MeshStandardMaterial({
      color: 0xe6e4dc,
      roughness: 0.94,
      metalness: 0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'continuous-white-track-edge-lines';
    mesh.renderOrder = 3;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
    resources.push(geometry, material);
  }

  const kerbData = buildTrackKerbData(alignment, corners);
  if (kerbData.indices.length) {
    const geometry = makeGeometry(THREE, kerbData, true);
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'red-white-corner-kerbs';
    mesh.userData.physicsSurface = createTrackSurfaceMetadata('kerb', {
      source: 'generated-red-white-corner-kerb-strip',
    });
    mesh.renderOrder = 2;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
    resources.push(geometry, material);
  }

  return {
    group,
    dispose() {
      group.removeFromParent();
      resources.forEach(resource => resource.dispose());
      resources.length = 0;
    },
  };
}
