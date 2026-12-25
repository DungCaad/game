const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {Game,WORLD,delta}=require('../simulation');

test('walls block characters, cars and projectiles while leaving gaps open',()=>{
  const walls=[{ax:-5,az:0,bx:-1,bz:0},{ax:1,az:0,bx:5,bz:0}];
  const game=new Game({walls});Object.assign(game.player,{x:3,z:-2});
  game.move(game.player,0,4);assert.ok(game.player.z<-.35);
  Object.assign(game.player,{x:0,z:-2});game.move(game.player,0,4);assert.ok(game.player.z>1);
  assert.equal(game.blocked(3,1.1,-1,0,2),true);
  assert.equal(game.blocked(0,1.1,-1,0,2),false);
  Object.assign(game.car,{x:3,z:-5,yaw:0});game.driving=true;
  game.moveCar(3,0,5,1);assert.equal(game.carBlocked,true);assert.equal(game.car.z,-5);
});

test('house walls wrap across the world seam',()=>{
  const game=new Game({walls:[{ax:-WORLD+1,az:-4,bx:-WORLD+1,bz:4}]});
  Object.assign(game.player,{x:WORLD-1,z:0});game.move(game.player,4,0);
  assert.ok(delta(game.player.x,-WORLD+1)<-.35);
});

test('the supplied house creates placed instances and wall geometry',async()=>{
  const T=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const {prepareHouses,HOUSE_LAYOUT}=await import('../houses.mjs');
  const f=fs.readFileSync(path.join(__dirname,'../map/home_1.glb')),n=f.readUInt32LE(12);
  const j=JSON.parse(f.toString('utf8',20,20+n));
  for(const key of ['images','textures','samplers','materials','extensionsUsed','extensionsRequired']) delete j[key];
  for(const m of j.meshes) for(const p of m.primitives) delete p.material;
  let chunk=Buffer.from(JSON.stringify(j));chunk=Buffer.concat([chunk,Buffer.alloc((4-chunk.length%4)%4,32)]);
  const bin=f.subarray(20+n),header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);
  header.writeUInt32LE(20+chunk.length+bin.length,8);header.writeUInt32LE(chunk.length,12);header.writeUInt32LE(0x4e4f534a,16);
  const buf=Buffer.concat([header,chunk,bin]);
  const gltf=await new Promise((resolve,reject)=>new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'',resolve,reject));
  const scene=new T.Scene(),houses=prepareHouses(T,gltf,scene);
  assert.equal(houses.instances.length,HOUSE_LAYOUT.length);assert.ok(houses.walls.length>0);
  assert.equal(houses.regions.length,2);
  const doors=houses.createDoors();
  const {Game}=require('../simulation');
  const placed=new Game({walls:houses.walls,doors,bags:houses.createBags()});
  assert.ok(placed.bags.length>=16,'Sandbags are placed around the buildings');
  assert.deepEqual(houses.createBags(),houses.createBags(),'Layout is stable across restarts');
  for(const bag of placed.bags) for(const door of doors) {
    const dx=door.bx-door.ax,dz=door.bz-door.az;
    const t=Math.max(0,Math.min(1,((bag.x-door.ax)*dx+(bag.z-door.az)*dz)/(dx*dx+dz*dz||1)));
    assert.ok(Math.hypot(bag.x-door.ax-t*dx,bag.z-door.az-t*dz)>=3.2-1e-6,
      'Keep entrances clear');
  }
  for(const house of houses.instances) {
    const nearby=placed.bags.filter(b=>Math.hypot(b.x-house.x,b.z-house.z)<30);
    assert.ok(nearby.length>=4,'Each house has scattered bags');
    assert.ok(new Set(nearby.map(b=>Math.floor((Math.atan2(b.z-house.z,b.x-house.x)+Math.PI)/(Math.PI/2)))).size>=2,
      'Bags appear on multiple sides');
  }
  assert.equal(doors.length,HOUSE_LAYOUT.length*4);
  for(const house of houses.instances) assert.equal(house.doorPivots.length,4);
  for(let i=0;i<doors.length;i+=2) {
    const a=doors[i],b=doors[i+1];
    assert.ok(Math.hypot(a.ax-b.ax,a.az-b.az)>Math.hypot(a.bx-b.bx,a.bz-b.bz));
    assert.equal(a.sign,-b.sign);
  }
  doors[0].angle=Math.PI/2;doors[1].hp=0;houses.updateDoors(doors);
  assert.equal(houses.instances[0].doorPivots[0].rotation.y,Math.PI/2);
  assert.equal(houses.instances[0].doorPivots[1].visible,false);
  const first=houses.instances[0],region=houses.regions[0];
  const local=region.getCenter(new T.Vector3()).multiplyScalar(first.scale);
  const inside={x:first.x+local.x,z:first.z+local.z};
  houses.update(inside,delta,1);
  assert.deepEqual(first.opacity,[0,0]);
  assert.ok(first.roofParts.every(p=>!p.object.visible && !p.object.castShadow),
    'All roof sections disappear immediately inside the house');
  assert.ok(first.roofParts.some(p=>p.region===0));
  houses.update({x:0,z:0},delta,1);
  assert.ok(first.opacity[0]>.99);
  assert.ok(first.roofParts.every(p=>p.object.visible && p.object.castShadow),
    'The roof reappears outside');
  const behind={x:first.x+(region.min.x-3)*first.scale,z:first.z+local.z,y:0};
  const camera={x:first.x+local.x,z:behind.z,y:9};
  houses.update(behind,delta,1,camera);
  assert.ok(first.fade<.13,'A house between the camera and player fades');
  assert.ok(first.materials.every(m=>m.material.opacity<=.13),'Walls and roof fade together');
  houses.update(behind,delta,1,{x:behind.x-6,z:behind.z,y:9});
  assert.ok(first.fade>.99,'The house becomes opaque when it no longer blocks the view');
  houses.update({x:WORLD-1,z:0},delta);
  for(const {object} of houses.instances) assert.ok(Math.abs(object.position.x-(WORLD-1))<=WORLD);
});
