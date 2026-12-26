import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
const smoothStep=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const isUpperArm=name=>/(?:UpperArm|LeftArm|RightArm)/i.test(name) && !/(?:Fore|Lower)/i.test(name);
const isForearm=name=>/(?:Forearm|ForeArm|LowerArm)/i.test(name);
// GLTFLoader can expose Mixamo names with or without the colon.
const cleanBone=name=>name.replace(/^mixamorig:?/i,'').replace(/^ValveBiped\.Bip01_/i,'').replace(/_\d+$/,'');
function findBone(root,...names) {
  const wanted=new Set(names.map(name=>name.toLowerCase()));let found=null;
  root.traverse(o=>{if(!found && o.isBone && wanted.has(cleanBone(o.name).toLowerCase())) found=o;});
  return found;
}
function rotateBoneToWorld(T,bone,world) {
  const parent=bone.parent.getWorldQuaternion(new T.Quaternion()).invert();
  bone.quaternion.copy(parent.multiply(world));bone.updateWorldMatrix(false,true);
}
function alignBone(T,bone,child,target) {
  const start=bone.getWorldPosition(new T.Vector3());
  const current=child.getWorldPosition(new T.Vector3()).sub(start).normalize();
  const desired=target.clone().sub(start).normalize();
  const turn=new T.Quaternion().setFromUnitVectors(current,desired);
  rotateBoneToWorld(T,bone,turn.multiply(bone.getWorldQuaternion(new T.Quaternion())));
}
function solveArm(T,arm,elbow,wrist,target,pole) {
  if(!arm || !elbow || !wrist) return;
  const shoulder=arm.getWorldPosition(new T.Vector3()),axis=target.clone().sub(shoulder),length=axis.length();
  if(length<.001) return;axis.normalize();
  const elbowPos=elbow.getWorldPosition(new T.Vector3()),handPos=wrist.getWorldPosition(new T.Vector3());
  const upper=shoulder.distanceTo(elbowPos),lower=elbowPos.distanceTo(handPos);
  const along=T.MathUtils.clamp((upper*upper-lower*lower+length*length)/(2*length),-upper,upper);
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  const elbowTarget=shoulder.clone().addScaledVector(axis,along)
    .addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-along*along)));
  alignBone(T,arm,elbow,elbowTarget);alignBone(T,elbow,wrist,target);
}
function poseFirearm(T,actor,member) {
  if(!actor.rightArm || !actor.rightFore || !actor.rightHand || !actor.weaponSocket) return;
  actor.root.updateMatrixWorld(true);
  const dir=new T.Vector3(Math.sin(member.yaw),0,Math.cos(member.yaw));
  const right=new T.Vector3(dir.z,0,-dir.x);
  const target=actor.rightArm.getWorldPosition(new T.Vector3()).addScaledVector(dir,.43).addScaledVector(right,-.025);
  target.y-=.09;
  solveArm(T,actor.rightArm,actor.rightFore,actor.rightHand,target,new T.Vector3(0,-1,0).addScaledVector(right,-.55));
  const x=new T.Vector3(0,1,0).cross(dir).normalize(),y=dir.clone().cross(x).normalize();
  const grip=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,dir));
  const socketLocal=actor.weaponSocket.quaternion.clone().invert();
  const handWorld=grip.multiply(socketLocal);
  rotateBoneToWorld(T,actor.rightHand,handWorld);
  if(member.weapon==='shotgun' && actor.leftArm && actor.leftFore && actor.leftHand) {
    actor.root.updateMatrixWorld(true);
    const support=actor.weaponSocket.localToWorld(new T.Vector3(0,-.025,.26));
    solveArm(T,actor.leftArm,actor.leftFore,actor.leftHand,support,
      new T.Vector3(0,-1,0).addScaledVector(right,.5));
  }
  for(const f of actor.fingers) f.bone.quaternion.copy(f.grip);
}

// Place small groups in open areas, keeping every character independent.
export function createGroupLayout(walls,wallCorrection) {
  let seed=13579;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const groups=[];
  for(const [cx,cz] of [[-38,-30],[42,-42],[-72,48],[68,67],[-64,-78],[18,78]]) {
    const members=[],count=4+Math.floor(random()*5);
    for(let i=0;i<count;i++) {
      for(let attempt=0;attempt<30;attempt++) {
        const a=i/count*Math.PI*2+random()*.3,r=2.2+random()*2;
        const p={x:cx+Math.cos(a)*r,z:cz+Math.sin(a)*r};
        if(walls.some(w=>!w.disabled && wallCorrection(p,w,.65)) ||
          members.some(m=>Math.hypot(m.x-p.x,m.z-p.z)<1.25)) continue;
        members.push({...p,yaw:random()*Math.PI*2,variant:Math.floor(random()*3)});break;
      }
    }
    if(members.length>=4) groups.push(members);
  }
  return groups;
}

function retargetLocomotionClip(T,clip,targetRoot,referenceRoot) {
  if(!clip || !referenceRoot) return null;
  const targetBones=new Map(),sourceBones=new Map();
  const clean=name=>name.replace(/^mixamorig:/i,'').replace(/^ValveBiped\.Bip01_/i,'').replace(/_\d+$/,'');
  // Support both the Mixamo rig used by rob.glb and the older ValveBiped rig.
  const aliases={Hips:['Pelvis'],LeftUpLeg:['L_Thigh'],LeftLeg:['L_Calf'],LeftFoot:['L_Foot'],
    RightUpLeg:['R_Thigh'],RightLeg:['R_Calf'],RightFoot:['R_Foot'],
    LeftArm:['L_UpperArm'],LeftForeArm:['L_Forearm'],RightArm:['R_UpperArm'],RightForeArm:['R_Forearm']};
  targetRoot.traverse(o=>{if(o.isBone) targetBones.set(clean(o.name),o);});
  referenceRoot.traverse(o=>{if(o.isBone) sourceBones.set(clean(o.name),o);});
  const tracks=[];
  for(const track of clip.tracks) {
    const dot=track.name.lastIndexOf('.');
    if(dot<0 || track.name.slice(dot+1)!=='quaternion') continue;
    const sourceName=track.name.slice(0,dot),sourceKey=clean(sourceName),sourceBone=sourceBones.get(sourceKey);
    const targetBone=(aliases[sourceKey]||[]).map(name=>targetBones.get(name)).find(Boolean)||targetBones.get(sourceKey);
    if(!sourceBone || !targetBone) continue;
    const sourceInverse=sourceBone.quaternion.clone().invert(),targetBase=targetBone.quaternion.clone();
    const values=new Float32Array(track.values.length);
    for(let i=0;i<track.values.length;i+=4) {
      const animated=new T.Quaternion().fromArray(track.values,i);
      targetBase.clone().multiply(sourceInverse.clone().multiply(animated)).toArray(values,i);
    }
    tracks.push(new T.QuaternionKeyframeTrack(`${targetBone.name}.quaternion`,track.times,values));
  }
  return tracks.length?new T.AnimationClip(`raider-${clip.name}`,clip.duration,tracks):null;
}

export function createGroupVisuals(T,scene,assets,referenceRoot=null,referenceClips=[],shotgunAsset=null,weaponPack=null) {
  const sources=[];
  for(const asset of assets) {
    const models=[];
    // Each character is one armature root. Other descendants also contain the
    // "male_XX_extended" prefix, but are just clothing/body parts; cloning one
    // of those nodes produces missing or incomplete raiders.
    asset.scene.traverse(o=>{if(o.name && /^male_\d+_extended_defaq_ARM_\d+$/i.test(o.name)) models.push(o);});
    sources.push(...(models.length?models:[asset.scene]));
  }
  const templates=sources.map(source=>{
    source.updateWorldMatrix(true,true);
    const model=cloneSkeleton(source);
    model.matrixAutoUpdate=false;model.matrix.copy(source.matrixWorld);model.matrix.decompose(model.position,model.quaternion,model.scale);model.matrixAutoUpdate=true;
    model.updateMatrixWorld(true);
    const arms=[];
    model.traverse(o=>{if(o.isBone && /upperarm/i.test(o.name)) arms.push(o);});
    for(const arm of arms) {
      const forearm=arm.children.find(o=>o.isBone && /forearm|lowerarm/i.test(o.name));
      if(!forearm || !arm.parent) continue;
      const current=forearm.getWorldPosition(new T.Vector3());
      arm.parent.worldToLocal(current).sub(arm.position).normalize();
      const inverse=arm.parent.getWorldQuaternion(new T.Quaternion()).invert();
      const down=new T.Vector3(0,-1,.12).applyQuaternion(inverse).normalize();
      arm.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(current,down));
      model.updateMatrixWorld(true);
    }
    const bounds=new T.Box3().setFromObject(model,true),size=bounds.getSize(new T.Vector3());
    const center=bounds.getCenter(new T.Vector3()),root=new T.Group(),scaled=new T.Group(),shift=new T.Group();
    scaled.scale.setScalar(1.8/Math.max(size.y,.001));shift.position.set(-center.x,-bounds.min.y,-center.z);
    shift.add(model);scaled.add(shift);root.add(scaled);
    root.traverse(o=>{if(o.isMesh) {o.castShadow=true;o.receiveShadow=true;}});
    return root;
  });
  const speechTexture=(()=>{
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=96;
    const ctx=canvas.getContext('2d');ctx.fillStyle='rgba(15,28,24,.88)';ctx.beginPath();ctx.roundRect(6,6,244,78,18);ctx.fill();
    ctx.fillStyle='#b8eb73';ctx.font='bold 42px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('Có người!',128,47);
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;return texture;
  })();
  const speechMaterial=new T.SpriteMaterial({map:speechTexture,transparent:true,depthWrite:false});
  const metal=new T.MeshStandardMaterial({color:0x252b2c,metalness:.62,roughness:.42});
  const wood=new T.MeshStandardMaterial({color:0x594333,roughness:.9});
  const blade=new T.MeshStandardMaterial({color:0x9ca4a0,metalness:.7,roughness:.32});
  function makeShotgun() {
    if(!shotgunAsset?.scene) return null;
    const source=shotgunAsset.scene;
    source.updateMatrixWorld(true);
    const bounds=new T.Box3().setFromObject(source,true),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
    if(size.z<.001) return null;
    const root=new T.Group(),copy=source.clone(true),shift=new T.Group(),scaled=new T.Group(),pivot=new T.Group();
    const anchor=new T.Vector3(center.x,bounds.min.y+size.y*.55,bounds.min.z+size.z*.27);
    shift.position.copy(anchor).multiplyScalar(-1);shift.add(copy);scaled.add(shift);pivot.add(scaled);
    scaled.scale.setScalar(1/size.z);pivot.position.z=.04;root.add(pivot);
    const flash=new T.Group();
    flash.position.set((center.x-anchor.x)/size.z,
      (bounds.min.y+size.y*.84-anchor.y)/size.z+.03,
      .04+(bounds.max.z-anchor.z)/size.z);
    flash.visible=false;
    const glow=new T.MeshBasicMaterial({color:0xffb638,toneMapped:false});
    const core=new T.Mesh(new T.OctahedronGeometry(.11),glow);core.scale.set(.75,.75,1.6);flash.add(core);
    const flame=new T.Mesh(new T.ConeGeometry(.07,.28,6),glow);flame.rotation.x=Math.PI/2;flame.position.z=.12;flash.add(flame);
    root.add(flash);root.userData.muzzleFlash=flash;
    root.traverse(o=>{if(o.isMesh)o.castShadow=true;});
    return root;
  }
  function makePackWeapon(name,length,{axis='longest',grip='center',firearm=false}={}) {
    const source=weaponPack?.scene.getObjectByName(name);
    if(!source) return null;
    weaponPack.scene.updateMatrixWorld(true);
    const copy=source.clone(true);copy.matrix.copy(source.matrixWorld);copy.matrixAutoUpdate=false;
    const holder=new T.Group();holder.add(copy);holder.updateMatrixWorld(true);
    const bounds=new T.Box3().setFromObject(holder,true),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
    const longest=Math.max(size.x,size.y,size.z);if(longest<.001)return null;
    const anchor=center.clone();
    if(grip==='axe') anchor.y=bounds.min.y+size.y*.18;
    const root=new T.Group(),shift=new T.Group(),scaled=new T.Group(),pivot=new T.Group();
    holder.remove(copy);shift.position.copy(anchor).multiplyScalar(-1);shift.add(copy);scaled.add(shift);
    scaled.scale.setScalar(length/longest);pivot.add(scaled);
    const axisVector=axis==='y'?new T.Vector3(0,1,0):axis==='x'?new T.Vector3(1,0,0):
      new T.Vector3(size.x>=size.y&&size.x>=size.z?1:0,size.y>size.x&&size.y>=size.z?1:0,size.z>size.x&&size.z>size.y?1:0);
    pivot.quaternion.setFromUnitVectors(axisVector,new T.Vector3(0,0,1));
    if(firearm) pivot.position.y=.085;
    root.add(pivot);
    if(firearm) {
      const flash=new T.Group();flash.position.set(0,.035,length+.005);flash.visible=false;
      const glow=new T.MeshBasicMaterial({color:0xffb638,toneMapped:false});
      const core=new T.Mesh(new T.OctahedronGeometry(.11),glow);core.scale.set(.75,.75,1.6);flash.add(core);
      const flame=new T.Mesh(new T.ConeGeometry(.07,.28,6),glow);flame.rotation.x=Math.PI/2;flame.position.z=.12;flash.add(flame);
      root.add(flash);root.userData.muzzleFlash=flash;
    }
    root.traverse(o=>{if(o.isMesh)o.castShadow=true;});
    return root;
  }
  function makeWeapon(kind) {
    if(kind==='shotgun') {
      const model=makeShotgun();
      if(model) return model;
    }
    const assetWeapon=kind==='pistol'||kind==='rifle'?makePackWeapon('Handgun',.25,{firearm:true})
      :kind==='axe'?makePackWeapon('Axe',.8,{axis:'y',grip:'axe'})
      :kind==='bat'?makePackWeapon('Bat',.62)
      :kind==='knife'?makePackWeapon('Craft Knife',.3):null;
    if(assetWeapon) return assetWeapon;
    const root=new T.Group();
    const part=(geometry,material,x,y,z)=>{const mesh=new T.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.castShadow=true;root.add(mesh);};
    const box=(material,x,y,z,sx,sy,sz)=>part(new T.BoxGeometry(sx,sy,sz),material,x,y,z);
    const cylinder=(material,x,y,z,r1,r2,len)=>{const m=new T.Mesh(new T.CylinderGeometry(r1,r2,len,8),material);m.position.set(x,y,z);m.rotation.x=Math.PI/2;m.castShadow=true;root.add(m);};
    if(kind==='pistol') {box(metal,0,.015,.10,.075,.085,.22);cylinder(metal,0,.035,.22,.018,.018,.13);box(wood,0,-.07,.045,.06,.12,.075);}
    if(kind==='rifle') {box(wood,0,0,-.12,.075,.09,.25);box(metal,0,.015,.09,.07,.085,.27);cylinder(metal,0,.03,.32,.014,.016,.34);box(metal,0,-.06,.09,.04,.1,.12);}
    if(kind==='shotgun') {box(wood,0,0,-.12,.08,.09,.28);box(metal,0,.012,.07,.07,.08,.27);cylinder(metal,0,.035,.31,.018,.022,.40);box(wood,0,-.065,.1,.07,.045,.2);}
    if(kind==='axe') {cylinder(wood,0,0,.27,.027,.032,.58);box(metal,.12,.005,.54,.25,.075,.14);part(new T.ConeGeometry(.09,.16,4),blade,.25,.005,.54);}
    if(kind==='bat') {cylinder(wood,0,0,.28,.045,.085,.62);cylinder(metal,0,0,-.06,.04,.04,.13);}
    if(kind==='knife') {box(wood,0,0,.01,.045,.05,.14);part(new T.ConeGeometry(.052,.24,4),blade,0,0,.19);}
    if(['pistol','rifle','shotgun'].includes(kind)) {
      const flash=new T.Group();flash.position.set(0,.03,kind==='pistol' ? .29 : .52);flash.visible=false;
      const glow=new T.MeshBasicMaterial({color:0xffb638,toneMapped:false});
      const core=new T.Mesh(new T.OctahedronGeometry(.11),glow);core.scale.set(.75,.75,1.6);flash.add(core);
      const flame=new T.Mesh(new T.ConeGeometry(.07,.28,6),glow);flame.rotation.x=Math.PI/2;flame.position.z=.12;flash.add(flame);
      root.add(flash);root.userData.muzzleFlash=flash;
    }
    root.position.set(0,0,0);
    root.scale.setScalar(kind==='pistol'||kind==='bat'||kind==='knife' ? .72 : kind==='axe' ? .95 : .9);
    return root;
  }
  let current=null,actors=[],rosterKey='';
  function update(game,delta,wallCorrection,dt=1/60) {
    const nextRoster=game.raiders.map(member=>member.id+':'+member.variant+':'+member.weapon).join('|');
    if(current!==game || nextRoster!==rosterKey) {
      for(const a of actors) scene.remove(a.root);
      current=game;rosterKey=nextRoster;actors=[];
      for(const member of game.raiders) {
        const root=cloneSkeleton(templates[member.variant%templates.length]),bones={};
        root.traverse(o=>{
          if(o.isBone && /(Pelvis|Spine|Thigh|Calf|Foot|UpperArm|Forearm|ForeArm|LeftArm|RightArm|LowerArm)/i.test(o.name)) bones[o.name]={bone:o,base:o.quaternion.clone()};
        });
        const rightArm=findBone(root,'RightArm','R_UpperArm'),rightFore=findBone(root,'RightForeArm','R_Forearm'),
          rightHand=findBone(root,'RightHand','R_Hand'),leftArm=findBone(root,'LeftArm','L_UpperArm'),
          leftFore=findBone(root,'LeftForeArm','L_Forearm'),leftHand=findBone(root,'LeftHand','L_Hand');
        const speech=new T.Sprite(speechMaterial);speech.scale.set(1.6,.6,1);speech.position.y=2.25;speech.visible=false;root.add(speech);
        root.updateMatrixWorld(true);
        let weaponSocket=null;
        if(rightHand) {
          const wrist=rightHand.getWorldPosition(new T.Vector3());
          const index=findBone(root,'RightHandIndex1'),middle=findBone(root,'RightHandMiddle1'),pinky=findBone(root,'RightHandPinky1');
          const palmZ=middle?middle.getWorldPosition(new T.Vector3()).sub(wrist).normalize():new T.Vector3(0,-1,0);
          const palmY=index&&pinky ? index.getWorldPosition(new T.Vector3()).sub(pinky.getWorldPosition(new T.Vector3())).normalize() : new T.Vector3(1,0,0);
          const palmX=new T.Vector3().crossVectors(palmY,palmZ).normalize();palmY.crossVectors(palmZ,palmX).normalize();
          const grip=wrist.clone().lerp(middle?middle.getWorldPosition(new T.Vector3()):wrist.clone().addScaledVector(palmZ,.1),.65)
            .addScaledVector(palmX,.012);
          const frame=new T.Matrix4().makeBasis(palmX,palmY,palmZ).setPosition(grip);
          const local=rightHand.matrixWorld.clone().invert().multiply(frame);
          weaponSocket=new T.Group();local.decompose(weaponSocket.position,weaponSocket.quaternion,weaponSocket.scale);rightHand.add(weaponSocket);
        }
        const weapon=makeWeapon(member.weapon);
        if(weaponSocket) weaponSocket.add(weapon);else root.add(weapon);
        const fingers=[];
        if(rightHand) rightHand.traverse(b=>{
          const match=cleanBone(b.name).match(/^RightHand(Thumb|Index|Middle|Ring|Pinky)([123])$/i);
          if(!match) return;
          const rest=b.quaternion.clone(),angle=(match[1].toLowerCase()==='thumb'?[.18,.25,.18]:[.42,.62,.4])[Number(match[2])-1];
          fingers.push({bone:b,grip:rest.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),angle))});
        });
        const mixer=new T.AnimationMixer(root),clips=referenceClips.map(clip=>retargetLocomotionClip(T,clip,root,referenceRoot)).filter(Boolean);
        const idleClip=clips.find(clip=>clip.name.toLowerCase().includes('idle'));
        const jogClip=clips.find(clip=>clip.name.toLowerCase().includes('jog'));
        // AnimationClip is only a definition; reset/fadeIn/play belong to the
        // mixer-owned AnimationAction created from that clip.
        const idle=idleClip?mixer.clipAction(idleClip):null;
        const jog=jogClip?mixer.clipAction(jogClip):null;
        root.rotation.y=member.yaw;scene.add(root);actors.push({root,member,bones,speech,weapon,weaponSocket,
          rightArm,rightFore,rightHand,leftArm,leftFore,leftHand,fingers,mixer,idle,jog,action:null,walkPhase:member.phase||0});
      }
    }
    const p=game.player;
    const membersById=new Map(game.raiders.map(member=>[member.id,member]));
    for(const a of actors) {
      const m=membersById.get(a.member.id);if(!m)continue;
      a.member=m;
      const dx=delta(m.x,p.x),dz=delta(m.z,p.z);
      const car=m.drivingCarId==null?null:game.cars.find(c=>c.id===m.drivingCarId);
      const boardingCar=m.boardingCarId==null?null:game.cars.find(c=>c.id===m.boardingCarId);
      // Hide raiders while seated in the car, matching the player's car view;
      // this prevents the driver mesh from clipping through the roof.
      a.root.visible=dx*dx+dz*dz<45*45 && !car;
      const deathAge=m.alive?0:Math.max(0,game.elapsed-(m.diedAt??game.elapsed));
      const fall=m.alive?0:smoothStep(deathAge/.55);
      const moving=m.alive && !car && m.speed>.2;
      if(moving) a.walkPhase+=dt*(5+Math.min(3,m.speed)*2.4);
      const bob=moving?Math.abs(Math.sin(a.walkPhase*2))*.055:0;
      const height=car?(car.raiderDriver===m.id ? 0.65 : 0):.22*fall+bob*(1-fall);
      const entering=boardingCar && m.boardingPhase==='enter' ? (m.boardingProgress||0) : 0;
      const x=car?car.x:boardingCar?m.x+delta(boardingCar.x,m.x)*entering*.24:p.x+dx;
      const z=car?car.z:boardingCar?m.z+delta(boardingCar.z,m.z)*entering*.24:p.z+dz;
      a.root.position.set(x,height,z);
      const dodgeLean=!car && !entering && m.dodgeUntil>game.elapsed
        ? -(m.dodgeX*Math.cos(m.yaw)-m.dodgeZ*Math.sin(m.yaw))*.24 : 0;
      a.root.rotation.set(car?0:fall*1.48,car?car.yaw:m.yaw,entering?-(m.boardingSide||1)*entering*.28:dodgeLean,'YXZ');
      a.speech.visible=m.alive && m.speechUntil>game.elapsed;
      if(a.weapon.userData.muzzleFlash) a.weapon.userData.muzzleFlash.visible=(m.muzzleFlashUntil||0)>game.elapsed;
      const next=m.alive?(moving?a.jog:a.idle):null;
      if(next!==a.action) {
        if(a.action) a.action.fadeOut(.12);
        a.action=next;
        if(next) next.reset().fadeIn(.12).play();
      }
      if(a.action) a.action.setEffectiveTimeScale(moving?T.MathUtils.clamp(m.speed/2.7,.7,1.55):1);
      a.mixer.update(dt);
      const firearm=m.weapon==='pistol' || m.weapon==='rifle' || m.weapon==='shotgun';
      // Prefer the retargeted player clip whenever it exists. The procedural
      // fallback below resets joint quaternions to their bind pose each frame;
      // applying it after the mixer would erase the actual walk cycle.
      if(!a.action) for(const [name,{bone,base}] of Object.entries(a.bones)) {
        const side=name.includes('L_')?0:Math.PI;
        if(/Pelvis/i.test(name)) {
          bone.quaternion.copy(base);
          if(moving) {bone.rotateY(Math.sin(a.walkPhase)*.1);bone.rotateZ(Math.sin(a.walkPhase*2)*.055);}
        } else if(/Spine/i.test(name)) {
          bone.quaternion.copy(base);
          if(moving) bone.rotateZ(-Math.sin(a.walkPhase*2)*.025);
        } else if(/Thigh/i.test(name)) {
          bone.quaternion.copy(base);
          if(moving) bone.rotateX(Math.sin(a.walkPhase+side)*.68);
        } else if(/Calf/i.test(name)) {
          bone.quaternion.copy(base);
          if(moving) bone.rotateX(Math.max(0,-Math.sin(a.walkPhase+side))*.82);
        } else if(/Foot/i.test(name)) {
          bone.quaternion.copy(base);
          if(moving) bone.rotateX(Math.max(0,Math.sin(a.walkPhase+side))*.22);
        } else if(isUpperArm(name) && m.attack && !firearm) {
          bone.quaternion.copy(base);
          if(m.weapon==='axe') {const swing=smoothStep(Math.min(1,m.attack.age/.28));bone.rotateX(-1.05+swing*.88);bone.rotateZ((name.includes('L_')?1:-1)*(.28+swing*.18));}
          else bone.rotateX(-.8+Math.sin(m.attack.age*12)*.25);
        } else if(isUpperArm(name) && moving && !firearm) {
          bone.quaternion.copy(base);bone.rotateX(-Math.sin(a.walkPhase+side)*.42);
        } else if(isUpperArm(name) && firearm) {
          bone.quaternion.copy(base);bone.rotateX(-.95);
        } else if(isUpperArm(name)) {
          bone.quaternion.copy(base);
        }
        if(isForearm(name)) {
          bone.quaternion.copy(base);
          if(m.attack) bone.rotateX(-.45);
          else if(moving) bone.rotateX(Math.sin(a.walkPhase+(name.includes('L_')?Math.PI:0))*.22);
          else if(firearm) bone.rotateX(-.35);
        }
      }
      if(firearm) poseFirearm(T,a,m);
    }
  }
  return {update};
}
