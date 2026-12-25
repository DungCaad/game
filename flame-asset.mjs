// The supplied flame GLB already contains the extracted, normalized frames.
export function createFlameFactory(T,asset) {
  const names=Array.from({length:64},(_,i)=>'Flame_'+String(i+1).padStart(2,'0'))
    .filter(name=>asset.scene.getObjectByName(name));
  function create(height) {
    const root=asset.scene.clone(true),frames=names.map(name=>root.getObjectByName(name));
    for(const frame of frames) {frame.scale.setScalar(1);frame.visible=false;}
    root.scale.setScalar(height);let last=-1;
    function update(time) {
      if(!frames.length) return;
      const index=((Math.floor(time*30)%frames.length)+frames.length)%frames.length;
      if(index===last) return;
      if(last>=0) frames[last].visible=false;
      frames[index].visible=true;last=index;
    }
    update(0);return {root,update};
  }
  return {create,frameCount:names.length};
}
