const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

for(const [item,damage,hit] of [['hands',15,.24],['pickaxe',38,.40],['shovel',30,.36],['light',22,.29]]) {
  test(`${item} hits once at the impact point`,()=>{
    const game=new Game();
    if(item==='shovel') game.hasShovel=true;
    game.enemies=[{id:1,x:0,y:0,z:1,hp:100,heavy:false,bite:10,speed:0}];
    game.setInput({x:0,z:0,aimX:0,aimZ:5,item,firing:true});
    game.tick(.1);assert.equal(game.enemies[0].hp,100);
    game.tick(hit);assert.equal(game.enemies[0].hp,100-damage);
    game.setInput({x:0,z:0,aimX:0,aimZ:5,item,firing:false});
    game.tick(.05);assert.equal(game.enemies[0].hp,100-damage);
  });
}

test('reload completes after its animation interval',()=>{
  const game=new Game();game.player.ammo=3;
  assert.equal(game.action('reload'),true);
  game.tick(1);assert.equal(game.player.ammo,3);assert.ok(game.reload>0);
  game.tick(.41);assert.equal(game.player.ammo,24);assert.equal(game.reload,0);
});
