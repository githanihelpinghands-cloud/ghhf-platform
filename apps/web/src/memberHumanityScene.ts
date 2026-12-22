import * as T from "three";
import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";

const GOLD=0xe6b967;
const Y=new T.Vector3(0,1,0);
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const ease=(n:number)=>{const x=clamp(n);return x*x*(3-2*x);};
function randomGenerator(seed:number) {
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

function link(a:T.Vector3,b:T.Vector3,r:number,material:T.Material) {
  const direction=b.clone().sub(a);
  const mesh=new T.Mesh(new T.CapsuleGeometry(r,Math.max(0,direction.length()-r*2),4,9),material);
  mesh.position.copy(a).lerp(b,.5);
  mesh.quaternion.setFromUnitVectors(Y,direction.normalize());
  return mesh;
}

function taperedFinger(points:T.Vector3[],radius:number,material:T.Material) {
  const curve=new T.CatmullRomCurve3(points);
  const segments=22,radial=10;
  const geometry=new T.TubeGeometry(curve,segments,radius,radial,false);
  const position=geometry.attributes.position;
  const point=new T.Vector3();
  for(let ring=0;ring<=segments;ring++){
    const time=ring/segments;
    const center=curve.getPointAt(time);
    const round=time>.84?Math.sqrt(Math.max(.006,1-((time-.84)/.16)**2)):1;
    const taper=(1-.28*time)*round;
    for(let spoke=0;spoke<=radial;spoke++){
      const index=ring*(radial+1)+spoke;
      point.fromBufferAttribute(position,index).sub(center).multiplyScalar(taper).add(center);
      position.setXYZ(index,point.x,point.y,point.z);
    }
  }
  geometry.computeVertexNormals();
  return new T.Mesh(geometry,material);
}

function protectiveHand(side:number, material:T.Material) {
  const arm=new T.Group();
  arm.position.set(side*1.03,-.69,0);
  arm.rotation.z=side*.48;
  const hand=new T.Group();
  hand.scale.x=side;
  arm.add(hand);
  const palm=new T.Mesh(new T.SphereGeometry(1,28,18),material);
  palm.scale.set(.39,.48,.20);
  hand.add(palm);
  hand.add(link(new T.Vector3(0,-.72,0),new T.Vector3(0,-.12,.01),.22,material));
  const fingers:T.Group[]=[];
  const lengths=[.83,1,.89,.67];
  lengths.forEach((length,index)=>{
    const finger=new T.Group();
    finger.position.set(-.28+index*.176,.30-Math.abs(index-1)*.024,.045);
    finger.rotation.z=.10-index*.047;
    finger.add(taperedFinger([
      new T.Vector3(0,-.13,0),new T.Vector3(0,length*.38,.065),
      new T.Vector3(-.021,length*.72,.17),new T.Vector3(-.045,length,.29),
    ],.097-index*.004,material));
    fingers.push(finger);
    hand.add(finger);
  });
  const thumb=new T.Group();
  thumb.position.set(-.255,-.125,.045);
  const joint=new T.Vector3(-.22,.23,.17);
  thumb.add(taperedFinger([new T.Vector3(.09,-.06,0),joint,new T.Vector3(-.25,.50,.32)],.137,material));
  hand.add(thumb);
  return {arm,fingers,thumb,side};
}

function heartGeometry() {
  const s=new T.Shape();
  s.moveTo(0,-.86);
  s.bezierCurveTo(-.27,-.64,-1.14,-.08,-1.02,.51);
  s.bezierCurveTo(-.91,1.02,-.28,1.13,0,.65);
  s.bezierCurveTo(.28,1.13,.91,1.02,1.02,.51);
  s.bezierCurveTo(1.14,-.08,.27,-.64,0,-.86);
  const g=new T.ExtrudeGeometry(s,{depth:.28,bevelEnabled:true,bevelThickness:.18,bevelSize:.12,bevelSegments:5,curveSegments:28});
  g.center();
  return g;
}

function treeSculpture(gold:T.Material,green:T.Material) {
  const group=new T.Group();
  const rand=randomGenerator(815);
  const branches:{radius:number,a:T.Vector3,b:T.Vector3,start:number}[]=[];
  const foliage:{p:T.Vector3,start:number,angle:number,size:number}[]=[];
  const branchGeometry=new T.CylinderGeometry(.69,1,1,8);
  function branch(from:T.Vector3,to:T.Vector3,radius:number,start:number,depth:number) {
    const middle=from.clone().lerp(to,.53).add(new T.Vector3((rand()-.5)*.2,.02,(rand()-.5)*.23));
    const pairs=[[from,middle],[middle,to]];
    pairs.forEach(([a,b],index)=>{
      branches.push({radius:radius*(1-index*.20),a,b,start:start+index*.06});
    });
    if(depth<=0){
      for(let j=0;j<14;j++){
        const p=to.clone().add(new T.Vector3((rand()-.5)*.64,(rand()-.34)*.44,(rand()-.5)*.66));
        foliage.push({p,start:start+.12+rand()*.17,angle:rand()*Math.PI*2,size:.071+rand()*.091});
      }
      return;
    }
    for(let j=0;j<3;j++){
      const angle=rand()*.6+j*2.094;
      const spread=depth===3?1.03:.29+depth*.12;
      const tip=to.clone().add(new T.Vector3(Math.cos(angle)*spread,.36+rand()*.37,Math.sin(angle)*spread));
      branch(to.clone().lerp(middle,j*.21),tip,radius*.56,start+.13+j*.022,depth-1);
    }
  }
  const base=new T.Vector3(0,-1.19,0);
  branch(base,new T.Vector3(-.08,-.09,0),.117,.12,3);
  for(let i=0;i<7;i++){
    const angle=i*Math.PI*2/7;
    const end=base.clone().add(new T.Vector3(Math.cos(angle)*(.6+rand()*.48),-.13,Math.sin(angle)*(.6+rand()*.42)));
    branch(base,end,.047,.01+i*.012,-1);
  }
  const branchInstances=new T.InstancedMesh(branchGeometry,gold,branches.length);
  branchInstances.frustumCulled=false;
  branchInstances.instanceMatrix.setUsage(T.DynamicDrawUsage);
  group.add(branchInstances);
  const leafGeo=new T.SphereGeometry(1,9,6);
  leafGeo.scale(.55,1,.20);
  const leaves=new T.InstancedMesh(leafGeo,green,foliage.length);
  leaves.frustumCulled=false;
  leaves.instanceMatrix.setUsage(T.DynamicDrawUsage);
  group.add(leaves);
  const axis=new T.Vector3();
  const dummy=new T.Object3D();
  function grow(progress:number,t:number) {
    branches.forEach(({radius,a,b,start},i)=>{
      const fraction=ease((progress-start)*5);
      dummy.position.copy(a).lerp(b,fraction*.5);
      dummy.quaternion.setFromUnitVectors(Y,axis.copy(b).sub(a).normalize());
      dummy.scale.set(radius*fraction,a.distanceTo(b)*fraction,radius*fraction);
      dummy.updateMatrix();
      branchInstances.setMatrixAt(i,dummy.matrix);
    });
    branchInstances.instanceMatrix.needsUpdate=true;
    foliage.forEach(({p,start,angle,size},i)=>{
      const scale=size*ease((progress-start)*6);
      dummy.position.copy(p);
      axis.set(.44*Math.sin(angle+t*.8),angle,.6*Math.cos(angle+t*.7));
      dummy.rotation.set(axis.x,axis.y,axis.z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      leaves.setMatrixAt(i,dummy.matrix);
    });
    leaves.instanceMatrix.needsUpdate=true;
  }
  return {group,grow,foliage};
}

const particleVertex=`
attribute vec3 target;
attribute vec3 handTarget;
attribute vec3 treeTarget;
uniform float time;
uniform float pixelRatio;
uniform float gathering;
uniform float handGathering;
uniform float treeRelease;
varying float opacity;
void main(){
  vec3 world=mix(position,target,gathering);
  world=mix(world,handTarget,handGathering);
  world=mix(world,treeTarget,treeRelease);
  world.x+=sin(time*0.418879+position.z*4.0)*0.22;
  world.y+=cos(time*0.628319+position.x*3.0)*0.13;
  vec4 view=modelViewMatrix*vec4(world,1.0);
  gl_Position=projectionMatrix*view;
  gl_PointSize=pixelRatio*(1.0+2.5*fract(position.x*19.43))/max(0.7,-view.z*.22);
  opacity=.22+.64*fract(position.z*58.13);
}`;
const particleFragment=`
varying float opacity;
void main(){
  float distanceToCenter=length(gl_PointCoord-.5);
  float halo=1.0-smoothstep(.08,.5,distanceToCenter);
  gl_FragColor=vec4(1.0,.77,.40,opacity*halo);
}`;

export function createHumanityScene(host:HTMLElement) {
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:"low-power"});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.22;
  renderer.setClearColor(0,0);
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(35,1,.1,35);
  const environment=new RoomEnvironment();
  const pmrem=new T.PMREMGenerator(renderer);
  const reflection=pmrem.fromScene(environment,.035,0.1,40);
  scene.environment=reflection.texture;
  environment.dispose();
  pmrem.dispose();
  host.append(renderer.domElement);

  const ambient=new T.HemisphereLight(0xffffff,0x23543b,2.3);
  const warm=new T.DirectionalLight(0xffdc9b,3.2);
  warm.position.set(3,4,3);
  const rim=new T.DirectionalLight(0xa5ffe4,2.4);
  rim.position.set(-3,2,-2);
  scene.add(ambient,warm,rim);

  const emerald=new T.MeshPhysicalMaterial({color:0x187a55,metalness:.28,roughness:.15,
    clearcoat:1,transmission:.24,thickness:.42,ior:1.44,envMapIntensity:1.15});
  const gold=new T.MeshPhysicalMaterial({color:GOLD,metalness:.7,roughness:.26,clearcoat:.8,emissive:0x604014,emissiveIntensity:.27});
  const leaf=new T.MeshPhysicalMaterial({color:0x217e56,metalness:.24,roughness:.25,clearcoat:.85,emissive:0x103d2a});
  const heart=new T.Mesh(heartGeometry(),gold.clone());
  const seed=new T.Mesh(new T.LatheGeometry([
    new T.Vector2(0,-.74),new T.Vector2(.22,-.63),new T.Vector2(.40,-.32),new T.Vector2(.43,.04),
    new T.Vector2(.32,.37),new T.Vector2(.15,.58),new T.Vector2(0,.72)
  ],40),gold.clone());
  const hands=[protectiveHand(-1,emerald),protectiveHand(1,emerald)];
  const tree=treeSculpture(gold,leaf);
  const pedestal=new T.Mesh(new T.CylinderGeometry(1.95,1.86,.13,80),new T.MeshStandardMaterial({color:0x4e8267,roughness:.35,metalness:.38,transparent:true,opacity:.72}));
  pedestal.position.y=-1.39;
  const ring=new T.Mesh(new T.TorusGeometry(1.91,.015,8,100),gold);
  ring.rotation.x=Math.PI/2;
  ring.position.y=-1.319;
  const orbit=new T.Mesh(new T.TorusGeometry(1.37,.012,6,96),new T.MeshBasicMaterial({color:GOLD,transparent:true,opacity:.48}));
  scene.add(...hands.map(hand=>hand.arm),heart,seed,tree.group,pedestal,ring,orbit);

  const random=randomGenerator(23);
  const maxParticles=1000;
  const positions=new Float32Array(maxParticles*3);
  const targets=new Float32Array(maxParticles*3);
  const handTargets=new Float32Array(maxParticles*3);
  const treeTargets=new Float32Array(maxParticles*3);
  scene.updateMatrixWorld(true);
  const handSurfaces:T.Mesh[]=[];
  for(const hand of hands)hand.arm.traverse(object=>{if(object instanceof T.Mesh)handSurfaces.push(object);});
  const point=new T.Vector3();
  for(let i=0;i<maxParticles;i++){
    const surface=handSurfaces[i%handSurfaces.length];
    const vertices=surface.geometry.attributes.position;
    point.fromBufferAttribute(vertices,Math.floor(random()*vertices.count)).applyMatrix4(surface.matrixWorld);
    handTargets.set(point.toArray(),i*3);
    const tip=tree.foliage[Math.floor(random()*tree.foliage.length)].p;
    treeTargets.set(tip.toArray(),i*3);
    const x=(random()-.5)*10,y=(random()-.5)*5,z=(random()-.5)*5;
    positions.set([x,y,z],i*3);
    const angle=random()*Math.PI*2;
    const radius=.38+random()*1.65;
    targets.set([Math.cos(angle)*radius,(random()-.1)*2.55-1.13,Math.sin(angle)*radius],i*3);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.BufferAttribute(positions,3));
  geometry.setAttribute("target",new T.BufferAttribute(targets,3));
  geometry.setAttribute("handTarget",new T.BufferAttribute(handTargets,3));
  geometry.setAttribute("treeTarget",new T.BufferAttribute(treeTargets,3));
  const uniforms={time:{value:0},pixelRatio:{value:1},gathering:{value:0},handGathering:{value:0},treeRelease:{value:0}};
  const particles=new T.Points(geometry,new T.ShaderMaterial({uniforms,vertexShader:particleVertex,
    fragmentShader:particleFragment,transparent:true,depthWrite:false}));
  scene.add(particles);
  let low=false;
  let width=1,height=1;
  function resize() {
    width=Math.max(1,host.clientWidth);
    height=Math.max(1,host.clientHeight);
    const aspect=width/height;
    camera.aspect=aspect;
    camera.fov=aspect<.83?42:35;
    camera.updateProjectionMatrix();
    const ratio=Math.min(window.devicePixelRatio,low?(width*height>260000?.67:.88):1.45);
    uniforms.pixelRatio.value=ratio;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width,height,false);
    geometry.setDrawRange(0,low?410:maxParticles);
  }
  function theme(dark:boolean) {
    ambient.intensity=dark?1.25:2.3;
    warm.intensity=dark?3.8:3.1;
    rim.intensity=dark?3.0:2.0;
    emerald.color.setHex(dark?0x28946e:0x187a55);
    pedestal.material.color.setHex(dark?0x1d4c39:0x679780);
    scene.environmentIntensity=dark?.73:1.08;
  }
  const observer=new ResizeObserver(resize);
  observer.observe(host);
  resize();
  function render(t:number) {
    const time=t%30;
    const theta=time*Math.PI*2/30;
    camera.position.set(Math.sin(theta)*.48,.93+(1-Math.cos(theta))*.12,7.5);
    camera.lookAt(0,.0,0);
    const handsFactor=ease((time-.35)/3)*(1-ease((time-11)/1.6));
    const open=ease((time-5.35)/3.2);
    for(const {arm,fingers,thumb,side} of hands) {
      arm.visible=handsFactor>.001;
      arm.position.x=side*(.95+.45*open);
      arm.rotation.set(-.24+.13*open,side*.22,side*(.48-.65*open));
      arm.scale.setScalar(.62+.38*handsFactor);
      for(const [index,finger] of fingers.entries())finger.rotation.x=.33-.4*open+Math.sin(theta+index)*.045;
      thumb.rotation.x=.23-.35*open;
    }
    emerald.opacity=handsFactor;
    emerald.transparent=handsFactor<.99;
    const heartFactor=ease((time-5.8)/2.05)*(1-ease((time-11.65)/2.1));
    heart.visible=heartFactor>.002;
    heart.position.set(0,.32,0);
    heart.scale.setScalar(heartFactor*(.82+.035*Math.sin(time*3.3)));
    heart.rotation.y=Math.sin(theta*2)*.31;
    heart.material.emissiveIntensity=.25+.24*(.5+.5*Math.sin(time*3.3));
    const seedFactor=ease((time-12.25)/2.3)*(1-ease((time-18.3)/1.7));
    seed.visible=seedFactor>.002;
    seed.position.y=-.08+Math.sin(time*1.7)*.11;
    seed.rotation.set(.12,time*.68,-.28);
    seed.scale.set(.65*seedFactor,.94*seedFactor,.65*seedFactor);
    orbit.visible=heartFactor+seedFactor>.02;
    orbit.rotation.set(1.12,Math.sin(theta)*.31,theta);
    orbit.position.y=seed.visible?seed.position.y:.26;
    orbit.material.opacity=(heartFactor+seedFactor)*.39;
    const growth=ease((time-17.95)/6.0);
    const dissolve=ease((time-25.4)/3.85);
    tree.group.visible=growth>.001&&dissolve<.998;
    tree.group.rotation.y=.25+Math.sin(theta)*.30;
    if(tree.group.visible)tree.grow(growth*(1-dissolve*.95),time);
    gold.emissiveIntensity=.23+Math.sin(theta*3)**2*.17+dissolve*.4;
    uniforms.gathering.value=.12+.66*heartFactor+.35*seedFactor+.52*dissolve*(1-ease((time-28.25)/1.75));
    uniforms.handGathering.value=ease(time/2.25)*(1-ease((time-2.45)/3.0));
    uniforms.treeRelease.value=ease((time-24.9)/1.2)*(1-ease((time-26.1)/3.9));
    uniforms.time.value=time;
    renderer.render(scene,camera);
  }
  function dispose() {
    observer.disconnect();
    const geometries=new Set<T.BufferGeometry>(), materials=new Set<T.Material>();
    scene.traverse(object=>{
      if(object instanceof T.Mesh||object instanceof T.Points){
        geometries.add(object.geometry);
        for(const material of [object.material].flat())materials.add(material);
        if(object instanceof T.InstancedMesh)object.dispose();
      }
    });
    geometries.forEach(item=>item.dispose());
    materials.forEach(item=>item.dispose());
    reflection.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }
  return {renderer,resize,render,theme,dispose,reduceQuality(){if(!low){low=true;emerald.transmission=0;emerald.needsUpdate=true;resize();}},
    quality:()=>low?"adaptive":"standard"};
}
