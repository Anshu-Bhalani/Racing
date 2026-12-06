/**
 * Narrow oriented-box collision support for the modular track components.
 *
 * Collision descriptors are expressed in each component's local frame and
 * transformed by the component at query time. Vehicle movement is swept in
 * small increments so a fast car cannot skip over a thin barricade panel.
 */
const registeredComponents = new Set();
// Generated-track colliders are immutable after circuit construction. Cache a
// uniform spatial grid per collider array so the physics loop examines only
// local roadside objects instead of linearly scanning every barrier each tick.
const colliderSpatialIndexes = new WeakMap();
const COLLIDER_GRID_CELL_SIZE = 24;
let colliderSpatialIndexBuildId = 0;

const dot2 = (ax, az, bx, bz) => ax * bx + az * bz;
const length2 = (x, z) => Math.hypot(x, z);

function vehicleAxes(heading) {
  const sin = Math.sin(heading || 0);
  const cos = Math.cos(heading || 0);
  return {
    right: { x: cos, z: -sin },
    forward: { x: sin, z: cos },
  };
}

function colliderAxes(yaw) {
  const sin = Math.sin(yaw || 0);
  const cos = Math.cos(yaw || 0);
  return {
    right: { x: cos, z: -sin },
    forward: { x: sin, z: cos },
  };
}

function getVerticalRange(collider) {
  const centerY = Number(collider.center?.y ?? collider.centerY ?? 0);
  const halfY = Number(collider.halfExtents?.y ?? collider.halfY ?? 0);
  return {
    minY: Number.isFinite(collider.minY) ? collider.minY : centerY - halfY,
    maxY: Number.isFinite(collider.maxY) ? collider.maxY : centerY + halfY,
  };
}

/** Return minimum-translation overlap information, or null when separated. */
export function getVehicleColliderOverlap(position, heading, vehicle, collider) {
  const vertical = getVerticalRange(collider);
  const vehicleBottom = Number(vehicle.bottom ?? 0.04);
  const vehicleTop = vehicleBottom + Number(vehicle.height ?? 1.5);
  if (vehicleTop <= vertical.minY || vehicleBottom >= vertical.maxY) return null;

  const halfWidth = Number(vehicle.halfWidth ?? 0.98);
  const halfLength = Number(vehicle.halfLength ?? 2.2);
  const halfX = Number(collider.halfExtents?.x ?? collider.halfX ?? 0);
  const halfZ = Number(collider.halfExtents?.z ?? collider.halfZ ?? 0);
  const centerX = Number(collider.center?.x ?? collider.x ?? 0);
  const centerZ = Number(collider.center?.z ?? collider.z ?? 0);
  const axesCar = vehicleAxes(heading);
  const axesCollider = colliderAxes(collider.yaw || 0);
  const axes = [axesCar.right, axesCar.forward, axesCollider.right, axesCollider.forward];
  const deltaX = position.x - centerX;
  const deltaZ = position.z - centerZ;
  let minimumPenetration = Infinity;
  let minimumNormal = null;

  for (const axis of axes) {
    const distance = dot2(deltaX, deltaZ, axis.x, axis.z);
    const vehicleRadius = halfWidth * Math.abs(dot2(axesCar.right.x, axesCar.right.z, axis.x, axis.z))
      + halfLength * Math.abs(dot2(axesCar.forward.x, axesCar.forward.z, axis.x, axis.z));
    const colliderRadius = halfX * Math.abs(dot2(axesCollider.right.x, axesCollider.right.z, axis.x, axis.z))
      + halfZ * Math.abs(dot2(axesCollider.forward.x, axesCollider.forward.z, axis.x, axis.z));
    const penetration = vehicleRadius + colliderRadius - Math.abs(distance);
    if (penetration <= 0) return null;
    if (penetration < minimumPenetration) {
      const sign = Math.abs(distance) > 1e-8 ? Math.sign(distance) : 1;
      minimumPenetration = penetration;
      minimumNormal = { x: axis.x * sign, z: axis.z * sign };
    }
  }

  return { penetration: minimumPenetration, normal: minimumNormal };
}

function collisionAt(position, heading, vehicle, colliders) {
  let closest = null;
  for (const collider of colliders) {
    const overlap = getVehicleColliderOverlap(position, heading, vehicle, collider);
    if (overlap && (!closest || overlap.penetration < closest.penetration)) {
      closest = { ...overlap, collider };
    }
  }
  return closest;
}

function distancePointToSegmentSquared(point, start, end) {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared <= 1e-12) {
    const px = point.x - start.x;
    const pz = point.z - start.z;
    return px * px + pz * pz;
  }
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared));
  const closestX = start.x + dx * t;
  const closestZ = start.z + dz * t;
  const px = point.x - closestX;
  const pz = point.z - closestZ;
  return px * px + pz * pz;
}

function colliderRecord(collider, index) {
  const centerX = Number(collider.center?.x ?? collider.x ?? 0);
  const centerZ = Number(collider.center?.z ?? collider.z ?? 0);
  const halfX = Math.max(0, Number(collider.halfExtents?.x ?? collider.halfX ?? 0));
  const halfZ = Math.max(0, Number(collider.halfExtents?.z ?? collider.halfZ ?? 0));
  const yaw = Number(collider.yaw || 0);
  const cosine = Math.abs(Math.cos(yaw));
  const sine = Math.abs(Math.sin(yaw));
  const extentX = cosine * halfX + sine * halfZ;
  const extentZ = sine * halfX + cosine * halfZ;
  const vertical = getVerticalRange(collider);
  return {
    index,
    collider,
    centerX,
    centerZ,
    halfDiagonal: Math.hypot(halfX, halfZ),
    minX: centerX - extentX,
    maxX: centerX + extentX,
    minZ: centerZ - extentZ,
    maxZ: centerZ + extentZ,
    minY: vertical.minY,
    maxY: vertical.maxY,
  };
}

function getColliderSpatialIndex(colliders) {
  let index = colliderSpatialIndexes.get(colliders);
  if (index) return index;

  const buckets = new Map();
  const records = [];
  const oversized = [];
  const cell = COLLIDER_GRID_CELL_SIZE;
  const keyFor = (x, z) => `${x},${z}`;

  for (let i = 0; i < colliders.length; i += 1) {
    const record = colliderRecord(colliders[i], i);
    records.push(record);
    const minCellX = Math.floor(record.minX / cell);
    const maxCellX = Math.floor(record.maxX / cell);
    const minCellZ = Math.floor(record.minZ / cell);
    const maxCellZ = Math.floor(record.maxZ / cell);
    const cellsCovered = (maxCellX - minCellX + 1) * (maxCellZ - minCellZ + 1);

    // Long overhead beams or unusual custom colliders are tracked separately
    // rather than exploding the grid with a very large number of bucket links.
    if (cellsCovered > 256) {
      oversized.push(i);
      continue;
    }
    for (let x = minCellX; x <= maxCellX; x += 1) {
      for (let z = minCellZ; z <= maxCellZ; z += 1) {
        const key = keyFor(x, z);
        let bucket = buckets.get(key);
        if (!bucket) buckets.set(key, bucket = []);
        bucket.push(i);
      }
    }
  }

  index = Object.freeze({
    cellSize: cell,
    buckets,
    records,
    oversized,
    colliderCount: colliders.length,
    bucketCount: buckets.size,
    buildId: ++colliderSpatialIndexBuildId,
  });
  colliderSpatialIndexes.set(colliders, index);
  return index;
}

/** Diagnostic metadata used by the regression suite and optional profiling. */

function selectNearbyColliders(start, end, vehicle, colliders) {
  if (!colliders.length) return [];
  const index = getColliderSpatialIndex(colliders);
  const vehicleBottom = Number(vehicle.bottom ?? 0.04);
  const vehicleTop = vehicleBottom + Number(vehicle.height ?? 1.5);
  const vehicleRadius = Math.hypot(Number(vehicle.halfWidth ?? 0.98), Number(vehicle.halfLength ?? 2.2));
  const margin = vehicleRadius + 0.3;
  const minX = Math.min(start.x, end.x) - margin;
  const maxX = Math.max(start.x, end.x) + margin;
  const minZ = Math.min(start.z, end.z) - margin;
  const maxZ = Math.max(start.z, end.z) + margin;
  const minCellX = Math.floor(minX / index.cellSize);
  const maxCellX = Math.floor(maxX / index.cellSize);
  const minCellZ = Math.floor(minZ / index.cellSize);
  const maxCellZ = Math.floor(maxZ / index.cellSize);
  const queryCellCount = (maxCellX - minCellX + 1) * (maxCellZ - minCellZ + 1);

  // A teleport/debug reset can span the whole map. Keep that rare path safe;
  // normal frame-to-frame driving queries touch only one or two nearby cells.
  if (queryCellCount > 4096) return colliders;

  const candidateIndices = new Set(index.oversized);
  for (let x = minCellX; x <= maxCellX; x += 1) {
    for (let z = minCellZ; z <= maxCellZ; z += 1) {
      const bucket = index.buckets.get(`${x},${z}`);
      if (bucket) for (const colliderIndex of bucket) candidateIndices.add(colliderIndex);
    }
  }

  const nearby = [];
  for (const colliderIndex of candidateIndices) {
    const record = index.records[colliderIndex];
    if (record.maxX < minX || record.minX > maxX || record.maxZ < minZ || record.minZ > maxZ) continue;
    if (vehicleTop <= record.minY || vehicleBottom >= record.maxY) continue;
    const reach = vehicleRadius + record.halfDiagonal + 0.25;
    if (distancePointToSegmentSquared(
      { x: record.centerX, z: record.centerZ }, start, end,
    ) > reach * reach) continue;
    nearby.push(record.collider);
  }
  return nearby;
}

/**
 * Sweep an oriented vehicle footprint against module colliders.
 *
 * The vehicle's X/Z footprint is an oriented rectangle, not a large circular
 * radius. Vertical overlap is tested separately, allowing a normal road car
 * to pass under the elevated start-light crossbar while still colliding with
 * the grounded support poles.
 */
export function resolveVehicleAgainstTrackColliders({
  position,
  previousPosition = position,
  heading = 0,
  colliders = [],
  halfWidth = 0.98,
  halfLength = 2.2,
  bottom = 0.04,
  height = 1.5,
  sweepStep = 0.18,
  padding = 0.015,
} = {}) {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) {
    throw new TypeError('A finite vehicle position is required for track-component collision checks.');
  }
  if (!Array.isArray(colliders) || colliders.length === 0) {
    return { blocked: false, x: position.x, z: position.z, collider: null, normal: null, contact: null };
  }

  const vehicle = { halfWidth, halfLength, bottom, height };
  const start = {
    x: Number(previousPosition?.x ?? position.x),
    z: Number(previousPosition?.z ?? position.z),
  };
  const end = { x: position.x, z: position.z };
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const distance = length2(dx, dz);
  // Broad-phase filtering keeps assembled circuits with thousands of barrier
  // panels inexpensive: only boxes close to the swept vehicle segment enter
  // the more exact oriented-box SAT tests.
  const nearbyColliders = selectNearbyColliders(start, end, vehicle, colliders);
  if (!nearbyColliders.length) {
    return { blocked: false, x: end.x, z: end.z, collider: null, normal: null, contact: null };
  }
  const startOverlap = collisionAt(start, heading, vehicle, nearbyColliders);

  // If a component was registered while the vehicle was already touching it,
  // depenetrate by the exact minimum translation plus a small 1.5 cm margin.
  if (startOverlap) {
    const push = startOverlap.penetration + padding;
    return {
      blocked: true,
      x: start.x + startOverlap.normal.x * push,
      z: start.z + startOverlap.normal.z * push,
      collider: startOverlap.collider,
      normal: startOverlap.normal,
      contact: {
        colliderId: String(startOverlap.collider.id || startOverlap.collider.name || startOverlap.collider.kind || 'track-component'),
        colliderKind: String(startOverlap.collider.kind || 'track-component'),
        impactPosition: { x: start.x, z: start.z },
        penetrationM: startOverlap.penetration,
        swept: false
      }
    };
  }

  const stepSize = Math.max(0.05, Math.min(1.5, Number(sweepStep) || 0.18));
  const steps = Math.max(1, Math.ceil(distance / stepSize));
  let lastSafeT = 0;
  let firstHit = null;
  let hitT = 1;

  for (let index = 1; index <= steps; index += 1) {
    const t = index / steps;
    const sample = { x: start.x + dx * t, z: start.z + dz * t };
    const overlap = collisionAt(sample, heading, vehicle, nearbyColliders);
    if (overlap) {
      firstHit = overlap;
      hitT = t;
      break;
    }
    lastSafeT = t;
  }

  if (!firstHit) {
    return { blocked: false, x: end.x, z: end.z, collider: null, normal: null, contact: null };
  }

  // Binary-refine the first contact so the vehicle stops just before the
  // actual panel/pole rather than at a broad padded roadside boundary.
  let low = lastSafeT;
  let high = hitT;
  for (let iteration = 0; iteration < 14; iteration += 1) {
    const mid = (low + high) * 0.5;
    const sample = { x: start.x + dx * mid, z: start.z + dz * mid };
    if (collisionAt(sample, heading, vehicle, nearbyColliders)) high = mid;
    else low = mid;
  }

  const stopDistance = distance > 1e-8 ? padding / distance : 0;
  const safeT = Math.max(0, low - stopDistance);
  return {
    blocked: true,
    x: start.x + dx * safeT,
    z: start.z + dz * safeT,
    collider: firstHit.collider,
    normal: firstHit.normal,
    contact: {
      colliderId: String(firstHit.collider.id || firstHit.collider.name || firstHit.collider.kind || 'track-component'),
      colliderKind: String(firstHit.collider.kind || 'track-component'),
      impactPosition: { x: start.x + dx * hitT, z: start.z + dz * hitT },
      penetrationM: firstHit.penetration,
      swept: true
    }
  };
}

/** Register a built module for the active driving collision pass. */
export function registerTrackComponentCollision(component) {
  if (!component || typeof component.getWorldColliders !== 'function') {
    throw new TypeError('A track component exposing getWorldColliders() is required.');
  }
  registeredComponents.add(component);
  return () => registeredComponents.delete(component);
}

/** Collision hook used by the driving loop; empty registry is a no-op. */
export function resolveRegisteredTrackComponentCollisions(vehicle) {
  if (!registeredComponents.size) {
    return {
      blocked: false,
      x: vehicle.position.x,
      z: vehicle.position.z,
      collider: null,
      normal: null,
    };
  }
  // A generated circuit registers one aggregate, immutable collider source.
  // Pass its array through directly instead of copying thousands of object
  // references on every physics frame. Keep the merge path for multiple
  // individually registered preview/game modules.
  if (registeredComponents.size === 1) {
    const [component] = registeredComponents;
    const colliders = component.getWorldColliders();
    return resolveVehicleAgainstTrackColliders({
      ...vehicle,
      colliders: Array.isArray(colliders) ? colliders : [],
    });
  }

  const colliders = [];
  for (const component of registeredComponents) {
    const shapes = component.getWorldColliders();
    if (Array.isArray(shapes)) colliders.push(...shapes);
  }
  return resolveVehicleAgainstTrackColliders({ ...vehicle, colliders });
}

