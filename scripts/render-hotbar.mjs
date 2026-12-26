// Export the supplied models for offline thumbnail rendering.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createSurvivorModel} from '../survivor-model.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

async function load(file) {
  const data=fs.readFileSync(file),n=data.readUInt32LE(12);
  const j=JSON.parse(data.toString('utf8',20,20+n));
  // Preserve material indices without asking Node to decode images.
  j.materials=(j.materials||[]).map((m,i)=>({name:'material_'+i,
    pbrMetallicRoughness:{baseColorFactor:m.pbrMetallicRoughness?.baseColorFactor||[1,1,1,1]}}));
  for(const key of ['images','textures','samplers','extensionsUsed','extensionsRequired']) delete j[key];
  let json=Buffer.from(JSON.stringify(j));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const bin=data.subarray(20+n),header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);
  header.writeUInt32LE(20+json.length+bin.length,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);
  const buffer=Buffer.concat([header,json,bin]);
  return new Promise((resolve,reject)=>new GLTFLoader().parse(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength),'',resolve,reject));
}
function exportParts(root,handOnly=false) {
  root.updateMatrixWorld(true);
  const parts=[];
  root.traverse(mesh=>{
    if(!mesh.isMesh) return;
    if(mesh.isSkinnedMesh) mesh.skeleton.update();
    const g=mesh.geometry,pos=g.attributes.position,uv=g.attributes.uv,idx=g.index;
    const skin=g.attributes.skinIndex,weights=g.attributes.skinWeight;
    const handBones=handOnly && mesh.skeleton?.bones.map(b=>/RightHand/.test(b.name));
    const included=i=>{
      if(!handOnly) return true;
      if(!skin || !weights || !handBones) return false;
      let w=0;for(let k=0;k<4;k++) if(handBones[skin.getComponent(i,k)]) w+=weights.getComponent(i,k);
      return w>.45;
    };
    const vertices=[],faces=[],remap=new Map();
    function vertex(i) {
      if(remap.has(i)) return remap.get(i);
      const p=new T.Vector3().fromBufferAttribute(pos,i);
      if(mesh.isSkinnedMesh) mesh.applyBoneTransform(i,p);
      p.applyMatrix4(mesh.matrixWorld);
      const n=vertices.length;vertices.push([p.x,p.y,p.z,uv?.getX(i)||0,uv?.getY(i)||0]);remap.set(i,n);return n;
    }
    for(let i=0;i<(idx?idx.count:pos.count);i+=3) {
      const ids=[0,1,2].map(k=>idx?idx.getX(i+k):i+k);
      if(handOnly && ids.filter(included).length<3) continue;
      faces.push(ids.map(vertex));
    }
    const mat=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    const material=Number((mat?.name||'').replace('material_',''))||0;
    if(faces.length) parts.push({vertices,faces,material,color:mat?.userData?.hotbarColor});
  });
  return parts;
}
const pack=await load('weapons/weapons.glb'),shot=await load('weapons/simple_old_shotgun.glb');
const ak=await load('weapons/ak-47.glb'),sniper=await load('weapons/sniper.glb');
pack.scene.updateMatrixWorld(true);
const items={};
for(const [key,name] of Object.entries({gun:'Handgun',pickaxe:'pickaxee',shovel:'Shovel',light:'Torch',chainsaw:'Chainsaw',axe:'Axe'})) {
  const src=pack.scene.getObjectByName(name);
  if(!src) throw new Error('Missing '+name);
  // Copy the world transform onto a parent to retain the source's axes.
  const root=new T.Group(),copy=src.clone(true);copy.matrix.copy(src.matrixWorld);copy.matrixAutoUpdate=false;root.add(copy);
  items[key]={file:'weapons/weapons.glb',parts:exportParts(root)};
}
// Match the in-game hand torch: wooden shaft, wrapped head and two flame layers.
const handTorch=new T.Group();
const torchMaterial=color=>{
  const material=new T.MeshStandardMaterial({color});
  material.userData.hotbarColor=[(color>>16&255)/255,(color>>8&255)/255,(color&255)/255];
  return material;
};
const torchPart=(geometry,color,z)=>{
  const mesh=new T.Mesh(geometry,torchMaterial(color));mesh.rotation.x=Math.PI/2;mesh.position.z=z;handTorch.add(mesh);
};
torchPart(new T.CylinderGeometry(.027,.032,.43,9),0x62452e,.09);
torchPart(new T.CylinderGeometry(.065,.045,.12,10),0x513a2a,.33);
for(const z of [.275,.32,.365]) torchPart(new T.CylinderGeometry(.067,.067,.014,10),0x9b7850,z);
const torchFlame=new T.Group();torchFlame.position.z=.395;handTorch.add(torchFlame);
const torchFire=(color,points)=>new T.Mesh(new T.LatheGeometry(points.map(([x,y])=>new T.Vector2(x,y)),10),torchMaterial(color));
torchFlame.add(torchFire(0xff7320,[[.025,0],[.075,.06],[.06,.13],[.025,.20],[0,.27]]));
torchFlame.add(torchFire(0xffdf70,[[.018,0],[.046,.045],[.032,.11],[0,.18]]));
items.light={file:'weapons/weapons.glb',parts:exportParts(handTorch)};
items.shotgun={file:'weapons/simple_old_shotgun.glb',parts:exportParts(shot.scene)};
items.ak={file:'weapons/ak-47.glb',parts:exportParts(ak.scene)};
items.sniper={file:'weapons/sniper.glb',parts:exportParts(sniper.scene)};
const survivor=await load('main/main.glb'),hero=createSurvivorModel(survivor).root;
hero.traverse(b=>{
  const match=b.isBone && b.name.match(/RightHand(Thumb|Index|Middle|Ring|Pinky)([123])_/);
  if(match) {
    const angle=(match[1]==='Thumb'?[.18,.25,.18]:[.42,.62,.4])[Number(match[2])-1];
    b.quaternion.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),angle));
  }
});
items.hands={file:'main/main.glb',parts:exportParts(hero,true)};
const temp=path.join(os.tmpdir(),'outpost-hotbar-'+process.pid+'.json');
try {
  const requested=new Set(process.argv.slice(2));
  const selected=requested.size?Object.fromEntries(Object.entries(items).filter(([key])=>requested.has(key))):items;
  fs.writeFileSync(temp,JSON.stringify(selected));
  const result=spawnSync('python',['scripts/render-hotbar.py',temp],{stdio:'inherit'});
  if(result.status!==0) throw new Error('Thumbnail rendering failed');
} finally {if(fs.existsSync(temp)) fs.unlinkSync(temp);}
