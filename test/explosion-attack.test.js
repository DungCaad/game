const test=require('node:test');
const assert=require('node:assert/strict');
const {Game,ZOMBIE_ATTACK}=require('../simulation');

test('zombie strike winds up, hits once, and can be dodged',()=>{
  const game=new Game();
  const e={id:1,x:0,z:1,y:0,hp:50,speed:0,bite:0};game.enemies=[e];
  game.tick(.1);assert.ok(e.attack);assert.equal(game.player.hp,100);
  game.tick(ZOMBIE_ATTACK.hit);assert.equal(game.player.hp,88);
  game.tick(.2);assert.equal(game.player.hp,88);
  const dodge=new Game();dodge.enemies=[{...e,attack:null,bite:0}];
  dodge.tick(.1);dodge.setInput({x:1,z:0,aimX:0,aimZ:1});dodge.tick(.4);
  assert.equal(dodge.player.hp,100);
});

test('car explodes once per destruction and repair resets it',()=>{
  const game=new Game();Object.assign(game.player,{x:9,z:-3});game.car.hp=0;
  game.tick(.01);const id=game.carExplosion.id,hp=game.player.hp;
  assert.ok(hp<100);game.tick(.1);assert.equal(game.player.hp,hp);
  assert.equal(game.serviceCar('repair'),true);game.tick(3.6);
  assert.equal(game.car.hp,35);
  game.car.hp=0;game.tick(.01);assert.ok(game.carExplosion.id>id);
});

test('vehicle effects emit smoke with damage and reset cleanly',async()=>{
  const THREE=await import('three');
  const {createVehicleEffects}=await import('../vehicle-effects.mjs');
  const scene=new THREE.Scene(),effects=createVehicleEffects(THREE,scene),pos=new THREE.Vector3();
  const car={hp:100,yaw:0};
  const visible=()=>scene.children.filter(o=>o.isSprite&&o.visible).length;
  effects.update(1,car,pos,null);assert.equal(visible(),0);
  car.hp=45;effects.update(1,car,pos,null);assert.ok(visible()>0);
  car.hp=0;effects.update(.05,car,pos,{id:1});
  assert.ok(scene.children.some(o=>o.isMesh&&o.visible));
  effects.reset();assert.equal(visible(),0);
});
