import { createTrackComponent, attachTrackComponentAfter } from '../rendering/track-components.js';
import { registerTrackComponentCollision } from '../core/track-component-collision.js';
import { createTrackSurfaceMetadata } from '../core/track-surface-metadata.js';
import { createRandomTrackPlan, hashRandomTrackPlan } from './random-track-layout.js';
import {
  frameAtDistance,
  getStartGridSpawnDistanceFromEntry,
  composeRoadAlignments,
  TRACK_COMPONENT_PRESETS,
} from '../core/track-component-geometry.js';

const VEHICLE_HALF_WIDTH = 0.98;
const PANEL_LINE_OFFSET = TRACK_COMPONENT_PRESETS.roadWidth / 2
  + TRACK_COMPONENT_PRESETS.runoffWidth
  + TRACK_COMPONENT_PRESETS.guardrailClearance;

function makeGrassTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#436640';
  context.fillRect(0, 0, canvas.width, canvas.height);
  let state = 0x62a9d31f;
  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
  for (let i = 0; i < 8200; i += 1) {
    const light = random() > 0.5;
    const alpha = 0.06 + random() * 0.18;
    context.fillStyle = light
      ? `rgba(145,178,96,${alpha})`
      : `rgba(20,52,28,${alpha})`;
    const size = 1 + random() * 2.2;
    context.fillRect(random() * 256, random() * 256, size, size * (0.6 + random()));
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function transformLocalPoint(root, point) {
  const c = Math.cos(root.rotation.y);
  const s = Math.sin(root.rotation.y);
  return {
    x: root.position.x + c * point.x + s * point.z,
    z: root.position.z - s * point.x + c * point.z,
  };
}


function addGround(THREE, root, points) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
  }
  const width = Math.max(1500, maxX - minX + 1400);
  const depth = Math.max(1500, maxZ - minZ + 1400);
  const texture = makeGrassTexture(THREE);
  if (texture) texture.repeat.set(width / 24, depth / 24);
  const material = new THREE.MeshStandardMaterial({
    map: texture || null,
    color: texture ? 0xffffff : 0x436640,
    roughness: 1,
    metalness: 0,
  });
  const geometry = new THREE.PlaneGeometry(width, depth);
  geometry.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(geometry, material);
  ground.name = 'random-circuit-grass-ground';
  // Grass is a low-grip off-road surface, but only this explicitly tagged
  // ground mesh participates in wheel-surface sampling.
  ground.userData.physicsSurface = createTrackSurfaceMetadata('grass');
  ground.position.set((minX + maxX) * 0.5, -0.12, (minZ + maxZ) * 0.5);
  ground.receiveShadow = true;
  ground.frustumCulled = false;
  root.add(ground);
  return { geometry, material, texture };
}

function makeCorridorConstraint(points) {
  const segments = [];
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = dx * dx + dz * dz;
    if (lengthSquared < 1e-8) continue;
    const length = Math.sqrt(lengthSquared);
    segments.push({
      a,
      dx,
      dz,
      lengthSquared,
      inverseLength: 1 / length,
      rightX: dz / length,
      rightZ: -dx / length,
    });
  }

  let lastIndex = 0;
  const searchWindow = 96;
  const maxCenterOffset = Math.max(0, PANEL_LINE_OFFSET - VEHICLE_HALF_WIDTH - 0.025);

  function findNearest(x, z, fullScan = false) {
    let best = null;
    let bestDistanceSquared = Infinity;
    const count = segments.length;
    const visit = index => {
      const segment = segments[(index + count) % count];
      if (!segment) return;
      const px = x - segment.a.x;
      const pz = z - segment.a.z;
      const t = Math.max(0, Math.min(1, (px * segment.dx + pz * segment.dz) / segment.lengthSquared));
      const nearestX = segment.a.x + segment.dx * t;
      const nearestZ = segment.a.z + segment.dz * t;
      const ox = x - nearestX;
      const oz = z - nearestZ;
      const distanceSquared = ox * ox + oz * oz;
      if (distanceSquared < bestDistanceSquared) {
        bestDistanceSquared = distanceSquared;
        best = { segment, nearestX, nearestZ, offset: ox * segment.rightX + oz * segment.rightZ, index: (index + count) % count };
      }
    };

    if (fullScan) {
      for (let index = 0; index < count; index += 1) visit(index);
    } else {
      for (let delta = -searchWindow; delta <= searchWindow; delta += 1) visit(lastIndex + delta);
      // Teleports and respawns may put the car far from the previous segment.
      if (bestDistanceSquared > 180 * 180) return findNearest(x, z, true);
    }
    if (best) lastIndex = best.index;
    return best;
  }

  return (x, z) => {
    const nearest = findNearest(x, z);
    if (!nearest || Math.abs(nearest.offset) <= maxCenterOffset) {
      return { blocked: false, x, z };
    }
    const offsetSign = Math.sign(nearest.offset || 1);
    const clamped = offsetSign * maxCenterOffset;
    // Point back toward the allowed corridor. This normal lets the vehicle
    // collision solver calculate a real contact impulse instead of applying a
    // fixed speed multiplier. It does not affect generated layout data/hash.
    const normalX = -nearest.segment.rightX * offsetSign;
    const normalZ = -nearest.segment.rightZ * offsetSign;
    const correctedX = nearest.nearestX + nearest.segment.rightX * clamped;
    const correctedZ = nearest.nearestZ + nearest.segment.rightZ * clamped;
    return {
      blocked: true,
      x: correctedX,
      z: correctedZ,
      normal: { x: normalX, z: normalZ },
      penetrationM: Math.hypot(x - correctedX, z - correctedZ),
      contact: { kind: 'generated-track-corridor', side: offsetSign < 0 ? 'left' : 'right' }
    };
  };
}

function disposeGroundResources(resources) {
  resources?.geometry?.dispose();
  resources?.material?.dispose();
  resources?.texture?.dispose();
}

/** Build an exact-length, closed circuit from the same reusable modules used by the component viewer. */
export async function createRandomCircuitMap(scene, THREE, lengthKm, { onProgress, seed } = {}) {
  const plan = createRandomTrackPlan(lengthKm, seed === undefined ? undefined : { seed });
  const layoutHash = hashRandomTrackPlan(plan);
  const mapRoot = new THREE.Group();
  mapRoot.name = `random-circuit-${plan.seed.toString(16)}`;
  mapRoot.userData.circuitSeed = plan.seed;
  mapRoot.userData.circuitLengthKm = Number(lengthKm);
  mapRoot.userData.layoutHash = layoutHash;
  // Surface catalog is runtime physics metadata only. It is deliberately
  // excluded from the seeded module recipe and multiplayer layout hash.
  mapRoot.userData.physicsSurfaceCatalog = ['dry-asphalt', 'gravel', 'grass', 'wet-asphalt', 'kerb', 'puddle'];
  mapRoot.visible = false;
  const components = [];
  let collisionUnregister = null;
  let groundResources = null;
  let disposed = false;

  const report = (phase, completed, total, message) => {
    onProgress?.({ phase, completed, total, message, plan });
  };

  try {
    report('assets', 0, plan.modules.length, 'Loading shared asphalt, gravel, barricade, zebra and start-light assets…');
    let worldExit = { position: { x: 0, z: 0 }, heading: 0 };
    const alignmentSegments = [];
    const corners = [];
    let cumulativeDistance = 0;
    let startFinishComponent = null;

    for (let index = 0; index < plan.modules.length; index += 1) {
      const spec = plan.modules[index];
      const component = await createTrackComponent(spec);
      const attached = attachTrackComponentAfter(worldExit, component);
      worldExit = attached.worldExit;
      mapRoot.add(component.root);
      components.push(component);

      if (spec.type === 'start-finish') {
        startFinishComponent = component;
        component.setTrafficLightState?.('red');
      }

      // Retain each actual component alignment plus its resolved placement.
      // One shared composer below produces the route used by constraints and HUD maps.
      if (!Array.isArray(component.roadAlignment?.points) || component.roadAlignment.points.length < 2) {
        throw new Error(`Track module ${index + 1} is missing its road horizontal alignment.`);
      }
      alignmentSegments.push({ alignment: component.roadAlignment, placement: attached.placement });

      if (spec.type === 'curve') {
        const startS = cumulativeDistance;
        corners.push(Object.freeze({
          corner: corners.length + 1,
          startS,
          apexS: startS + component.path.totalLength * 0.5,
          endS: startS + component.path.totalLength,
          direction: spec.direction === 'right' ? 1 : -1,
          radius: spec.radius,
          angle: spec.angle,
        }));
      }
      cumulativeDistance += component.path.totalLength;
      report('building', index + 1, plan.modules.length, `Assembling module ${index + 1} of ${plan.modules.length} · ${(cumulativeDistance / 1000).toFixed(2)} km built`);
      // Yield a paint frame between modules so the progress display remains
      // responsive while longer tracks instantiate thousands of barrier parts.
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
    }

    // Compose each hidden module alignment after all exact connection poses
    // are known. The helper verifies positional and tangent closure.
    const roadAlignment = composeRoadAlignments(alignmentSegments, {
      roadWidth: TRACK_COMPONENT_PRESETS.roadWidth,
      closed: true,
    });
    const centerline = roadAlignment.points.map(point => ({ x: point.x, z: point.z }));
    // The complete generated road alignment is exposed on the top-level map
    // object as well as on each child module, making backend inspection and
    // future full-map export independent of the HUD's compatibility fields.
    mapRoot.userData.roadAlignment = roadAlignment;

    const closure = Math.hypot(worldExit.position.x, worldExit.position.z);
    const headingClosure = Math.atan2(Math.sin(worldExit.heading), Math.cos(worldExit.heading));
    if (closure > 0.03 || Math.abs(headingClosure) > 1e-5) {
      throw new Error(`The assembled road did not close cleanly (${closure.toFixed(3)} m position error).`);
    }
    if (Math.abs(cumulativeDistance - plan.targetLength) > 0.03) {
      throw new Error(`The assembled road length differs from the selected length (${cumulativeDistance.toFixed(2)} m).`);
    }

    groundResources = addGround(THREE, mapRoot, centerline);
    mapRoot.updateMatrixWorld(true);
    const worldColliders = components.flatMap(component => component.getWorldColliders());
    collisionUnregister = registerTrackComponentCollision({ getWorldColliders: () => worldColliders });

    const constrainPosition = makeCorridorConstraint(centerline);
    // Place the vehicle on the final grid slot immediately before the actual
    // yellow crossing. The crossing is inset into the start/finish module, so
    // include that measured inset when walking backward from the loop seam.
    // This keeps the car close to the start line on every generated layout.
    const startLineDistance = startFinishComponent?.root.userData.startFinish?.startLineDistance ?? 1.2;
    let distanceBackFromEntry = getStartGridSpawnDistanceFromEntry(startLineDistance);
    let spawnComponent = null;
    let spawnDistance = 0;
    for (let index = components.length - 1; index >= 0; index -= 1) {
      const component = components[index];
      if (distanceBackFromEntry <= component.path.totalLength) {
        spawnComponent = component;
        spawnDistance = component.path.totalLength - distanceBackFromEntry;
        break;
      }
      distanceBackFromEntry -= component.path.totalLength;
    }
    const spawnRoot = spawnComponent?.root || startFinishComponent.root;
    const spawnFrame = spawnComponent
      ? frameAtDistance(spawnComponent.path, spawnDistance)
      : { x: 0, z: 0, heading: 0 };
    const spawn = transformLocalPoint(spawnRoot, spawnFrame);
    const spawnHeading = spawnFrame.heading + spawnRoot.rotation.y;
    const startPoint = centerline[0];

    scene.add(mapRoot);
    mapRoot.visible = true;
    report('ready', plan.modules.length, plan.modules.length, `Ready · ${plan.name} · ${worldColliders.length.toLocaleString()} collision shapes`);

    const map = {
      root: mapRoot,
      name: plan.name,
      length: cumulativeDistance,
      targetLength: plan.targetLength,
      roadWidth: TRACK_COMPONENT_PRESETS.roadWidth,
      centerline,
      roadAlignment,
      corners,
      spawn: { x: spawn.x, z: spawn.z, heading: spawnHeading },
      start: { x: startPoint.x, z: startPoint.z, tx: 0, tz: 1 },
      // Runtime-only race metadata: the legacy `start` remains the route seam
      // for multiplayer progress, while solo lap timing uses the painted stripe.
      startLineDistance: Number(startFinishComponent?.root.userData.startFinish?.startLineDistance) || 0,
      generated: true,
      seed: plan.seed,
      layoutHash,
      physicsSurfaceCatalog: [...mapRoot.userData.physicsSurfaceCatalog],
      weatherSeed: plan.seed,
      moduleCount: components.length,
      collisionShapeCount: worldColliders.length,
      setTrafficLightState(state) {
        return startFinishComponent?.setTrafficLightState?.(state) || null;
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        collisionUnregister?.();
        collisionUnregister = null;
        for (const component of components) component.dispose();
        components.length = 0;
        scene.remove(mapRoot);
        disposeGroundResources(groundResources);
      },
      constrainPosition,
    };

    return map;
  } catch (error) {
    collisionUnregister?.();
    for (const component of components) component.dispose();
    scene.remove(mapRoot);
    disposeGroundResources(groundResources);
    throw error;
  }
}

export { createRandomTrackPlan };
