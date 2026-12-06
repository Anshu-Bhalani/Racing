import { locateOnRoute } from "../map/js/navigation/minimap.js";

export const SOLO_RACE_MODES = Object.freeze([
  "free-drive",
  "practice",
  "time-trial",
  "circuit-race",
  "hot-lap-challenge",
]);

const CHECKPOINT_COUNT = 12;
const SAMPLE_INTERVAL_MS = 50;
const MIN_VALID_LAP_RATIO = 0.85;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = value => Number.isFinite(Number(value));

function normaliseMode(value) {
  return SOLO_RACE_MODES.includes(value) ? value : "free-drive";
}

function pointAtRouteDistance(geometry, distanceM) {
  const points = geometry?.points;
  const cumulative = geometry?.cumulative;
  if (!Array.isArray(points) || points.length < 2 || !Array.isArray(cumulative) || cumulative.length !== points.length) return null;
  const total = Math.max(0, Number(geometry.length) || 0);
  if (!(total > 0)) return null;
  const target = ((Number(distanceM) % total) + total) % total;
  for (let index = 0; index < points.length - 1; index += 1) {
    const startS = Number(cumulative[index]);
    const endS = Number(cumulative[index + 1]);
    if (target > endS && index < points.length - 2) continue;
    const span = Math.max(1e-9, endS - startS);
    const t = clamp((target - startS) / span, 0, 1);
    const a = points[index];
    const b = points[index + 1];
    const dx = Number(b.x) - Number(a.x);
    const dz = Number(b.z) - Number(a.z);
    const magnitude = Math.hypot(dx, dz) || 1;
    return {
      x: Number(a.x) + dx * t,
      z: Number(a.z) + dz * t,
      tx: dx / magnitude,
      tz: dz / magnitude,
    };
  }
  return null;
}

function resolveStartLine(geometry, offsetM = 0) {
  const offset = Math.max(0, Number(offsetM) || 0);
  const sampled = offset > 0 ? pointAtRouteDistance(geometry, offset) : null;
  const point = sampled || (geometry?.start && finite(geometry.start.x) && finite(geometry.start.z)
    ? geometry.start
    : geometry?.points?.[0]);
  if (!point) return null;
  const next = geometry?.points?.[1] || point;
  let tx = Number(point.tx);
  let tz = Number(point.tz);
  if (!Number.isFinite(tx) || !Number.isFinite(tz) || Math.hypot(tx, tz) < 1e-6) {
    tx = Number(next.x) - Number(point.x);
    tz = Number(next.z) - Number(point.z);
  }
  const magnitude = Math.hypot(tx, tz) || 1;
  return { x: Number(point.x), z: Number(point.z), tx: tx / magnitude, tz: tz / magnitude };
}

function lineCoordinates(startLine, position) {
  const dx = position.x - startLine.x;
  const dz = position.z - startLine.z;
  return {
    along: dx * startLine.tx + dz * startLine.tz,
    lateral: dx * -startLine.tz + dz * startLine.tx,
  };
}

function routeDelta(previousS, currentS, trackLength) {
  let delta = currentS - previousS;
  if (delta > trackLength * 0.5) delta -= trackLength;
  else if (delta < -trackLength * 0.5) delta += trackLength;
  return delta;
}

function samplePose(sample, timeMs) {
  return {
    t: Math.max(0, Number(timeMs) || 0),
    x: Number(sample.x) || 0,
    y: Number(sample.y) || 0,
    z: Number(sample.z) || 0,
    heading: Number(sample.heading) || 0,
    speedMps: Number(sample.speedMps) || 0,
    pitch: Number(sample.pitch) || 0,
    roll: Number(sample.roll) || 0,
    steeringAngleRad: Number(sample.steeringAngleRad) || 0,
    wheelAngles: Array.isArray(sample.wheelAngles) ? sample.wheelAngles.map(value => Number(value) || 0) : [],
  };
}

function addLapSample(session, sample, nowMs, force = false) {
  if (!sample || !finite(sample.x) || !finite(sample.z)) return;
  if (!force && nowMs - session.lastSampleAtMs < SAMPLE_INTERVAL_MS) return;
  const t = Math.max(0, nowMs - session.currentLapStartedAtMs);
  const pose = samplePose(sample, t);
  const samples = session.currentLapSamples;
  const last = samples.at(-1);
  if (last && t <= last.t) return;
  samples.push(pose);
  session.lastSampleAtMs = nowMs;
}

function invalidateLap(session, reason) {
  if (!session.currentLapStarted || session.lapInvalidReasons.includes(reason)) return;
  session.lapValid = false;
  session.lapInvalidReasons.push(reason);
}

function beginLap(session, sample, nowMs) {
  session.currentLapStarted = true;
  session.currentLapStartedAtMs = nowMs;
  session.currentLapDistanceM = 0;
  session.nextCheckpointIndex = 1;
  session.sectorBoundaryTimesMs = [];
  session.lapValid = true;
  session.lapInvalidReasons = [];
  session.currentLapSamples = [];
  session.lastSampleAtMs = nowMs - SAMPLE_INTERVAL_MS;
  addLapSample(session, sample, nowMs, true);
}

function finishLap(session, nowMs) {
  const durationMs = Math.max(0, nowMs - session.currentLapStartedAtMs);
  if (session.currentLapDistanceM < session.trackLengthM * MIN_VALID_LAP_RATIO) {
    invalidateLap(session, "incomplete-lap");
  }
  if (session.nextCheckpointIndex <= CHECKPOINT_COUNT - 1) {
    invalidateLap(session, "missing-checkpoint");
  }
  const valid = session.lapValid && durationMs > 0;
  const boundaryA = session.sectorBoundaryTimesMs[0] ?? null;
  const boundaryB = session.sectorBoundaryTimesMs[1] ?? null;
  const sectorTimesMs = boundaryA !== null && boundaryB !== null
    ? [boundaryA, Math.max(0, boundaryB - boundaryA), Math.max(0, durationMs - boundaryB)]
    : [];
  const lap = {
    lapNumber: session.completedLaps + 1,
    durationMs,
    valid,
    invalidReasons: [...session.lapInvalidReasons],
    sectorTimesMs,
    distanceM: session.currentLapDistanceM,
    samples: session.currentLapSamples.map(sample => ({ ...sample })),
  };
  session.completedLaps += 1;
  session.previousLap = lap;
  session.previousLapMs = durationMs;
  if (valid && (session.bestLapMs === null || durationMs < session.bestLapMs)) {
    session.bestLapMs = durationMs;
    session.bestLap = lap;
  }
  return lap;
}

/** Create an isolated single-player race session. Multiplayer race state is not used here. */
export function createSoloRaceSession({
  mode = "free-drive",
  lapCount = 3,
  geometry,
  vehicleId = "laferrari",
  circuitId = "generated-circuit",
  trackSeed = null,
  ghostEnabled = true,
  startPosition = null,
  startLineOffsetM = 0,
  nowMs = 0,
} = {}) {
  const selectedMode = normaliseMode(mode);
  const trackLengthM = Number(geometry?.length) || 0;
  if (selectedMode !== "free-drive" && (!geometry?.closed || !(trackLengthM > 10) || !Array.isArray(geometry.points) || geometry.points.length < 3)) {
    throw new TypeError("A closed generated circuit is required for solo racing modes.");
  }
  const laps = clamp(Math.round(Number(lapCount) || 3), 1, 20);
  const initialPosition = startPosition && finite(startPosition.x) && finite(startPosition.z)
    ? { x: Number(startPosition.x), z: Number(startPosition.z) }
    : geometry?.spawn ? { x: Number(geometry.spawn.x), z: Number(geometry.spawn.z) } : { x: 0, z: 0 };
  const located = geometry && geometry.points ? locateOnRoute(geometry, initialPosition.x, initialPosition.z) : null;
  return {
    mode: selectedMode,
    phase: selectedMode === "free-drive" ? "free-drive" : "ready",
    vehicleId: String(vehicleId || "laferrari"),
    circuitId: String(circuitId || "generated-circuit"),
    trackSeed: trackSeed === null || trackSeed === undefined ? null : Number(trackSeed) >>> 0,
    lapCount: selectedMode === "hot-lap-challenge" ? 1 : laps,
    trackLengthM,
    roadWidthM: Math.max(3.5, Number(geometry?.roadWidth) || 10),
    startLine: selectedMode === "free-drive" ? null : resolveStartLine(geometry, startLineOffsetM),
    startLineOffsetM: Math.max(0, Number(startLineOffsetM) || 0),
    startPosition: initialPosition,
    previousPosition: initialPosition,
    previousS: located?.s ?? 0,
    previousLineAlong: null,
    lastUpdateAtMs: Number(nowMs) || 0,
    startedAtMs: null,
    finishedAtMs: null,
    raceElapsedMs: 0,
    completedLaps: 0,
    currentLapStarted: false,
    currentLapStartedAtMs: null,
    currentLapDistanceM: 0,
    nextCheckpointIndex: 1,
    sectorBoundaryTimesMs: [],
    lapValid: true,
    lapInvalidReasons: [],
    currentLapSamples: [],
    lastSampleAtMs: 0,
    previousLap: null,
    previousLapMs: null,
    bestLap: null,
    bestLapMs: null,
    ghostEnabled: Boolean(ghostEnabled),
    ghostSamples: [],
    status: selectedMode === "free-drive" ? "Free drive" : "Waiting for start lights",
    lastLocated: located,
  };
}

/** Start timing on green; the lap clock itself begins when the car crosses the route start line. */
export function startSoloRaceSession(session, nowMs = 0) {
  if (!session || session.mode === "free-drive" || session.phase === "finished") return session;
  session.phase = "running";
  session.startedAtMs = Number(nowMs) || 0;
  session.lastUpdateAtMs = Number(nowMs) || 0;
  session.status = "Race started · approach the start/finish line";
  return session;
}

/** Update one single-player sample and return zero or more lap events. */
export function updateSoloRaceSession(session, geometry, sample, nowMs = 0) {
  if (!session || session.phase !== "running" || session.mode === "free-drive") return [];
  if (!sample || !finite(sample.x) || !finite(sample.z)) return [];
  const located = locateOnRoute(geometry, Number(sample.x), Number(sample.z));
  if (!located) return [];
  const timestamp = Number(nowMs) || session.lastUpdateAtMs;
  const dt = Math.max(0, Math.min(0.5, (timestamp - session.lastUpdateAtMs) / 1000));
  const previous = session.previousPosition;
  const dx = Number(sample.x) - previous.x;
  const dz = Number(sample.z) - previous.z;
  const worldDistance = Math.hypot(dx, dz);
  const velocityX = finite(sample.velocityX) ? Number(sample.velocityX) : 0;
  const velocityZ = finite(sample.velocityZ) ? Number(sample.velocityZ) : 0;
  const velocityMagnitude = Math.hypot(velocityX, velocityZ);
  const speedMps = Math.max(Math.abs(Number(sample.speedMps) || 0), velocityMagnitude);
  const maxPlausibleDistance = Math.max(3.5, speedMps * dt * 2.8 + 1.25);
  const plausibleMovement = worldDistance <= maxPlausibleDistance;
  const delta = routeDelta(session.previousS, located.s, session.trackLengthM);
  const roadLimit = Math.max(1.0, session.roadWidthM * 0.5 - 1.0 + 0.25);
  const offRoad = located.distance > roadLimit;
  const routeVelocity = velocityMagnitude > 1.8
    ? velocityX * located.tx + velocityZ * located.tz
    : 0;
  const wrongWay = routeVelocity < -1.8 || (Math.abs(delta) > 0.15 && delta < -0.15 && speedMps > 1.8);

  if (session.currentLapStarted) {
    if (offRoad) invalidateLap(session, "left-road");
    if (wrongWay) invalidateLap(session, "wrong-way");
    if (!plausibleMovement) invalidateLap(session, "invalid-shortcut");
    if (delta > maxPlausibleDistance * 1.6) invalidateLap(session, "missed-checkpoint");

    if (delta > 0 && plausibleMovement) {
      const previousDistance = session.currentLapDistanceM;
      session.currentLapDistanceM += delta;
      let crossedCount = 0;
      while (session.nextCheckpointIndex < CHECKPOINT_COUNT
        && session.currentLapDistanceM >= session.trackLengthM * session.nextCheckpointIndex / CHECKPOINT_COUNT) {
        crossedCount += 1;
        const checkpointIndex = session.nextCheckpointIndex;
        if (checkpointIndex === 4 || checkpointIndex === 8) {
          session.sectorBoundaryTimesMs.push(Math.max(0, timestamp - session.currentLapStartedAtMs));
        }
        session.nextCheckpointIndex += 1;
      }
      if (crossedCount > 1 || (previousDistance < session.currentLapDistanceM - session.trackLengthM / CHECKPOINT_COUNT * 1.1 && crossedCount === 0)) {
        invalidateLap(session, "missed-checkpoint");
      }
    }
    addLapSample(session, sample, timestamp);
  }

  const previousLine = session.startLine ? lineCoordinates(session.startLine, previous) : null;
  const currentLine = session.startLine ? lineCoordinates(session.startLine, { x: Number(sample.x), z: Number(sample.z) }) : null;
  const crossedStartFinish = Boolean(previousLine && currentLine
    && previousLine.along < -0.03 && currentLine.along >= -0.03
    && currentLine.along - previousLine.along > 0
    && Math.abs(currentLine.lateral) <= session.roadWidthM * 0.5 + 1.0);

  const events = [];
  if (crossedStartFinish && plausibleMovement && !wrongWay) {
    if (!session.currentLapStarted) {
      beginLap(session, sample, timestamp);
      session.status = `LAP ${session.completedLaps + 1} STARTED`;
      events.push({ type: "lap-start", lapNumber: session.completedLaps + 1 });
    } else {
      const lap = finishLap(session, timestamp);
      events.push({ type: "lap-complete", lap });
      if (["time-trial", "circuit-race", "hot-lap-challenge"].includes(session.mode)
        && session.completedLaps >= session.lapCount) {
        session.phase = "finished";
        session.finishedAtMs = timestamp;
        session.raceElapsedMs = Math.max(0, timestamp - session.startedAtMs);
        session.status = "SESSION FINISHED";
        events.push({ type: "session-finished", completedLaps: session.completedLaps });
      } else {
        beginLap(session, sample, timestamp);
        session.status = `LAP ${session.completedLaps + 1} STARTED`;
        events.push({ type: "lap-start", lapNumber: session.completedLaps + 1 });
      }
    }
  }

  if (session.startedAtMs !== null) session.raceElapsedMs = Math.max(0, timestamp - session.startedAtMs);
  session.previousPosition = { x: Number(sample.x), z: Number(sample.z) };
  session.previousS = located.s;
  session.lastLocated = located;
  session.lastUpdateAtMs = timestamp;
  if (session.currentLapStarted) session.status = session.lapValid ? "VALID LAP" : `INVALID LAP · ${session.lapInvalidReasons.join(", ")}`;
  return events;
}

/** Mark a run as abandoned without converting the partial lap into a record. */
export function abandonSoloRaceSession(session, nowMs = 0) {
  if (!session || session.phase === "finished" || session.phase === "free-drive") return session;
  session.phase = "abandoned";
  session.finishedAtMs = Number(nowMs) || session.lastUpdateAtMs;
  session.status = session.currentLapStarted ? "SESSION ABANDONED · INCOMPLETE LAP" : "SESSION ABANDONED";
  session.currentLapSamples = [];
  return session;
}

/** Interpolate a saved best-lap ghost pose at lap-relative elapsed time. */
export function interpolateGhostPose(samples, elapsedMs) {
  if (!Array.isArray(samples) || !samples.length || !Number.isFinite(Number(elapsedMs))) return null;
  const time = Math.max(0, Number(elapsedMs));
  if (time < samples[0].t || time > samples.at(-1).t) return null;
  let low = 0;
  let high = samples.length - 1;
  while (low < high - 1) {
    const mid = (low + high) >> 1;
    if (samples[mid].t <= time) low = mid;
    else high = mid;
  }
  const a = samples[low];
  const b = samples[high];
  const span = Math.max(1e-6, b.t - a.t);
  const t = clamp((time - a.t) / span, 0, 1);
  const headingDelta = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
  return {
    x: a.x + (b.x - a.x) * t,
    y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * t,
    z: a.z + (b.z - a.z) * t,
    heading: a.heading + headingDelta * t,
    speedMps: (a.speedMps || 0) + ((b.speedMps || 0) - (a.speedMps || 0)) * t,
    pitch: (a.pitch || 0) + ((b.pitch || 0) - (a.pitch || 0)) * t,
    roll: (a.roll || 0) + ((b.roll || 0) - (a.roll || 0)) * t,
    steeringAngleRad: (a.steeringAngleRad || 0) + ((b.steeringAngleRad || 0) - (a.steeringAngleRad || 0)) * t,
    wheelAngles: (Array.isArray(a.wheelAngles) ? a.wheelAngles : []).map((angle, index) => {
      const target = Number(b.wheelAngles?.[index]) || 0;
      const delta = Math.atan2(Math.sin(target - angle), Math.cos(target - angle));
      return angle + delta * t;
    }),
  };
}

export function createSoloRaceRecordKey(vehicleId, circuitId) {
  const vehicle = encodeURIComponent(String(vehicleId || "unknown"));
  const circuit = encodeURIComponent(String(circuitId || "unknown"));
  return `fp-solo-race-record-v1:${vehicle}:${circuit}`;
}

export function createSoloGhostKey(vehicleId, circuitId) {
  const vehicle = encodeURIComponent(String(vehicleId || "unknown"));
  const circuit = encodeURIComponent(String(circuitId || "unknown"));
  return `fp-solo-race-ghost-v1:${vehicle}:${circuit}`;
}
