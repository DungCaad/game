const test = require('node:test');
const assert = require('node:assert/strict');
const { Game,DAY_LENGTH } = require('../simulation');

test('survival waves repeat after clearing enemies', () => {
  const game = new Game();
  game.elapsed=DAY_LENGTH-.1;game.tick(.2);
  assert.equal(game.wave,1);
  assert.equal(game.enemies.length,1);
  game.remaining=0;game.enemies=[];
  game.tick(.1);
  assert.equal(game.phase,'waiting');
  game.tick(12.1);
  assert.equal(game.wave,2);
});
test('medkits restore health and are consumed', () => {
  const game=new Game();
  game.player.hp=40;
  assert.equal(game.action('heal'),true);
  assert.equal(game.player.hp,85);
  assert.equal(game.player.medkits,2);
});
test('shots defeat enemies and award points', () => {
  const game=new Game();
  game.enemies=[{id:1,x:10,y:0,z:10,hp:20,heavy:false}];
  game.shots=[{id:2,x:10,y:1.1,z:10,dx:0,dz:0,life:1}];
  game.tick(1/60);
  assert.equal(game.enemies.length,0);
  assert.equal(game.player.kills,1);
  assert.equal(game.score,60);
});
test('player death ends survival', () => {
  const game=new Game();
  game.player.hp=1;
  game.enemies=[{id:1,x:0,y:0,z:0,hp:20,heavy:false,bite:0}];
  game.tick(.37);
  assert.equal(game.phase,'ended');
});
test('driving uses vehicle movement and protects the rider', () => {
  const game=new Game();
  game.driving=true;
  game.setInput({x:1,z:0,aimX:1,aimZ:0,firing:false});
  game.enemies=[{id:1,x:0,y:0,z:0,hp:20,heavy:false,bite:0}];
  game.tick(1/60);
  assert.equal(game.player.x,0);
  assert.equal(game.player.hp,100);
});
