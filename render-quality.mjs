// Rendering only. Simulation and room updates retain their own timing.
const LEVELS=[
  {ratio:1.5,shadowSize:1024,shadowHz:30},
  {ratio:1.15,shadowSize:512,shadowHz:20},
  {ratio:.8,shadowSize:512,shadowHz:12}
];

export function createRenderQuality(renderer,light,{mobile=false,deviceRatio=1}={}) {
  let level=mobile?1:0,windowTime=0,frames=0,slow=0,fast=0,shadowTime=Infinity,cooldown=0;
  function apply() {
    const settings=LEVELS[level],ratio=Math.min(deviceRatio||1,settings.ratio);
    if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
    const shadow=light.shadow;
    if(shadow.mapSize.x!==settings.shadowSize) {
      shadow.map?.dispose();shadow.map=null;
      shadow.mapSize.set(settings.shadowSize,settings.shadowSize);
    }
    shadow.autoUpdate=false;shadow.needsUpdate=true;shadowTime=Infinity;
  }
  apply();
  return {
    update(seconds,playing) {
      if(!Number.isFinite(seconds)||seconds<=0)return;
      shadowTime+=Math.min(seconds,.1);
      if(shadowTime>=1/LEVELS[level].shadowHz) {
        light.shadow.needsUpdate=true;shadowTime=0;
      }
      // Ignore background tabs and loading pauses when measuring frame rate.
      if(!playing||seconds>.25||document.hidden) {windowTime=frames=slow=fast=0;return;}
      cooldown=Math.max(0,cooldown-seconds);windowTime+=seconds;frames++;
      if(windowTime<2)return;
      const fps=frames/windowTime;windowTime=frames=0;
      slow=fps<43?slow+1:0;fast=fps>56?fast+1:0;
      if(cooldown>0)return;
      if(slow>=2&&level<LEVELS.length-1) {level++;slow=fast=0;cooldown=8;apply();}
      else if(fast>=4&&level>0) {level--;slow=fast=0;cooldown=8;apply();}
    }
  };
}
