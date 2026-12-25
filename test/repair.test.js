const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

test('repair takes time and cancellation preserves the kit',()=>{
  const game=new Game();game.player.x=5;game.player.z=-3;game.car.hp=40;
  assert.equal(game.serviceCar('repair'),true);game.tick(2);
  assert.equal(game.car.hp,40);assert.equal(game.car.repairKits,2);
  game.setInput({x:1,z:0,aimX:7,aimZ:-3});game.tick(.1);
  assert.equal(game.repairing,null);assert.equal(game.car.repairKits,2);
  game.setInput({x:0,z:0,aimX:7,aimZ:-3});
  assert.equal(game.serviceCar('repair'),true);game.tick(3.5);
  assert.equal(game.car.hp,75);assert.equal(game.car.repairKits,1);
});

test('repair cannot start while driving and can be cancelled explicitly',()=>{
  const game=new Game();game.car.hp=30;game.driving=true;
  assert.equal(game.serviceCar('repair'),false);game.driving=false;
  game.player.x=5;game.player.z=-3;
  assert.equal(game.serviceCar('repair'),true);assert.equal(game.cancelRepair(),true);
  game.tick(4);assert.equal(game.car.hp,30);
});
