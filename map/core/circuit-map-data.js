import { START_GRID_SPAWN_DISTANCE } from './track-component-geometry.js';

/**
 * Grand Prix circuit layout (pure maths, no rendering).
 *
 * The circuit is a closed ~2.25 km F1-style lap: a long start/finish straight,
 * a heavy-braking first corner, an S-chicane, a fast sweeper, a tight hairpin
 * and a run of esses back to the grid. Coordinates are metres on the x/z plane
 * (y is up). `heading` follows the simulator convention: forward = (sin h, cos h).
 *
 * Cross-section, measured from the centreline outwards:
 *   0 .. roadHalfWidth                      asphalt (modular-road-pack material)
 *   roadHalfWidth .. +kerbWidth             kerb strip (road-pack kerb material)
 *   kerb .. +gravelWidth                    gravel run-off (gravel GLB material)
 *   barrierOffset                           guardrail line (guardrail GLB)
 */

/** Centripetal Catmull-Rom control points, clockwise when viewed from above (x right, z down). */
export const CIRCUIT_CONTROL_POINTS = Object.freeze([
  [-262, 0], [-210, 0], [-120, 0], [0, 0], [120, 0], [190, 0], [245, 0], [305, 12], [348, 50],
  [362, 105], [352, 165], [332, 215], [352, 262], [395, 300], [425, 365], [390, 440], [300, 462],
  [200, 435], [110, 462], [40, 500], [-30, 520], [-92, 508], [-122, 455], [-112, 395], [-122, 340],
  [-170, 300], [-230, 280], [-278, 240], [-296, 185], [-312, 125], [-334, 72], [-324, 30],
  [-298, 8],
]);

const ROAD_HALF_WIDTH = 6; // 12 m wide, like a modern F1 circuit
const KERB_WIDTH = 0.9;
const GRAVEL_WIDTH = 6.5;

export const CIRCUIT_LAYOUT = Object.freeze({
  name: 'GRAND PRIX CIRCUIT',
  sampleSpacing: 2,
  roadHalfWidth: ROAD_HALF_WIDTH,
  kerbWidth: KERB_WIDTH,
  gravelWidth: GRAVEL_WIDTH,
  /** Edge of the paved surface plus kerb; beyond this the car is on gravel. */
  pavedHalfWidth: ROAD_HALF_WIDTH + KERB_WIDTH,
  barrierOffset: ROAD_HALF_WIDTH + KERB_WIDTH + GRAVEL_WIDTH + 0.2,
  /** The car centre is stopped this far before the guardrail. */
  driveableHalfWidth: ROAD_HALF_WIDTH + KERB_WIDTH + GRAVEL_WIDTH - 1.0,
  /**
   * Fraction of physics frames on the stony run-off that apply the engine's "blocked" slow-down.
   * Zero: the run-off keeps its unpaved look but drives exactly like asphalt (smooth, no braking).
   */
  gravelDragPerFrame: 0,
  startLineX: -40,
});

/** Centripetal Catmull-Rom through the closed control polygon. */
function catmullRomClosed(points, samplesPerSegment = 48, alpha = 0.5) {
  const n = points.length;
  const out = [];
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const t0 = 0;
    const t1 = t0 + dist(p0, p1) ** alpha;
    const t2 = t1 + dist(p1, p2) ** alpha;
    const t3 = t2 + dist(p2, p3) ** alpha;
    for (let k = 0; k < samplesPerSegment; k += 1) {
      const t = t1 + ((t2 - t1) * k) / samplesPerSegment;
      const mix = (a, b, ta, tb) => [
        ((tb - t) / (tb - ta)) * a[0] + ((t - ta) / (tb - ta)) * b[0],
        ((tb - t) / (tb - ta)) * a[1] + ((t - ta) / (tb - ta)) * b[1],
      ];
      const a1 = mix(p0, p1, t0, t1);
      const a2 = mix(p1, p2, t1, t2);
      const a3 = mix(p2, p3, t2, t3);
      const b1 = mix(a1, a2, t0, t2);
      const b2 = mix(a2, a3, t1, t3);
      out.push(mix(b1, b2, t1, t2));
    }
  }
  return out;
}

/** Evenly spaced (arc-length) closed centreline. The last point repeats the first. */
export function buildCircuitCenterline(spacing = CIRCUIT_LAYOUT.sampleSpacing) {
  const dense = catmullRomClosed(CIRCUIT_CONTROL_POINTS);
  dense.push(dense[0]);
  const cumulative = [0];
  for (let i = 1; i < dense.length; i += 1) {
    cumulative.push(cumulative[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  }
  const total = cumulative.at(-1);
  const count = Math.max(8, Math.round(total / spacing));
  const result = [];
  let cursor = 0;
  for (let i = 0; i < count; i += 1) {
    const d = (total * i) / count;
    while (cursor < cumulative.length - 2 && cumulative[cursor + 1] < d) cursor += 1;
    const span = cumulative[cursor + 1] - cumulative[cursor];
    const t = span > 0 ? (d - cumulative[cursor]) / span : 0;
    result.push({
      x: dense[cursor][0] + (dense[cursor + 1][0] - dense[cursor][0]) * t,
      z: dense[cursor][1] + (dense[cursor + 1][1] - dense[cursor][1]) * t,
    });
  }
  result.push({ x: result[0].x, z: result[0].z });
  return result;
}

export const CIRCUIT_CENTERLINE = Object.freeze(buildCircuitCenterline().map(point => Object.freeze(point)));

/**
 * Per-sample frames: position, unit tangent (tx,tz), right-hand normal (nx,nz) = (-tz, tx),
 * distance along the lap `s`, and signed curvature (positive = turning right).
 */
export function buildTrackFrames(route = CIRCUIT_CENTERLINE) {
  const pts = route.slice(0, -1);
  const n = pts.length;
  const frames = [];
  let s = 0;
  for (let i = 0; i < n; i += 1) {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    frames.push({ x: pts[i].x, z: pts[i].z, tx, tz, nx: -tz, nz: tx, s, curvature: 0 });
    s += Math.hypot(next.x - pts[i].x, next.z - pts[i].z);
  }
  for (let i = 0; i < n; i += 1) {
    const a = frames[(i - 1 + n) % n];
    const b = frames[(i + 1) % n];
    const ds = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    frames[i].curvature = (a.tx * b.tz - a.tz * b.tx) / ds;
  }
  frames.total = s;
  return frames;
}

export const CIRCUIT_FRAMES = buildTrackFrames();
export const CIRCUIT_LENGTH = CIRCUIT_FRAMES.total;

/** Frame at lap distance `s` (wraps around the lap). */
export function frameAt(distance, frames = CIRCUIT_FRAMES) {
  const total = frames.total;
  const wrapped = ((distance % total) + total) % total;
  const step = total / frames.length;
  return frames[Math.round(wrapped / step) % frames.length];
}

/** Contiguous bends (radius below `maxRadius`), merged and classified for signage and kerbs. */
export function detectCorners(frames = CIRCUIT_FRAMES, maxRadius = 140, minAngle = 0.5) {
  const n = frames.length;
  const flagged = frames.map(frame => Math.abs(frame.curvature) > 1 / maxRadius);
  let startIndex = flagged.indexOf(false);
  if (startIndex < 0) startIndex = 0;
  const runs = [];
  let current = null;
  for (let k = 0; k < n; k += 1) {
    const i = (startIndex + k) % n;
    if (flagged[i]) {
      if (!current) current = { indices: [] };
      current.indices.push(i);
    } else if (current) {
      runs.push(current);
      current = null;
    }
  }
  if (current) runs.push(current);

  const merged = [];
  for (const run of runs) {
    const last = merged.at(-1);
    const sign = Math.sign(frames[run.indices[0]].curvature);
    const lastSign = last ? Math.sign(frames[last.indices[0]].curvature) : 0;
    const gap = last ? frames[run.indices[0]].s - frames[last.indices.at(-1)].s : Infinity;
    if (last && gap >= 0 && gap < 24 && sign === lastSign) last.indices.push(...run.indices);
    else merged.push({ indices: [...run.indices] });
  }
  const ds = frames.total / n;
  return merged
    .map(run => {
      const slice = run.indices.map(i => frames[i]);
      const angle = slice.reduce((sum, f) => sum + f.curvature * ds, 0);
      const apex = slice.reduce((best, f) => (Math.abs(f.curvature) > Math.abs(best.curvature) ? f : best), slice[0]);
      return {
        startS: slice[0].s,
        endS: slice.at(-1).s,
        apexS: apex.s,
        direction: Math.sign(angle) || 1, // +1 right, -1 left
        angle: Math.abs(angle),
        minRadius: 1 / Math.abs(apex.curvature),
      };
    })
    .filter(corner => corner.angle >= minAngle)
    .sort((a, b) => a.startS - b.startS)
    .map((corner, index) => ({ id: `turn-${index + 1}`, ...corner }));
}

export const CIRCUIT_CORNERS = Object.freeze(detectCorners());

function pickStartFrame(frames) {
  let best = frames[0];
  let bestScore = Infinity;
  for (const f of frames) {
    if (Math.abs(f.tz) > 0.2 || f.tx < 0) continue; // on the +x running straight
    const score = Math.abs(f.x - CIRCUIT_LAYOUT.startLineX);
    if (score < bestScore) {
      best = f;
      bestScore = score;
    }
  }
  return best;
}

/** Start/finish line frame and the spawn point on the grid behind it. */
export const CIRCUIT_START = Object.freeze({ ...pickStartFrame(CIRCUIT_FRAMES) });

export const CIRCUIT_SPAWN = Object.freeze({
  // Keep the car close to the yellow start crossing instead of 14 m down the grid.
  x: CIRCUIT_START.x - CIRCUIT_START.tx * START_GRID_SPAWN_DISTANCE,
  z: CIRCUIT_START.z - CIRCUIT_START.tz * START_GRID_SPAWN_DISTANCE,
  heading: Math.atan2(CIRCUIT_START.tx, CIRCUIT_START.tz),
});

/** Painted turn arrows ahead of every real corner. */
export function planTurnArrows(corners = CIRCUIT_CORNERS) {
  const arrows = [];
  for (const corner of corners) {
    if (corner.angle < 0.6) continue;
    for (const lead of [95, 45]) {
      for (const lane of [-2.6, 2.6]) {
        arrows.push({ s: corner.startS - lead, lane, direction: corner.direction, corner: corner.id });
      }
    }
  }
  return arrows;
}

export const CIRCUIT_ARROWS = Object.freeze(planTurnArrows());

/** Nearest point on the route, plus the cross-track distance. */
export function nearestOnRoute(x, z, route = CIRCUIT_CENTERLINE) {
  let bestDistanceSquared = Infinity;
  let bestX = x;
  let bestZ = z;
  for (let i = 0; i < route.length - 1; i += 1) {
    const a = route[i];
    const b = route[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = dx * dx + dz * dz;
    if (lengthSquared < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSquared));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const distanceSquared = (x - px) ** 2 + (z - pz) ** 2;
    if (distanceSquared < bestDistanceSquared) {
      bestDistanceSquared = distanceSquared;
      bestX = px;
      bestZ = pz;
    }
  }
  return { px: bestX, pz: bestZ, distance: Math.sqrt(bestDistanceSquared) };
}

/**
 * Keep the vehicle centre in front of the guardrails. `surface` says whether the car is on the
 * asphalt/kerb ('road'), in the gravel run-off ('gravel') or has hit the barrier line ('barrier').
 */
export function constrainToCircuit(x, z, maxOffset = CIRCUIT_LAYOUT.driveableHalfWidth, route = CIRCUIT_CENTERLINE) {
  const { px, pz, distance } = nearestOnRoute(x, z, route);
  if (!Number.isFinite(distance) || distance <= maxOffset) {
    const surface = distance > CIRCUIT_LAYOUT.pavedHalfWidth ? 'gravel' : 'road';
    return { x, z, blocked: false, distance, surface };
  }
  const scale = maxOffset / distance;
  return {
    x: px + (x - px) * scale,
    z: pz + (z - pz) * scale,
    blocked: true,
    distance,
    surface: 'barrier',
  };
}

/** Evenly spaced samples around the closed path, used to lay the real guardrail mesh. */
export function resampleClosedPath(points = CIRCUIT_CENTERLINE, spacing = 3.6) {
  if (!Array.isArray(points) || points.length < 3 || !(spacing > 0)) return [];
  const cumulative = [0];
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    total += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
    cumulative.push(total);
  }
  if (total <= 0) return [];

  const sampleAt = distance => {
    let lo = 0;
    let hi = cumulative.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] < distance) lo = mid;
      else hi = mid;
    }
    const a = points[lo];
    const b = points[hi];
    const segmentLength = cumulative[hi] - cumulative[lo];
    const t = segmentLength > 0 ? (distance - cumulative[lo]) / segmentLength : 0;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  };

  const result = [];
  const count = Math.max(8, Math.ceil(total / spacing));
  for (let i = 0; i < count; i += 1) result.push(sampleAt((total * i) / count));
  return result;
}
