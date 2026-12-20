import * as THREE from 'three';

export function makeSkyDome(){
  const material=new THREE.ShaderMaterial({
    uniforms:{horizon:{value:new THREE.Color()},zenith:{value:new THREE.Color()}},
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=mat3(modelMatrix)*position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }
    `,
    fragmentShader:`
      uniform vec3 horizon;
      uniform vec3 zenith;
      varying vec3 direction;
      void main(){
        float elevation=normalize(direction).y;
        gl_FragColor=vec4(mix(horizon,zenith,smoothstep(0.0,0.42,elevation)),1.0);
      }
    `,
    side:THREE.BackSide,depthWrite:false,depthTest:false,toneMapped:false
  });
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1000,48,24),material);
  sky.frustumCulled=false;sky.renderOrder=-10000;return sky;
}

// The terrain is expressed in world coordinates, so it remains on the
// ground when the camera rises with the pilot.
export function makeDistantTerrain(){
  const geometry=new THREE.PlaneGeometry(2600,180,260,36);
  geometry.rotateX(-Math.PI/2);
  const positions=geometry.getAttribute('position'),colors=[];
  const light=new THREE.Color(1,1,1),warm=new THREE.Color(.94,.88,.77),color=new THREE.Color();
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),localZ=positions.getZ(i),z=localZ-115;
    const depth=-z,edge=THREE.MathUtils.smoothstep(depth,28,58)*(1-THREE.MathUtils.smoothstep(depth,145,205));
    // Integer harmonics repeat every 1200 units when the world origin moves.
    const phase=x*Math.PI*2/1200;
    const wave=.5+.5*Math.sin(phase*17+z*.055+Math.sin(phase*9)*.8);
    const detail=.5+.5*Math.sin(phase*31-z*.09);
    positions.setY(i,-.135+edge*(1.15+wave*2.7+detail*1.35));
    color.copy(light).lerp(warm,edge*(.35+.55*wave));
    colors.push(color.r,color.g,color.b);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const terrain=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:'#98784d',roughness:1,vertexColors:true}));
  terrain.position.z=-115;terrain.receiveShadow=true;
  return terrain;
}

export function makeVolcano(){
  const positions=[],colors=[],indices=[],segments=80;
  const profile=[
    [1,0],[.88,.07],[.72,.21],[.56,.39],[.42,.61],
    [.30,.8],[.22,.96],[.16,1],[.11,.96],[.045,.90],[0,.88]
  ];
  const curve=new THREE.CatmullRomCurve3(profile.map(([r,h])=>new THREE.Vector3(r,h,0)),false,'catmullrom',.45);
  const rings=curve.getPoints(40);
  const base=new THREE.Color('#a1885e'),slope=new THREE.Color('#897651'),rock=new THREE.Color('#625a49'),color=new THREE.Color();
  for(let i=0;i<rings.length;i++){
    const radius=Math.max(0,rings[i].x),height=Math.max(0,rings[i].y);
    for(let j=0;j<segments;j++){
      const a=j/segments*Math.PI*2;
      const ridge=Math.sin(a*7+.5)*.045+Math.sin(a*13-1)*.025;
      const outline=1+Math.sin(a*5+.4)*.045+Math.sin(a*9)*.025;
      const r=radius*outline;
      const h=height*(1+ridge*Math.sin(Math.PI*Math.min(1,height))+
        Math.sin(a*3+.6)*.025*Math.min(1,radius*6)*height);
      positions.push(Math.cos(a)*76*r,27*h,Math.sin(a)*36*r);
      color.copy(base).lerp(slope,THREE.MathUtils.smoothstep(height,.04,.5))
        .lerp(rock,THREE.MathUtils.smoothstep(height,.44,1)*.85);
      color.multiplyScalar(1+ridge*Math.sin(Math.PI*Math.min(1,height)));
      colors.push(color.r,color.g,color.b);
      if(i<rings.length-1){
        const n=i*segments+j,next=i*segments+(j+1)%segments;
        indices.push(n,n+segments,next,next,n+segments,next+segments);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const volcano=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}));
  volcano.position.set(0,-.4,-135);
  return volcano;
}
