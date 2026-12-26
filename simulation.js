// Single-player survival simulation. Movement is supplied by the city collision system.
const WORLD = 120;
const wrap = n => n>=-WORLD && n<WORLD ? n : ((n+WORLD)%(WORLD*2)+WORLD*2)%(WORLD*2)-WORLD;
const delta = (a,b) => wrap(a-b);
const distance = (a,b) => Math.hypot(delta(a.x,b.x),delta(a.z,b.z));
const corpsePoint = c => ({x:wrap(c.x+Math.sin(c.yaw)*.65),z:wrap(c.z+Math.cos(c.yaw)*.65)});
const lootPoint = c => c.container || c.carcass ? {x:c.x,z:c.z} : corpsePoint(c);
const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
function doorPoint(p,d) {
  const x=delta(p.x,d.ax),z=delta(p.z,d.az),vx=delta(d.bx,d.ax),vz=delta(d.bz,d.az);
  const t=clamp((x*vx+z*vz)/(vx*vx+vz*vz||1),0,1);
  return {x:wrap(d.ax+vx*t),z:wrap(d.az+vz*t),distance:Math.hypot(x-vx*t,z-vz*t)};
}
const CAR_HALF_WIDTH=.84,CAR_HALF_LENGTH=2.3;
const CAR_HEIGHT=1.85;
const TOOL_DURABILITY={axe:60,shovel:30,gun:300,pickaxe:120,light:80,chainsaw:180,shotgun:180,ak:420,sniper:240};
const PISTOL_MAGAZINE=10,PLAYER_BULLET_SPEED=22,PISTOL_RANGE=PLAYER_BULLET_SPEED*.8,SHOTGUN_RANGE=PISTOL_RANGE/3;
const RAIDER_DODGE_COOLDOWN=2;
const DEFAULT_RAIDER_BASES=[[-100,-70],[100,-55],[-100,25],[100,75],[10,-90],[10,100]];
const RAIDER_WEAPONS=[
  {name:'pistol',range:32,cooldown:.8,damage:8,ranged:true},
  {name:'rifle',range:100,cooldown:.55,damage:10,ranged:true},
  {name:'shotgun',range:8,cooldown:1.25,damage:16,ranged:true},
  {name:'axe',range:1.85,cooldown:1.05,damage:20,ranged:false},
  {name:'bat',range:1.45,cooldown:1.05,damage:12,ranged:false},
  {name:'knife',range:1.2,cooldown:.75,damage:9,ranged:false}
];
const STAMINA_DRAIN=10,STAMINA_RECOVERY=15,STAMINA_REST_DELAY=.65;
function staminaSpeedFactor(stamina) {
  return .5+.5*clamp(stamina/45,0,1);
}
const CAR_LAYOUT=[[7,-3,-Math.PI/4],[18,8,Math.PI/2],[-22,-5,Math.PI/2],
  [-53,-6,Math.PI/2],[43,9,0],[83,13,Math.PI/2],[-51,42,0],[-18,56,Math.PI],[56,-84,Math.PI/4]];
function carLocal(p,car) {
  const x=delta(p.x,car.x),z=delta(p.z,car.z),s=Math.sin(car.yaw),c=Math.cos(car.yaw);
  return {x:x*c-z*s,z:x*s+z*c};
}
function carDistance(p,car) {
  const q=carLocal(p,car),x=Math.abs(q.x)-CAR_HALF_WIDTH,z=Math.abs(q.z)-CAR_HALF_LENGTH;
  return Math.hypot(Math.max(x,0),Math.max(z,0))+Math.min(Math.max(x,z),0);
}
function carClosestPoint(p,car) {
  const q=carLocal(p,car),s=Math.sin(car.yaw),c=Math.cos(car.yaw);
  let x=clamp(q.x,-CAR_HALF_WIDTH,CAR_HALF_WIDTH),z=clamp(q.z,-CAR_HALF_LENGTH,CAR_HALF_LENGTH);
  if(Math.abs(q.x)<CAR_HALF_WIDTH && Math.abs(q.z)<CAR_HALF_LENGTH) {
    if(CAR_HALF_WIDTH-Math.abs(q.x)<CAR_HALF_LENGTH-Math.abs(q.z)) x=q.x<0?-CAR_HALF_WIDTH:CAR_HALF_WIDTH;
    else z=q.z<0?-CAR_HALF_LENGTH:CAR_HALF_LENGTH;
  }
  return {x:wrap(car.x+x*c+z*s),z:wrap(car.z-x*s+z*c)};
}
// Entry time along a projectile segment through the rotated vehicle body.
function carHitTime(p,dx,dz,car) {
  if(p.y<.12 || p.y>CAR_HEIGHT) return null;
  const q=carLocal(p,car),s=Math.sin(car.yaw),c=Math.cos(car.yaw);
  const vx=dx*c-dz*s,vz=dx*s+dz*c;
  let enter=0,exit=1;
  for(const [origin,velocity,extent] of [[q.x,vx,CAR_HALF_WIDTH],[q.z,vz,CAR_HALF_LENGTH]]) {
    if(Math.abs(velocity)<1e-9) {if(Math.abs(origin)>extent) return null;continue;}
    const a=(-extent-origin)/velocity,b=(extent-origin)/velocity;
    enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
    if(enter>exit) return null;
  }
  return enter;
}
function circleHitTime(p,dx,dz,e,r) {
  const x=delta(p.x,e.x),z=delta(p.z,e.z),a=dx*dx+dz*dz;
  const c=x*x+z*z-r*r;if(c<=0) return 0;
  if(a<1e-9) return null;
  const b=2*(x*dx+z*dz),disc=b*b-4*a*c;
  if(disc<0) return null;
  const t=(-b-Math.sqrt(disc))/(2*a);return t>=0 && t<=1?t:null;
}
function carCorrection(p,car,radius) {
  const q=carLocal(p,car);
  const nearX=clamp(q.x,-CAR_HALF_WIDTH,CAR_HALF_WIDTH),nearZ=clamp(q.z,-CAR_HALF_LENGTH,CAR_HALF_LENGTH);
  let x=q.x-nearX,z=q.z-nearZ,d=Math.hypot(x,z),depth;
  if(d>0) {
    if(d>=radius) return null;
    depth=radius-d;x/=d;z/=d;
  } else {
    const sx=CAR_HALF_WIDTH-Math.abs(q.x),sz=CAR_HALF_LENGTH-Math.abs(q.z);
    if(sx<sz) {x=q.x<0?-1:1;z=0;depth=radius+sx;}
    else {x=0;z=q.z<0?-1:1;depth=radius+sz;}
  }
  const s=Math.sin(car.yaw),c=Math.cos(car.yaw);
  return {x:(x*c+z*s)*depth,z:(-x*s+z*c)*depth};
}
// Separating axes for two oriented vehicle bodies. The normal points from a to b.
function carOverlap(a,b) {
  const axes=car=>[[Math.cos(car.yaw),-Math.sin(car.yaw)],[Math.sin(car.yaw),Math.cos(car.yaw)]];
  const aa=axes(a),bb=axes(b),x=delta(b.x,a.x),z=delta(b.z,a.z);
  const radius=(basis,axis)=>CAR_HALF_WIDTH*Math.abs(basis[0][0]*axis[0]+basis[0][1]*axis[1])+
    CAR_HALF_LENGTH*Math.abs(basis[1][0]*axis[0]+basis[1][1]*axis[1]);
  let depth=Infinity,nx=0,nz=0;
  for(const [ux,uz] of [...aa,...bb]) {
    const projection=x*ux+z*uz,overlap=radius(aa,[ux,uz])+radius(bb,[ux,uz])-Math.abs(projection);
    if(overlap<=.001) return null;
    if(overlap<depth) {
      depth=overlap;const sign=projection<0?-1:1;nx=ux*sign;nz=uz*sign;
    }
  }
  return {depth,nx,nz};
}
const bodyRadius=(p,player)=>p===player ? .36 : p.heavy ? .46 : .34;
function wallCorrection(p,wall,radius) {
  if(wall.disabled) return null;
  const ax=delta(wall.ax,p.x),az=delta(wall.az,p.z);
  const vx=wall.bx-wall.ax,vz=wall.bz-wall.az,len=vx*vx+vz*vz;
  if(len<1e-8) return null;
  const t=clamp(-(ax*vx+az*vz)/len,0,1);
  let x=-(ax+t*vx),z=-(az+t*vz),d=Math.hypot(x,z);
  if(d>=radius) return null;
  if(d<1e-6) {const l=Math.sqrt(len);x=-vz/l;z=vx/l;}
  else {x/=d;z/=d;}
  return {x:x*(radius-d),z:z*(radius-d)};
}
const CELL=12,GRID=2*WORLD/CELL;
const cell=n=>((Math.floor((n+WORLD)/CELL)%GRID)+GRID)%GRID;
function indexWalls(walls) {
  const grid=Array.from({length:GRID*GRID},()=>[]);
  for(const w of walls) {
    const x0=Math.floor((Math.min(w.ax,w.bx)-.9+WORLD)/CELL),x1=Math.floor((Math.max(w.ax,w.bx)+.9+WORLD)/CELL);
    const z0=Math.floor((Math.min(w.az,w.bz)-.9+WORLD)/CELL),z1=Math.floor((Math.max(w.az,w.bz)+.9+WORLD)/CELL);
    for(let x=x0;x<=x1;x++) for(let z=z0;z<=z1;z++)
      grid[((z%GRID+GRID)%GRID)*GRID+(x%GRID+GRID)%GRID].push(w);
  }
  return grid;
}
const MELEE={hands:{duration:.46,hit:.24,range:1.35,damage:15},
  axe:{duration:.76,hit:.40,range:2.2,damage:32},
  pickaxe:{duration:.76,hit:.40,range:1.9,damage:38},
  shovel:{duration:.68,hit:.36,range:1.9,damage:30},
  light:{duration:.55,hit:.29,range:1.45,damage:22}};
const ZOMBIE_ATTACK={duration:.8,hit:.36};
const SAW_TANK=18,SAW_CAN_LIMIT=2;
const DAY_LENGTH=60,NIGHT_LENGTH=90,CYCLE_LENGTH=DAY_LENGTH+NIGHT_LENGTH,TWILIGHT=10;
const smooth=n=>{const t=clamp(n,0,1);return t*t*(3-2*t);};
function worldClock(elapsed) {
  const t=((elapsed%CYCLE_LENGTH)+CYCLE_LENGTH)%CYCLE_LENGTH,night=t>=DAY_LENGTH;
  const daylight=night?0:Math.min(elapsed<CYCLE_LENGTH?1:smooth(t/TWILIGHT),smooth((DAY_LENGTH-t)/TWILIGHT));
  return {night,daylight,day:Math.floor(elapsed/CYCLE_LENGTH)+1,
    remaining:night?CYCLE_LENGTH-t:DAY_LENGTH-t};
}
function nightTimeAt(t) {
  return Math.floor(t/CYCLE_LENGTH)*NIGHT_LENGTH+clamp(t%CYCLE_LENGTH-DAY_LENGTH,0,NIGHT_LENGTH);
}
const Navigation=typeof module!=='undefined' && module.exports ? require('./navigation.js').Navigation : globalThis.OutpostNavigation.Navigation;
const Wildlife=typeof module!=='undefined' && module.exports ? require('./wildlife.js') : globalThis.OutpostWildlife;
class Game {
  constructor({move, spawn, blocked, walls=[], doors=[], bags=[], streetProps=[], hazards=[], containers=[],trees=[], cars=CAR_LAYOUT, raiderBases=DEFAULT_RAIDER_BASES, raiderTentAreas=[], random=Math.random} = {}) {
    this.random=random;
    this.containers=containers.map((c,i)=>({...c,id:'cabinet-'+i,container:true,looted:false}));
    this.trees=trees.map(t=>({...t,hits:0,felled:false}));
    for(const tree of this.trees) if(tree.wall) tree.wall.disabled=false;
    this.hasAxe=true;this.wood=0;this.campfires=[];
    this.toolDurability={...TOOL_DURABILITY,ak:0,sniper:0};
    this.hasAk=false;this.hasSniper=false;
    this.walls=walls;this.doors=doors;
    this.hazards=hazards;this.hazardCooldown=0;
    this.bags=bags.map((b,i)=>({...b,id:'bag-'+i,hp:80,maxHp:80,carried:false}));
    this.streetProps=streetProps.map((b,i)=>({...b,id:'street-'+i,streetProp:true,hp:80,maxHp:80,carried:false}));
    this.obstacles=[...this.doors,...this.bags,...this.streetProps];this.carriedBag=null;
    this.nextBagId=bags.length;this.hasShovel=false;this.clothBags=0;this.sand=0;
    this.digging=null;this.crafting=null;
    for(const bag of this.bags) this.updateBagSegment(bag);
    for(const prop of this.streetProps) this.updateBagSegment(prop);
    this.wallGrid=indexWalls(walls);this.carBlocked=false;
    this.bags=this.bags.filter(b=>{
      for(let i=0;i<=4;i++) {
        const p={x:b.ax+(b.bx-b.ax)*i/4,z:b.az+(b.bz-b.az)*i/4};
        if(this.wallGrid[cell(p.z)*GRID+cell(p.x)].some(w=>wallCorrection(p,w,.3)) ||
          this.doors.some(d=>doorPoint(p,d).distance<.45)) return false;
      }
      return true;
    });
    this.obstacles=[...this.doors,...this.bags,...this.streetProps];
    this.navigation=walls.length || doors.length || bags.length || streetProps.length ? new Navigation((x,z)=>{
      const p={x,z};return this.wallGrid[cell(z)*GRID+cell(x)].some(w=>wallCorrection(p,w,.38));
    }) : null;
    this.baseMove = move || ((p,dx,dz) => {p.x=wrap(p.x+dx);p.z=wrap(p.z+dz);return true;});
    this.move = (p,dx,dz)=>this.moveBody(p,dx,dz);
    this.spawn = spawn || ((p,a) => ({x:wrap(p.x+Math.cos(a)*20),z:wrap(p.z+Math.sin(a)*20),y:p.y}));
    this.blocked = blocked || ((x,y,z,dx,dz)=>{
      if(y>1.5 || y<.3) return false;
      const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.08));
      for(let i=0;i<=steps;i++) {
        const p={x:wrap(x+dx*i/steps),z:wrap(z+dz*i/steps)};
        if(this.wallGrid[cell(p.z)*GRID+cell(p.x)].some(w=>wallCorrection(p,w,.08))) return true;
      }
      return false;
    });
    this.player = {x:0,y:0,z:0,hp:100,stamina:100,hunger:100,hydration:100,rations:2,waterBottles:2,rawMeat:0,cookedMeat:0,
      ammo:PISTOL_MAGAZINE,reserveAmmo:72,medkits:3,kills:0,aimX:0,aimZ:1};
    this.remoteTargets=[];this.externalEnemyState=false;this.playerDamageEvents=[];this.playerMeleeEvents=[];this.enemyDamageEvents=[];this.projectileEvents=[];this.npcDamageEvents=[];
    this.enemies=[];this.shots=[];this.corpses=[];this.stains=[];this.bloodBursts=[];this.sequence=0;this.stainSequence=0;
    this.raiders=[];this.raiderGroups=[];this.raiderSpeech=[];this.raiderSequence=0;
    this.raiderBases=raiderBases;
    this.raiderTentAreas=raiderTentAreas;
    this.createRaiders();
    this.wave=0;this.timer=0;this.elapsed=0;this.phase='waiting';
    this.remaining=0;this.spawnClock=0;this.score=0;
    this.input={x:0,z:0,aimX:0,aimZ:1,firing:false};
    this.cooldown=this.reload=this.dash=this.dashWait=0;
    this.staminaRest=STAMINA_REST_DELAY;
    this.melee=null;this.swingSide=-1;
    this.looting=null;this.lootResult=null;this.lootSequence=0;this.healing=null;this.healComplete=0;this.healInterrupted=0;
    this.repairing=null;this.repairComplete=0;
    this.sawFuel=SAW_TANK;this.sawCans=1;this.sawReload=0;this.sawRunning=false;this.sawHitClock=0;
    this.shotgunAmmo=6;this.shotgunReserve=18;this.shotgunReload=0;this.shotgunCooldown=0;
    this.akAmmo=0;this.akReserve=0;this.akReload=0;this.akCooldown=0;this.akBursting=false;this.akBurstAngle=0;
    this.sniperAmmo=0;this.sniperReserve=0;this.sniperReload=0;this.sniperCooldown=0;
    this.driving=false;
    this.cars=cars.map(([x,z,yaw],id)=>({id,x,z,yaw,hp:100,fuel:100,repairKits:2,fuelCans:2,exploded:false,explosion:null}));
    this.car=this.cars[0];
    this.carExplosion=null;this.explosionSequence=0;this.carImpact=null;this.impactSequence=0;
    this.carCollision=null;this.carCollisionSequence=0;
    this.deer=Wildlife.createDeer(this.trees);this.noiseEvents=[];this.noiseClock=0;
    this.deerCarcasses=[];this.cooking=null;
    for(const d of this.deer) this.resolveBody(d,.34,Math.sin(d.yaw),Math.cos(d.yaw));
  }
  snapshotInventory() {
    const p=this.player;
    return {player:{ammo:p.ammo,reserveAmmo:p.reserveAmmo,medkits:p.medkits,rations:p.rations,
      waterBottles:p.waterBottles,rawMeat:p.rawMeat,cookedMeat:p.cookedMeat},
      hasAxe:this.hasAxe,wood:this.wood,toolDurability:{...this.toolDurability},hasAk:this.hasAk,hasSniper:this.hasSniper,
      hasShovel:this.hasShovel,clothBags:this.clothBags,sand:this.sand,sawFuel:this.sawFuel,sawCans:this.sawCans,
      shotgunAmmo:this.shotgunAmmo,shotgunReserve:this.shotgunReserve,akAmmo:this.akAmmo,akReserve:this.akReserve,
      sniperAmmo:this.sniperAmmo,sniperReserve:this.sniperReserve};
  }
  restoreInventory(saved) {
    if(!saved)return;
    Object.assign(this.player,saved.player||{});
    for(const key of ['hasAxe','wood','hasAk','hasSniper','hasShovel','clothBags','sand','sawFuel','sawCans',
      'shotgunAmmo','shotgunReserve','akAmmo','akReserve','sniperAmmo','sniperReserve'])
      if(Number.isFinite(saved[key])||typeof saved[key]==='boolean')this[key]=saved[key];
    if(saved.toolDurability&&typeof saved.toolDurability==='object')
      for(const [tool,value] of Object.entries(saved.toolDurability))
        if(Object.hasOwn(this.toolDurability,tool)&&Number.isFinite(value))this.toolDurability[tool]=value;
  }
  createRaiders() {
    const centers=this.raiderBases;
    for(let groupId=0;groupId<centers.length;groupId++) {
      const [cx,cz]=centers[groupId],count=4+Math.floor(this.random()*5),members=[];
      for(let i=0;i<count;i++) {
        let x=cx,z=cz,placed=false;
        for(let attempt=0;attempt<60;attempt++) {
          const angle=i/count*Math.PI*2+this.random()*.24,radius=2.4+this.random()*1.5;
          x=cx+Math.cos(angle)*radius;z=cz+Math.sin(angle)*radius;
          const point={x,z},wall=this.wallGrid[cell(z)*GRID+cell(x)].some(w=>wallCorrection(point,w,.65));
          const insideTent=this.raiderTentAreas.some(t=>{
            if(t.banditBase!==groupId) return false;
            const dx=point.x-t.x,dz=point.z-t.z,co=Math.cos(t.yaw),si=Math.sin(t.yaw);
            return Math.abs(co*dx-si*dz)<t.halfX+.48 && Math.abs(si*dx+co*dz)<t.halfZ+.48;
          });
          if(!wall && !insideTent && members.every(m=>distance(m,point)>1.2)) {placed=true;break;}
        }
        if(!placed) continue;
        const actor={id:++this.raiderSequence,groupId,x,y:0,z,
          yaw:this.random()*Math.PI*2,variant:(groupId*3+i)%11,hp:70,maxHp:70,speed:0,alertedUntil:0,
          // Guarantee each camp a rifle, an axe and a shotgun; remaining
          // members keep a mixed, randomized loadout.
          weapon:i===0?'rifle':i===1?'axe':i===2?'shotgun':RAIDER_WEAPONS[Math.floor(this.random()*RAIDER_WEAPONS.length)].name,
          cooldown:0,attack:null,phase:this.random()*6.28,speechUntil:0,alive:true,
          dodgeCooldown:this.random()*RAIDER_DODGE_COOLDOWN,dodgeUntil:0,dodgeX:0,dodgeZ:0,
          baseX:cx,baseZ:cz,patrolTarget:null};
        members.push(actor);this.raiders.push(actor);
      }
      this.raiderGroups.push(members);
    }
  }
  soundRaiderAlarm(source,target=this.player) {
    const group=this.raiderGroups[source.groupId];
    if(!group) return;
    const queue=[source],spoken=new Set([source.id]);
    source.speechUntil=this.elapsed+1.5;source.alertedUntil=Infinity;source.lastKnown={x:target.x,z:target.z};source.targetId=target.id;
    this.raiderSpeech.push({id:source.id,until:this.elapsed+1.5});
    while(queue.length) {
      const speaker=queue.shift();
      for(const listener of group) {
        if(spoken.has(listener.id) || distance(speaker,listener)>5 || !listener.alive) continue;
        spoken.add(listener.id);listener.speechUntil=this.elapsed+1.5;
        listener.alertedUntil=Infinity;listener.lastKnown={x:target.x,z:target.z};listener.targetId=target.id;
        this.raiderSpeech.push({id:listener.id,until:this.elapsed+1.5});queue.push(listener);
      }
    }
    const driver=group.find(r=>r.alive && !r.drivingCarId && !r.boardingCarId);
    if(driver && !group.some(r=>r.drivingCarId!=null || r.boardingCarId!=null)) {
      let closest=null,range=28;
      for(const car of this.cars) {
        const d=distance(driver,car);
        if(car.hp>0 && car.fuel>0 && !car.raiderDriver && !car.raiderBoarder && !(this.driving && car===this.car) && d<range) {closest=car;range=d;}
      }
      if(closest) {
        closest.raiderBoarder=driver.id;driver.boardingCarId=closest.id;
        driver.boardingPhase='approach';driver.boardingElapsed=0;driver.boardingProgress=0;
        driver.boardingSide=carLocal(driver,closest).x>=0?1:-1;
      }
    }
  }
  damageRaider(raider,amount,dx=0,dz=0) {
    if(!raider?.alive) return;
    if(this.externalEnemyState && amount>0) this.npcDamageEvents.push({kind:'raider',id:raider.id,amount,dx,dz});
    if(!raider.retaliateUntil || raider.retaliateUntil<=this.elapsed) {
      raider.dodgeUntil=0;
    }
    raider.retaliateUntil=this.elapsed+30;raider.lastKnown={x:this.player.x,z:this.player.z};raider.alertedUntil=Infinity;
    raider.hp=Math.max(0,raider.hp-amount);
    this.spurtBlood(raider,dx,dz,4,true);
    if(raider.hp<=0) {
      raider.alive=false;raider.speed=0;raider.attack=null;raider.diedAt=this.elapsed;
      raider.lootId=`raider-${raider.id}`;raider.looted=false;
      this.stains.push({id:++this.stainSequence,x:raider.x,y:0,z:raider.z,yaw:raider.yaw,age:0});
        if(raider.boardingCarId!=null) {
          const car=this.cars.find(c=>c.id===raider.boardingCarId);
          if(car?.raiderBoarder===raider.id) delete car.raiderBoarder;
          raider.boardingCarId=null;raider.boardingPhase=null;
        }
      if(raider.drivingCarId!=null) {
        const car=this.cars.find(c=>c.id===raider.drivingCarId);
        if(car) {delete car.raiderDriver;car.raiderSpeed=0;}
        raider.drivingCarId=null;
      }
      raider.pushX=dx;raider.pushZ=dz;this.player.kills++;this.score+=75;
    }
  }
  incomingRaiderShot(actor) {
    const targetHeight=(actor.y||0)+1.05;
    for(const shot of this.shots) {
      if(shot.owner==='raider' || shot.life<=0 || !Number.isFinite(shot.dx) || !Number.isFinite(shot.dz)) continue;
      if(Math.abs((shot.y||0)-targetHeight)>.85) continue;
      const speed=Math.hypot(shot.dx,shot.dz);if(speed<.1) continue;
      const ux=shot.dx/speed,uz=shot.dz/speed,rx=delta(actor.x,shot.x),rz=delta(actor.z,shot.z);
      const along=rx*ux+rz*uz,reach=speed*Math.min(shot.life,.9);
      if(along<.05 || along>reach) continue;
      const side=Math.abs(rx*uz-rz*ux);
      if(side<.78) return {x:ux,z:uz,arrival:along/speed};
    }
    return null;
  }
  findRaiderDodge(actor,shot) {
    const sideX=-shot.z,sideZ=shot.x,candidates=[];
    for(const sign of [-1,1]) {
      const dx=sideX*sign,dz=sideZ*sign;let clear=true;
      for(const step of [.25,.5,.8,1.05]) {
        const point={x:wrap(actor.x+dx*step),z:wrap(actor.z+dz*step)};
        if(this.wallGrid[cell(point.z)*GRID+cell(point.x)].some(w=>wallCorrection(point,w,.36)) ||
          this.cars.some(car=>carDistance(point,car)<.48) ||
          this.obstacles.some(o=>o.hp>0 && !o.carried && wallCorrection(point,o,o.streetProp?.45:.34))) {clear=false;break;}
      }
      if(clear) candidates.push({x:dx,z:dz,score:distance({x:actor.x+dx,z:actor.z+dz},this.player)});
    }
    candidates.sort((a,b)=>a.score-b.score);
    return candidates[0]||null;
  }
  raiderShotBlocked(x,z,dx,dz) {
    const shotY=1.4;
    if(this.blocked(x,shotY,z,dx,dz)) return true;
    const length=Math.hypot(dx,dz),steps=Math.max(1,Math.ceil(length/.08));
    for(let i=0;i<=steps;i++) {
      const point={x:wrap(x+dx*i/steps),z:wrap(z+dz*i/steps)};
      const obstacle=this.nearestObstacle(point,.3);
      if(obstacle && this.doorDistance(point,obstacle)<=
        (obstacle.streetProp?obstacle.radius+.06:obstacle.maxHp===80?.28:.09) &&
        shotY>=(obstacle.streetProp?.3:.3) &&
        shotY<=(obstacle.streetProp?obstacle.height:obstacle.maxHp===80?.65:2.8)) return true;
    }
    return false;
  }
  moveRaiderToward(actor,target,dt,maxSpeed=4.8) {
    const dx=delta(target.x,actor.x),dz=delta(target.z,actor.z),d=Math.hypot(dx,dz);
    if(d<.01) {actor.speed=0;return 0;}
    const yaw=Math.atan2(dx,dz),turn=Math.atan2(Math.sin(yaw-actor.yaw),Math.cos(yaw-actor.yaw));
    actor.yaw+=clamp(turn,-dt*6,dt*6);actor.speed=Math.min(maxSpeed,actor.speed+dt*9);
    actor.phase+=dt*actor.speed*5;
    const step=Math.min(actor.speed*dt,d);this.move(actor,dx/d*step,dz/d*step);
    return d;
  }
  fireRaiderShot(actor,weapon,target=this.driving?this.car:this.player) {
    const muzzleX=wrap(actor.x+Math.sin(actor.yaw)*.62),muzzleZ=wrap(actor.z+Math.cos(actor.yaw)*.62);
    const tx=delta(target.x,muzzleX),tz=delta(target.z,muzzleZ),length=Math.hypot(tx,tz)||1;
    const base=Math.atan2(tx,tz),pellets=weapon.name==='shotgun'?5:1,speed=38;
    for(let i=0;i<pellets;i++) {
      const angle=base+(pellets>1?(this.random()-.5)*.18:0);
      this.shots.push({id:++this.sequence,owner:'raider',raiderId:actor.id,x:muzzleX,
        // Keep bullets at a height where the world collision test checks walls.
        y:(actor.y||0)+1.4,z:muzzleZ,dx:Math.sin(angle)*speed,dz:Math.cos(angle)*speed,
        life:100/speed,remainingRange:100,damage:weapon.damage});
      this.lastRaiderShot=this.sequence;
    }
    actor.muzzleFlashUntil=this.elapsed+(weapon.name==='shotgun'?.12:.075);
  }
  updateRaiders(dt) {
    const p=this.player,spoken=new Set(this.raiderSpeech.filter(s=>s.until>this.elapsed).map(s=>s.id));
    this.raiderSpeech=this.raiderSpeech.filter(s=>s.until>this.elapsed);
    for(const actor of this.raiders) {
      actor.cooldown=Math.max(0,actor.cooldown-dt);
      actor.dodgeCooldown=Math.max(0,(actor.dodgeCooldown||0)-dt);
      if(!actor.alive) continue;
      const candidates=[{... (this.driving?this.car:p),id:'local-player',local:true,vehicle:this.driving},
        ...(this.remoteTargets||[]).filter(target=>target&&target.hp>0&&!target.driving)];
      const target=candidates.reduce((best,candidate)=>
        Math.hypot(delta(candidate.x,actor.x),delta(candidate.z,actor.z))<Math.hypot(delta(best.x,actor.x),delta(best.z,actor.z))?candidate:best,
        candidates[0]);
      const dx=delta(target.x,actor.x),dz=delta(target.z,actor.z),d=Math.hypot(dx,dz);
      const underFire=actor.retaliateUntil>this.elapsed;
      if(d>50 && !underFire) {
        const leavingCombat=actor.alertedUntil>this.elapsed || !!actor.lastKnown ||
          actor.boardingCarId!=null || actor.drivingCarId!=null;
        actor.alertedUntil=0;actor.lastKnown=null;actor.attack=null;actor.speed=Math.max(0,actor.speed-dt*5);
        actor.retaliateUntil=0;actor.dodgeUntil=0;
        if(leavingCombat) {actor.patrolTarget=null;actor.patrolBlocked=0;}
        if(actor.boardingCarId!=null) {
          const car=this.cars.find(c=>c.id===actor.boardingCarId);
          if(car?.raiderBoarder===actor.id) delete car.raiderBoarder;
          actor.boardingCarId=null;actor.boardingPhase=null;actor.boardingProgress=0;
        }
        if(actor.drivingCarId!=null) {
          const car=this.cars.find(c=>c.id===actor.drivingCarId);if(car) {delete car.raiderDriver;car.raiderSpeed=0;}
          actor.drivingCarId=null;
        }
      }
      if(actor.boardingCarId!=null) {
        const car=this.cars.find(c=>c.id===actor.boardingCarId);
        if(!car || car.hp<=0 || car.fuel<=0 || (this.driving && car===this.car)) {
          if(car?.raiderBoarder===actor.id) delete car.raiderBoarder;
          actor.boardingCarId=null;actor.boardingPhase=null;actor.boardingProgress=0;actor.speed=0;
        } else {
          const side=actor.boardingSide||1,co=Math.cos(car.yaw),si=Math.sin(car.yaw),offset=side*1.55;
          const targetX=wrap(car.x+offset*co),targetZ=wrap(car.z-offset*si);
          const tx=delta(targetX,actor.x),tz=delta(targetZ,actor.z),td=Math.hypot(tx,tz);
          const desiredYaw=Math.atan2(delta(car.x,actor.x),delta(car.z,actor.z));
          const turn=Math.atan2(Math.sin(desiredYaw-actor.yaw),Math.cos(desiredYaw-actor.yaw));
          actor.yaw+=clamp(turn,-dt*6,dt*6);
          actor.attack=null;
          if(actor.boardingPhase==='enter') {
            actor.speed=0;actor.boardingElapsed+=dt;
            actor.boardingProgress=clamp(actor.boardingElapsed/.85,0,1);
            if(actor.boardingProgress>=1) {
              car.raiderDriver=actor.id;delete car.raiderBoarder;
              actor.drivingCarId=car.id;actor.boardingCarId=null;actor.boardingPhase=null;
            }
          } else {
            actor.speed=Math.min(2.2,actor.speed+dt*7);actor.phase+=dt*actor.speed*5;
            if(td<.78) {actor.boardingPhase='enter';actor.boardingElapsed=0;actor.boardingProgress=0;actor.speed=0;}
            else {
              const step=Math.min(actor.speed*dt,td);
              this.move(actor,tx/td*step,tz/td*step);
            }
          }
          continue;
        }
      }
      const facingX=Math.sin(actor.yaw),facingZ=Math.cos(actor.yaw),front=dx*facingX+dz*facingZ>0;
      // Nearby raiders can hear a survivor through walls; line of sight still
      // gates their shots below, while navigation guides them around the wall.
      const canSee=d<=(front?10:2);
      if(canSee && actor.alertedUntil<=this.elapsed && !spoken.has(actor.id)) {
        this.soundRaiderAlarm(actor,target);
        for(const member of this.raiderGroups[actor.groupId]||[]) if(member.speechUntil>this.elapsed) spoken.add(member.id);
      }
      if(actor.alertedUntil<=this.elapsed) {
        actor.attack=null;
        if(!actor.patrolTarget || distance(actor,actor.patrolTarget)<.55 || actor.patrolBlocked>1.2) {
          const angle=this.random()*Math.PI*2,radius=1.8+this.random()*5;
          actor.patrolTarget={x:actor.baseX+Math.cos(angle)*radius,z:actor.baseZ+Math.sin(angle)*radius};
          actor.patrolBlocked=0;
        }
        const tx=delta(actor.patrolTarget.x,actor.x),tz=delta(actor.patrolTarget.z,actor.z),td=Math.hypot(tx,tz);
        if(td>.1) {
          const yaw=Math.atan2(tx,tz),turn=Math.atan2(Math.sin(yaw-actor.yaw),Math.cos(yaw-actor.yaw));
          actor.yaw+=clamp(turn,-dt*4,dt*4);actor.speed=Math.min(1.35,actor.speed+dt*5);actor.phase+=dt*actor.speed*5;
          const ox=actor.x,oz=actor.z,step=Math.min(actor.speed*dt,td);
          this.move(actor,Math.sin(actor.yaw)*step,Math.cos(actor.yaw)*step);
          actor.patrolBlocked=Math.hypot(delta(actor.x,ox),delta(actor.z,oz))<step*.2
            ? actor.patrolBlocked+dt : 0;
        }
        continue;
      }
      actor.lastKnown={x:target.x,z:target.z};actor.targetId=target.id;
      if(actor.drivingCarId!=null) {
        const car=this.cars.find(c=>c.id===actor.drivingCarId);
        if(!car || car.hp<=0 || car.fuel<=0) {
          if(car) delete car.raiderDriver;actor.drivingCarId=null;
        } else if(d>2.2) {
          const desiredYaw=Math.atan2(delta(target.x,car.x),delta(target.z,car.z));
          const turn=Math.atan2(Math.sin(desiredYaw-car.yaw),Math.cos(desiredYaw-car.yaw));
          const priorCar=this.car,priorDriving=this.driving;this.car=car;this.driving=true;
          this.turnCar(car.yaw+clamp(turn,-dt*1.65,dt*1.65));
          car.raiderSpeed=Math.min(8,Math.max(2.8,car.raiderSpeed||0)+dt*4);
          this.moveCar(car.x+Math.sin(car.yaw)*car.raiderSpeed*dt,
            car.z+Math.cos(car.yaw)*car.raiderSpeed*dt,car.raiderSpeed,dt);
          this.car=priorCar;this.driving=priorDriving;actor.x=car.x;actor.z=car.z;actor.yaw=car.yaw;
          actor.speed=car.raiderSpeed;continue;
        } else {delete car.raiderDriver;actor.drivingCarId=null;}
      }
      if(actor.drivingCarId==null) {
        const incoming=this.incomingRaiderShot(actor);
        if(incoming && actor.dodgeCooldown<=0) {
          const dodge=this.findRaiderDodge(actor,incoming);
          if(dodge) {
            actor.dodgeX=dodge.x;actor.dodgeZ=dodge.z;
            actor.dodgeUntil=this.elapsed+.24;actor.dodgeCooldown=RAIDER_DODGE_COOLDOWN;
          }
        }
        if(actor.dodgeUntil>this.elapsed) {
          actor.attack=null;actor.speed=5.8;actor.phase+=dt*actor.speed*5;
          const desired=Math.atan2(dx,dz),turn=Math.atan2(Math.sin(desired-actor.yaw),Math.cos(desired-actor.yaw));
          actor.yaw+=clamp(turn,-dt*7,dt*7);
          this.move(actor,actor.dodgeX*actor.speed*dt,actor.dodgeZ*actor.speed*dt);
          continue;
        }
      }
      const weapon=RAIDER_WEAPONS.find(w=>w.name===actor.weapon)||RAIDER_WEAPONS[3];
      const firingLineClear=!this.raiderShotBlocked(actor.x,actor.z,dx,dz);
      const waypoint=this.navigation?.waypoint(actor,target)||target;
      const wx=delta(waypoint.x,actor.x),wz=delta(waypoint.z,actor.z),wd=Math.hypot(wx,wz);
      // Keep following the navigation waypoint around walls until we are
      // actually at it; switching back to the player within .8 m made raiders
      // turn into the wall on the final step of a route around a fence.
      const goal=wd>.3?waypoint:target,gx=delta(goal.x,actor.x),gz=delta(goal.z,actor.z),gd=Math.hypot(gx,gz);
      const faceX=weapon.ranged&&d<=weapon.range&&firingLineClear?dx:(gd>.3?gx:dx);
      const faceZ=weapon.ranged&&d<=weapon.range&&firingLineClear?dz:(gd>.3?gz:dz);
      const desired=Math.atan2(faceX,faceZ),turn=Math.atan2(Math.sin(desired-actor.yaw),Math.cos(desired-actor.yaw));
      actor.yaw+=clamp(turn,-dt*5,dt*5);
      if(weapon.ranged && d<=weapon.range && firingLineClear) {
        actor.speed=0;
        if(!actor.attack && actor.cooldown<=0) actor.attack={age:0,hit:false};
        if(actor.attack) {
          actor.attack.age+=dt;
          if(!actor.attack.hit && actor.attack.age>=.16) {
            actor.attack.hit=true;actor.cooldown=weapon.cooldown;
            this.fireRaiderShot(actor,weapon,target);
          }
          if(actor.attack.age>=.34) actor.attack=null;
        }
      } else if(!weapon.ranged && d<=weapon.range && !this.blocked(actor.x,.95,actor.z,dx,dz)) {
        actor.speed=0;
        if(!actor.attack && actor.cooldown<=0) actor.attack={age:0,hit:false};
        if(actor.attack) {
          actor.attack.age+=dt;
          if(!actor.attack.hit && actor.attack.age>=.28) {
            actor.attack.hit=true;actor.cooldown=weapon.cooldown;
            if(!this.blocked(actor.x,.95,actor.z,dx,dz) && !target.vehicle) {
              if(target.local)p.hp=Math.max(0,p.hp-weapon.damage);
              else this.playerDamageEvents.push({targetId:target.id,amount:weapon.damage});
            }
          }
          if(actor.attack.age>=.5) actor.attack=null;
        }
      } else {
        actor.attack=null;
        actor.speed=Math.min(4.2,actor.speed+dt*8);actor.phase+=dt*actor.speed*5;
        const travel=Math.min(actor.speed*dt,Math.max(0,gd-.65));
        const mx=Math.sin(actor.yaw)*travel,mz=Math.cos(actor.yaw)*travel;
        this.move(actor,mx,mz);
      }
    }
  }
  emitNoise(x,z,radius) {
    this.noiseEvents.push({x:wrap(x),z:wrap(z),radius,life:1.3});
  }
  damageDeer(deer,amount) {
    if(deer.hp<=0) return;
    if(this.externalEnemyState && amount>0) this.npcDamageEvents.push({kind:'deer',id:deer.id,amount,dx:0,dz:0});
    deer.hp=Math.max(0,deer.hp-amount);
    if(deer.hp>0) {deer.flee=5;return;}
    deer.diedAt=this.elapsed;deer.speed=0;
    this.deerCarcasses.push({id:'deer-carcass-'+deer.id,carcass:true,deerId:deer.id,
      x:deer.x,z:deer.z,y:0,yaw:deer.yaw,age:0,looted:false});
  }
  applyEnemyDamage(id,amount) {
    const enemy=this.enemies.find(e=>e.id===id&&e.hp>0);
    if(!enemy || !Number.isFinite(amount) || amount<=0)return false;
    enemy.hp=Math.max(0,enemy.hp-amount);
    if(enemy.hp<=0)this.award(enemy);
    return true;
  }
  applyNpcDamage(kind,id,amount,dx=0,dz=0) {
    if(!Number.isFinite(amount)||amount<=0)return false;
    if(kind==='raider') {
      const raider=this.raiders.find(r=>r.id===id&&r.alive);
      if(!raider)return false;
      this.damageRaider(raider,amount,dx,dz);return true;
    }
    if(kind==='deer') {
      const deer=this.deer.find(d=>d.id===id&&d.hp>0);
      if(!deer)return false;
      this.damageDeer(deer,amount);return true;
    }
    return false;
  }
  nearCampfire() {return this.campfires.some(f=>distance(f,this.player)<=2.5);}
  nearestCar(p,range=3.2) {
    let best=null;
    for(const car of this.cars) {
      const d=distance(p,car);
      if(d<=range) {best=car;range=d;}
    }
    return best;
  }
  selectCar(car) {
    if(!car || !this.cars.includes(car) || (car!==this.car && (this.driving || this.repairing))) return false;
    if(car!==this.car) {
      car.fuelCans=this.car.fuelCans;car.repairKits=this.car.repairKits;this.car=car;
    }
    return true;
  }
  moveBody(p,dx,dz) {
    const length=Math.hypot(dx,dz);
    if(length<1e-8) return true;
    const steps=Math.max(1,Math.ceil(length/.15)),startX=p.x,startZ=p.z,r=bodyRadius(p,this.player);
    for(let i=0;i<steps;i++) {
      this.baseMove(p,dx/steps,dz/steps);
      this.resolveBody(p,r,dx/length,dz/length);
    }
    return Math.hypot(delta(p.x,startX),delta(p.z,startZ))>1e-5;
  }
  resolveBody(p,r,dirX,dirZ) {
      // Project out of nearby solid shapes, repeating for crowded corners.
      for(let pass=0;pass<5;pass++) {
        let corrected=false;
        for(const vehicle of this.cars) {
          const car=carCorrection(p,vehicle,r);
          if(car) {p.x=wrap(p.x+car.x);p.z=wrap(p.z+car.z);corrected=true;}
        }
        for(const wall of this.wallGrid[cell(p.z)*GRID+cell(p.x)]) {
          const correction=wallCorrection(p,wall,r);
          if(correction) {p.x=wrap(p.x+correction.x);p.z=wrap(p.z+correction.z);corrected=true;}
        }
        for(const door of this.obstacles) if(door.hp>0 && !door.carried) {
          const correction=wallCorrection(p,door,r+(door.streetProp ? door.radius : door.maxHp===80 ? .28 : .06));
          if(correction) {p.x=wrap(p.x+correction.x);p.z=wrap(p.z+correction.z);corrected=true;}
        }
        const separate=other=>{
          if(other===p || other.hp<=0 || Math.abs((other.y||0)-(p.y||0))>1.2) return;
          let x=delta(p.x,other.x),z=delta(p.z,other.z),d=Math.hypot(x,z);
          const min=r+bodyRadius(other,this.player);
          if(d>=min) return;
          if(d<1e-6) {x=-dirX;z=-dirZ;d=0;}
          else {x/=d;z/=d;}
          p.x=wrap(p.x+x*(min-d));p.z=wrap(p.z+z*(min-d));corrected=true;
        };
        if(!this.driving) separate(this.player);
        for(const other of this.enemies) separate(other);
        if(!corrected) break;
      }
  }
  setInput(data) {
    let x=clamp(data.x||0,-1,1),z=clamp(data.z||0,-1,1),len=Math.hypot(x,z);
    if(len>1){x/=len;z/=len;}
    this.input={...data,x,z};
  }
  doorDistance(p,door) {return doorPoint(p,door).distance;}
  nearestDoor(p,range=2) {
    let best=null;
    for(const door of this.doors) if(door.hp>0) {
      const d=this.doorDistance(p,door);
      if(d<=range) {range=d;best=door;}
    }
    return best;
  }
  nearestObstacle(p,range=2) {
    let best=null;
    for(const d of this.obstacles) if(d.hp>0 && !d.carried) {
      const distance=Math.max(0,this.doorDistance(p,d)-(d.streetProp?d.radius:0));
      if(distance<=range) {range=distance;best=d;}
    }
    return best;
  }
  updateBagSegment(b) {
    const length=b.streetProp?b.halfSegment:.30;
    const alongZ=b.streetProp && !b.axisX;
    const dx=(alongZ?Math.sin(b.yaw):Math.cos(b.yaw))*length;
    const dz=(alongZ?Math.cos(b.yaw):-Math.sin(b.yaw))*length;
    b.ax=b.x-dx;b.az=b.z-dz;b.bx=b.x+dx;b.bz=b.z+dz;
  }
  bagPlacement() {
    const p=this.player,yaw=Math.atan2(p.aimX,p.aimZ);
    const reach=this.carriedBag?.streetProp ? Math.max(1.4,this.carriedBag.radius+.9) : 1.4;
    return {x:wrap(p.x+p.aimX*reach),z:wrap(p.z+p.aimZ*reach),yaw};
  }
  bagFits(bag,ignore=null) {
    const test={...ignore,...bag};this.updateBagSegment(test);
    const radius=test.streetProp?test.radius:.3;
    for(let i=0;i<=4;i++) {
      const p={x:wrap(test.ax+(test.bx-test.ax)*i/4),z:wrap(test.az+(test.bz-test.az)*i/4)};
      if(this.wallGrid[cell(p.z)*GRID+cell(p.x)].some(w=>wallCorrection(p,w,radius))) return false;
      if(this.cars.some(c=>carDistance(p,c)<radius) || distance(p,this.player)<radius+.35) return false;
      if(this.enemies.some(e=>e.hp>0 && distance(p,e)<radius+.35)) return false;
      if(this.obstacles.some(d=>d!==ignore && d.hp>0 && !d.carried &&
        this.doorDistance(p,d)<radius+(d.streetProp?d.radius:d.maxHp===80 ? .26 : .02))) return false;
    }
    return true;
  }
  nearestBag(p,range=1.7) {
    let best=null;
    for(const b of [...this.bags,...this.streetProps]) if(b.hp>0 && !b.carried) {
      const d=Math.max(0,this.doorDistance(p,b)-(b.streetProp?b.radius:0));
      if(d<=range) {range=d;best=b;}
    }
    return best;
  }
  interactBag() {
    if(this.phase==='ended' || this.driving || this.looting || this.repairing || this.digging || this.crafting) return false;
    if(this.carriedBag) {
      const place=this.bagPlacement();
      if(!this.bagFits(place,this.carriedBag)) return false;
      Object.assign(this.carriedBag,place,{carried:false});this.updateBagSegment(this.carriedBag);
      this.carriedBag=null;return true;
    }
    const bag=this.nearestBag(this.player);
    if(!bag) return false;
    bag.carried=true;this.carriedBag=bag;this.melee=null;this.dash=0;return true;
  }
  toggleDoor(id) {
    const door=this.doors.find(d=>d.id===id);
    if(!door || door.hp<=0 || this.driving || this.carriedBag || this.doorDistance(this.player,door)>2.5) return false;
    const open=!door.open;
    for(const d of this.doors) if(d.group===door.group && d.hp>0) d.open=open;
    return true;
  }
  damageDoor(door,amount) {
    if(!door || door.hp<=0) return;
    door.hp=Math.max(0,door.hp-amount);
  }
  damageCar(amount,point,car=this.car) {
    if(car.hp<=0) return;
    car.hp=Math.max(0,car.hp-amount);
    this.carImpact={id:++this.impactSequence,x:point.x,y:point.y??1,z:point.z,age:0};
    const driver=this.raiders.find(r=>r.id===car.raiderDriver && r.alive);
    if(driver) {
      this.damageRaider(driver,Math.max(1,amount*.22),point.x-car.x,point.z-car.z);
      if(car.hp<=0 && driver.alive) this.ejectRaiderDriver(car,18);
    }
  }
  ejectRaiderDriver(car,damage=18) {
    const driver=this.raiders.find(r=>r.id===car.raiderDriver && r.alive);
    if(!driver) {delete car.raiderDriver;car.raiderSpeed=0;return;}
    const side=driver.id%2 ? 1 : -1,co=Math.cos(car.yaw),si=Math.sin(car.yaw);
    driver.x=wrap(car.x+side*1.8*co);driver.z=wrap(car.z-side*1.8*si);
    driver.y=0;driver.yaw=car.yaw;driver.speed=0;driver.drivingCarId=null;
    delete car.raiderDriver;car.raiderSpeed=0;
    this.resolveBody(driver,.36,side*co,-side*si);
    this.damageRaider(driver,damage,side*co,-side*si);
  }
  meleeImpact(range,damage,aimX,aimZ) {
    const p=this.player,candidates=[];
    const add=(kind,object,point,d)=>{
      const dx=delta(point.x,p.x),dz=delta(point.z,p.z);
      if(d<=range && dx*aimX+dz*aimZ>0 && !this.blocked(p.x,p.y+1,p.z,dx,dz))
        candidates.push({kind,object,point,d});
    };
    for(const e of this.enemies) if(e.hp>0 && Math.abs(e.y-p.y)<1.2) add('enemy',e,e,distance(p,e));
    for(const r of this.raiders) if(r.alive) add('raider',r,r,distance(p,r));
    for(const o of this.obstacles) if(o.hp>0 && !o.carried) {
      const point=doorPoint(p,o);add('obstacle',o,point,point.distance);
    }
    if(!this.driving) {
      for(const car of this.cars) {
        const point=carClosestPoint(p,car);add('car',car,point,distance(p,point));
      }
    }
    const hit=candidates.sort((a,b)=>a.d-b.d)[0];
    if(!hit) return;
    if(hit.kind==='car') this.damageCar(damage,{...hit.point,y:p.y+1},hit.object);
    else if(hit.kind==='obstacle') this.damageDoor(hit.object,damage);
    else if(hit.kind==='raider') {
      this.damageRaider(hit.object,damage,aimX*3,aimZ*3);
    } else {
      if(hit.kind==='enemy') this.enemyDamageEvents.push({enemyId:hit.object.id,amount:damage,source:'melee'});
      if(!this.externalEnemyState){hit.object.hp-=damage;if(hit.object.hp<=0) this.award(hit.object);}
      this.spurtBlood(hit.object,aimX,aimZ);
    }
  }
  spurtBlood(target,aimX,aimZ,count=12,leaveDrops=false) {
    const length=Math.hypot(aimX,aimZ)||1;
    if(length===1 && aimX===0 && aimZ===0) {aimX=Math.sin(target.yaw||0);aimZ=Math.cos(target.yaw||0);}
    else {aimX/=length;aimZ/=length;}
    this.bloodBursts.push({id:++this.sequence,x:target.x,y:(target.y||0)+.9,z:target.z,
      aimX,aimZ,count,age:0});
    if(leaveDrops) for(let i=0;i<3;i++) {
      const angle=this.random()*Math.PI*2,radius=.16+this.random()*.38;
      this.stains.push({id:++this.stainSequence,x:wrap(target.x+Math.cos(angle)*radius),y:0,
        z:wrap(target.z+Math.sin(angle)*radius),yaw:this.random()*Math.PI*2,age:0,size:.055+this.random()*.035});
    }
  }
  updateDoors(dt) {
    for(const d of this.doors) if(d.hp>0) {
      const target=d.open?d.sign*Math.PI/2:0;
      d.angle+=clamp(target-d.angle,-dt*4,dt*4);
      const c=Math.cos(d.angle),s=Math.sin(d.angle);
      d.bx=d.ax+d.closedX*c+d.closedZ*s;d.bz=d.az-d.closedX*s+d.closedZ*c;
    }
  }
  action(action,position) {
    const p=this.player;
    if(this.phase==='ended') return false;
    if(action==='bag') return this.interactBag();
    if(action==='campfire') {
      if(!this.hasAxe || this.input.item!=='axe' || this.wood<2 || !position ||
        this.driving || this.looting || this.repairing || this.melee || this.carriedBag ||
        distance(p,position)>2.5) return false;
      const test={x:wrap(position.x),z:wrap(position.z)};
      if(this.wallGrid[cell(test.z)*GRID+cell(test.x)].some(w=>wallCorrection(test,w,.65)) ||
        this.cars.some(car=>carDistance(test,car)<1) || this.campfires.some(f=>distance(f,test)<2)) return false;
      this.wood-=2;this.campfires.push({...test,id:this.campfires.length});return true;
    }
    if(this.carriedBag && !['heal','eat','drink','eatMeat'].includes(action)) return false;
    if(action==='cook') {
      if(this.cooking) {this.cooking=null;return true;}
      if(this.driving || this.looting || this.repairing || this.melee || this.reload || this.digging || this.crafting ||
        this.carriedBag || !this.nearCampfire() ||
        p.rawMeat<=0 || p.cookedMeat>=8) return false;
      this.cooking={elapsed:0,duration:4};return true;
    }
    if(this.cooking && !['heal','eat','drink','eatMeat'].includes(action)) return false;
    if(action==='dig' || action==='craftBag') {
      if(!this.hasShovel || this.input.item!=='shovel' || this.driving || this.looting || this.repairing || this.digging || this.crafting || this.melee) return false;
      if(action==='dig' && this.sand<12) {
        const x=delta(this.input.aimX,p.x),z=delta(this.input.aimZ,p.z),len=Math.hypot(x,z);
        this.digging={elapsed:0,duration:1.8,aimX:len>.1?x/len:p.aimX,aimZ:len>.1?z/len:p.aimZ};return true;
      }
      if(action==='craftBag' && this.clothBags>0 && this.sand>0) {this.crafting={elapsed:0,duration:3.2};return true;}
      return false;
    }
    if((this.digging || this.crafting) && !['heal','eat','drink','eatMeat'].includes(action)) return false;
    if(action==='loot') {
      if(this.looting) {this.looting=null;return true;}
      const target=this.lootTarget();
      if(!target || this.driving || this.reload || this.melee || this.repairing) return false;
      const point=lootPoint(target),dx=delta(point.x,this.player.x),dz=delta(point.z,this.player.z);
      const d=Math.hypot(dx,dz)||1,step=Math.max(0,d-.85);
      this.looting={id:target.lootId||target.id,elapsed:0,duration:2.2,startX:this.player.x,startZ:this.player.z,
        endX:wrap(this.player.x+dx/d*step),endZ:wrap(this.player.z+dz/d*step)};return true;
    }
    if(action==='reload' && !this.reload && !this.looting && !this.repairing && p.ammo<PISTOL_MAGAZINE && p.reserveAmmo>0){this.reload=1.4;return true;}
    if(action==='sawReload' && !this.sawReload && !this.looting && !this.repairing && !this.driving && this.sawCans>0 && this.sawFuel<SAW_TANK) {
      this.sawReload=1.8;this.sawRunning=false;return true;
    }
    if(action==='shotgunReload' && !this.shotgunReload && !this.looting && !this.repairing && !this.driving && this.shotgunAmmo<6 && this.shotgunReserve>0) {
      this.shotgunReload=2.4;return true;
    }
    if(action==='akReload' && !this.akReload && !this.looting && !this.repairing && !this.driving && this.akAmmo<30 && this.akReserve>0) {
      this.akReload=2.1;return true;
    }
    if(action==='sniperReload' && !this.sniperReload && !this.looting && !this.repairing && !this.driving && this.sniperAmmo<3 && this.sniperReserve>0) {
      this.sniperReload=2.8;return true;
    }
    if(action==='heal' && this.healing){this.healing=null;return true;}
    if(action==='heal' && p.medkits>0 && p.hp<100 && !this.driving && !this.looting && !this.repairing &&
      !this.melee && !this.digging && !this.crafting && !this.cooking) {
      p.medkits--;this.healing={elapsed:0,duration:3.2};return true;
    }
    if(action==='eat' && p.rations>0 && p.hunger<100) {
      p.rations--;p.hunger=Math.min(100,p.hunger+35);return true;
    }
    if(action==='drink' && p.waterBottles>0 && p.hydration<100) {
      p.waterBottles--;p.hydration=Math.min(100,p.hydration+40);return true;
    }
    if(action==='eatMeat' && p.cookedMeat>0 && p.hunger<100) {
      p.cookedMeat--;p.hunger=Math.min(100,p.hunger+45);return true;
    }
    if(action==='dash' && !this.dashWait && Math.hypot(this.input.x,this.input.z)>0){
      this.dash=.18;this.dashWait=2;return true;
    }
    return false;
  }
  lootTarget() {
    if(this.driving) return null;
    let best=null,range=2.4;
    for(const c of this.corpses) {
      if(c.looted || c.age<.55 || Math.abs(c.y-this.player.y)>1.2) continue;
      const d=distance(this.player,corpsePoint(c));
      if(d<=range) {best=c;range=d;}
    }
    for(const r of this.raiders) {
      if(r.alive || !r.lootId || r.looted || this.elapsed-(r.diedAt||0)<.55) continue;
      const d=distance(this.player,corpsePoint(r));
      if(d<=range) {best=r;range=d;}
    }
    for(const c of this.containers) {
      const d=distance(this.player,c);
      if(!c.looted && d<=range) {best=c;range=d;}
    }
    for(const c of this.deerCarcasses) {
      const d=distance(this.player,c);
      if(!c.looted && c.age>=.55 && this.player.rawMeat<8 && d<=range) {best=c;range=d;}
    }
    return best;
  }
  getLootObject(id) {return this.corpses.find(c=>c.id===id)||this.raiders.find(r=>r.lootId===id)||this.containers.find(c=>c.id===id)||this.deerCarcasses.find(c=>c.id===id);}
  lootPoint(c) {return lootPoint(c);}
  chopTree(aimX,aimZ) {
    if(!this.hasAxe) return false;
    let best=null,range=2.2;
    for(const tree of this.trees) {
      if(tree.felled) continue;
      const dx=delta(tree.x,this.player.x),dz=delta(tree.z,this.player.z),d=Math.hypot(dx,dz);
      if(d<=range && (dx*aimX+dz*aimZ)/(d||1)>.3) {best=tree;range=d;}
    }
    if(!best) return;
    this.wearTool('axe');
    best.lastHitAt=this.elapsed;best.hitX=aimX;best.hitZ=aimZ;
    if(++best.hits>=4) {
      best.felled=true;best.felledAt=this.elapsed;this.wood+=3;
      if(best.wall) best.wall.disabled=true;
      if(this.navigation) {this.navigation.edges=null;this.navigation.key='';}
    }
    return true;
  }
  wearTool(tool,amount=1) {
    if(!(tool in this.toolDurability)) return;
    this.toolDurability[tool]=Math.max(0,this.toolDurability[tool]-amount);
    if(!this.toolDurability[tool]) {
      if(tool==='axe') this.hasAxe=false;
      if(tool==='shovel') this.hasShovel=false;
    }
  }
  collectLoot(c) {
    if(c.looted) return;
    c.looted=true;
    const p=this.player,options=[];
    if(c.carcass) {
      const deer=this.deer.find(d=>d.id===c.deerId);
      const amount=Math.min(8-p.rawMeat,deer?.scale>1?3:2);
      p.rawMeat+=amount;this.lootResult={kind:'rawMeat',amount,id:++this.lootSequence};return;
    }
    if(c.container && (p.rations<6 || p.waterBottles<6)) {
      const kind=p.rations>=6?'water':p.waterBottles>=6?'food':this.random()<.5?'food':'water';
      if(kind==='food') p.rations++; else p.waterBottles++;
      this.lootResult={kind,amount:1,id:++this.lootSequence};return;
    }
    if(c.container && !this.hasAxe) {
      this.hasAxe=true;this.toolDurability.axe=TOOL_DURABILITY.axe;this.lootResult={kind:'axe',amount:1,id:++this.lootSequence};return;
    }
    if(p.reserveAmmo<120) options.push({kind:'ammo',amount:Math.min(24,120-p.reserveAmmo)});
    if(this.shotgunReserve<36) options.push({kind:'shotgunAmmo',amount:Math.min(6,36-this.shotgunReserve)});
    if(p.medkits<5) options.push({kind:'medkit',amount:1});
    if(this.car.fuelCans<3) options.push({kind:'fuel',amount:1});
    if(this.car.repairKits<3) options.push({kind:'repair',amount:1});
    for(const tool of ['gun','pickaxe','light','chainsaw','shotgun'])
      if(this.toolDurability[tool]<=0) options.push({kind:'weapon',tool,amount:1});
    if(this.hasAk && this.toolDurability.ak<=0) options.push({kind:'weapon',tool:'ak',amount:1});
    if(this.hasSniper && this.toolDurability.sniper<=0) options.push({kind:'weapon',tool:'sniper',amount:1});
    if(!this.hasShovel) options.push({kind:'shovel',amount:1});
    if(this.clothBags<12) options.push({kind:'clothBag',amount:1});
    if(this.sawCans<SAW_CAN_LIMIT) options.push({kind:'sawFuel',amount:1});
    if(!this.hasAk) options.push({kind:'weaponPickup',tool:'ak',amount:1});
    else if(this.akReserve<120) options.push({kind:'akAmmo',amount:Math.min(30,120-this.akReserve)});
    if(!this.hasSniper) options.push({kind:'weaponPickup',tool:'sniper',amount:1});
    else if(this.sniperReserve<30) options.push({kind:'sniperAmmo',amount:Math.min(3,30-this.sniperReserve)});
    const result=options[Math.min(options.length-1,Math.floor(this.random()*options.length))]||{kind:'empty',amount:0};
    if(result.kind==='ammo') p.reserveAmmo+=result.amount;
    if(result.kind==='shotgunAmmo') this.shotgunReserve+=result.amount;
    if(result.kind==='medkit') p.medkits++;
    if(result.kind==='fuel') this.car.fuelCans++;
    if(result.kind==='repair') this.car.repairKits++;
    if(result.kind==='sawFuel') this.sawCans++;
    if(result.kind==='weaponPickup' && result.tool==='ak') {
      this.hasAk=true;this.toolDurability.ak=TOOL_DURABILITY.ak;this.akAmmo=30;this.akReserve=60;
    }
    if(result.kind==='weaponPickup' && result.tool==='sniper') {
      this.hasSniper=true;this.toolDurability.sniper=TOOL_DURABILITY.sniper;this.sniperAmmo=3;this.sniperReserve=6;
    }
    if(result.kind==='akAmmo') this.akReserve+=result.amount;
    if(result.kind==='sniperAmmo') this.sniperReserve+=result.amount;
    if(result.kind==='shovel') {this.hasShovel=true;this.toolDurability.shovel=TOOL_DURABILITY.shovel;}
    if(result.kind==='weapon') this.toolDurability[result.tool]=TOOL_DURABILITY[result.tool];
    if(result.kind==='clothBag') this.clothBags+=result.amount;
    this.lootResult={...result,id:++this.lootSequence};
  }
  serviceCar(kind) {
    if(this.phase==='ended') return false;
    if(!this.driving && !this.repairing) {
      const nearby=this.nearestCar(this.player);
      if(!this.selectCar(nearby)) return false;
    }
    const c=this.car;
    if(!this.driving && distance(this.player,c)>3.2) return false;
    if(kind==='fuel' && c.fuelCans>0 && c.fuel<100) {
      c.fuelCans--;c.fuel=Math.min(100,c.fuel+40);return true;
    }
    if(kind==='repair' && !this.driving && !this.repairing && !this.looting && !this.melee && !this.reload && c.repairKits>0 && c.hp<100) {
      this.repairing={elapsed:0,duration:3.5};return true;
    }
    return false;
  }
  cancelRepair() {if(!this.repairing) return false;this.repairing=null;return true;}
  carStaticBlocked(car) {
    for(const offset of [-1.5,0,1.5]) {
      const p={x:wrap(car.x+Math.sin(car.yaw)*offset),z:wrap(car.z+Math.cos(car.yaw)*offset)};
      if(this.wallGrid[cell(p.z)*GRID+cell(p.x)].some(w=>wallCorrection(p,w,.82))) return true;
      if(this.obstacles.some(d=>d.hp>0 && !d.carried && wallCorrection(p,d,d.streetProp ? .82+d.radius : d.maxHp===80?1.1:.88))) return true;
    }
    return false;
  }
  moveCarPose(car,x,z,yaw,visited=new Set()) {
    const previous={x:car.x,z:car.z,yaw:car.yaw};
    car.x=wrap(x);car.z=wrap(z);car.yaw=yaw;visited.add(car);
    if(this.carStaticBlocked(car)) return false;
    for(const other of this.cars) {
      if(visited.has(other)) continue;
      const overlap=carOverlap(car,other);
      if(!overlap) continue;
      // An existing overlap can be released by moving away from it.
      const before=carOverlap(previous,other);
      if(before && overlap.depth<before.depth-1e-5) continue;
      const push=overlap.depth+.006;
      if(!this.moveCarPose(other,other.x+overlap.nx*push,other.z+overlap.nz*push,other.yaw,new Set(visited))) return false;
    }
    return true;
  }
  saveCarPoses() {return this.cars.map(c=>({x:c.x,z:c.z,yaw:c.yaw}));}
  restoreCarPoses(poses) {this.cars.forEach((c,i)=>Object.assign(c,poses[i]));}
  turnCar(yaw) {
    if(!this.driving) return false;
    const poses=this.saveCarPoses(),c=this.car;
    if(this.moveCarPose(c,c.x,c.z,yaw)) return true;
    this.restoreCarPoses(poses);return false;
  }
  moveCar(x,z,speed,dt) {
    const c=this.car;
    this.carBlocked=false;
    if(!this.driving || c.hp<=0) return 0;
    const oldX=c.x,oldZ=c.z;
    const requestedX=delta(x,oldX),requestedZ=delta(z,oldZ),poses=this.saveCarPoses();
    if(Math.hypot(requestedX,requestedZ)<1e-8) return 0;
    const travel=(vx,vz)=>{
      const count=Math.max(1,Math.ceil(Math.hypot(vx,vz)/.18));
      for(let i=0;i<count;i++) if(!this.moveCarPose(c,c.x+vx/count,c.z+vz/count,c.yaw)) return false;
      return true;
    };
    if(!travel(requestedX,requestedZ)) {
      this.restoreCarPoses(poses);
      // Slide along a clear axis when a wall or a trapped car blocks the route.
      const slides=Math.abs(requestedX)>Math.abs(requestedZ)
        ? [[requestedX,0],[0,requestedZ]] : [[0,requestedZ],[requestedX,0]];
      let moved=false;
      for(const [vx,vz] of slides) {
        if(Math.hypot(vx,vz)<1e-5) continue;
        if(travel(vx,vz)) {moved=true;break;}
        this.restoreCarPoses(poses);
      }
      if(!moved) {
        this.carBlocked=true;
        if(Math.abs(speed)>2) this.carCollision={id:++this.carCollisionSequence,x:oldX,z:oldZ};
        return 0;
      }
    } else { c.x=wrap(x);c.z=wrap(z); }
    const dx=delta(c.x,oldX),dz=delta(c.z,oldZ),length2=dx*dx+dz*dz;
    c.fuel=Math.max(0,c.fuel-dt*.025-Math.sqrt(length2)*.12);
    c.playerHit=Math.max(0,(c.playerHit||0)-dt);
    let hits=0;
    if(length2<.000001) return hits;
    if(Math.abs(speed)>=3) for(const e of this.enemies) {
      if(e.hp<=0 || e.carHit>0 || Math.abs(e.y-this.player.y)>1.5) continue;
      const ex=delta(e.x,oldX),ez=delta(e.z,oldZ);
      const t=clamp((ex*dx+ez*dz)/length2,0,1);
      const sample={...c,x:wrap(oldX+dx*t),z:wrap(oldZ+dz*t)};
      if(carDistance(e,sample)>bodyRadius(e,this.player)+.08) continue;
      e.carHit=.7;hits++;
      e.hp-=Math.abs(speed)*7;
      c.hp=Math.max(0,c.hp-(e.heavy?9:4));
      const len=Math.sqrt(length2),ux=dx/len,uz=dz/len;
      if(e.hp<=0) this.award(e,ux,uz);
      else {
        e.attack=null;e.bite=.4;
        e.fallLeft=2.4;e.fallYaw=Math.atan2(ux,uz);
        e.pushX=ux*Math.min(5,Math.abs(speed)*.4);e.pushZ=uz*Math.min(5,Math.abs(speed)*.4);
        this.markBlood(e,e.fallYaw);
      }
      if(c.hp<=0) break;
    }
    if(Math.abs(speed)>=3 && !c.raiderDriver) for(const r of this.raiders) {
      if(!r.alive || r.carHit>0 || Math.abs(r.y-this.player.y)>1.5) continue;
      const rx=delta(r.x,oldX),rz=delta(r.z,oldZ),t=clamp((rx*dx+rz*dz)/length2,0,1);
      const sample={...c,x:wrap(oldX+dx*t),z:wrap(oldZ+dz*t)};
      if(carDistance(r,sample)>bodyRadius(r,this.player)+.08) continue;
      r.carHit=.7;hits++;this.damageRaider(r,Math.abs(speed)*7,dx/Math.sqrt(length2)*4,dz/Math.sqrt(length2)*4);
      c.hp=Math.max(0,c.hp-4);
    }
    if(c.raiderDriver && Math.abs(speed)>=3 && c.playerHit<=0) {
      const px=delta(this.player.x,oldX),pz=delta(this.player.z,oldZ),t=clamp((px*dx+pz*dz)/length2,0,1);
      const sample={...c,x:wrap(oldX+dx*t),z:wrap(oldZ+dz*t)};
      if(carDistance(this.player,sample)<.55) {
        this.player.hp=Math.max(0,this.player.hp-Math.min(30,Math.abs(speed)*2));
        c.hp=Math.max(0,c.hp-8);c.playerHit=.7;
      }
    }
    const length=Math.sqrt(length2);
      for(const e of [...this.enemies,...this.raiders.filter(r=>r.alive)]) {
      if(e.hp>0 && carCorrection(e,c,bodyRadius(e,this.player)))
        this.resolveBody(e,bodyRadius(e,this.player),dx/length,dz/length);
    }
    if(hits) this.carCollision={id:++this.carCollisionSequence,x:c.x,z:c.z};
    return hits;
  }
  explodeCar(c=this.car) {
    if(c.hp>0 || c.exploded) return;
    c.exploded=true;
    if(c.raiderDriver) this.ejectRaiderDriver(c,18);
    this.emitNoise(c.x,c.z,55);
    this.carExplosion=c.explosion={id:++this.explosionSequence,x:c.x,z:c.z,age:0};
    for(const other of this.cars) if(other!==c && other.hp>0) {
      const d=distance(c,other);
      if(d<4.5) other.hp=Math.max(0,other.hp-45*(1-d/4.5));
    }
    const p=this.player,d=distance(p,c);
    if(d<4.5) p.hp=Math.max(0,p.hp-45*(1-d/4.5));
    for(const door of this.obstacles) {
      if(door.carried) continue;
      const d=this.doorDistance(c,door);
      if(d<4.5) this.damageDoor(door,65*(1-d/4.5));
    }
    for(const e of this.enemies) {
      if(e.hp<=0) continue;
      const d=distance(e,c);
      if(d>=4.5) continue;
      e.hp-=65*(1-d/4.5);
      if(e.hp<=0) this.award(e,delta(e.x,c.x),delta(e.z,c.z));
    }
    for(const raider of this.raiders) {
      if(!raider.alive) continue;
      const d=distance(raider,c);
      if(d<4.5) this.damageRaider(raider,65*(1-d/4.5),delta(raider.x,c.x),delta(raider.z,c.z));
    }
    this.enemies=this.enemies.filter(e=>e.hp>0);
  }
  startWave() {
    this.wave++;this.phase='attack';this.remaining=Math.min(40,7+this.wave*3);
    this.spawnClock=0;this.timer=0;
  }
  spawnEnemy() {
    if(!worldClock(this.elapsed).night) return false;
    const angle=Math.random()*Math.PI*2, pos=this.spawn(this.player,angle);
    if(!pos) return false;
    const heavy=this.wave>=3 && Math.random()<Math.min(.3,.12+this.wave*.015);
    const hp=heavy?Math.min(210,125+this.wave*5):Math.min(100,42+this.wave*3);
    this.enemies.push({...pos,id:++this.sequence,hp,maxHp:hp,heavy,
      speed:Math.min(4.4,(heavy?1.6:2.25)+this.wave*.12),bite:.4,turn:0});
    return true;
  }
  tick(dt) {
    if(this.phase==='ended') return;
    this.playerDamageEvents=[];
    this.playerMeleeEvents=[];
    this.enemyDamageEvents=[];
    this.projectileEvents=[];
    this.npcDamageEvents=[];
    const startingHp=this.player.hp;
    const previousTime=this.elapsed;
    this.elapsed+=dt;
    for(const c of this.deerCarcasses) c.age+=dt;
    this.deerCarcasses=this.deerCarcasses.filter(c=>c.age<180);
    for(const n of this.noiseEvents) n.life-=dt;
    this.noiseEvents=this.noiseEvents.filter(n=>n.life>0);
    this.noiseClock-=dt;
    if(this.noiseClock<=0) {
      if(this.driving || this.sawRunning || Math.hypot(this.input.x,this.input.z)>.1) {
        this.emitNoise(this.player.x,this.player.z,this.driving?22:this.sawRunning?25:5);
        this.noiseClock=.45;
      }
    }
    const survivor=this.player;
    survivor.hunger=Math.max(0,survivor.hunger-dt/9);
    survivor.hydration=Math.max(0,survivor.hydration-dt/6);
    if(survivor.hunger===0) survivor.hp=Math.max(0,survivor.hp-dt*1.5);
    if(survivor.hydration===0) survivor.hp=Math.max(0,survivor.hp-dt*2);
    const clock=worldClock(this.elapsed),nightDt=nightTimeAt(this.elapsed)-nightTimeAt(previousTime);
    this.updateDoors(dt);
    if(this.carImpact) {
      this.carImpact.age+=dt;
      if(this.carImpact.age>.24) this.carImpact=null;
    }
    for(const car of this.cars) if(car.explosion) {
      car.explosion.age+=dt;
      if(car.explosion.age>2.5) car.explosion=null;
    }
    if(this.carExplosion && this.carExplosion.age>2.5) this.carExplosion=null;
    for(const stain of this.stains) stain.age+=dt;
    this.stains=this.stains.filter(stain=>stain.age<60);
    for(const burst of this.bloodBursts) burst.age+=dt;
    this.bloodBursts=this.bloodBursts.filter(burst=>burst.age<.38);
    for(const c of this.corpses) {
      c.age+=dt;
      if(c.age<.5) {
        c.x=wrap(c.x+c.vx*dt);c.z=wrap(c.z+c.vz*dt);
        c.vx*=Math.exp(-8*dt);c.vz*=Math.exp(-8*dt);
      }
    }
    this.corpses=this.corpses.filter(c=>c.age<60);
    if(!this.externalEnemyState && this.phase==='waiting' && clock.night) {
      this.timer-=nightDt;
      if(this.timer<=0) this.startWave();
    }
    if(!this.externalEnemyState && this.phase==='attack' && this.remaining>0 && clock.night) {
      this.spawnClock-=nightDt;
      if(this.spawnClock<=0 && this.enemies.length<32) {
        if(this.spawnEnemy()) this.remaining--;
        this.spawnClock=.6;
      }
    }
    const p=this.player, input=(this.carriedBag || this.digging || this.crafting || this.cooking)?{...this.input,firing:false}:this.input;
    if(this.healing) {
      if(this.driving || this.looting || this.repairing || Math.hypot(input.x,input.z)>.1 || input.firing) {
        this.healing=null;this.healInterrupted++;
      }
      else {
        this.healing.elapsed+=dt;
        if(this.healing.elapsed>=this.healing.duration) {p.hp=Math.min(100,p.hp+45);this.healing=null;this.healComplete++;}
      }
    }
    if(this.cooking) {
      if(this.driving || Math.hypot(input.x,input.z)>.1 || !this.nearCampfire()) this.cooking=null;
      else {
        this.cooking.elapsed+=dt;
        if(this.cooking.elapsed>=this.cooking.duration) {
          if(p.rawMeat>0 && p.cookedMeat<8) {p.rawMeat--;p.cookedMeat++;}
          this.cooking=null;
        }
      }
    }
    for(const field of ['digging','crafting']) {
      const action=this[field];if(!action) continue;
      if(input.item!=='shovel' || this.driving || Math.hypot(input.x,input.z)>.1) {this[field]=null;continue;}
      action.elapsed+=dt;
      if(action.elapsed>=action.duration) {
        this[field]=null;
        if(field==='digging') {this.sand=Math.min(12,this.sand+1);this.wearTool('shovel');}
        else if(this.clothBags>0 && this.sand>0) {
          this.clothBags--;this.sand--;
          const b={id:'bag-'+this.nextBagId++,x:p.x,z:p.z,yaw:Math.atan2(p.aimX,p.aimZ),hp:80,maxHp:80,carried:true};
          this.updateBagSegment(b);this.bags.push(b);this.obstacles.push(b);this.carriedBag=b;
        }
      }
    }
    this.shotgunCooldown=Math.max(0,this.shotgunCooldown-dt);
    this.akCooldown=Math.max(0,this.akCooldown-dt);
    if(!input.firing || input.item!=='ak' || this.akReload) {this.akBursting=false;this.akBurstAngle=0;}
    this.sniperCooldown=Math.max(0,this.sniperCooldown-dt);
    for(const weapon of ['ak','sniper']) {
      const reloadField=weapon+'Reload',ammoField=weapon+'Ammo',reserveField=weapon+'Reserve',magazine=weapon==='ak'?30:3;
      if(this[reloadField]<=0)continue;
      if(input.item!==weapon || this.driving || this.looting || this.repairing) {this[reloadField]=0;continue;}
      this[reloadField]-=dt;
      if(this[reloadField]<=0) {
        const amount=Math.min(magazine-this[ammoField],this[reserveField]);
        this[ammoField]+=amount;this[reserveField]-=amount;this[reloadField]=0;
      }
    }
    if(this.shotgunReload>0) {
      if(input.item!=='shotgun' || this.driving || this.looting || this.repairing) this.shotgunReload=0;
      else {
        this.shotgunReload-=dt;
        if(this.shotgunReload<=0) {
          const amount=Math.min(6-this.shotgunAmmo,this.shotgunReserve);
          this.shotgunAmmo+=amount;this.shotgunReserve-=amount;this.shotgunReload=0;
        }
      }
    }
    if(this.sawReload>0) {
      if(input.item!=='chainsaw' || this.driving || this.looting || this.repairing) this.sawReload=0;
      else {
        this.sawReload-=dt;
        if(this.sawReload<=0) {this.sawReload=0;this.sawCans--;this.sawFuel=SAW_TANK;}
      }
    }
    this.sawRunning=!!(input.firing && input.item==='chainsaw' && this.toolDurability.chainsaw>0 && !this.driving && !this.looting &&
      !this.repairing && !this.reload && !this.sawReload && this.sawFuel>0);
    if(this.sawRunning) {
      const runTime=Math.min(dt,this.sawFuel);this.sawFuel=Math.max(0,this.sawFuel-runTime);
      this.wearTool('chainsaw',runTime);
      this.sawHitClock-=runTime;
      if(this.sawHitClock<=0) {
        this.sawHitClock=.18;
        this.playerMeleeEvents.push({item:'chainsaw',range:1.9,damage:14,aimX:p.aimX,aimZ:p.aimZ});
        this.meleeImpact(1.9,14,p.aimX,p.aimZ);
      }
    } else this.sawHitClock=0;
    if(this.repairing) {
      if(this.driving || Math.hypot(input.x,input.z)>.1 || distance(p,this.car)>3.2) this.repairing=null;
      else {
        this.repairing.elapsed+=dt;
        if(this.repairing.elapsed>=this.repairing.duration) {
          this.car.repairKits--;this.car.hp=Math.min(100,this.car.hp+35);this.car.exploded=false;
          this.repairing=null;this.repairComplete++;
        }
      }
    }
    for(const field of ['cooldown','dash','dashWait']) this[field]=Math.max(0,this[field]-dt);
    if(this.reload>0){this.reload-=dt;if(this.reload<=0){
      const amount=Math.min(PISTOL_MAGAZINE-p.ammo,p.reserveAmmo);p.ammo+=amount;p.reserveAmmo-=amount;this.reload=0;
    }}
    if(this.looting) {
      const c=this.getLootObject(this.looting.id);
      if(!c || c.looted || this.driving || Math.hypot(input.x,input.z)>.1 || distance(p,lootPoint(c))>2.4) this.looting=null;
      else {
        this.looting.elapsed+=dt;
        const t=clamp(this.looting.elapsed/.4,0,1),ease=t*t*(3-2*t),l=this.looting;
        const x=wrap(l.startX+delta(l.endX,l.startX)*ease),z=wrap(l.startZ+delta(l.endZ,l.startZ)*ease);
        this.move(p,delta(x,p.x),delta(z,p.z));
        if(this.looting.elapsed>=this.looting.duration) {this.collectLoot(c);this.looting=null;}
      }
    }
    const speed=this.carriedBag?3.2:(this.dash>0?21:6)*staminaSpeedFactor(p.stamina);
    const beforeX=p.x,beforeZ=p.z;
    if(!this.driving) this.move(p,input.x*speed*dt,input.z*speed*dt);
    this.hazardCooldown=Math.max(0,this.hazardCooldown-dt);
    if(!this.driving && this.hazardCooldown<=0 && this.hazards.some(h=>
      doorPoint(p,h).distance<=(h.radius||.48)+.32)) {
      p.hp=Math.max(0,p.hp-8);this.hazardCooldown=.5;
    }
    const running=!this.driving && !this.carriedBag && Math.hypot(input.x,input.z)>.1 &&
      Math.hypot(delta(p.x,beforeX),delta(p.z,beforeZ))>.001;
    if(running) {
      p.stamina=Math.max(0,p.stamina-STAMINA_DRAIN*dt);this.staminaRest=0;
    } else {
      const recoveryTime=Math.max(0,this.staminaRest+dt-STAMINA_REST_DELAY)-Math.max(0,this.staminaRest-STAMINA_REST_DELAY);
      this.staminaRest+=dt;p.stamina=Math.min(100,p.stamina+STAMINA_RECOVERY*recoveryTime);
    }
    const ax=delta(input.aimX,p.x),az=delta(input.aimZ,p.z),len=Math.hypot(ax,az);
    if(len>.1){p.aimX=ax/len;p.aimZ=az/len;}
    const item=input.item==='shovel' && !this.hasShovel ? 'hands' : input.item||'gun';
    if(input.firing && item==='shotgun' && this.toolDurability.shotgun>0 && !this.driving && !this.looting && !this.repairing &&
      !this.shotgunReload && !this.shotgunCooldown && this.shotgunAmmo>0) {
      this.shotgunAmmo--;this.shotgunCooldown=1.25;this.lastShotItem='shotgun';
      this.wearTool('shotgun');
      const m=input.muzzle,x=m?wrap(m.x):p.x,y=m?m.y:p.y+1.1,z=m?wrap(m.z):p.z;
      const angle=Math.atan2(p.aimX,p.aimZ);
      for(let i=0;i<7;i++) {
        const a=angle+(this.random()-.5)*.28;
        const shot={id:++this.sequence,x,y,z,dx:Math.sin(a)*PLAYER_BULLET_SPEED,dz:Math.cos(a)*PLAYER_BULLET_SPEED,
          life:SHOTGUN_RANGE/PLAYER_BULLET_SPEED,damage:12};
        this.shots.push(shot);this.projectileEvents.push({...shot,item:'shotgun'});this.lastShot=shot.id;
      }
      this.lastShotgun=this.lastShot;
      this.emitNoise(p.x,p.z,48);
    }
    if(this.melee && (this.driving || this.melee.item!==item)) this.melee=null;
    if(input.firing && !this.looting && !this.repairing && item==='gun' && this.toolDurability.gun>0 && !this.cooldown && !this.reload && p.ammo>0){
      p.ammo--;this.cooldown=.16;this.lastShotItem='gun';
      this.wearTool('gun');
      const m=input.muzzle;
      const x=m?wrap(m.x):p.x,y=m?m.y:p.y+1.1,z=m?wrap(m.z):p.z;
      const tx=delta(input.aimX,x),tz=delta(input.aimZ,z),length=Math.hypot(tx,tz);
      const shot={id:++this.sequence,x,y,z,dx:(length>.1?tx/length:p.aimX)*PLAYER_BULLET_SPEED,
        dz:(length>.1?tz/length:p.aimZ)*PLAYER_BULLET_SPEED,life:PISTOL_RANGE/PLAYER_BULLET_SPEED};
      this.shots.push(shot);this.projectileEvents.push({...shot,item:'gun'});this.lastShot=shot.id;
      this.emitNoise(p.x,p.z,38);
      if(!p.ammo && p.reserveAmmo>0) this.reload=1.4;
    }
    if(input.firing && item==='ak' && this.toolDurability.ak>0 && !this.driving && !this.looting && !this.repairing &&
      !this.akReload && !this.akCooldown && this.akAmmo>0) {
      this.akAmmo--;this.akCooldown=.115;this.wearTool('ak');
      const m=input.muzzle,x=m?wrap(m.x):p.x,y=m?m.y:p.y+1.1,z=m?wrap(m.z):p.z;
      const tx=delta(input.aimX,x),tz=delta(input.aimZ,z),length=Math.hypot(tx,tz)||1;
      const aimAngle=Math.atan2(length>.1?tx/length:p.aimX,length>.1?tz/length:p.aimZ);
      if(this.akBursting) {
        const step=(2+this.random())*Math.PI/180;
        let direction=this.random()<.5?-1:1;
        if(Math.abs(this.akBurstAngle+direction*step)>.28) direction*=-1;
        this.akBurstAngle+=direction*step;
      } else {this.akBursting=true;this.akBurstAngle=0;}
      const a=aimAngle+this.akBurstAngle,range=65,speed=38;
      const shot={id:++this.sequence,x,y,z,dx:Math.sin(a)*speed,dz:Math.cos(a)*speed,life:range/speed,damage:14};
      this.shots.push(shot);this.projectileEvents.push({...shot,item:'ak'});this.lastShot=shot.id;this.lastShotItem='ak';
      this.emitNoise(p.x,p.z,48);
    }
    if(input.firing && item==='sniper' && this.toolDurability.sniper>0 && !this.driving && !this.looting && !this.repairing &&
      !this.sniperReload && !this.sniperCooldown && this.sniperAmmo>0) {
      this.sniperAmmo--;this.sniperCooldown=1.15;this.wearTool('sniper');
      const m=input.muzzle,x=m?wrap(m.x):p.x,y=m?m.y:p.y+1.1,z=m?wrap(m.z):p.z;
      const tx=delta(input.aimX,x),tz=delta(input.aimZ,z),length=Math.hypot(tx,tz)||1,speed=70,range=115;
      const shot={id:++this.sequence,x,y,z,dx:(length>.1?tx/length:p.aimX)*speed,dz:(length>.1?tz/length:p.aimZ)*speed,life:range/speed,damage:72};
      this.shots.push(shot);this.projectileEvents.push({...shot,item:'sniper'});this.lastShot=shot.id;this.lastShotItem='sniper';
      this.emitNoise(p.x,p.z,68);
    }
    const swing=this.toolDurability[item]===undefined || this.toolDurability[item]>0 ? MELEE[item] : null;
    if(input.firing && swing && !this.melee && !this.driving && !this.reload && !this.looting && !this.repairing) {
      this.swingSide*=-1;
      this.melee={item,age:0,duration:swing.duration,side:this.swingSide,
        aimX:p.aimX,aimZ:p.aimZ,hit:false};
    }
    if(this.melee) {
      const attack=this.melee,rule=MELEE[attack.item];
      attack.age+=dt;
      if(!attack.hit && attack.age>=rule.hit) {
        attack.hit=true;
        this.wearTool(attack.item);
        const chopped=attack.item==='axe'&&this.chopTree(attack.aimX,attack.aimZ);
        if(!chopped) {
          this.playerMeleeEvents.push({item:attack.item,range:rule.range,damage:rule.damage,
            aimX:attack.aimX,aimZ:attack.aimZ});
          this.meleeImpact(rule.range,rule.damage,attack.aimX,attack.aimZ);
        }
      }
      if(attack.age>=attack.duration) this.melee=null;
    }
    for(const s of this.shots) {
      const travel=Math.min(dt,s.life,s.remainingRange===undefined?Infinity:s.remainingRange/(Math.hypot(s.dx,s.dz)||1)),
        dx=s.dx*travel,dz=s.dz*travel;
      if(s.owner==='remote-visual') {
        s.x=wrap(s.x+dx);s.z=wrap(s.z+dz);s.life-=dt;continue;
      }
      let hit=null,tHit=Infinity;
      const consider=(t,kind,object)=>{
        if(t!==null && t<tHit) {tHit=t;hit={kind,object};}
      };
      for(const car of this.cars) consider(carHitTime(s,dx,dz,car),'car',car);
      if(s.owner==='raider') {
        if(!this.driving && Math.abs(s.y-(this.player.y+1.1))<1.2)
          consider(circleHitTime(s,dx,dz,this.player,.46),'player',this.player);
        for(const target of this.remoteTargets||[]) if(target&&target.hp>0&&!target.driving&&Math.abs(s.y-((target.y||0)+1.1))<1.2)
          consider(circleHitTime(s,dx,dz,target,.46),'player',target);
      } else {
        for(const e of this.enemies) if(e.hp>0 && Math.abs(s.y-(e.y+1.1))<1.2)
          consider(circleHitTime(s,dx,dz,e,e.heavy?.85:.64),'enemy',e);
        for(const e of this.raiders) if(e.alive && Math.abs(s.y-(e.y+1.1))<1.2)
          consider(circleHitTime(s,dx,dz,e,.64),'raider',e);
        for(const deer of this.deer) if(deer.hp>0 && s.y>=.2 && s.y<=2.1*(deer.scale||1))
          consider(circleHitTime(s,dx,dz,deer,.75*(deer.scale||1)),'deer',deer);
      }
      if(this.blocked(s.x,s.y,s.z,dx,dz)) {
        let lo=0,hi=1;
        for(let i=0;i<12;i++) {
          const mid=(lo+hi)/2;
          if(this.blocked(s.x,s.y,s.z,dx*mid,dz*mid)) hi=mid;else lo=mid;
        }
        consider(hi,'wall',null);
      }
      const samples=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.06));
      for(let i=0;i<=samples && i/samples<tHit;i++) {
        const point={x:wrap(s.x+dx*i/samples),z:wrap(s.z+dz*i/samples)};
        const door=this.nearestObstacle(point,.29);
        if(door && this.doorDistance(point,door)<=(door.streetProp ? door.radius+.06 : door.maxHp===80 ? .28 : .09) && s.y>=.3 && s.y<=(door.streetProp ? door.height : door.maxHp===80 ? .65 : 2.8)) {
          consider(i/samples,'obstacle',door);
        }
      }
      if(hit) {
        const point={x:wrap(s.x+dx*tHit),y:s.y,z:wrap(s.z+dz*tHit)};
        if(hit.kind==='car') this.damageCar(s.damage||27,point,hit.object);
        else if(hit.kind==='obstacle') this.damageDoor(hit.object,s.damage||27);
        else if(hit.kind==='player') {
          const amount=s.damage||8;
          if(hit.object===p)p.hp=Math.max(0,p.hp-amount);
          else this.playerDamageEvents.push({targetId:hit.object.id,amount});
        }
        else if(hit.kind==='deer') this.damageDeer(hit.object,s.damage||27);
        else if(hit.kind==='enemy') {
          const amount=s.damage||27;
          if(!this.externalEnemyState)this.enemyDamageEvents.push({enemyId:hit.object.id,amount,source:'projectile',ownerId:s.ownerId||null});
          if(!this.externalEnemyState){hit.object.hp-=amount;if(hit.object.hp<=0) this.award(hit.object);}
        } else if(hit.kind==='raider') this.damageRaider(hit.object,s.damage||27,s.dx*.2,s.dz*.2);
        s.life=0;continue;
      }
      s.x=wrap(s.x+dx);s.z=wrap(s.z+dz);s.life-=dt;
      if(s.remainingRange!==undefined) {
        s.remainingRange-=Math.hypot(dx,dz);
        if(s.remainingRange<=1e-5) s.life=0;
      }
    }
    this.shots=this.shots.filter(s=>s.life>0);
    this.enemies=this.enemies.filter(e=>e.hp>0);
    if(this.navigation) this.navigation.update(this.driving?this.car:p,this.obstacles);
    if(!this.externalEnemyState) this.updateRaiders(dt);
    const targetPlayers=[p,...(this.remoteTargets||[])].filter(target=>target && target.hp>0 && !target.driving);
    if(!this.externalEnemyState) for(const e of this.enemies) {
      e.bite-=dt;
      if(e.carHit>0) e.carHit=Math.max(0,e.carHit-dt);
      if(e.fallLeft>0) {
        e.fallLeft=Math.max(0,e.fallLeft-dt);
        this.move(e,(e.pushX||0)*dt,(e.pushZ||0)*dt);
        e.pushX*=Math.exp(-7*dt);e.pushZ*=Math.exp(-7*dt);
        continue;
      }
      const target=targetPlayers.reduce((best,candidate)=>distance(e,candidate)<distance(e,best)?candidate:best,targetPlayers[0]||p);
      const dx=delta(target.x,e.x),dz=delta(target.z,e.z),d=Math.hypot(dx,dz);
      const waypoint=this.navigation?.waypoint(e,target)||target;
      const nx=delta(waypoint.x,e.x),nz=delta(waypoint.z,e.z),nd=Math.hypot(nx,nz);
      if(nd>.01) {e.faceX=nx/nd;e.faceZ=nz/nd;}
      const inReach=(target===p && this.driving ? carDistance(e,this.car)<=.55 : d<=1.05) && Math.abs((target.y||0)-e.y)<=1.3 &&
        !this.blocked(e.x,e.y+1,e.z,dx,dz);
      if(!e.attack && e.bite<=0) {
        const door=this.nearestObstacle(e,.85),point=door && doorPoint(e,door);
        const ahead=door && nd>.01 && delta(point.x,e.x)*nx+delta(point.z,e.z)*nz>0 &&
          this.doorDistance({x:wrap(e.x+nx/nd*.65),z:wrap(e.z+nz/nd*.65)},door)<.48+(door.streetProp?door.radius:0);
        if(ahead && (!inReach || this.doorDistance(target,door)<.8)) {
          e.attack={age:0,hit:false,side:e.lastSide===1?-1:1,doorId:door.id};e.lastSide=e.attack.side;
        }
      }
      if(!e.attack && inReach && e.bite<=0) {
        e.attack={age:0,hit:false,side:e.lastSide===1?-1:1};e.lastSide=e.attack.side;
      }
      if(e.attack) {
        const attack=e.attack;attack.age+=dt;
        if(!attack.hit && attack.age>=ZOMBIE_ATTACK.hit) {
          attack.hit=true;e.bite=.65;
          if(attack.doorId!==undefined) {
            const door=this.obstacles.find(d=>d.id===attack.doorId);
            if(door && door.hp>0 && !door.carried && this.doorDistance(e,door)<=1.05+(door.streetProp?door.radius:0)) this.damageDoor(door,e.heavy?12:5);
          } else if(inReach) {
            if(target===p && this.driving) this.car.hp=Math.max(0,this.car.hp-(e.heavy?8:3));
            else if(target===p && this.dash<=0) p.hp=Math.max(0,p.hp-(e.heavy?20:12));
            else if(target!==p) this.playerDamageEvents.push({targetId:target.id,amount:e.heavy?20:12});
          }
        }
        if(attack.age>=ZOMBIE_ATTACK.duration) e.attack=null;
        continue;
      }
      if(!inReach) {
        if(nd>.01) {
          const step=Math.min(e.speed*dt,nd);
          this.move(e,nx/nd*step,nz/nd*step);
        }
      }
    }
    for(const car of this.cars) this.explodeCar(car);
    if(!this.externalEnemyState) Wildlife.updateDeer(this,dt,{wrap,delta});
    if(p.hp<startingHp && this.healing) {this.healing=null;this.healInterrupted++;}
    if(p.hp<=0){this.phase='ended';return;}
    if(!this.externalEnemyState && this.phase==='attack' && !this.remaining && !this.enemies.length){
      this.phase='waiting';this.timer=12;
    }
  }
  markBlood(enemy,yaw) {
    this.stains.push({id:++this.stainSequence,
      x:wrap(enemy.x+Math.sin(yaw)*.55),y:enemy.y,z:wrap(enemy.z+Math.cos(yaw)*.55),yaw,age:0});
  }
  award(enemy,dx=delta(enemy.x,this.player.x),dz=delta(enemy.z,this.player.z)) {
    if(enemy.awarded) return;
    enemy.awarded=true;
    const len=Math.hypot(dx,dz)||1;
    const yaw=Math.hypot(dx,dz)>.01 ? Math.atan2(dx,dz)
      : Math.atan2(this.player.aimX,this.player.aimZ);
    this.corpses.push({id:enemy.id,x:enemy.x,y:enemy.y,z:enemy.z,heavy:enemy.heavy,
      yaw,age:0,vx:dx/len*3,vz:dz/len*3});
    this.markBlood(enemy,yaw);
    this.player.kills++;this.score+=enemy.heavy?150:60;
    if(this.player.kills%5===0) {
      this.player.medkits=Math.min(5,this.player.medkits+1);
      this.player.rations=Math.min(6,this.player.rations+1);
      this.player.waterBottles=Math.min(6,this.player.waterBottles+1);
      this.car.fuelCans=Math.min(3,this.car.fuelCans+1);
      this.car.repairKits=Math.min(3,this.car.repairKits+1);
    }
  }
}
const api={Game,WORLD,wrap,delta,corpsePoint,carDistance,wallCorrection,TOOL_DURABILITY,staminaSpeedFactor,ZOMBIE_ATTACK,SAW_TANK,SAW_CAN_LIMIT,worldClock,DAY_LENGTH,NIGHT_LENGTH};
if(typeof module!=='undefined' && module.exports) module.exports=api;
else globalThis.OutpostGame=api;
