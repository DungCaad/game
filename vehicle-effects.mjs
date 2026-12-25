// Lightweight pooled sprites for engine smoke, flames and the destruction burst.
export function createVehicleEffects(THREE,scene,{poolSize=150}={}) {
  let seed=19341;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const size=64,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const nx=(x+.5)/size*2-1,ny=(y+.5)/size*2-1,r=Math.hypot(nx,ny);
    const wisps=.83+.10*Math.sin(nx*13+ny*7)+.07*Math.cos(ny*17-nx*8);
    const a=Math.pow(Math.max(0,1-r*r),2)*wisps,i=(y*size+x)*4;
    data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.round(255*a);
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  texture.needsUpdate=true;texture.magFilter=texture.minFilter=THREE.LinearFilter;
  const pool=Array.from({length:poolSize},()=>{
    const material=new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false});
    const sprite=new THREE.Sprite(material);sprite.visible=false;scene.add(sprite);
    return {sprite,life:0};
  });
  const rings=[0,1].map(()=>{
    const mesh=new THREE.Mesh(new THREE.RingGeometry(.86,1,48),new THREE.MeshBasicMaterial({
      color:0xffae54,transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}));
    mesh.rotation.x=-Math.PI/2;mesh.visible=false;scene.add(mesh);return mesh;
  });
  const light=new THREE.PointLight(0xff7628,0,12,2);light.visible=false;scene.add(light);
  let explosionModel=null,explosionMaterials=[];
  function setExplosionModel(asset) {
    if(explosionModel) scene.remove(explosionModel);
    asset.scene.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(asset.scene,true);
    const center=bounds.getCenter(new THREE.Vector3()),extent=bounds.getSize(new THREE.Vector3());
    const offset=new THREE.Group(),scaled=new THREE.Group(),root=new THREE.Group();
    offset.position.set(-center.x,-bounds.min.y,-center.z);
    offset.add(asset.scene.clone(true));scaled.add(offset);root.add(scaled);
    scaled.scale.setScalar(7/Math.max(extent.x,extent.y,extent.z));
    const copies=new Map();
    root.traverse(o=>{
      if(!o.isMesh) return;
      const convert=m=>{
        if(!copies.has(m)) {
          const copy=m.clone();copy.transparent=true;copy.depthWrite=false;
          // The supplied explosion uses a black-backed texture.
          copy.blending=THREE.AdditiveBlending;copies.set(m,copy);
        }
        return copies.get(m);
      };
      o.material=Array.isArray(o.material)?o.material.map(convert):convert(o.material);
      o.castShadow=false;o.receiveShadow=false;
    });
    explosionMaterials=[...copies.values()];explosionModel=root;
    root.visible=false;scene.add(root);
  }
  const flash=[0xff8b32,0xffe6a1].map(color=>{
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,color,transparent:true,
      depthWrite:false,blending:THREE.AdditiveBlending}));
    sprite.visible=false;scene.add(sprite);return sprite;
  });
  const smokeColor=new THREE.Color(),fireColor=new THREE.Color();
  let smokeClock=0,fireClock=0,lastExplosion=0,burstAge=10,burstX=0,burstZ=0,lastX=0,lastZ=0,hasPosition=false;
  function emit(kind,x,y,z,vx,vy,vz,life,scale) {
    const p=pool.find(p=>p.life<=0);if(!p) return;
    Object.assign(p,{kind,x,y,z,vx,vy,vz,life,maxLife:life,scale,spin:(random()-.5)*2});
    const m=p.sprite.material;
    m.blending=kind==='smoke'?THREE.NormalBlending:THREE.AdditiveBlending;
    m.rotation=random()*Math.PI*2;p.sprite.visible=true;
  }
  function reset() {
    for(const p of pool) {p.life=0;p.sprite.visible=false;}
    for(const ring of rings) ring.visible=false;
    for(const sprite of flash) sprite.visible=false;
    if(explosionModel) explosionModel.visible=false;
    light.intensity=0;light.visible=false;smokeClock=fireClock=lastExplosion=0;burstAge=10;hasPosition=false;
  }
  function update(dt,car,position,explosion) {
    if(!car || !position) return;
    if(hasPosition) {
      const dx=position.x-lastX,dz=position.z-lastZ;
      const sx=Math.abs(dx)>120?Math.sign(dx)*240:0,sz=Math.abs(dz)>120?Math.sign(dz)*240:0;
      if(sx || sz) {
        for(const p of pool) if(p.life>0) {p.x+=sx;p.z+=sz;}
        burstX+=sx;burstZ+=sz;
      }
    }
    lastX=position.x;lastZ=position.z;hasPosition=true;
    const s=Math.sin(car.yaw),c=Math.cos(car.yaw);
    const hoodX=position.x+s*1.2,hoodZ=position.z+c*1.2;
    const severity=Math.max(0,Math.min(1,(85-car.hp)/85));
    const fire=Math.max(0,Math.min(1,(28-car.hp)/28));
    smokeClock+=dt*severity*34;fireClock+=dt*fire*28;
    while(smokeClock>=1) {
      smokeClock--;
      emit('smoke',hoodX+(random()-.5)*.6,1+random()*.3,hoodZ+(random()-.5)*.6,
        .25+random()*.45,1.35+random()*1.5,-.2+random()*.3,2.6+random()*1.8,.35+random()*.3);
    }
    while(fireClock>=1) {
      fireClock--;
      emit('fire',hoodX+(random()-.5)*.75,.75+random()*.4,hoodZ+(random()-.5)*.75,
        (random()-.5)*.45,1.6+random()*1.5,(random()-.5)*.45,.4+random()*.4,.35+random()*.4);
    }
    if(explosion && explosion.id!==lastExplosion) {
      lastExplosion=explosion.id;burstAge=0;burstX=position.x;burstZ=position.z;
      for(let i=0;i<(explosionModel?30:54);i++) {
        const a=random()*Math.PI*2,v=2+random()*8;
        emit(explosionModel?(i<16?'spark':'smoke'):(i<26?'burst':i<44?'spark':'smoke'),position.x,1,position.z,
          Math.cos(a)*v,1+random()*6,Math.sin(a)*v,.55+random()*1.5,.15+random()*.55);
      }
    }
    burstAge+=dt;
    if(explosionModel) {
      const t=burstAge/1.7;
      explosionModel.visible=t<1;
      if(t<1) {
        const grow=.12+.88*(1-Math.pow(1-Math.min(1,t/.38),3));
        explosionModel.position.set(burstX,.05,burstZ);
        explosionModel.scale.setScalar(grow*(1+.12*t));
        const alpha=Math.min(1,t/.045)*Math.pow(1-t,1.35);
        for(const material of explosionMaterials) material.opacity=alpha;
      }
    }
    for(const p of pool) {
      if(p.life<=0) continue;
      p.life-=dt;
      if(p.life<=0) {p.sprite.visible=false;continue;}
      const t=1-p.life/p.maxLife,m=p.sprite.material;
      p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
      if(p.kind==='spark' || p.kind==='burst') p.vy-=9*dt;
      else {p.vx*=Math.exp(-.5*dt);p.vz*=Math.exp(-.5*dt);}
      p.sprite.position.set(p.x,p.y,p.z);m.rotation+=p.spin*dt;
      let scale;
      if(p.kind==='smoke') {
        smokeColor.setHSL(0,0,.16+.22*(1-severity));m.color.copy(smokeColor);
        m.opacity=.58*Math.sin(Math.PI*Math.min(1,t*1.05));scale=p.scale*(1+4*t);
      } else {
        fireColor.setHSL(.12*(1-t),1,.60-.18*t);m.color.copy(fireColor);
        m.opacity=(1-t)*.95;scale=p.scale*(1-t*.65);
      }
      p.sprite.scale.set(scale,p.kind==='spark'?scale*.3:scale,1);
    }
    for(let i=0;i<rings.length;i++) {
      const ring=rings[i],t=(burstAge-i*.12)/.7;
      ring.visible=t>=0 && t<1;
      if(ring.visible) {
        ring.position.set(burstX,.035+i*.04,burstZ);
        const r=.6+5*t;ring.scale.set(r,r,r);ring.material.opacity=(1-t)*.7;
      }
    }
    for(let i=0;i<flash.length;i++) {
      const sprite=flash[i],t=burstAge/.3;
      sprite.visible=t<1;
      if(sprite.visible) {
        sprite.position.set(burstX,1.2,burstZ);
        const size=(i?2.8:6)*(.5+Math.sin(Math.PI*Math.min(1,t))*.5);
        sprite.scale.set(size,size,1);sprite.material.opacity=(1-t)*(i?1:.85);
      }
    }
    if(burstAge<.65) light.position.set(burstX,1.5,burstZ);
    else light.position.set(hoodX,1.5,hoodZ);
    light.intensity=burstAge<.65?180*(1-burstAge/.65):fire*(18+4*Math.sin(burstAge*17));
    light.visible=light.intensity>.01;
  }
  return {update,reset,setExplosionModel};
}
