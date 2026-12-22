import {useEffect,useRef,useState} from "react";
import {Pause,Play} from "lucide-react";
import * as T from "three";

const chapters=[
  ["Genesis","Intelligence begins with purpose."],
  ["Quantum Network","Connecting people. Empowering communities."],
  ["Foundation Intelligence","One Foundation. One connected vision."],
  ["Executive Control","Precision. Transparency. Accountability."],
  ["Quantum Genesis","Building a better tomorrow."],
];
const TAU=Math.PI*2;
const smooth=(n:number)=>{const x=Math.max(0,Math.min(1,n));return x*x*(3-2*x);};
const shape=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);

function quantum(host:HTMLElement,dark:boolean){
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  const canvas=renderer.domElement;
  host.append(canvas);
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(38,1,.1,35);
  const sculpture=new T.Group();
  scene.add(sculpture);
  const fill=new T.HemisphereLight(0xa7f7de,0x15392d,1.55);
  const key=new T.DirectionalLight(0xffdf9b,3.1);
  key.position.set(3,4,4);
  const rim=new T.DirectionalLight(0x34ebd3,3.1);
  rim.position.set(-4,2,-2);
  scene.add(fill,key,rim);
  const coreMaterial=new T.MeshStandardMaterial({color:0x187653,metalness:.44,roughness:.24,
    emissive:0x0c5f47,emissiveIntensity:.37,flatShading:true});
  const core=new T.Mesh(new T.IcosahedronGeometry(1,2),coreMaterial);
  const coreEdges=new T.LineSegments(new T.EdgesGeometry(core.geometry,9),
    new T.LineBasicMaterial({color:0xe4c478,transparent:true,opacity:.37}));
  core.add(coreEdges);
  sculpture.add(core);

  const gold=new T.MeshStandardMaterial({color:0xe4b86b,metalness:.52,roughness:.27,emissive:0x76501c,emissiveIntensity:.44});
  const rings=new T.Group();
  const ringMesh=new T.TorusGeometry(1,.011,6,76);
  for(let i=0;i<4;i++){
    const ring=new T.Mesh(ringMesh,gold);
    ring.scale.setScalar(1.18+i*.20);
    ring.rotation.set(.7+i*.44,.42*i,0);
    rings.add(ring);
  }
  sculpture.add(rings);
  const gridMaterial=new T.LineBasicMaterial({color:0x60e4bc,transparent:true,opacity:.33});
  const globe=new T.LineSegments(new T.WireframeGeometry(new T.SphereGeometry(1.09,28,14)),gridMaterial);
  sculpture.add(globe);

  const hubs=Array.from({length:17},(_,i)=>{
    if(i===0)return shape(0,0,0);
    const angle=i*2.399963;
    return shape(Math.cos(angle)*(i%3*.22+.91),Math.sin(angle*.48)*.92,Math.sin(angle)*(i%3*.31+.53));
  });
  const links:number[]=[];
  for(let index=1;index<hubs.length;index++){
    for(const neighbor of [0,Math.max(0,index-3)])links.push(...hubs[index].toArray(),...hubs[neighbor].toArray());
  }
  const network=new T.Group();
  const linkGeometry=new T.BufferGeometry();
  linkGeometry.setAttribute("position",new T.Float32BufferAttribute(links,3));
  network.add(new T.LineSegments(linkGeometry,new T.LineBasicMaterial({color:0x71e9bf,transparent:true,opacity:.64})));
  const hubInstances=new T.InstancedMesh(new T.OctahedronGeometry(.075),gold,hubs.length);
  const dummy=new T.Object3D();
  hubs.forEach((hub,i)=>{dummy.position.copy(hub);dummy.scale.setScalar(i===0?2.2:1);dummy.updateMatrix();hubInstances.setMatrixAt(i,dummy.matrix);});
  network.add(hubInstances);
  sculpture.add(network);

  const particleCount=1600;
  let seed=1207;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  const channels=Array.from({length:5},()=>new Float32Array(particleCount*3));
  for(let i=0;i<particleCount;i++){
    const angle=random()*TAU, z=random()*2-1, r=Math.sqrt(1-z*z);
    const unit=shape(r*Math.cos(angle),z,r*Math.sin(angle));
    const field=unit.clone().multiplyScalar(1.5+random()*2.6);
    const lattice=unit.clone().multiplyScalar(.80+random()*.22);
    const orbit=unit.clone().multiplyScalar(1.12+(i%6===0?.5:0));
    const hub=hubs[i%hubs.length];
    const networkPoint=hub.clone().lerp(hubs[(i*5+1)%hubs.length],random()).addScaledVector(unit,.043+random()*.08);
    const stream=shape((random()-.5)*3.7,(i%13-6)*.126,(random()-.5)*.55)
      .applyAxisAngle(shape(0,1,0),(i%3)*Math.PI/3);
    [field,lattice,orbit,networkPoint,stream].forEach((p,j)=>channels[j].set(p.toArray(),i*3));
  }
  const positions=new T.BufferGeometry();
  positions.setAttribute("position",new T.BufferAttribute(channels[0],3));
  const attributes=["corePoint","globePoint","networkPoint","streamPoint"];
  attributes.forEach((attribute,i)=>positions.setAttribute(attribute,new T.BufferAttribute(channels[i+1],3)));
  const uniforms={mixing:{value:new T.Vector4()}, clock:{value:0}, density:{value:1}};
  const particles=new T.Points(positions,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
    attribute vec3 corePoint; attribute vec3 globePoint; attribute vec3 networkPoint; attribute vec3 streamPoint;
    uniform vec4 mixing; uniform float clock; uniform float density; varying float variation;
    void main(){
      vec3 p=mix(position,corePoint,mixing.x);
      p=mix(p,globePoint,mixing.y);
      p=mix(p,networkPoint,mixing.z);
      p=mix(p,streamPoint,mixing.w);
      p.y+=0.058*sin(clock*0.6283185+position.x*7.0);
      p.x+=0.044*cos(clock*0.837758+position.y*7.0);
      variation=fract(position.z*318.18);
      vec4 view=modelViewMatrix*vec4(p,1.0);
      gl_Position=projectionMatrix*view;
      gl_PointSize=density*(1.8+variation*3.0)/max(1.0,-view.z*.23);
    }`,
    fragmentShader:`
    varying float variation;
    void main(){
      float fade=1.0-smoothstep(0.08,0.50,length(gl_PointCoord-.5));
      vec3 color=mix(vec3(.24,.98,.75),vec3(1.0,.78,.38),step(.64,variation));
      gl_FragColor=vec4(color,fade*(.34+.56*variation));
    }`
  }));
  sculpture.add(particles);

  const streamLines=new T.Group();
  const streamGeometry=new T.BufferGeometry();
  const streamVertices:number[]=[];
  for(let i=0;i<20;i++){
    const track=i*TAU/20;
    for(let j=0;j<14;j++){
      for(const k of [j,j+1]){
        const x=k/14, radius=1.12+Math.pow(x,1.4)*1.13, angle=track+x*.65;
        streamVertices.push(Math.cos(angle)*radius,Math.sin(track*2)*.55+x*.42,Math.sin(angle)*radius);
      }
    }
  }
  streamGeometry.setAttribute("position",new T.Float32BufferAttribute(streamVertices,3));
  streamLines.add(new T.LineSegments(streamGeometry,new T.LineBasicMaterial({color:0x70eede,transparent:true,opacity:.46})));
  sculpture.add(streamLines);

  let adaptive=false;
  function resize(){
    const width=Math.max(1,host.clientWidth),height=Math.max(1,host.clientHeight);
    camera.aspect=width/height;
    camera.fov=camera.aspect<.83?49:39;
    camera.updateProjectionMatrix();
    const ratio=Math.min(devicePixelRatio,adaptive?(width*height>300000?.7:.9):1.4);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width,height,false);
    positions.setDrawRange(0,adaptive?680:particleCount);
    uniforms.density.value=Math.max(.9,ratio);
  }
  const observer=new ResizeObserver(resize);
  observer.observe(host);resize();
  function theme(next:boolean){
    fill.intensity=next?1.1:1.85;
    key.intensity=next?2.85:3.6;
    rim.color.setHex(next?0x22d3ee:0x70f4ce);
  }
  theme(dark);
  function render(t:number){
    const phase=t*TAU/30;
    const first=smooth((t-.15)/3.7)*(1-smooth((t-26)/4));
    const world=smooth((t-5.0)/2.8)*(1-smooth((t-11.2)/2.7));
    const operational=smooth((t-11)/2.7)*(1-smooth((t-17.3)/2.5));
    const control=smooth((t-17.1)/2.4)*(1-smooth((t-23.3)/2.5));
    camera.position.set(.25*Math.sin(phase),.38+.21*Math.cos(phase),7.6);
    camera.lookAt(0,.08,0);
    sculpture.rotation.set(.13*Math.sin(phase),phase,.17);
    core.visible=first>.02;
    core.scale.setScalar(first*(.79-world*.48-operational*.24+control*.07+.016*Math.sin(phase*8)));
    core.rotation.set(phase*2,phase*3,.28);
    coreMaterial.emissiveIntensity=.30+control*.7;
    rings.visible=first>.03;
    rings.scale.setScalar(first*(.74+world*.18+control*.15));
    rings.rotation.set(phase*2,.4*Math.sin(phase*2),phase);
    globe.visible=world>.02;
    globe.scale.setScalar(.55+world*.56);
    gridMaterial.opacity=.42*world;
    network.visible=operational>.02;
    network.scale.setScalar(.58+operational*.55);
    network.rotation.y=-phase*2;
    streamLines.visible=control>.02;
    streamLines.scale.setScalar(.40+control*.60);
    streamLines.rotation.y=phase*3;
    uniforms.mixing.value.set(first,world,operational,control);
    uniforms.clock.value=t;
    renderer.render(scene,camera);
  }
  function dispose(){
    observer.disconnect();
    const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
    scene.traverse(object=>{
      if(object instanceof T.Mesh||object instanceof T.LineSegments||object instanceof T.Points){
        geometries.add(object.geometry);
        for(const material of [object.material].flat())materials.add(material);
        if(object instanceof T.InstancedMesh)object.dispose();
      }
    });
    geometries.forEach(geometry=>geometry.dispose());
    materials.forEach(material=>material.dispose());
    renderer.dispose();canvas.remove();
  }
  return {canvas,renderer,theme,render,dispose,lower(){if(!adaptive){adaptive=true;resize();}},quality:()=>adaptive?"adaptive":"standard"};
}

export default function AdminQuantumAnimation({dark}:{dark:boolean}){
  const host=useRef<HTMLDivElement>(null);
  const scene=useRef<ReturnType<typeof quantum>|undefined>(undefined);
  const elapsed=useRef(0);
  const pausedRef=useRef(false);
  const sync=useRef(()=>{});
  const darkRef=useRef(dark);
  const [paused,setPaused]=useState(false);
  const [mode,setMode]=useState("loading");
  const [chapter,setChapter]=useState(0);
  const [generation,restart]=useState(0);
  const [reduced,setReduced]=useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(()=>{
    const media=matchMedia("(prefers-reduced-motion: reduce)");
    const next=()=>setReduced(media.matches);
    media.addEventListener("change",next);
    return ()=>media.removeEventListener("change",next);
  },[]);
  useEffect(()=>{darkRef.current=dark;scene.current?.theme(dark);if(paused&&!document.hidden)scene.current?.render(elapsed.current);},[dark,paused]);
  useEffect(()=>{pausedRef.current=paused;sync.current();},[paused]);
  useEffect(()=>{
    const target=host.current;
    if(reduced||!target)return;
    const start=performance.now();
    let engine:ReturnType<typeof quantum>;
    try{engine=quantum(target,darkRef.current);engine.render(elapsed.current);}
    catch{setMode("unavailable");return;}
    scene.current=engine;
    target.dataset.initMs=(performance.now()-start).toFixed(0);
    setMode("ready");
    let last=0,id=0,active=false,lost=false,total=0,count=0,previousChapter=-1,frames=0;
    function stop(){cancelAnimationFrame(id);active=false;last=0;}
    function frame(now:number){
      const delta=last?now-last:0;last=now;
      elapsed.current=(elapsed.current+delta/1000)%30;
      const current=Math.floor(elapsed.current/6);
      if(current!==previousChapter){setChapter(current);previousChapter=current;}
      engine.render(elapsed.current);
      target!.dataset.elapsed=elapsed.current.toFixed(3);
      target!.dataset.frames=String(++frames);
      if(delta){total+=delta;count++;}
      if(total>1500){
        const fps=count*1000/total;
        if(fps<40)engine.lower();
        target!.dataset.fps=fps.toFixed(1);
        target!.dataset.quality=engine.quality();
        target!.dataset.calls=String(engine.renderer.info.render.calls);
        total=0;count=0;
      }
      id=requestAnimationFrame(frame);
    }
    function update(){
      if(document.hidden||pausedRef.current||lost){stop();return;}
      if(!active){active=true;id=requestAnimationFrame(frame);}
    }
    function onLoss(event:Event){event.preventDefault();lost=true;stop();setMode("recovering");}
    function onRestore(){restart(value=>value+1);}
    engine.canvas.addEventListener("webglcontextlost",onLoss);
    engine.canvas.addEventListener("webglcontextrestored",onRestore);
    document.addEventListener("visibilitychange",update);
    sync.current=update;update();
    return ()=>{
      stop();sync.current=()=>{};scene.current=undefined;
      document.removeEventListener("visibilitychange",update);
      engine.canvas.removeEventListener("webglcontextlost",onLoss);
      engine.canvas.removeEventListener("webglcontextrestored",onRestore);
      engine.dispose();
    };
  },[generation,reduced]);
  const ready=mode==="ready"&&!reduced;
  const [title,caption]=chapters[chapter];
  return <div className="quantum-scene" data-rendering={reduced?"reduced-motion":mode} data-chapter={ready?chapter+1:0}>
    <div className="quantum-stage" ref={host} aria-hidden="true" style={{visibility:ready?"visible":"hidden"}}/>
    {!ready&&<div className="quantum-fallback" aria-hidden="true"><span>Quantum Genesis</span><strong>OS</strong></div>}
    <div className="quantum-caption"><strong>{ready?title:"Executive administration"}</strong><span>{ready?caption:"Githanii Helping Hands Foundation"}</span></div>
    {ready&&<button type="button" className="quantum-control" onClick={()=>setPaused(value=>!value)}>
      {paused?<Play size={14} aria-hidden="true"/>:<Pause size={14} aria-hidden="true"/>}{paused?"Resume animation":"Pause animation"}
    </button>}
  </div>;
}
