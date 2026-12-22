import { useEffect, useId, useState } from "react";
import community from "../../../MASTER23_R11_ASSETS/community-development.png";
import workplace from "../../../MASTER23_R11_ASSETS/employee-workplace.png";
import services from "../../../MASTER23_R11_ASSETS/foundation-services.png";
import "./PremiumFoundationAnimation.css";

type Motion = "reach" | "type" | "sway" | "drift" | "blink" | "lift" | "sunlight";
type Region = [label:string,x:number,y:number,rx:number,ry:number,motion:Motion,duration:number];

const scenes: { name:string; image:string; regions:Region[] }[] = [
  {name:"Community Development",image:community,regions:[
    ["Planting hand",880,776,75,45,"reach",2.5],
    ["Child planting",664,779,55,45,"reach",2],
    ["Sapling leaves",782,475,89,105,"sway",5],
    ["Canopy",385,72,240,105,"sway",5],
    ["Clouds",1410,79,264,65,"drift",10],
    ["Birds",880,99,90,48,"lift",5],
    ["Sunlight",356,156,132,100,"sunlight",10],
  ]},
  {name:"Employee Workplace",image:workplace,regions:[
    ["Typing fingers",1052,688,77,39,"type",1.25],
    ["Employee head",995,364,79,87,"sway",5],
    ["Blink",994,369,22,12,"blink",5],
    ["Coffee steam",701,642,29,56,"lift",2.5],
    ["Documents",1190,477,85,48,"lift",5],
    ["Indoor foliage",1330,199,87,176,"sway",5],
    ["Window light",1544,291,127,260,"sunlight",10],
  ]},
  {name:"Foundation Services",image:services,regions:[
    ["Tablet gesture",614,579,76,36,"reach",2.5],
    ["Listening expression",517,351,24,14,"blink",5],
    ["Family response",1087,548,45,61,"sway",5],
    ["Moving foliage",781,69,258,119,"sway",5],
    ["Birds",1257,133,88,44,"lift",5],
    ["Sunlight",510,119,181,119,"sunlight",10],
  ]},
];

export default function PremiumFoundationAnimation({compact=false}:{compact?:boolean}) {
  const id=useId();
  const [paused,setPaused]=useState(false);
  const [hidden,setHidden]=useState(document.hidden);
  const [ready,setReady]=useState(0);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const update=()=>setHidden(document.hidden);
    document.addEventListener("visibilitychange",update);
    return ()=>document.removeEventListener("visibilitychange",update);
  },[]);
  const loaded=ready===scenes.length&&!failed;
  return <figure className={`employee-cinema${compact ? " employee-cinema-compact" : ""}`}
    data-playing={loaded&&!paused&&!hidden} data-ready={loaded} aria-label="Foundation employee stories">
    {scenes.map((scene,index)=><div className="employee-cinema-scene" key={scene.name}
      data-scene={scene.name} style={{animationDelay:`${index*10-30}s`}}>
      <img src={scene.image} alt={index===0?"Foundation staff planting a tree with children":""}
        decoding="async" width={1672} height={941} onLoad={()=>setReady(value=>value+1)} onError={()=>setFailed(true)}/>
      {loaded&&<svg viewBox="0 0 1672 941" aria-hidden="true">
        <defs>
          <radialGradient id={`${id}-feather-${index}`}>
            <stop offset=".42" stopColor="white"/>
            <stop offset="1" stopColor="white" stopOpacity="0"/>
          </radialGradient>
          {scene.regions.map(([label,x,y,rx,ry],i)=><mask key={label} id={`${id}-${index}-${i}`}
            maskUnits="userSpaceOnUse" x={x-rx} y={y-ry} width={2*rx} height={2*ry}>
            <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={`url(#${id}-feather-${index})`}/>
          </mask>)}
        </defs>
        {scene.regions.map(([label,x,y,,,motion,duration],i)=><g key={label} mask={`url(#${id}-${index}-${i})`}>
          <image href={scene.image} width="1672" height="941" className={`employee-cinema-motion motion-${motion}`}
            data-motion={label} style={{transformOrigin:`${x}px ${y}px`,animationDuration:`${duration}s`,animationDelay:`${-i*.19}s`}}/>
        </g>)}
      </svg>}
    </div>)}
    {loaded&&<button type="button" className="employee-cinema-toggle" onClick={()=>setPaused(value=>!value)}
      aria-pressed={paused} aria-label={paused?"Resume illustration":"Pause illustration"}>{paused?"Resume":"Pause"}</button>}
  </figure>;
}
