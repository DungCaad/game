import * as THREE from 'three';
import {createChainsaw} from './chainsaw.mjs';

export const ITEMS=['hands','gun','pickaxe','shovel','light','chainsaw','shotgun','axe','ak','sniper'];
export function createEquipment(hero, pack, shotgunAsset,flameFactory,weaponAssets={}) {
  const hand=hero.getObjectByName('mixamorigRightHand_048');
  if(!hand) return {select(){},setStowed(){},setConsumable(){},setWeaponAsset(){},poseGrip(){},restorePose(){},poseAim(){},poseCarry(){},poseBag(){},poseDig(){},poseSaw(){},poseShotgun(){},poseReload(){},poseStrike(){},poseLoot(){},poseRepair(){},poseHeal(){},poseConsume(){},getMuzzle(){return null;}};
  const upper=hero.getObjectByName('mixamorigRightArm_046');
  const fore=hero.getObjectByName('mixamorigRightForeArm_047');
  const leftUpper=hero.getObjectByName('mixamorigLeftArm_022');
  const leftFore=hero.getObjectByName('mixamorigLeftForeArm_023');
  const leftHand=hero.getObjectByName('mixamorigLeftHand_024');
  const chest=hero.getObjectByName('mixamorigSpine2_04');
  const legs=['Left','Right'].map((side,i)=>({
    hip:hero.getObjectByName('mixamorig'+side+'UpLeg_'+(i?'076':'071')),
    knee:hero.getObjectByName('mixamorig'+side+'Leg_'+(i?'077':'072')),
    foot:hero.getObjectByName('mixamorig'+side+'Foot_'+(i?'078':'073'))}));
  hero.updateMatrixWorld(true);
  const position=name=>hero.getObjectByName(name)?.getWorldPosition(new THREE.Vector3());
  const wrist=hand.getWorldPosition(new THREE.Vector3());
  const index=position('mixamorigRightHandIndex1_053');
  const middle=position('mixamorigRightHandMiddle1_057');
  const pinky=position('mixamorigRightHandPinky1_065');
  const socket=new THREE.Group();
  // Build the grip frame from the palm joints in the bind pose. It then follows
  // the hand through every animation frame.
  const z=(middle||wrist.clone().add(new THREE.Vector3(0,-.1,0))).clone().sub(wrist).normalize();
  const y=index&&pinky ? index.clone().sub(pinky).normalize() : new THREE.Vector3(1,0,0);
  const x=new THREE.Vector3().crossVectors(y,z).normalize();
  y.crossVectors(z,x).normalize();
  const grip=wrist.clone().lerp(middle||wrist.clone().addScaledVector(z,.1),.65)
    .addScaledVector(x,.012);
  const frame=new THREE.Matrix4().makeBasis(x,y,z).setPosition(grip);
  const local=hand.matrixWorld.clone().invert().multiply(frame);
  local.decompose(socket.position,socket.quaternion,socket.scale);
  hand.add(socket);
  pack.scene.updateMatrixWorld(true);
  const models=new Map(),muzzles=new Map();
  let selectedKey='hands',stowed=false,light=null;
  let muzzle,shotgunMuzzle;
  function model(key,name,length,axis) {
    const source=pack.scene.getObjectByName(name);
    if(!source) return;
    const copy=source.clone(true);
    copy.matrix.copy(source.matrixWorld);copy.matrixAutoUpdate=false;
    const holder=new THREE.Group();holder.add(copy);holder.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(holder,true);
    const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
    const shift=new THREE.Group();
    const anchor=center.clone();
    if(key==='pickaxe' || key==='shovel' || key==='axe') {
      // Both meshes have their handles along Y, with the working end at +Y.
      anchor.y=box.min.y+size.y*.18;
      if(key==='axe') {
        const handle=source.getObjectByName('Axe_Axe_0');
        if(handle) {
          const gripCenter=new THREE.Box3().setFromObject(handle,true).getCenter(new THREE.Vector3());
          anchor.x=gripCenter.x;anchor.z=gripCenter.z;
        }
      }
    }
    shift.position.copy(anchor).multiplyScalar(-1);
    holder.remove(copy);shift.add(copy);
    if(key==='gun') {
      // Place the visual effect at the forward tip of the supplied mesh.
      const tip=new THREE.Vector3();let count=0;
      source.traverse(o=>{
        if(!o.isMesh) return;
        const points=o.geometry.attributes.position;
        for(let i=0;i<points.count;i++) {
          const p=new THREE.Vector3().fromBufferAttribute(points,i).applyMatrix4(o.matrixWorld);
          if(p.x>=box.max.x-size.x*.035) {tip.add(p);count++;}
        }
      });
      if(count) tip.divideScalar(count); else tip.set(box.max.x,center.y,center.z);
      muzzle=new THREE.Object3D();muzzle.position.copy(tip);shift.add(muzzle);
    }
    const scaled=new THREE.Group();scaled.add(shift);
    scaled.scale.setScalar(length/Math.max(size.x,size.y,size.z));
    const pivot=new THREE.Group();pivot.add(scaled);
    const longest=size.x>size.y && size.x>size.z?'x':size.y>size.z?'y':'z';
    const from=new THREE.Vector3(longest==='x'?1:0,longest==='y'?1:0,longest==='z'?1:0);
    const to=axis==='z'?new THREE.Vector3(0,0,1):new THREE.Vector3(0,1,0);
    const tool=key==='pickaxe' || key==='shovel' || key==='axe';
    if(!tool) pivot.quaternion.setFromUnitVectors(from,to);
    pivot.position.set(0,tool || key==='gun' ? 0 : .22,key==='gun' ? .085 : tool ? 0 : .02);
    pivot.traverse(o=>{if(o.isMesh) o.castShadow=true;});
    socket.add(pivot);models.set(key,pivot);
  }
  model('gun','Handgun',.25,'z');
  if(muzzle)muzzles.set('gun',muzzle);
  model('pickaxe','pickaxee',1.05,'y');
  model('shovel','Shovel',1.05,'y');
  model('axe','Axe',.8,'y');
  if(shotgunAsset) {
    shotgunAsset.scene.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(shotgunAsset.scene,true);
    const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
    const copy=shotgunAsset.scene.clone(true),shift=new THREE.Group(),scaled=new THREE.Group(),pivot=new THREE.Group();
    const anchor=new THREE.Vector3(center.x,bounds.min.y+size.y*.55,bounds.min.z+size.z*.27);
    shift.position.copy(anchor).multiplyScalar(-1);shift.add(copy);scaled.add(shift);pivot.add(scaled);
    scaled.scale.setScalar(1.0/size.z);
    shotgunMuzzle=new THREE.Object3D();
    shotgunMuzzle.position.set(center.x,bounds.min.y+size.y*.84,bounds.max.z);
    shift.add(shotgunMuzzle);pivot.position.z=.04;
    pivot.traverse(o=>{if(o.isMesh) o.castShadow=true;});
    socket.add(pivot);models.set('shotgun',pivot);muzzles.set('shotgun',shotgunMuzzle);
  }
  function setWeaponAsset(key,asset) {
    if(!asset?.scene || models.has(key) || !['ak','sniper'].includes(key)) return;
    const source=asset.scene;source.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(source,true),size=bounds.getSize(new THREE.Vector3());
    const axisName=key==='ak'?'x':'z',axisLength=size[axisName];
    if(!axisLength)return;
    const center=bounds.getCenter(new THREE.Vector3()),axis=new THREE.Vector3(axisName==='x'?1:0,0,axisName==='z'?1:0);
    const copy=source.clone(true),origin=new THREE.Group(),aligned=new THREE.Group();
    origin.position.copy(center).negate();origin.add(copy);
    aligned.quaternion.setFromUnitVectors(axis,new THREE.Vector3(0,0,1));aligned.add(origin);
    const scaled=new THREE.Group();scaled.scale.setScalar((key==='ak'?.78:.96)/axisLength);scaled.add(aligned);
    const pivot=new THREE.Group();pivot.position.z=key==='ak'?.025:.08;pivot.add(scaled);
    const tip=new THREE.Object3D();tip.position.z=axisLength*.5;scaled.add(tip);
    pivot.traverse(o=>{if(o.isMesh)o.castShadow=true;});
    socket.add(pivot);models.set(key,pivot);muzzles.set(key,tip);visibility();
  }
  for(const key of ['ak','sniper'])setWeaponAsset(key,weaponAssets[key]);
  const saw=createChainsaw(THREE,pack);socket.add(saw.root);models.set('chainsaw',saw.root);
  const torch=new THREE.Group();
  function torchPart(geometry,color,z) {
    const part=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.85}));
    part.rotation.x=Math.PI/2;part.position.z=z;part.castShadow=true;torch.add(part);
  }
  torchPart(new THREE.CylinderGeometry(.027,.032,.43,9),0x62452e,.09);
  torchPart(new THREE.CylinderGeometry(.065,.045,.12,10),0x513a2a,.33);
  for(const z of [.275,.32,.365])
    torchPart(new THREE.CylinderGeometry(.067,.067,.014,10),0x9b7850,z);
  const flame=new THREE.Group();flame.position.z=.395;torch.add(flame);
  function fireLayer(color,points) {
    return new THREE.Mesh(new THREE.LatheGeometry(points.map(([x,y])=>new THREE.Vector2(x,y)),10),
      new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,toneMapped:false}));
  }
  const fireOuter=fireLayer(0xff7320,[[.025,0],[.075,.06],[.06,.13],[.025,.20],[0,.27]]);
  const fireInner=fireLayer(0xffdf70,[[.018,0],[.046,.045],[.032,.11],[0,.18]]);
  const flameModel=flameFactory?.create(.30);
  if(flameModel) flame.add(flameModel.root);
  else flame.add(fireOuter,fireInner);
  light=new THREE.PointLight(0xffa34a,20,11,2);light.position.y=.12;flame.add(light);
  socket.add(torch);models.set('light',torch);
  const bottle=new THREE.Group();
  const bottleBody=new THREE.Mesh(new THREE.CylinderGeometry(.031,.036,.13,8),
    new THREE.MeshStandardMaterial({color:0x5d9f9e,roughness:.42,metalness:.05}));
  bottleBody.position.y=.005;
  const bottleShoulder=new THREE.Mesh(new THREE.CylinderGeometry(.018,.031,.025,8),
    new THREE.MeshStandardMaterial({color:0x73b5ad,roughness:.4}));
  bottleShoulder.position.y=.082;
  const bottleCap=new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,.022,8),
    new THREE.MeshStandardMaterial({color:0x283c3b,roughness:.5}));
  bottleCap.position.y=.105;
  bottle.add(bottleBody,bottleShoulder,bottleCap);bottle.position.set(0,.015,.045);bottle.visible=false;
  bottle.traverse(o=>{if(o.isMesh)o.castShadow=true;});socket.add(bottle);
  const food=new THREE.Group();
  const foodPack=new THREE.Mesh(new THREE.BoxGeometry(.085,.045,.065),
    new THREE.MeshStandardMaterial({color:0x9b7040,roughness:.82}));
  foodPack.position.set(0,.005,.045);
  const foodTop=new THREE.Mesh(new THREE.BoxGeometry(.07,.008,.052),
    new THREE.MeshStandardMaterial({color:0xb99a61,roughness:.75}));
  foodTop.position.set(0,.032,.045);
  food.add(foodPack,foodTop);food.visible=false;food.traverse(o=>{if(o.isMesh)o.castShadow=true;});socket.add(food);
  const fingers=[];
  hand.traverse(b=>{
    const match=b.name.match(/RightHand(Thumb|Index|Middle|Ring|Pinky)([123])_/);
    if(!match) return;
    const rest=b.quaternion.clone();
    const angle=(match[1]==='Thumb'?[.18,.25,.18]:[.42,.62,.4])[Number(match[2])-1];
    const curl=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),angle);
    fingers.push({bone:b,rest,grip:rest.clone().multiply(curl)});
  });
  let gripping=false;
  const saved=new Map();
  function restorePose() {
    for(const [bone,q] of saved) bone.quaternion.copy(q);
    saved.clear();
  }
  function rotateWorld(bone,world,weight) {
    if(!saved.has(bone)) saved.set(bone,bone.quaternion.clone());
    const parent=bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    const local=parent.multiply(world);
    bone.quaternion.slerp(local,weight);
    bone.updateWorldMatrix(false,true);
  }
  function align(bone,child,target,weight) {
    const start=bone.getWorldPosition(new THREE.Vector3());
    const current=child.getWorldPosition(new THREE.Vector3()).sub(start).normalize();
    const desired=target.clone().sub(start).normalize();
    const turn=new THREE.Quaternion().setFromUnitVectors(current,desired);
    rotateWorld(bone,turn.multiply(bone.getWorldQuaternion(new THREE.Quaternion())),weight);
  }
  function solveArm(arm,elbow,wrist,wristTarget,pole,weight) {
    if(!arm || !elbow || !wrist || weight<=0) return;
    const shoulder=arm.getWorldPosition(new THREE.Vector3());
    const axis=wristTarget.clone().sub(shoulder),length=axis.length();axis.normalize();
    if(length<.001) return;
    const elbowPos=elbow.getWorldPosition(new THREE.Vector3());
    const handPos=wrist.getWorldPosition(new THREE.Vector3());
    const a=shoulder.distanceTo(elbowPos),b=elbowPos.distanceTo(handPos);
    const along=THREE.MathUtils.clamp((a*a-b*b+length*length)/(2*length),-a,a);
    pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    const elbowTarget=shoulder.clone().addScaledVector(axis,along)
      .addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
    align(arm,elbow,elbowTarget,weight);
    align(elbow,wrist,wristTarget,weight);
  }
  function aimFrame(dir,pitch=0,turn=0,roll=0) {
    const x=new THREE.Vector3(0,1,0).cross(dir).normalize();
    const y=dir.clone().cross(x).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,dir))
      .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,turn,roll,'YXZ')));
  }
  function orientGrip(dir,weight,pitch=0,turn=0,roll=0,shaftTwist=0) {
    const twist=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),shaftTwist);
    rotateWorld(hand,aimFrame(dir,pitch,turn,roll).multiply(twist).multiply(socket.quaternion.clone().invert()),weight);
  }
  function poseAim(ax,az,weight) {
    if(!upper || !fore || weight<=0) return;
    hero.updateWorldMatrix(true,true);
    const dir=new THREE.Vector3(ax,0,az).normalize();
    const right=new THREE.Vector3(dir.z,0,-dir.x);
    const wristTarget=upper.getWorldPosition(new THREE.Vector3()).addScaledVector(dir,.43).addScaledVector(right,-.025);
    wristTarget.y-=.09;
    solveArm(upper,fore,hand,wristTarget,new THREE.Vector3(0,-1,0).addScaledVector(right,-.55),weight);
    orientGrip(dir,weight);
  }
  function poseTorch(ax,az) {
    if(!upper || !fore) return;
    hero.updateWorldMatrix(true,true);
    const dir=new THREE.Vector3(ax,0,az).normalize(),right=new THREE.Vector3(dir.z,0,-dir.x);
    const target=upper.getWorldPosition(new THREE.Vector3()).addScaledVector(dir,.24).addScaledVector(right,-.08);
    target.y-=.09;
    solveArm(upper,fore,hand,target,new THREE.Vector3(0,-1,0).addScaledVector(right,-.5),1);
    orientGrip(dir,1,-.8);
  }
  function animateTorch(time) {
    if(stowed || selectedKey!=='light') return;
    flame.quaternion.copy(torch.getWorldQuaternion(new THREE.Quaternion()).invert());
    const flicker=Math.sin(time*19)*.07+Math.sin(time*31)*.045;
    if(flameModel) flameModel.update(time);
    else {
      fireOuter.scale.set(1+flicker,1+flicker*1.5,1-flicker);
      fireOuter.rotation.z=Math.sin(time*12)*.12;
      fireInner.scale.y=1+flicker;
    }
    light.intensity=20+Math.sin(time*19)*2+Math.sin(time*31)*1.5;
  }
  function poseCarry(ax,az,weight=1) {
    if(!upper || !fore || weight<=0) return;
    hero.updateWorldMatrix(true,true);
    const dir=new THREE.Vector3(ax,0,az).normalize(),right=new THREE.Vector3(dir.z,0,-dir.x);
    const target=upper.getWorldPosition(new THREE.Vector3()).addScaledVector(dir,.16)
      .addScaledVector(right,-.055);
    target.y-=.32;
    solveArm(upper,fore,hand,target,new THREE.Vector3(0,-1,0).addScaledVector(right,-.5),weight);
    // Keep the shaft upright and outside the torso, with the grip inside the palm.
    orientGrip(dir,weight,.45,0,.65);
    alignToolHead(selectedKey==='axe'?'axe':'pickaxe');
  }
  function poseBag(ax,az) {
    if(!upper || !fore || !leftUpper || !leftFore || !leftHand) return;
    hero.updateWorldMatrix(true,true);
    const dir=new THREE.Vector3(ax,0,az).normalize(),right=new THREE.Vector3(dir.z,0,-dir.x);
    const center=hero.getWorldPosition(new THREE.Vector3()).addScaledVector(dir,.38);center.y+=1.13;
    for(const [arm,elbow,wrist,side] of [[upper,fore,hand,-1],[leftUpper,leftFore,leftHand,1]]) {
      const target=center.clone().addScaledVector(right,side*.22);target.y-=.08;
      solveArm(arm,elbow,wrist,target,new THREE.Vector3(0,-1,0).addScaledVector(right,side*.45),1);
    }
  }
  function poseDig(ax,az,progress,weight=1) {
    if(!upper || !fore) return;
    hero.updateWorldMatrix(true,true);
    const dir=new THREE.Vector3(ax,0,az).normalize(),right=new THREE.Vector3(dir.z,0,-dir.x);
    const cycle=(progress*2)%1, scoop=Math.sin(cycle*Math.PI*2);
    turnChest(right,0,.20+.08*scoop,weight);
    const target=upper.getWorldPosition(new THREE.Vector3()).addScaledVector(dir,.30+.08*scoop);
    target.y-=.28+.10*Math.cos(cycle*Math.PI*2);
    solveArm(upper,fore,hand,target,new THREE.Vector3(0,-1,0).addScaledVector(right,-.5),weight);
    orientGrip(dir,weight,1.55+.55*scoop);
    const support=socket.localToWorld(new THREE.Vector3(0,.17,0));
    solveArm(leftUpper,leftFore,leftHand,support,new THREE.Vector3(0,-1,0).addScaledVector(right,.5),weight);
  }
  function alignToolHead(key) {
    const pick=models.get(key);
    if(!pick || !fore || !hand) return;
    const inverse=socket.getWorldQuaternion(new THREE.Quaternion()).invert();
    const arm=hand.getWorldPosition(new THREE.Vector3()).sub(fore.getWorldPosition(new THREE.Vector3()))
      .normalize().applyQuaternion(inverse);
    if(arm.lengthSq()<.5) return;
    // Choose the same end of the head each frame, including after a strike.
    if(arm.x<0) arm.negate();
    const shaft=new THREE.Vector3(0,1,0).addScaledVector(arm,-arm.y);
    if(shaft.lengthSq()<.04) shaft.set(0,0,1).addScaledVector(arm,-arm.z);
    shaft.normalize();
    const side=new THREE.Vector3().crossVectors(arm,shaft).normalize();
    pick.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(arm,shaft,side));
  }
  function orientPickaxe(dir,angle,weight) {
    const pick=models.get('pickaxe');
    if(!pick) return;
    // Rotate the whole tool in the vertical plane of the strike. The grip
    // stays at the palm and neither the shaft nor the head twists sideways.
    const up=new THREE.Vector3(0,1,0);
    const shaft=up.clone().multiplyScalar(Math.cos(angle)).addScaledVector(dir,Math.sin(angle));
    const head=dir.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up,-Math.sin(angle));
    const side=new THREE.Vector3().crossVectors(head,shaft).normalize();
    const world=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(head,shaft,side));
    const local=socket.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world);
    pick.quaternion.slerp(local,weight);
  }
  function orientAxe(dir,right,angle,weight) {
    const axe=models.get('axe');
    if(!axe) return;
    // The blade leads the swing across the horizontal plane.
    const shaft=dir.clone().multiplyScalar(Math.cos(angle)).addScaledVector(right,Math.sin(angle));
    shaft.y=.10;shaft.normalize();
    const blade=right.clone().multiplyScalar(Math.cos(angle)).addScaledVector(dir,-Math.sin(angle));
    const side=new THREE.Vector3().crossVectors(blade,shaft).normalize();
    const world=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(blade,shaft,side));
    const local=socket.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world);
    axe.quaternion.slerp(local,weight);
  }
  function poseSaw(ax,az,weight,running,time) {
    poseAim(ax,az,weight);
    if(weight<=0) return;
    const dir=new THREE.Vector3(ax,0,az).normalize(),right=new THREE.Vector3(dir.z,0,-dir.x);
    const target=socket.localToWorld(new THREE.Vector3(0,.19,.12));
    solveArm(leftUpper,leftFore,leftHand,target,new THREE.Vector3(0,-1,0).addScaledVector(right,.5),weight);
    if(running) {
      saw.root.position.y=Math.sin(time*95)*.006;
      saw.animate(time*8);
    } else {saw.root.position.y=0;saw.animate(0);}
  }
  const ease=t=>{t=THREE.MathUtils.clamp(t,0,1);return t*t*(3-2*t);};
  function turnChest(right,yaw,lean,weight) {
    if(!chest) return;
    const twist=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
    const bend=new THREE.Quaternion().setFromAxisAngle(right,lean);
    const world=twist.multiply(bend).multiply(chest.getWorldQuaternion(new THREE.Quaternion()));
    rotateWorld(chest,world,weight);
  }
  function poseReload(ax,az,progress) {
    if(!upper || !fore) return;
    hero.updateWorldMatrix(true,true);
    const dir=new THREE.Vector3(ax,0,az).normalize(),right=new THREE.Vector3(dir.z,0,-dir.x);
    const weight=ease(progress/.18)*(1-ease((progress-.80)/.20));
    if(weight<=0) return;
    turnChest(right,-.12,.08,weight);
    const target=upper.getWorldPosition(new THREE.Vector3()).addScaledVector(dir,.25).addScaledVector(right,.12);
    target.y-=.18;
    solveArm(upper,fore,hand,target,new THREE.Vector3(0,-1,0).addScaledVector(right,-.5),weight);
    orientGrip(dir,weight,.25,-.15,.75*weight);
    const reach=hand.getWorldPosition(new THREE.Vector3()).addScaledVector(right,.035);
    reach.y-=.045+.07*Math.sin(Math.PI*ease((progress-.25)/.5));
    solveArm(leftUpper,leftFore,leftHand,reach,new THREE.Vector3(0,-1,0).addScaledVector(right,.5),weight);
  }
  function poseStrike(attack) {
    if(!upper || !fore || !attack) return;
    hero.updateWorldMatrix(true,true);
    const t=THREE.MathUtils.clamp(attack.age/attack.duration,0,1);
    const wind=ease(t/.28),hit=ease((t-.28)/.26),recover=ease((t-.60)/.40);
    const weight=ease(t/.10)*(1-ease((t-.76)/.24));
    const raised=wind*(1-hit),follow=hit*(1-recover);
    const dir=new THREE.Vector3(attack.aimX,0,attack.aimZ).normalize();
    const right=new THREE.Vector3(dir.z,0,-dir.x);
    if(attack.item==='axe') {
      // Lead the horizontal swing with the torso, then let the arm follow.
      turnChest(right,-.80*raised+.55*follow,.16*follow-.12*raised,weight);
    } else {
      turnChest(right,attack.side*(.25*raised-.42*follow),.15*follow-.08*raised,weight);
    }
    const leftPunch=attack.item==='hands' && attack.side===1 && leftHand;
    const arm=leftPunch?leftUpper:upper,elbow=leftPunch?leftFore:fore,wrist=leftPunch?leftHand:hand;
    const shoulder=arm.getWorldPosition(new THREE.Vector3());
    const target=shoulder.clone().addScaledVector(dir,.29+.15*follow);
    let pitch=0,turn=0,roll=0,shaftTwist=0;
    if(attack.item==='hands') {
      target.y-=.09-.04*raised;
    } else if(attack.item==='pickaxe') {
      target.y+=.20*raised-.19*follow;
      pitch=-1.25*raised+2.12*follow;
    } else if(attack.item==='axe') {
      // Take the hand around the outside of the shoulder as the torso turns.
      target.addScaledVector(dir,-.65*raised+.15*follow)
        .addScaledVector(right,-.34*raised+.20*follow);
      target.y+=.07*raised-.08*follow;
      turn=-.08*raised+.12*follow;roll=.06*(raised-follow);
    } else if(attack.item==='shovel') {
      target.y+=.18*raised-.23*follow;
      pitch=-1.05*raised+2.35*follow;
    } else {
      const side=attack.side;
      target.addScaledVector(right,side*(.19*raised-.22*follow));
      target.y+=.06*raised-.10*follow;
      turn=side*(.85*raised-.95*follow);roll=side*.35*follow;
      pitch=-.25*raised+.35*follow;
    }
    const pole=attack.item==='axe'
      ? new THREE.Vector3(0,-1+1.35*raised,0).addScaledVector(right,-.55-.65*raised).addScaledVector(dir,-.3*raised)
      : new THREE.Vector3(0,-1,0).addScaledVector(right,leftPunch ? .55 : -.55);
    solveArm(arm,elbow,wrist,target,pole,weight);
    if(!leftPunch) orientGrip(dir,weight,pitch,turn,roll,shaftTwist);
    if(attack.item==='pickaxe') orientPickaxe(dir,.45-1.15*raised+1.7*follow,weight);
    if(attack.item==='axe') orientAxe(dir,right,-1.95*raised+1.35*follow,weight);
    if((attack.item==='pickaxe' || attack.item==='shovel' || attack.item==='axe') && models.has(attack.item)) {
      // The support hand follows a second point on the shaft during the swing.
      const support=attack.item==='pickaxe' || attack.item==='axe'
        ? models.get(attack.item).localToWorld(new THREE.Vector3(0,.17,0))
        : socket.localToWorld(new THREE.Vector3(0,.17,0));
      solveArm(leftUpper,leftFore,leftHand,support,new THREE.Vector3(0,-1,0).addScaledVector(right,.5),weight*.8);
      if(leftHand) leftHand.traverse(b=>{
        if(!/LeftHand(Thumb|Index|Middle|Ring|Pinky)[123]_/.test(b.name)) return;
        if(!saved.has(b)) saved.set(b,b.quaternion.clone());
        b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),.55*weight));
      });
    }
    if(attack.item==='hands') wrist.traverse(b=>{
      if(!/Hand(Thumb|Index|Middle|Ring|Pinky)[123]_/.test(b.name)) return;
      if(!saved.has(b)) saved.set(b,b.quaternion.clone());
      b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),.65*weight));
    });
  }
  function poseLoot(ax,az,weight,time,reach=.85) {
    if(weight<=0) return;
    hero.updateWorldMatrix(true,true);
    const dir=new THREE.Vector3(ax,0,az).normalize(),right=new THREE.Vector3(dir.z,0,-dir.x);
    const base=hero.getWorldPosition(new THREE.Vector3());
    legs.forEach(({hip,knee,foot},i)=>{
      if(!hip || !knee || !foot) return;
      const side=i?-1:1,flat=foot.getWorldQuaternion(new THREE.Quaternion());
      const target=base.clone().addScaledVector(right,side*.13).addScaledVector(dir,i ? .34 : -.38);
      // The hero root is lowered during the kneel. Keep both feet near the ground.
      target.y=base.y+.48*weight+.10;
      solveArm(hip,knee,foot,target,dir.clone(),weight);
      rotateWorld(foot,flat,weight);
    });
    turnChest(right,0,.52,weight);
    [[leftUpper,leftFore,leftHand,1],[upper,fore,hand,-1]].forEach(([arm,elbow,wrist,side])=>{
      if(!arm || !wrist) return;
      const target=base.clone().addScaledVector(dir,reach+.07*Math.sin(time*10+side*Math.PI/2))
        .addScaledVector(right,side*.11);
      target.y+=.48*weight+.32+.025*Math.cos(time*10+side*Math.PI/2);
      solveArm(arm,elbow,wrist,target,new THREE.Vector3(0,-1,0).addScaledVector(right,side*.5),weight);
      wrist.traverse(b=>{
        if(!/Hand(Thumb|Index|Middle|Ring|Pinky)[123]_/.test(b.name)) return;
        if(!saved.has(b)) saved.set(b,b.quaternion.clone());
        b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),
          weight*(.18+.10*Math.sin(time*12+side))));
      });
    });
  }
  function getMuzzle() {
    const tip=muzzles.get(selectedKey);
    if(!tip) return null;
    return {position:tip.getWorldPosition(new THREE.Vector3()),
      rotation:socket.getWorldQuaternion(new THREE.Quaternion())};
  }
  function poseShotgun(ax,az,weight) {
    poseAim(ax,az,weight);
    if(weight<=0) return;
    const dir=new THREE.Vector3(ax,0,az).normalize(),right=new THREE.Vector3(dir.z,0,-dir.x);
    const target=socket.localToWorld(new THREE.Vector3(0,-.025,.26));
    solveArm(leftUpper,leftFore,leftHand,target,new THREE.Vector3(0,-1,0).addScaledVector(right,.5),weight);
  }
  function visibility() {
    for(const [id,object] of models) object.visible=!stowed && id===selectedKey;
    if(light) light.visible=!stowed && selectedKey==='light';
  }
  function setStowed(value) {stowed=value;visibility();}
  function setConsumable(kind) {bottle.visible=kind==='drink';food.visible=kind==='eat';}
  function select(key) {
    selectedKey=key;visibility();
    gripping=key!=='hands';
    if(!gripping) for(const f of fingers) f.bone.quaternion.copy(f.rest);
  }
  function poseGrip() {
    if(gripping && !stowed) for(const f of fingers) f.bone.quaternion.copy(f.grip);
  }
  select('hands');
  function poseRepair(ax,az,weight,time,reach) {
    // Kneel beside the engine and alternate short hand movements at the work surface.
    poseLoot(ax,az,weight,time*1.35,reach);
  }
  function poseHeal(ax,az,weight,time) {
    // Kneel and make quick, small wrapping motions close to the torso.
    poseLoot(ax,az,weight,time*1.7,.18);
  }
  function poseConsume(ax,az,weight,time,kind) {
    if(!upper || !fore || weight<=0) return;
    hero.updateWorldMatrix(true,true);
    const dir=new THREE.Vector3(ax,0,az).normalize(),right=new THREE.Vector3(dir.z,0,-dir.x);
    const sip=Math.sin(time*8)*.022;
    const target=upper.getWorldPosition(new THREE.Vector3()).addScaledVector(dir,.11)
      .addScaledVector(right,-.055);
    target.y+=.10+(kind==='drink'?sip:Math.max(0,sip));
    turnChest(right,0,kind==='drink'?.045:-.025,weight);
    solveArm(upper,fore,hand,target,new THREE.Vector3(0,-1,0).addScaledVector(right,-.5),weight);
    orientGrip(dir,weight,kind==='drink'?.10:-.20,0,kind==='drink'?.38:0);
  }
  return {select,setStowed,setConsumable,setWeaponAsset,poseGrip,restorePose,poseAim,poseTorch,animateTorch,poseCarry,poseBag,poseDig,poseSaw,poseShotgun,poseReload,poseStrike,poseLoot,poseRepair,poseHeal,poseConsume,getMuzzle};
}
