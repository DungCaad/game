const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

test('a defeated zombie leaves a body and blood for 60 seconds',()=>{
  const game=new Game();
  game.enemies=[{id:1,x:3,y:0,z:4,hp:20,heavy:false,bite:1}];
  game.shots=[{id:2,x:3,y:1.1,z:4,dx:0,dz:0,life:1}];
  game.tick(1/60);
  assert.equal(game.corpses.length,1);assert.equal(game.stains.length,1);
  game.tick(59.9);
  assert.equal(game.corpses.length,1);assert.equal(game.stains.length,1);
  game.tick(.2);
  assert.equal(game.corpses.length,0);assert.equal(game.stains.length,0);
});

test('a surviving rammed zombie falls and cannot attack until it rises',()=>{
  const game=new Game();game.driving=true;
  game.enemies=[{id:1,x:7,y:0,z:-2,hp:150,heavy:true,bite:0,speed:2}];
  game.moveCar(7,0,5,.2);
  const enemy=game.enemies[0];
  assert.ok(enemy.fallLeft>0);assert.equal(game.stains.length,1);
  const hp=game.car.hp;
  game.tick(.1);
  assert.ok(enemy.fallLeft<2.4);assert.equal(game.car.hp,hp);
  assert.equal(game.corpses.length,0);
});
