const test=require('node:test');
const assert=require('node:assert/strict');
const {Game,SAW_TANK,SAW_CAN_LIMIT}=require('../simulation');

test('chainsaw consumes fuel only while running and stops when empty',()=>{
  const g=new Game();g.setInput({x:0,z:0,aimX:0,aimZ:5,item:'chainsaw',firing:true});
  g.tick(2);assert.equal(g.sawFuel,SAW_TANK-2);assert.equal(g.sawRunning,true);
  g.tick(30);assert.equal(g.sawFuel,0);g.tick(.1);assert.equal(g.sawRunning,false);
  g.setInput({x:0,z:0,aimX:0,aimZ:5,item:'chainsaw',firing:false});
  assert.equal(g.action('sawReload'),true);g.tick(1);assert.equal(g.sawCans,1);
  g.tick(.9);assert.equal(g.sawFuel,SAW_TANK);assert.equal(g.sawCans,0);
});

test('chainsaw fuel cans are limited and running saw damages nearby targets',()=>{
  const g=new Game({random:()=>.999});g.sawCans=SAW_CAN_LIMIT;
  const corpse={id:5};g.collectLoot(corpse);assert.equal(g.sawCans,SAW_CAN_LIMIT);
  g.sawCans=0;g.collectLoot({id:6});assert.equal(g.sawCans,1);
  g.enemies=[{id:1,x:0,z:1.5,y:0,hp:50,speed:0,bite:10}];
  g.setInput({x:0,z:0,aimX:0,aimZ:5,item:'chainsaw',firing:true});g.tick(.05);
  assert.equal(g.enemies[0].hp,36);
});

test('chainsaw uses the supplied model and vibrates while running',async()=>{
  const T=await import('three'),{createChainsaw}=await import('../chainsaw.mjs');
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const fs=require('node:fs'),path=require('node:path');
  const file=fs.readFileSync(path.join(__dirname,'../weapons/weapons.glb')),n=file.readUInt32LE(12);
  const json=JSON.parse(file.toString('utf8',20,20+n));
  for(const k of ['images','textures','samplers','materials','extensionsUsed','extensionsRequired']) delete json[k];
  for(const mesh of json.meshes) for(const p of mesh.primitives) delete p.material;
  let chunk=Buffer.from(JSON.stringify(json));chunk=Buffer.concat([chunk,Buffer.alloc((4-chunk.length%4)%4,32)]);
  const bin=file.subarray(20+n),header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);
  header.writeUInt32LE(20+chunk.length+bin.length,8);header.writeUInt32LE(chunk.length,12);header.writeUInt32LE(0x4e4f534a,16);
  const data=Buffer.concat([header,chunk,bin]);
  const pack=await new Promise((resolve,reject)=>new GLTFLoader().parse(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'',resolve,reject));
  const saw=createChainsaw(T,pack);saw.root.updateMatrixWorld(true);
  assert.ok(saw.root.getObjectByName('Chainsaw_g1_mesh_17875_0'));
  const size=new T.Box3().setFromObject(saw.root,true).getSize(new T.Vector3());
  assert.ok(Math.abs(size.z-.85)<.01 && size.z>size.y);
  const before=saw.root.children[0].position.x;saw.animate(.2);
  assert.notEqual(saw.root.children[0].position.x,before);
});
