// Simplifies the sculpted parts and packs them into public/assets/ganpati.bin (near figure, near gold, far figure, far gold).
// Usage: node tools/raja/pack.mjs <dir written by sculpt.py>
// File: 49x49 f32 face depths; u32 meshes; per mesh u32 vertices, u32 triangles; then per mesh i16x3 position (1/5000), i8x3 normal + pad, u8x3 sRGB + part number, u32 indices.
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as S } from 'meshoptimizer';
await S.ready;
const dir = process.argv[2], LEVELS = [{ body: 18000, head: 26000, dhoti: 26000, shawl: 24000, ivory: 4000, flowers: 9000 }, { gold: 26000 }, { body: 3200, head: 3600, dhoti: 3200, shawl: 3600, ivory: 500, flowers: 1200 }, { gold: 4500 }];
const PART = { body: 0, head: 1, dhoti: 2, shawl: 3, ivory: 4, flowers: 5, gold: 6 };
const parts = ['body', 'head', 'dhoti', 'shawl', 'ivory', 'flowers', 'gold'].map((name) => {
  const b = readFileSync(`${dir}/${name}.bin`), a = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), [v, t] = new Uint32Array(a, 0, 2);
  let o = 8; const take = (T, n) => { const r = new T(a, o, n); o += n * 4; return r; };
  const pos = take(Float32Array, v * 3), nor = take(Float32Array, v * 3), col = take(Float32Array, v * 3), idx = take(Uint32Array, t * 3), att = new Float32Array(v * 6);
  for (let i = 0; i < v; i++) for (let j = 0; j < 3; j++) { att[i * 6 + j] = nor[i * 3 + j]; att[i * 6 + 3 + j] = col[i * 3 + j]; }
  return { name, pos, nor, col, idx, att };
});
const head = [LEVELS.length], chunks = [];
for (const budget of LEVELS) {
  const P = [], N = [], C = [], I = [];
  for (const p of parts.filter((q) => budget[q.name])) {
    const [idx] = S.simplifyWithAttributes(p.idx, p.pos, 3, p.att, 6, [0.3, 0.3, 0.3, 0.6, 0.6, 0.6], null, budget[p.name] * 3, 1, []), map = new Map();
    for (const i of idx) {
      let k = map.get(i);
      if (k === undefined) {
        k = P.length / 3; map.set(i, k);
        for (let j = 0; j < 3; j++) { P.push(Math.round(p.pos[i * 3 + j] * 5000)); N.push(Math.round(p.nor[i * 3 + j] * 127)); C.push(Math.round(p.col[i * 3 + j] * 255)); }
        N.push(0); C.push(PART[p.name]);
      }
      I.push(k);
    }
  }
  head.push(P.length / 3, I.length / 3);
  chunks.push(Buffer.from(new Int16Array(P).buffer), Buffer.alloc((4 - (P.length * 2) % 4) % 4), Buffer.from(new Int8Array(N).buffer), Buffer.from(new Uint8Array(C).buffer), Buffer.from(new Uint32Array(I).buffer));
}
const out = Buffer.concat([readFileSync(`${dir}/face.f32`), Buffer.from(new Uint32Array(head).buffer), ...chunks]);
writeFileSync('public/assets/ganpati.bin', out);
console.log(head.join(' '), (out.length / 1e6).toFixed(2), 'MB');
