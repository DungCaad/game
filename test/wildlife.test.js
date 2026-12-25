const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

function setup() {
  const g=new Game({trees:[{x:40,z:40}],cars:[]});
  g.deer=[{id:0,x:20,z:0,y:0,hp:100,yaw:Math.PI/2,speed:1,phase:0,wander:0,wanderTime:5,flee:0}];
  return g;
}
test('herds have varied, bounded body sizes',()=>{
  const g=new Game({trees:[{x:40,z:40}],cars:[]});
  assert.ok(g.deer.every(d=>d.scale>=.86 && d.scale<=1.08));
  assert.ok(new Set(g.deer.map(d=>d.scale)).size>1);
});
test('deer flee from people, zombies and distant noises',()=>{
  for(const source of ['player','zombie','noise']) {
    const g=setup(),d=g.deer[0];
    if(source==='player') g.player.x=16;
    if(source==='zombie') g.enemies=[{id:1,x:16,z:0,y:0,hp:100,speed:0,bite:0}];
    if(source==='noise') g.emitNoise(16,0,30);
    g.tick(.1);
    assert.ok(d.flee>0,source+' triggers flight');
    assert.ok(d.speed>1,source+' increases speed');
  }
});
test('deer settle after the threat disappears',()=>{
  const g=setup(),d=g.deer[0];
  g.emitNoise(16,0,30);g.tick(.1);
  for(let i=0;i<60;i++) g.tick(.1);
  assert.equal(d.flee,0);
});
test('supplied deer model is normalized, animated and reset with the game',async()=>{
  const T=await import('three'),{createDeerVisuals,prepareDeerAsset,DEER_HEIGHT}=await import('../deer-visuals.mjs');
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const fs=require('node:fs'),file=fs.readFileSync(require('node:path').join(__dirname,'../npc/deer.glb'));
  const n=file.readUInt32LE(12),json=JSON.parse(file.toString('utf8',20,20+n));
  for(const key of ['images','textures','samplers','materials','extensionsUsed','extensionsRequired']) delete json[key];
  for(const mesh of json.meshes) for(const p of mesh.primitives) delete p.material;
  let chunk=Buffer.from(JSON.stringify(json));chunk=Buffer.concat([chunk,Buffer.alloc((4-chunk.length%4)%4,32)]);
  const bin=file.subarray(20+n),head=Buffer.alloc(20);head.write('glTF');head.writeUInt32LE(2,4);
  head.writeUInt32LE(20+chunk.length+bin.length,8);head.writeUInt32LE(chunk.length,12);head.writeUInt32LE(0x4e4f534a,16);
  const data=Buffer.concat([head,chunk,bin]);
  const asset=await new Promise((resolve,reject)=>new GLTFLoader().parse(
    data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'',resolve,reject));
  const {template,clips}=prepareDeerAsset(T,asset);
  let mesh;template.traverse(o=>{if(o.morphTargetInfluences) mesh=o;});
  assert.equal(mesh.morphTargetInfluences.length,37);
  assert.ok(Math.abs(new T.Box3().setFromObject(template,true).getSize(new T.Vector3()).y-DEER_HEIGHT)<.02);
  const mixer=new T.AnimationMixer(template);mixer.clipAction(clips[0]).play();mixer.setTime(1);
  assert.ok(mesh.morphTargetInfluences.some(v=>v>0));
  assert.deepEqual(clips.slice(1).map(c=>c.name),['walk','run']);
  mixer.stopAllAction();
  const pose=(clip,time)=>{
    mixer.stopAllAction();mixer.clipAction(clip).reset().play();mixer.setTime(time);
    return mesh.morphTargetInfluences.slice();
  };
  const walk=pose(clips[1],clips[1].duration/8),run=pose(clips[2],clips[2].duration/8);
  assert.ok(walk.slice(20,28).some(v=>v>.9) && run.slice(28,36).some(v=>v>.9));
  assert.ok(!walk.slice(28).some(v=>v>0) && !run.slice(20,28).some(v=>v>0));
  const targets=mesh.geometry.morphAttributes.position;
  const maxStride=target=>{
    let stride=0;
    for(let i=0;i<target.count;i++) stride=Math.max(stride,Math.abs(target.getX(i)));
    return stride;
  };
  assert.ok(maxStride(targets[30])>maxStride(targets[22])*1.5,'Running has a longer stride');
  const scene=new T.Scene(),visuals=createDeerVisuals(T,scene,asset),g=setup();
  const delta=(a,b)=>a-b;
  visuals.update(g,delta);assert.equal(scene.children.length,2);
  g.deer[0].hp=0;g.deer[0].diedAt=0;g.elapsed=1;
  visuals.update(g,delta);
  const corpse=scene.children.find(o=>o.isGroup);
  let deadMesh,eyes;corpse.traverse(o=>{if(o.morphTargetInfluences) deadMesh=o;if(o.name==='closedEyes') eyes=o;});
  assert.equal(deadMesh.morphTargetInfluences.at(-1),1);assert.equal(eyes.visible,true);
  assert.ok(scene.children.some(o=>o.isMesh && o.visible),'Blood pool is visible');
  scene.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(corpse,true),pool=scene.children.find(o=>o.isMesh);
  assert.ok(Math.abs(bounds.min.y-.025)<.02,'The resting body meets the ground');
  const center=bounds.getCenter(new T.Vector3());
  assert.ok(Math.hypot(pool.position.x-center.x,pool.position.z-center.z)<.02,'Body is centered over the pool');
  visuals.update(setup(),delta);assert.equal(scene.children.length,2);
});
