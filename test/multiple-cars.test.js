const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');
test('cars can be selected independently and share carried supplies',()=>{
  const g=new Game();
  assert.ok(g.cars.length>=6);
  const second=g.cars[1];second.hp=45;g.car.fuelCans=1;
  Object.assign(g.player,{x:second.x,z:second.z});
  assert.equal(g.nearestCar(g.player),second);
  assert.equal(g.selectCar(second),true);assert.equal(g.car.hp,45);assert.equal(g.car.fuelCans,1);
  assert.equal(g.serviceCar('repair'),true);
  for(let i=0;i<75;i++) g.tick(.05);
  assert.equal(second.hp,80);assert.equal(g.cars[0].hp,100);
});
test('shots damage the first car they hit even when another car is selected',()=>{
  const g=new Game({cars:[[20,20,0],[0,4,0]]});
  g.shots=[{id:1,x:0,y:1,z:0,dx:0,dz:22,life:1}];g.tick(.25);
  assert.equal(g.cars[0].hp,100);assert.equal(g.cars[1].hp,73);
});
test('cars push each other and explosions remain independent',()=>{
  const g=new Game({cars:[[0,0,0],[0,8,0]]});
  g.driving=true;g.moveCar(0,8,10,1);
  assert.equal(g.carBlocked,false);assert.ok(Math.abs(g.car.z-8)<1e-6);
  assert.ok(g.cars[1].z>12.5);
  g.driving=false;g.cars[0].hp=0;g.cars[1].hp=0;g.tick(.05);
  assert.ok(g.cars[0].explosion && g.cars[1].explosion);
  assert.notEqual(g.cars[0].explosion.id,g.cars[1].explosion.id);
});

test('a collision can push a chain of cars',()=>{
  const g=new Game({cars:[[0,0,0],[0,5,0],[0,10,0]]});
  g.driving=true;g.moveCar(0,2,5,.1);
  assert.equal(g.carBlocked,false);
  assert.ok(g.cars[1].z>5 && g.cars[2].z>10);
});

test('a car trapped against a wall does not pass through it',()=>{
  const g=new Game({cars:[[0,0,0],[0,5,0]],walls:[{ax:-5,az:7.5,bx:5,bz:7.5}]});
  g.driving=true;g.moveCar(0,1,5,.1);
  assert.equal(g.carBlocked,true);
  assert.equal(g.car.z,0);assert.equal(g.cars[1].z,5);
});
