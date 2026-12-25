const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

test('moving car consumes fuel and can defeat zombies',()=>{
  const game=new Game();game.driving=true;
  game.enemies=[{id:1,x:7,z:-1,y:0,hp:40,heavy:false,bite:1}];
  assert.equal(game.moveCar(7,0,10,.3),1);
  assert.equal(game.enemies[0].hp<=0,true);
  assert.equal(game.player.kills,1);
  assert.equal(game.car.hp,96);
  assert.ok(game.car.fuel<100);
});

test('car supplies require proximity and restore bounded amounts',()=>{
  const game=new Game();game.car.hp=20;game.car.fuel=30;
  assert.equal(game.serviceCar('repair'),false);
  game.player.x=7;game.player.z=-3;
  assert.equal(game.serviceCar('repair'),true);
  assert.equal(game.car.hp,20);game.tick(3.6);
  assert.equal(game.car.hp,55);assert.equal(game.car.repairKits,1);
  assert.equal(game.serviceCar('fuel'),true);
  assert.equal(game.car.fuel,70);assert.equal(game.car.fuelCans,1);
});

test('zombies damage the vehicle while driving',()=>{
  const game=new Game();game.driving=true;
  Object.assign(game.car,{x:0,z:0,yaw:0});
  game.enemies=[{id:1,x:0,z:2.7,y:0,hp:50,heavy:false,bite:0}];
  game.tick(.37);
  assert.equal(game.car.hp,97);assert.equal(game.player.hp,100);
});
