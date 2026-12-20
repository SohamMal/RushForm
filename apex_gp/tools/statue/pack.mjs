// Simplifies the sculpted parts and packs them into public/assets/shivaji-maharaj.bin (two levels of detail).
// Usage: node tools/statue/pack.mjs <dir written by sculpt.py>
// File: u32 levels; per level u32 vertices, u32 triangles; then per level: i16x3 position (0.1 mm), i8x3 normal + u8 openness, u32 indices.
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as S } from 'meshoptimizer';
await S.ready;
const dir = process.argv[2], LEVELS = [{ horse: 42000, rider: 46000, head: 34000, sword: 1800, reins: 1600 }, { horse: 6500, rider: 8000, head: 5500, sword: 260, reins: 300 }];
const parts = Object.keys(LEVELS[0]).map((name) => {
  const b = readFileSync(`${dir}/${name}.bin`), a = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), [v, t] = new Uint32Array(a, 0, 2);
  let o = 8; const take = (T, n) => { const r = new T(a, o, n); o += n * 4; return r; };
  return { name, v, pos: take(Float32Array, v * 3), nor: take(Float32Array, v * 3), ao: take(Float32Array, v), idx: take(Uint32Array, t * 3) };
});
const head = [LEVELS.length], chunks = [];
for (const budget of LEVELS) {
  const P = [], N = [], I = [];
  for (const p of parts) {
    const [idx, err] = S.simplifyWithAttributes(p.idx, p.pos, 3, p.nor, 3, [0.35, 0.35, 0.35], null, budget[p.name] * 3, 1, []);
    const map = new Map();
    for (const i of idx) {
      let k = map.get(i);
      if (k === undefined) {
        k = P.length / 3; map.set(i, k);
        for (let j = 0; j < 3; j++) { P.push(Math.round(p.pos[i * 3 + j] * 10000)); N.push(Math.round(p.nor[i * 3 + j] * 127)); }
        N.push(Math.round(p.ao[i] * 127));
      }
      I.push(k);
    }
    console.log(p.name, p.idx.length / 3, '->', idx.length / 3, 'error', err.toFixed(4));
  }
  head.push(P.length / 3, I.length / 3);
  const pad = Buffer.alloc((4 - (P.length * 2) % 4) % 4);
  chunks.push(Buffer.from(new Int16Array(P).buffer), pad, Buffer.from(new Int8Array(N).buffer), Buffer.from(new Uint32Array(I).buffer));
}
const out = Buffer.concat([Buffer.from(new Uint32Array(head).buffer), ...chunks]);
writeFileSync('public/assets/shivaji-maharaj.bin', out);
console.log((out.length / 1e6).toFixed(2), 'MB');
