const test=require('node:test');
const assert=require('node:assert/strict');
test('axe blade sweeps horizontally across the aim direction',async()=>{
  const T=await import('three'),{createEquipment}=await import('../equipment.mjs');
  const hero=new T.Group();
  function bone(name,parent,x,y,z) {
    const b=new T.Bone();b.name='mixamorig'+name;b.position.set(x,y,z);parent.add(b);return b;
  }
  const chest=bone('Spine2_04',hero,0,1.3,0),arm=bone('RightArm_046',chest,-.2,0,0);
  const fore=bone('RightForeArm_047',arm,0,-.28,0);
  bone('RightHand_048',fore,0,-.25,0);
  const pack={scene:new T.Group()},axe=new T.Group();axe.name='Axe';pack.scene.add(axe);
  const handle=new T.Mesh(new T.CylinderGeometry(.03,.03,1));handle.position.y=.5;axe.add(handle);
  const blade=new T.Mesh(new T.BoxGeometry(.4,.2,.08));blade.position.set(.1,.9,0);axe.add(blade);
  const equipment=createEquipment(hero,pack);equipment.select('axe');
  const model=hero.getObjectByName('Axe'),direction=()=> {
    const origin=model.localToWorld(new T.Vector3());
    return new T.Vector3(0,1,0).applyQuaternion(model.getWorldQuaternion(new T.Quaternion()));
  };
  const samples=[];
  for(const age of [.20,.40]) {
    equipment.restorePose();hero.updateMatrixWorld(true);equipment.poseCarry(0,1);
    equipment.poseStrike({item:'axe',age,duration:.76,side:1,aimX:0,aimZ:1});
    samples.push(direction());
  }
  assert.ok(samples[0].x<-.7 && samples[1].x>.7,'The swing crosses from side to side');
  assert.ok(samples.every(v=>Math.abs(v.y)<.2),'The shaft stays nearly horizontal');
});

test('axe wind-up moves the shoulder and hand back before the follow-through',async()=>{
  const T=await import('three'),{createEquipment}=await import('../equipment.mjs');
  const hero=new T.Group();
  function bone(name,parent,x,y,z) {
    const b=new T.Bone();b.name='mixamorig'+name;b.position.set(x,y,z);parent.add(b);return b;
  }
  const chest=bone('Spine2_04',hero,0,1.3,0),arm=bone('RightArm_046',chest,-.2,0,0);
  const fore=bone('RightForeArm_047',arm,0,-.28,0);
  const hand=bone('RightHand_048',fore,0,-.25,0);
  const pack={scene:new T.Group()},axe=new T.Group();axe.name='Axe';pack.scene.add(axe);
  axe.add(new T.Mesh(new T.BoxGeometry(.3,.8,.08)));
  const equipment=createEquipment(hero,pack);equipment.select('axe');
  const samples=[];
  for(const age of [.20,.40]) {
    equipment.restorePose();hero.updateMatrixWorld(true);equipment.poseCarry(0,1);
    equipment.poseStrike({item:'axe',age,duration:.76,side:1,aimX:0,aimZ:1});
    samples.push({hand:hand.getWorldPosition(new T.Vector3()),chest:chest.quaternion.clone()});
  }
  assert.ok(samples[1].hand.z-samples[0].hand.z>.20);
  assert.ok(samples[0].chest.angleTo(samples[1].chest)>.6);
});
