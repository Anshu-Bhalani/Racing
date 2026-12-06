import { locateOnRoute } from "../map/js/navigation/minimap.js";

export const AI_DIFFICULTY = Object.freeze({
  easy: Object.freeze({
    label: "Easy", maxLateralG: 0.76, reactionSeconds: 0.42, steeringResponse: 2.2,
    speedConsistency: 0.70, brakingConfidence: 0.72, mistakeIntervalSeconds: 185,
    mistakeDurationSeconds: 0.85, mistakeHeadingRad: 0.34, mistakeSpeedScale: 0.72, spinChance: 0.18,
    lookAheadBaseM: 7.5, lookAheadSpeedScale: 0.48,
  }),
  normal: Object.freeze({
    label: "Normal", maxLateralG: 0.91, reactionSeconds: 0.27, steeringResponse: 3.4,
    speedConsistency: 0.83, brakingConfidence: 0.86, mistakeIntervalSeconds: 300,
    mistakeDurationSeconds: 0.62, mistakeHeadingRad: 0.23, mistakeSpeedScale: 0.82, spinChance: 0.10,
    lookAheadBaseM: 8.5, lookAheadSpeedScale: 0.57,
  }),
  hard: Object.freeze({
    label: "Hard", maxLateralG: 1.02, reactionSeconds: 0.16, steeringResponse: 4.8,
    speedConsistency: 0.93, brakingConfidence: 0.96, mistakeIntervalSeconds: 560,
    mistakeDurationSeconds: 0.42, mistakeHeadingRad: 0.15, mistakeSpeedScale: 0.90, spinChance: 0.04,
    lookAheadBaseM: 9.5, lookAheadSpeedScale: 0.64,
  }),
  professional: Object.freeze({
    label: "Professional", maxLateralG: 1.10, reactionSeconds: 0.10, steeringResponse: 6.2,
    speedConsistency: 0.98, brakingConfidence: 1.0, mistakeIntervalSeconds: 900,
    mistakeDurationSeconds: 0.30, mistakeHeadingRad: 0.10, mistakeSpeedScale: 0.94, spinChance: 0.01,
    lookAheadBaseM: 10.5, lookAheadSpeedScale: 0.70,
  }),
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrapAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const wrapDistance = (distance, length) => ((distance % length) + length) % length;
const finite = value => Number.isFinite(Number(value));

function randomStep(state) {
  let value = state >>> 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  return value >>> 0;
}

function seededRandom(state) {
  const next = randomStep(state || 0x9e3779b9);
  return { state: next, value: next / 0x100000000 };
}

function pointAtRouteDistance(geometry, distanceM) {
  const points = geometry?.points;
  const cumulative = geometry?.cumulative;
  const length = Number(geometry?.length) || 0;
  if (!Array.isArray(points) || points.length < 2 || !Array.isArray(cumulative) || cumulative.length !== points.length || !(length > 0)) return null;
  const target = wrapDistance(distanceM, length);
  let low = 0;
  let high = cumulative.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (cumulative[middle] < target) low = middle + 1;
    else high = middle;
  }
  const index = clamp(low - (low > 0 && cumulative[low] > target ? 1 : 0), 0, points.length - 2);
  const a = points[index];
  const b = points[index + 1];
  const span = Math.max(1e-6, cumulative[index + 1] - cumulative[index]);
  const t = clamp((target - cumulative[index]) / span, 0, 1);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const chord = Math.hypot(dx, dz) || 1;
  return { x: a.x + dx * t, z: a.z + dz * t, tx: dx / chord, tz: dz / chord, index, s: target };
}

function routeHeading(sample) {
  return Math.atan2(sample?.tx || 0, sample?.tz || 1);
}

function routeCurvature(geometry, distanceM, spanM = 8) {
  const before = pointAtRouteDistance(geometry, distanceM - spanM);
  const after = pointAtRouteDistance(geometry, distanceM + spanM);
  if (!before || !after) return 0;
  const headingDelta = wrapAngle(routeHeading(after) - routeHeading(before));
  return headingDelta / Math.max(1, spanM * 2);
}

function roadPointWithOffset(sample, lateralOffsetM) {
  // The right-hand road normal follows the minimap's world-coordinate convention.
  return {
    x: sample.x - sample.tz * lateralOffsetM,
    z: sample.z + sample.tx * lateralOffsetM,
  };
}

function routeDelta(from, to, length) {
  let delta = to - from;
  if (delta > length * 0.5) delta -= length;
  else if (delta < -length * 0.5) delta += length;
  return delta;
}

function calculateVehicleSpeedLimit(config) {
  const transmission = config?.powertrain?.transmission || {};
  const ratios = Array.isArray(transmission.gearRatios) ? transmission.gearRatios : [];
  const topRatio = Math.abs(ratios.at(-1) || 0.7);
  const finalDrive = Math.max(0.1, Number(transmission.finalDriveRatio) || 4.5);
  const redline = Math.max(1000, Number(config?.powertrain?.engine?.redlineRpm) || 9000);
  const radius = Math.max(0.2, Number(config?.wheelRadiusRearM) || 0.35);
  const wheelOmega = redline * Math.PI * 2 / 60 / Math.max(0.1, topRatio * finalDrive);
  return clamp(wheelOmega * radius * 0.985, 48, 105);
}

function chooseGear(state, speedMps, config) {
  const transmission = config?.powertrain?.transmission || {};
  const ratios = transmission.gearRatios || [];
  if (!ratios.length) return 1;
  const finalDrive = Math.max(0.1, Number(transmission.finalDriveRatio) || 4.5);
  const radius = Math.max(0.2, Number(config?.wheelRadiusRearM) || 0.35);
  const rpmAtGear = index => Math.abs(speedMps / radius * Math.abs(ratios[index]) * finalDrive * 60 / (Math.PI * 2));
  let gear = clamp(Math.round(state.gear || 1), 1, ratios.length);
  const redline = Number(config?.powertrain?.engine?.redlineRpm) || 9000;
  const currentRpm = rpmAtGear(gear - 1);
  if (gear < ratios.length && currentRpm > redline * 0.87) gear += 1;
  else if (gear > 1 && currentRpm < redline * 0.43 && rpmAtGear(gear - 2) < redline * 0.92) gear -= 1;
  return gear;
}

function makeOpponent(id, geometry, startS, laneOffsetM, difficulty, config, seed) {
  const sample = pointAtRouteDistance(geometry, startS);
  const pose = roadPointWithOffset(sample, laneOffsetM);
  const maxSpeedMps = calculateVehicleSpeedLimit(config);
  return {
    id: `ai-${String(id + 1).padStart(2, "0")}`,
    name: `AI ${String(id + 1).padStart(2, "0")}`,
    difficulty,
    x: pose.x,
    y: 0,
    z: pose.z,
    previousX: pose.x,
    previousZ: pose.z,
    heading: routeHeading(sample),
    previousHeading: routeHeading(sample),
    routeS: wrapDistance(startS, geometry.length),
    progressM: 0,
    distanceTravelledM: 0,
    speedMps: 0,
    targetSpeedMps: 0,
    throttle: 0,
    brake: 0,
    steering: 0,
    gear: 1,
    wheelAngles: [0, 0, 0, 0],
    wheelRadiusM: [config?.wheelRadiusFrontM, config?.wheelRadiusFrontM, config?.wheelRadiusRearM, config?.wheelRadiusRearM].map(value => Math.max(0.2, Number(value) || 0.35)),
    wheelBaseM: Math.max(2, Number(config?.wheelbaseM) || 2.65),
    maxSpeedMps,
    maxAccelerationMps2: clamp((Number(config?.powertrain?.peakCombinedPowerW) || 400000) / Math.max(1, Number(config?.massKg) || 1400) / 15, 2.0, 7.5),
    maxBrakingMps2: clamp(Number(config?.braking?.maximumDecelerationMps2) || 12, 5, 14),
    maxLateralG: difficulty.maxLateralG,
    baseLaneOffsetM: laneOffsetM,
    laneOffsetM: laneOffsetM,
    targetLaneOffsetM: laneOffsetM,
    headingErrorRad: 0,
    mistakeTimer: 0,
    spinning: false,
    defending: false,
    nextMistakeAtSeconds: 30 + ((seed >>> 0) % 90),
    elapsedSeconds: 0,
    randomState: seed >>> 0 || (0x1234567 + id),
    recovery: false,
    finished: false,
    finishedAtSeconds: null,
    controlSpeedTargetMps: 0,
    configMaxSpeedMps: maxSpeedMps,
    status: "GRID",
  };
}

/** Create an AI field using only the generated route supplied by the active solo session. */
export function createAiRaceField({
  geometry,
  count = 3,
  difficulty = "normal",
  vehicleId = "laferrari",
  vehicleConfig,
  playerStart = null,
  seed = 1,
  lapCount = 3,
  continuous = false,
} = {}) {
  const selectedDifficulty = AI_DIFFICULTY[difficulty] ? difficulty : "normal";
  const settings = AI_DIFFICULTY[selectedDifficulty];
  const opponentCount = clamp(Math.round(Number(count) || 0), 0, 6);
  if (!opponentCount) return null;
  if (!geometry?.closed || !(Number(geometry.length) > 100) || !Array.isArray(geometry.points) || geometry.points.length < 3) {
    throw new TypeError("AI racing requires the active closed generated-circuit geometry.");
  }
  if (!vehicleConfig) throw new TypeError("AI racing requires the selected vehicle physics configuration.");
  const start = playerStart || geometry.spawn || geometry.points[0];
  const located = locateOnRoute(geometry, Number(start.x) || 0, Number(start.z) || 0);
  const startS = located?.s || 0;
  const rowSpacingM = clamp(Number(geometry.roadWidth) * 0.76, 7.0, 8.5);
  const laneWidth = Math.min(2.35, Math.max(1.6, Number(geometry.roadWidth) * 0.235));
  const opponents = Array.from({ length: opponentCount }, (_, index) => {
    // First AI row lines up beside the player; later rows are staggered behind,
    // matching the available generated start straight without moving the player.
    const row = Math.floor(index / 2);
    const lane = index % 2 === 0 ? -laneWidth : laneWidth;
    const startDistance = startS - row * rowSpacingM;
    return makeOpponent(index, geometry, startDistance, lane, settings, vehicleConfig, (Number(seed) >>> 0) + 0x9e3779b9 * (index + 1));
  });
  return {
    mode: "single-player-ai",
    vehicleId,
    difficulty: selectedDifficulty,
    settings,
    lapCount: clamp(Math.round(Number(lapCount) || 3), 1, 20),
    trackLengthM: Number(geometry.length),
    roadWidthM: Math.max(3.5, Number(geometry.roadWidth) || 10),
    phase: "ready",
    elapsedSeconds: 0,
    continuous: Boolean(continuous),
    opponents,
    vehicleConfig,
    standings: [],
    playerPosition: 1,
  };
}

export function startAiRaceField(field) {
  if (!field || field.phase !== "ready") return field;
  field.phase = "running";
  for (const opponent of field.opponents) opponent.status = "RACING";
  return field;
}

function nearestTrafficAhead(state, traffic, trackLength) {
  let best = null;
  for (const vehicle of traffic) {
    if (!vehicle || vehicle.id === state.id) continue;
    const gap = wrapDistance(vehicle.routeS - state.routeS, trackLength);
    if (gap < 0.15 || gap > 42) continue;
    const lateralGap = Math.abs((Number(vehicle.laneOffsetM) || 0) - state.laneOffsetM);
    if (lateralGap > 3.4) continue;
    if (!best || gap < best.gapM) best = { vehicle, gapM: gap };
  }
  return best;
}

function chooseOvertakeLane(state, traffic, trackLength, roadWidthM) {
  const laneLimit = Math.max(0.7, roadWidthM * 0.5 - 1.45);
  const passingOffset = Math.min(2.65, laneLimit);
  const candidates = [clamp(-passingOffset, -laneLimit, laneLimit), clamp(passingOffset, -laneLimit, laneLimit)];
  let selected = state.baseLaneOffsetM;
  let bestCost = Infinity;
  for (const lane of candidates) {
    let cost = Math.abs(lane - state.laneOffsetM) * 0.35;
    for (const other of traffic) {
      if (!other || other.id === state.id) continue;
      const ahead = wrapDistance(other.routeS - state.routeS, trackLength);
      const behind = wrapDistance(state.routeS - other.routeS, trackLength);
      if (Math.min(ahead, behind) > 24) continue;
      const lateralGap = Math.abs(lane - (Number(other.laneOffsetM) || 0));
      if (lateralGap < 2.75) cost += (2.75 - lateralGap) * (ahead < behind ? 3.0 : 1.8);
    }
    if (cost < bestCost) { bestCost = cost; selected = lane; }
  }
  return selected;
}

function maxCornerSpeed(geometry, distanceM, maxLatAccel, maxSpeedMps) {
  let safeSpeed = maxSpeedMps;
  // Preview the line ahead rather than reacting only at the apex.
  for (let preview = 10; preview <= 150; preview += 10) {
    const s = distanceM + preview;
    const curvature = Math.abs(routeCurvature(geometry, s, 7));
    if (curvature < 1e-4) continue;
    const cornerSpeed = Math.sqrt(Math.max(4, maxLatAccel / curvature));
    const brakingDistance = preview / Math.max(0.65, 0.65 + 0.35);
    const reachableSpeed = Math.sqrt(Math.max(0, cornerSpeed * cornerSpeed + 2 * 7.2 * brakingDistance));
    safeSpeed = Math.min(safeSpeed, reachableSpeed);
  }
  return clamp(safeSpeed, 7, maxSpeedMps);
}

function trafficSnapshot(field, player) {
  const traffic = field.opponents.map(opponent => ({
    id: opponent.id,
    routeS: opponent.routeS,
    laneOffsetM: opponent.laneOffsetM,
    speedMps: opponent.speedMps,
  }));
  if (player?.located) traffic.push({
    id: "player",
    routeS: player.located.s,
    laneOffsetM: player.lateralOffsetM || 0,
    speedMps: Math.abs(Number(player.speedMps) || 0),
  });
  return traffic;
}

/** Step AI decisions and simplified vehicle movement at the caller's fixed physics rate. */
export function updateAiRaceField(field, {
  geometry,
  dtSeconds,
  player = null,
  rainIntensity = 0,
} = {}) {
  if (!field || !["running", "finished"].includes(field.phase) || !geometry) return field;
  const dt = clamp(Number(dtSeconds) || 0, 0, 0.05);
  if (!(dt > 0)) return field;
  field.elapsedSeconds += dt;
  const settings = field.settings;
  const rain = clamp(Number(rainIntensity) || 0, 0, 1);
  const wetGripScale = 1 - rain * 0.34;
  const playerLocated = player && finite(player.x) && finite(player.z)
    ? locateOnRoute(geometry, Number(player.x), Number(player.z)) : null;
  const playerTraffic = playerLocated ? {
    located: playerLocated,
    lateralOffsetM: (player.x - playerLocated.x) * -playerLocated.tz + (player.z - playerLocated.z) * playerLocated.tx,
    speedMps: player.speedMps,
  } : null;
  const traffic = trafficSnapshot(field, playerTraffic);
  const roadHalf = field.roadWidthM * 0.5;
  const tyreMu = Math.min(
    Number(field.vehicleConfig?.tyres?.front?.frictionCoefficient) || 1.5,
    Number(field.vehicleConfig?.tyres?.rear?.frictionCoefficient) || 1.5,
  );
  const maxLateralAccel = Math.min(settings.maxLateralG, tyreMu * 0.82) * 9.81 * wetGripScale;
  const config = field.vehicleConfig;
  const mass = Math.max(1, Number(config?.massKg) || 1400);
  const peakPower = Math.max(50000, Number(config?.powertrain?.peakCombinedPowerW) || 400000);

  for (const opponent of field.opponents) {
    opponent.previousX = opponent.x;
    opponent.previousZ = opponent.z;
    opponent.previousHeading = opponent.heading;
    opponent.elapsedSeconds += dt;

    if (opponent.finished) {
      opponent.throttle = 0;
      opponent.brake = clamp(opponent.speedMps / 10, 0, 1);
      opponent.speedMps = Math.max(0, opponent.speedMps - 6.5 * dt);
      opponent.status = "FINISHED";
      continue;
    }

    const aheadTraffic = nearestTrafficAhead(opponent, traffic, field.trackLengthM);
    const anticipatedCurvature = routeCurvature(geometry, opponent.routeS + 22, 10);
    // A small inside-apex bias is computed from the live generated centreline curvature.
    // It changes sign automatically for left and right turns and remains bounded by road width.
    const insideLineBias = -Math.sign(anticipatedCurvature) * clamp(Math.abs(anticipatedCurvature) * 65, 0, 0.9);
    let desiredLane = opponent.baseLaneOffsetM + insideLineBias;
    let trafficSpeedLimit = opponent.maxSpeedMps;
    if (aheadTraffic) {
      const leadSpeed = Math.max(0, Number(aheadTraffic.vehicle.speedMps) || 0);
      const closingSpeed = opponent.speedMps - leadSpeed;
      if (aheadTraffic.gapM < 31 && closingSpeed > -0.4) {
        desiredLane = chooseOvertakeLane(opponent, traffic, field.trackLengthM, field.roadWidthM);
        const leadLaneOffset = Number(aheadTraffic.vehicle.laneOffsetM) || 0;
        const lateralClearance = Math.abs(opponent.laneOffsetM - leadLaneOffset);
        // Keep a safe following speed until the chassis has physically moved far
        // enough laterally to clear the leading vehicle, not merely selected a lane.
        if (aheadTraffic.gapM < 18 && lateralClearance < 2.3) {
          const closingSpeed = Math.max(0, opponent.speedMps - leadSpeed);
          const reactionGap = closingSpeed * settings.reactionSeconds;
          const usableGap = Math.max(0, aheadTraffic.gapM - 4 - reactionGap);
          const brakingCapability = Math.max(3, opponent.maxBrakingMps2 * wetGripScale * settings.brakingConfidence);
          const safeFollowingSpeed = leadSpeed + Math.sqrt(2 * brakingCapability * usableGap);
          trafficSpeedLimit = Math.min(trafficSpeedLimit, safeFollowingSpeed);
        }
      } else if (aheadTraffic.gapM < 18) {
        trafficSpeedLimit = Math.min(trafficSpeedLimit, leadSpeed + Math.max(0, aheadTraffic.gapM - 5) * 0.35);
      }
    } else if (opponent.targetLaneOffsetM !== desiredLane) {
      desiredLane = opponent.baseLaneOffsetM + insideLineBias;
    }

    // A car approaching from behind causes a measured defensive lane hold, not a sudden swerve.
    const trafficBehind = traffic.find(vehicle => vehicle.id !== opponent.id
      && wrapDistance(opponent.routeS - vehicle.routeS, field.trackLengthM) < 13
      && Math.abs((Number(vehicle.laneOffsetM) || 0) - opponent.laneOffsetM) < 2.8);
    opponent.defending = Boolean(trafficBehind && (!aheadTraffic || aheadTraffic.gapM > 20));
    if (opponent.defending) {
      // Hold a predictable line under pressure rather than weaving in response to a following car.
      desiredLane = opponent.baseLaneOffsetM;
    }

    const laneLimit = Math.max(0.8, roadHalf - 1.3);
    opponent.targetLaneOffsetM = clamp(desiredLane, -laneLimit, laneLimit);
    const laneResponse = 1 - Math.exp(-settings.steeringResponse * dt * 0.62);
    opponent.laneOffsetM += (opponent.targetLaneOffsetM - opponent.laneOffsetM) * laneResponse;

    const sample = pointAtRouteDistance(geometry, opponent.routeS);
    const lookAhead = clamp(settings.lookAheadBaseM + opponent.speedMps * settings.lookAheadSpeedScale, 8, 38);
    const target = pointAtRouteDistance(geometry, opponent.routeS + lookAhead);
    if (!sample || !target) continue;
    const targetPosition = roadPointWithOffset(target, opponent.targetLaneOffsetM);
    const dx = targetPosition.x - opponent.x;
    const dz = targetPosition.z - opponent.z;
    const desiredHeading = Math.atan2(dx, dz);
    const headingError = wrapAngle(desiredHeading - opponent.heading);
    const wheelbase = opponent.wheelBaseM;
    const purePursuitCurvature = 2 * Math.sin(headingError) / Math.max(4, lookAhead);
    const steeringAngle = Math.atan(wheelbase * purePursuitCurvature);
    const maxSteeringRad = 0.49;
    let targetSteering = clamp(steeringAngle / maxSteeringRad, -1, 1);

    const curvature = Math.abs(routeCurvature(geometry, opponent.routeS + lookAhead * 0.45, 7));
    const targetCurveSpeed = maxCornerSpeed(geometry, opponent.routeS, maxLateralAccel, opponent.maxSpeedMps);
    let targetSpeed = Math.min(targetCurveSpeed, trafficSpeedLimit, opponent.maxSpeedMps);
    const consistencyWobble = (1 - settings.speedConsistency)
      * (0.35 + 0.65 * Math.abs(Math.sin(opponent.elapsedSeconds * 0.71 + (opponent.id.length * 0.37)))) * 0.08;
    targetSpeed *= 1 - consistencyWobble;

    // Difficulty-specific reaction delay is applied to target-speed changes, not to top speed.
    const response = 1 - Math.exp(-dt / Math.max(0.055, settings.reactionSeconds));
    const urgentTrafficBrake = Boolean(aheadTraffic && aheadTraffic.gapM < 18
      && trafficSpeedLimit < opponent.controlSpeedTargetMps);
    if (urgentTrafficBrake) {
      // Braking for a closing vehicle is immediate; reaction delay applies to
      // normal pace changes, not to a collision-avoidance demand.
      opponent.controlSpeedTargetMps = Math.min(opponent.controlSpeedTargetMps, trafficSpeedLimit);
    } else {
      opponent.controlSpeedTargetMps += (targetSpeed - opponent.controlSpeedTargetMps) * response;
    }
    targetSpeed = opponent.controlSpeedTargetMps;
    opponent.targetSpeedMps = targetSpeed;

    // Controlled, seeded mistakes occasionally unsettle the car; steering and speed recover progressively.
    if (opponent.elapsedSeconds >= opponent.nextMistakeAtSeconds && opponent.mistakeTimer <= 0) {
      let random = seededRandom(opponent.randomState);
      opponent.randomState = random.state;
      const sign = random.value < 0.5 ? -1 : 1;
      random = seededRandom(opponent.randomState);
      opponent.randomState = random.state;
      opponent.spinning = random.value < settings.spinChance;
      opponent.headingErrorRad = sign * (opponent.spinning ? 1.85 : settings.mistakeHeadingRad);
      opponent.mistakeTimer = settings.mistakeDurationSeconds * (opponent.spinning ? 1.65 : 1);
      random = seededRandom(opponent.randomState);
      opponent.randomState = random.state;
      opponent.nextMistakeAtSeconds = opponent.elapsedSeconds + settings.mistakeIntervalSeconds * (0.72 + random.value * 0.72);
      opponent.status = "RECOVERING";
    }
    if (opponent.mistakeTimer > 0) {
      opponent.mistakeTimer = Math.max(0, opponent.mistakeTimer - dt);
      targetSpeed *= opponent.spinning ? 0.34 : settings.mistakeSpeedScale;
      const correction = clamp(-opponent.headingErrorRad * (opponent.spinning ? 1.65 : 1.25), -0.72, 0.72);
      targetSteering = clamp(targetSteering + correction, -1, 1);
      opponent.headingErrorRad *= Math.exp(opponent.spinning ? -1.45 * dt : -2.1 * dt);
      opponent.recovery = true;
      if (opponent.mistakeTimer <= 0) opponent.spinning = false;
    } else {
      opponent.headingErrorRad *= Math.exp(-5.0 * dt);
      opponent.spinning = false;
      opponent.recovery = Math.abs(opponent.headingErrorRad) > 0.04;
    }

    // Road departure recovery reduces speed and returns the car toward the generated centreline.
    const located = locateOnRoute(geometry, opponent.x, opponent.z);
    if (located && located.distance > roadHalf - 0.65) {
      opponent.recovery = true;
      opponent.targetLaneOffsetM = 0;
      targetSpeed = Math.min(targetSpeed, 12);
      const recoveryTarget = pointAtRouteDistance(geometry, opponent.routeS + 5);
      if (recoveryTarget) {
        const recoveryHeading = Math.atan2(recoveryTarget.x - opponent.x, recoveryTarget.z - opponent.z);
        targetSteering = clamp(wrapAngle(recoveryHeading - opponent.heading) * 1.8, -1, 1);
      }
    }

    const currentSpeed = opponent.speedMps;
    const speedError = targetSpeed - currentSpeed;
    const powerLimitedAccel = Math.min(opponent.maxAccelerationMps2, peakPower / (mass * Math.max(8, currentSpeed)));
    const gripLimitedAccel = maxLateralAccel * 0.76;
    const maxAccel = Math.max(1.1, Math.min(powerLimitedAccel, gripLimitedAccel));
    const maxBrake = Math.max(3.0, opponent.maxBrakingMps2 * wetGripScale * settings.brakingConfidence);
    let desiredAcceleration = clamp(speedError * 1.25, -maxBrake, maxAccel);
    if (aheadTraffic && aheadTraffic.gapM < 9) desiredAcceleration = Math.min(desiredAcceleration, -1.2);
    opponent.throttle = desiredAcceleration > 0 ? clamp(desiredAcceleration / maxAccel, 0, 1) : 0;
    opponent.brake = desiredAcceleration < 0 ? clamp(-desiredAcceleration / maxBrake, 0, 1) : 0;
    opponent.speedMps = clamp(currentSpeed + (opponent.throttle * maxAccel - opponent.brake * maxBrake) * dt, 0, opponent.maxSpeedMps);

    const steeringResponse = 1 - Math.exp(-settings.steeringResponse * dt);
    opponent.steering += (targetSteering - opponent.steering) * steeringResponse;
    const expectedHeading = routeHeading(sample);
    const curvatureSteer = Math.atan(wheelbase * curvature);
    // The route chainage is the stable distant-AI movement integrator; look-ahead steering controls
    // the chassis/wheel presentation while lane changes and mistakes remain visible in world space.
    opponent.heading = expectedHeading + clamp(opponent.headingErrorRad + opponent.steering * curvatureSteer * 0.12, -0.65, 0.65);
    const progressStep = Math.max(0, opponent.speedMps) * dt;
    opponent.routeS = wrapDistance(opponent.routeS + progressStep, field.trackLengthM);
    opponent.distanceTravelledM += progressStep;
    opponent.progressM = opponent.distanceTravelledM;
    const newSample = pointAtRouteDistance(geometry, opponent.routeS);
    const newPose = roadPointWithOffset(newSample, opponent.laneOffsetM);
    opponent.x = newPose.x;
    opponent.z = newPose.z;
    opponent.heading = routeHeading(newSample) + clamp(opponent.headingErrorRad, -0.65, 0.65);
    opponent.status = opponent.recovery ? "RECOVERING" : aheadTraffic && aheadTraffic.gapM < 30 ? "RACING / OVERTAKING" : "RACING";
    opponent.gear = chooseGear(opponent, opponent.speedMps, config);
    for (let wheel = 0; wheel < 4; wheel += 1) {
      opponent.wheelAngles[wheel] -= (opponent.speedMps / opponent.wheelRadiusM[wheel]) * dt;
    }
    if (!field.continuous && opponent.distanceTravelledM >= field.trackLengthM * field.lapCount) {
      opponent.finished = true;
      opponent.finishedAtSeconds = field.elapsedSeconds;
      opponent.status = "FINISHED";
      opponent.throttle = 0;
    }
  }

  const playerProgress = Math.max(0, Number(player?.progressM) || 0);
  const standings = [
    ...field.opponents.map(opponent => ({ id: opponent.id, progressM: opponent.progressM, finished: opponent.finished, finishedAtSeconds: opponent.finishedAtSeconds, player: false })),
    { id: "player", progressM: playerProgress, finished: Boolean(player?.finished), finishedAtSeconds: player?.finishedAtSeconds ?? null, player: true },
  ].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return (a.finishedAtSeconds ?? Infinity) - (b.finishedAtSeconds ?? Infinity);
    return b.progressM - a.progressM;
  });
  field.standings = standings;
  field.playerPosition = Math.max(1, standings.findIndex(item => item.player) + 1);
  if (field.opponents.every(opponent => opponent.finished)) field.phase = "finished";
  return field;
}

export function stopAiRaceField(field) {
  if (!field) return null;
  field.phase = "stopped";
  for (const opponent of field.opponents) {
    opponent.throttle = 0;
    opponent.brake = 1;
    opponent.status = "STOPPED";
  }
  return field;
}
