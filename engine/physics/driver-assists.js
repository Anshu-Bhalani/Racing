/** Slip-based traction control and yaw-error stability-control interventions. */
export const DRIVER_ASSISTS_STATUS = 'active-slip-based-tc-and-yaw-stability-control';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

export function createDriverAssistState(wheelCount = 4) {
  return {
    tcTorqueScale: 1,
    stabilityTorqueScale: 1,
    driveTorqueScale: 1,
    tcActive: false,
    tcMaximumSlip: 0,
    tcWheelIndices: [],
    stabilityActive: false,
    stabilityYawErrorRadps: 0,
    stabilityBrakeTorquesNm: Array(Math.max(0, wheelCount)).fill(0)
  };
}

export function stepDriverAssists(state, inputs, wheelData, wheelStates, vehicleConfig, dtSeconds) {
  const dt = clamp(finite(dtSeconds, 1 / 120), 1e-5, 0.1);
  const count = wheelData.length;
  const next = state || createDriverAssistState(count);
  while (next.stabilityBrakeTorquesNm.length < count) next.stabilityBrakeTorquesNm.push(0);

  const tcLevel = Math.round(clamp(finite(inputs?.tcLevel, 3), 0, 5));
  const driven = wheelData.map((wheel, index) => {
    const axle = vehicleConfig?.powertrain?.drivenAxle || 'rear';
    const isDriven = axle === 'all' || axle === 'front' && wheel.front || axle === 'rear' && !wheel.front;
    if (!isDriven) return { index, slip: 0, driven: false };
    const speed = finite(wheel.longitudinalSpeedMps);
    const omega = finite(wheelStates?.[index]?.angularVelocityRadps);
    const radius = Math.max(0.05, finite(wheel.wheelRadiusM, 0.34));
    const driveTorque = finite(wheel.driveTorqueNm);
    const propulsionDirection = Math.sign(speed || driveTorque || 1);
    const propulsionActive = Math.abs(finite(inputs?.throttle)) > 0.04 || driveTorque * speed > 5 || Math.abs(speed) < 0.75 && Math.abs(driveTorque) > 10;
    if (!propulsionActive || driveTorque * propulsionDirection < -5) return { index, slip: 0, driven: true };
    const slip = ((omega * radius - speed) / Math.max(Math.abs(speed), 2.2)) * propulsionDirection;
    return { index, slip, driven: true };
  }).filter(wheel => wheel.driven);
  const maxSlipWheel = driven.reduce((best, wheel) => wheel.slip > best.slip ? wheel : best, { slip: -Infinity, index: -1 });
  const maximumSlip = Math.max(0, finite(maxSlipWheel.slip));
  let desiredTcScale = 1;
  let tcActive = false;
  if (tcLevel > 0 && driven.length) {
    const targetSlip = 0.235 - (tcLevel - 1) * 0.027; // Levels 1..5: 0.235 -> 0.127.
    if (maximumSlip > targetSlip) {
      const excess = maximumSlip - targetSlip;
      desiredTcScale = clamp(1 - excess * (2.5 + tcLevel * 0.34), 0.16, 1);
      tcActive = true;
    }
  }
  if (tcLevel === 0) desiredTcScale = 1;
  const tcRate = desiredTcScale < next.tcTorqueScale ? 14 : 2.6;
  next.tcTorqueScale += (desiredTcScale - next.tcTorqueScale) * clamp(tcRate * dt, 0, 1);
  if (Math.abs(next.tcTorqueScale - desiredTcScale) < 0.003) next.tcTorqueScale = desiredTcScale;
  next.tcActive = tcActive && next.tcTorqueScale < 0.995;
  next.tcMaximumSlip = maximumSlip;
  next.tcWheelIndices = driven.filter(wheel => wheel.slip > 0.235).map(wheel => wheel.index);

  const stabilityEnabled = inputs?.stabilityControl !== false;
  const speed = Math.max(0, finite(inputs?.speedMps));
  const steering = finite(inputs?.steeringAngleRad);
  const actualYaw = finite(inputs?.yawRateRadps);
  const desiredYaw = speed > 0.75
    ? speed * Math.tan(clamp(steering, -0.72, 0.72)) / Math.max(1.5, finite(vehicleConfig?.wheelbaseM, 2.6))
    : 0;
  const yawError = actualYaw - desiredYaw;
  const lateralSpeed = Math.abs(finite(inputs?.lateralSpeedMps));
  const stabilityThreshold = 0.22 + Math.min(0.18, speed * 0.0025);
  const oversteerDetected = stabilityEnabled && speed > 5 && lateralSpeed > 0.55 && Math.abs(yawError) > stabilityThreshold;
  const brakeTorques = Array(count).fill(0);
  let stabilityTorqueScale = 1;
  if (oversteerDetected) {
    const frontCandidates = wheelData.map((wheel, index) => ({ wheel, index })).filter(item => item.wheel.front);
    if (frontCandidates.length) {
      // Opposing yaw moment: brake the front wheel on the side that creates a
      // corrective moment about the vehicle's vertical axis.
      const correctiveSide = yawError > 0 ? -1 : 1;
      const target = frontCandidates.reduce((best, item) =>
        Math.sign(finite(item.wheel.xM)) === correctiveSide ? item : best, frontCandidates[0]);
      const maxWheelBrake = Math.max(1000, finite(vehicleConfig?.braking?.maximumWheelTorqueNm, 2500));
      const demand = clamp((Math.abs(yawError) - stabilityThreshold) / 0.95, 0, 1);
      brakeTorques[target.index] = maxWheelBrake * (0.08 + demand * 0.22);
      stabilityTorqueScale = clamp(1 - demand * 0.22, 0.72, 1);
    }
  }
  const stabilityRate = stabilityTorqueScale < next.stabilityTorqueScale ? 16 : 3;
  next.stabilityTorqueScale += (stabilityTorqueScale - next.stabilityTorqueScale) * clamp(stabilityRate * dt, 0, 1);
  if (Math.abs(next.stabilityTorqueScale - stabilityTorqueScale) < 0.003) next.stabilityTorqueScale = stabilityTorqueScale;
  next.stabilityActive = oversteerDetected;
  next.stabilityYawErrorRadps = yawError;
  next.stabilityBrakeTorquesNm = brakeTorques;
  next.driveTorqueScale = clamp(next.tcTorqueScale * next.stabilityTorqueScale, 0.1, 1);

  return {
    implemented: true,
    state: next,
    tcTorqueScale: next.tcTorqueScale,
    tcActive: next.tcActive,
    tcMaximumSlip: maximumSlip,
    stabilityTorqueScale: next.stabilityTorqueScale,
    stabilityActive: next.stabilityActive,
    stabilityBrakeTorquesNm: [...brakeTorques],
    driveTorqueScale: next.driveTorqueScale
  };
}
