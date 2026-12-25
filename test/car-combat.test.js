const test=require('node:test');
const assert=require('node:assert/strict');
const {Game,WORLD}=require('../simulation');

test('a projectile hits the rotated car and cannot reach a zombie behind it',()=>{
  const g=new Game();Object.assign(g.car,{x:0,z:4,yaw:Math.PI/2});
  g.enemies=[{id:1,x:0,z:7,y:0,hp:50,speed:0,bite:10}];
  g.shots=[{id:2,x:0,y:1.1,z:0,dx:0,dz:22,life:1}];g.tick(.4);
  assert.equal(g.car.hp,73);assert.equal(g.enemies[0].hp,50);
  assert.equal(g.shots.length,0);assert.ok(g.carImpact);
});

test('melee and chainsaw damage the car before targets behind it',()=>{
  for(const item of ['hands','chainsaw']) {
    const g=new Game();Object.assign(g.car,{x:0,z:3,yaw:0});
    g.enemies=[{id:1,x:0,z:6,y:0,hp:50,speed:0,bite:10}];
    g.setInput({x:0,z:0,aimX:0,aimZ:10,item,firing:true});g.tick(.25);
    assert.equal(g.car.hp,item==='hands'?85:86);assert.equal(g.enemies[0].hp,50);
  }
});

test('walls and nearer zombies intercept shots before the car',()=>{
  const g=new Game({walls:[{ax:-4,az:2,bx:4,bz:2}]});
  Object.assign(g.car,{x:0,z:6,yaw:0});
  g.shots=[{id:1,x:0,y:1.1,z:0,dx:0,dz:22,life:1}];g.tick(.4);
  assert.equal(g.car.hp,100);
  const h=new Game();Object.assign(h.car,{x:0,z:6,yaw:0});
  h.enemies=[{id:2,x:0,z:1.5,y:0,hp:50,speed:0,bite:10}];
  h.shots=[{id:3,x:0,y:1.1,z:0,dx:0,dz:22,life:1}];h.tick(.4);
  assert.equal(h.car.hp,100);assert.equal(h.enemies[0].hp,23);
});

test('car impacts work across the world seam and destruction explodes once',()=>{
  const g=new Game();Object.assign(g.car,{x:0,z:-WORLD+1,yaw:0,hp:20});
  g.shots=[{id:1,x:0,y:1.1,z:WORLD-4,dx:0,dz:22,life:1}];g.tick(.3);
  assert.equal(g.car.hp,0);assert.ok(g.carExplosion);const id=g.carExplosion.id;
  g.tick(.1);assert.equal(g.carExplosion.id,id);
});
