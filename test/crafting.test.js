const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

test('zombie loot can contain a shovel and cloth bags',()=>{
  const shovel=new Game({random:()=>.66});shovel.collectLoot({});
  assert.equal(shovel.lootResult.kind,'shovel');assert.equal(shovel.hasShovel,true);
  const cloth=new Game({random:()=>.8});cloth.collectLoot({});
  assert.equal(cloth.lootResult.kind,'clothBag');assert.equal(cloth.clothBags,1);
});

test('digging and crafting take time and produce a carried sandbag',()=>{
  const g=new Game();g.hasShovel=true;g.clothBags=1;
  g.setInput({x:0,z:0,aimX:0,aimZ:4,item:'shovel'});
  assert.equal(g.action('craftBag'),false);
  assert.equal(g.action('dig'),true);g.tick(1);assert.equal(g.sand,0);
  g.tick(.9);assert.equal(g.sand,1);
  assert.equal(g.action('craftBag'),true);g.tick(2);
  assert.equal(g.clothBags,1);assert.equal(g.carriedBag,null);
  g.tick(1.3);assert.equal(g.clothBags,0);assert.equal(g.sand,0);
  assert.ok(g.carriedBag && g.bags.includes(g.carriedBag));
  assert.equal(g.action('bag'),true);assert.equal(g.carriedBag,null);
});

test('moving cancels work without consuming materials',()=>{
  const g=new Game();g.hasShovel=true;g.clothBags=1;g.sand=1;
  g.setInput({x:0,z:0,aimX:0,aimZ:4,item:'shovel'});
  assert.equal(g.action('craftBag'),true);
  g.setInput({x:1,z:0,aimX:0,aimZ:4,item:'shovel'});g.tick(.1);
  assert.equal(g.crafting,null);assert.equal(g.clothBags,1);assert.equal(g.sand,1);
});
