import {TOWN_ROADS,roadBounds,roadSurfaceRects,roadMarkings} from './roads.mjs';
export {TOWN_ROADS};
// Maximum real-world dimensions for individual street assets, in metres.
export const STREET_DIMENSIONS={
  Object_2:[2.1,1.4],Object_3:[.95,1.8],Object_4:[1.5,2],
  Object_5:[5.5,3.2],Object_6:[1.6,3.2],Object_9:[1.1,.8],Object_10:[.72,.48]
};
export function streetScale(name,size) {
  const [height,width]=STREET_DIMENSIONS[name]||[2,2];
  return Math.min(height/Math.max(size.y,.001),width/Math.max(size.x,size.z,.001));
}
// Town props and street layout. Buildings use the same collision and roof system as houses.
export function createTownProps(T,scene,assets) {
  const objects=[],streetObjects=[],walls=[],mapShapes=[{kind:'power',marker:[-75,51],points:[[-88,40],[-62,40],[-62,62],[-88,62]]}];
  function template(asset,meshName) {
    asset.scene.updateMatrixWorld(true);
    let model=asset.scene.clone(true);
    if(meshName) {
      const src=asset.scene.getObjectByName(meshName);
      if(!src?.isMesh) return null;
      model=new T.Mesh(src.geometry,src.material);
      model.matrix.copy(src.matrixWorld);model.matrixAutoUpdate=false;
    }
    const bounds=new T.Box3().setFromObject(model,true),center=bounds.getCenter(new T.Vector3());
    const size=bounds.getSize(new T.Vector3()),root=new T.Group(),shift=new T.Group();
    shift.position.set(-center.x,-bounds.min.y,-center.z);shift.add(model);root.add(shift);
    root.traverse(o=>{if(o.isMesh) {o.castShadow=true;o.receiveShadow=true;}});
    return {root,size};
  }
  const fence=template(assets.fence),power=template(assets.power),guard=template(assets.guard);
  let ghost=null,ghostId=null,ghostMaterials=[];
  function clearGhost() {
    if(ghost) scene.remove(ghost);
    for(const m of ghostMaterials) m.dispose();
    ghost=null;ghostId=null;ghostMaterials=[];
  }
  function place(asset,x,z,yaw,scale,shape=null) {
    if(!asset) return;
    const object=asset.root.clone(true);object.scale.setScalar(scale);object.rotation.y=yaw;
    object.position.set(x,0,z);scene.add(object);objects.push({object,x,z});
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const point=(a,b)=>[x+scale*(a*c+b*s),z+scale*(-a*s+b*c)];
    if(shape) for(const [ax,az,bx,bz] of shape) {
      const a=point(ax,az),b=point(bx,bz);walls.push({ax:a[0],az:a[1],bx:b[0],bz:b[1]});
    }
    return object;
  }
  const rectangle=(w,d)=>[[-w,-d,w,-d],[w,-d,w,d],[w,d,-w,d],[-w,d,-w,-d]];
  function fenceLine(ax,az,bx,bz) {
    // Fence GLBs are not guaranteed to have their long axis on local X.
    // Using size.x alone can turn a narrow local axis into a huge scale.
    const alongZ=fence.size.z>fence.size.x;
    const span=Math.max(fence.size.x,fence.size.z);
    const length=Math.hypot(bx-ax,bz-az),count=Math.ceil(length/10);
    for(let i=0;i<count;i++) {
      const x=ax+(bx-ax)*(i+.5)/count,z=az+(bz-az)*(i+.5)/count;
      const scale=length/count/span,yaw=Math.atan2(-(bz-az),bx-ax)+(alongZ?Math.PI/2:0);
      const half=span/2;
      const localWall=alongZ?[[0,-half,0,half]]:[[-half,0,half,0]];
      const object=place(fence,x,z,yaw,scale,localWall);
      object.scale.y=Math.min(scale,2.1/fence.size.y);
    }
  }
  // Electrical substation, with an open access gate on the south side.
  fenceLine(-88,40,-62,40);fenceLine(-88,40,-88,62);fenceLine(-62,40,-62,62);
  fenceLine(-88,62,-78,62);fenceLine(-72,62,-62,62);
  for(const [x,z,yaw] of [[-82,46,0],[-69,46,0],[-82,55,0],[-69,55,0]]) {
    const w=power.size.x/2,d=power.size.z/2;
    place(power,x,z,yaw,.75,rectangle(w,d));
  }
  function guardRoom(x,z,yaw,scale) {
    const w=guard.size.x/2,d=guard.size.z/2;
    // Leave an opening on the left side near the supplied door.
    place(guard,x,z,yaw,scale,[[-w,-d,w,-d],[w,-d,w,d],[w,d,-w,d],[-w,d,-w,-1.1],[-w,-2.5,-w,-d]]);
  }
  guardRoom(-56,55,0,.57);guardRoom(69,22,Math.PI/2,.55);
  // School grounds, leaving the main entrance open.
  fenceLine(30,65,94,65);fenceLine(30,23,30,65);fenceLine(94,23,94,65);
  fenceLine(30,23,45,23);fenceLine(57,23,64,23);fenceLine(76,23,94,23);
  // Extract individual street props from the supplied collection.
  const streetNames=['Object_2','Object_3','Object_4','Object_5','Object_6','Object_9','Object_10'];
  const street=streetNames.map(name=>template(assets.street,name));
  const spots=[[-94,-9],[-76,3],[-52,-9],[-19,3],[4,-9],[39,3],[61,-9],[91,3],
    [12,19],[22,43],[23,65],[96,12],[-94,34],[-54,34],[-50,66]];
  spots.forEach(([x,z],i)=>{
    const a=street[i%street.length];if(!a) return;
    const scale=streetScale(streetNames[i%streetNames.length],a.size);
    const yaw=i%2?Math.PI:0,object=a.root.clone(true);
    object.scale.setScalar(scale);object.rotation.y=yaw;object.position.set(x,0,z);scene.add(object);
    const sx=a.size.x*scale,sz=a.size.z*scale;
    streetObjects.push({object,definition:{x,z,yaw,streetProp:true,
      axisX:sx>=sz,halfSegment:Math.max(0,(Math.max(sx,sz)-Math.min(sx,sz))/2),
      radius:Math.max(.12,Math.min(sx,sz)/2),height:a.size.y*scale}});
  });
  function roadGeometry(rects,y) {
    const vertices=[],indices=[];
    for(const {minX,maxX,minZ,maxZ} of rects) {
      const i=vertices.length/3;
      vertices.push(minX,y,minZ,minX,y,maxZ,maxX,y,maxZ,maxX,y,minZ);
      indices.push(i,i+1,i+2,i,i+2,i+3);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
  }
  const asphalt=new T.MeshStandardMaterial({color:0x535a58,roughness:1});
  const paint=new T.MeshStandardMaterial({color:0xc3b88e,roughness:1});
  const surface=roadGeometry(roadSurfaceRects(TOWN_ROADS),.018);
  const marks=roadGeometry(roadMarkings(TOWN_ROADS).map(([x,z,yaw])=>roadBounds([x,z,1.4,.09,yaw])),.025);
  const roadTiles=[];
  for(const x of [-240,0,240]) for(const z of [-240,0,240]) {
    const tile=new T.Group(),floor=new T.Mesh(surface,asphalt),lines=new T.Mesh(marks,paint);
    floor.receiveShadow=true;tile.add(floor,lines);scene.add(tile);roadTiles.push({tile,x,z});
  }
  function update(player,delta,game) {
    for(const {tile,x,z} of roadTiles)
      tile.position.set(player.x+delta(0,player.x)+x,0,player.z+delta(0,player.z)+z);
    for(const {object,x,z} of objects) {
      object.position.x=player.x+delta(x,player.x);
      object.position.z=player.z+delta(z,player.z);
    }
    for(let i=0;i<streetObjects.length;i++) {
      const object=streetObjects[i].object,prop=game?.streetProps[i];
      if(!prop) continue;
      object.visible=prop.hp>0;
      if(prop.carried) {
        const ahead=Math.max(.38,prop.radius+.25);
        object.position.set(player.x+player.aimX*ahead,player.y+Math.max(.25,1.13-prop.height/2),
          player.z+player.aimZ*ahead);
        object.rotation.y=Math.atan2(player.aimX,player.aimZ);
      } else {
        object.position.set(player.x+delta(prop.x,player.x),0,player.z+delta(prop.z,player.z));
        object.rotation.y=prop.yaw;
      }
    }
    const carried=game?.carriedBag;
    if(!carried?.streetProp) {if(ghost) clearGhost();return;}
    if(ghostId!==carried.id) {
      clearGhost();
      const index=game.streetProps.indexOf(carried);
      if(index<0) return;
      ghost=streetObjects[index].object.clone(true);ghostId=carried.id;
      ghost.traverse(o=>{
        if(!o.isMesh) return;
        const copy=m=>{const material=new T.MeshBasicMaterial({color:0x8de89d,transparent:true,opacity:.32,depthWrite:false});
          ghostMaterials.push(material);return material;};
        o.material=Array.isArray(o.material)?o.material.map(copy):copy(o.material);o.castShadow=false;
      });
      scene.add(ghost);
    }
    const place=game.bagPlacement(),color=game.bagFits(place,carried)?0x8de89d:0xf06c62;
    ghost.position.set(player.x+delta(place.x,player.x),0,player.z+delta(place.z,player.z));
    ghost.rotation.y=place.yaw;
    for(const m of ghostMaterials) m.color.setHex(color);
  }
  return {walls,update,mapShapes,streetProps:streetObjects.map(p=>p.definition)};
}
