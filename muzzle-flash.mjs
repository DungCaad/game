export function createMuzzleFlash(T) {
  const root=new T.Group();
  const material=new T.MeshBasicMaterial({color:0xffbc55,transparent:true,opacity:.9,
    blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});
  const core=new T.Mesh(new T.OctahedronGeometry(1),material);
  core.scale.set(.085,.085,.23);core.position.z=.12;root.add(core);
  const spike=new T.Mesh(new T.ConeGeometry(.065,.42,5),material);
  spike.rotation.x=Math.PI/2;spike.position.z=.21;root.add(spike);
  const light=new T.PointLight(0xffa344,0,5,2);root.add(light);
  root.visible=false;
  return {root,light};
}
