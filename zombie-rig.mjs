import * as THREE from 'three';

// Zombie 1 is a static mesh. Bind its pieces to a small procedural walk rig.
export function createZombieRig(gltf,height=1.65) {
  gltf.scene.updateMatrixWorld(true);
  const meshes=[];
  gltf.scene.traverse(o=>{if(o.isMesh) meshes.push(o);});
  const bounds=new THREE.Box3().setFromObject(gltf.scene,true);
  const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
  const scale=height/size.y;
  const normalize=new THREE.Matrix4().makeScale(scale,scale,scale)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z));
  const specs=[
    ['hips',-1,0,.83,0],['spine',0,0,1.08,0],['head',1,0,1.42,.04],
    ['legL',0,.11,.82,0],['kneeL',3,.11,.43,0],['footL',4,.11,.12,.04],
    ['legR',0,-.11,.82,0],['kneeR',6,-.11,.43,0],['footR',7,-.11,.12,.04],
    ['armL',1,.19,1.34,.05],['elbowL',9,.23,1.17,.32],
    ['armR',1,-.19,1.34,.05],['elbowR',11,-.23,1.17,.32]
  ];
  const root=new THREE.Group(),bones=specs.map(s=>{const b=new THREE.Bone();b.name=s[0];return b;});
  for(let i=0;i<specs.length;i++) {
    const [,parent,x,y,z]=specs[i];
    bones[i].position.set(x,y,z);
    if(parent>=0) {
      const p=specs[parent];bones[i].position.sub(new THREE.Vector3(p[2],p[3],p[4]));
      bones[parent].add(bones[i]);
    } else root.add(bones[i]);
  }
  root.updateMatrixWorld(true);
  const skeleton=new THREE.Skeleton(bones);
  const smooth=(a,b,v)=>{const t=THREE.MathUtils.clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
  for(const original of meshes) {
    const geo=original.geometry.clone();
    geo.applyMatrix4(normalize.clone().multiply(original.matrixWorld));
    const pos=geo.attributes.position,indices=[],weights=[];
    const hands=/hands/i.test(original.name),head=/head/i.test(original.name);
    for(let i=0;i<pos.count;i++) {
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),left=x>=0;
      const leg=left?3:6,arm=left?9:11;
      let w=new Map();
      const add=(k,v)=>w.set(k,(w.get(k)||0)+v);
      const legMix=1-smooth(.72,.95,y);
      const knee=1-smooth(.31,.55,y),foot=1-smooth(.10,.24,y);
      add(leg,legMix*(1-knee));add(leg+1,legMix*knee*(1-foot));add(leg+2,legMix*knee*foot);
      const upper=1-legMix;
      const armMix=head?0:hands?1:Math.max(smooth(.15,.34,Math.abs(x)),smooth(.16,.38,z))*smooth(.96,1.18,y);
      const elbow=hands?1:smooth(.16,.38,z);
      add(arm,upper*armMix*(1-elbow));add(arm+1,upper*armMix*elbow);
      const headMix=head?1:smooth(1.36,1.53,y);
      add(2,upper*(1-armMix)*headMix);
      const spine=smooth(.87,1.12,y);
      add(1,upper*(1-armMix)*(1-headMix)*spine);
      add(0,upper*(1-armMix)*(1-headMix)*(1-spine));
      const top=[...w].sort((a,b)=>b[1]-a[1]).slice(0,4);
      const sum=top.reduce((a,b)=>a+b[1],0)||1;
      for(let k=0;k<4;k++){indices.push(top[k]?.[0]||0);weights.push((top[k]?.[1]||0)/sum);}
    }
    geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));
    geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
    const mesh=new THREE.SkinnedMesh(geo,original.material);
    mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
    root.add(mesh);mesh.bind(skeleton,new THREE.Matrix4());
  }
  return root;
}
export function walkZombie(root,phase) {
  const s=Math.sin(phase),c=Math.cos(phase);
  const rotate=(name,x,z=0)=>{const b=root.getObjectByName(name);if(b){b.rotation.x=x;b.rotation.z=z;}};
  rotate('legL',s*.55);rotate('legR',-s*.55);
  rotate('kneeL',Math.max(0,-c)*.42);rotate('kneeR',Math.max(0,c)*.42);
  rotate('armL',-s*.28,.07);rotate('armR',s*.28,-.07);
  rotate('elbowL',-.12);rotate('elbowR',-.12);
  rotate('spine',.08,s*.045);rotate('head',0,-s*.04);
}

// Aim the animated arms in world space so both zombie rigs share the same strike.
export function createZombieAttack(model,root) {
  const find=(...names)=>names.map(n=>model.getObjectByName(n)).find(Boolean);
  const arms=[
    {upper:find('armL','LeftUpperArm_08'),lower:find('elbowL','LeftLowerArm_09'),hand:find('LeftHand_010')},
    {upper:find('armR','RightUpperArm_012'),lower:find('elbowR','RightLowerArm_013'),hand:find('RightHand_014')}
  ];
  const spine=find('spine','Spine_02'),saved=new Map();
  function restore() {for(const [bone,q] of saved) bone.quaternion.copy(q);saved.clear();}
  function rotate(bone,world,weight) {
    if(!saved.has(bone)) saved.set(bone,bone.quaternion.clone());
    const parent=bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    bone.quaternion.slerp(parent.multiply(world),weight);bone.updateWorldMatrix(true,true);
  }
  function align(bone,from,to,weight) {
    const q=new THREE.Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
    rotate(bone,q.multiply(bone.getWorldQuaternion(new THREE.Quaternion())),weight);
  }
  const ease=t=>{t=THREE.MathUtils.clamp(t,0,1);return t*t*(3-2*t);};
  function pose(progress,side=1) {
    const t=THREE.MathUtils.clamp(progress,0,1);
    const wind=ease(t/.30),strike=ease((t-.30)/.17),recover=ease((t-.62)/.38);
    const weight=ease(t/.12)*(1-ease((t-.77)/.23));
    if(weight<=0) return;
    const raised=wind*(1-strike),follow=strike*(1-recover);
    const q=root.getWorldQuaternion(new THREE.Quaternion());
    const forward=new THREE.Vector3(0,0,1).applyQuaternion(q);
    const right=new THREE.Vector3(1,0,0).applyQuaternion(q),up=new THREE.Vector3(0,1,0);
    if(spine) {
      const bend=new THREE.Quaternion().setFromAxisAngle(right,-.16*raised+.28*follow);
      rotate(spine,bend.multiply(spine.getWorldQuaternion(new THREE.Quaternion())),weight);
    }
    arms.forEach(({upper,lower,hand},i)=>{
      if(!upper || !lower) return;
      const dominant=(side===1?0:1)===i?1:.52,sign=i?-1:1;
      const shoulder=upper.getWorldPosition(new THREE.Vector3());
      const elbow=lower.getWorldPosition(new THREE.Vector3());
      const elbowTarget=shoulder.clone().addScaledVector(forward,.22)
        .addScaledVector(up,dominant*(.19*raised-.12*follow)).addScaledVector(right,sign*.06);
      align(upper,elbow.clone().sub(shoulder),elbowTarget.clone().sub(shoulder),weight);
      const elbowNow=lower.getWorldPosition(new THREE.Vector3());
      const current=hand ? hand.getWorldPosition(new THREE.Vector3()).sub(elbowNow)
        : forward.clone().addScaledVector(up,-.4);
      const target=shoulder.clone().addScaledVector(forward,.47+dominant*.22*follow)
        .addScaledVector(up,dominant*(.25*raised-.30*follow)).addScaledVector(right,sign*.04);
      align(lower,current,target.sub(elbowNow),weight);
    });
  }
  return {restore,pose};
}
