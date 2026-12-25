const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('the supplied survivor model has a full-height animated body', async () => {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { createSurvivorModel } = await import('../survivor-model.mjs');
  const file=fs.readFileSync(path.join(__dirname,'../main/main.glb'));
  const jsonLength=file.readUInt32LE(12);
  const json=JSON.parse(file.toString('utf8',20,20+jsonLength));
  // Textures are unnecessary for a geometry test in Node.
  delete json.images;delete json.textures;delete json.samplers;
  delete json.materials;delete json.extensionsUsed;delete json.extensionsRequired;
  for(const mesh of json.meshes) for(const primitive of mesh.primitives) delete primitive.material;
  let chunk=Buffer.from(JSON.stringify(json));
  chunk=Buffer.concat([chunk,Buffer.alloc((4-chunk.length%4)%4,32)]);
  const binary=file.subarray(20+jsonLength),header=Buffer.alloc(20);
  header.write('glTF');header.writeUInt32LE(2,4);
  header.writeUInt32LE(20+chunk.length+binary.length,8);
  header.writeUInt32LE(chunk.length,12);header.writeUInt32LE(0x4e4f534a,16);
  const data=Buffer.concat([header,chunk,binary]);
  const gltf=await new Promise((resolve,reject)=>new GLTFLoader().parse(
    data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'',resolve,reject));
  const {root,clips}=createSurvivorModel(gltf);
  root.updateMatrixWorld(true);
  const body=root.getObjectByName('Object_126'),geo=body.geometry;
  const vertex=i=>body.applyBoneTransform(i,new THREE.Vector3().fromBufferAttribute(geo.attributes.position,i));
  const rest=Array.from({length:geo.attributes.position.count},(_,i)=>vertex(i));
  const edges=[];
  const index=geo.index;
  for(let i=0;i<(index?index.count:rest.length);i+=3) {
    const ids=[0,1,2].map(k=>index?index.getX(i+k):i+k);
    for(let k=0;k<3;k++) {
      const a=ids[k],b=ids[(k+1)%3],length=rest[a].distanceTo(rest[b]);
      if(Math.abs(rest[a].x)>.35 && length>.01) edges.push({a,b,length});
    }
  }
  assert.ok(edges.length>0);
  const run=new THREE.AnimationMixer(root);
  run.clipAction(clips.find(c=>c.name.includes('jog'))).play();
  for(const time of [.1,.2,.4,.6]) {
    run.setTime(time);root.updateMatrixWorld(true);
    for(const {a,b,length} of edges) {
      assert.ok(vertex(a).distanceTo(vertex(b))<length*8,'Hand triangles must not stretch during jogging');
    }
  }
  run.stopAllAction();
  const mixer=new THREE.AnimationMixer(root);
  mixer.clipAction(clips[0]).play();mixer.update(.1);root.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(root,true);
  const height=bounds.max.y-bounds.min.y;
  assert.ok(height>1.5 && height<2.2, 'Expected a full-height humanoid');
  assert.ok(clips.length>0 && clips[0].tracks.length>0);
  mixer.stopAllAction();root.updateMatrixWorld(true);
  const {createDirectionalSteps}=await import('../directional-steps.mjs');
  const gait=createDirectionalSteps(root),jog=new THREE.AnimationMixer(root);
  jog.clipAction(clips.find(c=>c.name.includes('jog'))).play();jog.update(.2);root.updateMatrixWorld(true);
  const foot=root.getObjectByName('mixamorigLeftFoot_073'),hip=root.getObjectByName('mixamorigLeftUpLeg_071');
  const relative=()=>foot.getWorldPosition(new THREE.Vector3()).sub(hip.getWorldPosition(new THREE.Vector3()));
  const original=relative();
  for(let i=0;i<60;i++) {gait.restore();gait.pose(0,-1,0,1/60);}
  assert.ok(relative().z*original.z>0,'Backward steps preserve natural knee and foot orientation');
  gait.restore();root.updateMatrixWorld(true);
  for(let i=0;i<60;i++) {gait.restore();gait.pose(1,0,0,1/60);}
  assert.ok(Math.abs(relative().x-original.x)>.03,'Side steps follow lateral movement');
  gait.restore();jog.stopAllAction();root.updateMatrixWorld(true);
  const {createEquipment}=await import('../equipment.mjs');
  const pack={scene:new THREE.Group()};
  const prop=new THREE.Mesh(new THREE.BoxGeometry(.46,.36,.12));prop.name='Handgun';pack.scene.add(prop);
  for(const name of ['pickaxee','Shovel']) {
    const tool=new THREE.Mesh(new THREE.BoxGeometry(.15,1.8,.08));tool.name=name;pack.scene.add(tool);
  }
  const axe=new THREE.Mesh(new THREE.BoxGeometry(.2,.8,.08));axe.name='Axe';pack.scene.add(axe);
  const equipment=createEquipment(root,pack);
  equipment.select('gun');equipment.poseAim(0,1,1);
  const muzzle=equipment.getMuzzle();
  const direction=new THREE.Vector3(0,0,1).applyQuaternion(muzzle.rotation);
  assert.ok(direction.distanceTo(new THREE.Vector3(0,0,1))<.01,'Visual effect follows the aimed prop');
  assert.ok(Number.isFinite(muzzle.position.y));
  equipment.restorePose();
  equipment.poseReload(0,1,.5);
  assert.ok(Number.isFinite(equipment.getMuzzle().position.y));
  equipment.restorePose();
  for(const item of ['hands','pickaxe','shovel','light']) for(const side of [-1,1]) {
    equipment.select(item);
    equipment.poseStrike({item,side,age:.3,duration:.6,aimX:0,aimZ:1});
    assert.ok(Number.isFinite(equipment.getMuzzle().position.y));
    equipment.restorePose();
  }
  const hand=root.getObjectByName('mixamorigRightHand_048'),socket=hand.children.find(o=>o.isGroup);
  equipment.select('pickaxe');equipment.poseCarry(0,1);
  const carryAxis=new THREE.Vector3(0,1,0).applyQuaternion(socket.getWorldQuaternion(new THREE.Quaternion()));
  const grip=hand.getWorldPosition(new THREE.Vector3()),shoulder=root.getObjectByName('mixamorigRightArm_046').getWorldPosition(new THREE.Vector3());
  assert.ok(carryAxis.y>.65 && carryAxis.z>.25 && carryAxis.x<-.4,'The shaft stays upright and outside the body');
  assert.ok(grip.y<shoulder.y-.2 && grip.z>shoulder.z,'The hand holds the handle beside the body');
  const pick=socket.children.find(o=>o.getObjectByName('pickaxee'));
  const fore=root.getObjectByName('mixamorigRightForeArm_047');
  const parallel=()=>{
    const head=new THREE.Vector3(1,0,0).applyQuaternion(pick.getWorldQuaternion(new THREE.Quaternion()));
    const arm=hand.getWorldPosition(new THREE.Vector3()).sub(fore.getWorldPosition(new THREE.Vector3())).normalize();
    return Math.abs(head.dot(arm));
  };
  assert.ok(parallel()>.99,'The pickaxe head follows the forearm');
  equipment.restorePose();
  for(const item of ['pickaxe','shovel']) {
    equipment.select(item);equipment.poseStrike({item,side:1,age:.54,duration:1,aimX:0,aimZ:1});
    const q=socket.getWorldQuaternion(new THREE.Quaternion());
    const shaft=new THREE.Vector3(0,1,0).applyQuaternion(q);
    assert.ok(shaft.y<-.5 && shaft.z>.6,`${item} working direction ${shaft.toArray()}`);
    if(item==='pickaxe') {
      const toolAxis=new THREE.Vector3(0,1,0).applyQuaternion(pick.getWorldQuaternion(new THREE.Quaternion()));
      assert.ok(toolAxis.y<-.5 && toolAxis.z>.6,'The pickaxe swings forward and down');
    }
    equipment.restorePose();
  }
  equipment.select('axe');
  const shoulderBone=root.getObjectByName('mixamorigRightArm_046');
  const sampleAxe=age=>{
    equipment.restorePose();root.updateMatrixWorld(true);equipment.poseCarry(0,1);
    if(age) equipment.poseStrike({item:'axe',age,duration:.76,side:1,aimX:0,aimZ:1});
    return {hand:hand.getWorldPosition(new THREE.Vector3()),elbow:fore.getWorldPosition(new THREE.Vector3()),
      shoulder:shoulderBone.getWorldPosition(new THREE.Vector3())};
  };
  const carry=sampleAxe(0),wind=sampleAxe(.2),finish=sampleAxe(.4);
  assert.ok(wind.hand.z<wind.shoulder.z-.20,'The hand travels behind the shoulder');
  assert.ok(wind.elbow.x<wind.shoulder.x-.15,'The elbow opens to the outside');
  assert.ok(carry.hand.z-wind.hand.z>.4 && finish.hand.z-wind.hand.z>.6,'The arm follows a rear-to-front arc');
  equipment.restorePose();
  root.position.y=-.48;equipment.setStowed(true);equipment.poseLoot(0,1,1,.4);
  root.updateMatrixWorld(true);
  for(const name of ['mixamorigLeftFoot_073','mixamorigRightFoot_078']) {
    const foot=root.getObjectByName(name).getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(foot.y-.1)<.04,'Kneeling feet stay near the ground');
  }
  equipment.restorePose();
});
