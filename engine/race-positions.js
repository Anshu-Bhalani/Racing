import { locateOnRoute } from "../map/js/navigation/minimap.js";

/** Create a per-driver progress tracker at the car's current grid position. */
export function createRaceProgressTracker(geometry, position, now = 0) {
  if (!geometry || !position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) return null;
  const located = locateOnRoute(geometry, position.x, position.z);
  if (!located) return null;
  const trackLength = Math.max(1, Number(geometry.length) || 1);
  const finishLineS = Number.isFinite(Number(geometry.startFinishS))
    ? ((Number(geometry.startFinishS) % trackLength) + trackLength) % trackLength
    : 0;
  // Express the initial grid position relative to the painted start/finish
  // stripe. Grid cars normally begin a few metres before zero, so their value
  // is negative until they pass the line after the green light.
  let startProgressM = located.s - finishLineS;
  if (startProgressM > trackLength * 0.5) startProgressM -= trackLength;
  else if (startProgressM < -trackLength * 0.5) startProgressM += trackLength;
  return {
    previousS: located.s,
    progress: 0,
    startProgressM,
    finishLineS,
    lastAt: Number(now) || 0,
    lastX: position.x,
    lastZ: position.z,
  };
}

/**
 * Add signed distance travelled along the closed circuit. Chainage wrap at the
 * start/finish is unwrapped, so crossing the line adds progress rather than
 * sending a driver back to the bottom of the order. Reversing reduces progress.
 */
export function updateRaceProgressTracker(tracker, geometry, position, now = 0) {
  if (!tracker || !geometry?.length || !position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) {
    return tracker?.progress || 0;
  }
  const located = locateOnRoute(geometry, position.x, position.z);
  if (!located) return tracker.progress;

  let delta = located.s - tracker.previousS;
  const halfLap = geometry.length * 0.5;
  if (delta > halfLap) delta -= geometry.length;
  else if (delta < -halfLap) delta += geometry.length;

  const timestamp = Number(now) || tracker.lastAt;
  const elapsedSeconds = Math.max(0, Math.min(1, (timestamp - tracker.lastAt) / 1000));
  const worldDistance = Math.hypot(position.x - tracker.lastX, position.z - tracker.lastZ);
  // Ignore impossible location jumps (for example, a reset/teleport) instead
  // of granting an accidental lap. Normal driving at the speed limit passes.
  const maxPlausibleDistance = Math.max(8, Math.abs(Number(position.speed) || 0) * elapsedSeconds * 2.5 + 4);
  if (worldDistance <= maxPlausibleDistance && Math.abs(delta) <= maxPlausibleDistance * 1.5) {
    tracker.progress += delta;
  }

  tracker.previousS = located.s;
  tracker.lastAt = timestamp;
  tracker.lastX = position.x;
  tracker.lastZ = position.z;
  return tracker.progress;
}

/** Sort the active room roster by distance actually travelled around the track. */
export function rankRaceParticipants(participants) {
  return [...(participants || [])].sort((a, b) => {
    const aFinished = a?.finished === true && Number.isFinite(a.finishTimeMs) && a.finishTimeMs >= 0;
    const bFinished = b?.finished === true && Number.isFinite(b.finishTimeMs) && b.finishTimeMs >= 0;
    if (aFinished !== bFinished) return aFinished ? -1 : 1;
    if (aFinished && bFinished && a.finishTimeMs !== b.finishTimeMs) return a.finishTimeMs - b.finishTimeMs;
    const gap = (Number(b.progress) || 0) - (Number(a.progress) || 0);
    if (!aFinished && Math.abs(gap) > 0.35) return gap;
    const slotGap = (Number(a.slot) || 0) - (Number(b.slot) || 0);
    return slotGap || String(a.id || "").localeCompare(String(b.id || ""));
  }).map((participant, index) => ({ ...participant, position: index + 1 }));
}
