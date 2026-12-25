const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

test('street objects can be carried, slow movement and be placed again',()=>{
  const g=new Game({cars:[],streetProps:[{x:0,z:1,yaw:0,streetProp:true,axisX:true,
    halfSegment:.4,radius:.2,height:.8}]});
  const prop=g.streetProps[0];
  assert.equal(g.action('bag'),true);
  assert.equal(g.carriedBag,prop);assert.equal(prop.carried,true);
  g.setInput({x:1,z:0,aimX:0,aimZ:10,item:'hands',firing:false});
  g.tick(.1);
  assert.ok(Math.abs(g.player.x-.32)<1e-6);
  assert.equal(g.action('bag'),true);assert.equal(prop.carried,false);
  assert.equal(g.carriedBag,null);assert.ok(prop.z>1);
  assert.ok(Math.abs(Math.hypot(prop.bx-prop.ax,prop.bz-prop.az)-.8)<1e-6);
});

test('street objects cannot be placed through a wall',()=>{
  const g=new Game({cars:[],walls:[{ax:-3,az:1.4,bx:3,bz:1.4}],
    streetProps:[{x:1,z:0,yaw:0,streetProp:true,axisX:true,halfSegment:.4,radius:.2,height:.8}]});
  assert.equal(g.action('bag'),true);
  assert.equal(g.action('bag'),false);
  assert.equal(g.carriedBag,g.streetProps[0]);
});
