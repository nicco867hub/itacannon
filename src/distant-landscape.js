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
        vec3 sky=mix(horizon,zenith,smoothstep(0.0,0.42,elevation));
        // A tiny stable dither keeps the broad sky gradient free of color bands.
        float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor=vec4(sky+(noise-.5)/255.0,1.0);
      }
    `,
    side:THREE.BackSide,depthWrite:false,depthTest:false,toneMapped:false
  });
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1000,48,24),material);
  sky.frustumCulled=false;sky.renderOrder=-10000;return sky;
}

// The same height function anchors distant trees to the continuous dune surface.
export function duneHeight(x,z){
  const depth=-z,phase=x*Math.PI*2/1200;
  const edge=THREE.MathUtils.smoothstep(depth,22,45)*(1-THREE.MathUtils.smoothstep(depth,165,220));
  const wave=.5+.5*Math.sin(phase*12+z*.095+Math.sin(phase*5-z*.018)*1.1);
  const detail=.5+.5*Math.sin(phase*23-z*.072+Math.sin(phase*8)*.6);
  return -.14+edge*(.7+wave*2.7+detail*1.15);
}
export function makeDistantTerrain(mobile=false){
  const geometry=new THREE.PlaneGeometry(2600,220,mobile?260:520,mobile?48:80);
  geometry.rotateX(-Math.PI/2);
  const positions=geometry.getAttribute('position'),uv=geometry.getAttribute('uv'),colors=[];
  const light=new THREE.Color(1,1,1),warm=new THREE.Color(.96,.91,.82),color=new THREE.Color();
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),z=positions.getZ(i)-115,y=duneHeight(x,z);
    positions.setY(i,y);
    // Match the sand texture coordinates on the underlying ground plane.
    uv.setXY(i,(x+1300)/12,(-z+50)/12);
    color.copy(light).lerp(warm,THREE.MathUtils.clamp((y+.14)/5,0,1)*.65);
    colors.push(color.r,color.g,color.b);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const terrain=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:'#98784d',roughness:1,vertexColors:true}));
  terrain.position.z=-115;terrain.receiveShadow=true;
  return terrain;
}

export function makeVolcano(index=0,seed=0){
  let state=(Math.imul(index,747796405)^seed^0x6d2b79f5)|0;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)|0;return (state>>>0)/4294967296;};
  const kind=((index%5)+5)%5;
  const profiles=[
    // Stratovolcano, broad shield, caldera, double summit, steep cone.
    [[1,0],[.88,.07],[.72,.21],[.56,.39],[.42,.61],[.30,.8],[.22,.96],[.16,1],[.11,.96],[.045,.90],[0,.88]],
    [[1,0],[.85,.12],[.67,.29],[.48,.51],[.31,.75],[.19,.92],[.10,1],[.04,.98],[0,.97]],
    [[1,0],[.86,.13],[.68,.34],[.51,.64],[.39,.9],[.31,1],[.24,.96],[.16,.83],[0,.79]],
    [[1,0],[.86,.08],[.70,.24],[.54,.46],[.40,.69],[.28,.88],[.19,1],[.12,.98],[.05,.93],[0,.92]],
    [[1,0],[.84,.045],[.69,.16],[.54,.36],[.40,.60],[.29,.83],[.21,.97],[.15,1],[.08,.94],[0,.91]]
  ];
  const dimensions=[[76,36,27],[95,43,22],[82,39,25],[84,35,29],[65,31,31]][kind];
  const width=dimensions[0]*(.93+random()*.14),depth=dimensions[1]*(.94+random()*.12);
  const peak=dimensions[2]*(.92+random()*.16),lean=(random()-.5)*.24;
  const positions=[],colors=[],indices=[],segments=80;
  const profile=profiles[kind];
  const curve=new THREE.CatmullRomCurve3(profile.map(([r,h])=>new THREE.Vector3(r,h,0)),false,'catmullrom',.45);
  const rings=curve.getPoints(40);
  const base=new THREE.Color('#a1885e'),slope=new THREE.Color('#897651'),rock=new THREE.Color('#625a49'),color=new THREE.Color();
  const phase=random()*Math.PI*2;
  for(let i=0;i<rings.length;i++){
    const radius=Math.max(0,rings[i].x),height=Math.max(0,rings[i].y);
    for(let j=0;j<segments;j++){
      const a=j/segments*Math.PI*2;
      const ridge=Math.sin(a*(5+kind)+phase)*.045+Math.sin(a*13-1+phase)*.025;
      const outline=1+Math.sin(a*5+.4+phase)*.045+Math.sin(a*9+phase)*.025;
      const r=radius*outline;
      const nx=Math.cos(a)*r,nz=Math.sin(a)*r;
      let h=height*(1+ridge*Math.sin(Math.PI*Math.min(1,height))+
        Math.sin(a*3+.6+phase)*.025*Math.min(1,radius*6)*height);
      if(kind===3){
        // A saddle across the summit separates two visible peaks.
        h-=Math.pow(height,3)*.17*Math.exp(-nx*nx/.012);
      }
      if(kind===4)h+=height*.09*nx;
      positions.push((nx+lean*Math.pow(1-Math.min(1,radius),1.5))*width,peak*h,nz*depth);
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
