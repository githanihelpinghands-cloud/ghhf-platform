import {useEffect,useRef,useState} from "react";
import {Pause,Play} from "lucide-react";
import * as T from "three";

const captions=[
  ["The origin of intelligence","Intelligence begins with purpose."],
  ["The connected network","Connected responsibility. Coordinated action."],
  ["Synaptic intelligence","Precision in every connection."],
  ["The cognitive core","Intelligence. Accountability. Trust."],
  ["Neural Genesis","Empowering the Foundation through intelligence."],
];
const turn=Math.PI*2;
const ease=(n:number)=>{const x=Math.max(0,Math.min(1,n));return x*x*(3-2*x);};
const vec=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);

function brainSurface(side:number,compact:boolean){
  const geometry=new T.SphereGeometry(1,compact?34:56,compact?22:40);
  const points=geometry.getAttribute("position");
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),y=points.getY(i),z=points.getZ(i);
    const fold=.075*Math.sin(13*z+3*Math.sin(7*y)+1.5*x)+.045*Math.cos(18*y+4*Math.sin(6*z));
    const width=(1+fold)*(.78+.12*z-.06*Math.abs(y));
    points.setXYZ(i,side*(.09+width*(x+1)*.55),y*(.83+fold)-.04,z*(1.35+fold));
  }
  geometry.computeVertexNormals();
  return geometry;
}
function createScene(host:HTMLElement,compact:boolean){
  const renderer=new T.WebGLRenderer({alpha:true,antialias:!compact,powerPreference:"low-power"});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.1,30);
  const sculpture=new T.Group();
  scene.add(sculpture);
  host.appendChild(renderer.domElement);
  const soft=new T.HemisphereLight(0xc6fff5,0x27566b,2.4);
  const gold=new T.DirectionalLight(0xffdba9,3.2);
  const cyan=new T.DirectionalLight(0x38bdf8,2.7);
  gold.position.set(2,3,4);cyan.position.set(-3,1,-2);scene.add(soft,gold,cyan);
  const tissue=new T.MeshPhysicalMaterial({color:0x25a78b,metalness:.23,roughness:.29,clearcoat:.94,
    transparent:true,opacity:.7,depthWrite:false,side:T.DoubleSide,emissive:0x0c443c,emissiveIntensity:.32});
  const brain=new T.Group();
  const right=brainSurface(1,compact),left=brainSurface(-1,compact);
  brain.add(new T.Mesh(right,tissue),new T.Mesh(left,tissue));
  const cerebellum=new T.Mesh(new T.SphereGeometry(.54,20,13),tissue);
  cerebellum.position.set(0,-.54,-.62);cerebellum.scale.set(1,.62,1);
  const stem=new T.Mesh(new T.CapsuleGeometry(.14,.44,5,12),tissue);
  stem.position.set(0,-.72,-.44);stem.rotation.x=-.24;
  brain.add(cerebellum,stem);sculpture.add(brain);
  let seed=5819;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const count=compact?21:48;
  const cells=Array.from({length:count},(_,i)=>{
    const a=i*2.399963,z=1-(i+.5)*2/count,r=Math.sqrt(1-z*z);
    const q=vec(Math.cos(a)*r,z,Math.sin(a)*r);
    return {field:q.clone().multiply(vec(2.32,1.27,1.80)),core:q.multiply(vec(.84,.70,1.20)).multiplyScalar(.75+random()*.23)};
  });
  const bodyGeo=new T.IcosahedronGeometry(1,1), impulseGeometry=new T.SphereGeometry(1,8,6);
  const membranes=new T.MeshStandardMaterial({color:0x84ffe6,roughness:.33,metalness:.36,emissive:0x14786e,emissiveIntensity:.5});
  const energy=new T.MeshBasicMaterial({color:0xefcb85});
  const bodies=new T.InstancedMesh(bodyGeo,membranes,count);
  const impulses=new T.InstancedMesh(impulseGeometry,energy,cells.length);
  bodies.frustumCulled=false;impulses.frustumCulled=false;
  sculpture.add(bodies,impulses);
  const branches=compact?3:5;
  const pointsPerCell=branches*4;
  const linePositions=new Float32Array(count*pointsPerCell*3);
  const lineGeo=new T.BufferGeometry();
  const lineBuffer=new T.BufferAttribute(linePositions,3);
  lineBuffer.setUsage(T.DynamicDrawUsage);lineGeo.setAttribute("position",lineBuffer);
  const lineMaterial=new T.LineBasicMaterial({color:0x72e8ef,transparent:true,opacity:.53});
  const neuralLines=new T.LineSegments(lineGeo,lineMaterial);neuralLines.frustumCulled=false;sculpture.add(neuralLines);
  const dust=Array.from({length:compact?130:620},()=>vec((random()-.5)*7,(random()-.5)*3.8,(random()-.5)*4.6));
  const dustGeo=new T.BufferGeometry().setFromPoints(dust);
  const dustMaterial=new T.PointsMaterial({color:0x9cebd6,size:.014,transparent:true,opacity:.6,depthWrite:false});
  const dustCloud=new T.Points(dustGeo,dustMaterial);sculpture.add(dustCloud);
  let adaptive=false;
  function resize(){
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);
    camera.aspect=w/h;
    camera.fov=camera.aspect<.78?44:36;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio,compact||adaptive?.78:1.35));
    renderer.setSize(w,h,false);
    dustGeo.setDrawRange(0,adaptive?Math.min(230,dust.length):dust.length);
  }
  const observer=new ResizeObserver(resize);observer.observe(host);resize();
  const dummy=new T.Object3D(),cell=vec(0,0,0),neighbor=vec(0,0,0),middle=vec(0,0,0),edge=vec(0,0,0);
  function theme(dark:boolean){soft.intensity=dark?1.2:2.3;cyan.intensity=dark?3.1:1.9;}
  function render(time:number){
    const t=time%30,phase=t*turn/30;
    const appear=compact?.97:ease((t-.2)/3.8)*(1-ease((t-26.3)/3.7));
    const link=compact?.85:ease((t-2.7)/7.2)*(1-ease((t-26)/4));
    const core=compact?.91:ease((t-16.5)/4.2)*(1-ease((t-24.0)/5.8));
    const pulse=compact?.55:ease((t-8)/4)*(1-ease((t-25)/5));
    const portrait=camera.aspect<.8;
    camera.position.set(2.1+.43*Math.sin(phase),.52+.34*Math.cos(phase),compact?4.8:7.2+(portrait?.25:0));
    camera.lookAt(0,0,0);
    sculpture.rotation.y=phase+(compact?.38:0);
    sculpture.rotation.x=.12*Math.sin(phase*2);
    brain.visible=core>.012;
    brain.scale.setScalar(.26+.75*core);
    tissue.opacity=core*.64;
    bodies.visible=appear>.002;impulses.visible=pulse>.002;
    neuralLines.visible=link>.002;
    lineMaterial.opacity=.18+.45*link;
    dustMaterial.opacity=.45+(.58*(1-appear));
    dustCloud.rotation.y=phase*2;
    let lineIndex=0;
    for(let i=0;i<cells.length;i++){
      const current=cells[i];
      cell.copy(current.field).lerp(current.core,core);
      const wobble=Math.sin(phase*3+i)*.025;
      cell.y+=wobble;
      dummy.position.copy(cell);dummy.scale.setScalar(appear*(.044+(i%6)*.007));
      dummy.updateMatrix();bodies.setMatrixAt(i,dummy.matrix);
      for(let j=0;j<branches;j++){
        const other=cells[(i+j*7+3)%count];
        neighbor.copy(other.field).lerp(other.core,core);
        middle.copy(cell).lerp(neighbor,.43);
        middle.y+=Math.cos(i+j)*(.22-core*.16);
        middle.x+=Math.sin(i*j+1)*.12;
        edge.copy(cell).lerp(neighbor,link);
        for(const point of [cell,middle,middle,edge]){
          linePositions[lineIndex++]=point.x;linePositions[lineIndex++]=point.y;linePositions[lineIndex++]=point.z;
        }
        if(j===0){
          const travel=(t*(.20+(i%4)*.04)+i*.227)%1;
          if(travel<.5)dummy.position.copy(cell).lerp(middle,travel*2);
          else dummy.position.copy(middle).lerp(edge,(travel-.5)*2);
          dummy.scale.setScalar((.012+Math.sin(travel*Math.PI)*.028)*pulse);
          dummy.updateMatrix();impulses.setMatrixAt(i,dummy.matrix);
        }
      }
    }
    bodies.instanceMatrix.needsUpdate=true;impulses.instanceMatrix.needsUpdate=true;lineBuffer.needsUpdate=true;
    renderer.render(scene,camera);
  }
  function dispose(){
    observer.disconnect();bodies.dispose();impulses.dispose();
    const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
    scene.traverse(object=>{
      if(object instanceof T.Mesh||object instanceof T.Points||object instanceof T.LineSegments){
        geometries.add(object.geometry);for(const material of [object.material].flat())materials.add(material);
      }
    });
    geometries.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());
    renderer.dispose();renderer.domElement.remove();
  }
  return {renderer,render,theme,dispose,lower(){if(!adaptive){adaptive=true;resize();}},quality:()=>adaptive||compact?"adaptive":"standard"};
}
export default function SubAdminNeuralAnimation({dark,compact=false}:{dark:boolean;compact?:boolean}){
  const host=useRef<HTMLDivElement>(null);
  const scene=useRef<ReturnType<typeof createScene>|null>(null);
  const elapsed=useRef(0),theme=useRef(dark),pausedRef=useRef(false),sync=useRef(()=>{});
  const [state,setState]=useState("initializing"),[chapter,setChapter]=useState(0);
  const [paused,setPaused]=useState(false),[revision,restart]=useState(0);
  const [reduced,setReduced]=useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(()=>{
    const preference=matchMedia("(prefers-reduced-motion: reduce)");
    const update=()=>setReduced(preference.matches);
    preference.addEventListener("change",update);
    return ()=>preference.removeEventListener("change",update);
  },[]);
  useEffect(()=>{theme.current=dark;scene.current?.theme(dark);if(paused&&!document.hidden)scene.current?.render(elapsed.current);},[dark,paused]);
  useEffect(()=>{pausedRef.current=paused;sync.current();},[paused]);
  useEffect(()=>{
    const target=host.current;if(!target||reduced)return;
    const started=performance.now();
    let engine:ReturnType<typeof createScene>;
    try{engine=createScene(target,compact);engine.theme(theme.current);engine.render(elapsed.current);}
    catch{setState("unavailable");return;}
    scene.current=engine;setState("ready");target.dataset.initMs=(performance.now()-started).toFixed(0);
    const canvas=engine.renderer.domElement;
    let running=false,last=0,id=0,frames=0,sum=0,samples=0,previous=-1,lost=false;
    function stop(){cancelAnimationFrame(id);running=false;last=0;}
    function draw(timestamp:number){
      const delta=last?timestamp-last:0;last=timestamp;
      elapsed.current=(elapsed.current+delta/1000)%30;
      const current=Math.floor(elapsed.current/6);
      if(current!==previous){previous=current;setChapter(current);}
      engine.render(elapsed.current);
      target!.dataset.elapsed=elapsed.current.toFixed(3);target!.dataset.frames=String(++frames);
      if(delta){sum+=delta;samples++;}
      if(sum>=1400){
        const fps=samples*1000/sum;if(fps<40)engine.lower();
        target!.dataset.fps=fps.toFixed(1);target!.dataset.quality=engine.quality();
        target!.dataset.calls=String(engine.renderer.info.render.calls);sum=0;samples=0;
      }
      id=requestAnimationFrame(draw);
    }
    function update(){if(document.hidden||pausedRef.current||lost){stop();return;}if(!running){running=true;id=requestAnimationFrame(draw);}}
    function onLoss(event:Event){event.preventDefault();lost=true;stop();setState("recovering");}
    function onRestore(){restart(value=>value+1);}
    document.addEventListener("visibilitychange",update);
    canvas.addEventListener("webglcontextlost",onLoss);canvas.addEventListener("webglcontextrestored",onRestore);
    sync.current=update;update();
    return ()=>{stop();sync.current=()=>{};scene.current=null;document.removeEventListener("visibilitychange",update);
      canvas.removeEventListener("webglcontextlost",onLoss);canvas.removeEventListener("webglcontextrestored",onRestore);engine.dispose();};
  },[compact,reduced,revision]);
  const ready=state==="ready"&&!reduced;
  return <div className="sa-neural" data-rendering={reduced?"reduced-motion":state} data-chapter={ready?chapter+1:0}>
    <div className="sa-neural-stage" ref={host} aria-hidden="true" style={{visibility:ready?"visible":"hidden"}}/>
    {!ready&&<div className="sa-neural-fallback"><strong>Neural Genesis</strong></div>}
    {!compact&&<div className="sa-caption"><strong>{ready?captions[chapter][0]:"Neural Genesis OS"}</strong><span>{captions[ready?chapter:0][1]}</span></div>}
    {ready&&<button className="sa-quiet sa-animation-control" type="button" onClick={()=>setPaused(!paused)}>
      {paused?<Play size={14}/>:<Pause size={14}/>} {paused?"Resume animation":"Pause animation"}</button>}
  </div>;
}
