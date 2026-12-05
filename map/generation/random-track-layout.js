import {
  TRACK_COMPONENT_PRESETS,
  START_GRID_SPAWN_DISTANCE,
  sampleTrackPath,
  resolveModulePlacement,
  transformModulePose,
} from '../core/track-component-geometry.js';

const radians = degrees => degrees * Math.PI / 180;

function makeRandom(seed) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function randomBetween(random, min, max) {
  return min + (max - min) * random();
}

function distance(a, b) {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

function pointSegmentDistance(point, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const denominator = dx * dx + dz * dz;
  const t = denominator > 1e-12
    ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / denominator))
    : 0;
  return Math.hypot(point.x - (a.x + dx * t), point.z - (a.z + dz * t));
}

function orientation(a, b, c) {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function segmentsIntersect(a, b, c, d) {
  const abC = orientation(a, b, c);
  const abD = orientation(a, b, d);
  const cdA = orientation(c, d, a);
  const cdB = orientation(c, d, b);
  return abC * abD <= 1e-10 && cdA * cdB <= 1e-10;
}

function segmentDistance(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}

function polygonClearance(points, scale) {
  let minimum = Infinity;
  const count = points.length;
  for (let first = 0; first < count; first += 1) {
    const a = points[first];
    const b = points[(first + 1) % count];
    for (let second = first + 2; second < count; second += 1) {
      if ((second + 1) % count === first) continue;
      const c = points[second];
      const d = points[(second + 1) % count];
      minimum = Math.min(minimum, segmentDistance(a, b, c, d) * scale);
      if (minimum < 50) return minimum;
    }
  }
  return minimum;
}

function buildRadialPolygon(count, random) {
  const points = [];
  const phase = randomBetween(random, 0, Math.PI * 2);
  for (let index = 0; index < count; index += 1) {
    const angle = phase + index * Math.PI * 2 / count + randomBetween(random, -0.12, 0.12);
    const radial = randomBetween(random, 0.4, 1.6);
    points.push({ x: Math.cos(angle) * radial, z: Math.sin(angle) * radial });
  }
  return points;
}

function analysePolygon(points) {
  const count = points.length;
  const turns = [];
  const edgeLengths = [];
  const magnitudes = [];
  for (let index = 0; index < count; index += 1) {
    const previous = points[(index + count - 1) % count];
    const current = points[index];
    const next = points[(index + 1) % count];
    const inX = current.x - previous.x;
    const inZ = current.z - previous.z;
    const outX = next.x - current.x;
    const outZ = next.z - current.z;
    const signedTurn = Math.atan2(inZ * outX - inX * outZ, inX * outX + inZ * outZ);
    turns.push(signedTurn);
    magnitudes.push(Math.abs(signedTurn));
    edgeLengths.push(distance(current, next));
  }
  return { turns, magnitudes, edgeLengths };
}

function rotateArray(values, startIndex) {
  return [...values.slice(startIndex), ...values.slice(0, startIndex)];
}

function makePlanCandidate(lengthMetres, cornerCount, radiusRange, random) {
  const points = buildRadialPolygon(cornerCount, random);
  const geometry = analysePolygon(points);
  const { turns, magnitudes, edgeLengths } = geometry;
  const minTurn = radians(10);
  const maxTurn = radians(165);
  if (magnitudes.some(angle => angle < minTurn || angle > maxTurn)) return null;

  const leftCount = turns.filter(turn => turn < 0).length;
  const rightCount = turns.length - leftCount;
  // A generated road should have real directional variation, not be only an oval.
  if (leftCount < 2 || rightCount < 2) return null;

  const radii = Array.from({ length: cornerCount }, () => randomBetween(random, radiusRange.min, radiusRange.max));
  const tangentLengths = radii.map((radius, index) => radius * Math.tan(magnitudes[index] / 2));
  const arcTotal = radii.reduce((sum, radius, index) => sum + radius * magnitudes[index], 0);
  const polygonPerimeter = edgeLengths.reduce((sum, value) => sum + value, 0);
  const scale = (lengthMetres + 2 * tangentLengths.reduce((sum, value) => sum + value, 0) - arcTotal) / polygonPerimeter;
  if (!(scale > 0) || !Number.isFinite(scale)) return null;

  const straightLengths = edgeLengths.map((baseLength, index) => (
    baseLength * scale - tangentLengths[index] - tangentLengths[(index + 1) % cornerCount]
  ));
  if (straightLengths.some(length => length < 28)) return null;

  // Put the longest tangent straight at the start/finish so the 60 m grid
  // section and its entry/exit transitions always have enough room.
  const startIndex = straightLengths.reduce((best, value, index) => (
    value > straightLengths[best] ? index : best
  ), 0);
  const rotatedPoints = rotateArray(points, startIndex);
  const rotatedTurns = rotateArray(turns, startIndex);
  const rotatedMagnitudes = rotateArray(magnitudes, startIndex);
  const rotatedRadii = rotateArray(radii, startIndex);
  const rotatedStraights = rotateArray(straightLengths, startIndex);
  if (rotatedStraights[0] < TRACK_COMPONENT_PRESETS.startFinishLength + 16) return null;

  const minClearance = polygonClearance(rotatedPoints, scale);
  if (minClearance < 50) return null;

  return {
    turns: rotatedTurns,
    magnitudes: rotatedMagnitudes,
    radii: rotatedRadii,
    straights: rotatedStraights,
    points: rotatedPoints,
    minClearance,
  };
}

function transformPoint(frame, placement) {
  const c = Math.cos(placement.rotationY);
  const s = Math.sin(placement.rotationY);
  return {
    x: placement.x + c * frame.x + s * frame.z,
    z: placement.z - s * frame.x + c * frame.z,
  };
}

function hasSafeCenterlineClearance(modules, minimumClearance = 40) {
  const points = [];
  let worldExit = { position: { x: 0, z: 0 }, heading: 0 };
  for (let moduleIndex = 0; moduleIndex < modules.length; moduleIndex += 1) {
    const path = sampleTrackPath({ ...modules[moduleIndex], spacing: 6 });
    const placement = resolveModulePlacement(worldExit, path.entry);
    for (let frameIndex = moduleIndex === 0 ? 0 : 1; frameIndex < path.frames.length; frameIndex += 1) {
      points.push(transformPoint(path.frames[frameIndex], placement));
    }
    worldExit = transformModulePose(path.exit, placement);
  }
  if (points.length > 2 && distance(points[0], points[points.length - 1]) < 0.04) points.pop();

  // Spatial hashing keeps the route-clearance test linear for the 20 km limit.
  const cellSize = minimumClearance;
  const requiredSquared = minimumClearance * minimumClearance;
  const ignoreAlongRoute = Math.ceil(54 / 6);
  const cells = new Map();
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    const cellX = Math.floor(point.x / cellSize);
    const cellZ = Math.floor(point.z / cellSize);
    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
      for (let offsetZ = -1; offsetZ <= 1; offsetZ += 1) {
        const key = `${cellX + offsetX},${cellZ + offsetZ}`;
        const entries = cells.get(key);
        if (!entries) continue;
        for (const previousIndex of entries) {
          const routeDistance = Math.min(index - previousIndex, points.length - (index - previousIndex));
          if (routeDistance <= ignoreAlongRoute) continue;
          if (distance(point, points[previousIndex]) ** 2 < requiredSquared) return false;
        }
      }
    }
    const ownKey = `${cellX},${cellZ}`;
    if (!cells.has(ownKey)) cells.set(ownKey, []);
    cells.get(ownKey).push(index);
  }
  return true;
}

/**
 * Generate a closed, rounded radial-polygon race circuit. Curves are created
 * from signed tangent turns and exact circular radii; the route can contain
 * both left and right turns while preserving exact module connection poses.
 */
export function createRandomTrackPlan(lengthKm, { seed } = {}) {
  const km = Number(lengthKm);
  if (!Number.isFinite(km) || km < 1 || km > 20) {
    throw new RangeError('Random track length must be between 1 km and 20 km.');
  }
  const lengthMetres = Math.round(km * 1000);
  const randomSeed = seed === undefined ? Math.floor(Math.random() * 0xffffffff) : Number(seed) >>> 0;
  const random = makeRandom(randomSeed);
  const cornerCount = 8;
  const radiusRange = km <= 2.5
    ? { min: 25, max: 32 }
    : km <= 8
      ? { min: 30, max: 78 }
      : { min: 48, max: 145 };

  let candidate = null;
  for (let attempt = 0; attempt < 2048 && !candidate; attempt += 1) {
    candidate = makePlanCandidate(lengthMetres, cornerCount, radiusRange, random);
  }
  if (!candidate) {
    throw new Error('Could not generate a safe closed circuit for that length. Please generate another layout.');
  }

  const { turns, magnitudes, radii, straights, minClearance } = candidate;
  const modules = [Object.freeze({
    type: 'start-finish',
    length: TRACK_COMPONENT_PRESETS.startFinishLength,
    lapStartFinish: true,
    role: 'start-finish',
  })];
  const startStraightRemainder = straights[0] - TRACK_COMPONENT_PRESETS.startFinishLength;
  if (startStraightRemainder > 0.01) {
    modules.push(Object.freeze({ type: 'straight', length: startStraightRemainder, role: 'straight' }));
  }

  for (let corner = 1; corner < cornerCount; corner += 1) {
    modules.push(Object.freeze({
      type: 'curve',
      radius: radii[corner],
      angle: magnitudes[corner] * 180 / Math.PI,
      direction: turns[corner] > 0 ? 'right' : 'left',
      role: 'curve',
      cornerIndex: corner,
    }));
    modules.push(Object.freeze({ type: 'straight', length: straights[corner], role: 'straight' }));
  }
  modules.push(Object.freeze({
    type: 'curve',
    radius: radii[0],
    angle: magnitudes[0] * 180 / Math.PI,
    direction: turns[0] > 0 ? 'right' : 'left',
    role: 'curve',
    cornerIndex: 0,
  }));

  const actualLength = modules.reduce((sum, module) => (
    module.type === 'curve' ? sum + module.radius * radians(module.angle) : sum + module.length
  ), 0);
  const leftTurns = turns.filter(turn => turn < 0).length;
  const rightTurns = turns.length - leftTurns;
  if (Math.abs(actualLength - lengthMetres) > 0.02) {
    throw new Error('The generated circuit could not match the selected length precisely.');
  }
  if (!hasSafeCenterlineClearance(modules)) {
    throw new Error('The generated circuit has insufficient spacing between separate road sections. Please generate another layout.');
  }

  // Validate the exact local entry/exit contract used by the 3D module builder.
  let worldExit = { position: { x: 0, z: 0 }, heading: 0 };
  for (const module of modules) {
    const path = sampleTrackPath(module);
    const placement = resolveModulePlacement(worldExit, path.entry);
    worldExit = transformModulePose(path.exit, placement);
  }
  const closureError = Math.hypot(worldExit.position.x, worldExit.position.z);
  const headingError = Math.atan2(Math.sin(worldExit.heading), Math.cos(worldExit.heading));
  if (closureError > 0.025 || Math.abs(headingError) > 1e-6) {
    throw new Error(`Generated route did not close cleanly (position ${closureError.toFixed(4)} m, heading ${headingError.toFixed(6)} rad).`);
  }

  return Object.freeze({
    seed: randomSeed,
    name: `Random Grand Prix · ${(lengthMetres / 1000).toFixed(1)} km`,
    length: actualLength,
    targetLength: lengthMetres,
    cornerCount,
    leftTurns,
    rightTurns,
    direction: 'mixed',
    angles: Object.freeze(magnitudes.map(angle => angle * 180 / Math.PI)),
    radii: Object.freeze([...radii]),
    directions: Object.freeze(turns.map(turn => turn > 0 ? 'right' : 'left')),
    edgeLengths: Object.freeze([...straights]),
    minimumCenterlineClearance: minClearance,
    modules: Object.freeze(modules),
    closureError,
  });
}


/** Stable 32-bit fingerprint of the module recipe, shared by multiplayer peers. */
export function hashRandomTrackPlan(plan) {
  // Include the shared road cross-section and module presets as well as the
  // module recipe. This catches accidental mismatches in width/runoff/curve
  // presets between multiplayer builds, not only differences in turn order.
  const signature = {
    schema: 2,
    seed: plan.seed >>> 0,
    targetLength: plan.targetLength,
    geometry: {
      roadWidth: TRACK_COMPONENT_PRESETS.roadWidth,
      runoffWidth: TRACK_COMPONENT_PRESETS.runoffWidth,
      guardrailClearance: TRACK_COMPONENT_PRESETS.guardrailClearance,
      startFinishLength: TRACK_COMPONENT_PRESETS.startFinishLength,
      startGridSpawnDistance: START_GRID_SPAWN_DISTANCE,
      curveRadii: TRACK_COMPONENT_PRESETS.curveRadii,
      curveAngles: TRACK_COMPONENT_PRESETS.curveAngles,
    },
    modules: plan.modules.map(module => [
      module.type,
      Number.isFinite(module.length) ? module.length : null,
      Number.isFinite(module.radius) ? module.radius : null,
      Number.isFinite(module.angle) ? module.angle : null,
      module.direction || null,
      module.role || null,
    ]),
  };
  let hash = 2166136261;
  for (const character of JSON.stringify(signature)) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
