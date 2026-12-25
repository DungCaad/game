const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('zombie 1 has articulated arms and legs',async()=>{
  const THREE=await import('three');
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const {createZombieRig,walkZombie,createZombieAttack}=await import('../zombie-rig.mjs');
  const file=fs.readFileSync(path.join(__dirname,'../zombie/zombie_1.glb'));
  const n=file.readUInt32LE(12),json=JSON.parse(file.toString('utf8',20,20+n));
  delete json.images;delete json.textures;delete json.samplers;
  delete json.materials;delete json.extensionsUsed;delete json.extensionsRequired;
  for(const mesh of json.meshes) for(const primitive of mesh.primitives) delete primitive.material;
  let chunk=Buffer.from(JSON.stringify(json));
  chunk=Buffer.concat([chunk,Buffer.alloc((4-chunk.length%4)%4,32)]);
  const binary=file.subarray(20+n),header=Buffer.alloc(20);
  header.write('glTF');header.writeUInt32LE(2,4);
  header.writeUInt32LE(20+chunk.length+binary.length,8);
  header.writeUInt32LE(chunk.length,12);header.writeUInt32LE(0x4e4f534a,16);
  const data=Buffer.concat([header,chunk,binary]);
  const gltf=await new Promise((resolve,reject)=>new GLTFLoader().parse(
    data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'',resolve,reject));
  const root=createZombieRig(gltf);
  walkZombie(root,Math.PI/2);
  assert.ok(root.getObjectByName('legL').rotation.x>0);
  assert.ok(root.getObjectByName('legR').rotation.x<0);
  assert.ok(root.getObjectByName('armL').rotation.x<0);
  root.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(root,true);
  assert.ok(bounds.max.y-bounds.min.y<2.3);
  const parent=new THREE.Group();parent.add(root);parent.updateMatrixWorld(true);
  const arm=root.getObjectByName('armL'),before=arm.quaternion.clone();
  const attack=createZombieAttack(root,parent);attack.pose(.45,1);
  assert.ok(before.angleTo(arm.quaternion)>.05);
  attack.restore();assert.ok(before.angleTo(arm.quaternion)<1e-6);
});
