/**
 * Small procedural-noise helpers for generated textures (all deterministic from a seed).
 *  - tileableFbm: value-noise fBm on a square that wraps at its edges, for repeating textures.
 *  - worldNoise: smooth value noise over unbounded coordinates, for large-scale variation.
 *  - normalFromHeight: tangent-space normal map from a wrapping height field.
 */

function lattice(seed: number, x: number, y: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Value noise in [0, 1]; the lattice wraps every `period` cells when period > 0. */
function valueNoise(x: number, y: number, seed: number, period = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = smooth(x - xi), fy = smooth(y - yi);
  const w = (v: number) => (period > 0 ? ((v % period) + period) % period : v);
  const x0 = w(xi), x1 = w(xi + 1), y0 = w(yi), y1 = w(yi + 1);
  const a = lattice(seed, x0, y0), b = lattice(seed, x1, y0), c = lattice(seed, x0, y1), d = lattice(seed, x1, y1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * Wrapping fBm over a size x size grid: `cells` lattice cells across the first octave, each next
 * octave doubles the cells and multiplies the amplitude by `gain`. Normalised to [0, 1].
 */
export function tileableFbm(size: number, cells: number, octaves: number, seed: number, gain = 0.5): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const c = cells << o, k = c / size;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) out[y * size + x] += amp * valueNoise(x * k, y * k, seed + o * 101, c);
    total += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** Bilinear upsample of a wrapping n x n field to N x N (N a multiple of n). For low-frequency noise. */
export function upsampleWrap(f: Float32Array, n: number, N: number): Float32Array {
  const out = new Float32Array(N * N), k = n / N;
  for (let y = 0; y < N; y++) {
    const fy = y * k, y0 = Math.floor(fy), ty = fy - y0, r0 = y0 * n, r1 = ((y0 + 1) % n) * n;
    for (let x = 0; x < N; x++) {
      const fx = x * k, x0 = Math.floor(fx), tx = fx - x0, x1 = (x0 + 1) % n;
      const a = f[r0 + x0] + (f[r0 + x1] - f[r0 + x0]) * tx, b = f[r1 + x0] + (f[r1 + x1] - f[r1 + x0]) * tx;
      out[y * N + x] = a + (b - a) * ty;
    }
  }
  return out;
}

/** Smooth fBm in [0, 1] at world coordinates (metres), `scale` = size of the largest feature. */
export function worldNoise(x: number, y: number, scale: number, seed: number, octaves = 3): number {
  let amp = 1, total = 0, v = 0, f = 1 / scale;
  for (let o = 0; o < octaves; o++) {
    v += amp * valueNoise(x * f, y * f, seed + o * 57);
    total += amp; amp *= 0.5; f *= 2;
  }
  return v / total;
}

/** RGBA normal map (tangent space, +y = up in the texture) from a wrapping height field. */
export function normalFromHeight(h: Float32Array, size: number, strength: number): ImageData {
  const img = new ImageData(size, size);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    const i = (y * size + x) * 4;
    img.data[i] = (-dx * inv * 0.5 + 0.5) * 255;
    img.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
    img.data[i + 2] = (inv * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  return img;
}
