import * as THREE from 'three';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';
import type { Footprint } from './scenery';

export function buildEmbankments(track: TrackModel, corners: {s: number; side: 1 | -1}[], structures: Footprint[]) {
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const projection = createProjection();
  const grass = new THREE.Color(0x536a36), sunlit = new THREE.Color(0x84934f);
  const tint = new THREE.Color();
  const anchors: {x: number; y: number}[] = [];
  const columns = 12, rows = 40, spacing = 4;
  for (const corner of corners) {
    const centre = track.poseAt(corner.s - 35, corner.side * (track.def.barrierOffset + 48));
    if (anchors.some(a => Math.hypot(a.x-centre.x, a.y-centre.y) < 180)) continue;
    const base = vertices.length / 3, clear: boolean[] = [];
    const dx = Math.cos(centre.heading), dy = Math.sin(centre.heading);
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= columns; j++) {
      const along = (i - rows/2) * spacing, across = (j - columns/2) * spacing;
      const x = centre.x + along*dx - across*dy, y = centre.y + along*dy + across*dx;
      const p = track.project(x, y, projection);
      let margin = Math.abs(p.lateral) - track.def.barrierOffset;
      for (const f of structures) {
        if (f.side * p.lateral > 0 && track.wrapS(p.s - f.s0 + 8) <= f.s1 - f.s0 + 16)
          margin = Math.min(margin, Math.abs(p.lateral) - f.latMax);
      }
      clear.push(margin > 6);
      const blend = THREE.MathUtils.smoothstep(margin, 8, 26);
      const crest = Math.sin(Math.PI*i/rows) ** 2 * Math.sin(Math.PI*j/columns) ** 2;
      const height = blend * crest * (10 + 2.5*Math.sin(i/6+j/5));
      vertices.push(x, height - 0.14, -y);
      tint.copy(grass).lerp(sunlit, 0.15 + 0.5*crest + 0.12*Math.sin(i/4+j/2));
      colors.push(tint.r,tint.g,tint.b);
    }
    const before = indices.length;
    for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
      const a = i*(columns+1)+j, b = a+columns+1;
      if (clear[a] && clear[b] && clear[a+1] && clear[b+1]) {
        indices.push(base+a,base+b,base+a+1,base+a+1,base+b,base+b+1);
      }
    }
    if (indices.length > before) anchors.push(centre);
  }
  if (!indices.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({vertexColors:true, roughness:1}));
  mesh.name = 'Brianza Park wooded banks';
  mesh.receiveShadow = true;
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,-1,0));
  // Sample the finished triangles once at planting time, including clipped edges.
  function groundHeight(x: number, z: number): number {
    if (!anchors.some(a => Math.abs(x-a.x) < 85 && Math.abs(z+a.y) < 85)) return 0;
    ray.ray.origin.set(x, 20, z);
    return Math.max(0, ray.intersectObject(mesh, false)[0]?.point.y ?? 0);
  }
  return {mesh, groundHeight};
}
