const test=require('node:test');
const assert=require('node:assert/strict');
const {Game,TOOL_DURABILITY}=require('../simulation');

test('tree chopping wears the axe and a depleted tool cannot chop',()=>{
  const g=new Game({trees:[{x:0,z:1.5}]});
  assert.equal(g.chopTree(0,1),true);
  assert.equal(g.toolDurability.axe,TOOL_DURABILITY.axe-1);
  for(let i=0;i<TOOL_DURABILITY.axe;i++) g.wearTool('axe');
  assert.equal(g.hasAxe,false);assert.equal(g.toolDurability.axe,0);
  assert.equal(g.chopTree(0,1),false);
});
