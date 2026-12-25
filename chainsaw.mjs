// Use the chainsaw already included in weapons.glb.
export function createChainsaw(T,pack) {
  const root=new T.Group(),model=new T.Group();root.add(model);
  const source=pack?.scene.getObjectByName('Chainsaw');
  if(!source) return {root,animate(){}};
  pack.scene.updateMatrixWorld(true);
  const copy=source.clone(true),holder=new T.Group();
  copy.matrix.copy(source.matrixWorld);copy.matrixAutoUpdate=false;
  holder.add(copy);holder.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(holder,true),size=bounds.getSize(new T.Vector3());
  // The blade extends along the asset's +Y axis. The rear grip sits near its base.
  const anchor=new T.Vector3((bounds.min.x+bounds.max.x)/2,
    bounds.min.y+size.y*.12,(bounds.min.z+bounds.max.z)/2);
  const shift=new T.Group(),scaled=new T.Group();shift.position.copy(anchor).multiplyScalar(-1);
  holder.remove(copy);shift.add(copy);scaled.add(shift);model.add(scaled);
  scaled.scale.setScalar(.85/Math.max(size.y,.000001));
  // Map asset X to up, Y to forward, and Z to the side of the grip.
  model.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(
    new T.Vector3(0,1,0),new T.Vector3(0,0,1),new T.Vector3(1,0,0)));
  root.traverse(o=>{if(o.isMesh) o.castShadow=true;});
  function animate(phase) {model.position.x=Math.sin(phase*Math.PI*2)*.0015;}
  return {root,animate};
}
