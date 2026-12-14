import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';
import { loadTrafficSignalAsset } from './track-assets.js';
import { registerTrackComponentCollision } from '../core/track-component-collision.js';
import { createTrackSurfaceMetadata } from '../core/track-surface-metadata.js';
import {
  TRACK_COMPONENT_PRESETS,
  TRAFFIC_LIGHT_TEST_ROWS,
  getTrafficLightTestRows,
  createStartFinishMarkingLayout,
  createModuleMetadata,
  createRoadAlignment,
  frameAtDistance,
  offsetPathPoint,
  resolveModulePlacement,
  runoffRibbonOffsets,
  sampleBoundaryBarrierPlacements,
  sampleTrackPath,
  transformModulePose,
} from '../core/track-component-geometry.js';

// Anisotropic filtering keeps the asphalt/gravel texture sharp at grazing angles far
// down the road. WebGL clamps this to what the GPU supports; the cost is negligible.
const TRACK_TEXTURE_ANISOTROPY = 8;
const TRACK_COMPONENT_ASSET_BASE = new URL('../../assets/track-components/', import.meta.url);
const componentAssetUrl = name => new URL(name, TRACK_COMPONENT_ASSET_BASE).href;
let assetPromise = null;
let startFinishAssetPromise = null;

function firstMesh(root, predicate = () => true) {
  let found = null;
  root.traverse(object => {
    if (!found && object.isMesh && predicate(object)) found = object;
  });
  return found;
}

function configureSurfaceMaterial(source) {
  const material = source.clone();
  material.side = THREE.DoubleSide;
  material.roughness = Math.max(0.78, material.roughness ?? 0.9);
  for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
    const texture = material[key];
    if (!texture) continue;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = TRACK_TEXTURE_ANISOTROPY;
  }
  return material;
}

function prepareModernBarricadeParts(gltfScene, targetHeight = 1.8) {
  gltfScene.updateMatrixWorld(true);
  const sourceParts = [];
  const fullBounds = new THREE.Box3();
  let panelPlaneX = Number.NaN;
  let panelSourceBounds = null;

  gltfScene.traverse(object => {
    if (!object.isMesh) return;
    object.updateWorldMatrix(true, false);
    const geometry = object.geometry.clone();
    geometry.applyMatrix4(object.matrixWorld);
    geometry.computeBoundingBox();
    if (!geometry.boundingBox) {
      geometry.dispose();
      return;
    }

    fullBounds.union(geometry.boundingBox);
    if (object.name === 'Plane_1') {
      // Plane_1 is the actual two-triangle black transparent upright panel.
      // Keep its bounds separately: the larger Plane_0 also contains the
      // projecting yellow/black foot and must never enlarge the solid hitbox.
      panelSourceBounds = geometry.boundingBox.clone();
      panelPlaneX = (geometry.boundingBox.min.x + geometry.boundingBox.max.x) * 0.5;
    }

    const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
    const materials = sourceMaterials.map(source => {
      const material = source.clone();
      material.side = THREE.DoubleSide;
      if (material.map) {
        material.map.anisotropy = TRACK_TEXTURE_ANISOTROPY;
        material.map.needsUpdate = true;
      }
      // The small authored cylinder is part of the support hardware; keep it
      // dark like the frame rather than allowing a default white material.
      if (object.name.startsWith('Cylinder') && material.color) {
        material.color.set(0x191f26);
      }
      return material;
    });

    sourceParts.push({
      name: object.name || `barricade-part-${sourceParts.length + 1}`,
      geometry,
      material: Array.isArray(object.material) ? materials : materials[0],
    });
  });

  if (!sourceParts.length || fullBounds.isEmpty()) {
    throw new Error('The supplied modern barricade GLB contains no usable meshes.');
  }
  if (!Number.isFinite(panelPlaneX)) {
    panelPlaneX = (fullBounds.min.x + fullBounds.max.x) * 0.5;
  }

  const size = fullBounds.getSize(new THREE.Vector3());
  if (!(size.y > 0.01 && size.z > 0.01)) {
    sourceParts.forEach(part => part.geometry.dispose());
    throw new Error('The supplied modern barricade has invalid dimensions.');
  }

  // The source model is larger than a typical trackside unit. Keep its original
  // proportions while setting a realistic 1.8 m installed height.
  const scale = targetHeight / size.y;
  const floorY = fullBounds.min.y;
  const trackwiseCenterZ = (fullBounds.min.z + fullBounds.max.z) * 0.5;
  const panelBounds = panelSourceBounds || fullBounds;
  const panelSize = panelBounds.getSize(new THREE.Vector3());
  const panelBottom = Math.max(0, (panelBounds.min.y - floorY) * scale);
  const panelHeight = panelSize.y * scale;
  const panelWidth = panelSize.z * scale;
  for (const part of sourceParts) {
    part.geometry.scale(scale, scale, scale);
    part.geometry.translate(
      -panelPlaneX * scale,
      -floorY * scale,
      -trackwiseCenterZ * scale,
    );
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }

  return {
    parts: sourceParts,
    // The upright mesh panel spans the model's local Z axis, so Z is the
    // longitudinal axis when barricades are placed along the circuit.
    segmentLength: size.z * scale,
    installedHeight: size.y * scale,
    depth: size.x * scale,
    // Collision follows the upright panel only. The projecting floor foot is
    // deliberately excluded so a car can approach the visible support plate.
    panelCollider: Object.freeze({
      // Plane_1 is coplanar with the mesh. A 4 cm thickness gives the vehicle
      // solver a stable contact plane without widening it into the footplate.
      width: panelWidth,
      height: panelHeight,
      bottom: panelBottom,
      thickness: 0.04,
    }),
  };
}

async function loadStartFinishAssets() {
  if (startFinishAssetPromise) return startFinishAssetPromise;
  startFinishAssetPromise = (async () => {
    const [signalGltf, stripeTexture] = await Promise.all([
      loadTrafficSignalAsset(),
      new THREE.TextureLoader().loadAsync(componentAssetUrl('zebra-crossing-stripes.png')),
    ]);
    stripeTexture.colorSpace = THREE.SRGBColorSpace;
    stripeTexture.wrapS = THREE.ClampToEdgeWrapping;
    stripeTexture.wrapT = THREE.ClampToEdgeWrapping;
    stripeTexture.anisotropy = TRACK_TEXTURE_ANISOTROPY;
    stripeTexture.needsUpdate = true;
    return {
      signalScene: signalGltf.scene,
      zebraMaterial: new THREE.MeshBasicMaterial({
        map: stripeTexture,
        transparent: true,
        alphaTest: 0.045,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -2,
      }),
    };
  })().catch(error => {
    startFinishAssetPromise = null;
    throw error;
  });
  return startFinishAssetPromise;
}

export async function loadTrackComponentAssets() {
  if (assetPromise) return assetPromise;
  assetPromise = (async () => {
    // The generated circuit and the component viewer use only these modular
    // track assets. No fixed-circuit asset bundle is loaded anywhere.
    const loader = new GLTFLoader();
    const [roadGltf, gravelGltf, barricadeGltf] = await Promise.all([
      loader.loadAsync(componentAssetUrl('modular-road-pack.glb')),
      loader.loadAsync(componentAssetUrl('gravel-road.glb')),
      loader.loadAsync(componentAssetUrl('modern-concert-barricade.glb')),
    ]);

    const roadMesh = firstMesh(roadGltf.scene, mesh => mesh.material?.name === 'Road');
    const gravelMesh = firstMesh(gravelGltf.scene, mesh => !!mesh.material);
    if (!roadMesh || !gravelMesh) {
      throw new Error('The supplied asphalt or gravel GLB is missing its surface material.');
    }

    const barricade = prepareModernBarricadeParts(barricadeGltf.scene);
    return {
      roadMaterial: configureSurfaceMaterial(roadMesh.material),
      gravelMaterial: configureSurfaceMaterial(gravelMesh.material),
      barricadeParts: barricade.parts,
      barricadeLength: barricade.segmentLength,
      barricadeHeight: barricade.installedHeight,
      barricadeDepth: barricade.depth,
      barricadePanelCollider: barricade.panelCollider,
    };
  })().catch(error => {
    assetPromise = null;
    throw error;
  });
  return assetPromise;
}

/**
 * Attach an inspectable but non-rendering alignment line to each module.
 * The data and buffer geometry are available in the scene graph/backend, but
 * the material is explicitly invisible and contributes no road pixels.
 */
function addHiddenRoadAlignment(root, alignment, generatedGeometries) {
  const positions = new Float32Array(alignment.points.length * 3);
  alignment.points.forEach((point, index) => {
    const offset = index * 3;
    positions[offset] = point.x;
    positions[offset + 1] = point.y;
    positions[offset + 2] = point.z;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeBoundingSphere();
  generatedGeometries.push(geometry);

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
    alignmentVersion: alignment.version,
    sampleCount: alignment.points.length,
    chainageMetres: alignment.length,
    debugColor: '#00e5ff',
    source: alignment.source,
  };
  // Material.visible=false keeps this helper out of every render pass while
  // leaving the named object and its position buffer inspectable in the scene.
  root.add(line);
  return { line, material };
}

function buildRibbonGeometry(path, fromOffset, toOffset, y, tile, uvMode = 'lateral') {
  const frames = path.frames;
  const rows = frames.length;
  const positions = new Float32Array(rows * 2 * 3);
  const normals = new Float32Array(rows * 2 * 3);
  const uvs = new Float32Array(rows * 2 * 2);
  for (let row = 0; row < rows; row += 1) {
    const frame = frames[row];
    const from = typeof fromOffset === 'function' ? fromOffset(frame) : fromOffset;
    const to = typeof toOffset === 'function' ? toOffset(frame) : toOffset;
    for (let side = 0; side < 2; side += 1) {
      const lateral = side === 0 ? from : to;
      const point = offsetPathPoint(frame, lateral);
      const vertex = (row * 2 + side) * 3;
      positions[vertex] = point.x;
      positions[vertex + 1] = y;
      positions[vertex + 2] = point.z;
      normals[vertex + 1] = 1;
      const uv = (row * 2 + side) * 2;
      uvs[uv] = (uvMode === 'runoff' ? Math.abs(lateral) - path.roadHalfWidth : lateral) / tile;
      uvs[uv + 1] = frame.s / tile;
    }
  }

  const indices = new Uint32Array((rows - 1) * 6);
  for (let row = 0; row < rows - 1; row += 1) {
    const a = row * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.set([a, c, b, b, c, d], row * 6);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

function addRibbon(root, generated, path, name, from, to, y, material, tile, uvMode = 'lateral', surfaceType = null) {
  const geometry = buildRibbonGeometry(path, from, to, y, tile, uvMode);
  generated.push(geometry);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  if (surfaceType) mesh.userData.physicsSurface = createTrackSurfaceMetadata(surfaceType);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  root.add(mesh);
  return mesh;
}

function addTrackSurfaces(root, generated, path) {
  const roadHalf = path.roadHalfWidth;
  addRibbon(
    root,
    generated,
    path,
    'asphalt-road-10m',
    -roadHalf,
    roadHalf,
    0.012,
    assetsCache.roadMaterial,
    8,
    'lateral',
    'dry-asphalt',
  );

  // Exactly two gravel run-off strips meet the asphalt edge and keep the same
  // 6.5 m width through straights and circular arcs.
  for (const side of [-1, 1]) {
    // The helper returns ascending lateral offsets so both gravel ribbons
    // have the same upward-facing winding and consistent texture orientation.
    const [from, to] = runoffRibbonOffsets(path, side);
    addRibbon(
      root,
      generated,
      path,
      `${side < 0 ? 'left' : 'right'}-gravel-runoff-6-5m`,
      from,
      to,
      0.010,
      assetsCache.gravelMaterial,
      3.5,
      'runoff',
      'gravel',
    );
  }
}

// Distances (metres from the camera) for the barricade levels of detail:
//   0 .. NEAR   original geometry
//   NEAR .. MID simplified copy of the same mesh (same UVs/material, so the yellow/black
//               footplate keeps its real texture instead of a stretched box)
//   MID .. FAR  very low-poly copy of the same mesh
//   beyond FAR  hidden (the scene fog is already ~fully opaque there)
export const BARRICADE_LOD_NEAR_M = 140;
export const BARRICADE_LOD_MID_M = 560;
export const BARRICADE_LOD_FAR_M = 1500;

// Triangle budget of each simplified level, as a fraction of the original vertex count.
const BARRICADE_MID_KEEP = 0.22;
const BARRICADE_FAR_KEEP = 0.07;
// Parts that are already tiny (the 2-triangle panel, the small cylinder) are never simplified.
const BARRICADE_MIN_TRIANGLES_TO_SIMPLIFY = 120;

function simplifiedPartGeometry(part, keepRatio, cacheKey) {
  part.lodGeometries = part.lodGeometries || {};
  if (part.lodGeometries[cacheKey]) return part.lodGeometries[cacheKey];
  const source = part.geometry;
  const triangles = (source.index ? source.index.count : source.attributes.position.count) / 3;
  let result = source;
  if (triangles >= BARRICADE_MIN_TRIANGLES_TO_SIMPLIFY) {
    try {
      const vertexCount = source.attributes.position.count;
      const removeCount = vertexCount - Math.max(12, Math.floor(vertexCount * keepRatio));
      const simplified = new SimplifyModifier().modify(source.clone(), removeCount);
      const usable = simplified?.attributes?.position?.count >= 6
        && (!simplified.index || simplified.index.count >= 3);
      if (usable) {
        simplified.computeBoundingBox();
        simplified.computeBoundingSphere();
        result = simplified;
      }
    } catch (error) {
      // Keep the full-detail geometry if simplification fails: never a wrong-looking stand-in.
      result = source;
    }
  }
  part.lodGeometries[cacheKey] = result;
  return result;
}

function addModernBarricades(root, path, collisionShapes) {
  const panelOffset = path.roadHalfWidth + path.runoffWidth + path.guardrailClearance;
  const sampledPlacements = sampleBoundaryBarrierPlacements(
    path,
    panelOffset,
    assetsCache.barricadeLength,
    0.015,
  );
  const up = new THREE.Vector3(0, 1, 0);
  const placements = sampledPlacements.map(placement => ({
    ...placement,
    position: new THREE.Vector3(placement.x, 0, placement.z),
    rotation: new THREE.Quaternion().setFromAxisAngle(up, placement.heading),
  }));

  // Visual barricade parts are instanced unchanged. Collision is a separate
  // thin volume around only the upright black mesh/frame panel, not the
  // striped footplate or the rest of the full GLB bounding box.
  for (let index = 0; index < placements.length; index += 1) {
    const placement = placements[index];
    const panel = assetsCache.barricadePanelCollider;
    const centerY = panel.bottom + panel.height * 0.5;
    collisionShapes.push(Object.freeze({
      id: `barricade-panel-${placement.side < 0 ? 'left' : 'right'}-${index}`,
      kind: 'barricade-panel',
      source: 'modern-concert-barricade/vertical-panel-only',
      center: Object.freeze({ x: placement.position.x, y: centerY, z: placement.position.z }),
      halfExtents: Object.freeze({ x: panel.thickness * 0.5, y: panel.height * 0.5, z: panel.width * 0.5 }),
      yaw: placement.heading,
      minY: panel.bottom,
      maxY: panel.bottom + panel.height,
    }));
  }

  // Rendering: each circuit has thousands of ~1,100-triangle barricades. One InstancedMesh
  // per path can never be frustum-culled (its bounds cover the whole track), so the GPU drew
  // millions of triangles per frame. Placements are therefore split into short consecutive
  // chunks (they are generated in order along each side), and every chunk is a THREE.LOD:
  //   near  -> original geometry, untouched look
  //   mid   -> simplified copy of the real mesh (same UVs and material)
  //   far   -> very low-poly copy of the real mesh, then hidden inside the fog
  // Each chunk is also culled individually by the camera frustum.
  const BARRICADE_CHUNK_SIZE = 32;
  const BARRICADE_NEAR_M = BARRICADE_LOD_NEAR_M;
  const BARRICADE_MID_M = BARRICADE_LOD_MID_M;
  const BARRICADE_FAR_M = BARRICADE_LOD_FAR_M;
  const unitScale = new THREE.Vector3(1, 1, 1);
  const matrix = new THREE.Matrix4();
  const centre = new THREE.Vector3();
  // `start` advances to `chunkEnd` (not by a fixed step) so a chunk that is cut short at the
  // boundary between the two road sides never leaves placements without a visual.
  for (let start = 0, nextStart = 0; start < placements.length; start = nextStart) {
    const end = Math.min(placements.length, start + BARRICADE_CHUNK_SIZE);
    // Never mix the two sides of the road (or two paths) in one chunk.
    let chunkEnd = start + 1;
    while (chunkEnd < end && placements[chunkEnd].side === placements[start].side) chunkEnd += 1;
    nextStart = chunkEnd;
    centre.set(0, 0, 0);
    for (let index = start; index < chunkEnd; index += 1) centre.add(placements[index].position);
    centre.multiplyScalar(1 / (chunkEnd - start));
    const lod = new THREE.LOD();
    lod.name = 'modern-barricade-chunk';
    lod.position.copy(centre);
    lod.updateMatrix();
    lod.matrixAutoUpdate = false;
    const near = new THREE.Group();
    const mid = new THREE.Group();
    const far = new THREE.Group();
    const count = chunkEnd - start;
    for (const part of assetsCache.barricadeParts) {
      const levels = [
        [near, part.geometry, 'modern-barricades-'],
        [mid, simplifiedPartGeometry(part, BARRICADE_MID_KEEP, 'mid'), 'modern-barricades-lod-mid-'],
        [far, simplifiedPartGeometry(part, BARRICADE_FAR_KEEP, 'far'), 'modern-barricades-lod-far-'],
      ];
      for (const [group, geometry, prefix] of levels) {
        const mesh = new THREE.InstancedMesh(geometry, part.material, count);
        mesh.name = `${prefix}${part.name}`;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        for (let index = start; index < chunkEnd; index += 1) {
          const placement = placements[index];
          // Instance transforms are relative to the chunk centre (the LOD node carries the offset).
          matrix.compose(
            new THREE.Vector3(placement.position.x - centre.x, 0, placement.position.z - centre.z),
            placement.rotation,
            unitScale,
          );
          mesh.setMatrixAt(index - start, matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        mesh.computeBoundingBox();
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
    }
    lod.addLevel(near, 0);
    lod.addLevel(mid, BARRICADE_NEAR_M);
    lod.addLevel(far, BARRICADE_MID_M);
    lod.addLevel(new THREE.Group(), BARRICADE_FAR_M);
    root.add(lod);
  }
}

function buildZebraCrossingGeometry(path, centerDistance, depth) {
  const startFrame = frameAtDistance(path, centerDistance - depth / 2);
  const endFrame = frameAtDistance(path, centerDistance + depth / 2);
  const leftStart = offsetPathPoint(startFrame, -path.roadHalfWidth);
  const rightStart = offsetPathPoint(startFrame, path.roadHalfWidth);
  const leftEnd = offsetPathPoint(endFrame, -path.roadHalfWidth);
  const rightEnd = offsetPathPoint(endFrame, path.roadHalfWidth);
  const y = 0.032;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    leftStart.x, y, leftStart.z,
    rightStart.x, y, rightStart.z,
    leftEnd.x, y, leftEnd.z,
    rightEnd.x, y, rightEnd.z,
  ], 3));
  // The supplied decal texture has vertical bars. Map its U axis along the
  // road direction so each bar runs across the full 10 m road width.
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([
    0, 0,
    0, 1,
    1, 0,
    1, 1,
  ], 2));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function addZebraCrossings(root, generated, path, layout, material) {
  const crossings = layout.crossings || [
    { name: 'start', distance: layout.startDistance },
    { name: 'finish', distance: layout.finishDistance },
  ].filter(item => Number.isFinite(item.distance));
  for (const { name, distance } of crossings) {
    const geometry = buildZebraCrossingGeometry(path, distance, layout.crossingDepth);
    generated.push(geometry);
    const crossing = new THREE.Mesh(geometry, material);
    crossing.name = `${name}-finish-zebra-crossing`;
    // Painted start/finish stripes remain asphalt for tyre grip; visual
    // material identity is never used to infer a physical surface.
    crossing.userData.physicsSurface = createTrackSurfaceMetadata('dry-asphalt', { source: 'painted-asphalt-marking' });
    crossing.renderOrder = 4;
    crossing.receiveShadow = false;
    crossing.castShadow = false;
    root.add(crossing);
  }
}

function isEmissiveSignalMaterial(material) {
  return Boolean(material?.emissive && (
    material.emissive.r > 0.01 || material.emissive.g > 0.01 || material.emissive.b > 0.01
  ));
}

function getSignalMeshBounds(object) {
  object.updateWorldMatrix(true, false);
  return new THREE.Box3().setFromObject(object);
}

function smoothstep01(edge0, edge1, value) {
  const t = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Radial alpha texture used for a restrained optical halo outside each lens. */
function createTrafficLampGlowTexture() {
  const size = 96;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x + 0.5) / size * 2 - 1;
      const dy = (y + 0.5) / size * 2 - 1;
      const radius = Math.sqrt(dx * dx + dy * dy);
      // Keep the centre clear (the lens itself stays crisp) and put the glow
      // around the outside edge, like light scattering from a real lens.
      const ringIn = smoothstep01(0.45, 0.62, radius);
      const ringOut = 1 - smoothstep01(0.76, 1.0, radius);
      const alpha = Math.round(255 * ringIn * ringOut * 0.56);
      const index = (y * size + x) * 4;
      data[index] = 255;
      data[index + 1] = 255;
      data[index + 2] = 255;
      data[index + 3] = alpha;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function createTrafficLampMaterials() {
  const glowTexture = createTrafficLampGlowTexture();
  const face = {};
  const glow = {};
  for (const lamp of TRAFFIC_LIGHT_TEST_ROWS) {
    face[lamp.color] = new THREE.MeshStandardMaterial({
      color: lamp.darkHex,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.2,
      metalness: 0,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    glow[lamp.color] = new THREE.MeshBasicMaterial({
      color: lamp.hex,
      map: glowTexture,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
  }
  return { face, glow, glowTexture };
}

/**
 * The supplied GLB has three vertical lamp housings per cantilever, but only
 * the top red lens is authored as an emissive surface. Build matching lens
 * faces over the existing three circular recesses so all three colours can
 * be tested. The centres and front plane are measured from the actual GLB
 * mesh bounds; no guessed world-space placement is used.
 */
function addTrafficLampTestFaces(signal, lampMaterials, generatedLampGeometries, generatedSignalMaterials) {
  signal.updateMatrixWorld(true);
  const emissiveMeshes = [];
  const housingMeshes = [];

  signal.traverse(object => {
    if (!object.isMesh) return;
    const bounds = getSignalMeshBounds(object);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const materials = Array.isArray(object.material) ? object.material : [object.material];

    if (materials.some(isEmissiveSignalMaterial)) {
      // Clone only the signal's emissive lens materials. The full-circuit GLB
      // cache remains untouched when the viewer changes its test state.
      object.material = Array.isArray(object.material)
        ? object.material.map(material => {
          const clone = material.clone();
          generatedSignalMaterials.push(clone);
          if (isEmissiveSignalMaterial(clone)) {
            clone.color.set(0x171b20);
            clone.emissive.set(0x000000);
            clone.emissiveIntensity = 0;
          }
          return clone;
        })
        : object.material.clone();
      if (!Array.isArray(object.material)) generatedSignalMaterials.push(object.material);
      if (!Array.isArray(object.material) && isEmissiveSignalMaterial(object.material)) {
        object.material.color.set(0x171b20);
        object.material.emissive.set(0x000000);
        object.material.emissiveIntensity = 0;
      }
      emissiveMeshes.push({ object, bounds, center, size });
    }

    // The three authored housings are tall, narrow rectangular assemblies.
    // Their dimensions distinguish them from the cantilever and support pole.
    if (size.y > 0.45 && size.y < 0.72 && size.x > 0.17 && size.x < 0.29 && size.z > 0.25 && size.z < 0.40) {
      housingMeshes.push({ object, bounds, center, size });
    }
  });

  if (housingMeshes.length < 3 || emissiveMeshes.length < 3) {
    throw new Error(`Could not identify all three lamp housings in the supplied signal GLB (found ${housingMeshes.length} housings and ${emissiveMeshes.length} emissive lens meshes).`);
  }

  // The two emissive meshes per housing overlap at the top red lens. Cluster
  // them by their measured X centre, then use that measured lens to obtain the
  // actual face plane and lens diameter for all three rows.
  const lensClusters = [];
  for (const mesh of emissiveMeshes) {
    let cluster = lensClusters.find(item => Math.abs(item.center.x - mesh.center.x) < 0.035 && Math.abs(item.center.y - mesh.center.y) < 0.035);
    if (!cluster) {
      cluster = { meshes: [], count: 0, center: new THREE.Vector3(), minZ: mesh.bounds.min.z, diameter: 0 };
      lensClusters.push(cluster);
    }
    cluster.meshes.push(mesh);
    cluster.center.multiplyScalar(cluster.count).add(mesh.center).multiplyScalar(1 / (cluster.count + 1));
    cluster.count += 1;
    cluster.minZ = Math.min(cluster.minZ, mesh.bounds.min.z);
    cluster.diameter = Math.max(cluster.diameter, Math.min(mesh.size.x, mesh.size.y));
  }

  if (lensClusters.length !== 3) {
    throw new Error(`Expected three signal-head lens positions but found ${lensClusters.length}.`);
  }

  const matchedHeads = housingMeshes.map(housing => {
    const lens = lensClusters.reduce((closest, candidate) => {
      const distance = Math.abs(candidate.center.x - housing.center.x) + Math.abs(candidate.center.y - (housing.center.y + housing.size.y * 0.337));
      return !closest || distance < closest.distance ? { candidate, distance } : closest;
    }, null);
    if (!lens || lens.distance > 0.16) throw new Error('A traffic-light housing could not be matched to its original lens position.');
    return { housing, lens: lens.candidate };
  });

  const lampMeshes = [];
  for (const { housing, lens } of matchedHeads) {
    const topY = lens.center.y;
    const rowSpacing = housing.size.y * 0.337;
    const radius = Math.min(lens.diameter * 0.46, housing.size.x * 0.37);
    const localRadius = radius / Math.max(0.001, Math.abs(signal.scale.x));
    const geometry = new THREE.CircleGeometry(localRadius, 40);
    generatedLampGeometries.push(geometry);
    for (const lamp of TRAFFIC_LIGHT_TEST_ROWS) {
      const worldPosition = new THREE.Vector3(
        housing.center.x,
        topY - lamp.row * rowSpacing,
        lens.minZ - 0.006,
      );
      const localPosition = signal.worldToLocal(worldPosition.clone());

      const mesh = new THREE.Mesh(geometry, lampMaterials.face[lamp.color]);
      mesh.name = `traffic-light-${lamp.color}-lamp-face`;
      mesh.position.copy(localPosition);
      mesh.rotation.y = Math.PI;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 6;
      mesh.userData.trafficLampColor = lamp.color;
      mesh.userData.trafficLampPosition = lamp.position;
      signal.add(mesh);
      lampMeshes.push(mesh);

      // A larger ring sits just in front of the lens. Its centre is clear, so
      // the saturated lens remains crisp while a soft halo is visible outside.
      const halo = new THREE.Mesh(geometry, lampMaterials.glow[lamp.color]);
      halo.name = `traffic-light-${lamp.color}-optical-glow`;
      halo.position.copy(localPosition);
      halo.position.z -= 0.012;
      halo.rotation.y = Math.PI;
      halo.scale.setScalar(1.85);
      halo.castShadow = false;
      halo.receiveShadow = false;
      halo.renderOrder = 7;
      halo.userData.trafficLampColor = lamp.color;
      signal.add(halo);
    }
  }

  signal.updateMatrixWorld(true);
  return lampMeshes;
}

function createTrafficLightController(materials) {
  let state = 'off';
  const setState = nextState => {
    const rows = getTrafficLightTestRows(nextState);
    for (const row of rows) {
      const face = materials.face[row.color];
      const glow = materials.glow[row.color];
      // Keep the diffuse lens saturated instead of turning it white. The
      // stronger same-hue emission makes the active disc read as a lit LED.
      face.color.set(row.active ? row.hex : row.darkHex);
      face.emissive.set(row.active ? row.hex : 0x000000);
      face.emissiveIntensity = row.active ? 4.2 : 0;
      face.needsUpdate = true;
      glow.color.set(row.hex);
      glow.opacity = row.active ? 0.82 : 0;
      glow.needsUpdate = true;
    }
    state = nextState;
    return state;
  };
  setState('off');
  return { setState, getState: () => state };
}

/**
 * Convert actual signal-mesh bounds into compact collision boxes. The support
 * poles reach the ground; the beam and lamp housings remain high overhead and
 * are only solid to a vehicle whose body height reaches their real Y range.
 */
function collectTrafficSignalCollisionShapes(signal, collisionShapes) {
  signal.updateWorldMatrix(true, true);
  signal.traverse(object => {
    if (!object.isMesh) return;
    const bounds = new THREE.Box3().setFromObject(object);
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    let kind = null;

    // Tall narrow pieces at the support edge (including the short mast above
    // the crossbar) are distinct actual GLB meshes, not guessed cylinders.
    if (size.y > 3.0 && size.x < 0.24 && size.z < 0.20 && bounds.min.y < 0.16) {
      kind = 'traffic-light-support-pole';
    } else if (size.y > 1.15 && size.y < 2.0 && size.x < 0.20 && size.z < 0.20 && Math.abs(center.x) > 3.7) {
      kind = 'traffic-light-pole-extension';
    } else if (size.x > 4.8 && size.x < 5.8 && size.y < 0.16 && size.z < 0.16) {
      kind = 'traffic-light-overhead-crossbar';
    } else if (size.x > 0.20 && size.x < 0.28 && size.y > 0.50 && size.y < 0.70 && size.z > 0.30 && size.z < 0.40) {
      kind = 'traffic-light-head';
    }
    if (!kind) return;

    // Only a 1 cm tolerance is added around the measured GLB bounds. This is
    // deliberately far smaller than a conservative whole-gantry box.
    const pad = 0.01;
    const halfExtents = Object.freeze({
      x: size.x * 0.5 + pad,
      y: size.y * 0.5 + pad,
      z: size.z * 0.5 + pad,
    });
    collisionShapes.push(Object.freeze({
      id: `${signal.name}-${object.name || kind}`,
      kind,
      source: `traffic-signal.glb/${object.name || kind}`,
      center: Object.freeze({ x: center.x, y: center.y, z: center.z }),
      halfExtents,
      yaw: 0,
      minY: bounds.min.y - pad,
      maxY: bounds.max.y + pad,
    }));
  });
}

function addStartFinishTrafficLights(root, signalScene, path, startDistance, collisionShapes) {
  const scale = 0.76;
  const poleOffset = path.roadHalfWidth + 0.55;
  const installed = [];
  const lampGeometries = [];
  const lampMaterials = createTrafficLampMaterials();
  const signalMaterials = [];
  const lampMeshes = [];

  // The supplied signal asset is a single cantilever. Two mirrored copies
  // place their support poles just outside each road edge and meet near the
  // centreline, producing one continuous start-light gantry over the road.
  for (const side of [-1, 1]) {
    const signal = signalScene.clone(true);
    signal.name = `${side < 0 ? 'left' : 'right'}-start-traffic-signal-gantry`;
    signal.scale.set(side < 0 ? scale : -scale, scale, scale);
    signal.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(signal);
    if (bounds.isEmpty()) throw new Error('The supplied traffic-signal GLB contains no visible geometry.');
    const supportEdgeX = side < 0 ? bounds.min.x : bounds.max.x;
    const boundsCenterZ = (bounds.min.z + bounds.max.z) * 0.5;
    signal.position.set(
      side * poleOffset - supportEdgeX,
      -bounds.min.y,
      startDistance - boundsCenterZ,
    );
    signal.updateMatrixWorld(true);
    collectTrafficSignalCollisionShapes(signal, collisionShapes);
    signal.traverse(object => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
    });
    lampMeshes.push(...addTrafficLampTestFaces(signal, lampMaterials, lampGeometries, signalMaterials));
    root.add(signal);
    installed.push(signal);
  }

  const controller = createTrafficLightController(lampMaterials);
  return {
    gantries: installed,
    lampCount: lampMeshes.length,
    setState: controller.setState,
    getState: controller.getState,
    dispose() {
      lampGeometries.forEach(geometry => geometry.dispose());
      Object.values(lampMaterials.face).forEach(material => material.dispose());
      Object.values(lampMaterials.glow).forEach(material => material.dispose());
      lampMaterials.glowTexture.dispose();
      signalMaterials.forEach(material => material.dispose());
    },
  };
}

async function addStartFinishElements(root, generated, path, collisionShapes, lapStartFinish = false) {
  const assets = await loadStartFinishAssets();
  const layout = createStartFinishMarkingLayout(path.totalLength, { lapStartFinish });
  addZebraCrossings(root, generated, path, layout, assets.zebraMaterial);
  const trafficLights = addStartFinishTrafficLights(root, assets.signalScene, path, layout.signalDistance ?? layout.startDistance, collisionShapes);
  root.userData.startFinish = Object.freeze({
    startLineDistance: layout.startDistance,
    finishLineDistance: layout.finishDistance,
    crossingDepth: layout.crossingDepth,
    trafficSignalGantries: trafficLights.gantries.length,
    controllableTrafficLamps: trafficLights.lampCount,
  });
  return trafficLights;
}

function createCollisionDebugGroup(collisionShapes, generatedGeometries) {
  const group = new THREE.Group();
  group.name = 'track-component-collision-hitboxes';
  group.visible = false;
  if (!collisionShapes.length) return { group, materials: [] };

  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const fillMaterial = new THREE.MeshBasicMaterial({
    color: 0xff243c,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const fills = new THREE.InstancedMesh(boxGeometry, fillMaterial, collisionShapes.length);
  fills.name = 'collision-hitbox-red-volumes';
  fills.renderOrder = 90;
  fills.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  for (let index = 0; index < collisionShapes.length; index += 1) {
    const shape = collisionShapes[index];
    position.set(shape.center.x, shape.center.y, shape.center.z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), shape.yaw || 0);
    scale.set(shape.halfExtents.x * 2, shape.halfExtents.y * 2, shape.halfExtents.z * 2);
    matrix.compose(position, quaternion, scale);
    fills.setMatrixAt(index, matrix);
  }
  fills.instanceMatrix.needsUpdate = true;
  fills.computeBoundingBox();
  fills.computeBoundingSphere();
  group.add(fills);

  // A single merged line object outlines every box, keeping the red debug view
  // readable without creating one draw call per barrier segment.
  const edgePairs = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const edgePositions = new Float32Array(collisionShapes.length * edgePairs.length * 2 * 3);
  let cursor = 0;
  for (const shape of collisionShapes) {
    const hx = shape.halfExtents.x;
    const hy = shape.halfExtents.y;
    const hz = shape.halfExtents.z;
    const c = Math.cos(shape.yaw || 0);
    const sn = Math.sin(shape.yaw || 0);
    const corners = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz],
      [-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz], [-hx, hy, hz],
    ].map(([x, y, z]) => [
      shape.center.x + c * x + sn * z,
      shape.center.y + y,
      shape.center.z - sn * x + c * z,
    ]);
    for (const [a, b] of edgePairs) {
      for (const cornerIndex of [a, b]) {
        const point = corners[cornerIndex];
        edgePositions[cursor++] = point[0];
        edgePositions[cursor++] = point[1];
        edgePositions[cursor++] = point[2];
      }
    }
  }
  const edgeGeometry = new THREE.BufferGeometry();
  edgeGeometry.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
  edgeGeometry.computeBoundingSphere();
  const edgeMaterial = new THREE.LineBasicMaterial({
    color: 0xff1e38,
    transparent: true,
    opacity: 0.98,
    depthTest: false,
    toneMapped: false,
  });
  const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
  edges.name = 'collision-hitbox-red-outlines';
  edges.renderOrder = 91;
  group.add(edges);
  generatedGeometries.push(boxGeometry, edgeGeometry);
  return { group, materials: [fillMaterial, edgeMaterial] };
}

function getWorldCollisionShapes(root, collisionShapes) {
  root.updateWorldMatrix(true, false);
  const elements = root.matrixWorld.elements;
  const scaleX = Math.hypot(elements[0], elements[1], elements[2]) || 1;
  const scaleY = Math.hypot(elements[4], elements[5], elements[6]) || 1;
  const scaleZ = Math.hypot(elements[8], elements[9], elements[10]) || 1;
  const rootYaw = Math.atan2(elements[8], elements[10]);
  return collisionShapes.map(shape => {
    const center = new THREE.Vector3(shape.center.x, shape.center.y, shape.center.z).applyMatrix4(root.matrixWorld);
    const halfExtents = {
      x: shape.halfExtents.x * scaleX,
      y: shape.halfExtents.y * scaleY,
      z: shape.halfExtents.z * scaleZ,
    };
    return {
      ...shape,
      center: { x: center.x, y: center.y, z: center.z },
      halfExtents,
      yaw: rootYaw + (shape.yaw || 0),
      minY: center.y - halfExtents.y,
      maxY: center.y + halfExtents.y,
    };
  });
}

let assetsCache = null;

/** Build a component from asphalt, gravel run-off, modern barricades and optional start lights. */
export async function createTrackComponent(spec, options = {}) {
  assetsCache ||= await loadTrackComponentAssets();
  const normalized = spec.type === 'start-finish'
    ? { ...spec, type: 'start-finish', length: spec.length || TRACK_COMPONENT_PRESETS.startFinishLength }
    : spec.type === 'curve'
      ? { ...spec, type: 'curve' }
      : { ...spec, type: 'straight', length: spec.length || TRACK_COMPONENT_PRESETS.straightLength };
  const path = sampleTrackPath({ ...normalized, spacing: 1.15 });
  const metadata = createModuleMetadata(path);
  const roadAlignment = createRoadAlignment(path, { roadY: 0.035 });
  const root = new THREE.Group();
  root.name = metadata.id;
  root.userData.trackComponent = metadata;
  root.userData.roadAlignment = roadAlignment;
  root.userData.componentElements = ['asphalt-road', 'gravel-runoff', 'modern-concert-barricade'];
  root.userData.physicsSurfaceCatalog = ['dry-asphalt', 'gravel', 'kerb', 'puddle'];
  const generatedGeometries = [];
  const alignmentHelper = addHiddenRoadAlignment(root, roadAlignment, generatedGeometries);
  const collisionShapes = [];
  let trafficLights = null;
  let collisionDebugMaterials = [];
  let collisionDebugGroup = null;
  let unregisterCollision = null;

  addTrackSurfaces(root, generatedGeometries, path);
  addModernBarricades(root, path, collisionShapes);
  if (path.type === 'start-finish') {
    trafficLights = await addStartFinishElements(root, generatedGeometries, path, collisionShapes, normalized.lapStartFinish === true);
    root.userData.componentElements.push('start-and-finish-zebra-crossings', 'paired-traffic-signal-gantry', 'red-yellow-green-test-lamps');
  }

  const collisionDebug = createCollisionDebugGroup(collisionShapes, generatedGeometries);
  collisionDebugGroup = collisionDebug.group;
  collisionDebugMaterials = collisionDebug.materials;
  root.add(collisionDebugGroup);
  root.userData.trackCollision = Object.freeze({
    version: 1,
    shapeCount: collisionShapes.length,
    shapes: collisionShapes,
    barricadePanelOnly: true,
    debugColor: '#ff243c',
  });

  let cachedWorldCollisionShapes = null;
  let cachedWorldMatrix = null;
  const getWorldColliders = () => {
    root.updateWorldMatrix(true, false);
    const matrixValues = Array.from(root.matrixWorld.elements);
    if (cachedWorldCollisionShapes && cachedWorldMatrix && matrixValues.every((value, index) => value === cachedWorldMatrix[index])) {
      return cachedWorldCollisionShapes;
    }
    cachedWorldMatrix = matrixValues;
    cachedWorldCollisionShapes = getWorldCollisionShapes(root, collisionShapes);
    return cachedWorldCollisionShapes;
  };

  const component = {
    root,
    metadata,
    path,
    roadAlignment,
    collisionShapes,
    setTrafficLightState: trafficLights?.setState || null,
    getTrafficLightState: trafficLights?.getState || null,
    setHitboxVisibility(visible) {
      collisionDebugGroup.visible = Boolean(visible);
      return collisionDebugGroup.visible;
    },
    getWorldColliders() {
      return getWorldColliders();
    },
    registerForDriving() {
      if (!unregisterCollision) unregisterCollision = registerTrackComponentCollision(component);
      return component;
    },
    unregisterFromDriving() {
      if (unregisterCollision) unregisterCollision();
      unregisterCollision = null;
    },
    dispose() {
      component.unregisterFromDriving();
      root.traverse(object => {
        if (object.isInstancedMesh) object.dispose?.();
      });
      trafficLights?.dispose();
      collisionDebugMaterials.forEach(material => material.dispose());
      collisionDebugMaterials = [];
      alignmentHelper.material.dispose();
      for (const geometry of generatedGeometries) geometry.dispose();
      generatedGeometries.length = 0;
    },
  };

  if (options.registerForDriving === true) component.registerForDriving();
  return component;
}

/** Place a newly built module so its entry exactly matches the preceding exit. */
export function attachTrackComponentAfter(previousWorldExit, nextComponent) {
  if (!nextComponent?.root || !nextComponent?.metadata?.entry) {
    throw new TypeError('A built track component with entry metadata is required.');
  }
  const placement = resolveModulePlacement(previousWorldExit, nextComponent.metadata.entry);
  nextComponent.root.position.set(placement.x, 0, placement.z);
  nextComponent.root.rotation.y = placement.rotationY;
  return Object.freeze({
    placement,
    worldExit: transformModulePose(nextComponent.metadata.exit, placement),
  });
}

export { TRACK_COMPONENT_PRESETS, resolveModulePlacement, transformModulePose };
