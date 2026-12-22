import * as THREE from 'three';

/**
 * The equestrian statue of Chhatrapati Shivaji Maharaj: original sculpture made by tools/statue (visual only).
 * Life-size metres, x forward, y up, hooves at y = 0. Bronze, darker and greener where rain and dust settle.
 */
export function shivajiSculpture(url = `${import.meta.env.BASE_URL}assets/shivaji-maharaj.bin`): THREE.LOD {
  const lod = new THREE.LOD(); lod.name = 'Chhatrapati Shivaji Maharaj';
  const bronze = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.52, metalness: 0.6 });
  void fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`statue: ${r.status}`)))).then((buf) => {
    const head = new Uint32Array(buf, 0, 1 + new Uint32Array(buf, 0, 1)[0] * 2), levels = head[0];
    let o = head.byteLength;
    for (let l = 0; l < levels; l++) {
      const v = head[1 + l * 2], t = head[2 + l * 2];
      const p = new Int16Array(buf, o, v * 3); o += v * 6 + ((4 - (v * 6) % 4) % 4);
      const n = new Int8Array(buf, o, v * 4); o += v * 4;
      const idx = new Uint32Array(buf, o, t * 3); o += t * 12;
      const pos = new Float32Array(v * 3), nor = new Float32Array(v * 3), col = new Float32Array(v * 3);
      const deep = new THREE.Color(0x2a2118), patina = new THREE.Color(0x55604c), metal = new THREE.Color(0x6b4a2e), worn = new THREE.Color(0x9c7444), c = new THREE.Color();
      for (let i = 0; i < v; i++) {
        for (let j = 0; j < 3; j++) { pos[i * 3 + j] = p[i * 3 + j] / 10000; nor[i * 3 + j] = n[i * 4 + j] / 127; }
        const open = n[i * 4 + 3] / 127, up = nor[i * 3 + 1];
        c.copy(deep).lerp(metal, THREE.MathUtils.smoothstep(open, 0.2, 0.8)).lerp(worn, THREE.MathUtils.smoothstep(open, 0.86, 1) * 0.5);
        c.lerp(patina, (1 - THREE.MathUtils.smoothstep(open, 0.25, 0.75)) * 0.18 + Math.max(0, up - 0.6) * 0.18);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const m = new THREE.Mesh(g, bronze); m.castShadow = true; m.receiveShadow = true;
      lod.addLevel(m, l * 75);
    }
  }).catch((e: unknown) => console.warn(e));
  return lod;
}
