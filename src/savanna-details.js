import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export function seededRandom(seed){
  let state=(seed|0)^0x6d2b79f5;
  return ()=>{
    state=(Math.imul(state,1664525)+1013904223)|0;
    return (state>>>0)/4294967296;
  };
}

// Combine overlapping, irregular leaf masses into one draw call per crown.
export function makeFoliage(lobes,seed=0,detail=18){
  const parts=[],color=new THREE.Color();
  for(let n=0;n<lobes.length;n++){
    const [x,y,z,sx,sy,sz,tint]=lobes[n];
    const geo=new THREE.SphereGeometry(1,detail,Math.max(6,Math.round(detail*2/3)));
    const pos=geo.getAttribute('position'),colors=[];
    const base=new THREE.Color(tint),phase=seed*.71+n*2.39;
    for(let i=0;i<pos.count;i++){
      const px=pos.getX(i),py=pos.getY(i),pz=pos.getZ(i);
      const grain=Math.sin(px*13+pz*7+phase)*Math.cos(py*9-pz*11+phase);
      const radius=1+grain*.075;
      pos.setXYZ(i,px*radius,py*radius,pz*radius);
      color.copy(base).multiplyScalar(.88+Math.max(0,py)*.16+grain*.055);
      colors.push(color.r,color.g,color.b);
    }
    // Average normals at the duplicated sphere seams and poles after deformation.
    geo.computeVertexNormals();
    const normals=geo.getAttribute('normal'),seams=new Map(),normal=new THREE.Vector3();
    for(let i=0;i<pos.count;i++){
      const key=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(n=>Math.round(n*1e5)).join(',');
      if(!seams.has(key))seams.set(key,{sum:new THREE.Vector3(),ids:[]});
      const seam=seams.get(key);seam.sum.add(normal.fromBufferAttribute(normals,i));seam.ids.push(i);
    }
    for(const seam of seams.values()){
      seam.sum.normalize();for(const i of seam.ids)normals.setXYZ(i,seam.sum.x,seam.sum.y,seam.sum.z);
    }
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geo.scale(sx,sy,sz);geo.translate(x,y,z);parts.push(geo);
  }
  const geometry=mergeGeometries(parts,false);
  for(const part of parts)part.dispose();
  const foliage=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96}));
  foliage.castShadow=true;foliage.receiveShadow=true;return foliage;
}

export function makeShrubField(){
  const group=new THREE.Group(),random=seededRandom(71);
  const shades=['#778048','#83854c','#687541','#929052'],lobes=[];
  for(let i=0;i<8;i++){
    const a=i*Math.PI*2/7,r=i===7?0:.46;
    lobes.push([Math.cos(a)*r,.38+random()*.27,Math.sin(a)*r*.72,
      .36+random()*.19,.28+random()*.22,.34+random()*.18,shades[i%shades.length]]);
  }
  const prototype=makeFoliage(lobes,71);
  prototype.geometry.computeBoundingBox();
  prototype.geometry.translate(0,-prototype.geometry.boundingBox.min.y-.08,0);
  const bushes=new THREE.InstancedMesh(prototype.geometry,prototype.material,12);
  bushes.frustumCulled=false;group.add(bushes);

  const vertices=[],colors=[];
  const dry=new THREE.Color('#a68b51'),tip=new THREE.Color('#c4a765'),c=new THREE.Color();
  for(let i=0;i<13;i++){
    const a=random()*Math.PI*2,r=random()*.25,x=Math.cos(a)*r,z=Math.sin(a)*r;
    const dx=Math.cos(a)*(.12+random()*.2),dz=Math.sin(a)*(.12+random()*.2),h=.34+random()*.48;
    vertices.push(x-.035,0,z,x+.035,0,z,x+dx,h,z+dz);
    for(const t of [0,0,1]){c.copy(dry).lerp(tip,t);colors.push(c.r,c.g,c.b);}
  }
  const grassGeometry=new THREE.BufferGeometry();
  grassGeometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  grassGeometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  grassGeometry.computeVertexNormals();
  const grass=new THREE.InstancedMesh(grassGeometry,new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:1,side:THREE.DoubleSide
  }),36);
  grass.frustumCulled=false;group.add(grass);
  group.userData={bushes,grass};return group;
}

export function placeShrubField(group,index,treePositions){
  const random=seededRandom(index*7919+413),{bushes,grass}=group.userData;
  const dummy=new THREE.Object3D(),tint=new THREE.Color(),placed=[];
  const put=(mesh,n,x,z,sx,sy,sz)=>{
    dummy.position.set(x,-.14,z);dummy.rotation.set(0,random()*Math.PI*2,0);
    dummy.scale.set(sx,sy,sz);dummy.updateMatrix();mesh.setMatrixAt(n,dummy.matrix);
    const brightness=.82+random()*.25;
    tint.setRGB(brightness,brightness,brightness*(.92+random()*.08));mesh.setColorAt(n,tint);
  };
  const clusters=2+Math.floor(random()*4);
  for(let c=0;c<clusters&&placed.length<12;c++){
    const cx=-26+random()*52,cz=-6+random()*9,count=1+Math.floor(random()*3);
    for(let j=0;j<count&&placed.length<12;j++){
      const x=cx+(random()-.5)*5,z=cz+(random()-.5)*2.8;
      if(treePositions.some(([tx,tz])=>Math.hypot(x-tx,z-tz)<1.65)||
         placed.some(([px,pz])=>Math.hypot(x-px,z-pz)<1.05))continue;
      const size=.6+random()*.95;
      put(bushes,placed.length,x,z,size,size*(.72+random()*.4),size);
      placed.push([x,z]);
    }
  }
  bushes.count=placed.length;
  const grassCount=12+Math.floor(random()*20);
  for(let i=0;i<grassCount;i++){
    const near=placed.length&&random()<.65?placed[Math.floor(random()*placed.length)]:null;
    const x=near?near[0]+(random()-.5)*4:-28+random()*56;
    const z=near?near[1]+(random()-.5)*2:-6+random()*10;
    const size=.65+random()*.65;put(grass,i,x,z,size,size,size);
  }
  grass.count=grassCount;
  for(const mesh of [bushes,grass]){
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
}
