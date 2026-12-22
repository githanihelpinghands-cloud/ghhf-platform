import {useEffect,useRef,useState} from "react";
import {Pause,Play} from "lucide-react";
import {createHumanityScene} from "./memberHumanityScene";

const chapters=[
  ["The beginning of hope","Every act of kindness begins with hope"],
  ["The heart of humanity","Compassion brings us together"],
  ["The seed of change","Small actions create great change"],
  ["Growing together","Together, we grow stronger"],
  ["A better tomorrow","Together, we build a better tomorrow"],
];

function StillArtwork(){
  return <div className="member-humanity-fallback" aria-hidden="true">
    <svg viewBox="0 0 320 245" fill="none">
      <ellipse cx="160" cy="217" rx="118" ry="15" stroke="#b48c46" strokeWidth="1.5"/>
      <circle cx="160" cy="107" r="95" stroke="#b48c46" opacity=".46"/>
      <path d="M159 211C158 182 163 149 161 118C159 89 150 66 142 44 M160 135C135 103 106 91 71 90 M159 155C184 112 209 94 254 82 M161 112C176 92 177 67 192 38 M160 203C142 203 129 208 117 219M161 205C180 199 197 207 208 216 M123 105C110 79 106 63 88 58 M198 111C218 113 231 122 244 139" stroke="#b48c46" strokeWidth="5" strokeLinecap="round"/>
      <g fill="currentColor">
        <path d="M145 54Q117 49 118 24Q144 28 145 54Z M162 88Q145 64 165 45Q175 67 162 88Z M187 56Q184 27 207 20Q210 46 187 56Z M199 98Q203 66 227 63Q225 85 199 98Z M237 88Q246 62 272 68Q264 90 237 88Z M224 121Q244 115 260 138Q237 145 224 121Z M98 93Q75 68 55 84Q72 105 98 93Z M103 73Q79 72 74 48Q97 47 103 73Z M127 110Q106 102 94 118Q111 131 127 110Z"/>
      </g>
    </svg>
  </div>;
}

export default function MemberLifeOfHumanityAnimation({dark}:{dark:boolean}){
  const [reduced,setReduced]=useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [paused,setPaused]=useState(false);
  const [status,setStatus]=useState("initializing");
  const [chapter,setChapter]=useState(0);
  const [revision,setRevision]=useState(0);
  const host=useRef<HTMLDivElement>(null);
  const engine=useRef<ReturnType<typeof createHumanityScene>|null>(null);
  const theme=useRef(dark);
  const playback=useRef({paused,time:0,frame:0});
  const draw=useRef<()=>void>(()=>{});

  useEffect(()=>{
    const query=matchMedia("(prefers-reduced-motion: reduce)");
    const changed=()=>setReduced(query.matches);
    query.addEventListener("change",changed);
    return ()=>query.removeEventListener("change",changed);
  },[]);
  useEffect(()=>{
    theme.current=dark;
    engine.current?.theme(dark);
    if(playback.current.paused&&!document.hidden)engine.current?.render(playback.current.time);
  },[dark]);
  useEffect(()=>{
    playback.current.paused=paused;
    draw.current();
  },[paused]);

  useEffect(()=>{
    const target=host.current;
    if(!target||reduced)return;
    const started=performance.now();
    let runtime:ReturnType<typeof createHumanityScene>;
    try{
      runtime=createHumanityScene(target);
      runtime.theme(theme.current);
      runtime.render(playback.current.time);
    }catch{
      setStatus("unavailable");
      return;
    }
    engine.current=runtime;
    target.dataset.initMs=String(Math.round(performance.now()-started));
    setStatus("ready");
    const canvas=runtime.renderer.domElement;
    const state=playback.current;
    let running=false,lost=false,previous=0,frameId=0,currentChapter=-1;
    let samples=0,sampleMs=0;
    function stop(){
      cancelAnimationFrame(frameId);
      running=false;
      previous=0;
    }
    function frame(now:number){
      const delta=previous?now-previous:0;
      previous=now;
      state.time=(state.time+delta/1000)%30;
      state.frame++;
      const next=Math.floor(state.time/6);
      if(next!==currentChapter){currentChapter=next;setChapter(next);}
      runtime.render(state.time);
      target!.dataset.elapsed=state.time.toFixed(3);
      target!.dataset.frames=String(state.frame);
      if(delta){samples++;sampleMs+=delta;}
      if(sampleMs>=1500){
        const fps=samples*1000/sampleMs;
        if(fps<42)runtime.reduceQuality();
        target!.dataset.fps=fps.toFixed(1);
        target!.dataset.quality=runtime.quality();
        target!.dataset.drawCalls=String(runtime.renderer.info.render.calls);
        target!.dataset.geometries=String(runtime.renderer.info.memory.geometries);
        target!.dataset.textures=String(runtime.renderer.info.memory.textures);
        samples=0;sampleMs=0;
      }
      frameId=requestAnimationFrame(frame);
    }
    function sync(){
      if(document.hidden||state.paused||lost){stop();return;}
      if(!running){running=true;frameId=requestAnimationFrame(frame);}
    }
    function onLoss(event:Event){event.preventDefault();lost=true;stop();setStatus("recovering");}
    function onRestore(){setRevision(value=>value+1);}
    draw.current=sync;
    canvas.addEventListener("webglcontextlost",onLoss);
    canvas.addEventListener("webglcontextrestored",onRestore);
    document.addEventListener("visibilitychange",sync);
    sync();
    return ()=>{
      stop();
      document.removeEventListener("visibilitychange",sync);
      canvas.removeEventListener("webglcontextlost",onLoss);
      canvas.removeEventListener("webglcontextrestored",onRestore);
      engine.current=null;
      draw.current=()=>{};
      runtime.dispose();
    };
  },[reduced,revision]);

  const playable=!reduced&&status==="ready";
  const [title,caption]=chapters[playable?chapter:0];
  return <div className="member-humanity" data-rendering={reduced?"reduced-motion":status} data-chapter={playable?chapter+1:0}>
    <div className="member-humanity-stage" ref={host} aria-hidden="true" style={{visibility:playable?"visible":"hidden"}}/>
    {!playable&&<StillArtwork/>}
    <div className="member-humanity-caption">
      <strong>{playable?title:"The Life of Humanity"}</strong>
      <span>{caption}</span>
    </div>
    {playable&&<button type="button" className="member-humanity-playback"
      onClick={()=>setPaused(value=>!value)}>
      {paused?<Play size={14} aria-hidden="true"/>:<Pause size={14} aria-hidden="true"/>}
      {paused?"Resume animation":"Pause animation"}
    </button>}
  </div>;
}
