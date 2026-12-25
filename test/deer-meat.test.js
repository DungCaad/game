const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

test('deer carcasses yield meat that can be cooked and eaten',()=>{
  const g=new Game({cars:[]});
  const deer={id:0,x:0,z:2,y:0,hp:20,yaw:0,speed:0,phase:0,wander:0,wanderTime:5,flee:0,scale:1};
  g.deer=[deer];g.shots=[{id:1,x:0,y:1,z:0,dx:0,dz:22,life:1}];
  g.tick(.1);
  assert.equal(deer.hp,0);assert.equal(g.deerCarcasses.length,1);
  g.tick(.6);assert.equal(g.action('loot'),true);
  g.tick(2.3);assert.equal(g.player.rawMeat,2);
  assert.equal(g.action('cook'),false);
  g.campfires.push({x:g.player.x,z:g.player.z});
  assert.equal(g.action('cook'),true);g.tick(4);
  assert.equal(g.player.rawMeat,1);assert.equal(g.player.cookedMeat,1);
  g.player.hunger=30;
  assert.equal(g.action('eatMeat'),true);assert.equal(g.player.hunger,75);
  assert.equal(g.player.cookedMeat,0);
});

test('moving cancels cooking without consuming meat',()=>{
  const g=new Game();g.campfires.push({x:0,z:0});g.player.rawMeat=1;
  assert.equal(g.action('cook'),true);
  g.setInput({x:1,z:0,aimX:0,aimZ:1,item:'hands'});g.tick(.1);
  assert.equal(g.cooking,null);assert.equal(g.player.rawMeat,1);
});
