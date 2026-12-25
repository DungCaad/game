const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');
const {Navigation}=require('../navigation');

test('navigation routes around a wall and across the world seam',()=>{
  const nav=new Navigation((x,z)=>Math.abs(z)<.38 && Math.abs(x)<5);
  nav.update({x:0,z:4},[]);
  const p=nav.waypoint({x:0,z:-4},{x:0,z:4});
  assert.ok(Math.abs(p.x)>.1,'The path turns around the wall');
  nav.update({x:-119,z:0},[]);
  const seam=nav.waypoint({x:119,z:0},{x:-119,z:0});
  assert.ok(seam.x>119 || seam.x< -119,'The path crosses the seam');
});

test('zombies break a door when the alternative route is longer',()=>{
  const door={id:0,group:0,ax:-1,az:0,bx:1,bz:0,closedX:2,closedZ:0,sign:1,angle:0,open:false,hp:10};
  const walls=[{ax:-30,az:0,bx:-1,bz:0},{ax:1,az:0,bx:30,bz:0}];
  const g=new Game({walls,doors:[door]});g.timer=1000;
  Object.assign(g.player,{x:0,z:4});
  g.enemies=[{id:1,x:0,z:-4,y:0,hp:50,speed:2,bite:0}];
  for(let i=0;i<160;i++) g.tick(.05);
  assert.equal(door.hp,0);
  assert.ok(g.enemies[0].z>1,'The zombie continues after breaking the door');
});
