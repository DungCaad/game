// Run once with: node scripts/extract-flame.mjs
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const rootDir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const input=fs.readFileSync(path.join(rootDir,'weapons/fire.glb'));
const jsonSize=input.readUInt32LE(12),original=JSON.parse(input.toString('utf8',20,20+jsonSize));
// Parse geometry without decoding textures in Node. The original image bytes are copied below.
const stripped=structuredClone(original);
for(const key of ['images','textures','samplers','materials','extensionsUsed','extensionsRequired']) delete stripped[key];
for(const mesh of stripped.meshes) for(const p of mesh.primitives) delete p.material;
function packGLB(json,bin) {
  let text=Buffer.from(JSON.stringify(json));text=Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,32)]);
  bin=Buffer.concat([bin,Buffer.alloc((4-bin.length%4)%4)]);
  const header=Buffer.alloc(20),chunk=Buffer.alloc(8);
  header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+text.length+bin.length,8);
  header.writeUInt32LE(text.length,12);header.writeUInt32LE(0x4e4f534a,16);
  chunk.writeUInt32LE(bin.length);chunk.writeUInt32LE(0x004e4942,4);
  return Buffer.concat([header,text,chunk,bin]);
}
const clean=packGLB(stripped,input.subarray(28+jsonSize));
const asset=await new Promise((resolve,reject)=>new GLTFLoader().parse(
  clean.buffer.slice(clean.byteOffset,clean.byteOffset+clean.byteLength),'',resolve,reject));
asset.scene.updateMatrixWorld(true);
const tracks=new Map(asset.animations.flatMap(c=>c.tracks).filter(t=>t.name.endsWith('.scale'))
  .map(t=>[t.name.slice(0,-6),t]));
const frames=[];
for(let i=1;i<=64;i++) {
  const name='Feu'+String(i).padStart(2,'0'),source=asset.scene.getObjectByName(name);
  if(!source) throw new Error('Missing '+name);
  const copy=source.clone(true),holder=new T.Group();
  holder.matrix.copy(source.parent.matrixWorld);holder.matrixAutoUpdate=false;holder.add(copy);
  const track=tracks.get(name);
  if(track) {
    let best=0,peak=-Infinity;
    for(let k=0;k<track.values.length;k+=3) {
      const v=track.values[k]*track.values[k+1]*track.values[k+2];
      if(v>peak) {peak=v;best=k;}
    }
    copy.scale.fromArray(track.values,best);
  }
  holder.updateMatrixWorld(true);
  const box=new T.Box3().setFromObject(holder,true),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
  const frame=new T.Group(),shift=new T.Group();
  frame.scale.setScalar(1/size.y);shift.position.set(-center.x,-box.min.y,-center.z);
  frame.add(shift);shift.add(holder);frame.updateMatrixWorld(true);
  let mesh;frame.traverse(o=>{if(o.isMesh) mesh=o;});
  if(!mesh) throw new Error('No mesh in '+name);
  frames.push(mesh);
}
const views=[],accessors=[],parts=[];let offset=0;
function addBytes(bytes,target) {
  const pad=(4-offset%4)%4;if(pad) {parts.push(Buffer.alloc(pad));offset+=pad;}
  const index=views.length;views.push({buffer:0,byteOffset:offset,byteLength:bytes.length,...(target?{target}:{})});
  parts.push(bytes);offset+=bytes.length;return index;
}
function accessor(array,type,componentType,componentCount,target,withBounds=false) {
  const bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength),bufferView=addBytes(bytes,target);
  const item={bufferView,componentType,count:array.length/componentCount,type};
  if(withBounds) {
    item.min=Array(componentCount).fill(Infinity);item.max=Array(componentCount).fill(-Infinity);
    for(let i=0;i<array.length;i++) {const k=i%componentCount;item.min[k]=Math.min(item.min[k],array[i]);item.max[k]=Math.max(item.max[k],array[i]);}
  }
  accessors.push(item);return accessors.length-1;
}
const meshes=[],nodes=[],normalMatrix=new T.Matrix3(),v=new T.Vector3();
for(const [i,mesh] of frames.entries()) {
  const geo=mesh.geometry,p=geo.attributes.position,n=geo.attributes.normal,uv=geo.attributes.uv;
  normalMatrix.getNormalMatrix(mesh.matrixWorld);
  const positions=new Float32Array(p.count*3),normals=new Float32Array(p.count*3),uvs=new Float32Array(p.count*2);
  for(let k=0;k<p.count;k++) {
    v.fromBufferAttribute(p,k).applyMatrix4(mesh.matrixWorld).toArray(positions,k*3);
    v.fromBufferAttribute(n,k).applyNormalMatrix(normalMatrix).toArray(normals,k*3);
    uvs[k*2]=uv.getX(k);uvs[k*2+1]=uv.getY(k);
  }
  const indices=Uint16Array.from({length:geo.index.count},(_,k)=>geo.index.getX(k));
  meshes.push({primitives:[{attributes:{
    POSITION:accessor(positions,'VEC3',5126,3,34962,true),
    NORMAL:accessor(normals,'VEC3',5126,3,34962),
    TEXCOORD_0:accessor(uvs,'VEC2',5126,2,34962)
  },indices:accessor(indices,'SCALAR',5123,1,34963),material:0}]});
  nodes.push({name:'Flame_'+String(i+1).padStart(2,'0'),mesh:i,scale:i?[0,0,0]:[1,1,1]});
}
// Copy only the two fire textures and their image data.
const binStart=28+jsonSize,images=[];
for(const oldIndex of [4,5]) {
  const image=original.images[original.textures[oldIndex].source],view=original.bufferViews[image.bufferView];
  const bytes=input.subarray(binStart+(view.byteOffset||0),binStart+(view.byteOffset||0)+view.byteLength);
  images.push({bufferView:addBytes(bytes),mimeType:image.mimeType});
}
const material=structuredClone(original.materials[3]);
material.pbrMetallicRoughness.baseColorTexture.index=0;material.emissiveTexture.index=1;
const times=Float32Array.from({length:65},(_,i)=>i/30);
const timeAccessor=accessor(times,'SCALAR',5126,1,undefined,true),samplers=[],channels=[];
for(let i=0;i<64;i++) {
  const scales=new Float32Array(65*3);
  for(let f=0;f<=64;f++) if(f%64===i) scales.set([1,1,1],f*3);
  samplers.push({input:timeAccessor,output:accessor(scales,'VEC3',5126,3),interpolation:'STEP'});
  channels.push({sampler:i,target:{node:i,path:'scale'}});
}
const output={asset:{version:'2.0',generator:'Outpost flame extraction'},scene:0,
  scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,materials:[material],images,
  textures:[{sampler:0,source:0},{sampler:0,source:1}],samplers:[original.samplers[1]],
  extensionsUsed:original.extensionsUsed,animations:[{name:'Flame',samplers,channels}],
  accessors,bufferViews:views,buffers:[{byteLength:offset}]};
const destination=path.join(rootDir,'weapons/flame.glb');
fs.writeFileSync(destination,packGLB(output,Buffer.concat(parts)));
console.log('Exported',destination,fs.statSync(destination).size,'bytes');
