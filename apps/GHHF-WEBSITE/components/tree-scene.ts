import * as T from 'three';
import {gsap} from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';

export function mountTree(host:HTMLElement,paused:()=>boolean){
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
 renderer.setClearColor(0x071c16,0);
 host.append(renderer.domElement);
 const scene=new T.Scene();
 const camera=new T.PerspectiveCamera(37,1,0.1,60);
 camera.position.set(0,2.3,12.8);camera.lookAt(0,2.4,0);
 const tree=new T.Group();
 scene.add(tree,new T.HemisphereLight(0x9be9c0,0x3a2720,2.2));
 const sun=new T.DirectionalLight(0xffdfa7,3);sun.position.set(-3,7,4);scene.add(sun);
 const wood=new T.MeshStandardMaterial({color:0x594736,roughness:.9});
 const gold=new T.MeshStandardMaterial({color:0xd6ae62,roughness:.9});
 const leafMat=[0x06634c,0x229567,0x50ac75,0x9dbc6a,0xd0b86b].map(color=>new T.MeshStandardMaterial({color,roughness:.95}));
 const twigGeometry=new T.CylinderGeometry(.53,1,1,7);
 const twigCount=122, woodBatch=new T.InstancedMesh(twigGeometry,wood,twigCount);
 const leafGeo=new T.IcosahedronGeometry(1,0);
 const leaves=leafMat.map(material=>new T.InstancedMesh(leafGeo,material,300));
 const counts=[0,0,0,0,0];let segments=0,seed=230390;
 const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
 const scratch=new T.Object3D(), up=new T.Vector3(0,1,0);
 function branch(start:T.Vector3,vector:T.Vector3,width:number,depth:number){
   const end=start.clone().add(vector);
   scratch.position.copy(start).addScaledVector(vector,.5);
   scratch.quaternion.setFromUnitVectors(up,vector.clone().normalize());
   scratch.scale.set(width,vector.length(),width);scratch.updateMatrix();
   woodBatch.setMatrixAt(segments++,scratch.matrix);
   if(!depth){
     for(let n=0;n<11;n++){
       const type=Math.floor(random()*leaves.length), radius=.10+random()*.23;
       scratch.position.copy(end).add(new T.Vector3(random()-.5,random()-.45,random()-.5).multiplyScalar(1.14));
       scratch.rotation.set(random()*Math.PI,random()*Math.PI,random()*Math.PI);
       scratch.scale.set(radius,radius*.38,radius*.85);scratch.updateMatrix();
       leaves[type].setMatrixAt(counts[type]++,scratch.matrix);
     }
     return;
   }
   for(let i=0;i<3;i++){
     const angle=i*(Math.PI*2/3)+random()*1.7;
     const spread=depth===4?.58:.34+random()*.39;
     const next=vector.clone().normalize().multiplyScalar(.46).add(new T.Vector3(Math.cos(angle)*spread,.25+random()*.35,Math.sin(angle)*spread)).normalize();
     branch(end,next.multiplyScalar(vector.length()*(.60+random()*.14)),width*.57,depth-1);
   }
 }
 branch(new T.Vector3(0,-.8,0),new T.Vector3(.13,2.55,0),.26,4);
 const root= new T.Mesh(new T.TorusGeometry(1.42,.015,8,80),gold);
 root.rotation.x=Math.PI/2;root.position.y=-.77;tree.add(root,woodBatch,...leaves);
 woodBatch.count=segments;leaves.forEach((item,index)=>{item.count=counts[index];});
 const dust=new T.BufferGeometry(), points=new Float32Array(120*3);
 for(let i=0;i<points.length;i+=3){points[i]=(random()-.5)*9;points[i+1]=random()*7-1;points[i+2]=(random()-.5)*5;}
 dust.setAttribute('position',new T.BufferAttribute(points,3));
 const dustMat=new T.PointsMaterial({color:0xf1d58d,size:.035,transparent:true,opacity:.62});
 const fireflies=new T.Points(dust,dustMat);scene.add(fireflies);
 let visible=true,frame=0,elapsed=0,previous=0,scroll=0;
 gsap.registerPlugin(ScrollTrigger);
 const story=ScrollTrigger.create({trigger:host.parentElement?.parentElement??host,start:'top top',end:'bottom top',onUpdate:self=>{scroll=self.progress;}});
 const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;});
 observer.observe(host);
 const resize=new ResizeObserver(()=>{
   const width=host.clientWidth,height=host.clientHeight;
   if(!width||!height)return;
   renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();
   renderer.render(scene,camera);
 });
 resize.observe(host);
 function step(time:number){
   frame=requestAnimationFrame(step);
   if(visible&&!document.hidden&&!paused()){
     elapsed+=Math.min(time-previous,35)/1000;
     tree.rotation.y=.20+Math.sin(elapsed*.33)*.30+scroll*.65;
     leaves.forEach((batch,index)=>{batch.rotation.z=Math.sin(elapsed*.85+index*.52)*.015;});
     fireflies.rotation.y=elapsed*.055;fireflies.position.y=Math.sin(elapsed*.6)*.19;
     renderer.render(scene,camera);
   }
   previous=time;
 }
 frame=requestAnimationFrame(step);
 return ()=>{cancelAnimationFrame(frame);resize.disconnect();observer.disconnect();story.kill();
   twigGeometry.dispose();root.geometry.dispose();leafGeo.dispose();dust.dispose();
   wood.dispose();gold.dispose();dustMat.dispose();leafMat.forEach(material=>material.dispose());
   woodBatch.dispose();leaves.forEach(item=>item.dispose());renderer.dispose();renderer.domElement.remove();};
}
