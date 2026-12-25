const test=require('node:test');
const assert=require('node:assert/strict');
const {Game,WORLD,wrap,delta}=require('../simulation');

test('world wraps on both axes in either direction',()=>{
  assert.equal(wrap(WORLD+2),-WORLD+2);
  assert.equal(wrap(-WORLD-2),WORLD-2);
  assert.equal(delta(-WORLD+1,WORLD-1),2);
  const game=new Game();game.player.x=WORLD-1;game.player.z=-WORLD+1;
  game.move(game.player,3,-3);
  assert.ok(Math.abs(delta(game.player.x,-WORLD+2))<1e-8);
  assert.ok(Math.abs(delta(game.player.z,WORLD-2))<1e-8);
});

test('zombies and shots interact across the seam',()=>{
  const game=new Game();game.player.x=WORLD-1;game.player.z=0;
  game.enemies=[{id:1,x:-WORLD+1,z:0,y:0,hp:20,heavy:false,bite:1,speed:2}];
  game.shots=[{id:2,x:WORLD-.2,z:0,y:1.1,dx:22,dz:0,life:1}];
  game.tick(1/15);
  assert.equal(game.player.kills,1);assert.equal(game.corpses.length,1);
});

test('car crosses the seam and can hit a nearby zombie',()=>{
  const game=new Game();game.driving=true;game.car.x=WORLD-1;game.car.z=0;
  game.enemies=[{id:1,x:-WORLD+.5,z:0,y:0,hp:30,heavy:false}];
  assert.equal(game.moveCar(WORLD+1,0,8,.25),1);
  assert.equal(game.car.x,-WORLD+1);assert.equal(game.player.kills,1);
});

test('projectiles originate at the supplied visual muzzle',()=>{
  const game=new Game();
  game.setInput({x:0,z:0,aimX:0,aimZ:10,item:'gun',firing:true,muzzle:{x:1,y:1.5,z:2}});
  game.tick(0);
  assert.equal(game.shots[0].x,1);assert.equal(game.shots[0].y,1.5);assert.equal(game.shots[0].z,2);
  assert.equal(game.lastShot,game.shots[0].id);
});
