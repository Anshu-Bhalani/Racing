const finiteNonNegative = value => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** A driver is classified only after their own replicated profile contains a valid finish time. */
export function hasValidRaceFinish(profile) {
  return Boolean(profile?.finished === true && finiteNonNegative(profile.finishTimeMs));
}

/**
 * Return true when every driver who started has either finished or left the room.
 * A disconnected driver is classified as DNF so a single dropped connection does
 * not leave the remaining players waiting forever for a results screen.
 */
export function areMultiplayerRaceResultsComplete(participantIds, profiles, departedUsers = []) {
  const ids = Array.from(new Set((participantIds || []).filter(id => typeof id === "string" && id.length)));
  if (!ids.length) return false;
  const departed = departedUsers instanceof Set ? departedUsers : new Set(departedUsers || []);
  return ids.every(id => hasValidRaceFinish(profiles?.[id]) || departed.has(id));
}

/**
 * Build the same deterministic classification on every client from replicated
 * driver profiles. Finishers sort by elapsed time; disconnected drivers follow
 * as DNF, ordered by their original grid slot and stable user ID.
 */
export function buildMultiplayerRaceResults(participantIds, profiles, departedUsers = [], snapshots = new Map()) {
  const departed = departedUsers instanceof Set ? departedUsers : new Set(departedUsers || []);
  const snapshotFor = id => snapshots instanceof Map ? snapshots.get(id) || {} : snapshots?.[id] || {};
  const entries = Array.from(new Set((participantIds || []).filter(id => typeof id === "string" && id.length))).map(id => {
    const profile = profiles?.[id] || {};
    const snapshot = snapshotFor(id);
    const source = { ...snapshot, ...profile };
    const finished = hasValidRaceFinish(source);
    return {
      id,
      name: String(source.name || snapshot.name || "Driver").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 22) || "Driver",
      modelId: source.modelId === "porsche992" ? "porsche992" : "laferrari",
      color: /^#[0-9a-f]{6}$/i.test(source.color || "") ? source.color : "#8ca3b2",
      slot: Number.isInteger(source.spawnSlot) ? source.spawnSlot : Number.isInteger(snapshot.spawnSlot) ? snapshot.spawnSlot : 99,
      finished,
      finishTimeMs: finished ? Math.round(source.finishTimeMs) : null,
      status: finished ? "FINISHED" : departed.has(id) ? "DNF" : "RACING",
    };
  });
  entries.sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished && a.finishTimeMs !== b.finishTimeMs) return a.finishTimeMs - b.finishTimeMs;
    return a.slot - b.slot || a.id.localeCompare(b.id);
  });
  let place = 0;
  return entries.map(entry => ({ ...entry, position: entry.finished ? ++place : null }));
}
