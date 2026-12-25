const test=require('node:test');
const assert=require('node:assert/strict');
const {Game,staminaSpeedFactor}=require('../simulation');

test('continuous running drains stamina and reduces speed, then resting restores it',()=>{
  const g=new Game({cars:[]});
  const move=x=>g.setInput({x,z:0,aimX:0,aimZ:1,item:'hands'});
  move(1);
  for(let i=0;i<100;i++) g.tick(.1);
  assert.ok(g.player.stamina<1);
  const x=g.player.x;g.tick(.1);
  assert.ok(g.player.x-x<.4,'Exhausted movement is slower');
  assert.ok(staminaSpeedFactor(0)<staminaSpeedFactor(100));
  move(0);g.tick(.5);assert.ok(g.player.stamina<1);
  for(let i=0;i<70;i++) g.tick(.1);
  assert.equal(g.player.stamina,100);
});
