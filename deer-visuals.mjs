export const DEER_HEIGHT=2.1;
// Relax the legs and extend the neck as the animal settles on its side.
export function deathPoseTarget(T,geometry) {
  const p=geometry.attributes.position,data=new Float32Array(p.count*3);
  const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const leg=smooth(-.45,-2.7,y),head=smooth(.8,2.7,x)*smooth(.5,1.6,y);
    const dx=-leg*1.05+head*.45,dy=leg*.75-head*.55;
    const dz=(.48-z)*leg*.65+head*.5;
    data[i*3]=geometry.morphTargetsRelative?dx:x+dx;
    data[i*3+1]=geometry.morphTargetsRelative?dy:y+dy;
    data[i*3+2]=geometry.morphTargetsRelative?dz:z+dz;
  }
  return new T.BufferAttribute(data,3);
}
function addClosedEyes(T,mesh) {
  const p=mesh.geometry.attributes.position,eyes=new T.Group();eyes.name='closedEyes';eyes.visible=false;
  const lid=new T.MeshStandardMaterial({color:0x70513a,roughness:1,side:T.DoubleSide});
  const crease=new T.MeshStandardMaterial({color:0x241a15,roughness:1});
  for(const side of [-1,1]) {
    // Locate the outer cheek surface on each side of the head.
    let best=Infinity,z=side*.55;
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),y=p.getY(i),pz=p.getZ(i);
      if(pz*side<0) continue;
      const score=(x-2.55)**2+(y-3.05)**2;
      if(score<best) {best=score;z=pz;}
    }
    const patch=new T.Mesh(new T.SphereGeometry(1,12,8),lid);
    patch.position.set(2.55,3.05,z+side*.018);patch.scale.set(.19,.095,.045);eyes.add(patch);
    const points=[[-.15,.015],[0,-.035],[.15,.015]].map(([x,y])=>
      new T.Vector3(2.55+x,3.05+y,z+side*.062));
    eyes.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),8,.018,5,false),crease));
  }
  mesh.add(eyes);
}
// Build two repeating leg cycles on the supplied mesh.
function gaitTargets(T,geometry) {
  const p=geometry.attributes.position,targets=[],steps=8;
  const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
  for(const running of [false,true]) for(let frame=0;frame<steps;frame++) {
    const data=new Float32Array(p.count*3),phase=frame/steps*Math.PI*2;
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const lower=1-smooth(-1.8,-.35,y),side=smooth(-.3,.3,z),front=smooth(-2,-1,x);
      let dx=0,dy=0;
      for(const isFront of [false,true]) for(const isLeft of [false,true]) {
        const weight=lower*(isFront?front:1-front)*(isLeft?side:1-side);
        if(weight<.0001) continue;
        // Walking has four staggered steps. Running pairs the front and rear legs.
        const offset=running ? (isFront?0:Math.PI*.92)+(isLeft?0:.20)
          : isFront ? (isLeft?0:Math.PI) : (isLeft?Math.PI*1.5:Math.PI*.5);
        const wave=Math.sin(phase+offset),angle=wave*(running?.72:.34);
        const pivotX=isFront?.45:-3.55,pivotY=-.45;
        const lx=x-pivotX,ly=y-pivotY,c=Math.cos(angle),s=Math.sin(angle);
        dx+=weight*(lx*c-ly*s-lx);
        dy+=weight*(lx*s+ly*c-ly+Math.max(0,wave)*(running?.20:.10)*smooth(-1,-2.5,y));
      }
      data[i*3]=geometry.morphTargetsRelative?dx:x+dx;
      data[i*3+1]=geometry.morphTargetsRelative?dy:y+dy;
      data[i*3+2]=geometry.morphTargetsRelative?0:z;
    }
    targets.push(new T.BufferAttribute(data,3));
  }
  return targets;
}
// Reduce the supplied morph animation to a shared set of poses for all deer.
export function prepareDeerAsset(T,asset,poseCount=20) {
  const model=asset.scene.clone(true);
  let originalCount=0,reducedCount=0;
  model.traverse(mesh=>{
    if(!mesh.isMesh) return;
    const source=mesh.geometry,targets=source.morphAttributes.position;
    mesh.castShadow=true;mesh.receiveShadow=true;
    if(!targets?.length) return;
    originalCount=targets.length;reducedCount=Math.min(poseCount,originalCount);
    const geometry=new T.BufferGeometry();
    for(const [name,attribute] of Object.entries(source.attributes)) geometry.setAttribute(name,attribute);
    if(source.index) geometry.setIndex(source.index);
    for(const group of source.groups) geometry.addGroup(group.start,group.count,group.materialIndex);
    geometry.morphTargetsRelative=source.morphTargetsRelative;
    const indices=Array.from({length:reducedCount},(_,i)=>Math.round(i*(originalCount-1)/(reducedCount-1)));
    for(const [name,attributes] of Object.entries(source.morphAttributes))
      geometry.morphAttributes[name]=indices.map(i=>attributes[i]);
    geometry.morphAttributes.position.push(...gaitTargets(T,geometry),deathPoseTarget(T,geometry));
    // The supplied model has position-only morphs.
    geometry.computeBoundingBox();geometry.computeBoundingSphere();
    mesh.geometry=geometry;mesh.updateMorphTargets();
    addClosedEyes(T,mesh);
    mesh.userData.deerPoseIndices=indices;
  });
  const indices=model.getObjectByName('mesh_0')?.userData.deerPoseIndices ||
    Array.from({length:reducedCount},(_,i)=>Math.round(i*(originalCount-1)/(reducedCount-1)));
  const clips=asset.animations.map(clip=>{
    const tracks=clip.tracks.map(track=>{
      if(!track.name.endsWith('.morphTargetInfluences') || !originalCount) return track.clone();
      const frames=track.times.length,total=reducedCount+17,values=new Float32Array(frames*total);
      for(let f=0;f<frames;f++) for(let j=0;j<originalCount;j++) {
        const weight=track.values[f*originalCount+j];
        if(!weight) continue;
        let lo=0;
        while(lo<reducedCount-2 && indices[lo+1]<j) lo++;
        const hi=lo+1,t=(j-indices[lo])/(indices[hi]-indices[lo]||1);
        values[f*total+lo]+=weight*(1-t);values[f*total+hi]+=weight*t;
      }
      return new T.NumberKeyframeTrack(track.name,track.times,values);
    });
    return new T.AnimationClip(clip.name,clip.duration,tracks);
  });
  if(reducedCount) {
    const trackName=asset.animations[0].tracks.find(t=>t.name.endsWith('.morphTargetInfluences')).name;
    for(const [name,start,duration] of [['walk',reducedCount,1.15],['run',reducedCount+8,.62]]) {
      const total=reducedCount+17,times=[],values=new Float32Array(9*total);
      for(let i=0;i<=8;i++) {times.push(duration*i/8);values[i*total+start+i%8]=1;}
      clips.push(new T.AnimationClip(name,duration,[new T.NumberKeyframeTrack(trackName,times,values)]));
    }
  }
  model.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(model,true),center=bounds.getCenter(new T.Vector3());
  const size=bounds.getSize(new T.Vector3());
  const template=new T.Group(),orientation=new T.Group(),scaled=new T.Group(),shift=new T.Group();
  orientation.rotation.y=-Math.PI/2;
  scaled.scale.setScalar(DEER_HEIGHT/Math.max(size.y,.001));
  shift.position.set(-center.x,-bounds.min.y,-center.z);
  template.add(orientation);orientation.add(scaled);scaled.add(shift);shift.add(model);
  template.updateMatrixWorld(true);
  let bodyMesh;model.traverse(o=>{if(o.morphTargetInfluences) bodyMesh=o;});
  const pivot=bodyMesh ? new T.Vector3(-1.8,1.25,0).applyMatrix4(bodyMesh.matrixWorld) : new T.Vector3(0,1,0);
  let groundHeight=.34,poolCenter=new T.Vector3(pivot.x,0,pivot.z);
  if(bodyMesh) {
    const weights=bodyMesh.morphTargetInfluences.slice();
    bodyMesh.morphTargetInfluences.fill(0);bodyMesh.morphTargetInfluences[weights.length-1]=1;
    template.rotation.z=Math.PI/2;template.updateMatrixWorld(true);
    const restingBounds=new T.Box3().setFromObject(template,true);
    groundHeight=-restingBounds.min.y+.025;
    restingBounds.getCenter(poolCenter);
    // Include the same horizontal pivot compensation used for the falling body.
    poolCenter.x+=pivot.x+pivot.y;poolCenter.y=0;
    template.rotation.z=0;bodyMesh.morphTargetInfluences.splice(0,weights.length,...weights);
    template.updateMatrixWorld(true);
  }
  return {template,clips,pivot,groundHeight,poolCenter};
}

function makePoolTexture(T) {
  const size=128,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const u=(x+.5)/size*2-1,v=(y+.5)/size*2-1,a=Math.atan2(v,u);
    const edge=.82+.07*Math.sin(a*5+.7)+.045*Math.cos(a*9)+.025*Math.sin(a*17);
    const r=Math.hypot(u,v),fade=Math.max(0,Math.min(1,(edge-r)/.10));
    const i=(y*size+x)*4;data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.round(255*fade*fade*(3-2*fade));
  }
  const texture=new T.DataTexture(data,size,size,T.RGBAFormat);texture.needsUpdate=true;
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearFilter;return texture;
}

export function createDeerVisuals(T,scene,asset) {
  const {template,clips,pivot,groundHeight,poolCenter}=prepareDeerAsset(T,asset);
  const poolGeometry=new T.PlaneGeometry(2,2);poolGeometry.rotateX(-Math.PI/2);
  const poolMaterial=new T.MeshBasicMaterial({map:makePoolTexture(T),color:0x500d16,transparent:true,opacity:.8,
    depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2});
  let current=null,visuals=[];
  function update(game,delta,dt=0) {
    if(current!==game) {
      for(const v of visuals) {scene.remove(v.root,v.pool);v.mixer.stopAllAction();}
      current=game;visuals=game.deer.map(d=>{
        const root=template.clone(true),mixer=new T.AnimationMixer(root);
        if(clips[0]) {
          mixer.clipAction(clips[0]).play();
          mixer.setTime((d.id*.731)%clips[0].duration);
        }
        const actions=clips.map(clip=>mixer.clipAction(clip).play());
        const pool=new T.Mesh(poolGeometry,poolMaterial);pool.visible=false;
        scene.add(root,pool);
        return {root,mixer,actions,pool,dead:false};
      });
    }
    const p=game.player;
    game.deer.forEach((d,i)=>{
      const visual=visuals[i],{root,mixer,actions,pool}=visual,dx=delta(d.x,p.x),dz=delta(d.z,p.z);
      root.visible=dx*dx+dz*dz<65*65 && (d.hp>0 || game.elapsed-d.diedAt<180);
      pool.visible=root.visible && d.hp<=0;
      if(!root.visible) return;
      if(d.hp<=0) {
        const fall=Math.max(0,Math.min(1,(game.elapsed-d.diedAt)/.75)),scale=d.scale||1;
        if(!visual.dead) {mixer.stopAllAction();visual.dead=true;}
        root.scale.setScalar(scale);
        const ease=fall*fall*(3-2*fall),angle=ease*Math.PI/2,c=Math.cos(angle),s=Math.sin(angle);
        const offsetX=(pivot.x*(1-c)+pivot.y*s)*scale;
        const offsetY=(pivot.y-(s*pivot.x+c*pivot.y)+(groundHeight-(pivot.y-pivot.x))*ease)*scale;
        root.position.set(p.x+dx+Math.cos(d.yaw)*offsetX,offsetY,p.z+dz-Math.sin(d.yaw)*offsetX);
        root.rotation.set(0,d.yaw,angle,'YXZ');
        root.traverse(o=>{
          if(o.morphTargetInfluences) {
            o.morphTargetInfluences.fill(0);
            o.morphTargetInfluences[o.morphTargetInfluences.length-1]=fall*fall*(3-2*fall);
          }
          if(o.name==='closedEyes') o.visible=fall>.65;
        });
        const spread=.1+.9*ease,cYaw=Math.cos(d.yaw),sYaw=Math.sin(d.yaw);
        pool.position.set(p.x+dx+(cYaw*poolCenter.x+sYaw*poolCenter.z)*scale,.025,
          p.z+dz+(-sYaw*poolCenter.x+cYaw*poolCenter.z)*scale);pool.rotation.y=d.yaw;
        pool.scale.set(.58*scale*spread,1,1.18*scale*spread);
        return;
      }
      const run=Math.max(0,Math.min(1,(d.speed-1.5)/3.5)),idle=Math.max(0,1-d.speed/.7);
      root.scale.setScalar(d.scale||1);
      root.position.set(p.x+dx,d.y+Math.abs(Math.sin(d.phase))*(.015+run*.065),p.z+dz);
      root.rotation.set(Math.sin(d.phase)*Math.min(1,d.speed/5.5)*.035,d.yaw,0,'YXZ');
      if(actions.length>=3) {
        actions[0].setEffectiveWeight(idle);
        actions[1].setEffectiveWeight((1-idle)*(1-run));
        actions[2].setEffectiveWeight((1-idle)*run);
        actions[1].setEffectiveTimeScale(Math.max(.4,d.speed/1.15));
        actions[2].setEffectiveTimeScale(Math.max(.5,d.speed/5.5));
      }
      mixer.update(dt);
    });
  }
  return {update};
}
