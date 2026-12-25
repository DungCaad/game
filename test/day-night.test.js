const test=require('node:test');
const assert=require('node:assert/strict');
const {Game,worldClock,DAY_LENGTH,NIGHT_LENGTH}=require('../simulation');

test('daylight fades at sunset and sunrise',()=>{
  const cycle=DAY_LENGTH+NIGHT_LENGTH;
  assert.equal(worldClock(0).daylight,1);
  assert.ok(worldClock(DAY_LENGTH-5).daylight>0 && worldClock(DAY_LENGTH-5).daylight<1);
  assert.equal(worldClock(DAY_LENGTH).night,true);
  assert.equal(worldClock(DAY_LENGTH+5).daylight,0);
  assert.equal(worldClock(cycle).daylight,0);
  assert.equal(worldClock(cycle+15).daylight,1);
});

test('zombies spawn only at night and remain alive during the day',()=>{
  const g=new Game();g.tick(20);
  assert.equal(g.wave,0);assert.equal(g.enemies.length,0);assert.equal(g.spawnEnemy(),false);
  g.elapsed=DAY_LENGTH-.01;g.tick(.02);
  assert.equal(g.wave,1);assert.equal(g.enemies.length,1);
  const remaining=g.remaining;
  g.elapsed=DAY_LENGTH+NIGHT_LENGTH;g.tick(.1);
  assert.equal(g.remaining,remaining);assert.equal(g.enemies.length,1);
  assert.equal(g.spawnEnemy(),false);
});
