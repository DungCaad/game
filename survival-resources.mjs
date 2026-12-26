// Radius of the supplied tree's horizontal bounds at its standard size.
export const TREE_CANOPY_RADIUS=4.15;
// A short, damped sway in the direction of each axe impact.
export function treeShakeAngles(age,yaw,hitX,hitZ) {
  if(!Number.isFinite(age) || age<0 || age>=.7) return {x:0,z:0};
  const strength=.075*Math.exp(-5*age)*Math.cos(age*23);
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return {x:(s*hitX+c*hitZ)*strength,z:-(c*hitX-s*hitZ)*strength};
}
// The supplied tree.glb contains two separate trees. Preserve each mesh's
// inherited transform while making it an independent model.
export function separateTreeModels(T,source) {
  source.updateMatrixWorld(true);
  const models=[];
  source.traverse(object=>{
    if(!object.isMesh) return;
    const model=new T.Group(),mesh=object.clone(false);
    object.matrixWorld.decompose(mesh.position,mesh.quaternion,mesh.scale);
    mesh.updateMatrix();model.add(mesh);models.push({scene:model});
  });
  return models;
}
// Stable woodland clusters, with clear space around buildings and roads.
export function createTreeLayout({shapes=[],roads=[],props=[]}={}) {
  let seed=38147;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const trees=[];
  const bounds=shapes.filter(s=>s.points?.length).map(s=>({
    minX:Math.min(...s.points.map(p=>p[0])),maxX:Math.max(...s.points.map(p=>p[0])),
    minZ:Math.min(...s.points.map(p=>p[1])),maxZ:Math.max(...s.points.map(p=>p[1]))
  }));
  function clear(x,z,scale) {
    if(Math.abs(x)>109 || Math.abs(z)>109 || Math.hypot(x,z)<12) return false;
    if(bounds.some(b=>x>b.minX-3 && x<b.maxX+3 && z>b.minZ-3 && z<b.maxZ+3)) return false;
    if(roads.some(([rx,rz,length,width,yaw=0])=>{
      const dx=x-rx,dz=z-rz,c=Math.cos(yaw),s=Math.sin(yaw);
      return Math.abs(dx*c-dz*s)<length/2+3 && Math.abs(dx*s+dz*c)<width/2+3;
    })) return false;
    if(props.some(p=>Math.hypot(x-p.x,z-p.z)<4+(p.radius||0))) return false;
    return !trees.some(t=>Math.hypot(x-t.x,z-t.z)<
      TREE_CANOPY_RADIUS*(scale+t.scale)+1.2);
  }
  function add(x,z) {
    x=Math.round(x*10)/10;z=Math.round(z*10)/10;
    const scale=.78+random()*.48;
    if(clear(x,z,scale)) trees.push({x,z,yaw:random()*Math.PI*2,scale});
  }
  add(-15,35);
  const clusters=[[-95,-87],[-42,-88],[0,-88],[55,-91],[99,-55],[-102,-40],
    [-82,13],[-16,19],[14,41],[-99,66],[-60,95],[26,94],[97,87],
    [65,75],[-33,48],[17,-39],[-46,-52]];
  for(const [cx,cz] of clusters) for(let i=0;i<48;i++) {
    const angle=random()*Math.PI*2,radius=Math.sqrt(random())*22;
    add(cx+Math.cos(angle)*radius,cz+Math.sin(angle)*radius);
  }
  return trees;
}
export function createSurvivalResources(T,scene,treeAsset,fireAsset,store,layoutOptions={}) {
  function centered(asset,height,byHeight=true) {
    asset.scene.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(asset.scene,true),size=box.getSize(new T.Vector3());
    const center=box.getCenter(new T.Vector3()),root=new T.Group(),shift=new T.Group();
    const model=asset.scene.clone(true);
    shift.position.set(-center.x,-box.min.y,-center.z);shift.add(model);root.add(shift);
    root.scale.setScalar(height/(byHeight?size.y:Math.max(size.x,size.z)));
    root.traverse(o=>{if(o.isMesh) {o.castShadow=true;o.receiveShadow=true;}});
    return root;
  }
  const treeModels=separateTreeModels(T,treeAsset.scene).map(model=>centered(model,6.2));
  const treeObjects=[];
  const trees=createTreeLayout(layoutOptions).map(({x,z,yaw,scale},index)=>{
    const root=new T.Group(),tilt=new T.Group();
    root.add(tilt);tilt.add(treeModels[index%treeModels.length].clone(true));root.scale.setScalar(scale);
    root.rotation.y=yaw;scene.add(root);
    const meshes=[];root.traverse(object=>{if(object.isMesh)meshes.push(object);});
    treeObjects.push({root,tilt,yaw,meshes,cast:true});
    return {x,z,wall:{ax:x-.2*scale,az:z,bx:x+.2*scale,bz:z}};
  });
  const fireTemplate=centered(fireAsset,1.4,false),fireObjects=[];
  const cookingMeat=new T.Mesh(new T.SphereGeometry(1,10,7),new T.MeshStandardMaterial({color:0xb35c3e,roughness:1}));
  cookingMeat.scale.set(.22,.065,.15);cookingMeat.visible=false;scene.add(cookingMeat);
  const rawColor=new T.Color(0xb35c3e),cookedColor=new T.Color(0x704021);
  const cabinetNames=['Object_25','Object_32','Object_45','Object_46','Object_65','Object_86'];
  const building=store.instances[0].object;building.updateMatrixWorld(true);
  const containers=cabinetNames.flatMap(name=>{
    const object=building.getObjectByName(name);
    if(!object) return [];
    const center=new T.Box3().setFromObject(object,true).getCenter(new T.Vector3());
    return [{x:center.x,z:center.z}];
  });
  function update(game,delta) {
    const p=game.player;
    const cookFire=game.cooking && game.campfires.find(f=>Math.hypot(delta(f.x,p.x),delta(f.z,p.z))<=2.5);
    cookingMeat.visible=!!cookFire;
    if(cookFire) {
      const t=game.cooking.elapsed/game.cooking.duration;
      cookingMeat.position.set(p.x+delta(cookFire.x,p.x),.65+Math.sin(t*Math.PI)*.08,p.z+delta(cookFire.z,p.z));
      cookingMeat.rotation.z=Math.sin(t*Math.PI*4)*.25;
      cookingMeat.material.color.copy(rawColor).lerp(cookedColor,t);
    }
    for(let i=0;i<game.trees.length;i++) {
      const tree=game.trees[i],visual=treeObjects[i],{root,tilt}=visual;
      const dx=delta(tree.x,p.x),dz=delta(tree.z,p.z),distanceSq=dx*dx+dz*dz;
      root.position.set(p.x+delta(tree.x,p.x),0,p.z+delta(tree.z,p.z));
      const t=tree.felled?Math.min(1,(game.elapsed-tree.felledAt)/2):0;
      if(tree.felled) {
        tilt.rotation.x=0;
        tilt.rotation.z=-Math.sin(t*Math.PI/2)*Math.PI/2;
      } else {
        const shake=treeShakeAngles(game.elapsed-tree.lastHitAt,treeObjects[i].yaw,tree.hitX,tree.hitZ);
        tilt.rotation.x=shake.x;tilt.rotation.z=shake.z;
      }
      // Distant trees are already deep in fog. Only nearby trees can cast
      // shadows into the light's camera around the player.
      root.visible=t<1 && distanceSq<100*100;
      const cast=distanceSq<42*42;
      if(cast!==visual.cast) {
        for(const mesh of visual.meshes)mesh.castShadow=cast;
        visual.cast=cast;
      }
    }
    for(const fire of game.campfires) {
      let item=fireObjects[fire.id];
      if(!item) {
        const object=fireTemplate.clone(true),light=new T.PointLight(0xff8a36,20,9,2);
        const flame=layoutOptions.flameFactory?.create(1.05);
        scene.add(object,light);if(flame) scene.add(flame.root);
        item={object,light,flame};fireObjects[fire.id]=item;
      }
      const x=p.x+delta(fire.x,p.x),z=p.z+delta(fire.z,p.z);
      item.object.position.set(x,.025,z);
      item.light.position.set(x,1.1,z);
      item.light.intensity=18+3*Math.sin(game.elapsed*13+fire.id)+2*Math.sin(game.elapsed*21);
      if(item.flame) {
        item.flame.root.position.set(x,.15,z);
        item.flame.update(game.elapsed+fire.id*.37);
      }
    }
    for(let i=game.campfires.length;i<fireObjects.length;i++) {
      const item=fireObjects[i];scene.remove(item.object,item.light);
      if(item.flame) scene.remove(item.flame.root);
      fireObjects[i]=null;
    }
    fireObjects.length=game.campfires.length;
  }
  return {trees,containers,walls:trees.map(t=>t.wall),update};
}
