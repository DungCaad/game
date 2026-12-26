// Shared geometry and placement for the supplied house model.
export const HOUSE_LAYOUT=[
  [0,-24,0,.8],[38,18,Math.PI/2,.8],[-40,22,Math.PI,.8],
  [64,-49,0,.8],[-72,-54,Math.PI/2,.8],[2,76,Math.PI,.8],
  [86,75,0,.8],[-84,84,Math.PI/2,.8]
];
export const TOWN_HOUSE_LAYOUT=[
  [0,-24,0,.7],[-33,-24,0,.7],[-64,-24,0,.7],[-38,14,Math.PI,.7],
  [36,-57,Math.PI/2,.7],[-79,-66,Math.PI/2,.7],
  [0,76,Math.PI,.7],[-40,80,Math.PI,.7],[75,-57,Math.PI/2,.7],[78,-88,0,.7],
  [49,42,0,.98,'school'],[80,43,0,.7,'school']
];
// Scatter bags along the exterior of the model's individual building sections.
export function scatterSandbags(house,regions,doors,seed=1) {
  let state=seed>>>0;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const {x,z,yaw,scale}=house,c=Math.cos(yaw),s=Math.sin(yaw),bags=[];
  const transform=(a,b)=>({x:x+scale*(a*c+b*s),z:z+scale*(-a*s+b*c)});
  const doorDistance=(p,d)=>{
    const dx=d.bx-d.ax,dz=d.bz-d.az;
    const t=Math.max(0,Math.min(1,((p.x-d.ax)*dx+(p.z-d.az)*dz)/(dx*dx+dz*dz||1)));
    return Math.hypot(p.x-d.ax-t*dx,p.z-d.az-t*dz);
  };
  for(let k=0;k<regions.length;k++) {
    const box=regions[k];
    const edges=[
      [box.min.x,box.min.z,box.max.x,box.min.z,0,-1],
      [box.max.x,box.min.z,box.max.x,box.max.z,1,0],
      [box.max.x,box.max.z,box.min.x,box.max.z,0,1],
      [box.min.x,box.max.z,box.min.x,box.min.z,-1,0]
    ];
    for(const [ax,az,bx,bz,nx,nz] of edges) {
      const length=Math.hypot(bx-ax,bz-az)*scale;
      for(let along=1+random()*2.5;along<length-1;along+=3+random()*3) {
        if(random()<.24) continue;
        const t=along/length,offset=(.85+random()*2.5)/scale;
        const lx=ax+(bx-ax)*t+nx*offset,lz=az+(bz-az)*t+nz*offset;
        if(regions.some(b=>lx>=b.min.x-.3 && lx<=b.max.x+.3 &&
          lz>=b.min.z-.3 && lz<=b.max.z+.3)) continue;
        const p=transform(lx,lz);
        if(doors.some(d=>doorDistance(p,d)<3.2) ||
          bags.some(b=>Math.hypot(b.x-p.x,b.z-p.z)<1.7)) continue;
        const edgeYaw=Math.atan2(-(bz-az),bx-ax);
        bags.push({...p,yaw:yaw+edgeYaw+(random()-.5)*.9});
      }
    }
  }
  return bags;
}
export function prepareHouses(THREE,gltf,scene,{layout=HOUSE_LAYOUT,regionNames=['01_01_0','01_2_01_0']}={}) {
  gltf.scene.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(gltf.scene,true);
  const center=bounds.getCenter(new THREE.Vector3());
  const root=new THREE.Group();gltf.scene.position.x-=center.x;gltf.scene.position.y-=bounds.min.y;
  gltf.scene.position.z-=center.z;root.add(gltf.scene);root.updateMatrixWorld(true);
  const segments=[],regions=regionNames.map(name=>{
    const object=root.getObjectByName(name);
    return object?new THREE.Box3().setFromObject(object,true):null;
  }).filter(Boolean);
  // The model contains four door leaves, arranged in two pairs.
  const doorTemplates=[];
  // Capture both frames before moving any leaves out of their original parents.
  const pairBounds=new Map();
  for(const [name,pair] of [['door_2',0],['door_3',0],['door_5',1],['door_6',1]]) {
    const leaf=root.getObjectByName(name);
    if(leaf) {
      if(!pairBounds.has(pair)) pairBounds.set(pair,new THREE.Box3());
      pairBounds.get(pair).union(new THREE.Box3().setFromObject(leaf,true));
    }
  }
  for(const [name,pair] of [['door_2',0],['door_3',0],['door_5',1],['door_6',1]]) {
    const leaf=root.getObjectByName(name);
    if(!leaf) continue;
    const box=new THREE.Box3().setFromObject(leaf,true),mid=box.getCenter(new THREE.Vector3());
    const pairMid=pairBounds.get(pair).getCenter(new THREE.Vector3());
    const alongX=box.max.x-box.min.x>box.max.z-box.min.z;
    const positive=alongX?mid.x>=pairMid.x:mid.z>=pairMid.z;
    const hinge=new THREE.Vector3(mid.x,box.min.y,mid.z),tip=hinge.clone();
    if(alongX) {hinge.x=positive?box.max.x:box.min.x;tip.x=positive?box.min.x:box.max.x;}
    else {hinge.z=positive?box.max.z:box.min.z;tip.z=positive?box.min.z:box.max.z;}
    const region=regions.reduce((best,b)=>{
      const distance=q=>Math.hypot(Math.max(q.min.x-mid.x,0,mid.x-q.max.x),Math.max(q.min.z-mid.z,0,mid.z-q.max.z));
      return !best || distance(b)<distance(best)?b:best;
    },null);
    const inside=region?region.getCenter(new THREE.Vector3()):mid;
    const dx=tip.x-hinge.x,dz=tip.z-hinge.z;
    const sign=dz*(inside.x-mid.x)-dx*(inside.z-mid.z)>=0?1:-1;
    const pivot=new THREE.Group();pivot.position.copy(hinge);pivot.userData.doorIndex=doorTemplates.length;
    root.add(pivot);root.updateMatrixWorld(true);pivot.attach(leaf);
    doorTemplates.push({hinge,tip,sign,pair});
  }
  root.updateMatrixWorld(true);
  root.traverse(mesh=>{
    if(!mesh.isMesh) return;
    mesh.castShadow=true;mesh.receiveShadow=true;
    if(/win|door|base|^01|^02/i.test(mesh.name)) return;
    const pos=mesh.geometry.attributes.position,index=mesh.geometry.index;
    const count=index?index.count:pos.count;
    for(let i=0;i<count;i+=3) {
      const points=[0,1,2].map(k=>new THREE.Vector3().fromBufferAttribute(pos,index?index.getX(i+k):i+k).applyMatrix4(mesh.matrixWorld));
      const normal=new THREE.Vector3().subVectors(points[1],points[0]).cross(new THREE.Vector3().subVectors(points[2],points[0])).normalize();
      const minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y));
      if(Math.abs(normal.y)>.35 || minY>1.5 || maxY<.3) continue;
      let a,b,longest=0;
      for(let k=0;k<3;k++) for(let l=k+1;l<3;l++) {
        const d=Math.hypot(points[k].x-points[l].x,points[k].z-points[l].z);
        if(d>longest) {longest=d;a=points[k];b=points[l];}
      }
      if(longest>.12) segments.push([a.x,a.z,b.x,b.z]);
    }
  });
  // Separate overhead surfaces from the walls so each building can fade independently.
  const meshes=[];root.traverse(o=>{if(o.isMesh) meshes.push(o);});
  const point=new THREE.Vector3();
  for(const mesh of meshes) {
    const geo=mesh.geometry,pos=geo.attributes.position,index=geo.index;
    const count=index?index.count:pos.count,keep=[],roof=[[],[]];
    for(let i=0;i<count;i+=3) {
      const ids=[0,1,2].map(k=>index?index.getX(i+k):i+k);
      const v=ids.map(id=>new THREE.Vector3().fromBufferAttribute(pos,id).applyMatrix4(mesh.matrixWorld));
      const normal=v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
      const y=(v[0].y+v[1].y+v[2].y)/3;
      const overhead=(y>3.1 && Math.abs(normal.y)>.55) ||
        (y>3.05 && Math.max(...v.map(p=>p.y))>3.4) || Math.min(...v.map(p=>p.y))>5.35;
      if(!overhead || !regions.length) {keep.push(...ids);continue;}
      point.copy(v[0]).add(v[1]).add(v[2]).multiplyScalar(1/3);
      let region=0,best=Infinity;
      regions.forEach((box,k)=>{
        const dx=Math.max(box.min.x-point.x,0,point.x-box.max.x);
        const dz=Math.max(box.min.z-point.z,0,point.z-box.max.z);
        if(dx*dx+dz*dz<best) {best=dx*dx+dz*dz;region=k;}
      });
      roof[region].push(...ids);
    }
    if(!roof.some(a=>a.length)) continue;
    const subset=indices=>{
      const copy=new THREE.BufferGeometry();
      for(const [name,attribute] of Object.entries(geo.attributes)) copy.setAttribute(name,attribute);
      copy.setIndex(indices);return copy;
    };
    mesh.geometry=subset(keep);
    roof.forEach((indices,k)=>{
      if(!indices.length) return;
      const part=new THREE.Mesh(subset(indices),mesh.material);
      part.name='Fading roof '+k;part.userData.roofRegion=k;
      part.castShadow=true;part.receiveShadow=true;mesh.add(part);
    });
  }
  const instances=[],walls=[],mapShapes=[];
  for(const [x,z,yaw,scale,kind] of layout) {
    const instance=root.clone(true);instance.position.set(x,0,z);instance.rotation.y=yaw;instance.scale.setScalar(scale);
    const roofParts=[],meshes=[],materials=new Map();
    instance.traverse(o=>{
      if(!o.isMesh) return;
      meshes.push(o);
      const clone=material=>{
        const key=material.uuid;
        if(!materials.has(key)) {
          const copy=material.clone();
          materials.set(key,{material:copy,opacity:material.opacity,
            transparent:material.transparent,depthWrite:material.depthWrite});
        }
        return materials.get(key).material;
      };
      o.material=Array.isArray(o.material)?o.material.map(clone):clone(o.material);
      if(o.userData.roofRegion!==undefined) roofParts.push({object:o,region:o.userData.roofRegion});
    });
    const doorPivots=[];
    instance.traverse(o=>{if(o.userData.doorIndex!==undefined) doorPivots[o.userData.doorIndex]=o;});
    scene.add(instance);instances.push({object:instance,x,z,yaw,scale,kind,roofParts,meshes,doorPivots,
      materials:[...materials.values()],fade:1,opacity:[1,1]});
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const transform=(a,b)=>[x+scale*(a*c+b*s),z+scale*(-a*s+b*c)];
    for(const [regionIndex,box] of regions.entries()) {
      const {min,max}=box;
      mapShapes.push({kind:kind||'home',marker:regionIndex===0?transform((min.x+max.x)/2,(min.z+max.z)/2):null,points:[
        transform(min.x,min.z),transform(max.x,min.z),
        transform(max.x,max.z),transform(min.x,max.z)
      ]});
    }
    for(const [ax,az,bx,bz] of segments) {
      const a=transform(ax,az),b=transform(bx,bz);walls.push({ax:a[0],az:a[1],bx:b[0],bz:b[1]});
    }
  }
  function update(player,delta,dt=0,cameraPosition=null) {
    for(const house of instances) {
      const {object,x,z,yaw,scale,roofParts,opacity}=house;
      object.position.set(player.x+delta(x,player.x),0,player.z+delta(z,player.z));
      const dx=delta(player.x,x)/scale,dz=delta(player.z,z)/scale,c=Math.cos(yaw),s=Math.sin(yaw);
      const localX=dx*c-dz*s,localZ=dx*s+dz*c;
      const inside=regions.some(box=>{
        const margin=.35;
        return localX>=box.min.x-margin && localX<=box.max.x+margin &&
          localZ>=box.min.z-margin && localZ<=box.max.z+margin;
      });
      let occluded=false;
      if(cameraPosition) {
        const cx=localX+delta(cameraPosition.x,player.x)/scale*c-delta(cameraPosition.z,player.z)/scale*s;
        const cz=localZ+delta(cameraPosition.x,player.x)/scale*s+delta(cameraPosition.z,player.z)/scale*c;
        const cy=cameraPosition.y/scale,py=((player.y||0)+1)/scale;
        // The follow camera can sit inside a wall even when the player is
        // outside the building bounds. Fade the whole building in that case
        // so a close wall cannot fill the screen.
        occluded=regions.some(box=>{
          const cameraInside=cx>=box.min.x-.6 && cx<=box.max.x+.6 &&
            cz>=box.min.z-.6 && cz<=box.max.z+.6;
          if(cameraInside) return true;
          if(inside) return false;
          let enter=.01,exit=.99;
          for(const [start,end,min,max] of [
            [localX,cx,box.min.x,box.max.x],[py,cy,0,6.5],
            [localZ,cz,box.min.z,box.max.z]
          ]) {
            const d=end-start;
            if(Math.abs(d)<1e-6) {if(start<min || start>max) return false;continue;}
            const a=(min-start)/d,b=(max-start)/d;
            enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
            if(enter>exit) return false;
          }
          return true;
        });
      }
      const target=occluded?.12:1;
      house.fade=dt>0 ? house.fade+(target-house.fade)*(1-Math.exp(-14*dt)) : target;
      if(Math.abs(house.fade-target)<.001)house.fade=target;
      if(house.lastFade!==house.fade) {
        for(const entry of house.materials) {
          const m=entry.material,fade=house.fade<.995,transparent=entry.transparent || fade;
          if(m.transparent!==transparent) {m.transparent=transparent;m.needsUpdate=true;}
          m.opacity=entry.opacity*(fade?house.fade:1);
          m.depthWrite=fade?false:entry.depthWrite;
        }
        house.lastFade=house.fade;
      }
      const cast=house.fade>.8;
      if(house.lastCast!==cast) {
        for(const mesh of house.meshes)mesh.castShadow=cast;
        house.lastCast=cast;
      }
      opacity.fill(inside?0:1);
      for(const {object:part} of roofParts) {
        // Invisible meshes also stop contributing to shadow maps.
        part.visible=!inside;
        part.castShadow=!inside && house.fade>.8;
      }
    }
  }
  function createDoors() {
    const doors=[];
    instances.forEach((house,houseIndex)=>{
      const {x,z,yaw,scale}=house,c=Math.cos(yaw),s=Math.sin(yaw);
      const transform=v=>({x:x+scale*(v.x*c+v.z*s),z:z+scale*(-v.x*s+v.z*c)});
      doorTemplates.forEach((t,leafIndex)=>{
        const a=transform(t.hinge),b=transform(t.tip);
        doors.push({id:doors.length,houseIndex,leafIndex,group:houseIndex*2+t.pair,
          ax:a.x,az:a.z,bx:b.x,bz:b.z,closedX:b.x-a.x,closedZ:b.z-a.z,
          sign:t.sign,angle:0,open:false,hp:100});
      });
    });
    return doors;
  }
  function updateDoors(doors) {
    for(const door of doors) {
      const pivot=instances[door.houseIndex]?.doorPivots[door.leafIndex];
      if(pivot) {pivot.rotation.y=door.angle;pivot.visible=door.hp>0;}
    }
  }
  function createBags() {
    const doors=createDoors();
    return instances.flatMap((house,i)=>scatterSandbags(house,regions,
      doors.filter(d=>d.houseIndex===i),i+17));
  }
  function pickDoor(raycaster,doors) {
    const candidates=[];
    for(const door of doors) if(door.hp>0) {
      const pivot=instances[door.houseIndex]?.doorPivots[door.leafIndex];
      if(pivot) candidates.push(pivot);
    }
    for(const hit of raycaster.intersectObjects(candidates,true)) {
      let o=hit.object;
      while(o && o.userData.doorIndex===undefined) o=o.parent;
      if(o) {
        const houseIndex=instances.findIndex(h=>h.doorPivots.includes(o));
        const door=doors.find(d=>d.houseIndex===houseIndex && d.leafIndex===o.userData.doorIndex);
        if(door) return door;
      }
    }
    return null;
  }
  return {walls,mapShapes,update,instances,regions,createDoors,createBags,updateDoors,pickDoor};
}
