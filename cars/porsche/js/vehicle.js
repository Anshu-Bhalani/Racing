// Porsche 992 wheel assembly setup using the original GLB node hierarchy.
import * as THREE from "three";
function prepareWheelRig(root, status) {
  const specs = [
    {
      suffix: "LF",
      front: true
    },
    {
      suffix: "RF",
      front: true
    },
    {
      suffix: "LR",
      front: false
    },
    {
      suffix: "RR",
      front: false
    }
  ];
  const wheelRig = [];
  root.updateMatrixWorld(true);
  const rootInverse = root.matrixWorld.clone().invert();
  const records = [];
  const capture = (object) => {
    if (!object) return null;
    object.updateWorldMatrix(true, true);
    return object.matrixWorld.clone();
  };
  for (const spec of specs) {
    const wheelGroup = root.getObjectByName(`WHEEL_${spec.suffix}`.trim());
    const discGroup = root.getObjectByName(`DISC_${spec.suffix}`.trim());
    const caliperGroup = root.getObjectByName(`SUSP_${spec.suffix}`.trim());
    if (!wheelGroup) {
      console.warn(`Porsche wheel node WHEEL_${spec.suffix}
 was not found.`);
      continue;
    }
    wheelGroup.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(wheelGroup);
    if (bounds.isEmpty()) {
      console.warn(`Porsche wheel WHEEL_${spec.suffix}
 has no measurable geometry.`);
      continue;
    }
    const centreWorld = bounds.getCenter(new THREE.Vector3());
    const centreInRoot = centreWorld.clone().applyMatrix4(rootInverse);
    records.push(
      {
        ...spec,
        wheelGroup,
        discGroup,
        caliperGroup,
        wheelWorld: capture(wheelGroup),
        discWorld: capture(discGroup),
        caliperWorld: capture(caliperGroup),
        centreInRoot
      }
    );
  }
  const preserveWorldParenting = (object, parent, originalWorld) => {
    if (!object || !originalWorld) return false;
    root.updateMatrixWorld(true);
    parent.updateWorldMatrix(true, false);
    const localMatrix = parent.matrixWorld.clone().invert().multiply(originalWorld);
    if (object.parent) object.parent.remove(object);
    parent.add(object);
    object.matrixAutoUpdate = false;
    object.matrix.copy(localMatrix);
    object.matrixWorldNeedsUpdate = true;
    root.updateMatrixWorld(true);
    return object.parent === parent;
  };
  for (const record of records) {
    const mount = new THREE.Group();
    mount.name = `Porsche_WHEEL_${record.suffix}
_mount`;
    mount.position.copy(record.centreInRoot);
    root.add(mount);
    const steerPivot = new THREE.Group();
    steerPivot.name = `Porsche_WHEEL_${record.suffix}
_steerPivot`;
    mount.add(steerPivot);
    const spinPivot = new THREE.Group();
    spinPivot.name = `Porsche_WHEEL_${record.suffix}
_spinPivot`;
    steerPivot.add(spinPivot);
    root.updateMatrixWorld(true);
    const wheelLinked = preserveWorldParenting(record.wheelGroup, spinPivot, record.wheelWorld);
    const rotorLinked = preserveWorldParenting(record.discGroup, spinPivot, record.discWorld);
    const caliperLinked = preserveWorldParenting(record.caliperGroup, steerPivot, record.caliperWorld);
    wheelRig.push(
      {
        suffix: record.suffix,
        name: `WHEEL_${record.suffix}
`,
        front: record.front,
        mount,
        steerPivot,
        spinPivot,
        wheelGroup: record.wheelGroup,
        brakeRotor: record.discGroup,
        caliperGroup: record.caliperGroup,
        wheelLinked,
        rotorLinked,
        caliperLinked,
        modelType: "porsche992",
        spinAxis: new THREE.Vector3(1, 0, 0),
        steerAxis: new THREE.Vector3(0, 1, 0)
      }
    );
  }
  root.updateMatrixWorld(true);
  const wheelCount = wheelRig.filter((w) => w.wheelLinked).length;
  const rotorCount = wheelRig.filter((w) => w.brakeRotor && w.rotorLinked).length;
  const caliperCount = wheelRig.filter((w) => w.caliperGroup && w.caliperLinked).length;
  const frontSteered = wheelRig.filter((w) => w.front && w.wheelLinked && w.caliperLinked).length;
  status.textContent = `Wheels ${wheelCount}
/4 · brake discs ${rotorCount}
/4 · calipers ${caliperCount}
/4` + (frontSteered === 2 ? " · front steering linked" : ` · front steering ${frontSteered}
/2`);
  console.info(
    "Porsche 992 GT3 R wheel rig diagnostics:",
    {
      wheelCount,
      rotorCount,
      caliperCount,
      frontSteered,
      wheels: wheelRig.map((w) => ({
        wheel: w.name,
        rotor: `DISC_${w.suffix}
`,
        caliper: `SUSP_${w.suffix}
`,
        wheelLinked: w.wheelLinked,
        rotorLinked: w.rotorLinked,
        caliperLinked: w.caliperLinked
      }))
    }
  );
  if (wheelCount !== 4 || rotorCount !== 4 || caliperCount !== 4) {
    console.warn("Porsche wheel rig is incomplete. Check exact node names in the loaded GLB.");
  }
  return wheelRig;
}
export {
  prepareWheelRig
};
