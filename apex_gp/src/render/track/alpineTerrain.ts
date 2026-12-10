import * as T from 'three';

const SIZE = 512, STEP = 6, ORIGIN = -1536;
export class AlpineTerrain {
  constructor(private readonly samples: Uint16Array) {
    if (samples.length !== SIZE * SIZE) throw new Error('Invalid Frostfall heightmap dimensions');
  }
  private sample(x: number, z: number) {
    return this.samples[z * SIZE + x] * (900 / 65535) - 0.12;
  }
  height(x: number, z: number) {
    const u = T.MathUtils.clamp((x - ORIGIN) / STEP, 0, SIZE - 1.00001);
    const v = T.MathUtils.clamp((z - ORIGIN) / STEP, 0, SIZE - 1.00001);
    const i = Math.floor(u), j = Math.floor(v);
    return T.MathUtils.lerp(T.MathUtils.lerp(this.sample(i,j), this.sample(i+1,j),u-i),
      T.MathUtils.lerp(this.sample(i,j+1), this.sample(i+1,j+1),u-i),v-j);
  }
  mesh() {
    const group = new T.Group();
    const mat = new T.MeshStandardMaterial({vertexColors:true,roughness:0.93});
    const snow = new T.Color(0xe3ecf3), rock = new T.Color(0x586672), tint = new T.Color();
    // Tiled geometry lets Three cull mountains outside the camera frustum.
    for (let row=0; row<SIZE-1; row+=64) for (let col=0; col<SIZE-1; col+=64) {
      const w=Math.min(64,SIZE-1-col), h=Math.min(64,SIZE-1-row);
      const geo=new T.PlaneGeometry(w*STEP,h*STEP,w,h);
      geo.rotateX(-Math.PI/2);
      const pos=geo.getAttribute('position'), colors=[];
      for(let j=0;j<=h;j++) for(let i=0;i<=w;i++) {
        const x=col+i,z=row+j;
        pos.setXYZ(j*(w+1)+i, ORIGIN+x*STEP,this.sample(x,z),ORIGIN+z*STEP);
        const dx=this.sample(Math.min(x+1,SIZE-1),z)-this.sample(Math.max(x-1,0),z);
        const dz=this.sample(x,Math.min(z+1,SIZE-1))-this.sample(x,Math.max(z-1,0));
        tint.copy(snow).lerp(rock,T.MathUtils.smoothstep(Math.hypot(dx,dz)/(2*STEP),0.38,1.0));
        colors.push(tint.r,tint.g,tint.b);
      }
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      geo.computeVertexNormals();
      const tile=new T.Mesh(geo,mat); tile.receiveShadow=true; group.add(tile);
    }
    return group;
  }
}

export async function loadAlpineTerrain() {
  const response=await fetch(new URL('../../content/terrain/frostfall.r16',import.meta.url));
  if(!response.ok) throw new Error('Could not load the Frostfall heightmap');
  return new AlpineTerrain(new Uint16Array(await response.arrayBuffer()));
}
