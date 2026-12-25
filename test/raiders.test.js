const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

function loneRaider(x,z,yaw) {
  const game=new Game({random:()=>.5});
  const raider={id:1,groupId:0,x,y:0,z,yaw,hp:70,maxHp:70,speed:0,alertedUntil:0,
    cooldown:0,attack:null,phase:0,speechUntil:0,alive:true};
  game.raiders=[raider];game.raiderGroups=[[raider]];
  return {game,raider};
}

test('raiders detect players within ten metres in front and two behind',()=>{
  const front=loneRaider(0,9,Math.PI);front.game.tick(.1);
  assert.ok(front.raider.alertedUntil>0);
  const rearFar=loneRaider(0,3,0);rearFar.game.tick(.1);
  assert.equal(rearFar.raider.alertedUntil,0);
  const rearNear=loneRaider(0,1.5,0);rearNear.game.tick(.1);
  assert.ok(rearNear.raider.alertedUntil>0);
});

test('a detected raider shouts through nearby group members and they chase',()=>{
  const {game,raider:a}=loneRaider(0,9,Math.PI);
  const b={...a,id:2,x:3,z:9,alertedUntil:0,speechUntil:0},c={...a,id:3,x:6,z:9,alertedUntil:0,speechUntil:0};
  game.raiders=[a,b,c];game.raiderGroups=[[a,b,c]];game.tick(.1);
  assert.ok([a,b,c].every(r=>r.alertedUntil>0));
  assert.equal(game.raiderSpeech.length,3);
  const z=b.z;for(let i=0;i<10;i++) game.tick(.1);
  assert.ok(b.z<z,'Alerted group members move toward the player');
});

test('raiders stop pursuing once the player is more than fifty metres away',()=>{
  const {game,raider}=loneRaider(0,9,Math.PI);game.tick(.1);
  game.player.x=70;game.tick(.1);
  assert.equal(raider.alertedUntil,0);assert.equal(raider.lastKnown,null);
});

test('raiders can be hit by player attacks and attack back at close range',()=>{
  const {game,raider}=loneRaider(0,1.1,Math.PI);
  game.setInput({x:0,z:0,aimX:0,aimZ:1,item:'gun',firing:true});game.tick(.1);
  assert.equal(raider.hp,43);
  game.setInput({x:0,z:0,aimX:0,aimZ:1,item:'hands',firing:false});
  for(let i=0;i<5;i++) game.tick(.1);
  assert.ok(game.player.hp<100);
});

test('a nearby alerted raider can take and drive an available car',()=>{
  const {game,raider}=loneRaider(7,-3,-Math.PI/2);
  const car=game.cars[0],before={x:car.x,z:car.z};
  game.tick(.1);
  assert.equal(raider.drivingCarId,car.id);
  for(let i=0;i<12;i++) game.tick(.1);
  assert.ok(Math.hypot(car.x-before.x,car.z-before.z)>.5);
});

test('gang members carry several different weapon types',()=>{
  let seed=445;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const game=new Game({random});
  const kinds=new Set(game.raiders.map(r=>r.weapon));
  assert.ok(kinds.size>=4);
  assert.ok(game.raiderGroups.every(group=>group.length>=4 && group.length<=8));
});
