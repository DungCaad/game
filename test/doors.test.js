const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');
const makeDoor=()=>({id:0,group:0,ax:-1,az:0,bx:1,bz:0,closedX:2,closedZ:0,sign:1,angle:0,open:false,hp:100});

test('doors block movement, swing open and can close again',()=>{
  const door=makeDoor(),g=new Game({doors:[door]});
  Object.assign(g.player,{x:0,z:-2});g.move(g.player,0,4);
  assert.ok(g.player.z<-.35);
  assert.equal(g.toggleDoor(0),true);g.tick(.5);
  assert.ok(door.angle>1.5);assert.ok(Math.abs(door.bz+2)<.01);
  Object.assign(g.player,{x:0,z:-2});g.move(g.player,0,4);assert.ok(g.player.z>1);
  assert.equal(g.toggleDoor(0),true);g.tick(.5);assert.equal(door.angle,0);
  Object.assign(g.player,{x:20,z:20});assert.equal(g.toggleDoor(0),false);
});

test('shots damage a door and broken doors stop blocking',()=>{
  const door=makeDoor(),g=new Game({doors:[door]});
  Object.assign(g.player,{x:0,z:-2});
  g.shots=[{id:1,x:0,y:1,z:-.2,dx:0,dz:22,life:1}];g.tick(.02);
  assert.equal(door.hp,73);g.damageDoor(door,100);assert.equal(door.hp,0);
  g.move(g.player,0,4);assert.ok(g.player.z>1);
});

test('zombies attack closed doors',()=>{
  const door=makeDoor(),walls=[{ax:-30,az:0,bx:-1,bz:0},{ax:1,az:0,bx:30,bz:0}];
  const g=new Game({doors:[door],walls});
  Object.assign(g.player,{x:0,z:3});
  g.enemies=[{id:1,x:0,z:-.7,y:0,hp:50,speed:0,bite:0}];
  g.tick(.4);assert.equal(door.hp,95);
});
