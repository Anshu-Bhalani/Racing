/**
 * Static spatial index for tagged driveable track surfaces.
 *
 * Replaces four recursive scene raycasts per sample (which scanned every
 * triangle of the whole-circuit road ribbon, kerbs, gravel and the ground plane)
 * with a 2D grid lookup. Only a handful of triangles near each wheel are tested.
 *
 * The module is deliberately free of THREE.js: it reads plain typed arrays and a
 * 4x4 column-major matrix, so it can be unit-tested in Node.
 */
const DEFAULT_CELL_SIZE_M = 12;
const MAX_CELLS_PER_TRIANGLE = 96;

export class SurfaceHeightIndex {
  constructor({ cellSizeM = DEFAULT_CELL_SIZE_M } = {}) {
    this.cellSize = cellSizeM;
    this.inv = 1 / cellSizeM;
    this.tris = [];          // Float32Array chunks are avoided: plain records keep it simple and fast enough
    this.cells = new Map();  // key -> number[] of triangle ids
    this.large = [];         // triangles covering too many cells; always tested
    this.triCount = 0;
  }

  static cellKey(ix, iz) {
    return (ix + 32768) * 65536 + (iz + 32768);
  }

  /**
   * @param {{positions:ArrayLike<number>, index?:ArrayLike<number>|null, matrix?:ArrayLike<number>|null,
   *          doubleSided?:boolean, surface:object}} mesh
   */
  addMesh({ positions, index = null, matrix = null, doubleSided = false, surface }) {
    if (!positions || positions.length < 9) return 0;
    const m = matrix;
    const vertexCount = Math.floor(positions.length / 3);
    const wx = new Float64Array(vertexCount), wy = new Float64Array(vertexCount), wz = new Float64Array(vertexCount);
    for (let i = 0; i < vertexCount; i += 1) {
      const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
      if (m) {
        wx[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
        wy[i] = m[1] * x + m[5] * y + m[9] * z + m[13];
        wz[i] = m[2] * x + m[6] * y + m[10] * z + m[14];
      } else { wx[i] = x; wy[i] = y; wz[i] = z; }
    }
    const triangleTotal = index ? Math.floor(index.length / 3) : Math.floor(vertexCount / 3);
    let added = 0;
    for (let t = 0; t < triangleTotal; t += 1) {
      const a = index ? index[t * 3] : t * 3;
      const b = index ? index[t * 3 + 1] : t * 3 + 1;
      const c = index ? index[t * 3 + 2] : t * 3 + 2;
      if (a >= vertexCount || b >= vertexCount || c >= vertexCount) continue;
      const ax = wx[a], ay = wy[a], az = wz[a];
      const bx = wx[b], by = wy[b], bz = wz[b];
      const cx = wx[c], cy = wy[c], cz = wz[c];
      // Signed XZ area; its sign gives the upward/downward facing of the triangle.
      const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue; // vertical or degenerate triangles cannot be hit by a vertical ray
      // For a CCW (viewed from +Y) triangle three.js normal.y > 0. With XZ cross product
      // (b-a) x (c-a) the Y component is (bz-az)*(cx-ax) - (bx-ax)*(cz-az) = -area.
      const normalY = -area;
      if (!doubleSided && normalY <= 0) continue; // back faces are culled by the renderer and by Raycaster
      const id = this.triCount++;
      this.tris.push({ ax, ay, az, bx, by, bz, cx, cy, cz, inv: 1 / area, surface });
      const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx);
      const minZ = Math.min(az, bz, cz), maxZ = Math.max(az, bz, cz);
      const ix0 = Math.floor(minX * this.inv), ix1 = Math.floor(maxX * this.inv);
      const iz0 = Math.floor(minZ * this.inv), iz1 = Math.floor(maxZ * this.inv);
      if ((ix1 - ix0 + 1) * (iz1 - iz0 + 1) > MAX_CELLS_PER_TRIANGLE) {
        this.large.push(id);
      } else {
        for (let ix = ix0; ix <= ix1; ix += 1) {
          for (let iz = iz0; iz <= iz1; iz += 1) {
            const key = SurfaceHeightIndex.cellKey(ix, iz);
            let list = this.cells.get(key);
            if (!list) { list = []; this.cells.set(key, list); }
            list.push(id);
          }
        }
      }
      added += 1;
    }
    return added;
  }

  _hit(tri, x, z) {
    // Barycentric test in the XZ plane (matches a vertical ray).
    const px = x - tri.ax, pz = z - tri.az;
    const e1x = tri.bx - tri.ax, e1z = tri.bz - tri.az;
    const e2x = tri.cx - tri.ax, e2z = tri.cz - tri.az;
    const u = (px * e2z - pz * e2x) * tri.inv;
    const v = (e1x * pz - e1z * px) * tri.inv;
    const eps = -1e-7;
    if (u < eps || v < eps || u + v > 1 - eps) return NaN;
    return tri.ay + u * (tri.by - tri.ay) + v * (tri.cy - tri.ay);
  }

  /**
   * Highest surface point at (x,z) whose height lies in [minY, maxY].
   * Mirrors "nearest hit first" of a downward ray that is filtered by a window.
   * @returns {{y:number, surface:object}|null}
   */
  sample(x, z, minY, maxY) {
    let bestY = -Infinity, best = null;
    const list = this.cells.get(SurfaceHeightIndex.cellKey(Math.floor(x * this.inv), Math.floor(z * this.inv)));
    if (list) {
      for (let i = 0; i < list.length; i += 1) {
        const tri = this.tris[list[i]];
        const y = this._hit(tri, x, z);
        if (!Number.isNaN(y) && y <= maxY && y >= minY && y > bestY) { bestY = y; best = tri; }
      }
    }
    for (let i = 0; i < this.large.length; i += 1) {
      const tri = this.tris[this.large[i]];
      const y = this._hit(tri, x, z);
      if (!Number.isNaN(y) && y <= maxY && y >= minY && y > bestY) { bestY = y; best = tri; }
    }
    return best ? { y: bestY, surface: best.surface } : null;
  }
}
