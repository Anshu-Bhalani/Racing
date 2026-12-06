/** Rear axle limited-slip differential torque transfer. */
export const DIFFERENTIAL_STATUS = 'active-rear-limited-slip-differential';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

export function createDifferentialState() {
  return {
    leftWheelIndex: -1,
    rightWheelIndex: -1,
    wheelSpeedDifferenceRadps: 0,
    torqueTransferNm: 0,
    lockingMode: 'coast'
  };
}

/**
 * Bias rear drive/engine-braking torque through a mechanical LSD. Torque is
 * transferred from the faster wheel toward the slower wheel under power; on
 * coast/engine braking, the deceleration locking characteristic is used.
 */
export function applyLimitedSlipDifferential(driveTorquesNm, wheelData, wheelStates, vehicleConfig, inputs = {}, state = createDifferentialState()) {
  const torques = Array.isArray(driveTorquesNm) ? driveTorquesNm.map(value => finite(value)) : [];
  const differential = vehicleConfig?.differential || {};
  if (differential.enabled === false || differential.type === 'open' || torques.length !== wheelData?.length) {
    state.torqueTransferNm = 0;
    state.lockingMode = 'open';
    return { implemented: true, wheelTorqueNm: torques, state, torqueTransferNm: 0 };
  }
  const drivenAxle = vehicleConfig?.powertrain?.drivenAxle || 'rear';
  if (drivenAxle !== 'rear') {
    state.torqueTransferNm = 0;
    state.lockingMode = 'unsupported-axle';
    return { implemented: true, wheelTorqueNm: torques, state, torqueTransferNm: 0 };
  }
  const rearIndices = wheelData.map((wheel, index) => !wheel.front ? index : -1).filter(index => index >= 0);
  if (rearIndices.length !== 2) {
    state.torqueTransferNm = 0;
    state.lockingMode = 'rear-pair-unavailable';
    return { implemented: true, wheelTorqueNm: torques, state, torqueTransferNm: 0 };
  }

  const [first, second] = rearIndices;
  const leftIndex = finite(wheelData[first].xM) <= finite(wheelData[second].xM) ? first : second;
  const rightIndex = leftIndex === first ? second : first;
  const leftOmega = Math.abs(finite(wheelStates?.[leftIndex]?.angularVelocityRadps));
  const rightOmega = Math.abs(finite(wheelStates?.[rightIndex]?.angularVelocityRadps));
  const speedDifference = leftOmega - rightOmega;
  const totalTorque = torques[leftIndex] + torques[rightIndex];
  const throttle = clamp(finite(inputs.throttle), 0, 1);
  const brake = clamp(finite(inputs.brake), 0, 1);
  const accelerationMode = throttle > 0.08 && brake < 0.08 && Math.abs(totalTorque) > 1;
  const lockingFraction = accelerationMode
    ? clamp(finite(differential.accelerationLockFraction, 0.45), 0, 1)
    : clamp(finite(differential.decelerationLockFraction, 0.25), 0, 1);
  const preload = Math.max(0, finite(differential.preloadTorqueNm, 70));
  const lockGain = Math.max(0, finite(differential.lockGainNmPerRadps, 10));
  const torqueBiasRatio = Math.max(1, finite(differential.maximumTorqueBiasRatio, 2.8));
  const speedSplitFactor = clamp(Math.abs(speedDifference) / 2.0, 0, 1);
  const baseTransfer = preload * speedSplitFactor + Math.abs(speedDifference) * lockGain * lockingFraction;
  const biasCap = Math.abs(totalTorque) * ((torqueBiasRatio - 1) / (torqueBiasRatio + 1));
  const transfer = Math.min(baseTransfer, biasCap, Math.abs(totalTorque) * 0.46);

  let slowerIndex = speedDifference <= 0 ? leftIndex : rightIndex;
  let fasterIndex = slowerIndex === leftIndex ? rightIndex : leftIndex;
  // Under negative engine-braking torque, the coast-locking action biases more
  // braking torque to the faster side to resist the axle speed split.
  if (!accelerationMode && totalTorque < 0) [slowerIndex, fasterIndex] = [fasterIndex, slowerIndex];
  const direction = Math.sign(totalTorque || 1);
  torques[slowerIndex] += direction * transfer;
  torques[fasterIndex] -= direction * transfer;

  state.leftWheelIndex = leftIndex;
  state.rightWheelIndex = rightIndex;
  state.wheelSpeedDifferenceRadps = speedDifference;
  state.torqueTransferNm = transfer;
  state.lockingMode = accelerationMode ? 'acceleration-lock' : 'deceleration-lock';
  return { implemented: true, wheelTorqueNm: torques, state, torqueTransferNm: transfer };
}
