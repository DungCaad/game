const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {readGlb}=require('../scripts/split-characters');

test('each exported character has one complete independent rig',()=>{
  for(let i=1;i<=11;i++) {
    const file=path.join(__dirname,'../rob/individual/character-'+String(i).padStart(2,'0')+'.glb');
    const {json:j}=readGlb(file);
    assert.equal(j.skins.length,1);
    assert.ok(j.skins[0].joints.every(n=>j.nodes[n]));
    assert.ok(j.nodes.some(n=>n.skin===0 && n.mesh!=null));
    assert.ok(j.bufferViews.every(v=>(v.byteOffset||0)+v.byteLength<=j.buffers[0].byteLength));
  }
});

test('a separated character loads with its skeleton',async()=>{
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const file=fs.readFileSync(path.join(__dirname,'../rob/individual/character-01.glb'));
  const n=file.readUInt32LE(12),j=JSON.parse(file.toString('utf8',20,20+n));
  for(const key of ['images','textures','samplers','materials','extensionsUsed','extensionsRequired']) delete j[key];
  for(const m of j.meshes) for(const p of m.primitives) delete p.material;
  let json=Buffer.from(JSON.stringify(j));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const rest=file.subarray(20+n),head=Buffer.alloc(20);
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(20+json.length+rest.length,8);
  head.writeUInt32LE(json.length,12);head.writeUInt32LE(0x4e4f534a,16);
  const data=Buffer.concat([head,json,rest]);
  const asset=await new Promise((resolve,reject)=>new GLTFLoader().parse(
    data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'',resolve,reject));
  let skinned=0;asset.scene.traverse(o=>{if(o.isSkinnedMesh && o.skeleton?.bones.length) skinned++;});
  assert.ok(skinned>0);
});

test('ambient groups have four to eight members',async()=>{
  const {createGroupLayout}=await import('../rob-visuals.mjs');
  const {wallCorrection}=require('../simulation');
  const groups=createGroupLayout([],wallCorrection);
  assert.equal(groups.length,6);
  assert.ok(groups.every(g=>g.length>=4 && g.length<=8));
});
