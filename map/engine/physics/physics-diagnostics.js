/** Developer-only guardrails for invalid states, unstable ranges and step cost. */
const finite = value => Number.isFinite(value);
const magnitude = vector => Math.hypot(Number(vector?.x) || 0, Number(vector?.y) || 0, Number(vector?.z) || 0);

export function createPhysicsDiagnosticsState() {
  return {
    framesInspected: 0,
    invalidValueCount: 0,
    warningCount: 0,
    performanceOverrunCount: 0,
    maximumStepCostMs: 0,
    last: { status: 'waiting', invalidValues: [], warnings: [], stepCostMs: 0 }
  };
}

export function inspectPhysicsFrame(diagnosticsState, {
  state,
  powertrainState,
  dtSeconds = 1 / 120,
  stepCostMs = 0
} = {}) {
  const target = diagnosticsState || createPhysicsDiagnosticsState();
  const invalidValues = [];
  const warnings = [];
  const check = (path, value) => { if (!finite(value)) invalidValues.push(path); };
  const vectors = ['positionM', 'velocityMps', 'accelerationMps2', 'totalForceN'];
  for (const vectorName of vectors) {
    for (const [axis, value] of Object.entries(state?.[vectorName] || {})) check(`${vectorName}.${axis}`, value);
  }
  for (const field of ['headingRad', 'yawRateRadps', 'yawAccelerationRadps2', 'speedMps', 'totalYawMomentNm']) {
    check(field, state?.[field]);
  }
  for (const field of ['engineRPM', 'engineTorqueNm', 'clutchSlipRadps', 'batterySoc']) {
    if (powertrainState && powertrainState[field] !== undefined) check(`powertrain.${field}`, powertrainState[field]);
  }
  (state?.wheels || []).forEach((wheel, index) => {
    for (const field of ['angularVelocityRadps', 'longitudinalSlipRatio', 'slipAngleRad', 'longitudinalForceN', 'lateralForceN', 'normalLoadN', 'tyreTemperatureC', 'brakeTemperatureC']) {
      if (wheel[field] !== undefined) check(`wheels[${index}].${field}`, wheel[field]);
    }
    if (Math.abs(Number(wheel.longitudinalSlipRatio) || 0) > 4.75) warnings.push(`wheel-${index}-extreme-longitudinal-slip`);
    if (Math.abs(Number(wheel.slipAngleRad) || 0) > 1.05) warnings.push(`wheel-${index}-extreme-slip-angle`);
    if (Math.abs(Number(wheel.suspensionTravelM) || 0) > 0.30) warnings.push(`wheel-${index}-suspension-travel-out-of-range`);
  });
  const speed = magnitude(state?.velocityMps);
  if (speed > 155) warnings.push('vehicle-speed-over-155-mps');
  if (magnitude(state?.accelerationMps2) > 65) warnings.push('vehicle-acceleration-over-6-6g');
  if (Math.abs(Number(state?.yawRateRadps) || 0) > 8) warnings.push('yaw-rate-over-8-radps');
  if (Number.isFinite(dtSeconds) && dtSeconds > 1 / 90) warnings.push('physics-dt-exceeds-90-hz-budget');
  if (Number.isFinite(stepCostMs) && stepCostMs > 1000 / 120) {
    warnings.push('physics-step-exceeds-120-hz-budget');
    target.performanceOverrunCount++;
  }

  target.framesInspected++;
  target.invalidValueCount += invalidValues.length;
  target.warningCount += warnings.length;
  target.maximumStepCostMs = Math.max(target.maximumStepCostMs, Number(stepCostMs) || 0);
  target.last = {
    status: invalidValues.length ? 'invalid' : warnings.length ? 'warning' : 'healthy',
    invalidValues,
    warnings,
    stepCostMs: Math.max(0, Number(stepCostMs) || 0),
    dtSeconds: Math.max(0, Number(dtSeconds) || 0),
    frame: target.framesInspected,
    counters: {
      invalidValues: target.invalidValueCount,
      warnings: target.warningCount,
      performanceOverruns: target.performanceOverrunCount
    },
    maximumStepCostMs: target.maximumStepCostMs
  };
  return target.last;
}
