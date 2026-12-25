const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

test('shotgun fires a spread, consumes its own ammo and respects cooldown',()=>{
  const g=new Game({random:()=>.8});
  g.setInput({x:0,z:0,aimX:0,aimZ:10,item:'shotgun',firing:true,muzzle:{x:1,y:1,z:1}});
  g.tick(.01);
  assert.equal(g.shotgunAmmo,5);assert.equal(g.player.ammo,24);
  assert.equal(g.shots.length,7);assert.equal(g.lastShotgun,g.lastShot);
  assert.ok(g.shots.every(s=>s.damage===12 && s.dx>0));
  g.tick(.1);assert.equal(g.shotgunAmmo,5);
});

test('shotgun reload uses reserve and cancels on switching items',()=>{
  const g=new Game();g.shotgunAmmo=2;g.shotgunReserve=3;
  g.setInput({item:'shotgun',firing:false});
  assert.equal(g.action('shotgunReload'),true);g.tick(2.5);
  assert.equal(g.shotgunAmmo,5);assert.equal(g.shotgunReserve,0);
  g.shotgunReserve=4;assert.equal(g.action('shotgunReload'),true);
  g.setInput({item:'hands',firing:false});g.tick(.1);
  assert.equal(g.shotgunReload,0);assert.equal(g.shotgunReserve,4);
});
