const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

test('sandbags can be carried and placed, slowing movement while carried',()=>{
  const g=new Game({bags:[{x:0,z:1.4,yaw:0}]});
  assert.equal(g.action('bag'),true);assert.ok(g.carriedBag);
  g.setInput({x:1,z:0,aimX:0,aimZ:10,firing:true,item:'gun'});g.tick(.1);
  assert.ok(Math.abs(g.player.x-.32)<.001);assert.equal(g.player.ammo,24);
  assert.equal(g.action('dash'),false);
  assert.equal(g.action('bag'),true);assert.equal(g.carriedBag,null);
  assert.equal(g.bags[0].carried,false);
});

test('sandbags block movement and zombies can break them',()=>{
  const walls=[{ax:-30,az:0,bx:-.8,bz:0},{ax:.8,az:0,bx:30,bz:0}];
  const g=new Game({walls,bags:[{x:0,z:0,yaw:0}]});g.timer=1000;
  assert.equal(g.bags.length,1);g.bags[0].hp=10;
  Object.assign(g.player,{x:0,z:4});
  g.enemies=[{id:1,x:0,z:-4,y:0,hp:50,speed:2,bite:0}];
  for(let i=0;i<160;i++) g.tick(.05);
  assert.equal(g.bags[0].hp,0);assert.ok(g.enemies[0].z>1);
});

test('placing a sandbag inside a wall is rejected',()=>{
  const g=new Game({walls:[{ax:-5,az:1.4,bx:5,bz:1.4}],bags:[{x:1,z:0,yaw:0}]});
  assert.equal(g.action('bag'),true);
  assert.equal(g.action('bag'),false);assert.ok(g.carriedBag);
});
