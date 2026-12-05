/**
 * Racing-game navigation maps (one shared theme for both views):
 *   - NEARBY: a round, heading-up GPS dial with a glowing route line, a compass "N" on the ring,
 *     the distance to the next corner and a lap-progress pill.
 *   - FULL LAP: a clean north-up outline of the whole circuit with numbered corners, the
 *     start/finish line, the route ahead and every driver as a dot.
 *
 * World conventions (shared with the engine and the 3D scene):
 *   heading h -> forward = (sin h, cos h) on the X/Z plane, the driver's RIGHT = (-cos h, sin h).
 *   Full map: north is -Z (screen up), +X is screen right, +Z is screen down (a normal top view).
 */
const MAP_EVENT = 'simulator:map-generated';
const PLAYER_EVENT = 'simulator:player-position';
const REMOTE_EVENT = 'simulator:remote-positions';

const THEME = Object.freeze({
  glass: '#0a1118',
  casing: 'rgba(2, 6, 10, .62)',
  outline: '#f3f8fb',
  road: '#141d27',
  route: '#26d9ff',
  routeGlow: 'rgba(38, 217, 255, .65)',
  player: '#ffd23f',
  playerGlow: 'rgba(255, 210, 63, .65)',
  rival: '#ff4d5e',
  text: '#f4f9fc',
  textDim: 'rgba(214, 228, 238, .62)',
  warn: '#ff4d5e',
  font: '"Space Grotesk", Inter, system-ui, sans-serif',
});

const finite = value => Number.isFinite(Number(value));
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

/* ------------------------------------------------------------------------------------------ */
/* Data model                                                                                 */
/* ------------------------------------------------------------------------------------------ */

/** Normalize any generated world-space X/Z route into the navigation data model. */
export function normaliseTrackGeometry(payload) {
  // The hidden road-horizontal-alignment is authoritative when present. The
  // older `centerline`/`path`/`route` fields remain supported for compatibility.
  const source = payload?.roadAlignment?.points ?? payload?.centerline ?? payload?.path ?? payload?.route;
  if (!Array.isArray(source) || source.length < 2) return null;

  let points = source
    .filter(point => point && finite(point.x) && finite(point.z))
    .map(point => ({
      x: Number(point.x),
      z: Number(point.z),
      ...(finite(point.s) ? { s: Number(point.s) } : {}),
    }));
  if (points.length < 2) return null;

  const endpointGap = Math.hypot(points[0].x - points.at(-1).x, points[0].z - points.at(-1).z);
  const closed = payload?.roadAlignment?.closed ?? payload?.closed ?? endpointGap < 1e-4;
  // A closed alignment may store the start point only once (as modular track
  // data does). Append the closing point so route lookup, nearby navigation,
  // full-lap drawing and chainage all include the final-to-first road segment.
  const declaredAlignmentLength = finite(payload?.roadAlignment?.length) && Number(payload.roadAlignment.length) > 0
    ? Number(payload.roadAlignment.length)
    : null;
  const hasChainage = points.every(point => finite(point.s))
    && points.every((point, index) => index === 0 || point.s > points[index - 1].s);
  if (closed && endpointGap > 1e-4) {
    const closingDistance = declaredAlignmentLength ?? (hasChainage
      ? points.at(-1).s + endpointGap
      : null);
    points.push({ ...points[0], ...(closingDistance === null ? {} : { s: closingDistance }) });
  }

  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  let length = 0;
  const cumulative = [0];
  const useExactChainage = hasChainage && points.every((point, index) => index === 0 || finite(point.s) && point.s > points[index - 1].s);
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i];
    minX = Math.min(minX, point.x);
    minZ = Math.min(minZ, point.z);
    maxX = Math.max(maxX, point.x);
    maxZ = Math.max(maxZ, point.z);
    if (i) {
      length += Math.hypot(point.x - points[i - 1].x, point.z - points[i - 1].z);
      cumulative.push(length);
    }
  }
  if (useExactChainage) {
    for (let index = 0; index < points.length; index += 1) cumulative[index] = points[index].s;
    length = declaredAlignmentLength ?? points.at(-1).s;
    // Keep a malformed declared length from putting the lap end before its
    // last known sample; fall back to the sampled chainage in that case.
    if (!(length >= cumulative.at(-1))) length = cumulative.at(-1);
  }

  const first = points[0], last = points.at(-1);
  const diagonal = Math.hypot(maxX - minX, maxZ - minZ);
  const fallbackRoadWidth = Math.max(3.5, diagonal * 0.055);
  const spawn = payload?.spawn && finite(payload.spawn.x) && finite(payload.spawn.z)
    ? { x: Number(payload.spawn.x), z: Number(payload.spawn.z), heading: finite(payload.spawn.heading) ? Number(payload.spawn.heading) : 0 }
    : { x: first.x, z: first.z, heading: 0 };

  const corners = Array.isArray(payload?.corners)
    ? payload.corners
      .filter(corner => corner && finite(corner.startS) && finite(corner.apexS))
      .map((corner, index) => ({
        number: index + 1,
        startS: Number(corner.startS),
        endS: finite(corner.endS) ? Number(corner.endS) : Number(corner.apexS),
        apexS: Number(corner.apexS),
        direction: Number(corner.direction) < 0 ? -1 : 1, // +1 right-hander, -1 left-hander
      }))
    : [];

  const start = payload?.start && finite(payload.start.x) && finite(payload.start.z)
    ? {
      x: Number(payload.start.x),
      z: Number(payload.start.z),
      tx: finite(payload.start.tx) ? Number(payload.start.tx) : 1,
      tz: finite(payload.start.tz) ? Number(payload.start.tz) : 0,
    }
    : null;

  return {
    name: typeof payload?.name === 'string' && payload.name.trim() ? payload.name.trim() : 'GENERATED ROUTE',
    points,
    cumulative,
    bounds: { minX, minZ, maxX, maxZ, centerX: (minX + maxX) / 2, centerZ: (minZ + maxZ) / 2 },
    length,
    roadWidth: finite(payload?.roadAlignment?.roadWidth) && Number(payload.roadAlignment.roadWidth) > 0
      ? Number(payload.roadAlignment.roadWidth)
      : finite(payload?.roadWidth) && Number(payload.roadWidth) > 0 ? Number(payload.roadWidth) : fallbackRoadWidth,
    closed: Boolean(closed),
    alignmentVersion: Number(payload?.roadAlignment?.version) || null,
    alignmentSource: typeof payload?.roadAlignment?.source === 'string' ? payload.roadAlignment.source : null,
    spawn,
    corners,
    start,
  };
}

/**
 * Project a world-space point into a driver-forward (heading-up) view.
 * The driver's right is (-cos h, sin h): with the car facing +Z, world +X is on the LEFT.
 * `anchorY` is where the car sits vertically (0.5 = centre, larger = lower, more road ahead).
 */
export function projectLocalPoint(point, player, heading, scale, width, height, anchorY = 0.5) {
  const dx = point.x - player.x;
  const dz = point.z - player.z;
  const right = -dx * Math.cos(heading) + dz * Math.sin(heading);
  const forward = dx * Math.sin(heading) + dz * Math.cos(heading);
  return { x: width / 2 + right * scale, y: height * anchorY - forward * scale };
}

/** Project a world point into the north-up full-lap view (north = -Z is up, +X is right). */
export function projectOverviewPoint(point, bounds, scale, width, height) {
  return {
    x: width / 2 + (point.x - bounds.centerX) * scale,
    y: height / 2 + (point.z - bounds.centerZ) * scale,
  };
}

/** Where the north-pointing compass marker sits on a heading-up dial (unit vector, y down). */
export function northOnDial(heading) {
  return { x: -Math.sin(heading), y: Math.cos(heading) };
}

/** Unit vector pointing to the OUTSIDE of a bend at a route point (right normal is (-tz, tx)). */
export function outsideOfBend(tangent, direction) {
  const out = -direction; // the outside of a right-hander (+1) is on the driver's left
  return { x: -tangent.tz * out, z: tangent.tx * out };
}

/** Nearest point on the route: segment index, distance along the lap `s`, lateral distance, tangent. */
export function locateOnRoute(geometry, x, z) {
  const { points, cumulative } = geometry;
  let best = null;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSquared = dx * dx + dz * dz;
    if (lengthSquared < 1e-9) continue;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / lengthSquared, 0, 1);
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d2 = (x - px) ** 2 + (z - pz) ** 2;
    if (!best || d2 < best.d2) best = { index: i, t, d2, px, pz };
  }
  if (!best) best = { index: 0, t: 0, d2: 0, px: points[0].x, pz: points[0].z };
  const a = points[best.index];
  const b = points[best.index + 1] || a;
  const segment = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const chainageSpan = Math.max(0, cumulative[best.index + 1] - cumulative[best.index]);
  return {
    index: best.index,
    // Use arc-length chainage from the hidden alignment, not the shorter
    // straight chord between curve samples.
    s: cumulative[best.index] + chainageSpan * best.t,
    distance: Math.sqrt(best.d2),
    x: best.px,
    z: best.pz,
    tx: (b.x - a.x) / segment,
    tz: (b.z - a.z) / segment,
  };
}

/** Point (and unit tangent) on the route at lap distance `s` (wraps on closed routes). */
export function pointAtDistance(geometry, s) {
  const { points, cumulative, length, closed } = geometry;
  const d = closed ? ((s % length) + length) % length : clamp(s, 0, length);
  let lo = 0;
  let hi = cumulative.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cumulative[mid] <= d) lo = mid; else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const span = cumulative[hi] - cumulative[lo] || 1;
  const t = (d - cumulative[lo]) / span;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const chordLength = Math.hypot(dx, dz) || 1;
  return { x: a.x + dx * t, z: a.z + dz * t, tx: dx / chordLength, tz: dz / chordLength };
}

/** The stretch of route ahead of the car (drawn as the glowing route line). */
export function routeAhead(geometry, located, ahead) {
  const { points, cumulative, closed } = geometry;
  const out = [{ x: located.x, z: located.z }];
  let travelled = 0;
  let index = located.index + 1;
  let firstSegment = true;
  for (let guard = 0; guard < points.length * 2 && travelled < ahead; guard += 1) {
    if (index >= points.length) {
      if (!closed) break;
      index = 1; // the last point repeats the first on a closed lap
    }
    const p = points[index];
    const previousIndex = index - 1;
    const chainageSpan = cumulative && Number.isFinite(cumulative[index]) && Number.isFinite(cumulative[previousIndex])
      ? Math.max(0, cumulative[index] - (firstSegment ? located.s : cumulative[previousIndex]))
      : Math.hypot(p.x - points[previousIndex].x, p.z - points[previousIndex].z);
    travelled += chainageSpan;
    out.push(p);
    firstSegment = false;
    index += 1;
  }
  return out;
}

/** Next corner after lap distance `s` and the distance to its braking point. */
export function nextCorner(geometry, s) {
  if (!geometry.corners.length) return null;
  let best = null;
  for (const corner of geometry.corners) {
    let gap = corner.startS - s;
    if (gap < 0 && geometry.closed) gap += geometry.length;
    if (gap < 0) continue;
    if (!best || gap < best.distance) best = { corner, distance: gap };
  }
  return best;
}

export function formatDistance(meters) {
  const m = Math.max(0, meters);
  if (m >= 950) return `${(m / 1000).toFixed(1)} KM`;
  return `${Math.max(10, Math.round(m / 10) * 10)} M`;
}

function isWrongWay(current, located) {
  const speed = current.speed || 0;
  if (Math.abs(speed) < 3 || located.distance > 40) return false;
  const heading = current.heading || 0;
  const along = (Math.sin(heading) * located.tx + Math.cos(heading) * located.tz) * Math.sign(speed);
  return along < -0.35;
}

/* ------------------------------------------------------------------------------------------ */
/* Canvas helpers                                                                             */
/* ------------------------------------------------------------------------------------------ */

function canvasContext(canvas) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(rect.width * dpr);
  const pixelHeight = Math.round(rect.height * dpr);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { context, width: rect.width, height: rect.height };
}

function roundedRect(context, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + w, y, x + w, y + h, radius);
  context.arcTo(x + w, y + h, x, y + h, radius);
  context.arcTo(x, y + h, x, y, radius);
  context.arcTo(x, y, x + w, y, radius);
  context.closePath();
}

function pill(context, cx, cy, w, h, { fill = 'rgba(6, 11, 16, .78)', stroke = 'rgba(255,255,255,.22)' } = {}) {
  roundedRect(context, cx - w / 2, cy - h / 2, w, h, h / 2);
  context.fillStyle = fill;
  context.fill();
  context.lineWidth = 1;
  context.strokeStyle = stroke;
  context.stroke();
}

/** A small turn arrow that bends to the right (+1) or left (-1), used for corner direction. */
function turnGlyph(context, x, y, size, direction, color) {
  context.save();
  context.translate(x, y);
  context.scale(direction, 1);
  context.lineWidth = Math.max(1.6, size * 0.2);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = color;
  context.beginPath();
  context.moveTo(-size * 0.45, size * 0.55);
  context.lineTo(-size * 0.45, -size * 0.05);
  context.lineTo(size * 0.35, -size * 0.05);
  context.stroke();
  context.beginPath();
  context.moveTo(size * 0.12, -size * 0.42);
  context.lineTo(size * 0.5, -size * 0.05);
  context.lineTo(size * 0.12, size * 0.32);
  context.stroke();
  context.restore();
}

function tracePath(context, points, project, inRange, closed) {
  context.beginPath();
  let pen = false;
  for (let i = 0; i < points.length; i += 1) {
    if (inRange && !inRange(points[i])) { pen = false; continue; }
    const p = project(points[i]);
    if (!pen) { context.moveTo(p.x, p.y); pen = true; } else context.lineTo(p.x, p.y);
  }
  if (closed && !inRange) context.closePath();
}

/** Outline-style road: dark casing, white edge lines, dark asphalt (the shared "map" look). */
function drawRoad(context, points, project, roadPixels, { inRange = null, closed = false } = {}) {
  context.save();
  context.lineCap = 'round';
  context.lineJoin = 'round';
  tracePath(context, points, project, inRange, closed);
  context.strokeStyle = THEME.casing;
  context.lineWidth = roadPixels + 6;
  context.stroke();
  tracePath(context, points, project, inRange, closed);
  context.strokeStyle = THEME.outline;
  context.lineWidth = roadPixels + 2.6;
  context.stroke();
  tracePath(context, points, project, inRange, closed);
  context.strokeStyle = THEME.road;
  context.lineWidth = roadPixels;
  context.stroke();
  context.restore();
}

/** The glowing route line (what the driver should follow). */
function drawRoute(context, points, project, width) {
  if (points.length < 2) return;
  context.save();
  context.lineCap = 'round';
  context.lineJoin = 'round';
  tracePath(context, points, project, null, false);
  context.shadowColor = THEME.routeGlow;
  context.shadowBlur = 10;
  context.strokeStyle = THEME.route;
  context.lineWidth = width;
  context.stroke();
  context.restore();
}

function drawStartLine(context, start, project, roadPixels) {
  if (!start) return;
  const p = project(start);
  const q = project({ x: start.x + start.tx, z: start.z + start.tz });
  const angle = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2;
  context.save();
  context.translate(p.x, p.y);
  context.rotate(angle);
  const half = roadPixels / 2 + 3;
  context.lineCap = 'butt';
  context.strokeStyle = THEME.text;
  context.lineWidth = 3;
  context.beginPath(); context.moveTo(-half, 0); context.lineTo(half, 0); context.stroke();
  context.strokeStyle = THEME.glass;
  context.lineWidth = 1.2;
  context.setLineDash([2.2, 2.2]);
  context.beginPath(); context.moveTo(-half, 0); context.lineTo(half, 0); context.stroke();
  context.restore();
}

function drawPlayerArrow(context, x, y, radius) {
  context.save();
  context.translate(x, y);
  context.shadowColor = THEME.playerGlow;
  context.shadowBlur = 8;
  context.fillStyle = 'rgba(255, 210, 63, .1)';
  context.beginPath(); context.arc(0, 0, radius + 3, 0, Math.PI * 2); context.fill();
  context.shadowBlur = 0;
  context.beginPath();
  context.moveTo(0, -radius - 3);
  context.lineTo(radius * 0.78, radius + 1);
  context.lineTo(0, radius * 0.5);
  context.lineTo(-radius * 0.78, radius + 1);
  context.closePath();
  context.fillStyle = THEME.player;
  context.fill();
  context.lineWidth = 1.6;
  context.lineJoin = 'round';
  context.strokeStyle = '#0a1118';
  context.stroke();
  context.restore();
}

function drawRival(context, x, y, color, radius = 4.2) {
  context.save();
  context.fillStyle = color || THEME.rival;
  context.strokeStyle = '#ffffff';
  context.lineWidth = 1.4;
  context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.fill(); context.stroke();
  context.restore();
}

function compassBadge(context, x, y, radius) {
  context.save();
  context.fillStyle = THEME.text;
  context.shadowColor = 'rgba(0,0,0,.5)';
  context.shadowBlur = 4;
  context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.fill();
  context.shadowBlur = 0;
  context.fillStyle = '#0a1118';
  context.font = `800 ${Math.round(radius * 1.15)}px ${THEME.font}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('N', x, y + 0.5);
  context.restore();
}

function cornerBadge(context, x, y, number, highlighted) {
  context.save();
  context.fillStyle = highlighted ? THEME.route : THEME.glass;
  context.strokeStyle = highlighted ? '#eaffff' : 'rgba(243, 248, 251, .75)';
  context.lineWidth = 1.3;
  context.beginPath(); context.arc(x, y, 7.2, 0, Math.PI * 2); context.fill(); context.stroke();
  context.fillStyle = highlighted ? '#06141b' : THEME.text;
  context.font = `800 8.5px ${THEME.font}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(String(number), x, y + 0.4);
  context.restore();
}

/* ------------------------------------------------------------------------------------------ */
/* NEARBY: Forza Horizon-style GPS compass (transparent, thin ring, fading cyan route)        */
/* ------------------------------------------------------------------------------------------ */

/** Cyan route ribbon that fades with distance, like the Forza GPS line. */
function drawDialRoute(context, points, project, width, fromY, toY) {
  if (points.length < 2) return;
  const fade = context.createLinearGradient(0, fromY, 0, toY);
  fade.addColorStop(0, 'rgba(38, 217, 255, 1)');
  fade.addColorStop(0.65, 'rgba(38, 217, 255, .85)');
  fade.addColorStop(1, 'rgba(38, 217, 255, .08)');
  context.save();
  context.lineCap = 'round';
  context.lineJoin = 'round';
  tracePath(context, points, project, null, false);
  context.shadowColor = THEME.routeGlow;
  context.shadowBlur = 10;
  context.strokeStyle = fade;
  context.lineWidth = width;
  context.stroke();
  context.shadowBlur = 0;
  tracePath(context, points, project, null, false);
  context.strokeStyle = 'rgba(220, 252, 255, .35)';
  context.lineWidth = Math.max(1, width * 0.3);
  context.stroke();
  context.restore();
}

/** Round route-start badge with a white arrow beside it (the player marker in the reference). */
function drawDialPlayer(context, x, y, r) {
  context.save();
  context.translate(x, y);
  context.shadowColor = 'rgba(0, 0, 0, .6)';
  context.shadowBlur = 5;
  context.beginPath(); context.arc(0, 0, r, 0, Math.PI * 2);
  context.fillStyle = 'rgba(14, 18, 24, .92)';
  context.fill();
  context.shadowBlur = 0;
  context.lineWidth = 1.6;
  context.strokeStyle = '#ffffff';
  context.stroke();
  context.lineWidth = 1.3;
  roundedRect(context, -r * 0.34, -r * 0.34, r * 0.68, r * 0.68, r * 0.12);
  context.stroke();
  // Arrow pointing up, sitting just above the badge.
  context.translate(r * 0.15, -r * 1.35);
  context.beginPath();
  context.moveTo(0, -r * 0.95);
  context.lineTo(r * 0.7, r * 0.7);
  context.lineTo(0, r * 0.28);
  context.lineTo(-r * 0.7, r * 0.7);
  context.closePath();
  context.fillStyle = '#ffffff';
  context.shadowColor = 'rgba(0, 0, 0, .55)';
  context.shadowBlur = 4;
  context.fill();
  context.restore();
}

function drawDial(canvas, state, rivals) {
  const sized = canvasContext(canvas);
  if (!sized) return;
  const { context, width, height } = sized;
  const { geometry, player } = state;
  context.clearRect(0, 0, width, height);

  const size = Math.min(width, height);
  const R = size * 0.44;
  const cx = width / 2;
  const cy = R + 3;
  const playerY = cy + R * 0.58;

  context.save();
  context.beginPath(); context.arc(cx, cy, R, 0, Math.PI * 2); context.clip();

  // Almost fully transparent: the road behind the HUD shows through, only the rim is darkened a touch.
  const rim = context.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
  rim.addColorStop(0, 'rgba(0, 0, 0, .10)');
  rim.addColorStop(1, 'rgba(0, 0, 0, .38)');
  context.fillStyle = rim;
  context.fillRect(0, 0, width, height);

  let current = null;
  let located = null;
  let upcoming = null;
  let heading = 0;

  if (!geometry) {
    context.fillStyle = THEME.textDim;
    context.font = `700 ${Math.round(R * 0.13)}px ${THEME.font}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('SYNCING MAP…', cx, cy);
  } else {
    current = player || geometry.spawn;
    heading = current.heading || 0;
    const speed = Math.abs(current.speed || 0);

    // Zoom out a little at speed so there is always time to read the next corner.
    const targetView = clamp(92 + speed * 1.4, 92, 215);
    state.viewMeters += (targetView - state.viewMeters) * 0.08;
    const scale = R / state.viewMeters;
    const project = point => projectLocalPoint(point, current, heading, scale, width, height, playerY / height);

    located = locateOnRoute(geometry, current.x, current.z);
    upcoming = nextCorner(geometry, located.s);
    const roadPixels = clamp(geometry.roadWidth * scale, 8, 24);
    drawDialRoute(context, routeAhead(geometry, located, 650), project, Math.max(4, roadPixels * 0.5), playerY, cy - R);

    for (const rival of rivals) {
      const p = project(rival);
      const dx = p.x - cx;
      const dy = p.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < R - 8) drawRival(context, p.x, p.y, rival.color, 3.6);
      else {
        const k = (R - 8) / dist;
        drawRival(context, cx + dx * k, cy + dy * k, rival.color, 3);
      }
    }

    // North line: from the player towards north, ending at an "N" on the ring (rotates with the car).
    const n = northOnDial(heading);
    const px = cx;
    const py = playerY;
    const rr = R - 13;
    const ox = px - cx;
    const oy = py - cy;
    const b = ox * n.x + oy * n.y;
    const c = ox * ox + oy * oy - rr * rr;
    const t = -b + Math.sqrt(Math.max(0, b * b - c));
    const ex = px + n.x * t;
    const ey = py + n.y * t;
    context.save();
    context.strokeStyle = 'rgba(235, 240, 245, .75)';
    context.lineWidth = 2.2;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(px + n.x * R * 0.14, py + n.y * R * 0.14);
    context.lineTo(ex - n.x * R * 0.1, ey - n.y * R * 0.1);
    context.stroke();
    context.fillStyle = '#ffffff';
    context.shadowColor = 'rgba(0, 0, 0, .8)';
    context.shadowBlur = 4;
    context.font = `800 ${Math.round(R * 0.13)}px ${THEME.font}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('N', ex, ey);
    context.restore();

    drawDialPlayer(context, cx, playerY, Math.max(5.5, R * 0.075));
  }
  context.restore();

  // Thin translucent ring: faint full circle plus brighter arcs on both sides, open at the top.
  context.save();
  context.lineCap = 'round';
  context.strokeStyle = 'rgba(255, 255, 255, .22)';
  context.lineWidth = 1.2;
  context.beginPath(); context.arc(cx, cy, R, 0, Math.PI * 2); context.stroke();
  context.strokeStyle = 'rgba(255, 255, 255, .85)';
  context.lineWidth = 1.8;
  context.shadowColor = 'rgba(0, 0, 0, .55)';
  context.shadowBlur = 3;
  for (const [from, to] of [[0.86, 1.4], [1.6, 2.14]]) {
    context.beginPath(); context.arc(cx, cy, R, Math.PI * from, Math.PI * to); context.stroke();
  }
  context.restore();

  // Distance to the next corner: plain white text under the top gap, like "2.1 KM".
  const wrongWay = geometry && current && located ? isWrongWay(current, located) : false;
  if (geometry && upcoming && !wrongWay) {
    context.save();
    context.font = `700 ${Math.round(R * 0.17)}px ${THEME.font}`;
    if ('letterSpacing' in context) context.letterSpacing = '0.6px';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.shadowColor = 'rgba(0, 0, 0, .85)';
    context.shadowBlur = 5;
    context.fillStyle = '#ffffff';
    context.fillText(formatDistance(upcoming.distance), cx, cy - R * 0.66);
    context.restore();
  }

  // Name tag under the dial (lap progress, or a wrong-way warning).
  const tagH = Math.max(18, R * 0.27);
  const tagW = Math.min(width - 4, R * 1.5);
  const tagY = height - tagH / 2 - 2;
  const lap = geometry && located ? Math.round(((located.s / geometry.length) % 1) * 100) : 0;
  const text = wrongWay ? 'WRONG WAY' : `LAP ${lap}%`;
  context.save();
  roundedRect(context, cx - tagW / 2, tagY - tagH / 2, tagW, tagH, 4);
  context.fillStyle = wrongWay ? 'rgba(120, 12, 24, .9)' : 'rgba(18, 20, 24, .82)';
  context.fill();
  context.lineWidth = 1;
  context.strokeStyle = wrongWay ? THEME.warn : 'rgba(255, 255, 255, .2)';
  context.stroke();
  const ix = cx - tagW / 2 + tagH * 0.75;
  if (!wrongWay) {
    context.strokeStyle = '#ffffff';
    context.lineWidth = 1.4;
    context.beginPath(); context.arc(ix, tagY, tagH * 0.3, 0, Math.PI * 2); context.stroke();
    context.beginPath(); context.arc(ix, tagY, tagH * 0.09, 0, Math.PI * 2); context.stroke();
    for (const a of [Math.PI * 0.5, Math.PI * 1.17, Math.PI * 1.83]) {
      context.beginPath();
      context.moveTo(ix + Math.cos(a) * tagH * 0.09, tagY + Math.sin(a) * tagH * 0.09);
      context.lineTo(ix + Math.cos(a) * tagH * 0.3, tagY + Math.sin(a) * tagH * 0.3);
      context.stroke();
    }
  }
  context.font = `700 ${Math.round(tagH * 0.46)}px ${THEME.font}`;
  if ('letterSpacing' in context) context.letterSpacing = '1px';
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, cx + (wrongWay ? 0 : tagH * 0.45), tagY + 0.5);
  context.restore();
}

/* ------------------------------------------------------------------------------------------ */
/* FULL LAP: clean white track outline (no card, no labels), yellow you, red rivals           */
/* ------------------------------------------------------------------------------------------ */

function drawFull(canvas, state, rivals) {
  const sized = canvasContext(canvas);
  if (!sized) return;
  const { context, width, height } = sized;
  const { geometry, player } = state;
  context.clearRect(0, 0, width, height);

  if (!geometry) {
    context.fillStyle = THEME.textDim;
    context.font = `700 11px ${THEME.font}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('SYNCING MAP…', width / 2, height / 2);
    return;
  }

  const current = player || geometry.spawn;
  const padding = 22;
  const spanX = Math.max(1, geometry.bounds.maxX - geometry.bounds.minX);
  const spanZ = Math.max(1, geometry.bounds.maxZ - geometry.bounds.minZ);
  const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanZ);
  const project = point => projectOverviewPoint(point, geometry.bounds, scale, width, height);

  // One clean white line with a soft shadow so it reads on grass, sky and asphalt alike.
  context.save();
  context.lineCap = 'round';
  context.lineJoin = 'round';
  const roadPixels = clamp(geometry.roadWidth * scale, 2.8, 12);
  tracePath(context, geometry.points, project, null, geometry.closed);
  context.strokeStyle = 'rgba(0, 0, 0, .35)';
  context.lineWidth = roadPixels + 3.2;
  context.shadowColor = 'rgba(0, 0, 0, .45)';
  context.shadowBlur = 8;
  context.stroke();
  context.shadowBlur = 0;
  tracePath(context, geometry.points, project, null, geometry.closed);
  context.strokeStyle = THEME.outline;
  context.lineWidth = roadPixels;
  context.stroke();
  context.restore();

  // Start / finish tick across the line.
  drawStartLine(context, geometry.start, project, 3.4);

  for (const rival of rivals) {
    const p = project(rival);
    drawRival(context, p.x, p.y, rival.color, 4.4);
  }

  // Player: a flat yellow dot with a soft glow.
  const me = project(current);
  context.save();
  context.translate(me.x, me.y);
  context.shadowColor = THEME.playerGlow;
  context.shadowBlur = 12;
  context.fillStyle = THEME.player;
  context.beginPath(); context.arc(0, 0, 6.2, 0, Math.PI * 2); context.fill();
  context.shadowBlur = 0;
  context.lineWidth = 1.4;
  context.strokeStyle = 'rgba(10, 17, 24, .55)';
  context.stroke();
  context.restore();
}

/* ------------------------------------------------------------------------------------------ */
/* Mount                                                                                      */
/* ------------------------------------------------------------------------------------------ */

/**
 * Mount the live route HUD. Any map generator can publish `simulator:map-generated`
 * with a world-space X/Z `centerline`; the maps rescale and redraw themselves.
 */
export function initTrackMap({ onLongPress = () => {} } = {}) {
  const button = document.getElementById('trackMapToggle');
  const canvas = document.getElementById('trackMapCanvas');
  const title = document.getElementById('trackMapTitle');
  const mode = document.getElementById('trackMapMode');
  const foot = document.getElementById('trackMapFoot');
  if (!button || !canvas) return { setExpanded() {} };

  const state = { geometry: null, player: null, rivals: [], rivalsAt: 0, viewMeters: 92 };
  let expanded = false;
  let frame = 0;
  let pressTimer = 0;
  let pointer = null;
  let longPressFired = false;
  let moved = false;

  const liveRivals = () => (performance.now() - state.rivalsAt < 2000 ? state.rivals : []);

  const render = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => (expanded ? drawFull(canvas, state, liveRivals()) : drawDial(canvas, state, liveRivals())));
  };

  const setExpanded = value => {
    expanded = Boolean(value);
    button.classList.toggle('is-expanded', expanded);
    button.setAttribute('aria-expanded', String(expanded));
    const mapLabel = expanded
      ? 'Full lap map. Tap to return to the nearby mini-map. Settings are available only from the mini-map.'
      : 'Live mini-map. Tap to view the full lap, or hold for two seconds to open settings';
    button.setAttribute('aria-label', mapLabel);
    button.title = expanded
      ? 'Tap to return to mini-map. Settings are available from the mini-map only.'
      : 'Tap: full map · Hold 2 seconds: settings';
    if (title) title.textContent = expanded ? (state.geometry?.name || 'LIVE TRACK') : 'LIVE TRACK';
    if (mode) mode.textContent = expanded ? 'FULL LAP' : 'NEARBY';
    if (foot) foot.textContent = expanded ? 'TAP TO RETURN TO MINI-MAP' : 'TAP FOR FULL LAP  ·  HOLD 2S FOR SETTINGS';
    render();
  };

  const clearPress = () => {
    if (pressTimer) window.clearTimeout(pressTimer);
    pressTimer = 0;
  };

  button.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.cancelable) event.preventDefault();
    clearPress();
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    longPressFired = false;
    moved = false;
    try { button.setPointerCapture(event.pointerId); } catch (_) { /* Capture is best-effort. */ }
    pressTimer = window.setTimeout(() => {
      if (!pointer || moved) return;
      longPressFired = true;
      // Settings are deliberately available only from the mini-map. A long
      // press on the full map must leave it open and must not open the sheet.
      if (expanded) return;
      onLongPress();
    }, 2000);
  });

  button.addEventListener('pointermove', event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 18) {
      moved = true;
      clearPress();
    }
  });

  const finishPointer = event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    clearPress();
    const shouldToggle = !longPressFired && !moved;
    pointer = null;
    if (shouldToggle) setExpanded(!expanded);
  };
  button.addEventListener('pointerup', finishPointer);
  button.addEventListener('pointercancel', () => { clearPress(); pointer = null; });
  button.addEventListener('lostpointercapture', () => { clearPress(); pointer = null; });
  button.addEventListener('contextmenu', event => event.preventDefault());
  // Keep keyboard activation available; pointer interaction is handled above.
  button.addEventListener('click', event => {
    if (event.detail === 0) setExpanded(!expanded);
  });

  window.addEventListener(MAP_EVENT, event => {
    const next = normaliseTrackGeometry(event.detail);
    if (!next) return;
    state.geometry = next;
    if (!state.player) state.player = { ...next.spawn };
    if (title && expanded) title.textContent = next.name;
    render();
  });
  window.addEventListener(PLAYER_EVENT, event => {
    const data = event.detail;
    if (!data || !finite(data.x) || !finite(data.z)) return;
    state.player = {
      x: Number(data.x),
      z: Number(data.z),
      heading: finite(data.heading) ? Number(data.heading) : 0,
      speed: finite(data.speed) ? Number(data.speed) : 0,
    };
    render();
  });
  window.addEventListener(REMOTE_EVENT, event => {
    const drivers = event.detail?.drivers;
    state.rivalsAt = performance.now();
    state.rivals = Array.isArray(drivers)
      ? drivers.filter(d => d && finite(d.x) && finite(d.z)).map(d => ({ x: Number(d.x), z: Number(d.z), color: typeof d.color === 'string' ? d.color : THEME.rival }))
      : [];
  });

  if ('ResizeObserver' in window) new ResizeObserver(render).observe(button);
  window.addEventListener('resize', render, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  render();

  return {
    setExpanded,
    toggleExpanded: () => setExpanded(!expanded),
    isExpanded: () => expanded
  };
}
