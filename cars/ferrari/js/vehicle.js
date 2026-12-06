// LaFerrari wheel assembly setup: independent steering and rotation pivots.
import * as THREE from "three";
function prepareWheelRig(root, status) {
  const specs = [
    {
      index: 1,
      front: true
    },
    {
      index: 2,
      front: true
    },
    {
      index: 3,
      front: false
    },
    {
      index: 4,
      front: false
    }
  ];
  const wheelRig = [];
  root.updateMatrixWorld(true);
  const objects = [];
  root.traverse((object) => objects.push(object));
  const normalise = (value) => String(value || "").trim().toLowerCase().replace(/[._-]+/g, " ").replace(/\s+/g, " ");
  const rootWorld = root.matrixWorld.clone();
  const rootWorldInverse = rootWorld.clone().invert();
  const rootPosition = new THREE.Vector3();
  const rootQuaternion = new THREE.Quaternion();
  const rootScale = new THREE.Vector3();
  rootWorld.decompose(rootPosition, rootQuaternion, rootScale);
  const inverseRootQuaternion = rootQuaternion.clone().invert();
  for (const spec of specs) {
    const exactName = `tire ${spec.index}`.trim();
    let wheelGroup = objects.find((object) => normalise(object.name) === exactName);
    if (!wheelGroup) {
      const childMesh = objects.find(
        (object) => {
          const name = normalise(object.name);
          return name.startsWith(`${exactName}
 `) && object.parent;
        }
      );
      if (childMesh && childMesh.parent) wheelGroup = childMesh.parent;
    }
    if (!wheelGroup) {
      wheelGroup = objects.find(
        (object) => {
          const name = normalise(object.name);
          return name === exactName || name.startsWith(`${exactName}
 `);
        }
      );
    }
    if (!wheelGroup || !wheelGroup.parent) {
      console.warn(`Wheel assembly ${exactName}
 was not found. Model nodes:`, objects.map((o) => o.name).filter(Boolean));
      continue;
    }
    let brakeRotor = null;
    wheelGroup.traverse(
      (object) => {
        if (!brakeRotor && object.isMesh && normalise(object.name).includes("disc")) {
          brakeRotor = object;
        }
      }
    );
    wheelGroup.updateWorldMatrix(true, true);
    const originalWorldMatrix = wheelGroup.matrixWorld.clone();
    const originalLocalToRoot = rootWorldInverse.clone().multiply(originalWorldMatrix);
    const bounds = new THREE.Box3().setFromObject(wheelGroup);
    const centreWorld = bounds.getCenter(new THREE.Vector3());
    const centreInRoot = centreWorld.clone().applyMatrix4(rootWorldInverse);
    const worldPosition = new THREE.Vector3();
    const worldQuaternion = new THREE.Quaternion();
    const worldScale = new THREE.Vector3();
    originalWorldMatrix.decompose(worldPosition, worldQuaternion, worldScale);
    const pivotQuaternionInRoot = inverseRootQuaternion.clone().multiply(worldQuaternion).normalize();
    const mount = new THREE.Group();
    mount.name = `${exactName}
_mount`;
    mount.position.copy(centreInRoot);
    mount.quaternion.copy(pivotQuaternionInRoot);
    mount.scale.set(1, 1, 1);
    const steerPivot = new THREE.Group();
    steerPivot.name = `${exactName}
_steerPivot`;
    const spinPivot = new THREE.Group();
    spinPivot.name = `${exactName}
_spinPivot`;
    const rotorPivot = new THREE.Group();
    rotorPivot.name = `${exactName}
_brakeRotorPivot`;
    const mountLocalMatrix = new THREE.Matrix4().compose(
      mount.position,
      mount.quaternion,
      mount.scale
    );
    const inverseMountLocal = mountLocalMatrix.clone().invert();
    const wheelLocalMatrix = inverseMountLocal.multiply(originalLocalToRoot);
    const oldParent = wheelGroup.parent;
    oldParent.remove(wheelGroup);
    root.add(mount);
    mount.add(steerPivot);
    steerPivot.add(spinPivot);
    steerPivot.add(rotorPivot);
    spinPivot.add(wheelGroup);
    wheelGroup.matrixAutoUpdate = false;
    wheelGroup.matrix.copy(wheelLocalMatrix);
    wheelGroup.matrixWorldNeedsUpdate = true;
    if (brakeRotor) {
      root.updateMatrixWorld(true);
      rotorPivot.attach(brakeRotor);
      root.updateMatrixWorld(true);
    } else {
      console.warn(`Brake rotor mesh for ${exactName}
 was not found.`);
    }
    wheelRig.push(
      {
        name: exactName,
        front: spec.front,
        mount,
        steerPivot,
        spinPivot,
        rotorPivot,
        brakeRotor
      }
    );
  }
  root.updateMatrixWorld(true);
  const caliperNodes = objects.filter((o) => !o.isMesh && /^brake/i.test(o.name || "") && o.parent);
  for (const caliper of caliperNodes) {
    const c = new THREE.Box3().setFromObject(caliper).getCenter(new THREE.Vector3());
    let best = null, bestDist = Infinity;
    for (const wheel of wheelRig) {
      const p = wheel.mount.getWorldPosition(new THREE.Vector3());
      const dist = p.distanceTo(c);
      if (dist < bestDist) {
        bestDist = dist;
        best = wheel;
      }
    }
    if (!best) continue;
    (best.front ? best.steerPivot : best.mount).attach(caliper);
    best.caliper = caliper;
  }
  root.updateMatrixWorld(true);
  const rotorCount = wheelRig.filter((wheel) => wheel.brakeRotor).length;
  status.textContent = wheelRig.length === 4 && rotorCount === 4 ? "4/4 wheels + rotors + calipers · 6-speed H-pattern / 7-speed DCT option" : `${wheelRig.length}
/4 wheels · ${rotorCount}
/4 brake rotors connected`;
  console.info("LaFerrari wheel assemblies connected:", wheelRig.map((wheel) => wheel.name));
  return wheelRig;
}
export {
  prepareWheelRig
};
