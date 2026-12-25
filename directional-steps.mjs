import * as THREE from 'three';

// Redirect the jog's foot trajectories while keeping knees bent toward the body.
export function createDirectionalSteps(hero) {
  const legs=[['Left','071','072','073'],['Right','076','077','078']].map(([side,h,k,f])=>({
    hip:hero.getObjectByName(`mixamorig${side}UpLeg_${h}`),
    knee:hero.getObjectByName(`mixamorig${side}Leg_${k}`),
    foot:hero.getObjectByName(`mixamorig${side}Foot_${f}`)
  }));
  const saved=new Map();let angle=0,blend=0,backBlend=0;
  function restore() {
    for(const [bone,q] of saved) bone.quaternion.copy(q);
    saved.clear();
  }
  function save(bone) {if(!saved.has(bone)) saved.set(bone,bone.quaternion.clone());}
  const pos=o=>o.getWorldPosition(new THREE.Vector3());
  function worldRotation(bone,q) {
    save(bone);
    const parent=bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    bone.quaternion.copy(parent.multiply(q));bone.updateWorldMatrix(false,true);
  }
  function align(bone,child,target) {
    const origin=pos(bone),from=pos(child).sub(origin).normalize(),to=target.clone().sub(origin).normalize();
    const turn=new THREE.Quaternion().setFromUnitVectors(from,to);
    worldRotation(bone,turn.multiply(bone.getWorldQuaternion(new THREE.Quaternion())));
  }
  function pose(moveX,moveZ,yaw,dt) {
    const moving=Math.hypot(moveX,moveZ)>.1;
    const relative=moving?Math.atan2(moveX,moveZ)-yaw:angle;
    const forwardDot=Math.cos(relative);
    // Backpedalling uses the jog in reverse. Keep the knees facing forward.
    const desired=moving?Math.atan2(Math.sin(relative),Math.abs(forwardDot)):angle;
    const diff=Math.atan2(Math.sin(desired-angle),Math.cos(desired-angle));
    angle+=diff*(1-Math.exp(-18*dt));
    blend=THREE.MathUtils.clamp(blend+(moving?dt*8:-dt*8),0,1);
    const backTarget=moving?THREE.MathUtils.clamp(-forwardDot*2,0,1):0;
    backBlend+=(backTarget-backBlend)*(1-Math.exp(-14*dt));
    if(blend<.001 || (Math.abs(angle)<.001 && backBlend<.001)) return;
    hero.updateWorldMatrix(true,true);
    const forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
    const stride=new THREE.Vector3(Math.sin(yaw+angle),0,Math.cos(yaw+angle));
    for(const {hip,knee,foot} of legs) {
      if(!hip || !knee || !foot) continue;
      const h=pos(hip),k=pos(knee),f=pos(foot),relative=f.clone().sub(h);
      const footRotation=foot.getWorldQuaternion(new THREE.Quaternion());
      const target=h.clone().addScaledVector(right,relative.dot(right))
        .addScaledVector(stride,relative.dot(forward)*(1-.3*backBlend));
      // Shorter, lower steps when backing up.
      target.y=f.y-Math.max(0,f.y-.1)*.45*backBlend;target.lerp(f,1-blend);
      const a=h.distanceTo(k),b=k.distanceTo(f),axis=target.clone().sub(h),length=axis.length();
      if(a<.001 || b<.001 || length<.001) continue;
      axis.normalize();
      const reach=THREE.MathUtils.clamp(length,Math.abs(a-b)+.001,a+b-.001);
      const along=(a*a-b*b+reach*reach)/(2*reach);
      const pole=forward.clone().addScaledVector(axis,-forward.dot(axis)).normalize();
      const kneeTarget=h.clone().addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      const footTarget=h.clone().addScaledVector(axis,reach);
      align(hip,knee,kneeTarget);align(knee,foot,footTarget);
      const toeTurn=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.sin(angle)*.2*blend);
      worldRotation(foot,toeTurn.multiply(footRotation));
    }
  }
  return {restore,pose};
}
