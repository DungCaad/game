const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
async function loadGeometry(name) {
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const f=fs.readFileSync(path.join(__dirname,'..',name)),n=f.readUInt32LE(12);
  const j=JSON.parse(f.toString('utf8',20,20+n));
  for(const key of ['images','textures','samplers','materials','extensionsUsed','extensionsRequired']) delete j[key];
  for(const m of j.meshes) for(const p of m.primitives) delete p.material;
  let json=Buffer.from(JSON.stringify(j));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const bin=f.subarray(20+n),head=Buffer.alloc(20);
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(20+json.length+bin.length,8);
  head.writeUInt32LE(json.length,12);head.writeUInt32LE(0x4e4f534a,16);
  const data=Buffer.concat([head,json,bin]);
  return new Promise((resolve,reject)=>new GLTFLoader().parse(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'',resolve,reject));
}
test('town assets create a shop, school, electrical yard and street props',async()=>{
  const T=await import('three'),{prepareHouses,TOWN_HOUSE_LAYOUT}=await import('../houses.mjs');
  const {createTownProps}=await import('../town.mjs'),scene=new T.Scene();
  const {streetScale}=await import('../town.mjs');
  const cone=streetScale('Object_10',{x:1.7,y:3,z:1.6});
  assert.ok(3*cone<=.72 && 1.7*cone<=.48,'Traffic cones are human-sized');
  const [home,shop,fence,power,guard,street]=await Promise.all([
    'home_1','store_shop','fence','electrical__box','security_room__parking','source_engine_street_objects'
  ].map(n=>loadGeometry('map/'+n+'.glb')));
  const houses=prepareHouses(T,home,scene,{layout:TOWN_HOUSE_LAYOUT});
  const store=prepareHouses(T,shop,scene,{layout:[[25,-12,0,1.15]],regionNames:['Object_10']});
  const props=createTownProps(T,scene,{fence,power,guard,street});
  const {createSurvivalResources}=await import('../survival-resources.mjs');
  const [tree,fire]=await Promise.all(['tree','camp_fire'].map(n=>loadGeometry('map/'+n+'.glb')));
  const resources=createSurvivalResources(T,scene,tree,fire,store);
  assert.equal(resources.containers.length,6,'The shop cabinets are available for looting');
  assert.equal(houses.instances.filter(h=>h.kind==='school').length,2);
  assert.ok(houses.mapShapes.length && store.mapShapes.some(s=>s.kind==='home'));
  assert.ok(store.regions.length && store.instances[0].roofParts.length && store.walls.length);
  assert.ok(props.walls.length>20);
  const {Game}=require('../simulation');
  const game=new Game({walls:[...houses.walls,...store.walls,...props.walls],
    doors:houses.createDoors(),bags:houses.createBags()});
  assert.ok(game.walls.length && game.bags.length);
  store.update({x:25,z:-12},require('../simulation').delta,1);
  assert.ok(store.instances[0].roofParts.every(p=>!p.object.visible));
});
test('supplied explosion model plays once and resets',async()=>{
  const T=await import('three'),{createVehicleEffects}=await import('../vehicle-effects.mjs');
  const asset=await loadGeometry('car/explosion.glb'),scene=new T.Scene(),fx=createVehicleEffects(T,scene);
  fx.setExplosionModel(asset);
  const model=scene.children.find(o=>o.isGroup);
  assert.ok(model && !model.visible);
  fx.update(.08,{hp:0,yaw:0},{x:3,z:5},{id:1});
  assert.ok(model.visible);assert.equal(model.position.x,3);
  fx.update(2,{hp:0,yaw:0},{x:3,z:5},{id:1});
  assert.equal(model.visible,false);fx.reset();assert.equal(model.visible,false);
});
