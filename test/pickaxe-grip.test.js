const test=require('node:test');
const assert=require('node:assert/strict');

test('pickaxe shaft is anchored in the palm and its head stays across the shaft',async()=>{
  const T=await import('three');
  const {createEquipment}=await import('../equipment.mjs');
  const hero=new T.Group(),hand=new T.Bone();hand.name='mixamorigRightHand_048';hero.add(hand);
  for(const [name,x,y,z] of [['Index1_053',0,.04,.07],['Middle1_057',0,0,.08],['Pinky1_065',0,-.04,.07]]) {
    const bone=new T.Bone();bone.name='mixamorigRightHand'+name;bone.position.set(x,y,z);hand.add(bone);
  }
  const pack={scene:new T.Group()},pick=new T.Group();pick.name='pickaxee';pack.scene.add(pick);
  const shaft=new T.Mesh(new T.CylinderGeometry(.03,.03,1.8));shaft.position.y=.9;pick.add(shaft);
  const head=new T.Mesh(new T.BoxGeometry(2,.1,.1));head.position.y=1.8;pick.add(head);
  const equipment=createEquipment(hero,pack);equipment.select('pickaxe');hero.updateMatrixWorld(true);
  const socket=hand.children.find(o=>o.isGroup),model=socket.getObjectByName('pickaxee');
  const local=p=>socket.worldToLocal(model.localToWorld(new T.Vector3(...p)));
  const grip=local([0,.333,0]),top=local([0,1.8,0]),tip=local([1,1.8,0]);
  assert.ok(grip.length()<.01);
  assert.ok(top.y>.65 && Math.abs(top.x)<.01 && Math.abs(top.z)<.01);
  assert.ok(Math.abs(tip.y-top.y)<.01 && tip.x-top.x>.5);
});

test('the pickaxe swings in the aim plane with its point descending at impact',async()=>{
  const T=await import('three'),{createEquipment}=await import('../equipment.mjs');
  const hero=new T.Group();
  function bone(name,parent,x,y,z) {
    const b=new T.Bone();b.name='mixamorig'+name;b.position.set(x,y,z);parent.add(b);return b;
  }
  const chest=bone('Spine2_04',hero,0,1.3,0);
  const arm=bone('RightArm_046',chest,-.2,0,0);
  const elbow=bone('RightForeArm_047',arm,0,-.28,0);
  bone('RightHand_048',elbow,0,-.25,0);
  const pack={scene:new T.Group()},pick=new T.Group();pick.name='pickaxee';pack.scene.add(pick);
  const shaft=new T.Mesh(new T.CylinderGeometry(.03,.03,1.8));shaft.position.y=.9;pick.add(shaft);
  const head=new T.Mesh(new T.BoxGeometry(1,.1,.1));head.position.y=1.8;pick.add(head);
  hero.updateMatrixWorld(true);
  const equipment=createEquipment(hero,pack);equipment.select('pickaxe');
  const model=hero.getObjectByName('pickaxee');
  for(const age of [0,.10,.20,.30,.40,.50,.65,.75]) {
    equipment.restorePose();hero.updateMatrixWorld(true);
    equipment.poseCarry(0,1);
    equipment.poseStrike({item:'pickaxe',age,duration:.76,aimX:0,aimZ:1,side:1});
    const origin=model.localToWorld(new T.Vector3());
    const axis=v=>model.localToWorld(v).sub(origin).normalize();
    const headDir=axis(new T.Vector3(1,0,0)),shaftDir=axis(new T.Vector3(0,1,0));
    if(age>=.10 && age<=.50)
      assert.ok(Math.abs(headDir.x)<.001 && Math.abs(shaftDir.x)<.001,'No sideways fold');
    assert.ok(Math.abs(headDir.dot(shaftDir))<.001,'Rigid head and shaft');
    if(age===.40) assert.ok(headDir.y<-.8 && shaftDir.z>.8,'Point leads downward at impact');
  }
});
