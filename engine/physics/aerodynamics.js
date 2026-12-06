/** Speed-squared drag, downforce distribution and rear-wing aero adjustment. */
export const AERODYNAMICS_STATUS = 'active-speed-squared-drag-downforce-and-wing-balance';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

export function createAerodynamicsState() {
  return {
    dragForceN: 0,
    downforceN: 0,
    frontDownforceN: 0,
    rearDownforceN: 0,
    aerodynamicBalance: 0.5,
    effectiveDragCoefficient: 0,
    effectiveDownforceCoefficient: 0,
    rearWingAngleDeg: 0,
    sideForceN: 0,
    yawMomentNm: 0
  };
}

/**
 * Evaluate aerodynamic loads in SI units. Rear-wing adjustment is normalized
 * 0–1 and changes wing angle, rear load share and drag; all primary loads scale
 * with dynamic pressure (speed squared).
 */
export function evaluateAerodynamics(speedMps, airDensityKgM3, vehicleConfig, options = {}) {
  const aero = vehicleConfig?.aerodynamics || {};
  const speed = Math.max(0, finite(speedMps));
  const density = clamp(finite(airDensityKgM3, 1.225), 0.5, 2);
  const wing = aero.rearWing || {};
  const adjustment = clamp(finite(options.rearWingAdjustment, wing.defaultAdjustment ?? 0.5), 0, 1);
  const minAngle = finite(wing.minimumAngleDeg, 4);
  const maxAngle = Math.max(minAngle, finite(wing.maximumAngleDeg, 16));
  const baseAngle = clamp(finite(wing.baseAngleDeg, (minAngle + maxAngle) * 0.5), minAngle, maxAngle);
  const wingAngle = minAngle + (maxAngle - minAngle) * adjustment;
  const wingDelta = wingAngle - baseAngle;
  const dragCoefficient = Math.max(0.12, finite(aero.dragCoefficient, 0.34) +
    wingDelta * Math.max(0, finite(wing.dragCoefficientPerDegree, 0.003)));
  const downforceCoefficient = Math.max(0, finite(aero.downforceCoefficient, 0.3) +
    wingDelta * Math.max(0, finite(wing.downforceCoefficientPerDegree, 0.018)));
  const frontalArea = Math.max(0, finite(aero.frontalAreaM2, 2));
  const referenceArea = Math.max(0, finite(aero.referenceAreaM2, frontalArea));
  const dynamicPressure = 0.5 * density * speed * speed;
  const dragForceN = dynamicPressure * dragCoefficient * frontalArea;
  const downforceN = dynamicPressure * downforceCoefficient * referenceArea;
  const baseFrontFraction = clamp(finite(aero.frontDownforceFraction, 0.42), 0.1, 0.9);
  const rearBalanceShift = clamp(finite(wing.balanceShiftAtMaximumAngle, 0.055), 0, 0.2) * adjustment;
  const frontFraction = clamp(baseFrontFraction - rearBalanceShift, 0.1, 0.9);
  const rearFraction = 1 - frontFraction;

  const lateralSpeed = finite(options.lateralVelocityMps);
  const longitudinalSpeed = finite(options.longitudinalVelocityMps, speed);
  const sideslip = Math.atan2(lateralSpeed, Math.max(0.5, Math.abs(longitudinalSpeed)));
  const sideArea = Math.max(0, finite(aero.sideAreaM2, frontalArea * 0.72));
  const sideForceCoefficient = Math.max(0, finite(aero.sideForceCoefficient, 0.35));
  const sideForceN = -dynamicPressure * sideArea * sideForceCoefficient * Math.sin(sideslip);
  const aeroCentreZ = finite(aero.aeroCentreZFromCgM, -0.15);
  const yawMomentNm = aeroCentreZ * sideForceN;

  return {
    implemented: true,
    forces: {
      ...createAerodynamicsState(),
      dragForceN,
      downforceN,
      frontDownforceN: downforceN * frontFraction,
      rearDownforceN: downforceN * rearFraction,
      aerodynamicBalance: frontFraction,
      effectiveDragCoefficient: dragCoefficient,
      effectiveDownforceCoefficient: downforceCoefficient,
      rearWingAngleDeg: wingAngle,
      sideForceN,
      yawMomentNm
    }
  };
}
