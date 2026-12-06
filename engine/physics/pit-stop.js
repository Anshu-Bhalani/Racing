/**
 * Runtime single-player pit lane and pit service state. The lane is derived
 * from the generated route's straightest 180 m window and kept inside the
 * existing asphalt corridor, so generator seeds/layout hashes are untouched.
 */
import { locateOnRoute } from '../../map/js/navigation/minimap.js';
import { addFuel, replaceTyres } from './endurance.js';
import { repairCollisionDamageState } from './collision-damage.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const smoothstep = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

function routePointAt(geometry, distanceM) {
  const points = geometry?.points;
  const cumulative = geometry?.cumulative;
  if (!Array.isArray(points) || points.length < 2 || !Array.isArray(cumulative) || cumulative.length !== points.length) return null;
  const length = Math.max(0, finite(geometry.length));
  if (!(length > 0)) return null;
  const s = ((distanceM % length) + length) % length;
  let index = 0;
  while (index < cumulative.length - 2 && cumulative[index + 1] < s) index++;
  const startS = finite(cumulative[index]);
  const endS = finite(cumulative[index + 1]);
  const t = clamp((s - startS) / Math.max(1e-8, endS - startS), 0, 1);
  const a = points[index], b = points[index + 1];
  const dx = finite(b.x) - finite(a.x), dz = finite(b.z) - finite(a.z);
  const lengthSegment = Math.hypot(dx, dz) || 1;
  return { x: finite(a.x) + dx * t, z: finite(a.z) + dz * t, tx: dx / lengthSegment, tz: dz / lengthSegment, s };
}

function angleBetween(a, b) {
  const dot = clamp(a.tx * b.tx + a.tz * b.tz, -1, 1);
  return Math.acos(dot);
}

function offsetAtDistance(distanceFromEntry, parallelLengthM, laneOffsetM, transitionM) {
  if (distanceFromEntry < transitionM) return laneOffsetM * smoothstep(distanceFromEntry / transitionM);
  const exitStart = parallelLengthM - transitionM;
  if (distanceFromEntry > exitStart) return laneOffsetM * (1 - smoothstep((distanceFromEntry - exitStart) / transitionM));
  return laneOffsetM;
}

/** Build pit access next to the existing start/finish straight without editing track geometry. */
export function createPitLaneLayout(geometry, {
  laneWidthM = 3.4,
  parallelLengthM = 180,
  transitionLengthM = 24,
  pitSpeedLimitKmh = 60,
  startReferenceS = 0
} = {}) {
  const lengthM = Math.max(0, finite(geometry?.length));
  if (!geometry?.closed || lengthM < 260 || !Array.isArray(geometry.points) || geometry.points.length < 4 || !Array.isArray(geometry.cumulative)) return null;
  const routeWidth = Math.max(6, finite(geometry.roadWidth, 11.4));
  const width = clamp(laneWidthM, 2.8, Math.max(2.8, routeWidth * 0.42));
  const parallel = clamp(parallelLengthM, 120, Math.min(220, lengthM * 0.45));
  const transition = clamp(transitionLengthM, 16, parallel * 0.22);
  const maxStart = Math.max(0, lengthM - parallel - 5);
  let best = null;
  const scanStep = Math.max(15, Math.min(35, lengthM / 160));
  const sampleStride = parallel / 5;
  for (let candidate = 0; candidate <= maxStart; candidate += scanStep) {
    const tangents = [];
    for (let index = 0; index <= 5; index++) {
      const point = routePointAt(geometry, candidate + index * sampleStride);
      if (point) tangents.push(point);
    }
    if (tangents.length < 6) continue;
    let bendScore = 0;
    for (let index = 1; index < tangents.length; index++) bendScore += angleBetween(tangents[index - 1], tangents[index]);
    const fromStart = Math.min(Math.abs(candidate - startReferenceS), Math.abs(lengthM - candidate + startReferenceS));
    const score = bendScore + fromStart * 0.000018;
    if (!best || score < best.score) best = { startS: candidate, score };
  }
  if (!best) return null;
  const entryS = best.startS + 4;
  const exitS = entryS + parallel;
  const laneOffsetM = clamp(routeWidth * 0.5 - width * 0.5 - 0.22, 2.1, routeWidth * 0.5 - 0.18);
  const pitBoxS = entryS + parallel * 0.63;
  const centreAt = (s) => {
    const route = routePointAt(geometry, s);
    if (!route) return null;
    const offset = offsetAtDistance(s - entryS, parallel, laneOffsetM, transition);
    const rightX = route.tz, rightZ = -route.tx;
    return { x: route.x + rightX * offset, z: route.z + rightZ * offset, tx: route.tx, tz: route.tz, offsetM: offset, s };
  };
  const pathPoints = [];
  for (let travelled = 0; travelled <= parallel; travelled += 4) {
    const point = centreAt(entryS + travelled);
    if (point) pathPoints.push(point);
  }
  if (pathPoints.length < 2) return null;
  const pitBox = centreAt(pitBoxS);
  if (!pitBox) return null;
  return {
    version: 1,
    source: 'generated-route-runtime-pit-lane',
    laneWidthM: width,
    laneOffsetM,
    entryS,
    exitS,
    lengthM: parallel,
    transitionLengthM: transition,
    pitSpeedLimitMps: clamp(pitSpeedLimitKmh, 20, 80) / 3.6,
    pitSpeedLimitKmh: clamp(pitSpeedLimitKmh, 20, 80),
    pitBoxS,
    pitBox: { ...pitBox, headingRad: Math.atan2(pitBox.tx, pitBox.tz) },
    pathPoints
  };
}

export function getPitLanePosition(layout, geometry, position) {
  if (!layout || !geometry || !position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) return null;
  const located = locateOnRoute(geometry, position.x, position.z);
  const deltaS = located.s - layout.entryS;
  if (deltaS < 0 || deltaS > layout.lengthM) return { ...located, inLane: false, lateralM: 0 };
  const routeRightX = located.tz, routeRightZ = -located.tx;
  const lateralM = (position.x - located.x) * routeRightX + (position.z - located.z) * routeRightZ;
  const laneCentreOffset = offsetAtDistance(deltaS, layout.lengthM, layout.laneOffsetM, layout.transitionLengthM);
  const inLane = Math.abs(lateralM - laneCentreOffset) <= layout.laneWidthM * 0.5 + 0.35;
  return { ...located, lateralM, laneCentreOffset, inLane };
}

export function createPitStopState(layout = null) {
  return {
    phase: layout ? 'track' : 'inactive',
    inPitLane: false,
    requested: false,
    serviceActive: false,
    serviceComplete: false,
    serviceElapsedSeconds: 0,
    tyresComplete: false,
    serviceStatus: 'PIT CLOSED',
    brakeDemand: 0,
    throttleScale: 1,
    pitSpeedLimitMps: finite(layout?.pitSpeedLimitMps),
    lastBoxDistanceM: Infinity,
    lastServiceSummary: null
  };
}

export function requestPitStop(state) {
  if (!state || state.phase === 'inactive' || state.serviceComplete || state.requested) return false;
  state.serviceElapsedSeconds = 0;
  state.tyresComplete = false;
  state.lastServiceSummary = null;
  state.requested = true;
  state.serviceStatus = state.inPitLane ? 'PIT REQUESTED · STOP IN YOUR BOX' : 'PIT REQUESTED · ENTER PIT LANE';
  return true;
}

function inPitBox(layout, position) {
  const box = layout?.pitBox;
  if (!box || !position) return false;
  const dx = finite(position.x) - box.x;
  const dz = finite(position.z) - box.z;
  return Math.hypot(dx, dz) <= 4.1;
}

function serviceTyreSet(state, enduranceState, vehicleConfig, collisionDamageState) {
  if (!state.tyresComplete) {
    replaceTyres(enduranceState, vehicleConfig, enduranceState.selectedCompound);
    if (Array.isArray(collisionDamageState?.wheelDamage?.tyres)) collisionDamageState.wheelDamage.tyres = [0, 0, 0, 0];
    if (collisionDamageState?.categories) collisionDamageState.categories.tyres = 0;
    if (collisionDamageState?.categories) collisionDamageState.totalDamage = Math.min(100, Object.values(collisionDamageState.categories).reduce((sum, value) => sum + finite(value), 0));
    state.tyresComplete = true;
  }
}

/** Update entry detection, pit-speed control and stationary pit-box servicing. */
export function updatePitStopState(state, layout, geometry, {
  position,
  speedMps = 0,
  dtSeconds = 1 / 120,
  enduranceState,
  collisionDamageState,
  vehicleConfig,
  serviceOptions = { tyres: true, fuel: true, repairs: true }
} = {}) {
  if (!state || !layout || !enduranceState?.enabled) return state;
  const dt = clamp(finite(dtSeconds), 0, 0.1);
  const located = getPitLanePosition(layout, geometry, position);
  const wasInLane = state.inPitLane;
  state.inPitLane = Boolean(located?.inLane);
  state.pitSpeedLimitMps = layout.pitSpeedLimitMps;
  if (state.inPitLane && !wasInLane) state.phase = state.serviceComplete ? 'served' : 'pit-lane';
  if (!state.inPitLane && wasInLane) {
    state.phase = 'track';
    state.requested = false;
    state.serviceActive = false;
    state.serviceStatus = state.serviceComplete ? 'SERVICE COMPLETE · BACK ON TRACK' : 'PIT LANE EXITED';
    if (state.serviceComplete) state.serviceComplete = false;
    state.tyresComplete = false;
    state.serviceElapsedSeconds = 0;
  }
  const speed = Math.abs(finite(speedMps));
  const overspeed = state.inPitLane ? Math.max(0, speed - layout.pitSpeedLimitMps) : 0;
  state.brakeDemand = overspeed > 0.15 ? clamp(overspeed * 0.34, 0, 0.92) : 0;
  state.throttleScale = state.inPitLane && speed >= layout.pitSpeedLimitMps - 0.25 ? 0 : 1;

  const box = inPitBox(layout, position);
  state.lastBoxDistanceM = layout.pitBox && position ? Math.hypot(position.x - layout.pitBox.x, position.z - layout.pitBox.z) : Infinity;
  if (state.requested && state.inPitLane && box && speed < 0.85 && !state.serviceComplete) {
    state.serviceActive = true;
    state.phase = 'servicing';
  }
  if (!state.serviceActive) {
    if (state.requested) state.serviceStatus = state.inPitLane ? (box ? 'STOP TO START SERVICE' : 'FOLLOW PIT LANE TO YOUR BOX') : 'PIT REQUESTED · ENTER PIT LANE';
    else if (state.inPitLane) state.serviceStatus = `PIT LANE · ${Math.round(speed * 3.6)} / ${layout.pitSpeedLimitKmh} KM/H`;
    else state.serviceStatus = 'PIT READY';
    return state;
  }

  if (!box || speed >= 1.0) {
    state.serviceActive = false;
    state.phase = 'pit-lane';
    state.serviceStatus = 'SERVICE PAUSED · HOLD POSITION IN PIT BOX';
    return state;
  }
  state.serviceElapsedSeconds += dt;
  const summary = state.lastServiceSummary || { fuelAddedL: 0, tyresChanged: false, repairPoints: 0 };
  if (serviceOptions.fuel !== false && enduranceState.fuel.remainingL < enduranceState.fuel.capacityL) {
    const added = addFuel(enduranceState, enduranceState.fuel.refuelRateLps * dt);
    summary.fuelAddedL += added;
  }
  const tyreChangeSeconds = Math.max(0.5, finite(vehicleConfig?.endurance?.pit?.tyreChangeSeconds, 3.6));
  if (serviceOptions.tyres !== false && !state.tyresComplete && state.serviceElapsedSeconds >= tyreChangeSeconds) {
    serviceTyreSet(state, enduranceState, vehicleConfig, collisionDamageState);
    summary.tyresChanged = true;
  }
  if (serviceOptions.repairs !== false && collisionDamageState) {
    const repairRate = Math.max(0.1, finite(vehicleConfig?.endurance?.pit?.repairPointsPerSecond, 7.5));
    const repaired = repairCollisionDamageState(collisionDamageState, repairRate * dt);
    summary.repairPoints += repaired;
  }
  state.lastServiceSummary = summary;

  const fuelDone = serviceOptions.fuel === false || enduranceState.fuel.remainingL >= enduranceState.fuel.capacityL - 0.01;
  const tyresDone = serviceOptions.tyres === false || state.tyresComplete;
  const repairDone = serviceOptions.repairs === false || !collisionDamageState || Object.values(collisionDamageState.categories || {}).every(value => finite(value) < 0.05);
  if (fuelDone && tyresDone && repairDone) {
    state.serviceActive = false;
    state.serviceComplete = true;
    state.requested = false;
    state.phase = 'served';
    state.serviceStatus = `PIT SERVICE COMPLETE · ${state.serviceElapsedSeconds.toFixed(1)} S`;
  } else {
    const tasks = [
      serviceOptions.tyres !== false && !tyresDone ? 'TYRES' : '',
      serviceOptions.fuel !== false && !fuelDone ? 'FUEL' : '',
      serviceOptions.repairs !== false && !repairDone ? 'REPAIRS' : ''
    ].filter(Boolean);
    state.serviceStatus = `SERVICING ${tasks.join(' · ')} · ${state.serviceElapsedSeconds.toFixed(1)} S`;
  }
  return state;
}

/** Render-only lane/box path data is derived at runtime and never enters the route fingerprint. */
export function buildPitLaneLineData(layout, lineOffsetM = 0) {
  if (!layout?.pathPoints?.length) return [];
  return layout.pathPoints.map(point => ({
    x: point.x + point.tz * lineOffsetM,
    y: 0.025,
    z: point.z - point.tx * lineOffsetM
  }));
}
