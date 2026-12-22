import {useState, type PointerEvent} from "react";
import "./AnimatedCommunityScene.css";

export function AnimatedCommunityScene() {
  const [paused,setPaused] = useState(false);
  function move(event:PointerEvent<HTMLDivElement>) {
    if (paused || event.pointerType === "touch" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--scene-x",((event.clientX-bounds.left)/bounds.width-.5)*24+"px");
    event.currentTarget.style.setProperty("--scene-y",((event.clientY-bounds.top)/bounds.height-.5)*16+"px");
  }

  return (
    <div className="community-scene" data-paused={paused} onPointerMove={move} onPointerLeave={(event)=>{
      event.currentTarget.style.removeProperty("--scene-x");
      event.currentTarget.style.removeProperty("--scene-y");
    }}>
      <button className="community-motion" type="button" aria-pressed={paused}
        onClick={()=>setPaused(value=>!value)}>{paused ? "Resume illustration" : "Pause illustration"}</button>
      {/* Sky layer */}
      <div className="sky">
        <div className="sun"></div>
        <div className="sun-rays"></div>
        <div className="cloud cloud-1"></div>
        <div className="cloud cloud-2"></div>
        <div className="cloud cloud-3"></div>
        <div className="cloud cloud-4"></div>
        {/* Birds */}
        <div className="birds">
          <div className="bird bird-1"></div>
          <div className="bird bird-2"></div>
          <div className="bird bird-3"></div>
          <div className="bird bird-4"></div>
          <div className="bird bird-5"></div>
        </div>
      </div>

      {/* Background hills */}
      <div className="hills">
        <div className="hill hill-far"></div>
        <div className="hill hill-near"></div>
      </div>

      {/* Trees */}
      <div className="trees">
        <div className="tree tree-1">
          <div className="trunk"></div>
          <div className="crown"></div>
          <div className="leaves">
            <div className="leaf leaf-1"></div>
            <div className="leaf leaf-2"></div>
            <div className="leaf leaf-3"></div>
            <div className="leaf leaf-4"></div>
            <div className="leaf leaf-5"></div>
            <div className="leaf leaf-6"></div>
          </div>
        </div>
        <div className="tree tree-2">
          <div className="trunk"></div>
          <div className="crown"></div>
          <div className="leaves">
            <div className="leaf leaf-1"></div>
            <div className="leaf leaf-2"></div>
            <div className="leaf leaf-3"></div>
            <div className="leaf leaf-4"></div>
            <div className="leaf leaf-5"></div>
          </div>
        </div>
        <div className="tree tree-3">
          <div className="trunk"></div>
          <div className="crown"></div>
          <div className="leaves">
            <div className="leaf leaf-1"></div>
            <div className="leaf leaf-2"></div>
            <div className="leaf leaf-3"></div>
            <div className="leaf leaf-4"></div>
          </div>
        </div>
      </div>

      {/* Ground */}
      <div className="ground">
        <div className="grass"></div>
        <div className="path"></div>
      </div>

      {/* Characters */}
      <div className="characters">
        {/* Adult walking */}
        <div className="character adult-1">
          <div className="head"></div>
          <div className="body"></div>
          <div className="arm arm-left"></div>
          <div className="arm arm-right"></div>
          <div className="leg leg-left"></div>
          <div className="leg leg-right"></div>
        </div>
        {/* Child with schoolbooks */}
        <div className="character child-1">
          <div className="head"></div>
          <div className="body"></div>
          <div className="arm arm-left"></div>
          <div className="arm arm-right"></div>
          <div className="leg leg-left"></div>
          <div className="leg leg-right"></div>
          <div className="books"></div>
        </div>
        {/* Another adult */}
        <div className="character adult-2">
          <div className="head"></div>
          <div className="body"></div>
          <div className="arm arm-left"></div>
          <div className="arm arm-right"></div>
          <div className="leg leg-left"></div>
          <div className="leg leg-right"></div>
        </div>
      </div>

      {/* Helping hands overlay */}
      <div className="helping-hands">
        <div className="hand hand-left"></div>
        <div className="hand hand-right"></div>
        <div className="heart"></div>
      </div>

      {/* Foreground plants */}
      <div className="foreground">
        <div className="plant plant-1"></div>
        <div className="plant plant-2"></div>
        <div className="plant plant-3"></div>
      </div>
    </div>
  );
}

export default AnimatedCommunityScene;
