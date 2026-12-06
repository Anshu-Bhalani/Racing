/**
 * Pure geometry and connection contracts for the reusable track modules.
 * Local module coordinates use +Z as the entry-to-exit direction and +Y as up.
 */
export const TRAFFIC_LIGHT_TEST_ROWS = Object.freeze([
  Object.freeze({ color: 'red', label: 'Red', position: 'top', row: 0, hex: 0xff0712, darkHex: 0x30070b }),
  Object.freeze({ color: 'yellow', label: 'Yellow', position: 'middle', row: 1, hex: 0xffb900, darkHex: 0x302105 }),
  Object.freeze({ color: 'green', label: 'Green', position: 'bottom', row: 2, hex: 0x00ef35, darkHex: 0x06250e }),
]);

export const TRAFFIC_LIGHT_TEST_STATES = Object.freeze(['off', 'red', 'yellow', 'green', 'all']);

/** Place the vehicle on the start grid, close to the crossing with its nose still clear.
 * The 3.2 m centre offset leaves roughly 0.85 m between a 4.7 m car's front
 * bumper and the painted start line. All generated circuits use this shared geometry.
 */
export const START_GRID_SPAWN_DISTANCE = 3.2;

/** Distance from the start/finish module entry seam back to the car spawn. */
export function getStartGridSpawnDistanceFromEntry(startLineDistance) {
  if (!Number.isFinite(startLineDistance) || startLineDistance < 0) {
    throw new RangeError('Start-line distance must be a finite non-negative number.');
  }
  return startLineDistance + START_GRID_SPAWN_DISTANCE;
}

/** Return the lamp rows that should be illuminated in the component viewer. */
export function getTrafficLightTestRows(state = 'off') {
  if (!TRAFFIC_LIGHT_TEST_STATES.includes(state)) {
    throw new RangeError(`Unsupported traffic-light test state: ${state}`);
  }
  return TRAFFIC_LIGHT_TEST_ROWS.map(lamp => Object.freeze({
    ...lamp,
    active: state === 'all' || state === lamp.color,
  }));
}

export const TRACK_COMPONENT_PRESETS = Object.freeze({
  roadWidth: 10,
  runoffWidth: 6.5,
  guardrailClearance: 0.2,
  straightLength: 40,
  startFinishLength: 60,
  curveRadii: Object.freeze([25, 35, 50, 75, 100, 150, 200, 300]),
  curveAngles: Object.freeze([15, 30, 45, 60, 90, 120, 180]),
});

/**
 * Two crossing bands mark the start and finish of a start/finish module.
 * Each band is inset from its module connection so joined road sections keep
 * a clean, uninterrupted connection plane.
 */
export function createStartFinishMarkingLayout(length, { lapStartFinish = false } = {}) {
  if (!(Number.isFinite(length) && length > 0)) {
    throw new RangeError('Start/finish module length must be a positive finite number.');
  }
  const crossingDepth = Math.min(2.4, length * 0.04);
  if (lapStartFinish) {
    // On a closed circuit the entry plane is also the lap finish plane. Put a
    // single crossing directly across that seam; do not paint a second line
    // 48 m farther down the start straight. The gantry is set a little beyond
    // the painted stripe so the driver sees it while approaching the line.
    const startDistance = crossingDepth * 0.5;
    return Object.freeze({
      startDistance,
      finishDistance: null,
      signalDistance: Math.min(length * 0.18, Math.max(4.5, crossingDepth + 2.4)),
      crossingDepth,
      crossings: Object.freeze([Object.freeze({ name: 'start-finish', distance: startDistance })]),
    });
  }
  const inset = Math.min(6.5, length * 0.14);
  return Object.freeze({
    startDistance: inset,
    finishDistance: length - inset,
    signalDistance: inset,
    crossingDepth,
    crossings: Object.freeze([
      Object.freeze({ name: 'start', distance: inset }),
      Object.freeze({ name: 'finish', distance: length - inset }),
    ]),
  });
}

const radians = degrees => degrees * Math.PI / 180;
const directionSign = direction => direction === 'right' || direction === 1 ? 1 : -1;

export function sampleTrackPath({
  type = 'straight',
  length = TRACK_COMPONENT_PRESETS.straightLength,
  radius = 50,
  angle = 90,
  direction = 'left',
  spacing = 1.5,
} = {}) {
  const curved = type === 'curve';
  const turn = curved ? directionSign(direction) : 0;
  const total = curved ? radius * radians(angle) : length;
  if (!(total > 0) || !(spacing > 0) || (curved && !(radius > 0))) {
    throw new RangeError('Track path dimensions and sample spacing must be positive.');
  }
  if (curved && radius <= TRACK_COMPONENT_PRESETS.roadWidth / 2 + TRACK_COMPONENT_PRESETS.runoffWidth + TRACK_COMPONENT_PRESETS.guardrailClearance) {
    throw new RangeError('Curve radius is too tight for the 10 m road, 6.5 m gravel runoff and guardrail profile.');
  }

  const count = Math.max(1, Math.ceil(total / spacing));
  const frames = [];
  for (let i = 0; i <= count; i += 1) {
    const s = i === count ? total : total * i / count;
    let x = 0;
    let z = s;
    let heading = 0;
    if (curved) {
      const theta = s / radius;
      x = turn * radius * (1 - Math.cos(theta));
      z = radius * Math.sin(theta);
      heading = turn * theta;
    }
    frames.push({
      x,
      z,
      s,
      heading,
      // Unit normal to the driver's right for local +Z travel.
      nx: Math.cos(heading),
      nz: -Math.sin(heading),
    });
  }

  const end = frames[frames.length - 1];
  const roadWidth = TRACK_COMPONENT_PRESETS.roadWidth;
  const entry = Object.freeze({
    position: Object.freeze({ x: 0, z: 0 }),
    heading: 0,
    direction: Object.freeze({ x: 0, z: 1 }),
  });
  const exit = Object.freeze({
    position: Object.freeze({ x: end.x, z: end.z }),
    heading: end.heading,
    direction: Object.freeze({ x: Math.sin(end.heading), z: Math.cos(end.heading) }),
  });

  // This first-stage library deliberately keeps a constant cross-section.
  // Extra escape zones can be added later without changing the connection API.
  const outerSide = curved ? -turn : 0;
  const outerRunoffExtraAt = () => 0;
  const extraRunoffMax = 0;

  return Object.freeze({
    type,
    radius: curved ? radius : null,
    angle: curved ? angle : null,
    direction: curved ? (turn > 0 ? 'right' : 'left') : null,
    turnSign: turn,
    totalLength: total,
    frames: Object.freeze(frames),
    entry,
    exit,
    roadWidth,
    roadHalfWidth: roadWidth / 2,
    runoffWidth: TRACK_COMPONENT_PRESETS.runoffWidth,
    guardrailClearance: TRACK_COMPONENT_PRESETS.guardrailClearance,
    outerSide,
    extraRunoffMax,
    outerRunoffExtraAt,
  });
}

/** Interpolate a centreline frame at an exact distance along the module. */
/**
 * Create the non-rendering horizontal road alignment used by navigation and
 * downstream map generation. It is derived from the exact same sampled path
 * that builds the asphalt ribbon, so straight, curved and start/finish modules
 * cannot drift away from their visible road geometry.
 *
 * Coordinates are module-local X/Z metres. `s` is exact chainage from the
 * module entry, tangent is the vehicle-forward unit vector, and curvature is
 * signed (positive = right, negative = left).
 */
export function createRoadAlignment(path, { roadY = 0.035 } = {}) {
  if (!path || !Array.isArray(path.frames) || path.frames.length < 2) {
    throw new TypeError('A sampled track path with at least two frames is required.');
  }
  if (!Number.isFinite(roadY)) throw new RangeError('Road-alignment height must be finite.');

  const points = path.frames.map(frame => Object.freeze({
    x: frame.x,
    y: roadY,
    z: frame.z,
    s: frame.s,
    heading: frame.heading,
    tx: Math.sin(frame.heading),
    tz: Math.cos(frame.heading),
    nx: frame.nx,
    nz: frame.nz,
    curvature: path.type === 'curve' ? path.turnSign / path.radius : 0,
  }));

  return Object.freeze({
    version: 1,
    kind: 'road-horizontal-alignment',
    source: 'same-samples-as-asphalt-road-ribbon',
    coordinateSystem: 'module-local X/Z metres; +Z entry-to-exit; +Y up',
    roadWidth: path.roadWidth,
    length: path.totalLength,
    sampleSpacing: path.totalLength / (points.length - 1),
    closed: false,
    points: Object.freeze(points),
    entry: path.entry,
    exit: path.exit,
  });
}

/**
 * Transform one local alignment sample by a resolved module placement.
 * The convention matches resolveModulePlacement and the rendered THREE.Group.
 */
export function transformRoadAlignmentPoint(point, placement, chainageOffset = 0) {
  if (!point || !placement || ![point.x, point.z, point.s, point.heading, placement.x, placement.z, placement.rotationY, chainageOffset].every(Number.isFinite)) {
    throw new TypeError('A finite alignment point, module placement and chainage offset are required.');
  }
  const c = Math.cos(placement.rotationY);
  const s = Math.sin(placement.rotationY);
  const heading = point.heading + placement.rotationY;
  return Object.freeze({
    ...point,
    x: placement.x + c * point.x + s * point.z,
    z: placement.z - s * point.x + c * point.z,
    s: chainageOffset + point.s,
    heading,
    tx: Math.sin(heading),
    tz: Math.cos(heading),
    nx: Math.cos(heading),
    nz: -Math.sin(heading),
  });
}

/**
 * Compose the hidden horizontal alignments of connected modules into one
 * world-space route. Shared connection samples are kept once; a closed route
 * removes its repeated endpoint while retaining `closed:true` and exact lap
 * chainage. The minimap adds that final closure segment when it normalizes it.
 */
export function composeRoadAlignments(segments, {
  roadWidth = TRACK_COMPONENT_PRESETS.roadWidth,
  closed = false,
  closureTolerance = 0.03,
} = {}) {
  if (!Array.isArray(segments) || !segments.length) {
    throw new TypeError('At least one module road alignment is required.');
  }
  if (!(Number.isFinite(roadWidth) && roadWidth > 0)) throw new RangeError('Road width must be positive.');
  const points = [];
  let chainage = 0;
  for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
    const { alignment, placement } = segments[segmentIndex] || {};
    if (!alignment?.points || alignment.points.length < 2 || !Number.isFinite(alignment.length)) {
      throw new TypeError(`Module ${segmentIndex + 1} has no valid road alignment.`);
    }
    for (let pointIndex = segmentIndex === 0 ? 0 : 1; pointIndex < alignment.points.length; pointIndex += 1) {
      points.push(transformRoadAlignmentPoint(alignment.points[pointIndex], placement, chainage));
    }
    chainage += alignment.length;
  }

  if (closed) {
    const first = points[0];
    const last = points.at(-1);
    const gap = Math.hypot(last.x - first.x, last.z - first.z);
    if (gap > closureTolerance) {
      throw new Error(`Road alignment does not close (endpoint gap ${gap.toFixed(4)} m).`);
    }
    const headingError = Math.atan2(Math.sin(last.heading - first.heading), Math.cos(last.heading - first.heading));
    if (Math.abs(headingError) > 1e-5) {
      throw new Error(`Road alignment direction does not close (heading error ${headingError.toFixed(6)} rad).`);
    }
    points.pop();
  }

  return Object.freeze({
    version: 1,
    kind: 'road-horizontal-alignment',
    source: 'composed-from-straight-curve-and-start-finish-module-alignments',
    coordinateSystem: 'world X/Z metres; +Y up',
    roadWidth,
    length: chainage,
    sampleSpacing: points.length > 1 ? chainage / Math.max(1, points.length - 1) : 0,
    closed: Boolean(closed),
    moduleCount: segments.length,
    points: Object.freeze(points),
  });
}

export function frameAtDistance(path, distance) {
  const s = Math.max(0, Math.min(path.totalLength, distance));
  const frames = path.frames;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].s < s) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = b.s - a.s;
  const t = span > 0 ? (s - a.s) / span : 0;
  const heading = a.heading + (b.heading - a.heading) * t;
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    s,
    heading,
    nx: Math.cos(heading),
    nz: -Math.sin(heading),
  };
}

export function offsetPathPoint(frame, lateralOffset) {
  return {
    x: frame.x + frame.nx * lateralOffset,
    z: frame.z + frame.nz * lateralOffset,
  };
}


/** Ordered lateral bounds for one runoff ribbon, with upward-facing winding. */
export function runoffRibbonOffsets(path, side) {
  if (side !== -1 && side !== 1) {
    throw new RangeError('Runoff side must be -1 (left) or 1 (right).');
  }
  const inner = side * path.roadHalfWidth;
  const outer = side * (path.roadHalfWidth + path.runoffWidth);
  return Object.freeze([Math.min(inner, outer), Math.max(inner, outer)]);
}

export function sampleBoundaryBarrierPlacements(path, panelOffset, panelLength, overlap = 0.015) {
  if (!(panelOffset > path.roadHalfWidth + path.runoffWidth - 1e-8)) {
    throw new RangeError('Barricade panel offset must be outside the gravel runoff.');
  }
  if (!(panelLength > 0) || !Number.isFinite(panelLength)) {
    throw new RangeError('Barricade panel length must be a positive finite number.');
  }
  if (!(overlap >= 0 && overlap < 0.25)) {
    throw new RangeError('Barricade overlap must be between 0 and 0.25.');
  }

  const placements = [];
  for (const side of [-1, 1]) {
    const radialFactor = path.type === 'curve'
      ? (path.radius + side * path.outerSide * panelOffset) / path.radius
      : 1;
    const sideLength = path.totalLength * radialFactor;
    const count = Math.max(1, Math.ceil(sideLength / (panelLength * (1 - overlap))));
    const centreSpacing = path.totalLength / count;

    for (let index = 0; index < count; index += 1) {
      const distance = (index + 0.5) * centreSpacing;
      const frame = frameAtDistance(path, distance);
      const position = offsetPathPoint(frame, side * panelOffset);
      placements.push(Object.freeze({
        side,
        x: position.x,
        z: position.z,
        // The source GLB's foot and support assembly is handed opposite to
        // the first placement assumption. Reverse the side-specific yaw so
        // the yellow/black striped end sits on the gravel-facing side of the
        // upright panel on both boundaries, while the panel still follows
        // the sampled curve tangent.
        heading: frame.heading + (side < 0 ? Math.PI : 0),
        centerlineDistance: distance,
      }));
    }
  }
  return Object.freeze(placements);
}

/**
 * Given a world-space exit pose and a module-local entry pose, return the
 * transform that makes the two connection frames coincide exactly.
 */
export function resolveModulePlacement(previousExit, nextEntry) {
  const rotationY = previousExit.heading - nextEntry.heading;
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  const entry = nextEntry.position;
  const rotatedEntry = {
    x: c * entry.x + s * entry.z,
    z: -s * entry.x + c * entry.z,
  };
  return Object.freeze({
    x: previousExit.position.x - rotatedEntry.x,
    z: previousExit.position.z - rotatedEntry.z,
    rotationY,
  });
}

export function transformModulePose(localPose, placement) {
  const c = Math.cos(placement.rotationY);
  const s = Math.sin(placement.rotationY);
  return Object.freeze({
    position: Object.freeze({
      x: placement.x + c * localPose.position.x + s * localPose.position.z,
      z: placement.z - s * localPose.position.x + c * localPose.position.z,
    }),
    heading: localPose.heading + placement.rotationY,
  });
}

export function createModuleMetadata(path) {
  const guardrailCenterOffset = path.roadHalfWidth + path.runoffWidth + path.guardrailClearance;
  const connectionDimensions = Object.freeze({
    roadWidth: path.roadWidth,
    gravelRunoffWidthPerSide: path.runoffWidth,
    guardrailClearance: path.guardrailClearance,
    totalRoadsideWidth: path.roadWidth + 2 * (path.runoffWidth + path.guardrailClearance),
    guardrailCenterOffset,
    unit: 'metres',
  });
  return Object.freeze({
    type: path.type,
    id: path.type === 'curve'
      ? `curve-r${path.radius}-${path.angle}-${path.direction}`
      : path.type === 'start-finish' ? 'start-finish-60m' : `straight-${Math.round(path.totalLength)}m`,
    radius: path.radius,
    angle: path.angle,
    direction: path.direction,
    length: path.totalLength,
    roadWidth: path.roadWidth,
    runoffWidth: path.runoffWidth,
    connectionDimensions,
    entry: path.entry,
    exit: path.exit,
    roadAlignment: Object.freeze({
      version: 1,
      kind: 'road-horizontal-alignment',
      sampleSpacing: path.totalLength / Math.max(1, path.frames.length - 1),
      source: 'same-samples-as-asphalt-road-ribbon',
      rendered: false,
    }),
    coordinateSystem: 'local +Z forward, +Y up, metres',
  });
}
