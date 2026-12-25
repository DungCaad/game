const test=require('node:test');
const assert=require('node:assert/strict');
const {Game,WORLD}=require('../simulation');

function body(game,x=0,z=1.5) {
  const c={id:1,x,y:0,z,yaw:0,age:1,vx:0,vz:0};game.corpses.push(c);return c;
}

test('looting takes time, awards an item once, and leaves the body',()=>{
  const game=new Game({random:()=>0});const c=body(game);
  assert.equal(game.action('loot'),true);
  game.tick(1);assert.equal(game.lootResult,null);assert.ok(game.looting);
  game.tick(1.3);assert.equal(game.looting,null);assert.equal(c.looted,true);
  assert.equal(game.player.reserveAmmo,96);assert.equal(game.lootResult.kind,'ammo');
  assert.equal(game.action('loot'),false);assert.equal(game.corpses.length,1);
});

test('moving or pressing Q again cancels looting without a reward',()=>{
  const game=new Game();const c=body(game);
  game.action('loot');game.setInput({x:1,z:0,aimX:0,aimZ:1});game.tick(.1);
  assert.equal(game.looting,null);assert.ok(!c.looted);assert.equal(game.lootResult,null);
  game.player.x=0;game.setInput({x:0,z:0,aimX:0,aimZ:1});
  assert.equal(game.action('loot'),true);assert.equal(game.action('loot'),true);
  assert.equal(game.looting,null);assert.ok(!c.looted);
});

test('loot works across the world seam and rejects distant bodies',()=>{
  const game=new Game();game.player.x=WORLD-1;game.player.z=0;
  body(game,-WORLD+.2,0);
  assert.equal(game.action('loot'),true);
  game.action('loot');game.player.x=0;
  assert.equal(game.action('loot'),false);
});

test('reload consumes the reserve and stops when it is empty',()=>{
  const game=new Game();game.player.ammo=2;game.player.reserveAmmo=5;
  assert.equal(game.action('reload'),true);game.tick(1.5);
  assert.equal(game.player.ammo,7);assert.equal(game.player.reserveAmmo,0);
  assert.equal(game.action('reload'),false);
});
