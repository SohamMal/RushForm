import * as THREE from 'three';

export function createTrack(scene) {
  const points = [
    new THREE.Vector3(0,0,42), new THREE.Vector3(48,0,48), new THREE.Vector3(82,0,28),
    new THREE.Vector3(91,0,-8), new THREE.Vector3(65,0,-42), new THREE.Vector3(24,0,-55),
    new THREE.Vector3(-18,0,-48), new THREE.Vector3(-63,0,-53), new THREE.Vector3(-91,0,-25),
    new THREE.Vector3(-84,0,17), new THREE.Vector3(-57,0,49), new THREE.Vector3(-20,0,57)
  ];
  const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal');
  const samples = 420, roadWidth = 15;
  const centers = curve.getPoints(samples);
  const vertices = [], uvs = [], indices = [];
  for (let i=0;i<=samples;i++) {
    const t = i/samples;
    const c = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();
    const side = new THREE.Vector3(-tangent.z,0,tangent.x).normalize();
    for (const sign of [-1,1]) {
      const v = c.clone().addScaledVector(side, sign*roadWidth/2);
      vertices.push(v.x,0.12,v.z); uvs.push(i/samples, sign===-1?0:1);
    }
    if (i<samples) {
      const a=i*2,b=a+1,c=a+2,d=a+3;
      indices.push(a,c,b,b,c,d);
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  roadGeo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  roadGeo.setIndex(indices); roadGeo.computeVertexNormals();
  const road = new THREE.Mesh(roadGeo,new THREE.MeshStandardMaterial({color:0x30363b,roughness:0.95,side:THREE.DoubleSide}));
  road.receiveShadow=true; scene.add(road);

  // Grass infield and broad runoff terrain.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(500,500),new THREE.MeshStandardMaterial({color:0x47734b,roughness:1}));
  ground.rotation.x=-Math.PI/2; ground.position.y=-0.12; ground.receiveShadow=true; scene.add(ground);

  // Edge lines and kerbs as short alternating blocks along both road edges.
  const kerbMatA = new THREE.MeshStandardMaterial({color:0xe8e9e7,roughness:0.8});
  const kerbMatB = new THREE.MeshStandardMaterial({color:0xd83a35,roughness:0.8});
  const edgeMat = new THREE.MeshStandardMaterial({color:0xf2f2ed});
  for(let i=0;i<samples;i++){
    const t=i/samples,c=curve.getPoint(t),tan=curve.getTangent(t).normalize();
    const side=new THREE.Vector3(-tan.z,0,tan.x).normalize();
    for(const sign of [-1,1]){
      const edge=c.clone().addScaledVector(side,sign*(roadWidth/2-0.55));
      const curb=new THREE.Mesh(new THREE.BoxGeometry(1.05,0.16,1.35),Math.floor(i/3)%2?kerbMatA:kerbMatB);
      curb.position.set(edge.x,0.22,edge.z); curb.rotation.y=Math.atan2(-tan.x,-tan.z); scene.add(curb);
      if(i%2===0){
        const linePos=c.clone().addScaledVector(side,sign*(roadWidth/2-0.18));
        const line=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.025,1.2),edgeMat);
        line.position.set(linePos.x,0.205,linePos.z); line.rotation.y=Math.atan2(-tan.x,-tan.z); scene.add(line);
      }
    }
  }

  // Simple barriers at selected outer sections.
  const barrierMat=new THREE.MeshStandardMaterial({color:0xbfc6ca,metalness:0.25,roughness:0.7});
  const wallOffset = roadWidth / 2 + 4;
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1), barrierMat, samples*2);
  const piece = new THREE.Object3D();
  for (let i=0; i<samples; i++) {
    for (const [lane, sign] of [-1,1].entries()) {
      const endpoints = [i,i+1].map(j => {
        const dir = curve.getTangent(j/samples);
        return centers[j].clone().addScaledVector(new THREE.Vector3(-dir.z,0,dir.x),sign*wallOffset);
      });
      const [a,b] = endpoints;
      piece.position.copy(a).lerp(b,0.5).y=0.65;
      piece.rotation.y=Math.atan2(b.x-a.x,b.z-a.z);
      piece.scale.set(0.4,1.3,a.distanceTo(b)+0.05);
      piece.updateMatrix();
      rails.setMatrixAt(i*2+lane,piece.matrix);
    }
  }
  scene.add(rails);

  // Start/finish stripe, oriented perpendicular to track tangent.
  const start=curve.getPoint(0), tangent=curve.getTangent(0).normalize();
  const stripe=new THREE.Mesh(new THREE.BoxGeometry(roadWidth,0.035,1.1),new THREE.MeshStandardMaterial({color:0xffffff}));
  stripe.position.set(start.x,0.22,start.z); stripe.rotation.y=Math.atan2(-tangent.x,-tangent.z); scene.add(stripe);
  for(let x=-7.0;x<7;x+=1.0){
    const checker=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.045,1.12),new THREE.MeshStandardMaterial({color:Math.round(x)%2?0x15191d:0xffffff}));
    checker.position.set(start.x+x*Math.cos(stripe.rotation.y),0.245,start.z-x*Math.sin(stripe.rotation.y)); checker.rotation.y=stripe.rotation.y; scene.add(checker);
  }

  // Trackside gantry and braking boards are readable from the driving line.
  const gantry = new THREE.Group();
  gantry.position.copy(start);
  gantry.rotation.y = stripe.rotation.y;
  scene.add(gantry);
  function sign(parent, label, width, height, x, y, z) {
    const canvas = document.createElement('canvas');
    canvas.width = 768; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#111e28'; ctx.fillRect(0,0,768,128);
    ctx.fillStyle = '#d7ff3f'; ctx.fillRect(0,118,768,10);
    ctx.font = 'bold 84px Arial'; ctx.textAlign = 'center';
    ctx.fillText(label,384,92);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(new THREE.BoxGeometry(width,height,0.18),
      new THREE.MeshBasicMaterial({map:texture}));
    board.position.set(x,y,z); parent.add(board);
    return board;
  }
  for(const x of [-9,9]){
    const post=new THREE.Mesh(new THREE.BoxGeometry(0.5,6,0.6),barrierMat);
    post.position.set(x,3,0); gantry.add(post);
  }
  sign(gantry,'APEX GP   /   GRAND VALLEY',19,1.8,0,6,0);
  for(const t of [0.17,0.54,0.76]){
    for(const meters of [30,15]){
      const u=(t-meters/curve.getLength()+1)%1;
      const pos=curve.getPointAt(u), dir=curve.getTangentAt(u);
      const board=sign(scene,String(meters),2.3,1.2,pos.x-dir.z*9,1,pos.z+dir.x*9);
      board.rotation.y=Math.atan2(-dir.x,-dir.z);
    }
  }

  // Scattered stylized trees and grandstand-like structures.
  const trunkMat=new THREE.MeshStandardMaterial({color:0x59432d});
  const leafMat=new THREE.MeshStandardMaterial({color:0x1e5738,roughness:1});
  for(let i=0;i<110;i++){
    const t=(i*0.61803398875)%1,c=curve.getPoint(t),tan=curve.getTangent(t).normalize();
    const side=new THREE.Vector3(-tan.z,0,tan.x).normalize();
    const sign=i%2?1:-1, offset=20+(i%5)*5;
    const p=c.clone().addScaledVector(side,sign*offset);
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.25,0.38,2.3,6),trunkMat);
    trunk.position.set(p.x,1.05,p.z); scene.add(trunk);
    const crown=new THREE.Mesh(new THREE.ConeGeometry(2.1,5.0,7),leafMat);
    crown.position.set(p.x,4.0,p.z); scene.add(crown);
  }
  const stand=new THREE.Group();
  for(let i=0;i<8;i++){
    const tier=new THREE.Mesh(new THREE.BoxGeometry(25,0.65,1.4),new THREE.MeshStandardMaterial({color:i%2?0x35495b:0x526477}));
    tier.position.set(0,0.5+i*0.72,i*1.1); stand.add(tier);
  }
  stand.position.set(-112,0,-4); stand.rotation.y=0.25; scene.add(stand);

  function nearest(point){
    let bestD=Infinity, bestT=0, nx=0, nz=0, lateral=0;
    for(let i=0;i<samples;i++){
      const a=centers[i], b=centers[i+1], dx=b.x-a.x, dz=b.z-a.z;
      const px=point.x-a.x,pz=point.z-a.z,len2=dx*dx+dz*dz;
      const u=Math.max(0,Math.min(1,(px*dx+pz*dz)/len2));
      const ex=px-u*dx, ez=pz-u*dz, d=ex*ex+ez*ez;
      if(d>=bestD) continue;
      bestD=d; bestT=(i+u)/samples;
      const len=Math.sqrt(len2);
      nx=-dz/len; nz=dx/len;
      lateral=ex*nx+ez*nz;
    }
    return {distance:Math.sqrt(bestD), lateral,nx,nz,t:bestT%1,onRoad:bestD<=roadWidth*roadWidth/4};
  }
  return {wallOffset,curve,nearest,start,tangent,roadWidth};
}
