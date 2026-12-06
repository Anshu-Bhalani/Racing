import { VEHICLE_DYNAMICS_STATUS } from './vehicle-dynamics.js';
import { TYRE_PHYSICS_STATUS } from './tyre-physics.js';
import { SUSPENSION_STATUS } from './suspension.js';
import { POWERTRAIN_STATUS } from './powertrain.js';
import { BRAKING_STATUS } from './braking.js';
import { DIFFERENTIAL_STATUS } from './differential.js';
import { DRIVER_ASSISTS_STATUS } from './driver-assists.js';
import { AERODYNAMICS_STATUS } from './aerodynamics.js';
import { ROAD_SURFACE_STATUS } from './road-surfaces.js';
import { COLLISION_DAMAGE_STATUS } from './collision-damage.js';

export const PHYSICS_SYSTEMS = Object.freeze([
  { id: 'vehicle-dynamics', status: VEHICLE_DYNAMICS_STATUS },
  { id: 'tyre-physics', status: TYRE_PHYSICS_STATUS },
  { id: 'suspension', status: SUSPENSION_STATUS },
  { id: 'powertrain', status: POWERTRAIN_STATUS },
  { id: 'braking', status: BRAKING_STATUS },
  { id: 'differential', status: DIFFERENTIAL_STATUS },
  { id: 'driver-assists', status: DRIVER_ASSISTS_STATUS },
  { id: 'aerodynamics', status: AERODYNAMICS_STATUS },
  { id: 'road-surfaces-weather', status: ROAD_SURFACE_STATUS },
  { id: 'collision-damage', status: COLLISION_DAMAGE_STATUS }
]);

/** Validate and package one vehicle's independent SI-unit tuning data. */
export function createPhysicsVehicleContext(modelId, config) {
  if (!modelId || !config || typeof config !== 'object') {
    throw new TypeError('A model ID and physics configuration are required.');
  }
  if (config.units !== 'SI' || !Number.isFinite(config.massKg) || config.massKg <= 0) {
    throw new TypeError(`Invalid SI physics configuration for ${modelId}.`);
  }
  if (!Number.isFinite(config.wheelbaseM) || config.wheelbaseM <= 0) {
    throw new TypeError(`A positive wheelbaseM is required for ${modelId}.`);
  }
  for (const axle of ['front', 'rear']) {
    const tyre = config.tyres?.[axle];
    if (!tyre || !Number.isFinite(tyre.frictionCoefficient) || tyre.frictionCoefficient <= 0) {
      throw new TypeError(`A positive ${axle} tyre frictionCoefficient is required for ${modelId}.`);
    }
    const springRate = config.suspension?.[`${axle}SpringRateNPerM`];
    const damping = config.suspension?.[`${axle}DampingNsPerM`];
    if (!Number.isFinite(springRate) || springRate <= 0 || !Number.isFinite(damping) || damping < 0) {
      throw new TypeError(`Positive ${axle} suspension spring rate and non-negative damping are required for ${modelId}.`);
    }
  }
  if (!['all', 'front', 'rear'].includes(config.powertrain?.drivenAxle)) {
    throw new TypeError(`A valid drivenAxle (all/front/rear) is required for ${modelId}.`);
  }
  const engine = config.powertrain?.engine;
  const transmission = config.powertrain?.transmission;
  if (!engine || !Number.isFinite(engine.idleRpm) || !Number.isFinite(engine.redlineRpm) ||
      engine.idleRpm <= 0 || engine.redlineRpm <= engine.idleRpm ||
      !Array.isArray(engine.torqueCurve) || engine.torqueCurve.length < 2) {
    throw new TypeError(`A valid engine RPM range and torque curve are required for ${modelId}.`);
  }
  if (engine.maximumRpm !== undefined &&
      (!Number.isFinite(engine.maximumRpm) || engine.maximumRpm < engine.redlineRpm ||
       Number.isFinite(engine.limiterRpm) && engine.limiterRpm > engine.maximumRpm)) {
    throw new TypeError(`The ${modelId} RPM limiter and redline must not exceed its declared maximum RPM.`);
  }
  for (let index = 0; index < engine.torqueCurve.length; index++) {
    const point = engine.torqueCurve[index];
    if (!Number.isFinite(point.rpm) || point.rpm <= 0 || !Number.isFinite(point.torqueNm) || point.torqueNm < 0 ||
        index > 0 && point.rpm <= engine.torqueCurve[index - 1].rpm) {
      throw new TypeError(`The ${modelId} engine torque curve must contain ascending RPM and non-negative torque points.`);
    }
  }
  if (!transmission || !Array.isArray(transmission.gearRatios) || transmission.gearRatios.length < 1 ||
      transmission.gearRatios.some(ratio => !Number.isFinite(ratio) || ratio <= 0) ||
      !Number.isFinite(transmission.finalDriveRatio) || transmission.finalDriveRatio <= 0) {
    throw new TypeError(`A valid ${modelId} transmission ratio set and final drive are required.`);
  }
  if (config.powertrain.hybrid?.enabled &&
      (!(config.powertrain.hybrid.batteryCapacityKWh > 0) || !(config.powertrain.hybrid.motorPowerW > 0))) {
    throw new TypeError(`An enabled ${modelId} hybrid system requires positive battery capacity and motor power.`);
  }
  return Object.freeze({ modelId, config, units: 'SI', systems: PHYSICS_SYSTEMS });
}
