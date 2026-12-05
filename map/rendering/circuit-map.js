import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  CIRCUIT_ARROWS,
  CIRCUIT_CENTERLINE,
  CIRCUIT_CORNERS,
  CIRCUIT_FRAMES,
  CIRCUIT_LAYOUT,
  CIRCUIT_LENGTH,
  CIRCUIT_SPAWN,
  CIRCUIT_START,
  constrainToCircuit,
} from '../core/circuit-map-data.js';

const ASSET_BASE = new URL('../assets/club-circuit/', import.meta.url);
const assetUrl = name => new URL(name, ASSET_BASE).href;

// Heights (metres) of each layer, so the layers never z-fight.
const Y = { ground: -0.1, gravel: -0.04, road: 0, line: 0.014, kerb: 0.03, paint: 0.022 };

function loadModel(loader, name) {
  return loader.loadAsync(assetUrl(name));
}

// One shared GLB parse/cache for the driving circuit and the car-free modular
// component viewer. Both environments therefore reuse the same source meshes,
// materials and embedded textures instead of downloading/parsing them twice.
let circuitAssetBundlePromise = null;
let trafficSignalAssetPromise = null;
export function getCircuitAssetBundlePromise() { return circuitAssetBundlePromise; }

/**
 * Load the supplied traffic-signal GLB once so the driving circuit and the
 * modular component viewer share the same parsed meshes, materials and
 * embedded textures. The component viewer can request this on demand without
 * forcing the rest of the full-circuit asset bundle to load.
 */
export function loadTrafficSignalAsset() {
  if (!trafficSignalAssetPromise) {
    const loader = new GLTFLoader();
    trafficSignalAssetPromise = loadModel(loader, 'traffic-signal.glb').catch(error => {
      trafficSignalAssetPromise = null;
      throw error;
    });
  }
  return trafficSignalAssetPromise;
}

export function loadCircuitAssetBundle() {
  if (!circuitAssetBundlePromise) {
    const loader = new GLTFLoader();
    circuitAssetBundlePromise = Promise.all([
      loadModel(loader, 'modular-road-pack.glb'),
      loadModel(loader, 'guardrail-and-terminal.glb'),
      loadTrafficSignalAsset(),
      loadModel(loader, 'road-sign-decals.glb'),
      loadModel(loader, 'gravel-road.glb'),
    ]).then(([road, rail, signal, decals, gravel]) => ({ road, rail, signal, decals, gravel })).catch(error => {
      circuitAssetBundlePromise = null;
      throw error;
    });
  }
  return circuitAssetBundlePromise;
}

function firstMesh(root, predicate = () => true) {
  let found = null;
  root.traverse(object => {
    if (!found && object.isMesh && predicate(object)) found = object;
  });
  return found;
}

function setStaticMeshFlags(root, receive = true) {
  root.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = false;
    object.receiveShadow = receive;
    object.frustumCulled = true;
  });
}

/** Interpolated position and right-hand normal at lap distance `s`. */
function pointAt(s, offset = 0) {
  const frames = CIRCUIT_FRAMES;
  const total = frames.total;
  const step = total / frames.length;
  const wrapped = ((s % total) + total) % total;
  const i = Math.floor(wrapped / step) % frames.length;
  const a = frames[i];
  const b = frames[(i + 1) % frames.length];
  const t = (wrapped - i * step) / step;
  const nx = a.nx + (b.nx - a.nx) * t;
  const nz = a.nz + (b.nz - a.nz) * t;
  const nl = Math.hypot(nx, nz) || 1;
  return {
    x: a.x + (b.x - a.x) * t + (nx / nl) * offset,
    z: a.z + (b.z - a.z) * t + (nz / nl) * offset,
    nx: nx / nl,
    nz: nz / nl,
  };
}

/**
 * A flat strip that follows the centreline from lateral offset `from` to `to` (metres, +ve = right).
 * UVs are in metres / `tile`, so a repeating GLB texture keeps a constant real-world size.
 */
function buildRibbon(THREE, from, to, y, tile, colorAt = null) {
  const frames = CIRCUIT_FRAMES;
  const n = frames.length;
  const rows = n + 1;
  const position = new Float32Array(rows * 2 * 3);
  const normal = new Float32Array(rows * 2 * 3);
  const uv = new Float32Array(rows * 2 * 2);
  const color = colorAt ? new Float32Array(rows * 2 * 3) : null;
  for (let r = 0; r < rows; r += 1) {
    const f = frames[r % n];
    const s = r === n ? frames.total : f.s;
    for (let k = 0; k < 2; k += 1) {
      const offset = k === 0 ? from : to;
      const v = (r * 2 + k) * 3;
      position[v] = f.x + f.nx * offset;
      position[v + 1] = y;
      position[v + 2] = f.z + f.nz * offset;
      normal[v + 1] = 1;
      const u = (r * 2 + k) * 2;
      uv[u] = offset / tile;
      uv[u + 1] = s / tile;
      if (color) {
        const c = colorAt(f, s);
        color[v] = c[0];
        color[v + 1] = c[1];
        color[v + 2] = c[2];
      }
    }
  }
  const index = new Uint32Array(n * 6);
  for (let r = 0; r < n; r += 1) {
    const a = r * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    index.set([a, b, c, b, d, c], r * 6);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (color) geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

function ribbonMesh(THREE, parent, name, geometry, material, receive = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.receiveShadow = receive;
  mesh.castShadow = false;
  parent.add(mesh);
  return mesh;
}

function tiledMaterial(THREE, source, { tile = 1, side = THREE.DoubleSide, extra = {} } = {}) {
  const material = source.clone();
  material.side = side;
  Object.assign(material, extra);
  for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
    const texture = material[key];
    if (!texture) continue;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
  }
  return material;
}

/** Procedural mown-grass tile for the infield; the only non-GLB surface. */
function grassTexture(THREE) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#3f6e3b';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i += 1) {
    const g = 90 + Math.floor(Math.random() * 60);
    ctx.fillStyle = `rgba(${40 + Math.random() * 30},${g},${40 + Math.random() * 25},0.35)`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.6, 1.6);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addGround(THREE, parent) {
  const size = 3200;
  const texture = grassTexture(THREE);
  texture.repeat.set(size / 6, size / 6);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ map: texture, color: 0xffffff, roughness: 1, metalness: 0 }),
  );
  ground.name = 'circuit-grass-ground';
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(45, Y.ground, 260);
  ground.receiveShadow = true;
  parent.add(ground);
}

/** Asphalt (road pack), kerbs (road pack sidewalk), gravel run-off (gravel GLB) and painted edge lines. */
function addTrackSurface(THREE, parent, roadGltf, gravelGltf) {
  const roadMesh = firstMesh(roadGltf.scene, m => m.material?.name === 'Road');
  const kerbMesh = firstMesh(roadGltf.scene, m => m.material?.name === 'Sidewalk');
  const gravelMesh = firstMesh(gravelGltf.scene, m => !!m.material);
  if (!roadMesh || !kerbMesh || !gravelMesh) {
    throw new Error('The supplied road pack or gravel GLB is missing a road, kerb or gravel material.');
  }
  const { roadHalfWidth: R, kerbWidth: K, gravelWidth: G } = CIRCUIT_LAYOUT;

  const asphalt = tiledMaterial(THREE, roadMesh.material);
  ribbonMesh(THREE, parent, 'asphalt-road-from-road-pack', buildRibbon(THREE, -R, R, Y.road, 9), asphalt);

  // Kerbs use the road-pack kerb texture, tinted red/white through tight corners.
  const kerbMaterial = tiledMaterial(THREE, kerbMesh.material, { extra: { vertexColors: true } });
  const kerbColor = (frame, s) => {
    if (Math.abs(frame.curvature) < 1 / 220) return [1.35, 1.35, 1.35];
    return Math.floor(s / 3.6) % 2 === 0 ? [2.3, 0.2, 0.18] : [1.9, 1.9, 1.9];
  };
  for (const side of [-1, 1]) {
    const a = side * R;
    const b = side * (R + K);
    ribbonMesh(
      THREE,
      parent,
      side < 0 ? 'left-kerb' : 'right-kerb',
      buildRibbon(THREE, Math.min(a, b) - (side > 0 ? 0.12 : 0), Math.max(a, b) + (side < 0 ? 0.12 : 0), Y.kerb, 2.4, kerbColor),
      kerbMaterial,
    );
  }

  const gravel = tiledMaterial(THREE, gravelMesh.material);
  for (const side of [-1, 1]) {
    const a = side * (R + K - 0.25); // slight overlap under the kerb hides the seam
    const b = side * (R + K + G + 0.2);
    ribbonMesh(
      THREE,
      parent,
      side < 0 ? 'left-gravel-run-off' : 'right-gravel-run-off',
      buildRibbon(THREE, Math.min(a, b), Math.max(a, b), Y.gravel, 2.6),
      gravel,
    );
  }

  const paint = new THREE.MeshStandardMaterial({
    color: 0xf4f6f5,
    roughness: 0.85,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    side: THREE.DoubleSide,
  });
  for (const side of [-1, 1]) {
    const a = side * (R - 0.45);
    const b = side * (R - 0.25);
    ribbonMesh(
      THREE,
      parent,
      side < 0 ? 'left-edge-line' : 'right-edge-line',
      buildRibbon(THREE, Math.min(a, b), Math.max(a, b), Y.line, 10),
      paint,
      false,
    );
  }
}

/** Two-sided crash barrier from the guardrail GLB, instanced in culling-friendly chunks. */
function addGuardRails(THREE, parent, railGltf) {
  railGltf.scene.updateMatrixWorld(true);
  const railMesh = firstMesh(railGltf.scene, m => m.name.startsWith('GuardRail_Crash'));
  if (!railMesh) throw new Error('The supplied guardrail GLB is missing its rail section.');
  const railBase = railMesh.matrixWorld.clone();
  const baseLength = 4;
  const target = 4;
  const count = Math.ceil(CIRCUIT_LENGTH / target);
  // Larger culling chunks dramatically reduce draw calls while remaining small
  // enough to disappear when the camera looks away from a remote track section.
  const chunkSize = 56;
  const up = new THREE.Vector3(0, 1, 0);
  const placement = new THREE.Matrix4();
  const rotation = new THREE.Matrix4();
  const scale = new THREE.Matrix4();
  const yawQuat = new THREE.Quaternion();
  const group = new THREE.Group();
  group.name = 'guardrail-border';
  let guardRailCount = 0;

  for (const side of [-1, 1]) {
    const offset = side * CIRCUIT_LAYOUT.barrierOffset;
    for (let first = 0; first < count; first += chunkSize) {
      const modules = Math.min(chunkSize, count - first);
      const instanced = new THREE.InstancedMesh(railMesh.geometry, railMesh.material, modules);
      instanced.name = side < 0 ? 'left-guardrail' : 'right-guardrail';
      for (let m = 0; m < modules; m += 1) {
        const s0 = ((first + m) * CIRCUIT_LENGTH) / count;
        const s1 = ((first + m + 1) * CIRCUIT_LENGTH) / count;
        let a = pointAt(s0, offset);
        let b = pointAt(s1, offset);
        // The beam face is the module's local +z (right of its run direction); it has to face the
        // asphalt, so the right-hand barrier is laid in the opposite direction.
        if (side > 0) [a, b] = [b, a];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length = Math.hypot(dx, dz) || target;
        yawQuat.setFromAxisAngle(up, Math.atan2(-dz, dx));
        rotation.makeRotationFromQuaternion(yawQuat);
        scale.makeScale((length + 0.1) / baseLength, 1, 1);
        placement.makeTranslation(a.x, 0, a.z).multiply(rotation).multiply(scale).multiply(railBase);
        instanced.setMatrixAt(m, placement);
        guardRailCount += 1;
      }
      instanced.instanceMatrix.needsUpdate = true;
      instanced.computeBoundingSphere();
      instanced.castShadow = false;
      instanced.receiveShadow = true;
      group.add(instanced);
    }
  }
  parent.add(group);
  return guardRailCount;
}

/** Zebra crossing painted across the start/finish line, plus grid slots on the road behind it. */
function addStartLine(THREE, parent) {
  const paint = new THREE.MeshStandardMaterial({
    color: 0xf7f8f7,
    roughness: 0.9,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const heading = Math.atan2(CIRCUIT_START.tx, CIRCUIT_START.tz);
  const root = new THREE.Group();
  root.name = 'start-line';
  root.position.set(CIRCUIT_START.x, 0, CIRCUIT_START.z);
  root.rotation.y = heading;
  const up = new THREE.Vector3(0, 1, 0);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion().setFromAxisAngle(up, 0);

  const stripes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.02, 4.2), paint, 10);
  stripes.name = 'start-line-zebra-stripes';
  for (let i = 0; i < 10; i += 1) {
    matrix.compose(new THREE.Vector3((i - 4.5) * 1.16, Y.paint, 0), quaternion, new THREE.Vector3(1, 1, 1));
    stripes.setMatrixAt(i, matrix);
  }
  stripes.instanceMatrix.needsUpdate = true;
  stripes.computeBoundingSphere();
  root.add(stripes);

  const finishLine = new THREE.Mesh(new THREE.BoxGeometry(CIRCUIT_LAYOUT.roadHalfWidth * 2 - 0.9, 0.02, 0.4), paint);
  finishLine.name = 'start-finish-line-bar';
  finishLine.position.set(0, Y.paint, -2.6);
  root.add(finishLine);

  const slots = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.02, 0.2), paint, 16);
  slots.name = 'start-grid-slots';
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.02, 5.6), paint, 16);
  rails.name = 'start-grid-lane-rails';
  let index = 0;
  for (let row = 0; row < 8; row += 1) {
    for (const lane of [-1, 1]) {
      const z = -9 - row * 8 - (lane > 0 ? 0 : 4);
      matrix.compose(new THREE.Vector3(lane * 2.6, Y.paint, z), quaternion, new THREE.Vector3(1, 1, 1));
      slots.setMatrixAt(index, matrix);
      matrix.compose(new THREE.Vector3(lane * 3.9, Y.paint, z - 2.8), quaternion, new THREE.Vector3(1, 1, 1));
      rails.setMatrixAt(index, matrix);
      index += 1;
    }
  }
  slots.instanceMatrix.needsUpdate = true;
  slots.computeBoundingSphere();
  rails.instanceMatrix.needsUpdate = true;
  rails.computeBoundingSphere();
  root.add(slots, rails);
  parent.add(root);
}

/** Cantilever signal gantries (traffic-signal GLB) from both sides, spanning the grid. */
function addStartSignals(THREE, parent, signalGltf) {
  const heading = Math.atan2(CIRCUIT_START.tx, CIRCUIT_START.tz);
  const along = 12; // metres past the line, so the lights hang over the front of the grid
  const base = {
    x: CIRCUIT_START.x + CIRCUIT_START.tx * along,
    z: CIRCUIT_START.z + CIRCUIT_START.tz * along,
  };
  const poleOffset = CIRCUIT_LAYOUT.pavedHalfWidth + 0.4;
  const scale = 1.04;
  const gantry = new THREE.Group();
  gantry.name = 'starting-traffic-lights';
  const rightX = -CIRCUIT_START.tz;
  const rightZ = CIRCUIT_START.tx;
  // side +1: pole on the right of travel with the arm reaching left; side -1 is the mirror image.
  [1, -1].forEach(side => {
    const model = signalGltf.scene.clone(true);
    const originOffset = side * (poleOffset - 0.73 * scale);
    const holder = new THREE.Group();
    holder.rotation.y = heading;
    holder.position.set(base.x + rightX * originOffset, 0, base.z + rightZ * originOffset);
    model.scale.set(scale * side, scale, scale);
    setStaticMeshFlags(model, true);
    holder.add(model);
    gantry.add(holder);
  });
  parent.add(gantry);
}

/** Painted turn arrows (Russian road-sign decal pack) before each corner, batched into one draw. */
function addTurnArrows(THREE, parent, decalGltf) {
  const arrowMesh = firstMesh(decalGltf.scene, m => !!m.material?.map);
  if (!arrowMesh || !CIRCUIT_ARROWS.length) return 0;
  const material = new THREE.MeshBasicMaterial({
    map: arrowMesh.material.map,
    transparent: true,
    alphaTest: 0.08,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const geometry = new THREE.PlaneGeometry(2.15 * 1.45, 4.3 * 1.45).rotateX(-Math.PI / 2);
  const instances = new THREE.InstancedMesh(geometry, material, CIRCUIT_ARROWS.length);
  instances.name = 'circuit-turn-arrow-decals';
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let index = 0; index < CIRCUIT_ARROWS.length; index += 1) {
    const arrow = CIRCUIT_ARROWS[index];
    const p = pointAt(arrow.s, arrow.lane);
    const frameIndex = Math.round((((arrow.s % CIRCUIT_LENGTH) + CIRCUIT_LENGTH) % CIRCUIT_LENGTH) / (CIRCUIT_LENGTH / CIRCUIT_FRAMES.length)) % CIRCUIT_FRAMES.length;
    const frame = CIRCUIT_FRAMES[frameIndex];
    position.set(p.x, Y.paint + 0.004, p.z);
    quaternion.setFromAxisAngle(up, Math.atan2(frame.tx, frame.tz) + Math.PI);
    scale.set(arrow.direction > 0 ? 1 : -1, 1, 1);
    matrix.compose(position, quaternion, scale);
    instances.setMatrixAt(index, matrix);
  }
  instances.instanceMatrix.needsUpdate = true;
  instances.computeBoundingSphere();
  instances.renderOrder = 3;
  parent.add(instances);
  return CIRCUIT_ARROWS.length;
}

/** Build the original circuit's hidden centreline from the same frames used to lay its road. */
function createOriginalRoadAlignment(THREE, mapRoot) {
  const points = CIRCUIT_FRAMES.map(frame => Object.freeze({
    x: frame.x,
    y: 0.025,
    z: frame.z,
    s: frame.s,
    heading: Math.atan2(frame.tx, frame.tz),
    tx: frame.tx,
    tz: frame.tz,
    nx: frame.nx,
    nz: frame.nz,
    curvature: frame.curvature,
  }));
  const closedPoints = [...points, Object.freeze({ ...points[0], s: CIRCUIT_LENGTH })];
  const positions = new Float32Array(closedPoints.length * 3);
  closedPoints.forEach((point, index) => {
    const offset = index * 3;
    positions[offset] = point.x;
    positions[offset + 1] = point.y;
    positions[offset + 2] = point.z;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeBoundingSphere();
  const material = new THREE.LineBasicMaterial({
    color: 0x00e5ff,
    visible: false,
    transparent: true,
    opacity: 0,
    depthTest: false,
    toneMapped: false,
  });
  const line = new THREE.Line(geometry, material);
  line.name = 'road-horizontal-alignment-centreline';
  line.userData = {
    backendOnly: true,
    rendered: false,
    alignmentVersion: 1,
    sampleCount: points.length,
    chainageMetres: CIRCUIT_LENGTH,
    debugColor: '#00e5ff',
    source: 'same-samples-as-original-asphalt-road-ribbon',
  };
  mapRoot.add(line);

  return Object.freeze({
    version: 1,
    kind: 'road-horizontal-alignment',
    source: 'same-samples-as-original-asphalt-road-ribbon',
    coordinateSystem: 'world X/Z metres; +Y up',
    roadWidth: CIRCUIT_LAYOUT.roadHalfWidth * 2,
    length: CIRCUIT_LENGTH,
    sampleSpacing: CIRCUIT_LENGTH / points.length,
    closed: true,
    points: Object.freeze(points),
  });
}

/** Load the supplied GLB pieces and assemble the Grand Prix circuit. */
export async function loadCircuitMap(scene, THREE) {
  const { road: roadGltf, rail: railGltf, signal: signalGltf, decals: decalsGltf, gravel: gravelGltf } = await loadCircuitAssetBundle();

  const mapRoot = new THREE.Group();
  mapRoot.name = 'supplied-glb-grand-prix-circuit';
  scene.add(mapRoot);

  addGround(THREE, mapRoot);
  addTrackSurface(THREE, mapRoot, roadGltf, gravelGltf);
  addGuardRails(THREE, mapRoot, railGltf);
  addStartLine(THREE, mapRoot);
  addStartSignals(THREE, mapRoot, signalGltf);
  addTurnArrows(THREE, mapRoot, decalsGltf);
  const roadAlignment = createOriginalRoadAlignment(THREE, mapRoot);
  mapRoot.userData.roadAlignment = roadAlignment;

  // The stony run-off is visual only: it drives exactly like asphalt. Only the guardrail line
  // stops the car (constrainToCircuit reports `blocked` there).
  return {
    root: mapRoot,
    name: CIRCUIT_LAYOUT.name,
    length: CIRCUIT_LENGTH,
    corners: CIRCUIT_CORNERS.map(corner => ({ ...corner })),
    // The HUD consumes the exact same generated centreline used for the road,
    // barriers and driveable corridor; it never carries a separately drawn map.
    centerline: CIRCUIT_CENTERLINE.map(point => ({ x: point.x, z: point.z })),
    roadAlignment,
    roadWidth: CIRCUIT_LAYOUT.roadHalfWidth * 2,
    spawn: { ...CIRCUIT_SPAWN },
    // Published for the HUD maps: turn list and the start/finish line.
    start: { x: CIRCUIT_START.x, z: CIRCUIT_START.z, tx: CIRCUIT_START.tx, tz: CIRCUIT_START.tz },
    constrainPosition(x, z) {
      return constrainToCircuit(x, z);
    },
    dispose() {
      scene.remove(mapRoot);
      const seen = new Set();
      mapRoot.traverse(object => {
        if (!object.isMesh) return;
        if (object.geometry && !seen.has(object.geometry)) {
          seen.add(object.geometry);
          object.geometry.dispose?.();
        }
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (!material || seen.has(material)) continue;
          seen.add(material);
          material.dispose?.();
        }
      });
    },
  };
}
