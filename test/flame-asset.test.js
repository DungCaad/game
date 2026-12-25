const test=require('node:test');
const assert=require('node:assert/strict');

test('the standalone flame GLB contains only reusable fire frames',async()=>{
  const T=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const {createFlameFactory}=await import('../flame-asset.mjs');
  const fs=require('node:fs'),file=fs.readFileSync(require('node:path').join(__dirname,'../weapons/flame.glb'));
  const n=file.readUInt32LE(12),json=JSON.parse(file.toString('utf8',20,20+n));
  assert.equal(json.materials.length,1);
  assert.ok(json.nodes.every(node=>node.name.startsWith('Flame_')));
  for(const key of ['images','textures','samplers','materials','extensionsUsed','extensionsRequired']) delete json[key];
  for(const mesh of json.meshes) for(const p of mesh.primitives) delete p.material;
  let chunk=Buffer.from(JSON.stringify(json));chunk=Buffer.concat([chunk,Buffer.alloc((4-chunk.length%4)%4,32)]);
  const bin=file.subarray(20+n),head=Buffer.alloc(20);head.write('glTF');head.writeUInt32LE(2,4);
  head.writeUInt32LE(20+chunk.length+bin.length,8);head.writeUInt32LE(chunk.length,12);head.writeUInt32LE(0x4e4f534a,16);
  const data=Buffer.concat([head,chunk,bin]);
  const asset=await new Promise((resolve,reject)=>new GLTFLoader().parse(
    data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'',resolve,reject));
  const factory=createFlameFactory(T,asset),torch=factory.create(.3),fire=factory.create(1.05);
  assert.equal(factory.frameCount,64);
  assert.equal(torch.root.children.filter(c=>c.visible).length,1);
  const initial=torch.root.children.findIndex(c=>c.visible);torch.update(.1);
  assert.notEqual(torch.root.children.findIndex(c=>c.visible),initial);
  assert.equal(fire.root.children.findIndex(c=>c.visible),initial);
  torch.root.traverse(o=>{if(o.isMesh) assert.ok(o.name.startsWith('Flame_'));});
});
