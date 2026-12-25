const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

test('hunger and hydration drain over time and empty bars damage health',()=>{
  const g=new Game();
  g.tick(6);
  assert.ok(Math.abs(g.player.hunger-(100-6/9))<1e-6);
  assert.equal(g.player.hydration,99);
  g.player.hunger=0;g.player.hydration=0;
  g.tick(1);assert.equal(g.player.hp,96.5);
});

test('food and water restore their bars and consume one supply',()=>{
  const g=new Game(),p=g.player;
  assert.equal(g.action('eat'),false);assert.equal(g.action('drink'),false);
  p.hunger=40;p.hydration=80;
  assert.equal(g.action('eat'),true);assert.equal(p.hunger,75);assert.equal(p.rations,1);
  assert.equal(g.action('drink'),true);assert.equal(p.hydration,100);assert.equal(p.waterBottles,1);
  p.rations=0;assert.equal(g.action('eat'),false);
});

test('shop cabinets provide supplies and respect carrying limits',()=>{
  const g=new Game({random:()=>0});
  g.collectLoot({container:true});
  assert.equal(g.lootResult.kind,'food');assert.equal(g.player.rations,3);
  g.player.rations=6;g.collectLoot({container:true});
  assert.equal(g.lootResult.kind,'water');assert.equal(g.player.waterBottles,3);
});
