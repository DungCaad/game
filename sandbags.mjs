export const SANDBAG_LENGTH=.92;
// The supplied sandbag model is centered and aligned with the collision segment.
export function prepareSandbag(T,asset) {
  asset.scene.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(asset.scene,true),size=bounds.getSize(new T.Vector3());
  const center=bounds.getCenter(new T.Vector3()),shift=new T.Group(),scaled=new T.Group(),root=new T.Group();
  shift.position.copy(center).multiplyScalar(-1);shift.add(asset.scene.clone(true));scaled.add(shift);root.add(scaled);
  scaled.scale.setScalar(SANDBAG_LENGTH/Math.max(size.x,size.z));
  if(size.z>size.x) root.rotation.y=Math.PI/2;
  root.updateMatrixWorld(true);
  // Bake the orientation into a child so instances can use their own yaw.
  const template=new T.Group();template.add(root);
  template.traverse(o=>{if(o.isMesh) {o.castShadow=true;o.receiveShadow=true;}});
  return {template,height:size.y*SANDBAG_LENGTH/Math.max(size.x,size.z)};
}
export function createSandbags(T,scene,asset) {
  const {template,height}=prepareSandbag(T,asset);
  const meshes=new Map(),preview=template.clone(true);
  const previewMaterial=new T.MeshBasicMaterial({color:0x8de89d,transparent:true,opacity:.32,depthWrite:false});
  preview.traverse(o=>{if(o.isMesh) {o.material=previewMaterial;o.castShadow=false;}});
  preview.visible=false;scene.add(preview);
  const craftingBag=template.clone(true);craftingBag.visible=false;scene.add(craftingBag);
  const soil=new T.Group(),earth=new T.MeshStandardMaterial({color:0x806945,roughness:1});
  const patch=new T.Mesh(new T.SphereGeometry(1,16,8),earth);
  patch.scale.set(.35,.035,.25);soil.add(patch);
  const grains=[];
  for(let i=0;i<12;i++) {
    const grain=new T.Mesh(new T.IcosahedronGeometry(.018+(i%3)*.006),earth);
    soil.add(grain);grains.push(grain);
  }
  soil.visible=false;scene.add(soil);
  const green=new T.Color(0x8de89d),red=new T.Color(0xf06c62);
  function update(game,delta) {
    const p=game.player,near=(n,ref)=>ref+delta(n,ref);
    for(const bag of game.bags) {
      let mesh=meshes.get(bag.id);
      if(!mesh) {mesh=template.clone(true);scene.add(mesh);meshes.set(bag.id,mesh);}
      mesh.visible=bag.hp>0;
      if(bag.carried) {
        mesh.scale.set(1,1,1);
        mesh.position.set(p.x+p.aimX*.38,p.y+1.13,p.z+p.aimZ*.38);
        mesh.rotation.set(0,Math.atan2(p.aimX,p.aimZ),0);
      } else {
        const scaleY=.6+.4*bag.hp/bag.maxHp;
        mesh.scale.set(1,scaleY,1);
        mesh.position.set(near(bag.x,p.x),height*.5*scaleY,near(bag.z,p.z));mesh.rotation.set(0,bag.yaw,0);
      }
    }
    preview.visible=!!game.carriedBag && !game.carriedBag.streetProp;
    craftingBag.visible=!!game.crafting;
    if(game.crafting) {
      const t=Math.min(1,game.crafting.elapsed/game.crafting.duration);
      const spread=.6+.4*t,fill=.25+.75*t;
      craftingBag.scale.set(spread,fill,spread);
      craftingBag.position.set(p.x+p.aimX*.35,height*.5*fill,p.z+p.aimZ*.35);
      craftingBag.rotation.y=Math.atan2(p.aimX,p.aimZ);
    }
    soil.visible=!!game.digging;
    if(game.digging) {
      const d=game.digging,t=d.elapsed/d.duration;
      soil.position.set(p.x+d.aimX*.9,.015,p.z+d.aimZ*.9);
      soil.rotation.y=Math.atan2(d.aimX,d.aimZ);
      grains.forEach((grain,i)=>{
        const phase=(t*4+i*.083)%1,a=i*2.4;
        grain.position.set(Math.cos(a)*phase*.28,Math.sin(phase*Math.PI)*.23,Math.sin(a)*phase*.20);
        grain.visible=phase<.85;
      });
    }
    if(game.carriedBag && !game.carriedBag.streetProp) {
      const place=game.bagPlacement();preview.position.set(near(place.x,p.x),height*.5,near(place.z,p.z));
      preview.rotation.y=place.yaw;previewMaterial.color.copy(game.bagFits(place,game.carriedBag)?green:red);
    }
  }
  return {update};
}
