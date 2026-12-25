export const BANDIT_BASES=[[-100,-70],[100,-55],[-100,25],[100,75],[10,-90],[10,100]];

export function createBanditBases(T,scene,fenceAsset,fireAsset,cloneModel=(object=>object.clone(true))) {
  const walls=[],hazards=[],mapShapes=[],items=[],tentAreas=[];
  const fabric=new T.MeshStandardMaterial({color:0x75613e,roughness:1,side:T.DoubleSide});
  const darkFabric=new T.MeshStandardMaterial({color:0x494434,roughness:1,side:T.DoubleSide});
  const wood=new T.MeshStandardMaterial({color:0x51402d,roughness:1});
  const metal=new T.MeshStandardMaterial({color:0x363b35,roughness:.85});
  const gravelTexture=(()=>{
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#5c503b';ctx.fillRect(0,0,512,512);
    let seed=93471;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let i=0;i<5200;i++) {
      const r=1+random()*3.4,x=random()*512,y=random()*512;
      const tones=['#93856a','#786a50','#443a2b','#a39678','#62563f'];
      ctx.globalAlpha=.16+random()*.28;ctx.fillStyle=tones[Math.floor(random()*tones.length)];
      ctx.beginPath();ctx.ellipse(x,y,r,r*(.45+random()*.7),random()*Math.PI,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
    texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.repeat.set(3,3);texture.anisotropy=4;return texture;
  })();
  const gravel=new T.MeshStandardMaterial({color:0xffffff,map:gravelTexture,roughness:1});
  const modelTemplates=new WeakMap();
  const template=(()=>{
    fenceAsset.scene.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(fenceAsset.scene,true),size=box.getSize(new T.Vector3());
    const center=box.getCenter(new T.Vector3());
    const root=new T.Group(),shift=new T.Group();shift.position.set(-center.x,-box.min.y,-center.z);
    shift.add(cloneModel(fenceAsset.scene));root.add(shift);
    root.traverse(o=>{if(o.isMesh) {o.castShadow=true;o.receiveShadow=true;}});
    return {root,size,alongZ:size.z>size.x,span:Math.max(size.x,size.z)};
  })();
  const fireTemplate=(()=>{
    fireAsset.scene.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(fireAsset.scene,true),size=box.getSize(new T.Vector3());
    const center=box.getCenter(new T.Vector3()),root=new T.Group(),shift=new T.Group();
    shift.position.set(-center.x,-box.min.y,-center.z);
    shift.add(cloneModel(fireAsset.scene));root.add(shift);
    root.scale.setScalar(1.25/Math.max(size.x,size.z));return root;
  })();
  function addMesh(group,geometry,material,x,y,z) {
    const mesh=new T.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
  }
  function modelAt(asset,targetSize,x,y,z,yaw,group,fit='height') {
    if(!asset) return null;
    let template=modelTemplates.get(asset);
    if(!template) {
      asset.scene.updateMatrixWorld(true);
      const box=new T.Box3().setFromObject(asset.scene,true),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
      const root=new T.Group(),shift=new T.Group();
      shift.position.set(-center.x,-box.min.y,-center.z);shift.add(cloneModel(asset.scene));root.add(shift);
      template={root,size};modelTemplates.set(asset,template);
    }
    const object=cloneModel(template.root);
    const measured=fit==='largest'?Math.max(template.size.x,template.size.z):template.size.y;
    object.scale.setScalar(targetSize/Math.max(measured,.001));object.position.set(x,y,z);object.rotation.y=yaw;
    object.traverse(o=>{if(o.isMesh) {o.castShadow=true;o.receiveShadow=true;}});
    group.add(object);return object;
  }
  function tent(group,x,z,yaw,scale=1) {
    const g=new T.Group();g.position.set(x,0,z);g.rotation.y=yaw;g.scale.setScalar(scale);group.add(g);
    addMesh(g,new T.BoxGeometry(2.9,.12,2.25),wood,0,.12,0);
    const vertices=new Float32Array([
      -1.5,.18,-1.08, 0,1.55,0, 1.5,.18,-1.08,
      1.5,.18,-1.08, 0,1.55,0, 1.5,.18,1.08,
      1.5,.18,1.08, 0,1.55,0, -1.5,.18,1.08,
      -1.5,.18,1.08, 0,1.55,0, -1.5,.18,-1.08,
      -1.5,.18,-1.08,1.5,.18,-1.08,1.5,.18,1.08,
      -1.5,.18,-1.08,1.5,.18,1.08,-1.5,.18,1.08
    ]);
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(vertices,3));geometry.computeVertexNormals();
    addMesh(g,geometry,fabric,0,0,0);
    addMesh(g,new T.BoxGeometry(.9,.55,.08),darkFabric,0,.48,1.09);
  }
  for(let id=0;id<BANDIT_BASES.length;id++) {
    const [x,z]=BANDIT_BASES[id],half=8.5,base=new T.Group();base.position.set(x,0,z);scene.add(base);
    const segments=[];
    const addFence=(ax,az,bx,bz)=>{
      const length=Math.hypot(bx-ax,bz-az),count=Math.max(1,Math.ceil(length/Math.max(2.2,template.span*1.1)));
      for(let i=0;i<count;i++) {
        const sx=ax+(bx-ax)*i/count,sz=az+(bz-az)*i/count,ex=ax+(bx-ax)*(i+1)/count,ez=az+(bz-az)*(i+1)/count;
        const object=template.root.clone(true),segmentLength=Math.hypot(ex-sx,ez-sz);
        object.position.set(x+(sx+ex)/2,0,z+(sz+ez)/2);
        object.rotation.y=Math.atan2(-(ez-sz),ex-sx)+(template.alongZ?Math.PI/2:0);
        const scale=segmentLength/template.span;
        object.scale.set(scale,Math.min(1.1,2.05/template.size.y),scale);
        scene.add(object);segments.push(object);
        walls.push({ax:x+sx,az:z+sz,bx:x+ex,bz:z+ez,banditBase:id});
      }
    };
    const addTentCollision=(cx,cz,yaw,scale)=>{
      const hx=1.45*scale,hz=1.125*scale,co=Math.cos(yaw),si=Math.sin(yaw);
      const point=(lx,lz)=>({x:x+cx+co*lx+si*lz,z:z+cz-si*lx+co*lz});
      const corners=[point(-hx,-hz),point(hx,-hz),point(hx,hz),point(-hx,hz)];
      for(let i=0;i<corners.length;i++) {
        const a=corners[i],b=corners[(i+1)%corners.length];
        walls.push({ax:a.x,az:a.z,bx:b.x,bz:b.z,banditBase:id,tent:true});
      }
    };
    addFence(-half,-half,half,-half);addFence(-half,-half,-half,half);addFence(half,-half,half,half);
    // A four metre opening in front lets survivors enter the compound.
    addFence(-half,half,-2,half);addFence(2,half,half,half);
    const floor=addMesh(base,new T.CircleGeometry(8.2,48),gravel,0,.015,0);
    floor.rotation.x=-Math.PI/2;
    const fixture=new T.Group();base.add(fixture);
    for(const [tx,tz,yaw,scale] of [[-3,-2,-.18,.9],[3,-2,.26,.82]]) {
      tent(fixture,tx,tz,yaw,scale);addTentCollision(tx,tz,yaw,scale);
      tentAreas.push({x:x+Math.cos(yaw)*tx+Math.sin(yaw)*tz,
        z:z-Math.sin(yaw)*tx+Math.cos(yaw)*tz,yaw,
        halfX:1.45*scale,halfZ:1.125*scale,banditBase:id});
    }
    for(const [cx,cz] of [[-5,4],[5,4],[5,-5],[-5,-5]]) {
      const crate=new T.Group();crate.position.set(cx,0,cz);fixture.add(crate);
      addMesh(crate,new T.BoxGeometry(.95,.78,.95),wood,0,.39,0);
      for(const y of [.18,.58]) addMesh(crate,new T.BoxGeometry(1,.045,1.01),metal,0,y,0);
    }
    const tower=new T.Group();tower.position.set(6,0,-6);fixture.add(tower);
    for(const tx of [-.55,.55]) for(const tz of [-.55,.55]) addMesh(tower,new T.BoxGeometry(.11,3.2,.11),wood,tx,1.6,tz);
    addMesh(tower,new T.BoxGeometry(1.8,.16,1.8),wood,0,3.15,0);
    addMesh(tower,new T.ConeGeometry(.9,.65,4),fabric,0,3.55,0);
    // Keep the campfire at the centre of each compound.
    const fire=fireTemplate.clone(true);fire.position.set(0,.02,0);base.add(fire);
    const light=new T.PointLight(0xff8038,5,7,2);light.position.set(0,1,0);base.add(light);
    // Loose barbed-wire strips outside the perimeter. They hurt a survivor
    // who walks into them without turning them into a solid wall.
    const outerWires=[
      {ax:x-9.45,az:z-5.2,bx:x-9.45,bz:z-2.2,yaw:Math.PI/2},
      {ax:x+2.4,az:z-9.45,bx:x+5.4,bz:z-9.45,yaw:0},
      {ax:x+9.45,az:z+1.6,bx:x+9.45,bz:z+4.6,yaw:Math.PI/2}
    ];
    for(const wire of outerWires) {
      hazards.push({...wire,banditBase:id,radius:.48});
      walls.push({ax:wire.ax,az:wire.az,bx:wire.bx,bz:wire.bz,banditBase:id,barbedWire:true});
    }
    const wireVisuals=[];
    items.push({base,segments,fire,light,fixture,x,z,id});
    items.at(-1).wireVisuals=wireVisuals;
    mapShapes.push({kind:'bandit',marker:[x,z],points:[[x-half,z-half],[x+half,z-half],[x+half,z+half],[x-half,z+half]]});
  }
  function setAssets(assets={}) {
    const half=8.5;
    for(const item of items) {
      item.base.remove(item.fixture);
      const fixture=new T.Group();item.base.add(fixture);item.fixture=fixture;
      modelAt(assets.tent,2.25,-3,-.01,-2,-.18,fixture);
      modelAt(assets.tent,2.05,3,-.01,-2,.26,fixture);
      for(const [cx,cz] of [[-5,4],[5,4],[5,-5],[-5,-5]])
        modelAt(assets.chest,.55,cx,0,cz,(item.id%2)*Math.PI/2,fixture,'largest');
      modelAt(assets.lighthouse,4.7,6,0,-6,0,fixture);
      // Do not add a second set of barrier props over the camp's authored
      // perimeter. Those duplicate sections were appearing as a wire divider
      // across the open middle of the compound.
      for(const hazard of hazards.filter(h=>h.banditBase===item.id)) {
        const length=Math.hypot(hazard.bx-hazard.ax,hazard.bz-hazard.az);
        const yaw=Math.atan2(-(hazard.bz-hazard.az),hazard.bx-hazard.ax);
        const visual=modelAt(assets.barrier,Math.min(3.0,length),(hazard.ax+hazard.bx)/2-item.x,.02,
          (hazard.az+hazard.bz)/2-item.z,yaw,fixture,'largest');
        if(visual) item.wireVisuals.push(visual);
      }
    }
  }
  return {walls,hazards,tentAreas,mapShapes,items,setAssets,update(elapsed=0){for(const item of items) item.light.intensity=4.5+Math.sin(elapsed*4+item.id)*.6;}};
}
