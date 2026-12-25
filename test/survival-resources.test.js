const test=require('node:test');
const assert=require('node:assert/strict');
const {Game}=require('../simulation');

test('tree meshes are separated while preserving parent transforms',async()=>{
  const T=await import('three'),{separateTreeModels}=await import('../survival-resources.mjs');
  const source=new T.Group(),parent=new T.Group();parent.position.x=10;source.add(parent);
  for(const x of [2,8]) {
    const mesh=new T.Mesh(new T.BoxGeometry(1,4,1));mesh.position.x=x;parent.add(mesh);
  }
  const models=separateTreeModels(T,source);
  assert.equal(models.length,2);
  for(const [i,model] of models.entries()) {
    let count=0;model.scene.traverse(o=>{if(o.isMesh) count++;});
    assert.equal(count,1);
    const center=new T.Box3().setFromObject(model.scene).getCenter(new T.Vector3());
    assert.equal(center.x,[12,18][i]);
  }
});

test('axe impacts record a sway that settles after a short time',async()=>{
  const {treeShakeAngles}=await import('../survival-resources.mjs');
  const g=new Game({trees:[{x:0,z:1.5}]});
  assert.equal(g.chopTree(0,1),true);
  const tree=g.trees[0];
  assert.equal(tree.lastHitAt,g.elapsed);
  assert.equal(tree.hitZ,1);
  const initial=treeShakeAngles(0,0,tree.hitX,tree.hitZ);
  assert.ok(initial.x>0);
  assert.deepEqual(treeShakeAngles(.7,0,0,1),{x:0,z:0});
  assert.deepEqual(treeShakeAngles(NaN,0,undefined,undefined),{x:0,z:0});
});
test('shop cabinets can be looted once and the axe is available from the start',()=>{
  const g=new Game({containers:[{x:0,z:1.5}]});
  assert.equal(g.hasAxe,true);
  assert.equal(g.lootTarget().container,true);
  assert.equal(g.action('loot'),true);
  for(let i=0;i<50;i++) g.tick(.05);
  assert.equal(g.hasAxe,true);assert.ok(g.lootResult);
  assert.equal(g.lootTarget(),null);assert.equal(g.action('loot'),false);
});
test('chopping grants wood and right-click placement consumes it',()=>{
  const wall={ax:-.2,az:1.5,bx:.2,bz:1.5};
  const g=new Game({walls:[wall],trees:[{x:0,z:1.5,wall}]});
  g.hasAxe=true;
  g.setInput({x:0,z:0,aimX:0,aimZ:1,item:'axe',firing:true});
  for(let i=0;i<70;i++) g.tick(.05);
  assert.equal(g.trees[0].felled,true);assert.equal(wall.disabled,true);assert.equal(g.wood,3);
  g.setInput({x:0,z:0,aimX:0,aimZ:1,item:'axe',firing:false});
  g.melee=null;
  assert.equal(g.action('campfire',{x:2,z:0}),true);assert.equal(g.wood,1);
  assert.equal(g.action('campfire',{x:-2,z:0}),false);
});
test('resource visuals use the provided models and cabinet positions',async()=>{
  const T=await import('three'),{createSurvivalResources}=await import('../survival-resources.mjs');
  const asset=()=>({scene:new T.Group()});
  const tree=asset(),fire=asset(),building=new T.Group();
  tree.scene.add(new T.Mesh(new T.BoxGeometry(2,7,2)));
  fire.scene.add(new T.Mesh(new T.BoxGeometry(2,1,2)));
  const cabinet=new T.Mesh(new T.BoxGeometry(1,2,1));cabinet.name='Object_25';cabinet.position.set(3,0,4);building.add(cabinet);
  const scene=new T.Scene(),r=createSurvivalResources(T,scene,tree,fire,{instances:[{object:building}]});
  assert.equal(r.containers.length,1);assert.ok(r.trees.length>80);
  const g=new Game({trees:r.trees,walls:r.walls});g.campfires=[{id:0,x:1,z:2}];
  r.update(g,require('../simulation').delta);
  assert.ok(scene.children.some(o=>o.isPointLight));
});

test('woodland is dense, repeatable and keeps roads and buildings clear',async()=>{
  const {createTreeLayout,TREE_CANOPY_RADIUS}=await import('../survival-resources.mjs');
  const options={shapes:[{points:[[-10,-10],[10,-10],[10,10],[-10,10]]}],
    roads:[[0,30,180,4,0]],props:[{x:-40,z:48,radius:2}]};
  const trees=createTreeLayout(options);
  assert.ok(trees.length>80);
  assert.deepEqual(trees,createTreeLayout(options));
  for(const t of trees) {
    assert.ok(!(Math.abs(t.x)<13 && Math.abs(t.z)<13));
    assert.ok(!(Math.abs(t.x)<93 && Math.abs(t.z-30)<5));
    assert.ok(Math.hypot(t.x+40,t.z-48)>=6);
  }
  for(let i=0;i<trees.length;i++) for(let j=i+1;j<trees.length;j++) {
    const a=trees[i],b=trees[j];
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>=TREE_CANOPY_RADIUS*(a.scale+b.scale)+1.2);
  }
});
