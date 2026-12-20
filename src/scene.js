import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {makeDistantTerrain,makeVolcano,makeSkyDome,duneHeight} from './distant-landscape.js';
import {seededRandom,makeFoliage,makeShrubField,placeShrubField} from './savanna-details.js';
import { CREATORS, ZONES } from './creators.js';
import { CANNON_MUZZLE_OFFSET, BURGER_BITE_PHASES } from './game.js';
import { FrameQuality } from './frame-quality.js';

const v=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const randomBetween=(min,max)=>min+Math.random()*(max-min);
const pilotSide=new THREE.Vector3(0,0,-1),pilotForward=new THREE.Vector3(),pilotBelly=new THREE.Vector3(),pilotBasis=new THREE.Matrix4();
const uprightRotation=new THREE.Quaternion();
const standingArms=[-1,1].map(side=>new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,side*.32)));
function orientPilot(root,heading){
  pilotForward.set(Math.cos(heading),Math.sin(heading),0);
  pilotBelly.set(Math.sin(heading),-Math.cos(heading),0);
  pilotBasis.makeBasis(pilotSide,pilotForward,pilotBelly);root.quaternion.setFromRotationMatrix(pilotBasis);
}
// Independent, smoothly interpolated poses keep the arms from moving in a swim cycle.
function flightNoise(time,side,channel){
  const index=Math.floor(time),u=time-index;
  const sample=i=>{
    let n=Math.imul(i+side*1031+channel*7919,0x45d9f3b);
    n=Math.imul(n^(n>>>16),0x45d9f3b);
    return ((n^(n>>>16))>>>0)/2147483648-1;
  };
  const a=sample(index-1),b=sample(index),c=sample(index+1),d=sample(index+2);
  return THREE.MathUtils.clamp(b+.5*u*(c-a+u*(2*a-5*b+4*c-d+u*(3*(b-c)+d-a))),-1,1);
}
export function flightArmMotion(t,side,fall,flap,bodyLag){
  const sign=side===0?-1:1;
  const clock=t*(side===0?2.12:1.83)+.28*Math.sin(t*1.7+side*2)+.13*Math.sin(t*3.1+side*4);
  const reach=flightNoise(clock,side,0),twist=flightNoise(clock,side,1);
  const spread=flightNoise(clock,side,2),bend=flightNoise(clock,side,3);
  const launch=THREE.MathUtils.smoothstep(t,0,.18);
  return {
    x:launch*THREE.MathUtils.clamp(reach*(1.55+.7*fall)+bodyLag*.2+sign*flap*.35,-2.35,2.35),
    y:launch*twist*(.17+.13*fall),
    z:sign*(.32*(1-launch)+launch*(.94+.49*spread+.15*fall)),
    elbowX:-.22+launch*bend*.23,
    elbowZ:-sign*(.24+launch*.16*twist)
  };
}
const armDown=new THREE.Vector3(0,-1,0);
// Reach forward, sweep back along the sides, then recover with bent elbows.
export function swimStroke(progress,side){
  const sign=side===0?-1:1;
  const poses=[
    [0,v(sign*.28,-.96,.14),-.10],
    [.20,v(sign*.34,.97,.12),-.03],
    [.46,v(sign*.50,.02,.87),-.08],
    [.73,v(sign*.28,-.96,.14),-.04],
    [.88,v(sign*.32,-.42,.84),-1.10],
    [1,v(sign*.28,-.96,.14),-.10]
  ];
  const phase=THREE.MathUtils.clamp(progress,0,1);
  let index=0;
  while(index<poses.length-2&&phase>poses[index+1][0])index++;
  const [start,from,elbowFrom]=poses[index],[end,to,elbowTo]=poses[index+1];
  const fraction=(phase-start)/(end-start);
  const blend=fraction*fraction*(3-2*fraction);
  const direction=from.lerp(to,blend).normalize();
  const shoulder=new THREE.Quaternion().setFromUnitVectors(armDown,direction);
  const elbow=new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.lerp(elbowFrom,elbowTo,blend),0,-sign*.12*Math.sin(Math.PI*phase)));
  return {shoulder,elbow};
}
function reachHand(shoulder,elbow,target,side){
  const start=shoulder.position,aim=target.clone().sub(start),distance=aim.length();
  aim.normalize();
  const pole=new THREE.Vector3(side,-.45,.12);
  pole.addScaledVector(aim,-pole.dot(aim)).normalize();
  const upper=.31,lower=.34,d=THREE.MathUtils.clamp(distance,.04,upper+lower-.001);
  const along=(upper*upper-lower*lower+d*d)/(2*d);
  const bend=Math.sqrt(Math.max(0,upper*upper-along*along));
  const elbowDir=aim.clone().multiplyScalar(along).addScaledVector(pole,bend).normalize();
  const handDir=aim.clone().multiplyScalar(d).addScaledVector(elbowDir,-upper).normalize();
  shoulder.quaternion.setFromUnitVectors(armDown,elbowDir);
  handDir.applyQuaternion(shoulder.quaternion.clone().invert());
  elbow.quaternion.setFromUnitVectors(armDown,handDir);
}
const mat=(color,roughness=.65,metalness=0,extra={})=>new THREE.MeshStandardMaterial({color,roughness,metalness,...extra});
const palette={navy:'#17253d',blue:'#394c70',cream:'#f4dfbb',skin:'#f3b99a',shirt:'#d4e4f2',pants:'#3b465c',gold:'#ffd266',acid:'#b6fa63'};

function mesh(geometry,material,x=0,y=0,z=0){const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m;}
const roundedGeometryCache=new Map();
function roundedBox(width,height,depth,radius=.18){
  const key=[width,height,depth,radius].join(',');
  if(!roundedGeometryCache.has(key)){
    roundedGeometryCache.set(key,new RoundedBoxGeometry(width,height,depth,2,radius));
  }
  return roundedGeometryCache.get(key);
}
function softMesh(width,height,depth,material,x=0,y=0,z=0,radius=.18){return mesh(roundedBox(width,height,depth,radius),material,x,y,z);}
function labelSprite(text,color='#f5f7ff'){
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=112;
  const c=canvas.getContext('2d');c.fillStyle='rgba(12,18,31,.72)';
  const r=24;c.beginPath();c.roundRect(4,4,632,104,r);c.fill();
  c.strokeStyle='rgba(255,255,255,.2)';c.lineWidth=2;c.stroke();c.fillStyle=color;
  c.font='600 42px Arial,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(text,320,56,600);
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:true}));sprite.scale.set(4.0,.7,1);return sprite;
}
function limb(length,radius,color){return mesh(new THREE.CapsuleGeometry(radius,length,radius*6,7),mat(color,.62),0,-length*.5,0);}
function makePilotLeg(side,sole){
  const hip=new THREE.Group();hip.add(limb(.49,.15,palette.pants));
  const boot=new THREE.Group();boot.position.set(0,-.63,.02);boot.rotation.y=side*.06;boot.userData.side=side;
  const upper=mat(palette.pants,.65),cuff=mat('#303b50',.72);
  const ankle=mesh(new THREE.SphereGeometry(1,16,12),cuff,0,.035,0);ankle.scale.set(.133,.14,.14);boot.add(ankle);
  const shoe=mesh(new THREE.SphereGeometry(1,18,12),upper,0,-.015,.095);shoe.scale.set(.145,.125,.25);boot.add(shoe);
  const footprint=new THREE.Shape();footprint.moveTo(0,-.16);
  footprint.bezierCurveTo(-.12,-.16,-.16,-.11,-.16,.01);footprint.bezierCurveTo(-.17,.23,-.14,.36,0,.365);
  footprint.bezierCurveTo(.14,.36,.17,.23,.16,.01);footprint.bezierCurveTo(.16,-.11,.12,-.16,0,-.16);footprint.closePath();
  const soleGeometry=new THREE.ExtrudeGeometry(footprint,{depth:.065,bevelEnabled:true,bevelSize:.008,bevelThickness:.008,bevelSegments:3,curveSegments:12});
  const outsole=mesh(soleGeometry,sole,0,-.077,0);outsole.rotation.x=Math.PI/2;boot.add(outsole);
  const tread=mat('#43516a',.83);
  for(const z of [-.08,.015,.11,.205,.29])boot.add(mesh(new THREE.BoxGeometry(z>.25?.16:.22,.012,.024),tread,0,-.151,z));
  for(const z of [.12,.19])boot.add(softMesh(.15,.018,.024,cuff,0,.09,z,.012));
  hip.add(boot);
  return {hip,boot};
}
function makeAcacia(x,height,variant=0){
  const tree=new THREE.Group(),random=seededRandom(variant+101);tree.position.x=x;
  const bark=mat(variant%2?'#70553a':'#80603d',.94),branch=mat('#76563a',.94);
  const palette=['#788047','#687842','#85894c','#939458'];
  const trunkHeight=height*.68,canopyY=height*.91,lean=(random()-.5)*.45;
  const foot=v(0,0,0),bend=v(lean,trunkHeight*.51,0),fork=v(lean*.65,trunkHeight*.94,0);
  treeBranch(tree,foot,bend,.39,.27,bark);treeBranch(tree,bend,fork,.27,.19,bark);
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+variant*.4;
    treeBranch(tree,v(0,.27,0),v(Math.cos(a)*.64,.015,Math.sin(a)*.5),.13,.045,bark);
  }
  for(const side of [-1,1]){
    const joint=v(side*1.65,canopyY-.55,side*.12);
    treeBranch(tree,fork,joint,.19,.12,branch);
    for(const reach of [2.05,3.55]){
      const tip=v(side*reach,canopyY-.04,side*(reach===2.05?-.62:.3));
      treeBranch(tree,joint,tip,.11,.055,branch);
    }
  }
  treeBranch(tree,fork,v(lean,canopyY+.08,-.65),.14,.06,branch);
  const lobes=[[0,canopyY,0,3.7,.48,1.35,palette[variant%4]]];
  for(let i=0;i<15;i++){
    const a=i*Math.PI*2/15,r=.75+random()*.2;
    lobes.push([Math.cos(a)*3.65*r,canopyY+(random()-.3)*.35,Math.sin(a)*1.25*r,
      .83+random()*.55,.36+random()*.3,.56+random()*.35,palette[(variant+i)%4]]);
  }
  for(let i=0;i<5;i++){
    lobes.push([(random()-.5)*4.8,canopyY+.38+random()*.18,(random()-.5)*1.3,
      .85+random()*.55,.34+random()*.2,.65+random()*.32,palette[(variant+i+2)%4]]);
  }
  tree.add(makeFoliage(lobes,variant));return finishTreeBranches(tree);
}
function treeBranch(root,start,end,baseRadius,tipRadius,material){
  const direction=end.clone().sub(start),length=direction.length();
  const rotation=new THREE.Quaternion().setFromUnitVectors(v(0,1,0),direction.normalize());
  const transform=new THREE.Matrix4().compose(start.clone().add(end).multiplyScalar(.5),rotation,v(1,1,1));
  const branch=new THREE.CylinderGeometry(tipRadius,baseRadius,length,12);
  branch.applyMatrix4(transform);
  // A rounded joint closes the seam where successive branches meet.
  const joint=new THREE.SphereGeometry(tipRadius*1.04,12,8);
  joint.translate(end.x,end.y,end.z);
  const parts=root.userData.branchParts??=new Map();
  if(!parts.has(material))parts.set(material,[]);
  parts.get(material).push(branch,joint);
}
function finishTreeBranches(root){
  for(const [material,parts] of root.userData.branchParts||[]){
    const geometry=mergeGeometries(parts,false);
    for(const part of parts)part.dispose();
    root.add(mesh(geometry,material));
  }
  delete root.userData.branchParts;
  return root;
}
function makeBaobab(x,height,variant){
  const tree=new THREE.Group();tree.position.x=x;
  const bark=mat(variant%2?'#8a7050':'#927754',.98);
  const trunkHeight=height*.65,points=[[.92,0],[1.08,.07],[1.2,.23],[1.12,.45],[.82,.7],[.52,.9],[.42,1]];
  const trunkGeo=new THREE.LatheGeometry(points.map(([r,y])=>new THREE.Vector2(r*height/8,y*trunkHeight)),18);
  const trunk=mesh(trunkGeo,bark);tree.add(trunk);
  const crowns=[];
  for(let i=0;i<5;i++){
    const a=i*Math.PI*2/5+variant*.4,dx=Math.cos(a),dz=Math.sin(a)*.56;
    const start=v(dx*.16,trunkHeight*.79,dz*.16),joint=v(dx*1.55,trunkHeight+height*.09,dz*1.55);
    const tip=v(dx*(2.35+(i%2)*.35),height*(.88+(i%3)*.035),dz*2.35);
    treeBranch(tree,start,joint,.24,.14,bark);treeBranch(tree,joint,tip,.14,.065,bark);
    const shades=['#727747','#80834e','#909057'];
    crowns.push([tip.x,tip.y,tip.z,1.22,.47,.95,shades[(i+variant)%3]]);
    crowns.push([tip.x+dx*.53,tip.y+.22,tip.z+dz*.4,.79,.38,.68,shades[(i+1+variant)%3]]);
  }
  tree.add(makeFoliage(crowns,variant+51));
  return finishTreeBranches(tree);
}
function makeYoungAcacia(x,height,variant){
  const tree=new THREE.Group();tree.position.x=x;
  const bark=mat('#795b3b',.94),leaf=mat(variant%2?'#778549':'#8a8b50',.97);
  const fork=v(0,height*.55,0);
  treeBranch(tree,v(0,0,0),fork,.17,.1,bark);
  for(let i=-1;i<=1;i++){
    const tip=v(i*height*.25,height*(.87+(i===0 ? .1 : 0)),i*.15);
    treeBranch(tree,fork,tip,.09,.04,bark);
    const crown=mesh(new THREE.SphereGeometry(1,14,8),leaf,tip.x,tip.y,tip.z);
    crown.scale.set(height*.25,.24,height*.19);tree.add(crown);
  }
  return finishTreeBranches(tree);
}
let sandTexture;
function makeSandTexture(){
  if(sandTexture)return sandTexture;
  const size=256,pixels=new Uint8Array(size*size*4),tau=Math.PI*2;
  const hash=(x,y,n)=>{
    x=((x%n)+n)%n;y=((y%n)+n)%n;
    let h=Math.imul(x+31,374761393)^Math.imul(y+17,668265263);
    h=Math.imul(h^(h>>>13),1274126177);
    return ((h^(h>>>16))>>>0)/4294967296;
  };
  const noise=(u,v,n)=>{
    const x=u*n,y=v*n,ix=Math.floor(x),iy=Math.floor(y);
    let fx=x-ix,fy=y-iy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
    const a=THREE.MathUtils.lerp(hash(ix,iy,n),hash(ix+1,iy,n),fx);
    const b=THREE.MathUtils.lerp(hash(ix,iy+1,n),hash(ix+1,iy+1,n),fx);
    return THREE.MathUtils.lerp(a,b,fy);
  };
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,low=noise(u,v,4),mid=noise(u,v,16);
    const ripple=Math.sin(tau*(v*20+low*.75+Math.sin(u*tau*3)*.35));
    const grain=hash(x,y,size);
    const value=Math.round(234+low*9+mid*5+ripple*2.5+grain*5);
    const i=(y*size+x)*4;pixels.set([value,value,value,255],i);
  }
  sandTexture=new THREE.DataTexture(pixels,size,size);
  sandTexture.colorSpace=THREE.SRGBColorSpace;
  sandTexture.wrapS=sandTexture.wrapT=THREE.RepeatWrapping;
  sandTexture.magFilter=THREE.LinearFilter;sandTexture.minFilter=THREE.LinearMipMapLinearFilter;
  sandTexture.generateMipmaps=true;sandTexture.anisotropy=4;sandTexture.needsUpdate=true;
  return sandTexture;
}
let contactTexture,contactGeometry;
const contactMaterials=new Map();
function contactShadow(rx,rz,opacity=.24){
  if(!contactTexture){
    const size=64,pixels=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const r=Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1);
      const alpha=1-THREE.MathUtils.smoothstep(r,.18,1);
      pixels.set([255,255,255,Math.round(alpha*255)],(y*size+x)*4);
    }
    contactTexture=new THREE.DataTexture(pixels,size,size);
    contactTexture.magFilter=THREE.LinearFilter;contactTexture.minFilter=THREE.LinearFilter;
    contactTexture.needsUpdate=true;
    contactGeometry=new THREE.PlaneGeometry(2,2);
  }
  if(!contactMaterials.has(opacity))contactMaterials.set(opacity,new THREE.MeshBasicMaterial({
    color:'#49351f',map:contactTexture,transparent:true,opacity,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
  }));
  const shadow=new THREE.Mesh(contactGeometry,contactMaterials.get(opacity));
  shadow.rotation.x=-Math.PI/2;shadow.scale.set(rx,rz,1);shadow.renderOrder=1;return shadow;
}
function treeContactShadow(x,z,rx,rz){
  const shadow=contactShadow(rx*1.55,rz*1.55,.3);shadow.position.set(x,-.105,z);return shadow;
}
function makeDistantTree(variant){
  if(variant%3===0){
    const tree=new THREE.Group(),random=seededRandom(variant+621),height=6.2+random()*2;
    const bark=mat('#927754',.98),trunkHeight=height*.64;
    const trunk=new THREE.LatheGeometry([[.64,0],[.88,.12],[.98,.37],[.83,.68],[.46,1]].map(
      ([r,y])=>new THREE.Vector2(r*height/7,y*trunkHeight)),14);
    tree.add(mesh(trunk,bark));
    const crowns=[];
    for(let i=0;i<5;i++){
      const a=i*Math.PI*2/5+variant*.4,dx=Math.cos(a),dz=Math.sin(a);
      const joint=v(dx*1.1,trunkHeight+.4,dz*.65);
      const tip=v(dx*2.15,height*(.85+random()*.1),dz*1.35);
      treeBranch(tree,v(dx*.12,trunkHeight*.8,dz*.12),joint,.22,.12,bark);
      treeBranch(tree,joint,tip,.12,.06,bark);
      crowns.push([tip.x,tip.y,tip.z,1.15,.55,.88,['#788047','#687842','#85894c'][i%3]]);
    }
    tree.add(makeFoliage(crowns,variant,10));return finishTreeBranches(tree);
  }
  return makeDistantAcacia(variant);
}
function makeDistantAcacia(variant){
  const tree=new THREE.Group(),random=seededRandom(variant+507);
  const bark=mat('#806443',.98),height=6.4+random()*2;
  const fork=v((random()-.5)*.4,height*.55,0);
  treeBranch(tree,v(0,0,0),fork,.32,.16,bark);
  const lobes=[[0,height*.91,0,2.55,.65,1.22,'#788047']];
  for(let i=0;i<4;i++){
    const side=i<2?-1:1,tip=v(side*(.85+(i%2)*1.45),height*(.84+random()*.08),(random()-.5)*1.2);
    treeBranch(tree,fork,tip,.13,.055,bark);
    lobes.push([tip.x,tip.y+.08,tip.z,1.15+random()*.35,.52+random()*.2,.88,
      ['#788047','#687842','#85894c','#939458'][i]]);
  }
  for(let i=0;i<3;i++){
    lobes.push([(random()-.5)*3,height*.91+.32,(random()-.5)*1.1,.95,.42,.78,'#85894c']);
  }
  tree.add(makeFoliage(lobes,variant,10));
  return finishTreeBranches(tree);
}
function makeSavannaBackdrop(x,variant=0){
  const root=new THREE.Group();root.position.set(x,0,-16);
  const mainX=variant%3===0?-7:variant%3===1?4:0,mainHeight=7.4+(variant%4)*.62;
  const mainTree=makeAcacia(mainX,mainHeight,variant);mainTree.position.set(mainX,-.14,-2);root.add(mainTree);
  const farTree=variant%3===1||variant%2===0
    ?makeBaobab(variant%2?19:-20,7.8+(variant%3)*.65,variant)
    :makeAcacia(variant%2?19:-20,6.1+(variant%3)*.5,variant+1);
  farTree.position.y=-.14;farTree.position.z=-7;root.add(farTree);
  const sapling=makeYoungAcacia(variant%2?-15:15,3.8+(variant%3)*.55,variant);
  sapling.position.y=-.14;sapling.position.z=1;root.add(sapling);
  root.add(treeContactShadow(mainX,-2,.85,.53),treeContactShadow(farTree.position.x,-7,1.35,.8),treeContactShadow(sapling.position.x,1,.48,.34));
  const shrubs=makeShrubField();root.add(shrubs);
  root.userData.shrubField=shrubs;
  root.userData.distantTrees=Array.from({length:2},(_,i)=>{
    const tree=makeDistantTree(variant*2+i);
    const shadow=contactShadow(1.05,.72,.3);
    root.add(tree,shadow);return {tree,shadow};
  });
  root.userData.treePositions=[[mainX,-2],[farTree.position.x,-7],[sapling.position.x,1]];
  return root;
}
function makeGroundItem(type){
  const root=new THREE.Group();
  if(type==='burger'){
    const bun=mat('#d99b4d',.62),patty=mat('#513629',.9),cheese=mat('#f3c94f',.58),lettuce=mat('#64a94d',.74),plate=mat('#d9e3eb',.35,.08);
    root.add(mesh(new THREE.CylinderGeometry(.56,.62,.16,24),plate,0,.2,0));
    const bottom=mesh(new THREE.SphereGeometry(.54,18,12),bun,0,.42,0);bottom.scale.y=.35;root.add(bottom);
    root.add(mesh(new THREE.CylinderGeometry(.48,.5,.18,24),patty,0,.56,0));
    const leaf=mesh(new THREE.TorusGeometry(.48,.09,7,24),lettuce,0,.7,0);leaf.rotation.x=Math.PI/2;root.add(leaf);
    const top=mesh(new THREE.SphereGeometry(.53,18,12,0,Math.PI*2,0,Math.PI/2),bun,0,.77,0);top.scale.y=.52;root.add(top);
    for(const [x,z] of [[-.22,.2],[.16,.27],[.31,-.1],[-.27,-.15]])root.add(mesh(new THREE.SphereGeometry(.035,7,6),mat('#fff0cc',.55),x,1.02,z));
  }else if(type==='spring'){
    const steel=mat('#c5d5e5',.26,.72),gold=mat('#ffca58',.32,.42,{emissive:'#c9851c',emissiveIntensity:.18});
    root.add(softMesh(1.05,.17,.9,steel,0,.18,0,.08));root.add(softMesh(.92,.13,.8,gold,0,1.12,0,.06));
    const points=[];for(let i=0;i<=84;i++){const t=i/84,a=t*Math.PI*10;points.push(v(Math.cos(a)*.37,.32+t*.69,Math.sin(a)*.37));}
    root.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),100,.07,9,false),steel));
    for(const z of [-.42,.42])root.add(mesh(new THREE.SphereGeometry(.09,10,8),gold,0,1.09,z));
  }else if(type==='disco'){
    const body=mat('#252a3d',.38,.38),top=mat('#596378',.3,.35),vinyl=mat('#111620',.24,.42),silver=mat('#c1cad5',.27,.55);
    root.add(softMesh(1.85,.51,.95,body,0,.405,0,.07));root.add(softMesh(1.72,.1,.9,top,0,.67,0,.055));
    for(const x of [-.58,.58]){
      const disk=mesh(new THREE.CylinderGeometry(.34,.34,.055,28),vinyl,x,.745,.04);root.add(disk);
      const ring=mesh(new THREE.TorusGeometry(.27,.025,6,24),mat(x<0?'#ec49bf':'#47ddff',.26,.12,{emissive:x<0?'#ec49bf':'#47ddff',emissiveIntensity:.55}),x,.78,.04);ring.rotation.x=Math.PI/2;root.add(ring);
      root.add(mesh(new THREE.CylinderGeometry(.055,.055,.065,14),silver,x,.79,.04));
      for(let led=0;led<4;led++)root.add(mesh(new THREE.SphereGeometry(.045,8,7),mat(['#ff5679','#ffd45c','#70f59a','#56d9ff'][(led+(x>0?1:0))%4],.25,.04,{emissive:['#ff5679','#ffd45c','#70f59a','#56d9ff'][(led+(x>0?1:0))%4],emissiveIntensity:.55}),x-.2+led*.13,.76,.49));
    }
    root.add(softMesh(1.55,.14,.08,silver,0,.49,.5,.035));
    for(let i=0;i<7;i++){
      const color=['#ff5679','#ffd45c','#70f59a','#56d9ff'][i%4];
      root.add(softMesh(.105,.065,.035,mat(color,.3,.1,{emissive:color,emissiveIntensity:.65}),-.57+i*.19,.49,.55,.018));
    }
    root.scale.y=1.22;
  }else if(type==='lemon'){
    const rind=mat('#f4d637',.68),tip=mat('#e8c52b',.72),leaf=mat('#589344',.78);
    const fruit=mesh(new THREE.SphereGeometry(1,24,16),rind,0,.49,0);fruit.scale.set(.55,.38,.38);root.add(fruit);
    for(const side of [-1,1]){
      const end=mesh(new THREE.SphereGeometry(1,12,9),tip,side*.51,.49,0);end.scale.set(.16,.17,.17);root.add(end);
    }
    const stem=mesh(new THREE.CylinderGeometry(.035,.045,.22,8),leaf,.39,.84,0);stem.rotation.z=-.42;root.add(stem);
    const blade=mesh(new THREE.SphereGeometry(1,14,9),leaf,.18,.92,0);blade.scale.set(.25,.055,.12);blade.rotation.z=-.15;root.add(blade);
  }else if(type==='lion'){
    const fur=mat('#d99a3c',.76),mane=mat('#a94e20',.88),lightFur=mat('#f3c879',.8),dark=mat('#38251d',.72);
    const body=mesh(new THREE.SphereGeometry(1,20,14),fur,-.12,.72,0);body.scale.set(.73,.38,.35);root.add(body);
    for(const x of [-.57,.32])for(const z of [-.23,.23]){
      root.add(mesh(new THREE.CylinderGeometry(.13,.11,.44,10),fur,x,.42,z));
      const paw=mesh(new THREE.SphereGeometry(1,12,8),lightFur,x+.045,.19,z);paw.scale.set(.19,.12,.15);root.add(paw);
    }
    const tail=new THREE.CatmullRomCurve3([v(-.72,.77,0),v(-1.04,.8,0),v(-1.22,1.05,.03),v(-1.13,1.23,.05)]);
    root.add(mesh(new THREE.TubeGeometry(tail,22,.055,8,false),fur));
    const tuft=mesh(new THREE.SphereGeometry(1,12,9),mane,-1.13,1.23,.05);tuft.scale.set(.12,.17,.12);root.add(tuft);
    const maneBase=mesh(new THREE.SphereGeometry(1,20,14),mane,.4,.99,0);maneBase.scale.set(.52,.57,.45);root.add(maneBase);
    for(let i=0;i<9;i++){const a=i*Math.PI*2/9;const lock=mesh(new THREE.SphereGeometry(.19,10,8),mane,.4+Math.cos(a)*.4,.99+Math.sin(a)*.44,.14);root.add(lock);}
    root.add(mesh(new THREE.SphereGeometry(.34,18,14),fur,.45,1.02,.27));
    for(const x of [.2,.7]){root.add(mesh(new THREE.SphereGeometry(.12,12,9),lightFur,x,1.32,.19));root.add(mesh(new THREE.SphereGeometry(.045,9,7),dark,x,1.08,.56));}
    for(const x of [.34,.56]){const muzzle=mesh(new THREE.SphereGeometry(1,12,9),lightFur,x,.91,.56);muzzle.scale.set(.15,.12,.13);root.add(muzzle);}
    root.add(mesh(new THREE.SphereGeometry(.075,10,8),dark,.45,.98,.67));
    root.scale.setScalar(1.18);
  }else{
    const brown=mat('#70412b',.72),darkBrown=mat('#4a2d21',.78),warmBrown=mat('#895335',.58),shine=mat('#ad7548',.42);
    const base=mesh(new THREE.SphereGeometry(1,18,12),darkBrown,0,.25,0);base.scale.set(.78,.28,.48);root.add(base);
    const lower=mesh(new THREE.SphereGeometry(1,18,12),brown,-.08,.4,.02);lower.scale.set(.58,.36,.4);root.add(lower);
    const middle=mesh(new THREE.SphereGeometry(1,18,12),warmBrown,.1,.66,.04);middle.scale.set(.43,.32,.34);root.add(middle);
    const top=mesh(new THREE.SphereGeometry(1,16,12),brown,-.04,.89,.06);top.scale.set(.29,.24,.27);root.add(top);
    const curlPoints=[v(-.05,.91,.26),v(.12,1.02,.27),v(.27,.97,.27),v(.26,.86,.27),v(.12,.83,.28)];
    root.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curlPoints),24,.09,9,false),brown));
    const glint=mesh(new THREE.SphereGeometry(.09,10,8),shine,-.18,.68,.35);glint.scale.set(1,.48,.38);root.add(glint);
  }
  return root;
}

export function createPlayer(){
  const root=new THREE.Group();root.name='Pilota';
  const suit=mat(palette.shirt,.54), pants=mat(palette.pants,.7), skin=mat(palette.skin,.72), dark=mat('#202d3f',.46), white=mat('#fff9ec',.35), sole=mat('#252e40',.7);
  const torso=mesh(new THREE.CapsuleGeometry(.37,.68,5,12),suit,0,0,0);torso.scale.set(1,.92,.78);root.add(torso);
  const head=new THREE.Group();head.position.set(0,.72,.01);root.add(head);
  head.add(mesh(new THREE.SphereGeometry(.48,20,16),skin,0,0,0));
  head.add(mesh(new THREE.SphereGeometry(.12,12,10),skin,-.45,-.04,0));head.add(mesh(new THREE.SphereGeometry(.12,12,10),skin,.45,-.04,0));
  for(const x of [-.16,.16])head.add(mesh(new THREE.SphereGeometry(.047,10,8),dark,x,.045,.428));
  head.add(mesh(new THREE.SphereGeometry(.055,10,8),mat('#e89574'),0,-.07,.445));
  const smileCurve=new THREE.QuadraticBezierCurve3(v(-.14,-.16,.431),v(0,-.23,.455),v(.14,-.16,.431));
  head.add(mesh(new THREE.TubeGeometry(smileCurve,10,.018,5,false),dark));
  addHair(head,'smooth','#202d3f');
  const eyesGlow=mat('#ffffff',.18,0,{emissive:'#4b92ad',emissiveIntensity:.3});
  const armPivots=[],forearms=[],legs=[],boots=[];
  for(const side of [-1,1]){
    const shoulder=new THREE.Group();shoulder.position.set(side*.31,.31,.06);root.add(shoulder);armPivots.push(shoulder);
    shoulder.add(limb(.25,.13,palette.cream));
    const elbow=new THREE.Group();elbow.position.y=-.31;shoulder.add(elbow);forearms.push(elbow);
    elbow.add(limb(.22,.105,palette.cream));
    const cuff=mesh(new THREE.SphereGeometry(.12,10,8),suit,0,-.23,0);elbow.add(cuff);
    const palm=mesh(new THREE.SphereGeometry(.16,12,10),skin,0,-.34,.015);elbow.add(palm);
    const {hip,boot}=makePilotLeg(side,sole);hip.position.set(side*.18,-.34,.01);root.add(hip);legs.push(hip);boots.push(boot);
  }
  root.userData={armPivots,forearms,legs,boots,head,torso,eyesGlow};
  root.scale.setScalar(1.05);return root;
}

function addHair(head,style,color,highlightColor){
  const hairMat=mat(color,.86), add=(g,x=0,y=0,z=0)=>head.add(mesh(g,hairMat,x,y,z));
  const dome=()=>add(new THREE.SphereGeometry(.47,18,10,0,Math.PI*2,0,Math.PI*.40),0,.19,-.015);
  if(style==='bald')return;
  else if(style==='buzz')add(new THREE.SphereGeometry(.472,18,12,0,Math.PI*2,0,Math.PI*.31),0,.08,-.01);
  else if(style==='short')dome();
  else if(style==='sidepart'){
    dome();
    const sweep=mesh(new THREE.SphereGeometry(.34,16,10),hairMat,-.09,.36,.25);sweep.scale.set(1.14,.42,.76);sweep.rotation.z=.25;head.add(sweep);
    const fringe=mesh(new THREE.SphereGeometry(.24,14,9),hairMat,.17,.27,.39);fringe.scale.set(1.1,.43,.46);fringe.rotation.z=-.42;head.add(fringe);
  }
  else if(style==='highlighted'){
    dome();const lightMat=mat(highlightColor||'#b09a7d',.86);
    for(const [x,y,z,sx,sy,rz] of [[-.19,.43,.36,.25,.13,-.34],[.04,.48,.39,.29,.15,.1],[.25,.4,.36,.24,.13,.43],[.06,.31,.48,.27,.12,-.15]]){
      const lock=mesh(new THREE.SphereGeometry(.25,12,8),lightMat,x,y,z);lock.scale.set(sx/.25,sy/.25,.13);lock.rotation.z=rz;head.add(lock);
    }
  }else if(style==='wavy'){
    dome();for(let i=0;i<7;i++){const a=i*Math.PI*2/7;add(new THREE.SphereGeometry(.15,9,7),Math.cos(a)*.31,.27+Math.sin(a)*.08,Math.sin(a)*.22);}
  }else if(style==='smooth'){
    const geometry=new THREE.SphereGeometry(1,48,24,0,Math.PI*2,0,Math.PI/2);
    const positions=geometry.getAttribute('position'),normals=geometry.getAttribute('normal'),uv=geometry.getAttribute('uv');
    for(let i=0;i<positions.count;i++){
      const phi=uv.getX(i)*Math.PI*2,theta=(1-uv.getY(i))*(1.34-.35*Math.sin(phi));
      const x=-Math.cos(phi)*Math.sin(theta),y=Math.cos(theta),z=Math.sin(phi)*Math.sin(theta);
      const crown=Math.pow(Math.max(0,y),3),radius=.485+.034*crown;
      positions.setXYZ(i,x*radius+.018*crown,y*radius,z*radius-.018*crown);
      normals.setXYZ(i,x,y,z);
    }
    head.add(mesh(geometry,mat(color,.46)));
  }else if(style==='messy'){
    dome();
    for(const [x,y,z,rz] of [[-.23,.48,-.06,-.22],[-.07,.56,-.09,.12],[.10,.54,-.08,.24],[.24,.47,-.10,.34]]){
      const lock=mesh(new THREE.SphereGeometry(.24,16,10),hairMat,x,y,z);
      lock.scale.set(.78,.32,1.25);lock.rotation.z=rz;head.add(lock);
    }
  }else if(style==='spiky'){
    for(let i=0;i<6;i++){const a=.2+i*.45;const spike=mesh(new THREE.ConeGeometry(.14,.43,6),hairMat,Math.cos(a)*.27,.36,Math.sin(a)*.19);spike.rotation.z=-Math.cos(a)*.42;head.add(spike);}dome();
  }else dome();
}
function addHeadset(head,accent,look={}){
  const primary=look.headsetColor||'#252b36',secondary=look.headsetAccent||accent;
  const points=[];
  for(let i=0;i<=24;i++){
    const a=i/24*Math.PI;
    points.push(v(.55*Math.cos(a),.04+.50*Math.sin(a),.02-.07*Math.sin(a)));
  }
  const band=mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),40,.038,10,false),mat(primary,.4,.15));head.add(band);
  for(const x of [-.57,.57]){const cup=mesh(new THREE.CapsuleGeometry(.08,.18,4,8),mat(secondary,.35,.2),x,.04,.02);head.add(cup);head.add(mesh(new THREE.CircleGeometry(.062,12),mat(primary,.3,.1,{emissive:primary,emissiveIntensity:.18}),x,.04,.108));}
}
function addSkullEmblem(head){
  const normal=v(0,.56,.8285).normalize(),up=v(0,normal.z,-normal.y),right=v(1,0,0);
  const ink=mat('#29171c',.9,0,{side:THREE.DoubleSide}),bone=mat('#fff0d6',.83,0,{side:THREE.DoubleSide});
  const stamp=(shape,material,radius,scale=1)=>{
    const geometry=new THREE.ShapeGeometry(shape,16),pos=geometry.getAttribute('position');
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i)*.105*scale,y=pos.getY(i)*.105*scale;
      const p=normal.clone().multiplyScalar(Math.sqrt(radius*radius-x*x-y*y)).addScaledVector(right,x).addScaledVector(up,y);
      pos.setXYZ(i,p.x,p.y,p.z);
    }
    geometry.computeVertexNormals();head.add(mesh(geometry,material));
  };
  const skull=new THREE.Shape();skull.moveTo(-.56,-.39);
  skull.bezierCurveTo(-1,-.12,-.94,.53,-.57,.79);skull.bezierCurveTo(-.26,1.02,.29,1.02,.59,.78);
  skull.bezierCurveTo(.96,.5,1,-.12,.56,-.39);skull.lineTo(.49,-.69);
  skull.lineTo(.32,-.69);skull.lineTo(.28,-.92);skull.lineTo(-.28,-.92);skull.lineTo(-.32,-.69);skull.lineTo(-.49,-.69);skull.closePath();
  stamp(skull,ink,.502,1.1);stamp(skull,bone,.505);
  for(const side of [-1,1]){
    const eye=new THREE.Shape();eye.absellipse(side*.38,.12,.23,.22,0,Math.PI*2,false,side*.22);stamp(eye,ink,.508);
  }
  const nose=new THREE.Shape();nose.moveTo(0,-.12);nose.lineTo(-.13,-.39);nose.lineTo(.13,-.39);nose.closePath();stamp(nose,ink,.508);
  for(const x of [-.16,.16]){
    const tooth=new THREE.Shape();tooth.moveTo(x-.035,-.55);tooth.lineTo(x+.035,-.55);tooth.lineTo(x+.035,-.88);tooth.lineTo(x-.035,-.88);tooth.closePath();stamp(tooth,ink,.508);
  }
}
function addBandana(head,color,emblem){
  const cloth=mat(color||'#17181d',.94,0,{side:THREE.DoubleSide});
  const seamColor=new THREE.Color(color||'#17181d').lerp(new THREE.Color('#ffffff'),.075),seam=mat(seamColor,.94);
  const capVertices=[],capIndices=[],capRows=18,capSegments=48;
  for(let row=0;row<=capRows;row++)for(let i=0;i<=capSegments;i++){
    const a=i/capSegments*Math.PI*2,back=Math.pow(Math.max(0,-Math.sin(a)),1.6);
    const theta=Math.acos((.14-.37*back)/.485)*row/capRows;
    const r=.485+.0015*Math.sin(a*7+theta*5)*Math.sin(theta),s=Math.sin(theta)*r;
    capVertices.push(Math.cos(a)*s,Math.cos(theta)*r,Math.sin(a)*s);
    if(row<capRows&&i<capSegments){const n=row*(capSegments+1)+i;capIndices.push(n,n+capSegments+1,n+1,n+1,n+capSegments+1,n+capSegments+2);}
  }
  const capGeometry=new THREE.BufferGeometry();capGeometry.setIndex(capIndices);
  capGeometry.setAttribute('position',new THREE.Float32BufferAttribute(capVertices,3));capGeometry.computeVertexNormals();
  head.add(mesh(capGeometry,cloth));
  const vertices=[],indices=[],segments=48,rows=5;
  const point=(a,t)=>{
    const y=.14+.21*t+.012*Math.sin(a*2+.6)+.006*Math.sin(a*5+t*2);
    const r=Math.sqrt(Math.max(0,.492**2-y*y))+.004*Math.sin(a*7+t*4);
    return v(Math.cos(a)*r,y,Math.sin(a)*r);
  };
  for(let row=0;row<=rows;row++)for(let i=0;i<=segments;i++){
    const p=point(i/segments*Math.PI*2,row/rows);vertices.push(p.x,p.y,p.z);
    if(row<rows&&i<segments){const n=row*(segments+1)+i;indices.push(n,n+1,n+segments+1,n+1,n+segments+2,n+segments+1);}
  }
  const geometry=new THREE.BufferGeometry();geometry.setIndex(indices);geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();
  head.add(mesh(geometry,cloth));
  for(const t of [.08,.92]){
    const edge=Array.from({length:segments},(_,i)=>point(i/segments*Math.PI*2,t));
    head.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge,true),64,.008,6,true),seam));
  }
  const knot=mesh(new THREE.SphereGeometry(1,14,10),cloth,-.31,.19,-.35);knot.scale.set(.13,.11,.09);head.add(knot);
  for(const side of [-1,1]){
    const points=[],faces=[],steps=12;
    for(let i=0;i<=steps;i++)for(let j=0;j<3;j++){
      const t=i/steps,u=j-1,width=.085*Math.pow(1-t,.7);
      points.push(-.31-(.17+side*.065)*t+u*width,.19-(side>0?.36:.45)*t,-.35-.09*t+.025*Math.sin(t*Math.PI)*(1-u*u));
      if(i<steps&&j<2){const n=i*3+j;faces.push(n,n+3,n+1,n+1,n+3,n+4);}
    }
    const tail=new THREE.BufferGeometry();tail.setIndex(faces);tail.setAttribute('position',new THREE.Float32BufferAttribute(points,3));tail.computeVertexNormals();head.add(mesh(tail,cloth));
  }
  if(emblem==='skull')addSkullEmblem(head);
}
function addAvatarAccessory(group,profile,look,accentMat,skinMat,face){
  const z=.06, accent=profile.light;
  if(look.headwear==='cap'||look.headwear==='back-cap'){
    const capMat=mat(look.headwearColor||(look.headwear==='back-cap'?'#252a34':profile.color),.43,.02);
    group.add(mesh(new THREE.SphereGeometry(.48,16,9,0,Math.PI*2,0,Math.PI*.34),capMat,0,.87,z));
    const brim=mesh(new THREE.BoxGeometry(.78,.09,.31),mat(look.headwearAccent||look.headwearColor||(look.headwear==='back-cap'?'#252a34':profile.color),.43,.02),0,1.09,look.headwear==='back-cap'?-.21:.16);brim.rotation.x=-.04;group.add(brim);
  }else if(look.headwear==='bandana'){
    addBandana(face,look.headwearColor,look.headwearEmblem);
  }
  if(look.headset)addHeadset(face,profile.color,look);
  const pinMat=mat(profile.light,.32,.08,{emissive:profile.color,emissiveIntensity:.17});
  if(look.prop==='controller'){
    const prop=new THREE.Group();prop.position.set(.56,-.1,.18);prop.rotation.z=-.12;group.add(prop);
    prop.add(mesh(new THREE.BoxGeometry(.42,.18,.1),mat('#252d3b',.42,.12),0,0,0));
    prop.add(mesh(new THREE.BoxGeometry(.12,.035,.11),pinMat,-.1,0,.055));
    for(const x of [.1,.16])prop.add(mesh(new THREE.SphereGeometry(.025,7,6),pinMat,x,.035,.06));
  }else if(look.prop==='microphone'||look.prop==='mic'){
    const stand=new THREE.Group();stand.position.set(.55,-.03,.22);stand.rotation.z=-.45;group.add(stand);
    stand.add(mesh(new THREE.CylinderGeometry(.035,.035,.67,8),mat('#313b4d',.32,.56),0,-.1,0));
    stand.add(mesh(new THREE.SphereGeometry(.13,10,8),mat('#273044',.32,.32),0,.28,0));
    stand.add(mesh(new THREE.TorusGeometry(.13,.018,5,14),pinMat,0,.28,.05));
  }else if(look.prop==='football'){
    group.add(mesh(new THREE.SphereGeometry(.22,12,10),mat('#f3eee1',.56),.59,-.3,.16));
    const badge=mesh(new THREE.OctahedronGeometry(.15),pinMat,-.34,.1,.28);group.add(badge);
  }else if(look.prop==='book'){
    const book=mesh(new THREE.BoxGeometry(.46,.52,.13),mat('#e6c85c',.48),.54,-.22,.21);book.rotation.z=-.2;group.add(book);
    group.add(mesh(new THREE.BoxGeometry(.035,.44,.02),mat('#fff1cf'),.54,-.22,.29));
    group.add(mesh(new THREE.CircleGeometry(.06,8),mat('#e97d54'),.54,-.22,.31));
  }else if(look.prop==='scarf'){
    group.add(mesh(new THREE.BoxGeometry(.69,.17,.13),mat('#efc83d',.6),0,.32,.27));
    group.add(mesh(new THREE.BoxGeometry(.18,.58,.13),mat('#c53e4a',.6),-.25,.02,.28));
    group.add(mesh(new THREE.BoxGeometry(.16,.55,.13),mat('#efc83d',.6),-.07,.01,.28));
  }else if(look.prop==='spatula'){
    const utensil=new THREE.Group();utensil.position.set(.55,-.2,.19);utensil.rotation.z=-.3;group.add(utensil);
    utensil.add(mesh(new THREE.CylinderGeometry(.035,.045,.58,8),mat('#dadde4',.33,.68),0,-.12,0));
    utensil.add(mesh(new THREE.BoxGeometry(.19,.22,.06),mat('#b9c3cf',.35,.65),0,.24,0));
  }else if(look.prop==='compass'){
    group.add(mesh(new THREE.CylinderGeometry(.23,.23,.09,18),mat('#d7e3df',.28,.36),.56,-.18,.18));
    const needle=mesh(new THREE.ConeGeometry(.07,.24,4),pinMat,.56,-.13,.25);needle.rotation.z=.2;group.add(needle);
  }
}
function makeCreator(profile,index){
  const root=new THREE.Group();root.name=profile.name;const look=profile.look||{};
  const outfitColor=look.outfitColor||profile.color, outfitMat=mat(outfitColor,.56,.035),accentMat=mat(profile.light,.34,.1,{emissive:profile.color,emissiveIntensity:.08});
  const skin=mat(look.skinColor||'#e9b99b',.73),eye=mat('#202333',.4),hairColor=look.hairColor||'#342923',beardMat=mat(look.beardColor||'#352923',.88);
  const body=mesh(new THREE.CapsuleGeometry(.37,.40,5,12),outfitMat,0,-.07,0);body.scale.set(look.body?.[0]||1,look.body?.[1]||1,look.body?.[2]||1);root.add(body);
  if(look.outfit==='hoodie'||look.outfit==='oversize'){
    root.add(mesh(new THREE.BoxGeometry(.42,.26,.055),mat(outfitColor==='#191c25'?'#343740':'#485064',.8),0,-.34,.31));
    root.add(mesh(new THREE.BoxGeometry(.035,.74,.025),mat(outfitColor==='#15171c'?'#3b3d43':'#b5bdc8',.5,.32),0,-.16,.335));
    const hood=mesh(new THREE.TorusGeometry(.3,.08,7,16,Math.PI),outfitMat,0,.31,-.27);root.add(hood);
  }else if(look.outfit==='fleece'){
    const patternMat=mat('#292422',.98), tufts=[[-.25,.17,.29,.15],[-.02,.25,.34,.12],[.2,.1,.31,.16],[-.15,-.13,.34,.13],[.12,-.28,.29,.16],[.27,-.37,.2,.11]];
    for(const [x,y,z,s] of tufts){const patch=mesh(new THREE.SphereGeometry(s,9,7),patternMat,x,y,z);patch.scale.set(1,.72,.28);root.add(patch);}
    const hood=mesh(new THREE.TorusGeometry(.3,.09,7,16,Math.PI),outfitMat,0,.31,-.27);root.add(hood);
  }else if(look.outfit==='blazer'){
    for(const side of [-1,1]){const lapel=mesh(new THREE.BoxGeometry(.14,.55,.06),mat('#34363c',.62),side*.17,.05,.35);lapel.rotation.z=side*-.22;root.add(lapel);}
  }else if(look.outfit==='track'){
    const zipper=mesh(new THREE.BoxGeometry(.035,.78,.045),mat('#9ca9bb',.5,.2),0,-.18,.34);root.add(zipper);
    for(const [x,color] of [[-.27,'#2857a1'],[.27,'#d94c53']]){const stripe=mesh(new THREE.BoxGeometry(.11,.76,.045),mat(color,.56),x,-.16,.32);root.add(stripe);}
    root.add(mesh(new THREE.BoxGeometry(.5,.2,.04),mat('#f9fafb',.72),0,.28,.31));
  }else if(look.outfit==='sports'){
    for(const side of [-1,1])root.add(mesh(new THREE.BoxGeometry(.11,.72,.035),mat(profile.light,.45),side*.28,-.15,.32));
    root.add(mesh(new THREE.BoxGeometry(.35,.07,.035),mat(profile.color,.38),0,-.19,.33));
  }else if(look.outfit==='stage'){
    root.add(mesh(new THREE.BoxGeometry(.09,.47,.035),mat('#e3d8f6',.4),-.14,.03,.32));
    root.add(mesh(new THREE.BoxGeometry(.09,.47,.035),mat('#e3d8f6',.4),.14,.03,.32));
  }
  const face=new THREE.Group();face.position.set(0,.7,.01);const headX=look.headScale?.[0]||1,headY=look.headScale?.[1]||1;face.scale.set(headX,headY,1);root.add(face);
  face.add(mesh(new THREE.SphereGeometry(.47,20,16),skin));
  if(look.beard==='beard'||look.beard==='light'||look.beard==='long'){
    const beard=mesh(new THREE.SphereGeometry(.405,16,12,0,Math.PI*2,.68,1.1),beardMat,0,-.01,.03);beard.scale.set(1,.91,.9);face.add(beard);
    if(look.beard==='light')beard.scale.set(.94,.72,.72);
    if(look.beard==='long'){const length=mesh(new THREE.ConeGeometry(.27,.62,14),beardMat,0,-.43,.1);length.rotation.z=Math.PI;face.add(length);}
  }
  for(const x of [-.15,.15]){
    face.add(mesh(new THREE.SphereGeometry(.041,9,8),mat('#fff8eb'),x,.04,.418));
    face.add(mesh(new THREE.SphereGeometry(.023,8,7),eye,x,.04,.452));
  }
  face.add(mesh(new THREE.SphereGeometry(.052,9,8),mat('#d7987e'),0,-.055,.438));
  if(look.beard==='beard'||look.beard==='long'||look.beard==='mustache'){
    for(const x of [-.075,.075]){const moustache=mesh(new THREE.SphereGeometry(.095,10,7),beardMat,x,-.13,.423);moustache.scale.set(1,.52,.47);face.add(moustache);}
  }
  const smileCurve=new THREE.QuadraticBezierCurve3(v(-.12,-.2,.416),v(0,-.245,.44),v(.12,-.2,.416));
  face.add(mesh(new THREE.TubeGeometry(smileCurve,9,.014,5,false),eye));
  addHair(face,look.hair||'short',hairColor,look.hairAccentColor);
  if(look.glasses){
    for(const x of [-.15,.15]){const lens=mesh(new THREE.TorusGeometry(.105,.018,5,14),mat('#303e4d',.34,.48),x,.04,.461);face.add(lens);}
    face.add(mesh(new THREE.BoxGeometry(.12,.022,.025),mat('#303e4d',.32,.5),0,.04,.459));
    for(const x of [-.29,.29])face.add(mesh(new THREE.BoxGeometry(.09,.025,.025),mat('#303e4d',.32,.5),x,.05,.397));
  }
  if(look.earring){const ring=mesh(new THREE.TorusGeometry(.064,.015,6,12),mat('#d7d5d0',.26,.72),.43,-.17,.1);face.add(ring);}
  addAvatarAccessory(root,profile,look,accentMat,skin,face);
  const armPivots=[],legs=[],sole=mat('#252e40',.7);
  for(const side of [-1,1]){
    const arm=new THREE.Group();arm.position.set(side*.33,.13,.02);arm.rotation.z=side*.45;root.add(arm);armPivots.push(arm);
    arm.add(limb(.48,.12,look.outfit==='tank'?skin:outfitColor));arm.add(mesh(new THREE.SphereGeometry(.14,9,8),skin,0,-.46,.01));
    const {hip:leg}=makePilotLeg(side,sole);leg.position.set(side*.18,-.26,.01);root.add(leg);legs.push(leg);
  }
  const nameTag=labelSprite(profile.name,'#ffffff');nameTag.position.set(0,2.25,.4);root.add(nameTag);
  root.userData={profile,index,accent:profile.color,hit:false,baseScale:1,armPivots,legs,face,nameTag};
  return root;
}

function makeCannon(){
  const root=new THREE.Group();root.position.set(-2.3,.14,-.3);
  const metal=mat('#8295ab',.32,.68), darkMetal=mat('#344b64',.43,.6), gold=mat('#f2b951',.33,.43), wood=mat('#704f44',.58,.1);
  // Two side rails leave the full swept path of the barrel clear.
  // The wheel mounts and pivot supports sit outside the barrel's width.
  for(const side of [-1,1]){
    const rail=softMesh(2.4,.42,.20,wood,0,.75,side*.88,.09);
    rail.rotation.z=-.08;root.add(rail);
    const upright=softMesh(.34,.59,.20,darkMetal,.03,1.02,side*.88,.09);
    root.add(upright);
    const bearing=mesh(new THREE.CylinderGeometry(.19,.19,.23,24),gold,.03,1.25,side*.88);
    bearing.rotation.x=Math.PI/2;root.add(bearing);
  }
  const crossbeam=softMesh(.38,.24,1.85,wood,.94,.39,0,.08);root.add(crossbeam);
  for(const side of [-1,1]){
    const foot=softMesh(.27,.39,.19,darkMetal,.94,.57,side*.88,.06);root.add(foot);
  }
  const wheels=[];
  for(const s of [-1,1]){
    const wheelRig=new THREE.Group();wheelRig.position.set(-.28,.72,s*1.10);root.add(wheelRig);wheels.push(wheelRig);
    const wheel=mesh(new THREE.CylinderGeometry(.68,.68,.22,40),darkMetal);wheel.rotation.x=Math.PI/2;wheelRig.add(wheel);
    const hub=mesh(new THREE.CylinderGeometry(.19,.19,.25,24),gold,0,0,s*.035);hub.rotation.x=Math.PI/2;wheelRig.add(hub);
    for(let i=0;i<8;i++){const spoke=mesh(new THREE.BoxGeometry(.075,.47,.06),metal,0,0,s*.12);spoke.rotation.z=i*Math.PI/4;wheelRig.add(spoke);}
  }
  const pivot=new THREE.Group();pivot.position.set(.03,1.25,0);root.add(pivot);
  const barrel=new THREE.Group();pivot.add(barrel);
  const barrelMat=new THREE.MeshStandardMaterial({color:'#8295ab',roughness:.34,metalness:.68,side:THREE.DoubleSide});
  // Tubo chiuso: il corpo resta nascosto all'interno, mentre la testa sporge dalla bocca.
  const barrelMesh=mesh(new THREE.CylinderGeometry(.53,.73,3.325,48,1,true,0,Math.PI*2),barrelMat,.8425,0,0);barrelMesh.rotation.z=-Math.PI/2;barrel.add(barrelMesh);
  const rearCap=mesh(new THREE.CircleGeometry(.73,40),darkMetal,-.82,0,0);rearCap.rotation.y=Math.PI/2;barrel.add(rearCap);
  const muzzle=mesh(new THREE.TorusGeometry(.55,.13,12,40),gold,2.49,0,0);muzzle.rotation.y=Math.PI/2;barrel.add(muzzle);
  const inner=mesh(new THREE.CircleGeometry(.48,32),mat('#101522',.84),-.81,0,0);inner.rotation.y=Math.PI/2;barrel.add(inner);
  const band=mesh(new THREE.TorusGeometry(.57,.065,8,20),darkMetal,.15,0,0);band.rotation.y=Math.PI/2;barrel.add(band);
  const decal=mesh(new THREE.OctahedronGeometry(.17),mat('#b6fa63',.26,.08,{emissive:'#b6fa63',emissiveIntensity:.5}),-.1,.54,.48);root.add(decal);
  root.userData={pivot,barrel,wheels,recoil:0};return root;
}

export class WorldView {
  constructor(canvas,onResize){
    this.canvas=canvas;this.scene=new THREE.Scene();this.scene.background=new THREE.Color(ZONES[0].sky);this.scene.fog=new THREE.Fog(ZONES[0].fog,60,225);
    this.mobile=matchMedia('(any-pointer: coarse)').matches;
    this.quality=new FrameQuality(this.mobile);
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:!this.mobile,alpha:false,powerPreference:this.mobile?'default':'high-performance'});
    this.renderer.setPixelRatio(this.quality.pixelRatio(window.devicePixelRatio));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.12;
    this.camera=new THREE.PerspectiveCamera(36,1,.1,1600);this.camera.position.set(0,8,32);this.camera.lookAt(0,8,0);this.scene.add(this.camera);
    this.world=new THREE.Group();this.scene.add(this.world);
    this.skyDome=makeSkyDome();this.camera.add(this.skyDome);
    this.flightArmQuaternions=[new THREE.Quaternion(),new THREE.Quaternion()];this.flightArmsActive=false;
    this.hitEffects=[];this.particles=[];this.itemViews=[];this.reduced=this.mobile;this.discoSky=new THREE.Color();this.discoFog=new THREE.Color();this.discoGround=new THREE.Color();this.zoneSky=new THREE.Color();this.zoneFog=new THREE.Color();this.zoneLand=new THREE.Color();this.discoVisualFade=0;this.discoResetTimer=0;
    this.shrubSeed=0;
    this.setupLights();this.setupLandscape();this.cannon=makeCannon();this.world.add(this.cannon);
    this.player=createPlayer();this.world.add(this.player);
    this.playerShadow=contactShadow(.65,.39,.24);this.playerShadow.material=this.playerShadow.material.clone();this.world.add(this.playerShadow);
    this.foodProp=makeGroundItem('burger');this.foodProp.children[0].visible=false;this.foodProp.visible=false;this.player.add(this.foodProp);
    const rubinoIndex=CREATORS.findIndex(c=>c.slug==='david-rubino');
    this.kissGuest=makeCreator(CREATORS[rubinoIndex],rubinoIndex);
    this.guestFadeMaterials=[];this.guestShadowCasters=[];
    const guestMaterials=new Map();
    this.kissGuest.traverse(part=>{
      if(part.castShadow)this.guestShadowCasters.push(part);
      if(!part.material)return;
      const clone=material=>{
        if(!guestMaterials.has(material)){
          const copy=material.clone();copy.transparent=true;
          guestMaterials.set(material,copy);this.guestFadeMaterials.push({material:copy,opacity:copy.opacity,depthWrite:copy.depthWrite});
        }
        return guestMaterials.get(material);
      };
      part.material=Array.isArray(part.material)?part.material.map(clone):clone(part.material);
    });
    this.kissGuest.children.at(-1).visible=false;this.kissGuest.visible=false;this.world.add(this.kissGuest);
    this.creatorViews=[];
    this.creatorPositions=[];
    this.previewCreators=[];
    this.resize();window.addEventListener('resize',()=>this.resize());
    window.visualViewport?.addEventListener('resize',()=>this.resize());
  }
  setupLights(){
    const hemi=new THREE.HemisphereLight('#fff0ce','#695236',2.1);this.scene.add(hemi);
    const key=new THREE.DirectionalLight('#fff0d3',3.3);key.position.set(-12,23,17);key.castShadow=true;const shadowSize=this.mobile?512:1024;key.shadow.mapSize.set(shadowSize,shadowSize);key.shadow.camera.left=-38;key.shadow.camera.right=38;key.shadow.camera.top=30;key.shadow.camera.bottom=-24;key.shadow.camera.near=1;key.shadow.camera.far=100;key.shadow.camera.updateProjectionMatrix();key.shadow.bias=-.00015;key.shadow.normalBias=.025;this.scene.add(key);
    this.keyLight=key;this.scene.add(key.target);
    const fill=new THREE.DirectionalLight('#f6d69a',1.15);fill.position.set(20,10,-10);this.scene.add(fill);
    const rim=new THREE.PointLight('#ffd18a',28,62);rim.position.set(2,10,-3);this.scene.add(rim);this.rimLight=rim;
    this.discoLights=Array.from({length:3},()=>{const light=new THREE.PointLight('#ff40c9',0,32,1.5);light.visible=false;this.scene.add(light);return light;});
  }
  stopDiscoEffects(immediate=false){
    if(!immediate)return;
    this.discoVisualFade=0;this.discoResetTimer=.4;
    for(const light of this.discoLights){light.intensity=0;light.visible=false;}
  }
  setupLandscape(){
    this.terrainRidges=makeDistantTerrain(this.mobile);this.world.add(this.terrainRidges);
    this.terrainRidges.material.map=makeSandTexture();
    this.volcanoes=Array(5).fill(null);this.syncVolcanoes(8);
    const ground=mesh(new THREE.PlaneGeometry(2600,900),mat('#94794e',.98),0,-.12,-400);ground.rotation.x=-Math.PI/2;ground.castShadow=false;ground.receiveShadow=true;this.world.add(ground);this.ground=ground;
    const groundMap=makeSandTexture().clone();
    groundMap.repeat.set(2600/12,900/12);groundMap.needsUpdate=true;ground.material.map=groundMap;
    const strip=softMesh(2600,.24,7,mat('#c5a36b',.92),0,.05,0,.08);strip.castShadow=false;this.world.add(strip);this.runway=strip;
    // Use world-sized UVs so the texture stays sharp along the endless track.
    strip.geometry=strip.geometry.clone();
    const stripPos=strip.geometry.getAttribute('position'),stripUV=strip.geometry.getAttribute('uv');
    for(let i=0;i<stripPos.count;i++)stripUV.setXY(i,stripPos.getX(i)/12,stripPos.getZ(i)/12);
    stripUV.needsUpdate=true;strip.material.map=makeSandTexture();
    this.environmentPieces=[];this.backdropCenter=null;
    for(let i=0;i<14;i++){
      const setpiece=makeSavannaBackdrop(0,i);
      // Distant vegetation already has contact shadows. Avoid rendering it into the shadow map on mobile.
      if(this.mobile)setpiece.traverse(part=>{part.castShadow=false;});
      this.world.add(setpiece);this.environmentPieces.push(setpiece);
    }
    this.syncBackdrop(8);
    const dashMat=mat('#f3d9a5',.86,0,{transparent:true,opacity:.2});
    this.floorLines=new THREE.InstancedMesh(new THREE.BoxGeometry(4,.025,.04),dashMat,130);
    const transform=new THREE.Matrix4();
    for(let i=0;i<130;i++)this.floorLines.setMatrixAt(i,transform.makeTranslation(i*10,.185,0));
    this.floorLines.receiveShadow=true;this.world.add(this.floorLines);
  }
  resetEnvironment(newRun=false){
    if(newRun)this.shrubSeed=(Math.random()*0x7fffffff)|0;
    this.camera.position.x=8;this.camera.position.y=6.2;this.camera.lookAt(8,6.2,0);
    this.backdropCenter=null;this.syncBackdrop(8);this.syncVolcanoes(8);
  }
  syncVolcanoes(cameraX){
    const spacing=180,progress=(cameraX-8)*.55,center=Math.round(progress/spacing);
    const noise=index=>{
      let n=Math.imul(index^this.shrubSeed,0x45d9f3b);
      n=Math.imul(n^(n>>>16),0x45d9f3b);
      return ((n^(n>>>16))>>>0)/4294967296;
    };
    for(let i=center-2;i<=center+2;i++){
      const slot=((i%5)+5)%5;
      let volcano=this.volcanoes[slot];
      if(!volcano||volcano.userData.index!==i||volcano.userData.seed!==this.shrubSeed){
        if(volcano){
          this.world.remove(volcano);
          volcano.geometry.dispose();volcano.material.dispose();
        }
        volcano=makeVolcano(i,this.shrubSeed);
        volcano.userData.index=i;volcano.userData.seed=this.shrubSeed;
        this.volcanoes[slot]=volcano;this.world.add(volcano);
      }
      // A stable position for each peak keeps the horizon continuous as slots recycle.
      volcano.position.x=cameraX-8+i*spacing-progress+(i===0?0:(noise(i)-.5)*22);
      volcano.position.z=-135+(i===0?0:(noise(i+7919)-.5)*8);
    }
  }
  syncBackdrop(cameraX){
    const spacing=58,center=Math.floor((cameraX-12)/spacing),count=this.environmentPieces.length;
    if(center===this.backdropCenter)return;
    this.backdropCenter=center;
    const noise=index=>{
      let n=Math.imul(index^641903,0x45d9f3b);
      n=Math.imul(n^(n>>>16),0x45d9f3b);
      return ((n^(n>>>16))>>>0)/4294967296;
    };
    for(let i=center-6;i<center-6+count;i++){
      const piece=this.environmentPieces[((i%count)+count)%count];
      piece.position.x=12+i*spacing+(noise(i)-.5)*12;
      piece.scale.setScalar(.94+noise(i+7919)*.12);
      placeShrubField(piece.userData.shrubField,i^this.shrubSeed,piece.userData.treePositions);
      const random=seededRandom(i^this.shrubSeed^4831);
      piece.userData.distantTrees.forEach(({tree,shadow},j)=>{
        const lx=(j?15:-15)+(random()-.5)*13,lz=(j?-53:-32)+(random()-.5)*9;
        const wx=piece.position.x+lx*piece.scale.x,wz=piece.position.z+lz*piece.scale.z;
        const height=duneHeight(wx,wz),scale=.8+random()*.38;
        tree.position.set(lx,(height-.055)/piece.scale.y,lz);
        tree.scale.setScalar(scale);tree.rotation.y=(random()-.5)*.65;
        const dx=(duneHeight(wx+.1,wz)-duneHeight(wx-.1,wz))/.2;
        const dz=(duneHeight(wx,wz+.1)-duneHeight(wx,wz-.1))/.2;
        shadow.position.set(lx,(height+.025)/piece.scale.y,lz);
        shadow.quaternion.setFromUnitVectors(v(0,0,1),v(-dx,1,-dz).normalize());
        shadow.scale.set(1.05*scale,.72*scale,1);
      });
    }
  }
  resize(){
    const width=this.canvas.clientWidth||window.innerWidth,height=this.canvas.clientHeight||window.innerHeight,aspect=width/height;
    this.renderer.setSize(width,height,false);this.camera.aspect=aspect;
    const distance=THREE.MathUtils.clamp(30*(1.72/aspect),28,58);this.camera.position.z=distance;
    this.camera.updateProjectionMatrix();
  }
  observeFrame(dt){
    if(this.quality.sample(dt))this.renderer.setPixelRatio(this.quality.pixelRatio(window.devicePixelRatio));
  }
  syncObjects(game,mode){
    if(this.creatorViews.length===0){
      this.creatorViews=game.creators.map((c)=>{
        const view=makeCreator(c.profile,game.creators.indexOf(c));
        view.userData.baseScale=1;view.userData.contact=contactShadow(.75,.44,.24);
        this.world.add(view,view.userData.contact);return view;
      });
    }
    for(let i=0;i<game.creators.length;i++){
      const data=game.creators[i],view=this.creatorViews[i];
      const gx=mode==="gallery"?130+i*2.65:data.x;
      const fallen=data.hit&&mode!=="gallery",hitAge=data.hitAtTotal==null?0:Math.max(0,game.totalTime-data.hitAtTotal);
      const fall=fallen?THREE.MathUtils.smoothstep(hitAge,0,.24):0;
      const settle=fallen&&hitAge<.36?Math.sin(hitAge*28)*.055*(1-fall):0;
      const gy=mode==="gallery"?1.19:fallen?data.y-.71*fall:data.y;
      view.position.set(gx+.12*fall,gy,mode==="gallery"?-.5:.4*fall);
      // Pitch forward toward the viewer; keep a slight three-quarter view.
      view.rotation.set(fall*1.48+settle,fall*.48,0,'YXZ');
      for(let side=0;side<2;side++){
        const sign=side===0?-1:1,arm=view.userData.armPivots[side],leg=view.userData.legs[side];
        arm.rotation.set(-fall*.68,0,sign*(.42-.17*fall));
        leg.rotation.set(fall*(side===0 ? .12 : .25),0,sign*fall*.06);
      }
      view.userData.face.rotation.x=-.16*fall;
      view.userData.face.rotation.z=0;
      const labelRest=v(0,2.25,.4),labelFallen=v(0,1.35,.2).applyQuaternion(view.quaternion.clone().invert());
      view.userData.nameTag.position.copy(labelRest).lerp(labelFallen,fall);
      view.scale.setScalar(view.userData.baseScale);
      view.userData.hit=data.hit;
      const shadow=view.userData.contact;
      shadow.position.set(gx+.12*fall,.183,mode==="gallery"?-.5:.4*fall);
      shadow.scale.set(.75+fall*.55,.44+fall*.28,1);
    }
    if(this.itemViews.length===0){
      this.itemViews=game.items.map(()=>{
        const holder=new THREE.Group();holder.userData.variants={};
        this.itemGroundOffsets??={};
        for(const kind of ['burger','spring','poop','disco','lion','lemon']){
          const variant=makeGroundItem(kind);
          if(this.itemGroundOffsets[kind]==null){
            const bounds=new THREE.Box3().setFromObject(variant,true);
            this.itemGroundOffsets[kind]=-bounds.min.y;
          }
          variant.position.y=this.itemGroundOffsets[kind];
          variant.visible=false;holder.add(variant);holder.userData.variants[kind]=variant;
        }
        holder.userData.contact=contactShadow(1.05,.62,.24);
        holder.userData.contact.position.y=.012;holder.add(holder.userData.contact);
        this.world.add(holder);return holder;
      });
    }
    for(let i=0;i<game.items.length;i++){
      const data=game.items[i],holder=this.itemViews[i];if(!holder)continue;
      holder.position.set(data.x,.17,data.z);holder.visible=!(data.used&&['burger','lemon'].includes(data.type));
      for(const [kind,variant] of Object.entries(holder.userData.variants))variant.visible=kind===data.type;
      const spring=holder.userData.variants.spring,springAge=data.hitAtTotal==null?Infinity:Math.max(0,game.totalTime-data.hitAtTotal);
      const springWave=data.type==='spring'&&data.used&&springAge<1.8?Math.sin(springAge*13)*Math.exp(-springAge*2.1):0;
      spring.scale.y=1-.55*springWave;spring.position.y=this.itemGroundOffsets.spring;
      spring.rotation.z=data.used&&data.type==='spring'?springWave*.14:Math.sin(game.totalTime*3+i)*.025;
    }
  }
  setPreview(){this.resetEnvironment();const a=.43;this.cannon.position.x=-2.3;this.cannon.position.y=.14;this.cannon.userData.pivot.rotation.z=a;this.player.position.set(this.cannon.position.x+.03+Math.cos(a)*CANNON_MUZZLE_OFFSET,.14+1.25+Math.sin(a)*CANNON_MUZZLE_OFFSET,this.cannon.position.z);orientPilot(this.player,a);this.player.scale.setScalar(.72);this.player.userData.head.position.y=.72;}
  update(game,dt,mode='game'){
    this.syncObjects(game,mode);
    const state=game.state==='paused'?(game.stateBeforePause??'flight'):game.state;
    const recovering=state==='recovering',visualState=recovering?game.recoveryType:state;
    const recoveryBlend=recovering?THREE.MathUtils.smoothstep(game.recoveryProgress,0,1):0;
    const p=game.player;
    this.kissGuest.visible=mode==='game'&&visualState==='lemonScene';
    if(this.kissGuest.visible){
      const opacity=1-recoveryBlend;
      for(const entry of this.guestFadeMaterials){entry.material.opacity=entry.opacity*opacity;entry.material.depthWrite=opacity>.98&&entry.depthWrite;}
      for(const part of this.guestShadowCasters)part.castShadow=opacity>.5;
    }
    for(const arm of this.player.userData.armPivots){arm.rotation.x=0;arm.rotation.y=0;}
    for(const forearm of this.player.userData.forearms)forearm.rotation.set(0,0,0);
    for(let i=0;i<2;i++){
      this.player.userData.legs[i].rotation.set(0,0,0);
      const boot=this.player.userData.boots[i];
      boot.position.set(0,-.63,.02);boot.rotation.set(0,boot.userData.side*.06,0);
    }
    if(!(mode==='game'&&['flight','over'].includes(state)))this.flightArmsActive=false;
    if(mode==='game'&&state==='over'&&game.finishedAfterSpecial){
      this.player.position.set(p.x,1.3,this.cannon.position.z);this.player.quaternion.copy(uprightRotation);this.player.scale.setScalar(1);
      for(let i=0;i<2;i++)this.player.userData.armPivots[i].quaternion.copy(standingArms[i]);
      this.player.userData.head.quaternion.copy(uprightRotation);this.foodProp.visible=false;
    }else if(mode==='game'&&(state==='flight'||state==='over')){
      this.player.position.set(p.x,p.y,this.cannon.position.z);
      const pathAngle=Math.atan2(p.vy,p.vx),bodyLag=Math.atan2(Math.sin(pathAngle-p.rotation),Math.cos(pathAngle-p.rotation));
      orientPilot(this.player,THREE.MathUtils.clamp(p.rotation,-.82,.78));
      const pose=this.player.userData;
      const flap=game.flap;
      const fall=THREE.MathUtils.clamp(-p.vy/18,0,1),t=game.elapsed;
      this.player.scale.setScalar(1.05);
      pose.armPivots[0].position.z=.06;pose.armPivots[1].position.z=.06;
      pose.armPivots[0].scale.y=1;pose.armPivots[1].scale.y=1;
      const strokeProgress=game.flapStroke>=0?game.flapStroke:1;
      const strokeWeight=THREE.MathUtils.smoothstep(strokeProgress,0,.08)*(1-THREE.MathUtils.smoothstep(strokeProgress,.93,1));
      const kick=Math.sin(Math.PI*strokeProgress)**2;
      for(let side=0;side<2;side++){
        const motion=flightArmMotion(t,side,fall,flap,bodyLag),stroke=swimStroke(strokeProgress,side);
        const shoulder=new THREE.Quaternion().setFromEuler(new THREE.Euler(motion.x,motion.y,motion.z));
        const elbow=new THREE.Quaternion().setFromEuler(new THREE.Euler(motion.elbowX,0,motion.elbowZ));
        shoulder.slerp(stroke.shoulder,strokeWeight);elbow.slerp(stroke.elbow,strokeWeight);
        const smooth=1-Math.exp(-Math.max(0,dt)*55);
        if(this.flightArmsActive)this.flightArmQuaternions[side].slerp(shoulder,smooth);
        else this.flightArmQuaternions[side].copy(shoulder);
        pose.armPivots[side].quaternion.copy(this.flightArmQuaternions[side]);
        pose.forearms[side].quaternion.copy(elbow);
      }
      this.flightArmsActive=true;
      pose.legs[0].rotation.z=-.35+bodyLag*.28+Math.sin(game.elapsed*5+p.spin)*.25-kick*.55;
      pose.legs[1].rotation.z=.35+bodyLag*.28-Math.sin(game.elapsed*5+p.spin)*.25+kick*.55;
      for(const leg of pose.legs)leg.rotation.x=kick*.4;
      for(const boot of pose.boots)boot.rotation.x=.35+fall*.15+kick*.3;
      pose.head.position.y=.72;pose.head.rotation.set(THREE.MathUtils.clamp(.16+bodyLag*.55,.08,.42),0,Math.sin(game.elapsed*6+p.spin)*.025);
      this.foodProp.visible=false;
      this.cannon.userData.pivot.rotation.z=game.launchAngle??.55;
      this.cannon.position.x=game.cannonX-Math.exp(-game.elapsed*6)*.3;
    }else if(mode==='game'&&state==='rearming'){
      const t=game.rearmProgress;
      const rollEase=game.rearmFromSpecial?THREE.MathUtils.smoothstep(t,0,1):1-Math.pow(1-t,3),cannonTravel=(game.cannonX-game.rearmFromCannonX)*rollEase,targetAngle=game.angle*Math.PI/180;
      this.cannon.position.x=game.rearmFromCannonX+cannonTravel;this.cannon.position.y=.14+Math.sin(t*Math.PI)*.035;
      this.cannon.userData.pivot.rotation.z=targetAngle;
      for(const wheel of this.cannon.userData.wheels)wheel.rotation.z=-cannonTravel/.68;
      this.player.position.set(this.cannon.position.x+.03+Math.cos(targetAngle)*CANNON_MUZZLE_OFFSET,this.cannon.position.y+1.25+Math.sin(targetAngle)*CANNON_MUZZLE_OFFSET,this.cannon.position.z);orientPilot(this.player,targetAngle);
      this.player.scale.setScalar(.72);
      if(game.rearmFromSpecial){
        const enter=THREE.MathUtils.smoothstep(t,.48,1),muzzle=this.player.position.clone();
        this.player.position.set(p.x,1.3,this.cannon.position.z).lerp(muzzle,enter);
        this.player.position.y+=Math.sin(Math.PI*enter)*.16;
        this.player.quaternion.slerp(uprightRotation,1-enter);
        this.player.scale.setScalar(THREE.MathUtils.lerp(1,.72,enter));
      }
      const pose=this.player.userData;pose.head.position.y=.72;pose.head.rotation.set(0,0,0);
      pose.armPivots[0].position.z=.06;pose.armPivots[1].position.z=.06;
      pose.armPivots[0].scale.y=1;pose.armPivots[1].scale.y=1;
      pose.armPivots[0].rotation.z=-.32;pose.armPivots[1].rotation.z=.32;
      pose.legs[0].rotation.z=0;pose.legs[1].rotation.z=0;
      this.foodProp.visible=false;
    }else if(this.kissGuest.visible){
      const pose=this.player.userData,t=recovering?1:game.specialProgress;
      const closeness=THREE.MathUtils.smoothstep(t,0,.24),kiss=Math.sin(t*Math.PI*12)*.5+.5;
      const turn=THREE.MathUtils.smoothstep(t,0,.16)*(1-recoveryBlend);
      this.player.position.set(p.x,1.3,this.cannon.position.z);this.player.rotation.set(0,1.02*turn,0);this.player.scale.setScalar(1);
      pose.head.rotation.set(-.03-.025*kiss*closeness,.2*turn,-.10*closeness);
      for(let i=0;i<2;i++)pose.armPivots[i].rotation.z=i===0?-.3:.3;
      this.foodProp.visible=false;
      const guest=this.kissGuest;
      guest.position.set(p.x+3.4-(2.43+.04*kiss)*closeness,1.19,this.cannon.position.z+.02);
      guest.rotation.set(0,-1.05*closeness,.08*closeness);
      guest.userData.face.position.y=.80;
      guest.userData.face.rotation.set(.025*kiss*closeness,-.18*closeness,.06*closeness);
      guest.userData.armPivots[0].rotation.z=-.42;guest.userData.armPivots[1].rotation.z=.42;
      for(const leg of guest.userData.legs)leg.rotation.set(0,0,0);
    }else if(mode==='game'&&(visualState==='eating'||visualState==='poop')){
      const pose=this.player.userData,eat=visualState==='eating',phase=recovering?1:game.specialProgress;
      const bite=BURGER_BITE_PHASES.reduce((value,at)=>{
        const t=THREE.MathUtils.clamp((phase-at+.045)/.15,0,1);
        return Math.max(value,Math.sin(t*Math.PI));
      },0);
      this.player.position.set(p.x,1.3,this.cannon.position.z);this.player.rotation.set(0,0,0);this.player.scale.setScalar(1);
      pose.head.position.y=.72;pose.head.rotation.set(eat?-.035-Math.max(0,bite)*.12:.02,0,eat?Math.sin(phase*18)*.025:Math.sin(game.totalTime*32)*.12);
      for(const arm of pose.armPivots){arm.position.z=eat ? .16 : .06;arm.scale.set(1,1,1);}
      if(eat){
        const bites=BURGER_BITE_PHASES.reduce((sum,at)=>sum+THREE.MathUtils.smoothstep(phase,at,at+.08),0);
        const size=.57*(1-.27*bites),bob=Math.max(0,bite)*.025;
        this.foodProp.scale.setScalar(size);
        this.foodProp.position.set(0,.57-.66*size+bob,.76);
        this.foodProp.rotation.set(0,0,Math.sin(phase*18)*.025);
        for(let i=0;i<2;i++){
          const side=i===0?-1:1;
          reachHand(pose.armPivots[i],pose.forearms[i],v(side*(size*.42+.025),.53+bob,.72),side);
        }
      }else{
        pose.armPivots[0].rotation.z=-.9+Math.sin(game.totalTime*38)*.28;
        pose.armPivots[1].rotation.z=.9-Math.sin(game.totalTime*38)*.28;
      }
      pose.legs[0].rotation.z=0;pose.legs[1].rotation.z=0;
      this.foodProp.visible=eat&&phase<.92;
    }else{
      const a=game.angle*Math.PI/180;
      this.player.position.set(this.cannon.position.x+.03+Math.cos(a)*CANNON_MUZZLE_OFFSET,.14+1.25+Math.sin(a)*CANNON_MUZZLE_OFFSET,this.cannon.position.z);
      orientPilot(this.player,a);this.player.scale.setScalar(.72);
      this.player.userData.armPivots[0].position.z=.06;this.player.userData.armPivots[1].position.z=.06;
      this.player.userData.armPivots[0].scale.y=1;this.player.userData.armPivots[1].scale.y=1;
      this.player.userData.head.position.y=.72;this.player.userData.head.rotation.set(0,0,0);
      this.player.userData.armPivots[0].rotation.z=-.32;this.player.userData.armPivots[1].rotation.z=.32;
      const aim=game.angle*Math.PI/180;this.cannon.userData.pivot.rotation.z=state==='aim'?aim:.66;
      this.cannon.position.x=game.cannonX;this.cannon.position.y=.14;
      for(const wheel of this.cannon.userData.wheels)wheel.rotation.z=0;
      this.foodProp.visible=false;
    }
    if(mode==='game'&&recovering){
      const pose=this.player.userData;
      for(let i=0;i<2;i++){
        pose.armPivots[i].quaternion.slerp(standingArms[i],recoveryBlend);
        pose.forearms[i].quaternion.slerp(uprightRotation,recoveryBlend);
      }
      pose.head.quaternion.slerp(uprightRotation,recoveryBlend);
    }
    const cam=this.camera,lerpFactor=1-Math.exp(-dt*5.5),inFlight=mode==='game'&&['flight','over','eating','poop','lemonScene','recovering'].includes(state);
    if(inFlight){
      const targetX=p.x+5,targetY=THREE.MathUtils.clamp(p.y+1,6,240);
      cam.position.x=THREE.MathUtils.lerp(cam.position.x,targetX,lerpFactor);cam.position.y=THREE.MathUtils.lerp(cam.position.y,targetY,lerpFactor);cam.lookAt(cam.position.x,cam.position.y,0);cam.updateMatrixWorld();
    }else if(mode==='game'&&state==='rearming'){
      const t=game.rearmProgress,targetX=game.player.x+5,targetY=THREE.MathUtils.clamp(game.player.y+1,6,9.5);
      cam.position.x=THREE.MathUtils.lerp(cam.position.x,targetX,lerpFactor);cam.position.y=THREE.MathUtils.lerp(cam.position.y,targetY,lerpFactor);cam.lookAt(cam.position.x,cam.position.y,0);
    }else{
      const targetX=mode==='gallery'?146:mode==='game'?game.cannonX+5:8,targetY=mode==='gallery'?5.2:6.2;
      cam.position.x=THREE.MathUtils.lerp(cam.position.x,targetX,lerpFactor);cam.position.y=THREE.MathUtils.lerp(cam.position.y,targetY,lerpFactor);cam.lookAt(cam.position.x,cam.position.y,0);
    }
    // Keep the light and shadow map near the action throughout the endless run.
    const lightX=Math.round(cam.position.x/.04)*.04;
    this.keyLight.position.set(lightX-12,23,17);
    this.keyLight.target.position.set(lightX,0,0);
    this.rimLight.position.set(cam.position.x-6,10,-3);
    const shadowHeight=Math.max(0,this.player.position.y-1.3);
    this.playerShadow.visible=mode==='game'&&['flight','eating','poop','lemonScene','recovering'].includes(state)&&shadowHeight<18;
    this.playerShadow.position.set(this.player.position.x,.184,this.player.position.z);
    const spread=1+Math.min(shadowHeight,18)*.035;
    this.playerShadow.scale.set(.65*spread,.39*spread,1);
    this.playerShadow.material.opacity=.24*(1-THREE.MathUtils.smoothstep(shadowHeight,3,18));
    const groundCenter=Math.round(cam.position.x/1200)*1200;
    this.ground.position.x=groundCenter;this.runway.position.x=groundCenter;
    this.terrainRidges.position.x=groundCenter;
    this.syncVolcanoes(cam.position.x);
    const dashStart=Math.floor((cam.position.x-640)/10)*10;
    this.floorLines.position.x=dashStart;
    this.syncBackdrop(cam.position.x);
    if(this.mobile)for(const piece of this.environmentPieces)piece.visible=Math.abs(piece.position.x-cam.position.x)<160;
    const zone=ZONES.reduce((prev,z)=>p.x>=z.start?z:prev,ZONES[0]);
    if(game.discoRemaining>0){this.discoVisualFade=1;this.discoResetTimer=0;}
    else{this.discoVisualFade=Math.max(0,this.discoVisualFade-dt/.8);this.discoResetTimer=Math.max(0,this.discoResetTimer-dt);}
    const restoringDisco=game.discoRemaining<=0&&this.discoVisualFade>0;
    const paletteRate=this.discoResetTimer>0?12:restoringDisco?5:.75,landRate=this.discoResetTimer>0?12:restoringDisco?5:.4;
    if(this.discoResetTimer>0){
      this.scene.background.set(zone.sky);this.scene.fog.color.set(zone.fog);this.ground.material.color.set(zone.land);
    }else{
      this.scene.background.lerp(this.zoneSky.set(zone.sky),1-Math.exp(-dt*paletteRate));this.scene.fog.color.lerp(this.zoneFog.set(zone.fog),1-Math.exp(-dt*paletteRate));
      this.ground.material.color.lerp(this.zoneLand.set(zone.land),1-Math.exp(-dt*landRate));
    }
    if(this.discoVisualFade>0){
      const hue=(game.totalTime*.12)%1,blend=1-Math.exp(-dt*2.2);
      const strength=this.discoVisualFade;
      this.discoSky.setHSL(hue,.56,.52);this.discoFog.setHSL((hue+.08)%1,.42,.52);this.discoGround.setHSL((hue+.18)%1,.38,.38);
      this.scene.background.lerp(this.discoSky,blend*strength);this.scene.fog.color.lerp(this.discoFog,blend*strength);this.ground.material.color.lerp(this.discoGround,blend*.42*strength);
      for(let i=0;i<this.discoLights.length;i++){
        const light=this.discoLights[i],phase=game.totalTime*2.4+i*Math.PI*2/3;
        light.color.setHSL((game.totalTime*.42+i/3)%1,.98,.58);light.intensity=48*strength;light.visible=strength>.015;
        light.position.set(p.x+Math.sin(phase)*6,3.5+Math.cos(phase*.8)*2.8,(i-1)*3.2);
      }
    }else for(const light of this.discoLights){light.intensity=0;light.visible=false;}
    this.skyDome.material.uniforms.horizon.value.copy(this.scene.fog.color).convertLinearToSRGB();
    this.skyDome.material.uniforms.zenith.value.copy(this.scene.background).convertLinearToSRGB();
    this.terrainRidges.material.color.copy(this.ground.material.color);
    this.renderer.render(this.scene,this.camera);
  }
  clearParticlesNear(x,y){
    for(let i=this.particles.length-1;i>=0;i--){
      const p=this.particles[i],position=p.mesh.position;
      if(Math.hypot(position.x-x,position.y-y)>6)continue;
      this.world.remove(p.mesh);p.mesh.geometry.dispose();p.mesh.material.dispose();
      this.particles.splice(i,1);
    }
  }
  burst(x,y,color){
    const material=mat(color,.34,.05,{emissive:color,emissiveIntensity:.65});
    for(let i=0;i<(this.reduced?7:15);i++){
      const dot=mesh(new THREE.IcosahedronGeometry(.07+Math.random()*.11,0),material.clone(),x,y,.9+Math.random()*.4);
      const angle=Math.random()*Math.PI*2,speed=2+Math.random()*5;this.world.add(dot);
      this.particles.push({mesh:dot,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed+1.5,life:.65+Math.random()*.5});
    }
  }
  poopSplash(x){
    this.burst(x,.95,'#79543f');this.burst(x,.95,'#62402e');
    for(let i=0;i<9;i++){
      const color=i%3===0?'#79543f':i%3===1?'#80533d':'#594034';
      const stain=mesh(new THREE.SphereGeometry(1,12,8),mat(color,.86,0,{transparent:true,opacity:.88}),x+randomBetween(-2.2,2.2),.2,.95+randomBetween(-.2,.25));
      const width=.22+Math.random()*.46;stain.scale.set(width,.075+Math.random()*.04,.3+Math.random()*.28);this.world.add(stain);
      this.hitEffects.push({mesh:stain,life:3.1+Math.random()*.7,scale:stain.scale.clone()});
    }
  }
  updateParticles(dt){
    for(let i=this.particles.length-1;i>=0;i--){const p=this.particles[i];p.life-=dt;p.mesh.position.x+=p.vx*dt;p.mesh.position.y+=p.vy*dt;p.vy-=7*dt;p.mesh.scale.multiplyScalar(Math.max(.02,1-dt*1.8));p.mesh.material.opacity=Math.max(0,p.life);p.mesh.material.transparent=true;if(p.life<=0){this.world.remove(p.mesh);p.mesh.geometry.dispose();p.mesh.material.dispose();this.particles.splice(i,1);}}
    for(let i=this.hitEffects.length-1;i>=0;i--){const effect=this.hitEffects[i];effect.life-=dt;const fade=THREE.MathUtils.clamp(effect.life/3.5,0,1);effect.mesh.material.opacity=.88*fade;effect.mesh.scale.copy(effect.scale).multiplyScalar(.82+.18*fade);if(effect.life<=0){this.world.remove(effect.mesh);effect.mesh.geometry.dispose();effect.mesh.material.dispose();this.hitEffects.splice(i,1);}}
  }
  dispose(){this.renderer.dispose();}
}








