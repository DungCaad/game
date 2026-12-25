// Extract the convenience shop from the supplied Sketchfab GLB.
// The source remains untouched. Object numbers correspond to this specific model.
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const input=fs.readFileSync(path.join(root,'map/store.glb'));
const jsonLength=input.readUInt32LE(12);
const source=JSON.parse(input.toString('utf8',20,20+jsonLength));
const binaryStart=20+jsonLength+8;
const binary=input.subarray(binaryStart);
if(source.extensionsUsed?.length || source.skins?.length || source.animations?.length)
  throw new Error('Unexpected GLB features; review the extraction first.');

// Exclude the adjacent building, road and outdoor planters.
const excluded=new Set([3,4,6,7,8,9,11,13,14,15,16,20,33,34,35,36,37,38,39,47,56,57,60,61,62,63]);
const selected=new Set();
for(let i=2;i<=72;i++) if(!excluded.has(i)) selected.add(i);
for(const i of [78,79,80,81,82,86,87,88,89,90,91,92,93,94,95,97,98,99,100,101,102,103,104,105,106,107,111])
  selected.add(i);
const output={asset:source.asset,scene:0,scenes:[{nodes:[0]}],nodes:[],meshes:[],
  materials:[],textures:[],images:[],samplers:[],accessors:[],bufferViews:[],buffers:[]};
const maps=Object.fromEntries(['mesh','material','texture','image','sampler','accessor','view']
  .map(k=>[k,new Map()]));
const chunks=[];let byteLength=0;
function memo(kind,index,build) {
  const map=maps[kind];
  if(map.has(index)) return map.get(index);
  const result=build(index);map.set(index,result);return result;
}
function view(i) {return memo('view',i,()=>{
  const v=source.bufferViews[i];
  if(v.buffer!==0) throw new Error('Unexpected buffer');
  const data=binary.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength);
  const padding=(4-byteLength%4)%4;
  if(padding) {chunks.push(Buffer.alloc(padding));byteLength+=padding;}
  const copy={...v,buffer:0,byteOffset:byteLength};
  chunks.push(data);byteLength+=data.length;
  return output.bufferViews.push(copy)-1;
});}
function accessor(i) {return memo('accessor',i,()=>{
  const a=structuredClone(source.accessors[i]);
  if(a.bufferView!==undefined) a.bufferView=view(a.bufferView);
  if(a.sparse) {a.sparse.indices.bufferView=view(a.sparse.indices.bufferView);
    a.sparse.values.bufferView=view(a.sparse.values.bufferView);}
  return output.accessors.push(a)-1;
});}
function image(i) {return memo('image',i,()=>{
  const a={...source.images[i]};
  if(a.bufferView===undefined) throw new Error('Expected embedded image');
  a.bufferView=view(a.bufferView);return output.images.push(a)-1;
});}
function texture(i) {return memo('texture',i,()=>{
  const t={...source.textures[i]};t.source=image(t.source);
  if(t.sampler!==undefined) t.sampler=memo('sampler',t.sampler,
    n=>output.samplers.push(source.samplers[n])-1);
  return output.textures.push(t)-1;
});}
function material(i) {return memo('material',i,()=>{
  const m=structuredClone(source.materials[i]);
  function visit(o) {
    for(const [key,v] of Object.entries(o)) if(v && typeof v==='object') {
      if(/Texture$/.test(key) && v.index!==undefined) v.index=texture(v.index);
      else visit(v);
    }
  }
  visit(m);return output.materials.push(m)-1;
});}
function mesh(i) {return memo('mesh',i,()=>{
  const m=structuredClone(source.meshes[i]);
  for(const p of m.primitives) {
    for(const key of Object.keys(p.attributes)) p.attributes[key]=accessor(p.attributes[key]);
    if(p.indices!==undefined) p.indices=accessor(p.indices);
    if(p.material!==undefined) p.material=material(p.material);
    for(const target of p.targets||[]) for(const key of Object.keys(target)) target[key]=accessor(target[key]);
  }
  return output.meshes.push(m)-1;
});}
output.nodes.push({...source.nodes[0],children:[1]});
const children=[];
output.nodes.push({...source.nodes[1],children});
for(const node of source.nodes.slice(2)) {
  const match=/^Object_(\d+)$/.exec(node.name||'');
  if(!match || !selected.has(Number(match[1])) || node.mesh===undefined) continue;
  const copy={...node,mesh:mesh(node.mesh)};
  children.push(output.nodes.push(copy)-1);
}
if(children.length<40) throw new Error('Shop objects were not found as expected.');
output.buffers=[{byteLength}];
for(const key of ['samplers','images','textures','materials']) if(!output[key].length) delete output[key];
let json=Buffer.from(JSON.stringify(output));
json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
let bin=Buffer.concat(chunks);
bin=Buffer.concat([bin,Buffer.alloc((4-bin.length%4)%4)]);
const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);
header.writeUInt32LE(28+json.length+bin.length,8);header.writeUInt32LE(json.length,12);
header.writeUInt32LE(0x4e4f534a,16);
const binHeader=Buffer.alloc(8);binHeader.writeUInt32LE(bin.length,0);binHeader.writeUInt32LE(0x004e4942,4);
const result=Buffer.concat([header,json,binHeader,bin]);
fs.writeFileSync(path.join(root,'map/store_shop.glb'),result);
console.log('Extracted',children.length,'shop objects,',Math.round(result.length/1024),'KiB');
