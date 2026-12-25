const test=require('node:test');
const assert=require('node:assert/strict');
const {Game,WORLD,delta,carDistance}=require('../simulation');

test('a fast moving player cannot pass through a parked car',()=>{
  const game=new Game();Object.assign(game.car,{x:0,z:0,yaw:0});
  Object.assign(game.player,{x:-3,z:0});
  game.move(game.player,6,0);
  assert.ok(game.player.x<0);assert.ok(carDistance(game.player,game.car)>=.35);
});

test('characters cannot pass through each other',()=>{
  const game=new Game();
  const enemy={id:1,x:0,z:0,y:0,hp:50};game.enemies=[enemy];
  Object.assign(game.player,{x:-2,z:0});game.move(game.player,4,0);
  assert.ok(game.player.x<0);
  assert.ok(Math.hypot(delta(game.player.x,enemy.x),delta(game.player.z,enemy.z))>=.69);
});

test('zombies separate from one another and the rotated car',()=>{
  const game=new Game();Object.assign(game.car,{x:0,z:0,yaw:Math.PI/4});
  Object.assign(game.player,{x:20,z:20});
  const a={id:1,x:3,z:0,y:0,hp:50},b={id:2,x:3,z:1,y:0,hp:50};game.enemies=[a,b];
  game.move(a,-5,0);
  assert.ok(carDistance(a,game.car)>=.33);
  assert.ok(Math.hypot(delta(a.x,b.x),delta(a.z,b.z))>=.67);
});

test('collision works across the world seam',()=>{
  const game=new Game();Object.assign(game.car,{x:-WORLD+.2,z:0,yaw:0});
  Object.assign(game.player,{x:WORLD-3,z:0});game.move(game.player,6,0);
  assert.ok(delta(game.player.x,game.car.x)<0);
  assert.ok(carDistance(game.player,game.car)>=.35);
});

test('zombies can attack a driven car from its outside edge',()=>{
  const game=new Game();game.driving=true;
  Object.assign(game.car,{x:0,z:0,yaw:0});Object.assign(game.player,{x:0,z:0});
  game.enemies=[{id:1,x:0,z:2.7,y:0,hp:50,speed:2,bite:0}];
  game.tick(.37);assert.equal(game.car.hp,97);
});

test('a slowly moving car pushes characters out of its solid shape',()=>{
  const game=new Game();game.driving=true;Object.assign(game.car,{x:0,z:0,yaw:0});
  const enemy={id:1,x:0,z:2.65,y:0,hp:50};game.enemies=[enemy];
  assert.equal(game.moveCar(0,.3,1,.3),0);
  assert.ok(carDistance(enemy,game.car)>=.33);assert.equal(enemy.hp,50);
});
