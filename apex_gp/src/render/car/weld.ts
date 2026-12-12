import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Same result as three's `mergeVertices` (same vertex order, same index, same quantisation), without
 * building a string per vertex: the car LOD build welded about 400k vertices at start-up with strings
 * (about 0.5 s). Falls back to three's version for anything unusual (interleaved or morph attributes).
 */
export function weldVertices(geometry: THREE.BufferGeometry, tolerance = 1e-4): THREE.BufferGeometry {
  const names = Object.keys(geometry.attributes);
  const attrs = names.map((n) => geometry.getAttribute(n));
  if (attrs.some((a) => !(a instanceof THREE.BufferAttribute) || a.itemSize > 4 || a.normalized) || Object.keys(geometry.morphAttributes).length > 0) {
    return mergeVertices(geometry, tolerance);
  }
  tolerance = Math.max(tolerance, Number.EPSILON);
  const mult = Math.pow(10, Math.log10(1 / tolerance));
  const add = tolerance * 0.5 * mult;
  const indices = geometry.getIndex();
  const count = indices ? indices.count : geometry.getAttribute('position').count;
  let width = 0;
  for (const a of attrs) width += a.itemSize;

  // Open-addressing table of first-seen vertices; keys are the truncated values, compared exactly.
  let cap = 1;
  while (cap < count * 2) cap <<= 1;
  const table = new Int32Array(cap).fill(-1); // slot -> new index
  const keys: number[] = []; // new index * width + component -> truncated value
  const sourceIndices: number[] = [];
  const newIndices = new Array<number>(count);
  const key = new Float64Array(width);
  const mask = cap - 1;
  let next = 0;
  for (let i = 0; i < count; i++) {
    const index = indices ? indices.getX(i) : i;
    let h = 2166136261 >>> 0, w = 0;
    for (const a of attrs) {
      const arr = a.array, size = a.itemSize;
      for (let k = 0; k < size; k++) {
        const t = Math.trunc(arr[index * size + k] * mult + add);
        key[w++] = t;
        // Mix both halves of the double so large and small values hash apart.
        const lo = t | 0, hi = Math.floor(t / 4294967296) | 0;
        h = Math.imul(h ^ lo, 16777619); h = Math.imul(h ^ hi, 16777619);
      }
    }
    let slot = h & mask, found = -1;
    for (;;) {
      const e = table[slot];
      if (e < 0) break;
      let same = true;
      const base = e * width;
      for (let k = 0; k < width; k++) if (keys[base + k] !== key[k]) { same = false; break; }
      if (same) { found = e; break; }
      slot = (slot + 1) & mask;
    }
    if (found >= 0) { newIndices[i] = found; continue; }
    table[slot] = next;
    for (let k = 0; k < width; k++) keys.push(key[k]);
    sourceIndices.push(index);
    newIndices[i] = next++;
  }

  const result = geometry.clone();
  for (let j = 0; j < names.length; j++) {
    const a = attrs[j] as THREE.BufferAttribute;
    const size = a.itemSize;
    const out = new (a.array.constructor as new (n: number) => THREE.TypedArray)(sourceIndices.length * size);
    for (let n = 0; n < sourceIndices.length; n++) for (let k = 0; k < size; k++) out[n * size + k] = a.array[sourceIndices[n] * size + k];
    const made = new (a.constructor as new (arr: THREE.TypedArray, size: number, normalized: boolean, per: number) => THREE.BufferAttribute)(out, size, a.normalized, (a as unknown as { meshPerAttribute: number }).meshPerAttribute);
    made.setUsage(a.usage);
    made.name = a.name;
    made.gpuType = a.gpuType;
    result.setAttribute(names[j], made);
  }
  result.setIndex(newIndices);
  return result;
}
