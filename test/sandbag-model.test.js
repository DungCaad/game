const test=require('node:test');
const assert=require('node:assert/strict');

test('sandbag model is centered and aligned with its collision axis',async()=>{
  const T=await import('three'),{prepareSandbag,SANDBAG_LENGTH}=await import('../sandbags.mjs');
  const scene=new T.Group();scene.add(new T.Mesh(new T.BoxGeometry(.48,.26,.86)));
  const {template,height}=prepareSandbag(T,{scene});
  template.updateMatrixWorld(true);
  const box=new T.Box3().setFromObject(template,true),size=box.getSize(new T.Vector3());
  assert.ok(Math.abs(size.x-SANDBAG_LENGTH)<.001 && size.x>size.z);
  assert.ok(Math.abs(box.getCenter(new T.Vector3()).length())<.001);
  assert.ok(Math.abs(size.y-height)<.001);
});
