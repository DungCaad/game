import * as THREE from 'three';
import { createSurvivorModel } from './survivor-model.mjs';
import { createDirectionalSteps } from './directional-steps.mjs';
import { sanitizeAvatarPose, applyAvatarPose } from './avatar-pose.mjs';
import { createEquipment, ITEMS } from './equipment.mjs';
import { createZombieRig, walkZombie, createZombieAttack } from './zombie-rig.mjs';
import { makeGroundTexture } from './ground-texture.mjs';
import { createVehicleEffects } from './vehicle-effects.mjs';
import { prepareHouses, TOWN_HOUSE_LAYOUT } from './houses.mjs?v=adaptive-render-1';
import { createTownProps, TOWN_ROADS } from './town.mjs';
import { drawTownMap } from './town-map.mjs?v=room-map-movement-3';
import { createSurvivalResources } from './survival-resources.mjs?v=adaptive-render-1';
import { createDeerVisuals } from './deer-visuals.mjs';
import { createGroupVisuals } from './rob-visuals.mjs';
import { createBanditBases, BANDIT_BASES } from './raider-camps.mjs';
import { createFlameFactory } from './flame-asset.mjs';
import { createSandbags } from './sandbags.mjs';
import { GameAudio } from './game-audio.mjs';
import { createMuzzleFlash } from './muzzle-flash.mjs';
import { createRenderQuality } from './render-quality.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

const $ = id => document.getElementById(id);
const audio=new GameAudio();
audio.load();
document.addEventListener('pointerdown',()=>audio.unlock());
$('audio-toggle').addEventListener('click',()=>{
  if(!audio.available) {notice('Chưa có tệp âm thanh trong thư mục audio');return;}
  audio.setMuted(!audio.muted);audio.unlock();
  $('audio-toggle').setAttribute('aria-pressed',String(audio.muted));
  $('audio-toggle').setAttribute('aria-label',audio.muted?'Bật âm thanh':'Tắt âm thanh');
});
function syncFullscreenButton() {
  const active=!!(document.fullscreenElement || document.webkitFullscreenElement);
  const button=$('fullscreen-toggle');
  button.setAttribute('aria-pressed',String(active));
  button.setAttribute('aria-label',active?'Thoát toàn màn hình':'Bật toàn màn hình');
  button.title=active?'Thoát toàn màn hình':'Toàn màn hình';
}
async function toggleFullscreen() {
  const active=document.fullscreenElement || document.webkitFullscreenElement;
  try {
    if(active) {
      const exit=document.exitFullscreen || document.webkitExitFullscreen;
      if(exit) await exit.call(document);
      return;
    }
    const root=document.documentElement,enter=root.requestFullscreen || root.webkitRequestFullscreen;
    if(enter) { await enter.call(root,{navigationUI:'hide'}); return; }
  } catch(err) {
    console.warn('Fullscreen request was not accepted',err);
  }
  const installed=!!(navigator.standalone || matchMedia('(display-mode: standalone)').matches);
  if(installed) notice('Game đang mở ở chế độ ứng dụng');
  else $('fullscreen-help').showModal();
}
$('fullscreen-toggle').addEventListener('click',toggleFullscreen);
document.addEventListener('fullscreenchange',syncFullscreenButton);
document.addEventListener('webkitfullscreenchange',syncFullscreenButton);
$('close-fullscreen-help').addEventListener('click',()=>$('fullscreen-help').close());
const viewport = $('viewport');
const scene = new THREE.Scene();
let deerVisuals,groupVisuals,flameFactory;
let sandbagVisuals;
let storeBuilding,townProps,resources,banditBases;
scene.background = new THREE.Color(0x9eb5b1);
scene.fog = new THREE.FogExp2(0x9eb5b1, .012);
const camera = new THREE.PerspectiveCamera(44, 1, .1, 250);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  $('connection').textContent = 'Không khởi tạo được WebGL. Hãy thử trình duyệt khác có hỗ trợ WebGL.';
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
viewport.appendChild(renderer.domElement);
const hemisphere=new THREE.HemisphereLight(0xddeff4, 0x555b42, 2);
scene.add(hemisphere);
const sun = new THREE.DirectionalLight(0xffe5b4, 2.7);
sun.position.set(-18, 34, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 95 });
sun.shadow.bias = -.0005;
scene.add(sun, sun.target);
const renderQuality=createRenderQuality(renderer,sun,{
  mobile:matchMedia('(pointer:coarse)').matches,deviceRatio:devicePixelRatio
});
const lightPalette={day:new THREE.Color(0x9eb5b1),night:new THREE.Color(0x101c32),dusk:new THREE.Color(0xd39a73),
  skyDay:new THREE.Color(0xddeff4),skyNight:new THREE.Color(0x91aee4),
  groundDay:new THREE.Color(0x555b42),groundNight:new THREE.Color(0x252c42),
  sunDay:new THREE.Color(0xffe5b4),sunNight:new THREE.Color(0xa9c4ff)};
function updateDaylight(elapsed) {
  const {daylight}=OutpostGame.worldClock(elapsed),p=lightPalette;
  scene.background.copy(p.night).lerp(p.day,daylight).lerp(p.dusk,daylight*(1-daylight)*.9);
  scene.fog.color.copy(scene.background);scene.fog.density=.022+(.012-.022)*daylight;
  hemisphere.color.copy(p.skyNight).lerp(p.skyDay,daylight);
  hemisphere.groundColor.copy(p.groundNight).lerp(p.groundDay,daylight);
  hemisphere.intensity=.55+1.45*daylight;
  sun.color.copy(p.sunNight).lerp(p.sunDay,daylight);sun.intensity=.65+2.05*daylight;
}

const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600),
  new THREE.MeshStandardMaterial({ map: makeGroundTexture(THREE), roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = 0;
ground.receiveShadow = true;
scene.add(ground);

const glow = new THREE.MeshStandardMaterial({color:0xb9ee79,emissive:0x699c3f,emissiveIntensity:1.8});
const raiderTracer=new THREE.MeshBasicMaterial({color:0xffa23b,toneMapped:false});
const vehicleEffects=[];
const {root:muzzleFlash,light:flashLight}=createMuzzleFlash(THREE);
scene.add(muzzleFlash);
const carSparks=new THREE.Group(),sparkMaterial=new THREE.MeshBasicMaterial({color:0xffb65a});
const sparkShape=new THREE.OctahedronGeometry(1);
for(let i=0;i<9;i++) carSparks.add(new THREE.Mesh(sparkShape,sparkMaterial));
carSparks.visible=false;scene.add(carSparks);
function updateCarSparks() {
  const hit=game?.carImpact;
  carSparks.visible=!!hit && !!player;
  if(!hit || !player) return;
  carSparks.position.set(player.x+OutpostGame.delta(hit.x,player.x),hit.y,player.z+OutpostGame.delta(hit.z,player.z));
  const t=hit.age/.24;
  carSparks.children.forEach((spark,i)=>{
    const a=i*2.399+hit.id*.7,v=.35+(i%3)*.22;
    spark.position.set(Math.cos(a)*v*t,((i%4)*.3+.35)*t-1.1*t*t,Math.sin(a)*v*t);
    spark.scale.set(.014*(1-t),.055*(1-t),.014*(1-t));spark.rotation.z=a;
  });
}

const loader = new GLTFLoader();
function normalized(gltf, target, axis = 'height') {
  // Skinned assets can have a tiny bind-pose box and a much larger animated pose.
  // Measure the posed vertices before centering and scaling the model.
  const animated = axis === 'height' && gltf.animations.length > 0;
  if (animated) {
    const pose = new THREE.AnimationMixer(gltf.scene);
    pose.clipAction(gltf.animations[0]).play();
    pose.update(.01);
  }
  gltf.scene.updateMatrixWorld(true);
  let bounds = new THREE.Box3().setFromObject(gltf.scene, animated);
  if (animated) {
    // Some rigs include tiny meshes near the origin and the visible body
    // farther up the rig. Exclude those tiny meshes when measuring height.
    const parts = [];
    gltf.scene.traverse(o => {
      if (o.isMesh) {
        const box = new THREE.Box3().setFromObject(o, true);
        parts.push({mesh:o,box,size:box.getSize(new THREE.Vector3()).length()});
      }
    });
    const largest = Math.max(...parts.map(p=>p.size));
    const bodyBounds = new THREE.Box3();
    for (const part of parts) {
      if (part.size >= largest*.05) bodyBounds.union(part.box);
      else part.mesh.visible = false;
    }
    if (!bodyBounds.isEmpty()) bounds = bodyBounds;
  }
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const shift = new THREE.Group(), root = new THREE.Group();
  shift.position.set(-center.x, -bounds.min.y, -center.z);
  shift.add(gltf.scene); root.add(shift);
  root.scale.setScalar(target / Math.max(.000001, axis === 'height' ? size.y : Math.max(size.x, size.z)));
  return root;
}
function shadows(object, cast, receive) {
  object.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } });
}
let survivorTemplate, survivorClips = [], zombieTemplates = [], zombieClips = [], vehicle,carTemplate,explosionAsset;
const vehicleVisuals=[];
let houses;
let equipmentPack, shotgunAsset, akAsset, sniperAsset, equipment, selected=0, damageFlash=0,playerHitReact=0;
let aimBlend=0,flashLeft=0,lastFlash=0,lootBlend=0,lootDirX=0,lootDirZ=1,lootReach=.85,lastLoot=0;
let healBlend=0,lastHealComplete=0,lastHealInterrupted=0;
let consumeAnimation=null,consumeBlend=0,consumeKind=null;
let craftBlend=0,digBlend=0,cookBlend=0,lastDig={aimX:0,aimZ:1,progress:0};
let shotgunKick=0;
let playerDeath=null;
let repairBlend=0,repairDirX=0,repairDirZ=1,repairReach=1,lastRepair=0;
let carYaw=-Math.PI/4, carSpeed=0;
const charColor=new THREE.Color(0x211a17);
function prepareCar(gltf) {
  gltf.scene.updateMatrixWorld(true);
  const bounds=new THREE.Box3();
  gltf.scene.traverse(mesh=>{
    if(!mesh.isMesh) return;
    if(/plane001/i.test(mesh.name)) {mesh.visible=false;return;}
    bounds.union(new THREE.Box3().setFromObject(mesh,true));
    mesh.castShadow=true;mesh.receiveShadow=true;
  });
  const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  const shift=new THREE.Group(),root=new THREE.Group();
  shift.position.set(-center.x,-bounds.min.y,-center.z);
  shift.add(gltf.scene);
  root.add(shift);
  root.scale.setScalar(4.8/Math.max(size.x,size.z));
  return root;
}
function createCarVisual(id) {
  const object=carTemplate.clone(true),paint=[],copies=new Map();
  const tints=[[1,.95,.87],[.78,.91,1],[.95,.77,.70],[.78,.94,.78],[.92,.88,1],
    [1,.87,.70],[.74,.86,.93],[.94,.94,.82],[.90,.74,.76]];
  const tint=new THREE.Color().setRGB(...tints[id%tints.length]);
  const copy=m=>{
    if(!copies.has(m)) {
      const material=m.clone();
      if(material.color) {
        material.color.multiply(tint);paint.push({material,base:material.color.clone()});
      }
      copies.set(m,material);
    }
    return copies.get(m);
  };
  object.traverse(o=>{
    if(o.isMesh) {
      o.castShadow=false;o.receiveShadow=false;
      o.material=Array.isArray(o.material)?o.material.map(copy):copy(o.material);
    }
  });
  scene.add(object);return {object,paint,shade:-1};
}
let loaded = false;
let deferredVisualsStarted=false;
function loadBackgroundAsset(path) {
  return loader.loadAsync(new URL(path,import.meta.url).href)
    .catch(error=>{console.warn('Không tải được mô hình nền '+path,error);return null;});
}
function loadDeferredVisuals() {
  if(!loaded || deferredVisualsStarted) return;
  deferredVisualsStarted=true;
  setTimeout(async()=>{
    [akAsset,sniperAsset]=await Promise.all(['weapons/ak-47.glb','weapons/sniper.glb'].map(loadBackgroundAsset));
    if(akAsset) {equipment?.setWeaponAsset('ak',akAsset);for(const remote of remotePlayers.values())remote.equipment.setWeaponAsset('ak',akAsset);}
    if(sniperAsset) {equipment?.setWeaponAsset('sniper',sniperAsset);for(const remote of remotePlayers.values())remote.equipment.setWeaponAsset('sniper',sniperAsset);}
    const explosion=await loadBackgroundAsset('car/explosion.glb');
    if(explosion) {
      explosionAsset=explosion;
      vehicleEffects.forEach(effect=>effect.setExplosionModel(explosion));
    }
    const deer=await loadBackgroundAsset('npc/deer.glb');
    if(deer) deerVisuals=createDeerVisuals(THREE,scene,deer);
    const raider=await loadBackgroundAsset('rob/rob.glb?v=2');
    if(raider) groupVisuals=createGroupVisuals(THREE,scene,[raider],survivorTemplate,survivorClips,shotgunAsset,equipmentPack);
    const baseAssets=await Promise.all(['tent','chest','lighthouse','barrier'].map(name=>
      loadBackgroundAsset('map/'+name+'.glb')));
    if(baseAssets.every(Boolean)) banditBases?.setAssets({tent:baseAssets[0],chest:baseAssets[1],
      lighthouse:baseAssets[2],barrier:baseAssets[3]});
  },1800);
}
async function load() {
  try {
    const paths = ['main/main.glb','zombie/zombie_1.glb','zombie/zombie_2.glb','car/old_rusty_car.glb','weapons/weapons.glb','map/home_1.glb','weapons/simple_old_shotgun.glb','map/sandbag.glb','car/explosion.glb',
      'map/store_shop.glb','map/fence.glb','map/electrical__box.glb','map/security_room__parking.glb','map/source_engine_street_objects.glb',
      'map/tree.glb','map/camp_fire.glb','npc/deer.glb','weapons/flame.glb'];
    const deferred=new Set([8,16]);
    let count=0;
    const assets=new Array(paths.length);
    await Promise.all(paths.map(async (path,index) => {
      if(deferred.has(index)) return;
      const asset = await loader.loadAsync(new URL(path,import.meta.url).href);
      assets[index]=asset;
      $('connection').textContent = 'Đã tải ' + (++count) + ' / ' + (paths.length-deferred.size) + ' mô hình chính';
    }));
    const survivor=createSurvivorModel(assets[0]);
    survivorTemplate=survivor.root; survivorClips=survivor.clips;
    zombieTemplates = [createZombieRig(assets[1],1.65), normalized(assets[2],1.7)];
    zombieClips = [assets[1].animations, assets[2].animations];
    zombieTemplates.forEach(m => shadows(m, true, true));
    carTemplate=prepareCar(assets[3]);
    houses=prepareHouses(THREE,assets[5],scene,{layout:TOWN_HOUSE_LAYOUT});
    storeBuilding=prepareHouses(THREE,assets[9],scene,{
      layout:[[25,-12,0,1.05,'store']],regionNames:['Object_10']});
    townProps=createTownProps(THREE,scene,{fence:assets[10],power:assets[11],guard:assets[12],street:assets[13]});
    banditBases=createBanditBases(THREE,scene,assets[10],assets[15],cloneSkeleton);
    flameFactory=createFlameFactory(THREE,assets[17]);
    resources=createSurvivalResources(THREE,scene,assets[14],assets[15],storeBuilding,{
      shapes:[...houses.mapShapes,...storeBuilding.mapShapes,...townProps.mapShapes,...banditBases.mapShapes],
      roads:TOWN_ROADS,props:townProps.streetProps,flameFactory
    });
    equipmentPack=assets[4];
    shotgunAsset=assets[6];
    sandbagVisuals=createSandbags(THREE,scene,assets[7]);
    loaded = true;
    createGame();
    $('start').disabled = false; $('start').textContent = 'Bắt đầu nhiệm vụ →';
    $('create-room').disabled=false;$('join-room').disabled=false;
    $('connection').textContent = 'Khu sinh tồn đã sẵn sàng · Phần hình ảnh phụ tải sau';
  } catch (error) {
    console.error(error);
    $('connection').textContent = 'Không tải được mô hình. Kiểm tra các tệp GLB rồi tải lại trang.';
    $('start').textContent = 'Tải lại trang';
    $('start').disabled = false;
  }
}

let game, player, mode = 'intro', hero, heroMixer, heroAction, directionalSteps;
let localAvatarPose=null;
const poseLocal=new Proxy({}, {get:(_,name)=>(...args)=>{
  if(multiplayerSocket?.readyState===WebSocket.OPEN && localAvatarPose)
    localAvatarPose.push([name,...args.map(arg=>arg && typeof arg==='object'?{...arg}:arg)]);
  equipment?.[name]?.(...args);
}});
let ridingVehicleId=null;
const remotePlayers=new Map();
const pendingRemoteStates=new Map();
let multiplayerSocket=null,multiplayerId=null,roomHostId=null,pvpEnabled=false,networkTick=0,roomCode='',networkShotSeq=0;
const networkProjectileQueue=[],networkEnemyHitQueue=[],networkNpcDamageQueue=[],networkPlayerHitQueue=[],networkMeleeQueue=[];
const MULTIPLAYER_ENDPOINT='https://outpost-09-rooms.0116476089dung.workers.dev';
let lastHeroX=0,lastHeroZ=0,walkX=0,walkZ=0;
let backpedalling=false;
const enemies = new Map(), shots = new Map(), corpses = new Map(), stains = new Map(), bloodBursts = new Map();
const bloodMaterial=new THREE.MeshBasicMaterial({color:0x650c14,transparent:true,opacity:.9,toneMapped:false,
  depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,side:THREE.DoubleSide});
function makeBloodShape(seed) {
  let state=seed;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const vertices=[];
  function blot(cx,cz,rx,rz,n) {
    const rim=[];
    for(let i=0;i<n;i++) {
      const a=i/n*Math.PI*2,r=.72+random()*.4;
      rim.push([cx+Math.cos(a)*rx*r,0,cz+Math.sin(a)*rz*r]);
    }
    for(let i=0;i<n;i++) vertices.push(cx,0,cz,...rim[i],...rim[(i+1)%n]);
  }
  blot(0,0,.39,.77,19);
  for(let i=0;i<8;i++) {
    const a=random()*Math.PI*2;
    blot(Math.cos(a)*(.38+random()*.27),Math.sin(a)*(.65+random()*.35),
      .025+random()*.075,.03+random()*.09,7);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  return geometry;
}
const bloodShapes=[11,29,53,97].map(makeBloodShape);
const bloodDropGeometry=new THREE.SphereGeometry(1,7,5);
const bloodDropMaterial=new THREE.MeshBasicMaterial({color:0xa31320,toneMapped:false,transparent:true,opacity:.95});
const smoothStep=t=>{t=THREE.MathUtils.clamp(t,0,1);return t*t*(3-2*t);};
const near=(value,origin)=>origin+OutpostGame.delta(value,origin);
function disableAvatarShadow(model) {
  model.traverse(object=>{
    if(object.isMesh) {object.castShadow=false;object.receiveShadow=false;}
  });
}
function makeEnemyItem(enemy) {
  const index=enemy.heavy?1:(enemy.id%3===0?0:1);
  const model=cloneSkeleton(zombieTemplates[index]);
  if(enemy.heavy) model.scale.multiplyScalar(1.12);
  const root=new THREE.Group();root.add(model);
  const mixer=new THREE.AnimationMixer(model);
  const action=animateClip(mixer,zombieClips[index],'walk');
  if(action) action.play();
  scene.add(root);
  return {root,model,mixer,index,phase:enemy.id*.7,attackRig:createZombieAttack(model,root)};
}
function createRemotePlayer(state) {
  const model=cloneSkeleton(survivorTemplate);
  disableAvatarShadow(model);
  const mixer=new THREE.AnimationMixer(model);
  const steps=createDirectionalSteps(model);
  const flash=createMuzzleFlash(THREE);scene.add(flash.root);
  const equipmentModel=createEquipment(model,equipmentPack,shotgunAsset,flameFactory,{ak:akAsset,sniper:sniperAsset});
  equipmentModel.select(ITEMS[state.item||0]);
  const nameCanvas=document.createElement('canvas');nameCanvas.width=256;nameCanvas.height=64;
  const ctx=nameCanvas.getContext('2d');ctx.fillStyle='rgba(12,23,22,.82)';ctx.beginPath();ctx.roundRect(4,8,248,48,12);ctx.fill();
  ctx.font='bold 26px Segoe UI, Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#d9eead';ctx.fillText(state.name||'Người chơi',128,33,230);
  const label=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(nameCanvas),transparent:true,depthTest:false}));
  label.position.y=2.45;label.scale.set(1.35,.34,1);model.add(label);
  model.position.set(state.x,0,state.z);model.visible=true;
  scene.add(model);
  const remote={id:state.id,model,mixer,steps,flash,flashLeft:0,poseAge:0,avatarPose:null,phaseTime:0,clipRate:1,
    equipment:equipmentModel,action:null,x:state.x,z:state.z,yaw:state.yaw||0,
    moving:false,firing:!!state.firing,item:state.item||0,dead:false,hp:state.hp??100,hitReact:0,deathAge:null,
    deathYaw:state.yaw||0,lastShot:state.shot,aimX:state.aimX||0,aimZ:state.aimZ||1,consume:state.consume||null,melee:null,animation:null};
  remote.action=animateClip(mixer,survivorClips,'idle');if(remote.action) remote.action.play();
  remotePlayers.set(state.id,remote);return remote;
}
function applyRemoteState(state) {
  if(!state || state.id===multiplayerId || !Number.isFinite(state.x) || !Number.isFinite(state.z)) return;
  let remote=remotePlayers.get(state.id);
  if(!remote) {
    // A room packet can arrive while the local GLB load is still completing.
    // Keep the newest state and build the avatar on the next render tick.
    pendingRemoteStates.set(state.id,state);
    if(!survivorTemplate)return;
    try {
      remote=createRemotePlayer(state);
      pendingRemoteStates.delete(state.id);
    } catch(error) {
      console.error('Không tạo được nhân vật người chơi từ xa',state.id,error);
      return;
    }
  }
  if(remote.model.parent!==scene)scene.add(remote.model);
  // An occupant is entirely inside the vehicle. Hide the complete avatar,
  // including its equipment and name sprite, as soon as the packet arrives.
  remote.model.visible=!state.driving && !Number.isInteger(state.ridingVehicleId);
  const previousHp=remote.hp??100,nextHp=Number.isFinite(state.hp)?state.hp:(state.dead?0:previousHp);
  if(nextHp<previousHp) {remote.hitReact=.28;audio.play('hurt',.55,.3);}
  if(nextHp<=0&&!remote.dead) {
    remote.equipment.restorePose();remote.steps.restore();
    remote.deathAge=0;remote.deathYaw=remote.yaw;
    remote.deathBlood=new THREE.Mesh(bloodShapes[0],bloodMaterial);
    remote.deathBlood.position.set(state.x+Math.sin(remote.deathYaw)*.55,.018,state.z+Math.cos(remote.deathYaw)*.55);
    remote.deathBlood.rotation.y=remote.deathYaw;scene.add(remote.deathBlood);
  } else if(nextHp>0&&remote.dead) {
    remote.deathAge=null;
    if(remote.deathBlood)scene.remove(remote.deathBlood);
    remote.deathBlood=null;
  }
  if(remote.lastShot!==undefined && state.shot!==remote.lastShot && state.shot>0) {
    remote.flashLeft=state.item===6?.12:.075;
    if(pvpEnabled)applyPvpHit(remote,state);
  }
  remote.lastShot=state.shot;remote.aimX=Number.isFinite(state.aimX)?state.aimX:remote.aimX;
  remote.aimZ=Number.isFinite(state.aimZ)?state.aimZ:remote.aimZ;
  remote.avatarPose=sanitizeAvatarPose(state.avatarPose);remote.poseAge=0;
  remote.clipPhase=Number.isFinite(state.clipPhase)?state.clipPhase:null;
  remote.clipRate=Number.isFinite(state.clipRate)?state.clipRate:1;
  remote.phaseFresh=true;
  remote.bodyY=Number.isFinite(state.bodyY)?state.bodyY:0;
  remote.bodyPitch=Number.isFinite(state.bodyPitch)?state.bodyPitch:null;
  remote.name=state.name;remote.targetX=state.x;remote.targetZ=state.z;remote.targetYaw=state.yaw||0;
  remote.moving=!!state.moving;remote.moveX=state.moveX||0;remote.moveZ=state.moveZ||0;
  remote.firing=!!state.firing;remote.dead=!!state.dead||nextHp<=0;remote.hp=nextHp;
  remote.melee=state.melee&&['hands','pickaxe','shovel','light','axe'].includes(state.melee.item)?state.melee:null;
  remote.consume=state.consume && ['eat','drink'].includes(state.consume.kind)?state.consume:null;
  remote.animation=state.animation&&typeof state.animation==='object'?state.animation:null;
  remote.vehicle=state.vehicle||null;
  remote.equipment.setConsumable(remote.consume?.kind||null);
  remote.hp=Number.isFinite(state.hp)?state.hp:(remote.dead?0:100);remote.driving=!!state.driving;
  remote.ridingVehicleId=Number.isInteger(state.ridingVehicleId)?state.ridingVehicleId:null;
  if(game&&multiplayerId===roomHostId&&remote.driving&&remote.vehicle) {
    const car=game.cars.find(item=>item.id===remote.vehicle.id);
    if(car&&!(game.driving&&car===game.car))Object.assign(car,{x:remote.vehicle.x,z:remote.vehicle.z,yaw:remote.vehicle.yaw,
      hp:Math.min(car.hp,remote.vehicle.hp),fuel:Math.min(car.fuel,remote.vehicle.fuel),exploded:car.exploded||remote.vehicle.exploded});
  }
  if(game && multiplayerId===roomHostId) game.remoteTargets=[...remotePlayers.values()].map(other=>({id:other.id,
    x:other.targetX??other.x,z:other.targetZ??other.z,y:0,hp:other.hp??100,driving:other.driving||other.ridingVehicleId!=null}));
  if(remote.item!==state.item){remote.item=state.item;remote.equipment.select(ITEMS[state.item]||ITEMS[0]);}
}
function applyPvpHit(remote,state) {
  if(!game || !player || player.hp<=0 || remote.dead || !['gun','shotgun','ak','sniper'].includes(ITEMS[state.item])) return;
  const sx=remote.x,sz=remote.z,dx=OutpostGame.delta(player.x,sx),dz=OutpostGame.delta(player.z,sz);
  const weapon=ITEMS[state.item],distance=Math.hypot(dx,dz),range=weapon==='shotgun'?22*.8/3:weapon==='sniper'?115:weapon==='ak'?65:22*.8;
  if(distance<.05 || distance>range) return;
  const ax=state.aimX,az=state.aimZ,projection=dx*ax+dz*az;
  if(projection<=0 || projection>range || game.blocked(sx,1.1,sz,dx,dz)) return;
  const steps=Math.ceil(distance/.1);
  for(let i=1;i<steps;i++) {
    const point={x:OutpostGame.wrap(sx+dx*i/steps),z:OutpostGame.wrap(sz+dz*i/steps)};
    if(game.cars.some(car=>OutpostGame.carDistance(point,car)<.88)) return;
    const obstacle=game.nearestObstacle(point,.3);
    if(obstacle && game.doorDistance(point,obstacle)<=(obstacle.streetProp?obstacle.radius+.06:obstacle.maxHp===80?.28:.09)) return;
  }
  let damage=0;
  if(state.item===1 || weapon==='ak' || weapon==='sniper') {
    const side=Math.abs(dx*az-dz*ax),tolerance=weapon==='sniper'?.28:.48;
    if(side<=tolerance) damage=weapon==='sniper'?72:weapon==='ak'?14:8;
  } else {
    for(let pellet=0;pellet<7;pellet++) {
      const angle=(pellet/6-.5)*.28,ca=Math.cos(angle),sa=Math.sin(angle);
      const px=ax*ca+az*sa,pz=az*ca-ax*sa;
      if(dx*px+dz*pz>0 && Math.abs(dx*pz-dz*px)<=.48) damage+=12;
    }
  }
  if(!damage) return;
  player.hp=Math.max(0,player.hp-damage);damageFlash=1;
  playerHitReact=.28;
  if(game.healing){game.healing=null;game.healInterrupted++;}
  audio.play('hurt',.85,.3);notice('Bị người chơi bắn trúng · -'+damage+' máu');
}
function applyPvpMeleeHit(packet) {
  if(!game||!player||!pvpEnabled||multiplayerId!==roomHostId||mode!=='playing')return;
  const attackerId=packet.fromId;
  const attacker=attackerId===multiplayerId
    ? {id:multiplayerId,x:player.x,z:player.z,hp:player.hp,driving:game.driving}
    : remotePlayers.get(attackerId);
  if(!attacker||attacker.hp<=0||attacker.driving)return;
  const aimLength=Math.hypot(packet.aimX,packet.aimZ);
  if(!aimLength)return;
  const aimX=packet.aimX/aimLength,aimZ=packet.aimZ/aimLength;
  const range=THREE.MathUtils.clamp(packet.range,.8,2.5),damage=THREE.MathUtils.clamp(packet.damage,1,40);
  const targets=[...remotePlayers.values()].map(remote=>({id:remote.id,x:remote.targetX??remote.x,z:remote.targetZ??remote.z,
    hp:remote.hp??100,driving:remote.driving||remote.ridingVehicleId!=null}));
  if(multiplayerId!==attackerId)targets.push({id:multiplayerId,x:player.x,z:player.z,hp:player.hp,driving:game.driving});
  let best=null;
  for(const target of targets) {
    if(target.id===attackerId||target.hp<=0||target.driving)continue;
    const dx=OutpostGame.delta(target.x,attacker.x),dz=OutpostGame.delta(target.z,attacker.z),distance=Math.hypot(dx,dz);
    if(distance<.15||distance>range||dx*aimX+dz*aimZ<=0||game.blocked(attacker.x,1.05,attacker.z,dx,dz))continue;
    let obstructed=false;const steps=Math.ceil(distance/.12);
    for(let i=1;i<steps&&!obstructed;i++) {
      const point={x:OutpostGame.wrap(attacker.x+dx*i/steps),z:OutpostGame.wrap(attacker.z+dz*i/steps)};
      if(game.cars.some(car=>OutpostGame.carDistance(point,car)<.88))obstructed=true;
      const obstacle=game.nearestObstacle(point,.25);
      if(obstacle&&game.doorDistance(point,obstacle)<=(obstacle.streetProp?obstacle.radius+.06:obstacle.maxHp===80?.28:.09))obstructed=true;
    }
    if(!obstructed&&(!best||distance<best.distance))best={id:target.id,distance};
  }
  if(!best)return;
  if(best.id===multiplayerId)applyRoomDamage(damage);
  else networkPlayerHitQueue.push({targetId:best.id,amount:damage});
}
function updateRoomSettings(hostId,pvp) {
  roomHostId=hostId;pvpEnabled=!!pvp;
  if(game)game.externalEnemyState=multiplayerId!==roomHostId;
  const button=$('pvp-toggle');button.hidden=false;
  const state=pvpEnabled?'Bật':'Tắt';
  button.querySelector('.pvp-full').textContent='Bắn nhau: '+state;
  button.querySelector('.pvp-short').textContent='PvP: '+state;
  button.classList.toggle('pvp-on',pvpEnabled);
  const settingsButton=$('settings-pvp-toggle');
  settingsButton.textContent='Bắn nhau: '+state;
  settingsButton.classList.toggle('pvp-on',pvpEnabled);
  refreshRoomSettingsControls();
}
function refreshRoomSettingsControls() {
  const isHost=!!multiplayerSocket&&multiplayerId===roomHostId;
  const canEdit=isHost&&mode==='paused';
  const button=$('pvp-toggle'),settingsButton=$('settings-pvp-toggle');
  button.disabled=!canEdit;
  button.title=!isHost?'Chỉ chủ phòng mới đổi được chế độ bắn nhau':mode!=='paused'?'Tạm dừng để đổi chế độ bắn nhau':'Bật hoặc tắt sát thương giữa người chơi';
  settingsButton.disabled=!canEdit;
  $('settings-host-note').textContent=!isHost?'Chỉ chủ phòng mới đổi được chế độ bắn nhau.':mode!=='paused'?'Tạm dừng trận để chỉnh cài đặt phòng.':'Bạn là chủ phòng. Cài đặt được áp dụng cho tất cả người chơi.';
}
function removeRemotePlayer(id) {
  pendingRemoteStates.delete(id);
  const remote=remotePlayers.get(id);if(!remote)return;
  scene.remove(remote.model);remote.mixer.stopAllAction();remotePlayers.delete(id);
  scene.remove(remote.flash.root);
  remote.flash.root.traverse(o=>{if(o.geometry)o.geometry.dispose();});
  remote.flash.root.children[0]?.material?.dispose();
  if(remote.deathBlood)scene.remove(remote.deathBlood);
  if(game&&multiplayerId===roomHostId)game.remoteTargets=[...remotePlayers.values()].map(other=>({id:other.id,
    x:other.targetX??other.x,z:other.targetZ??other.z,y:0,hp:other.hp??100,driving:other.driving||other.ridingVehicleId!=null}));
}
function updateMobilePlayerCount(count) {
  $('mobile-players').textContent=String(count);
  $('room-count').textContent=count+'/8 người';
}
function connectRoom(code) {
  if(multiplayerSocket && multiplayerSocket.readyState<2) multiplayerSocket.close();
  for(const id of remotePlayers.keys())removeRemotePlayer(id);
  if(MULTIPLAYER_ENDPOINT==='__WORKER_ENDPOINT__') { $('online-status').textContent='Máy chủ phòng chưa được cấu hình.';return; }
  roomCode=code.toUpperCase();$('online-status').textContent='Đang kết nối phòng '+roomCode+'…';
  const id=crypto.randomUUID();
  const name=(localStorage.getItem('outpost-player-name')||'Người chơi '+id.slice(0,3).toUpperCase()).slice(0,18);
  const url=new URL('/room/'+encodeURIComponent(roomCode),MULTIPLAYER_ENDPOINT);
  url.protocol=url.protocol==='https:'?'wss:':'ws:';
  url.searchParams.set('id',id);url.searchParams.set('name',name);
  const socket=new WebSocket(url);multiplayerSocket=socket;
  socket.addEventListener('open',()=>{
    multiplayerId=id;document.querySelector('.shell').classList.add('room-connected');createGame();setMode('playing');
    $('online-status').textContent='Đã vào phòng '+roomCode+'. Gửi mã này cho bạn bè.';
    $('room-badge-code').textContent=roomCode;$('settings-room-code').textContent=roomCode;$('room-badge').hidden=false;$('mobile-room-settings').hidden=false;
  });
  socket.addEventListener('message',event=>{
    let packet;try{packet=JSON.parse(event.data);}catch{return;}
    if(packet.type==='welcome') {
      multiplayerId=packet.id;updateRoomSettings(packet.hostId,packet.pvp);
      if(packet.spawn && player) {
        player.x=OutpostGame.wrap(packet.spawn.x);player.z=OutpostGame.wrap(packet.spawn.z);
        lastHeroX=player.x;lastHeroZ=player.z;
        if(hero)hero.position.set(player.x,0,player.z);
      }
      for(const remote of packet.players||[])applyRemoteState(remote);
      updateMobilePlayerCount(1+(packet.players||[]).length);
    }
    else if(packet.type==='joined'||packet.type==='state') {
      applyRemoteState(packet.player);
      if(packet.type==='joined') updateMobilePlayerCount(1+remotePlayers.size);
    }
    else if(packet.type==='left') {removeRemotePlayer(packet.id);updateMobilePlayerCount(1+remotePlayers.size);}
    else if(packet.type==='room-settings') updateRoomSettings(packet.hostId,packet.pvp);
    else if(packet.type==='vehicle-role' && Number.isInteger(packet.ridingVehicleId)) {
      const car=game?.cars.find(item=>item.id===packet.ridingVehicleId);
      if(car) {
        game.selectCar(car);game.driving=false;ridingVehicleId=car.id;carSpeed=0;
        vehicle=vehicleVisuals[car.id].object;
        player.x=car.x;player.z=car.z;syncTouchVehicleControls();notice('Đã lên xe cùng người lái');
      }
    }
    else if(packet.type==='world') applyRoomWorld(packet.world);
    else if(packet.type==='restart') restartRound();
    else if(packet.type==='projectile' && packet.ownerId!==multiplayerId) {
      if(multiplayerId===roomHostId)applyRoomProjectile(packet);
      else if(game)game.shots.push({id:++game.sequence,x:packet.x,y:packet.y,z:packet.z,dx:packet.dx,dz:packet.dz,
        life:packet.life||.8,damage:packet.damage||12,owner:'remote-visual'});
    }
    else if(packet.type==='enemy-damage' && multiplayerId===roomHostId) {
      if(game.applyEnemyDamage(packet.enemyId,packet.amount))
        game.enemyDamageEvents.push({enemyId:packet.enemyId,amount:packet.amount,ownerId:packet.fromId});
    }
    else if(packet.type==='npc-damage' && multiplayerId===roomHostId)
      game?.applyNpcDamage(packet.kind,packet.npcId,packet.amount,packet.dx,packet.dz);
    else if(packet.type==='enemy-hit' && multiplayerId!==roomHostId && packet.fromId!==multiplayerId)
      game?.applyEnemyDamage(packet.enemyId,packet.amount);
    else if(packet.type==='player-damage' && packet.targetId===multiplayerId)applyRoomDamage(packet.amount);
    else if(packet.type==='melee-hit' && multiplayerId===roomHostId)applyPvpMeleeHit(packet);
  });
  socket.addEventListener('error',()=>{$('online-status').textContent='Không kết nối được máy chủ. Hãy thử lại.';});
  socket.addEventListener('close',event=>{
    if(multiplayerSocket!==socket)return;
    multiplayerSocket=null;multiplayerId=null;
    document.querySelector('.shell').classList.remove('room-connected');
    roomHostId=null;pvpEnabled=false;$('pvp-toggle').hidden=true;
    $('mobile-room-settings').hidden=true;
    for(const id of remotePlayers.keys())removeRemotePlayer(id);
    $('room-badge').hidden=true;
    if(mode==='playing') $('online-status').textContent=event.code===409?'Phòng đã đủ 8 người.':'Mất kết nối phòng chơi.';
  });
}
function syncRoomState(dt) {
  if(!multiplayerSocket || multiplayerSocket.readyState!==WebSocket.OPEN || !game || !player || !['playing','dying','ended'].includes(mode))return;
  networkTick+=dt;
  if(networkTick<.08)return;networkTick=0;
  const animation=(()=>{
    const aimX=player.aimX,aimZ=player.aimZ;
    if(game.healing)return {kind:'heal',elapsed:game.healing.elapsed,duration:game.healing.duration,aimX,aimZ};
    if(game.cooking)return {kind:'cook',elapsed:game.cooking.elapsed,duration:game.cooking.duration,aimX,aimZ};
    if(game.crafting)return {kind:'craft',elapsed:game.crafting.elapsed,duration:game.crafting.duration,aimX,aimZ};
    if(game.digging)return {kind:'dig',progress:game.digging.elapsed/game.digging.duration,aimX:game.digging.aimX,aimZ:game.digging.aimZ};
    if(game.repairing)return {kind:'repair',elapsed:game.repairing.elapsed,duration:game.repairing.duration,reach:repairReach,aimX:repairDirX,aimZ:repairDirZ};
    if(game.looting)return {kind:'loot',elapsed:game.looting.elapsed,duration:game.looting.duration,reach:lootReach,aimX:lootDirX,aimZ:lootDirZ};
    if(game.carriedBag)return {kind:'carry',aimX,aimZ};
    if(game.sawReload>0)return {kind:'reload',progress:1-game.sawReload/1.8,aimX,aimZ};
    if(game.shotgunReload>0)return {kind:'reload',progress:1-game.shotgunReload/2.4,aimX,aimZ};
    if(game.akReload>0)return {kind:'reload',progress:1-game.akReload/2.1,aimX,aimZ};
    if(game.sniperReload>0)return {kind:'reload',progress:1-game.sniperReload/2.8,aimX,aimZ};
    if(game.reload>0)return {kind:'reload',progress:1-game.reload/1.4,aimX,aimZ};
    if(game.sawRunning)return {kind:'saw',aimX,aimZ};
    if(game.input.firing && !game.driving)return {kind:'aim',aimX,aimZ};
    return null;
  })();
  multiplayerSocket.send(JSON.stringify({type:'state',player:{x:player.x,z:player.z,yaw:game.driving||ridingVehicleId!==null?game.car.yaw:hero?.rotation.y||0,
    moving:mode==='playing'&&Math.hypot(walkX,walkZ)>.1,moveX:walkX,moveZ:walkZ,dead:player.hp<=0,item:selected,
    avatarPose:localAvatarPose,clipPhase:heroAction?heroAction.time/heroAction.getClip().duration:0,clipRate:heroAction?.timeScale??1,
    bodyY:hero?hero.position.y-player.y:0,bodyPitch:hero?.rotation.x||0,
    backpedalling,flash:flashLeft,shot:game.lastShot||0,aimX:player.aimX,aimZ:player.aimZ,firing:!!game.input.firing,hp:player.hp,driving:!!game.driving,
    ridingVehicleId,
    vehicle:game.driving?{id:game.car.id,x:game.car.x,z:game.car.z,yaw:game.car.yaw,hp:game.car.hp,fuel:game.car.fuel,
      exploded:game.car.exploded}:null,
    melee:game.melee?{item:game.melee.item,age:game.melee.age,duration:game.melee.duration,side:game.melee.side,
      aimX:game.melee.aimX,aimZ:game.melee.aimZ,hit:game.melee.hit}:null,
    animation,
    consume:consumeAnimation?{kind:consumeKind,elapsed:consumeAnimation.elapsed,duration:consumeAnimation.duration}:null}}));
  for(const shot of networkProjectileQueue.splice(0)) {
    multiplayerSocket.send(JSON.stringify({type:'projectile',id:shot.id,ownerId:multiplayerId,item:shot.item,
      x:shot.x,y:shot.y,z:shot.z,dx:shot.dx,dz:shot.dz,life:shot.life,damage:shot.damage||27}));
  }
  for(const event of networkEnemyHitQueue.splice(0)) if(event.source==='melee')
    multiplayerSocket.send(JSON.stringify({type:'enemy-damage',enemyId:event.enemyId,amount:event.amount}));
  for(const event of networkNpcDamageQueue.splice(0))
    multiplayerSocket.send(JSON.stringify({type:'npc-damage',kind:event.kind,npcId:event.id,amount:event.amount,dx:event.dx,dz:event.dz}));
  for(const event of networkPlayerHitQueue.splice(0)) multiplayerSocket.send(JSON.stringify({type:'player-damage',targetId:event.targetId,amount:event.amount}));
  for(const event of networkMeleeQueue.splice(0))multiplayerSocket.send(JSON.stringify({type:'melee-hit',...event}));
  if(multiplayerId===roomHostId) {
    const copyEnemy=e=>({id:e.id,x:e.x,y:e.y,z:e.z,hp:e.hp,maxHp:e.maxHp,heavy:e.heavy,speed:e.speed,bite:e.bite,turn:e.turn,
      phase:e.phase,faceX:e.faceX,faceZ:e.faceZ,carHit:e.carHit,fallLeft:e.fallLeft,pushX:e.pushX,pushZ:e.pushZ,attack:e.attack});
    const copyRaider=r=>({id:r.id,groupId:r.groupId,x:r.x,y:r.y,z:r.z,yaw:r.yaw,variant:r.variant,hp:r.hp,maxHp:r.maxHp,
      speed:r.speed,alertedUntil:r.alertedUntil,weapon:r.weapon,cooldown:r.cooldown,attack:r.attack,phase:r.phase,speechUntil:r.speechUntil,
      alive:r.alive,dodgeCooldown:r.dodgeCooldown,dodgeUntil:r.dodgeUntil,dodgeX:r.dodgeX,dodgeZ:r.dodgeZ,baseX:r.baseX,baseZ:r.baseZ,
      patrolTarget:r.patrolTarget,patrolBlocked:r.patrolBlocked,lastKnown:r.lastKnown,retaliateUntil:r.retaliateUntil,
      drivingCarId:r.drivingCarId,boardingCarId:r.boardingCarId,boardingPhase:r.boardingPhase,boardingProgress:r.boardingProgress,
      boardingElapsed:r.boardingElapsed,boardingSide:r.boardingSide,diedAt:r.diedAt,pushX:r.pushX,pushZ:r.pushZ,lootId:r.lootId,
      looted:r.looted,muzzleFlashUntil:r.muzzleFlashUntil});
    const copyDeer=d=>({id:d.id,x:d.x,y:d.y,z:d.z,yaw:d.yaw,speed:d.speed,phase:d.phase,scale:d.scale,hp:d.hp,
      antlers:d.antlers,wander:d.wander,wanderTime:d.wanderTime,flee:d.flee,diedAt:d.diedAt});
    const copyCar=c=>({id:c.id,x:c.x,z:c.z,yaw:c.yaw,hp:c.hp,fuel:c.fuel,exploded:c.exploded,
      raiderDriver:c.raiderDriver,raiderBoarder:c.raiderBoarder,raiderSpeed:c.raiderSpeed,explosion:c.explosion});
    multiplayerSocket.send(JSON.stringify({type:'world',world:{elapsed:game.elapsed,phase:game.phase,wave:game.wave,timer:game.timer,
      remaining:game.remaining,spawnClock:game.spawnClock,score:game.score,enemies:game.enemies.map(copyEnemy),
      corpses:game.corpses,stains:game.stains,raiders:game.raiders.map(copyRaider),deer:game.deer.map(copyDeer),
      deerCarcasses:game.deerCarcasses,cars:game.cars.map(copyCar)}}));
  }
}
function applyRoomWorld(world) {
  if(!game || !world || multiplayerId===roomHostId)return;
  game.externalEnemyState=true;game.elapsed=world.elapsed;game.phase=world.phase;game.wave=world.wave;game.timer=world.timer;
  game.remaining=world.remaining;game.spawnClock=world.spawnClock;game.score=world.score;
  game.enemies=world.enemies||[];game.corpses=world.corpses||[];game.stains=world.stains||[];
  if(Array.isArray(world.raiders))game.raiders=world.raiders;
  if(Array.isArray(world.deer))game.deer=world.deer;
  if(Array.isArray(world.deerCarcasses))game.deerCarcasses=world.deerCarcasses;
  if(Array.isArray(world.cars)) for(const state of world.cars) {
    const car=game.cars.find(item=>item.id===state.id);
    if(!car || (game.driving && car===game.car))continue;
    Object.assign(car,{x:state.x,z:state.z,yaw:state.yaw,hp:state.hp,fuel:state.fuel,exploded:state.exploded,
      raiderDriver:state.raiderDriver,raiderBoarder:state.raiderBoarder,raiderSpeed:state.raiderSpeed,explosion:state.explosion});
  }
}
function applyRoomProjectile(packet) {
  if(!game || !packet || !Number.isFinite(packet.x)||!Number.isFinite(packet.z)||!Number.isFinite(packet.dx)||!Number.isFinite(packet.dz))return;
  const speed=Math.hypot(packet.dx,packet.dz)||1,range=packet.item===6?22*.8/3:22*.8;
  game.shots.push({id:++game.sequence,x:packet.x,y:packet.y,z:packet.z,dx:packet.dx,dz:packet.dz,
    life:Math.min(packet.life||.8,range/speed),damage:packet.damage||12,owner:'remote-player',ownerId:packet.ownerId});
}
function applyRoomDamage(amount) {
  if(!game || !player || player.hp<=0)return;
  player.hp=Math.max(0,player.hp-amount);damageFlash=1;
  if(game.healing){game.healing=null;game.healInterrupted++;}
  playerHitReact=.28;audio.play('hurt',.85,.3);notice('Bị tấn công · -'+amount+' máu');
}
const playerMarker = new THREE.Mesh(
  new THREE.RingGeometry(.36,.43,32),
  new THREE.MeshBasicMaterial({color:0xb9ed75,side:THREE.DoubleSide})
);
playerMarker.rotation.x=-Math.PI/2;
scene.add(playerMarker);
function createGame() {
  ridingVehicleId=null;
  repairBlend=0;repairDirX=0;repairDirZ=1;repairReach=1;lastRepair=0;
  for(const effect of vehicleEffects) effect.reset();
  if(playerDeath) scene.remove(playerDeath.blood);
  playerDeath=null;
  game = new OutpostGame.Game({walls:[...(houses?.walls||[]),...(storeBuilding?.walls||[]),...(townProps?.walls||[]),...(resources?.walls||[]),...(banditBases?.walls||[])],
    doors:houses?.createDoors()||[],bags:houses?.createBags()||[],streetProps:townProps?.streetProps||[],
    trees:resources?.trees||[],containers:resources?.containers||[],hazards:banditBases?.hazards||[],
    raiderBases:BANDIT_BASES,raiderTentAreas:banditBases?.tentAreas||[]});
  game.externalEnemyState=!!multiplayerSocket&&multiplayerSocket.readyState===WebSocket.OPEN&&multiplayerId!==roomHostId;
  if(!vehicleVisuals.length) for(const car of game.cars) {
    vehicleVisuals.push(createCarVisual(car.id));
    const effect=createVehicleEffects(THREE,scene,{poolSize:64});
    if(explosionAsset) effect.setExplosionModel(explosionAsset);
    vehicleEffects.push(effect);
  }
  vehicle=vehicleVisuals[game.car.id].object;
  localAvatarPose=null;aimBlend=0;flashLeft=0;lastFlash=0;shotgunKick=0;muzzleFlash.visible=false;
  lootBlend=0;healBlend=0;lastHealComplete=game.healComplete;lastHealInterrupted=game.healInterrupted;
  consumeAnimation=null;consumeBlend=0;consumeKind=null;equipment?.setConsumable(null);
  lootDirX=0;lootDirZ=1;lootReach=.85;lastLoot=0;craftBlend=digBlend=cookBlend=0;
  carSpeed=0;carYaw=-Math.PI/4;
  for(const car of game.cars) vehicleVisuals[car.id].shade=-1;
  player = game.player;
  lastHeroX=player.x;lastHeroZ=player.z;walkX=walkZ=0;backpedalling=false;
  if (hero) scene.remove(hero);
  for (const e of enemies.values()) scene.remove(e.root);
  for (const e of corpses.values()) {scene.remove(e.root);e.mixer.stopAllAction();}
  for (const s of stains.values()) scene.remove(s);
  for(const drops of bloodBursts.values()) for(const drop of drops) scene.remove(drop);
  for (const s of shots.values()) scene.remove(s);
  enemies.clear(); shots.clear(); corpses.clear(); stains.clear();bloodBursts.clear();
  hero = cloneSkeleton(survivorTemplate);
  disableAvatarShadow(hero);
  equipment=createEquipment(hero,equipmentPack,shotgunAsset,flameFactory,{ak:akAsset,sniper:sniperAsset});
  if(selected===3) selectItem(0);
  equipment.select(ITEMS[selected]);
  scene.add(hero);
  heroMixer = new THREE.AnimationMixer(hero);
  directionalSteps=createDirectionalSteps(hero);
  heroAction = null;
  syncModels(0);
}
function restartRound() {
  const x=player?.x||0,z=player?.z||0;
  const inventory=game?.snapshotInventory(),previousSelection=selected;
  createGame();
  game.restoreInventory(inventory);
  selected=previousSelection===3&&!game.hasShovel||previousSelection===8&&!game.hasAk||previousSelection===9&&!game.hasSniper?0:previousSelection;
  equipment?.select(ITEMS[selected]||ITEMS[0]);
  player.x=x;player.z=z;lastHeroX=x;lastHeroZ=z;
  if(hero)hero.position.set(x,0,z);
  game.externalEnemyState=!!multiplayerSocket&&multiplayerSocket.readyState===WebSocket.OPEN&&multiplayerId!==roomHostId;
  networkTick=0;networkProjectileQueue.length=0;networkEnemyHitQueue.length=0;
  networkNpcDamageQueue.length=0;networkPlayerHitQueue.length=0;networkMeleeQueue.length=0;
  loadDeferredVisuals();setMode('playing');
}
function animateClip(mixer, clips, match) {
  const clip = clips.find(c => c.name.toLowerCase().includes(match)) || clips[0];
  return clip ? mixer.clipAction(clip) : null;
}
function syncModels(dt) {
  if (!hero) return;
  if(survivorTemplate&&pendingRemoteStates.size) {
    for(const state of pendingRemoteStates.values())applyRemoteState(state);
  }
  deerVisuals?.update(game,OutpostGame.delta,dt);
  groupVisuals?.update(game,OutpostGame.delta,OutpostGame.wallCorrection,dt);
  houses?.updateDoors(game.doors);
  sandbagVisuals?.update(game,OutpostGame.delta);
  const lootBody=game.looting && game.getLootObject(game.looting.id);
  if(lootBody) {
    const point=game.lootPoint(lootBody);
    const dx=OutpostGame.delta(point.x,player.x),dz=OutpostGame.delta(point.z,player.z),d=Math.hypot(dx,dz);
    if(d>.05) {lootDirX=dx/d;lootDirZ=dz/d;lootReach=d;}
  }
  lootBlend=THREE.MathUtils.clamp(lootBlend+(game.looting?dt*2.5:-dt*3),0,1);
  const lootWeight=smoothStep(lootBlend);
  healBlend=THREE.MathUtils.clamp(healBlend+(game.healing?dt*2.7:-dt*4),0,1);
  const healWeight=smoothStep(healBlend);
  if(consumeAnimation && dt>0) {
    consumeAnimation.elapsed+=dt;
    if(consumeAnimation.elapsed>=consumeAnimation.duration) consumeAnimation=null;
  }
  consumeBlend=THREE.MathUtils.clamp(consumeBlend+(consumeAnimation?dt*9:-dt*8),0,1);
  if(!consumeAnimation && consumeBlend<=.001) {consumeBlend=0;consumeKind=null;equipment?.setConsumable(null);}
  cookBlend=THREE.MathUtils.clamp(cookBlend+(game.cooking?dt*3:-dt*4),0,1);
  const cookFire=game.cooking && game.campfires.find(f=>Math.hypot(OutpostGame.delta(f.x,player.x),OutpostGame.delta(f.z,player.z))<=2.5);
  const cookX=cookFire?OutpostGame.delta(cookFire.x,player.x):player.aimX;
  const cookZ=cookFire?OutpostGame.delta(cookFire.z,player.z):player.aimZ;
  if(game.repairing) {
    const dx=OutpostGame.delta(game.car.x,player.x),dz=OutpostGame.delta(game.car.z,player.z),d=Math.hypot(dx,dz);
    if(d>.01) {repairDirX=dx/d;repairDirZ=dz/d;repairReach=Math.max(.2,d-.55);}
  }
  repairBlend=THREE.MathUtils.clamp(repairBlend+(game.repairing?dt*3:-dt*3),0,1);
  const repairWeight=smoothStep(repairBlend);
  craftBlend=game.carriedBag?0:THREE.MathUtils.clamp(craftBlend+(game.crafting?dt*5:-dt*5),0,1);
  const craftWeight=smoothStep(craftBlend);
  digBlend=THREE.MathUtils.clamp(digBlend+(game.digging?dt*6:-dt*6),0,1);
  if(game.digging) lastDig={aimX:game.digging.aimX,aimZ:game.digging.aimZ,progress:game.digging.elapsed/game.digging.duration};
  hero.visible = player.hp > 0 && !game.driving && ridingVehicleId===null;
  hero.position.set(player.x, player.y-.48*Math.max(lootWeight,healWeight,repairWeight,craftWeight,cookBlend), player.z);
  for(const remote of remotePlayers.values()) {
    if(Number.isFinite(remote.targetX)) {
      remote.x=near(remote.x,player.x)+(near(remote.targetX,player.x)-near(remote.x,player.x))*Math.min(1,dt*12);
      remote.z=near(remote.z,player.z)+(near(remote.targetZ,player.z)-near(remote.z,player.z))*Math.min(1,dt*12);
      remote.yaw+=(Math.atan2(Math.sin(remote.targetYaw-remote.yaw),Math.cos(remote.targetYaw-remote.yaw)))*Math.min(1,dt*14);
    }
    if(remote.driving || remote.ridingVehicleId!==null) {
      remote.flash.root.visible=false;remote.model.visible=false;remote.equipment.setStowed(true);
      if(remote.deathBlood)remote.deathBlood.visible=false;
      continue;
    }
    if(remote.dead) {
      remote.flash.root.visible=false;
      remote.deathAge=(remote.deathAge??0)+dt;
      const fall=smoothStep(remote.deathAge/.65);
      remote.model.visible=remote.deathAge<60;
      remote.model.position.set(remote.x,.22*fall,remote.z);
      remote.model.rotation.set(fall*1.48,remote.deathYaw,0,'YXZ');
      if(remote.deathBlood) {
        remote.deathBlood.visible=remote.deathAge<60;
        const scale=Math.max(.01,smoothStep((remote.deathAge+.06)/.5)*Math.min(1,(60-remote.deathAge)/2));
        remote.deathBlood.scale.set(scale,1,scale);
      }
      remote.equipment.setStowed(true);
      continue;
    }
    remote.flash.root.visible=false;
    remote.model.visible=true;
    remote.model.position.set(remote.x,remote.bodyY??0,remote.z);
    remote.hitReact=Math.max(0,remote.hitReact-dt);
    const recoil=remote.hitReact>0?Math.sin((1-remote.hitReact/.28)*Math.PI)*.16:0;
    remote.model.rotation.set(remote.bodyPitch??-recoil,remote.yaw,0,'YXZ');
    const clip=animateClip(remote.mixer,survivorClips,remote.moving?'jog':'idle');
    if(clip && clip!==remote.action){remote.action?.fadeOut(.2);clip.reset().fadeIn(.2).play();remote.action=clip;}
    if(clip) {
      clip.timeScale=remote.clipPhase!==null?remote.clipRate:1;
      if(remote.clipPhase===null && remote.moving) {
        const forward=remote.moveX*Math.sin(remote.yaw)+remote.moveZ*Math.cos(remote.yaw);
        clip.timeScale=forward<-.35?-1.25:1;
      }
      const duration=clip.getClip().duration;
      if(remote.clipPhase!==null && duration>0) {
        if(remote.phaseFresh || remote.phaseAction!==clip) {
          remote.phaseTime=remote.clipPhase*duration;remote.phaseFresh=false;remote.phaseAction=clip;
        }
        remote.phaseTime=((remote.phaseTime+dt*clip.timeScale)%duration+duration)%duration;
        clip.time=remote.phaseTime-dt*clip.timeScale;
      }
    }
    remote.equipment.restorePose();remote.steps.restore();
    remote.mixer.update(dt);
    remote.steps.pose(remote.moving?remote.moveX:0,remote.moving?remote.moveZ:0,remote.yaw,dt);
    if(remote.avatarPose) {
      applyAvatarPose(remote.equipment,remote.avatarPose,Math.min(remote.poseAge,.16));
    } else {
    if(remote.consume) {
      remote.equipment.setStowed(true);
      remote.equipment.poseConsume(remote.aimX,remote.aimZ,1,remote.consume.elapsed,remote.consume.kind);
    } else {
      remote.equipment.setStowed(false);
      const activity=remote.animation;
      if(activity?.kind==='carry') {remote.equipment.poseBag(remote.aimX,remote.aimZ);}
      else if(activity?.kind==='heal') {
        remote.equipment.setStowed(true);remote.equipment.poseHeal(activity.aimX,activity.aimZ,1,activity.elapsed);
      } else if(['cook','craft','loot'].includes(activity?.kind)) {
        remote.equipment.setStowed(true);remote.equipment.poseLoot(activity.aimX,activity.aimZ,1,activity.elapsed,activity.reach||.85);
      } else if(activity?.kind==='repair') {
        remote.equipment.setStowed(true);remote.equipment.poseRepair(activity.aimX,activity.aimZ,1,activity.elapsed,activity.reach||.7);
      } else if(activity?.kind==='dig') {
        remote.equipment.poseCarry(activity.aimX,activity.aimZ);remote.equipment.poseDig(activity.aimX,activity.aimZ,activity.progress,1);
      } else if(activity?.kind==='reload')remote.equipment.poseReload(activity.aimX,activity.aimZ,activity.progress);
      else if(activity?.kind==='saw')remote.equipment.poseSaw(activity.aimX,activity.aimZ,1,true,game.elapsed);
      else if(remote.melee)remote.equipment.poseStrike(remote.melee);
      else if(remote.firing && [1,6,8,9].includes(remote.item)) {
        if([6,8,9].includes(remote.item))remote.equipment.poseShotgun(remote.aimX,remote.aimZ,1);
        else remote.equipment.poseAim(remote.aimX,remote.aimZ,1);
      }
    }
    }
    remote.equipment.poseGrip();
    remote.poseAge+=dt;
    remote.equipment.animateTorch(game.elapsed);
    remote.flashLeft=Math.max(0,remote.flashLeft-dt);
    if(remote.flashLeft>0 && [1,6,8,9].includes(remote.item)) {
      const muzzle=remote.equipment.getMuzzle();
      if(muzzle) {
        const strength=remote.flashLeft/(remote.item===6?.12:.075);
        remote.flash.root.visible=true;
        remote.flash.root.position.copy(muzzle.position);remote.flash.root.quaternion.copy(muzzle.rotation);
        remote.flash.root.scale.setScalar((remote.item===6?1.7:1)*(.55+.45*strength));
        remote.flash.light.intensity=45*strength;
      }
    }
  }
  for(const car of game.cars) {
    const object=vehicleVisuals[car.id].object;
    object.position.set(near(car.x,player.x),0,near(car.z,player.z));
    object.rotation.y=car.yaw;
  }
  vehicle=vehicleVisuals[game.car.id].object;
  playerMarker.position.set(player.x,player.y+.035,player.z);
  playerMarker.visible=player.hp>0 && !game.driving && ridingVehicleId===null;
  if(!playerDeath) {
  if(dt>0) {
    const dx=OutpostGame.delta(player.x,lastHeroX),dz=OutpostGame.delta(player.z,lastHeroZ);
    const length=Math.hypot(dx,dz);
    const walking=!game.driving && !game.looting && !game.repairing && length/dt>.35;
    walkX=walking?dx/length:0;walkZ=walking?dz/length:0;
    lastHeroX=player.x;lastHeroZ=player.z;
  }
  const moving = Math.hypot(walkX,walkZ) > .1;
  const attack=game.melee;
  const facing=cookFire ? Math.atan2(cookX,cookZ) : game.digging ? Math.atan2(game.digging.aimX,game.digging.aimZ) :
    repairWeight>0 ? Math.atan2(repairDirX,repairDirZ) : lootWeight>0 ? Math.atan2(lootDirX,lootDirZ) :
    attack ? Math.atan2(attack.aimX,attack.aimZ) :
    !hasPointer && moving && !firing ? Math.atan2(walkX,walkZ) : Math.atan2(player.aimX,player.aimZ);
  const turn=Math.atan2(Math.sin(facing-hero.rotation.y),Math.cos(facing-hero.rotation.y));
  hero.rotation.y+=(firing || attack ? turn : turn*(1-Math.exp(-24*dt)));
  hero.rotation.x=playerHitReact>0?-Math.sin((1-playerHitReact/.28)*Math.PI)*.16:0;
  const next=animateClip(heroMixer,survivorClips,moving?'jog':'idle');
  const forwardSpeed=walkX*Math.sin(hero.rotation.y)+walkZ*Math.cos(hero.rotation.y);
  backpedalling=moving && (backpedalling?forwardSpeed<-.15:forwardSpeed<-.4);
  if(next && next!==heroAction) {
    if(heroAction) heroAction.fadeOut(.2);
    next.reset();
    if(backpedalling) next.time=next.getClip().duration;
    next.fadeIn(.2).play();heroAction=next;
  }
  if(moving && next) next.timeScale=(backpedalling?-1.25:1)*(game.carriedBag ? .55 : 1);
  equipment?.restorePose();
  directionalSteps?.restore();
  heroMixer.update(dt);
  directionalSteps?.pose(walkX,walkZ,hero.rotation.y,dt);
  const aiming=firing && [1,6,8,9].includes(selected) && !game.reload && !game.shotgunReload && !game.akReload && !game.sniperReload && !game.looting && !game.repairing && !game.driving && mode==='playing';
  aimBlend=THREE.MathUtils.clamp(aimBlend+(aiming?dt*9:-dt*5),0,1);
  localAvatarPose=[];
  poseLocal.setStowed(!!game.carriedBag || cookBlend>.03 || craftWeight>.03 || !!game.crafting || lootWeight>.03 || !!game.looting || healWeight>.03 || !!game.healing || consumeBlend>.03 || repairBlend>.03 || !!game.repairing);
  if(game.carriedBag) poseLocal.poseBag(player.aimX,player.aimZ);
  else if(cookBlend>0) {
    const len=Math.hypot(cookX,cookZ)||1;
    poseLocal.poseLoot(cookX/len,cookZ/len,smoothStep(cookBlend),game.elapsed,.5);
  }
  else if(craftWeight>0) poseLocal.poseLoot(player.aimX,player.aimZ,craftWeight,game.crafting?.elapsed||game.elapsed,.35);
  else if(consumeBlend>0) poseLocal.poseConsume(player.aimX,player.aimZ,smoothStep(consumeBlend),consumeAnimation?.elapsed??consumeAnimation?.duration??1,consumeKind||'drink');
  else if(healWeight>0) poseLocal.poseHeal(player.aimX,player.aimZ,healWeight,game.healing?.elapsed||game.elapsed);
  else if(digBlend>0 && selected===3) {
    poseLocal.poseCarry(lastDig.aimX,lastDig.aimZ);
    poseLocal.poseDig(lastDig.aimX,lastDig.aimZ,lastDig.progress,smoothStep(digBlend));
  }
  else if(repairWeight>0) poseLocal.poseRepair(repairDirX,repairDirZ,repairWeight,game.elapsed,repairReach);
  else if(lootWeight>0) poseLocal.poseLoot(lootDirX,lootDirZ,lootWeight,game.elapsed,lootReach);
  else if([6,8,9].includes(selected) && (game.shotgunReload>0 || game.akReload>0 || game.sniperReload>0)) {
    const reload=selected===6?game.shotgunReload:selected===8?game.akReload:game.sniperReload;
    const duration=selected===6?2.4:selected===8?2.1:2.8;
    poseLocal.poseReload(player.aimX,player.aimZ,1-reload/duration);
  }
  else if([6,8,9].includes(selected) && aimBlend>0) poseLocal.poseShotgun(player.aimX,player.aimZ,smoothStep(aimBlend));
  else if(selected===5) {
    if(game.sawReload>0) poseLocal.poseReload(player.aimX,player.aimZ,1-game.sawReload/1.8);
    else poseLocal.poseSaw(player.aimX,player.aimZ,game.sawRunning?1:.82,game.sawRunning,game.elapsed);
  }
  else if(selected===1 && game.reload>0) poseLocal.poseReload(player.aimX,player.aimZ,1-game.reload/1.4);
  else if(selected===2) {
    const dir=game.melee || {aimX:player.aimX,aimZ:player.aimZ};
    poseLocal.poseCarry(dir.aimX,dir.aimZ);
    if(game.melee) poseLocal.poseStrike(game.melee);
  }
  else if(selected===3 && !game.melee) poseLocal.poseCarry(player.aimX,player.aimZ);
  else if(selected===4) {
    const dir=game.melee || {aimX:player.aimX,aimZ:player.aimZ};
    poseLocal.poseTorch(dir.aimX,dir.aimZ);
    if(game.melee) poseLocal.poseStrike(game.melee);
  }
  else if(selected===7) {
    const dir=game.melee || {aimX:player.aimX,aimZ:player.aimZ};
    poseLocal.poseCarry(dir.aimX,dir.aimZ);
    if(game.melee) poseLocal.poseStrike(game.melee);
  }
  else if(game.melee) poseLocal.poseStrike(game.melee);
  else if(aimBlend>0) poseLocal.poseAim(player.aimX,player.aimZ,smoothStep(aimBlend));
  equipment?.poseGrip();
  equipment?.animateTorch(game.elapsed);
  if(game.lastShot && game.lastShot!==lastFlash) {
    lastFlash=game.lastShot;flashLeft=game.lastShotgun===game.lastShot ? .12 : .075;
    if(game.lastShotgun===game.lastShot) shotgunKick=1;
  }
  else flashLeft=Math.max(0,flashLeft-dt);
  shotgunKick=Math.max(0,shotgunKick-dt*5);
  if(selected===6 && shotgunKick>0 && !game.repairing && !game.looting) hero.rotation.y+=Math.sin(shotgunKick*Math.PI)*.018;
  const muzzle=flashLeft>0 && [1,6,8,9].includes(selected) ? equipment?.getMuzzle() : null;
  muzzleFlash.visible=!!muzzle;
  if(muzzle) {
    muzzleFlash.position.copy(muzzle.position);muzzleFlash.quaternion.copy(muzzle.rotation);
    const strength=flashLeft/(selected===6 ? .12 : .075);
    muzzleFlash.scale.setScalar((selected===6?1.7:1)*(.55+.45*strength));flashLight.intensity=45*strength;
  }
  } else equipment?.restorePose();
  if(playerDeath) {
    const fall=smoothStep(playerDeath.age/.65);
    hero.visible=playerDeath.age<60;
    hero.position.set(player.x,player.y+.22*fall,player.z);
    hero.rotation.set(fall*1.48,playerDeath.yaw,0,'YXZ');
    playerMarker.visible=false;
    equipment?.setStowed(true);muzzleFlash.visible=false;
    const scale=Math.max(.01,smoothStep((playerDeath.age+.06)/.5)*Math.min(1,(60-playerDeath.age)/2));
    playerDeath.blood.visible=playerDeath.age<60;
    playerDeath.blood.scale.set(scale,1,scale);
  }
  const live = new Set();
  for (const e of game.enemies) {
    live.add(e.id);
    let item = enemies.get(e.id);
    if (!item) {
      item=makeEnemyItem(e);enemies.set(e.id,item);
    }
    const fall=e.fallLeft>0?Math.min(smoothStep((2.4-e.fallLeft)/.35),smoothStep(e.fallLeft/.6)):0;
    item.root.position.set(near(e.x,player.x),e.y+.22*fall,near(e.z,player.z));
    item.root.rotation.set(fall*1.48,e.fallLeft>0?e.fallYaw:
      Math.atan2(e.faceX??OutpostGame.delta(player.x,e.x),e.faceZ??OutpostGame.delta(player.z,e.z)),0,'YXZ');
    item.attackRig.restore();
    if (item.index === 0) {
      if(!e.fallLeft) {if(!e.attack) item.phase+=dt*e.speed*3.2;walkZombie(item.model,item.phase);}
    } else if(!e.fallLeft) item.mixer.update(e.attack?dt*.12:dt);
    if(e.attack && !e.fallLeft) item.attackRig.pose(e.attack.age/OutpostGame.ZOMBIE_ATTACK.duration,e.attack.side);
  }
  const dead=new Set();
  for(const c of game.corpses) {
    dead.add(c.id);
    let item=corpses.get(c.id);
    if(!item) {
      item=enemies.get(c.id)||makeEnemyItem(c);
      item.attackRig.restore();
      enemies.delete(c.id);corpses.set(c.id,item);
    }
    const fall=smoothStep(c.age/.55);
    item.root.position.set(near(c.x,player.x),c.y+.22*fall,near(c.z,player.z));
    item.root.rotation.set(fall*1.48,c.yaw,0,'YXZ');
  }
  for(const [id,item] of corpses) if(!dead.has(id)) {
    scene.remove(item.root);item.mixer.stopAllAction();corpses.delete(id);
  }
  const visibleStains=new Set();
  for(const s of game.stains) {
    visibleStains.add(s.id);
    let mesh=stains.get(s.id);
    if(!mesh) {
      mesh=new THREE.Mesh(bloodShapes[s.id%bloodShapes.length],bloodMaterial);
      scene.add(mesh);stains.set(s.id,mesh);
    }
    mesh.position.set(near(s.x,player.x),s.y+.018,near(s.z,player.z));mesh.rotation.y=s.yaw;
    const scale=(s.size||1)*Math.max(.01,smoothStep((s.age+.08)/.45)*Math.min(1,(60-s.age)/2));
    mesh.scale.set(scale,1,scale);
  }
  for(const [id,mesh] of stains) if(!visibleStains.has(id)) {
    scene.remove(mesh);stains.delete(id);
  }
  const liveBloodBursts=new Set();
  for(const hit of game.bloodBursts||[]) {
    liveBloodBursts.add(hit.id);
    let drops=bloodBursts.get(hit.id);
    if(!drops) {
      drops=Array.from({length:hit.count||12},(_,i)=>{
        let seed=(hit.id*1237+i*719+17)>>>0;
        const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
        const angle=random()*Math.PI*2,spread=.45+random()*.8;
        const vx=hit.aimX*(1+random()*.7)+Math.cos(angle)*spread;
        const vz=hit.aimZ*(1+random()*.7)+Math.sin(angle)*spread;
        const vy=.8+random()*1.5,size=.025+random()*.025;
        const drop=new THREE.Mesh(bloodDropGeometry,bloodDropMaterial);
        drop.userData={vx,vy,vz,size};scene.add(drop);return drop;
      });
      bloodBursts.set(hit.id,drops);
    }
    const age=hit.age,fade=Math.max(0,1-age/.38);
    for(const drop of drops) {
      const v=drop.userData;
      drop.position.set(near(hit.x,player.x)+v.vx*age,hit.y+v.vy*age-4.5*age*age,
        near(hit.z,player.z)+v.vz*age);
      const size=v.size*fade;drop.scale.setScalar(size);drop.visible=age<.38 && drop.position.y>.025;
    }
  }
  for(const [id,drops] of bloodBursts) if(!liveBloodBursts.has(id)) {
    for(const drop of drops) scene.remove(drop);
    bloodBursts.delete(id);
  }
  for (const [id, item] of enemies) if (!live.has(id)) {
    scene.remove(item.root); item.mixer.stopAllAction(); enemies.delete(id);
  }
  const liveShots = new Set();
  for (const s of game.shots) {
    liveShots.add(s.id);
    let mesh = shots.get(s.id);
    if (!mesh) {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 6), glow);
      scene.add(mesh); shots.set(s.id, mesh);
    }
    mesh.material=s.owner==='raider'?raiderTracer:glow;
    mesh.scale.set(.028,.028,s.owner==='raider' ? .2 : .12);
    mesh.position.set(near(s.x,player.x), s.y, near(s.z,player.z));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),new THREE.Vector3(s.dx,0,s.dz).normalize());
  }
  for (const [id, mesh] of shots) if (!liveShots.has(id)) {
    scene.remove(mesh); mesh.geometry.dispose(); shots.delete(id);
  }
}

const keys = new Set();
const pointer = new THREE.Vector2(0, 0);
const aimRay = new THREE.Raycaster();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3();
const cameraFocus = new THREE.Vector3(0, 1, 0);
const cameraOffset = new THREE.Vector3(6, 9, 6);
let firing = false, hasPointer = false, last = 0, noticeTimer;
let touchMoveInput=null,touchAimInput=null;
const touchCarInput={left:false,right:false,gas:false,brake:false};
function resetTouchCarInput() {
  for(const key of Object.keys(touchCarInput))touchCarInput[key]=false;
  document.querySelectorAll('.car-touch-btn.pressed').forEach(button=>button.classList.remove('pressed'));
}
function syncTouchVehicleControls() {
  $('touch-controls').classList.toggle('driving',!!game?.driving);
  $('touch-controls').hidden=ridingVehicleId!==null;
  if(!game?.driving)resetTouchCarInput();
}
function notice(text) {
  $('notice').textContent = text; $('notice').classList.add('show');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $('notice').classList.remove('show'), 2000);
}
function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  renderer.setSize(w, h); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);
resize();
function setPointer(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set((e.clientX-r.left)/r.width*2-1, -(e.clientY-r.top)/r.height*2+1);
  hasPointer = true;
}
function beginFloatingStick(e,kind) {
  const stick=$(kind==='move'?'move-stick':'aim-stick'),controls=$('touch-controls'),rect=controls.getBoundingClientRect();
  stick.style.left=(e.clientX-rect.left)+'px';stick.style.top=(e.clientY-rect.top)+'px';
  stick.classList.add('active');stick.dataset.pointerId=String(e.pointerId);
  try {stick.setPointerCapture(e.pointerId);} catch {delete stick.dataset.pointerId;stick.classList.remove('active');return;}
  stick.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY}));
}
renderer.domElement.addEventListener('pointermove', setPointer);
renderer.domElement.addEventListener('pointerdown', e => {
  if (mode !== 'playing' || e.button !== 0) return;
  if(matchMedia('(pointer:coarse)').matches && !game.driving && ridingVehicleId===null && !game.carriedBag) {
    e.preventDefault();
    const rect=renderer.domElement.getBoundingClientRect();
    beginFloatingStick(e,e.clientX<rect.left+rect.width/2?'move':'aim');return;
  }
  setPointer(e);
  if(game.carriedBag) {
    firing=false;aimRay.setFromCamera(pointer,camera);
    const point=aimRay.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),new THREE.Vector3());
    if(point) {
      const x=OutpostGame.delta(point.x,player.x),z=OutpostGame.delta(point.z,player.z),len=Math.hypot(x,z);
      if(len>.1) {player.aimX=x/len;player.aimZ=z/len;}
    }
    notice(game.action('bag')?'Đã đặt vật':'Không thể đặt ở vị trí này');return;
  }
  firing = true; renderer.domElement.setPointerCapture(e.pointerId);
});
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  renderer.domElement.addEventListener(event, () => { firing = false; });
}
renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());
function touchWorldVector(x,y) {
  const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
  const up=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);
  const vector=right.multiplyScalar(x).addScaledVector(up,-y);vector.y=0;
  if(vector.lengthSq()>.0001)vector.normalize();
  return vector;
}
for(const [id,kind] of [['move-stick','move'],['aim-stick','aim']]) {
  const stick=$(id),base=stick.querySelector('.stick-base'),knob=stick.querySelector('.stick-knob');
  const movePointer=e=>{
    if(stick.dataset.pointerId!==String(e.pointerId))return;
    const rect=base.getBoundingClientRect(),radius=(rect.width-50)/2;
    let dx=e.clientX-(rect.left+rect.width/2),dy=e.clientY-(rect.top+rect.height/2);
    const length=Math.hypot(dx,dy);if(length>radius){dx=dx/length*radius;dy=dy/length*radius;}
    knob.style.transform=`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
    const x=dx/radius,y=dy/radius,magnitude=Math.hypot(x,y);
    if(kind==='move') touchMoveInput=magnitude<.12?null:{x,y};
    else {
      touchAimInput=magnitude<.16?null:{x,y};
      firing=!!touchAimInput;
      hasPointer=false;
    }
  };
  const endPointer=e=>{
    if(stick.dataset.pointerId!==String(e.pointerId))return;
    delete stick.dataset.pointerId;stick.classList.remove('active');knob.style.transform='translate(-50%,-50%)';
    if(kind==='move')touchMoveInput=null;
    else {touchAimInput=null;firing=false;}
  };
  stick.addEventListener('pointerdown',e=>{
    if(mode!=='playing'||stick.dataset.pointerId)return;
    e.preventDefault();stick.dataset.pointerId=String(e.pointerId);stick.setPointerCapture(e.pointerId);movePointer(e);
  });
  stick.addEventListener('pointermove',movePointer);
  stick.addEventListener('pointerup',endPointer);
  stick.addEventListener('pointercancel',endPointer);
  stick.addEventListener('lostpointercapture',endPointer);
}
for(const [id,key] of [['car-steer-left','left'],['car-steer-right','right'],['car-gas','gas'],['car-brake','brake']]) {
  const button=$(id);
  const release=e=>{
    if(button.dataset.pointerId!==String(e.pointerId))return;
    delete button.dataset.pointerId;touchCarInput[key]=false;button.classList.remove('pressed');
  };
  button.addEventListener('pointerdown',e=>{
    if(mode!=='playing'||!game?.driving||button.dataset.pointerId)return;
    e.preventDefault();button.dataset.pointerId=String(e.pointerId);button.setPointerCapture(e.pointerId);
    touchCarInput[key]=true;button.classList.add('pressed');
  });
  button.addEventListener('pointerup',release);
  button.addEventListener('pointercancel',release);
  button.addEventListener('lostpointercapture',release);
}
function toggleVehicle(target=null) {
  if(mode!=='playing' || !vehicle) return;
  if(game.carriedBag) {notice('Chuột trái để đặt vật đang vác');return;}
  if(game.driving || ridingVehicleId!==null) {
    exitVehicle();notice('Đã xuống xe');
  } else {
    const car=target||game.nearestCar(player);
    if(!car || !game.selectCar(car)) {notice('Hãy đến gần xe để vào');return;}
    if(game.repairing) {notice('Hủy sửa bằng F trước khi vào xe');return;}
    if(game.car.hp<=0){notice('Xe bị hỏng · Nhấn F để sửa');return;}
    const occupied=[...remotePlayers.values()].some(remote=>(remote.driving&&remote.vehicle?.id===car.id)||remote.ridingVehicleId===car.id);
    if(occupied) {
      ridingVehicleId=car.id;game.driving=false;carYaw=car.yaw;carSpeed=0;
      player.x=car.x;player.z=car.z;firing=false;syncTouchVehicleControls();notice('Đã lên xe cùng người lái');return;
    }
    carYaw=game.car.yaw;carSpeed=0;vehicle=vehicleVisuals[game.car.id].object;
    game.driving=true;firing=false;syncTouchVehicleControls();notice('Đã vào xe · dùng nút lái hoặc WASD');
  }
}
function exitVehicle() {
  const car=ridingVehicleId===null?game.car:game.cars.find(item=>item.id===ridingVehicleId)||game.car;
  game.driving=false;carSpeed=0;
  ridingVehicleId=null;game.selectCar(car);carYaw=car.yaw;
  syncTouchVehicleControls();
  player.x=OutpostGame.wrap(car.x+Math.cos(carYaw)*2.1);
  player.z=OutpostGame.wrap(car.z-Math.sin(carYaw)*2.1);
  game.resolveBody(player,.36,Math.cos(carYaw),-Math.sin(carYaw));
}
renderer.domElement.addEventListener('pointerdown',e=>{
  if(e.button!==2) return;
  e.preventDefault();
  if(mode!=='playing') return;
  if(game.driving || ridingVehicleId!==null) {toggleVehicle();return;}
  if(game.carriedBag) {notice('Chuột trái để đặt vật đang vác');return;}
  setPointer(e);aimRay.setFromCamera(pointer,camera);
  const pointed=houses?.pickDoor(aimRay,game.doors);
  const carNear=game.nearestCar(player);
  const pointedCar=carNear && game.cars.find(car=>
    Math.hypot(OutpostGame.delta(player.x,car.x),OutpostGame.delta(player.z,car.z))<=3.2 &&
    aimRay.intersectObject(vehicleVisuals[car.id].object,true).length>0);
  if(!pointedCar && !(pointed && game.doorDistance(player,pointed)<=2.5) && game.nearestBag(player)) {
    firing=false;
    notice(game.action('bag')?'Đang vác · Chuột trái để đặt':'Không thể vác lúc này');return;
  }
  if(selected===7 && !(pointed && game.doorDistance(player,pointed)<=2.5) && !pointedCar) {
    const point=aimRay.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),new THREE.Vector3());
    input();firing=false;
    notice(game.action('campfire',point)?'Đã tạo lửa trại · Tốn 2 gỗ':
      'Cần 2 gỗ và vị trí đất trống gần bạn');return;
  }
  if(selected===3 && !(pointed && game.doorDistance(player,pointed)<=2.5) && !pointedCar) {
    const groundPoint=aimRay.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),new THREE.Vector3());
    if(!groundPoint || Math.hypot(OutpostGame.delta(groundPoint.x,player.x),OutpostGame.delta(groundPoint.z,player.z))>2.5) {
      notice('Hãy đào ở mặt đất gần bạn');return;
    }
    input();firing=false;
    notice(game.action('dig')?'Đang đào cát':'Không thể đào lúc này');return;
  }
  const door=pointed && game.doorDistance(player,pointed)<=2.5 ? pointed : !carNear ? game.nearestDoor(player,2) : null;
  if(door && game.toggleDoor(door.id)) {
    notice((door.open?'Đã mở cửa':'Đã đóng cửa')+' · Độ bền '+Math.ceil(door.hp)+'%');
  } else toggleVehicle(pointedCar || null);
});
function drive(dt) {
  if(!game.driving || !vehicle) return;
  let throttle=THREE.MathUtils.clamp(Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown')),-1,1);
  const steer=THREE.MathUtils.clamp(Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))+Number(touchCarInput.right)-Number(touchCarInput.left),-1,1);
  if(touchCarInput.gas)throttle=1;
  if(touchCarInput.brake) {
    if(carSpeed>.18) {carSpeed=Math.max(0,carSpeed-20*dt);throttle=0;}
    else throttle=-1;
  }
  if(throttle && game.car.fuel>0) carSpeed=THREE.MathUtils.clamp(carSpeed+throttle*10*dt,-5,14);
  else carSpeed*=Math.exp(-2*dt);
  if(Math.abs(carSpeed)<.03) carSpeed=0;
  if(Math.abs(carSpeed)>.3 && steer) {
    const nextYaw=carYaw-steer*Math.sign(carSpeed)*Math.min(1,Math.abs(carSpeed)/4)*1.7*dt;
    if(game.turnCar(nextYaw)) carYaw=game.car.yaw;
  }
  const hits=game.moveCar(game.car.x+Math.sin(carYaw)*carSpeed*dt,
    game.car.z+Math.cos(carYaw)*carSpeed*dt,carSpeed,dt);
  if(game.carBlocked) carSpeed=0;
  if(hits) carSpeed*=Math.pow(.65,hits);
  player.x=game.car.x;player.z=game.car.z;player.y=0;
}
function input() {
  if(ridingVehicleId!==null) {
    const car=game.cars.find(item=>item.id===ridingVehicleId);
    if(!car||car.hp<=0||car.exploded)exitVehicle();
    else {player.x=car.x;player.z=car.z;player.y=0;}
  }
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  const u = Number(up)-Number(down), r = Number(right)-Number(left);
  let ax = player.x + player.aimX * 8, az = player.z + player.aimZ * 8;
  let moveX=(r-u)*Math.SQRT1_2,moveZ=(-r-u)*Math.SQRT1_2;
  if(touchMoveInput) {
    const direction=touchWorldVector(touchMoveInput.x,touchMoveInput.y);
    moveX+=direction.x*Math.min(1,Math.hypot(touchMoveInput.x,touchMoveInput.y));
    moveZ+=direction.z*Math.min(1,Math.hypot(touchMoveInput.x,touchMoveInput.y));
  }
  if(touchAimInput) {
    const direction=touchWorldVector(touchAimInput.x,touchAimInput.y);
    ax=player.x+direction.x*8;az=player.z+direction.z*8;
  } else if (hasPointer) {
    aimPlane.constant = -(player.y + .9);
    aimRay.setFromCamera(pointer, camera);
    if (aimRay.ray.intersectPlane(aimPlane, aimPoint)) { ax = aimPoint.x; az = aimPoint.z; }
    let closest = 22;
    const rect = renderer.domElement.getBoundingClientRect();
    for (const e of game.enemies) {
      const v = new THREE.Vector3(near(e.x,player.x), e.y + 1, near(e.z,player.z)).project(camera);
      const dist = Math.hypot((v.x-pointer.x)*rect.width/2, (v.y-pointer.y)*rect.height/2);
      if (dist < closest) { closest = dist; ax = near(e.x,player.x); az = near(e.z,player.z); }
    }
  }
  const inVehicle=game.driving||ridingVehicleId!==null;
  const muzzle=firing && !inVehicle && [1,6,8,9].includes(selected) && aimBlend>=.9 ? equipment?.getMuzzle()?.position : null;
  game.setInput({ x: inVehicle?0:moveX, z: inVehicle?0:moveZ,
    aimX:ax,aimZ:az,muzzle,firing:firing&&!game.carriedBag&&!inVehicle&&!game.looting&&!game.repairing&&repairBlend<.03&&lootBlend<.03&&(![1,6,8,9].includes(selected)||!!muzzle),item:ITEMS[selected] });
}
function consumeSupply(action) {
  if(mode!=='playing' || !game) return;
  const ok=game.action(action);
  if(ok && ['eat','eatMeat','drink'].includes(action)) {
    consumeKind=action==='drink'?'drink':'eat';
    consumeAnimation={elapsed:0,duration:action==='drink'?1.25:1.05};
    equipment?.setConsumable(consumeKind);
  }
  notice(ok?(action==='eat'?'Đã ăn · +35 no bụng':action==='eatMeat'?'Đã ăn thịt · +45 no bụng':'Đã uống bình nước · +40 nước'):
    action==='drink'?'Không thể uống lúc này':'Không thể ăn lúc này');
}
function createCampfireAhead() {
  if(mode!=='playing'||!game||selected!==7)return false;
  input();firing=false;
  const point={x:OutpostGame.wrap(player.x+player.aimX*1.65),z:OutpostGame.wrap(player.z+player.aimZ*1.65)};
  const ok=game.action('campfire',point);
  notice(ok?'Đã nhóm đốm lửa · Tốn 2 gỗ':'Cần 2 gỗ và vị trí đất trống phía trước');
  return ok;
}
function activateHotbarAction(slot) {
  if(mode!=='playing'||!game)return;
  selectItem(slot);
  if(selected!==slot)return;
  input();firing=false;
  if(slot===1) notice(game.action('reload')?'Đang nạp súng lục':'Không thể nạp · kiểm tra đạn dự trữ');
  else if(slot===6) notice(game.action('shotgunReload')?'Đang nạp shotgun':'Không thể nạp · kiểm tra đạn dự trữ');
  else if(slot===8) notice(game.action('akReload')?'Đang nạp AK':'Không thể nạp · kiểm tra đạn dự trữ');
  else if(slot===9) notice(game.action('sniperReload')?'Đang nạp súng tỉa':'Không thể nạp · kiểm tra đạn dự trữ');
  else if(slot===3) notice(game.action('craftBag')?'Đang làm bao cát':!game.clothBags||!game.sand?'Cần túi vải và cát':'Không thể làm bao lúc này');
  else if(slot===7) createCampfireAhead();
}
$('eat-food').addEventListener('click',()=>consumeSupply('eat'));
$('drink-water').addEventListener('click',()=>consumeSupply('drink'));
$('use-medkit').addEventListener('click',useMedkit);
function cookMeat() {
  if(mode!=='playing' || !game) return;
  const cancel=!!game.cooking;
  notice(game.action('cook')?(cancel?'Đã hủy nướng':'Đang nướng thịt · 4 giây'):
    'Cần thịt sống và đứng gần lửa trại');
}
$('cook-meat').addEventListener('click',cookMeat);
$('eat-meat').addEventListener('click',()=>consumeSupply('eatMeat'));
function setMode(next) {
  mode = next; firing = false; keys.clear();
  if(next!=='playing') {touchMoveInput=null;touchAimInput=null;resetTouchCarInput();}
  document.querySelector('.shell').classList.toggle('in-game',mode==='playing'||mode==='paused'||mode==='dying');
  if(next!=='playing') audio.stopLoops();
  const active = mode === 'playing';
  $('intro').hidden = active || mode==='dying';
  $('intro-text').hidden = mode==='intro';
  $('game-hud').hidden = !active; $('radar').hidden = !active; $('mobile-game-stats').hidden=!active; $('countdown').hidden = !active;
  $('survival-status').hidden=!active;
  $('map-toggle').hidden=!active;
  if(!active) $('vehicle-prompt').hidden=true;
  if(!active) $('car-status').hidden=true;
  if(!active) $('repair-prompt').hidden=true;
  if(!active) $('heal-prompt').hidden=true;
  if(!active) $('loot-prompt').hidden=true;
  if(!active) $('bag-status').hidden=true;
  $('hotbar').hidden=!active;
  $('touch-controls').hidden=!active||ridingVehicleId!==null;
  $('pause').disabled = !active;
  $('room-badge').classList.toggle('paused',mode==='paused');
  refreshRoomSettingsControls();
  if (mode === 'paused') {
    $('intro-title').innerHTML = 'Tạm<br><em>dừng.</em>';
    $('intro-text').textContent = 'Trận đấu đang tạm dừng. Tiếp tục khi bạn sẵn sàng.';
    $('start').textContent = 'Tiếp tục →';
  } else if (mode === 'ended') {
    $('intro-title').innerHTML = 'Kết thúc<br><em>sinh tồn.</em>';
    $('intro-text').textContent = 'Điểm ' + game.score + ' · Đạt đợt ' + game.wave + ' · Hạ ' + player.kills + ' zombie.';
    $('start').textContent = 'Chơi lại →';
  }
}
function beginPlayerDeath() {
  if(playerDeath) return;
  if((game.driving || ridingVehicleId!==null) && vehicle) exitVehicle();
  game.looting=null;game.melee=null;
  aimBlend=0;lootBlend=0;flashLeft=0;
  const yaw=hero.rotation.y;
  const blood=new THREE.Mesh(bloodShapes[0],bloodMaterial);
  blood.position.set(player.x+Math.sin(yaw)*.55,player.y+.018,player.z+Math.cos(yaw)*.55);
  blood.rotation.y=yaw;scene.add(blood);
  playerDeath={age:0,yaw,blood};
  setMode('dying');
}
$('start').addEventListener('click', () => {
  if (!loaded) { location.reload(); return; }
  if (mode === 'paused') { setMode('playing'); return; }
  if (mode === 'ended'&&multiplayerSocket?.readyState===WebSocket.OPEN) {
    multiplayerSocket.send(JSON.stringify({type:'restart'}));return;
  }
  if (mode === 'ended') { restartRound();return; }
  loadDeferredVisuals();
  setMode('playing');
});
$('create-room').addEventListener('click',()=>{
  loadDeferredVisuals();
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let code='';
  for(let i=0;i<4;i++)code+=chars[Math.floor(Math.random()*chars.length)];
  $('room-code').value=code;connectRoom(code);
});
$('join-room').addEventListener('click',()=>{
  loadDeferredVisuals();
  const code=$('room-code').value.trim().toUpperCase();
  if(!/^[A-Z0-9]{4,6}$/.test(code)){$('online-status').textContent='Nhập mã phòng gồm 4–6 chữ hoặc số.';return;}
  connectRoom(code);
});
$('copy-room').addEventListener('click',async()=>{
  try {await navigator.clipboard.writeText(roomCode);$('copy-room').textContent='Đã chép';setTimeout(()=>$('copy-room').textContent='Sao chép mã',1400);}
  catch {$('copy-room').textContent=roomCode;}
});
$('pvp-toggle').addEventListener('click',()=>{
  if(!multiplayerSocket || multiplayerId!==roomHostId || mode!=='paused')return;
  multiplayerSocket.send(JSON.stringify({type:'room-settings',pvp:!pvpEnabled}));
});
function handleRoomSettingsClick() {
  if(mode==='playing'){setMode('paused');return;}
  if(mode!=='paused')return;
  openRoomSettings();
}
$('room-settings').addEventListener('click',handleRoomSettingsClick);
$('mobile-room-settings').addEventListener('click',handleRoomSettingsClick);
function openRoomSettings() {
  if(!multiplayerSocket||mode!=='paused')return;
  $('settings-room-code').textContent=roomCode;
  $('room-settings-dialog').showModal();
}
function sendPvpSetting() {
  if(!multiplayerSocket || multiplayerId!==roomHostId || mode!=='paused') return;
  multiplayerSocket.send(JSON.stringify({type:'room-settings',pvp:!pvpEnabled}));
}
$('settings-pvp-toggle').addEventListener('click',sendPvpSetting);
$('close-room-settings').addEventListener('click',()=>$('room-settings-dialog').close());
$('pause').addEventListener('click', () => { if (mode === 'playing') setMode('paused'); });
$('vehicle-prompt').addEventListener('click',()=>toggleVehicle());
$('loot-label').addEventListener('click',()=>{
  if(mode!=='playing'||!game)return;
  if(game.cooking) {game.action('cook');notice('Đã hủy nướng thịt');return;}
  if(!game.looting&&!game.lootTarget()) {notice('Hãy đến gần đồ để nhặt');return;}
  firing=false;
  if(!game.action('loot')) notice('Không thể nhặt lúc này');
});
function toggleTownMap() {
  const dialog=$('town-map');
  if(dialog.open) {dialog.close();return;}
  if(mode!=='playing' || !game) return;
  firing=false;keys.clear();audio.stopLoops();
  renderTownMap($('overview-map'),true);
  dialog.showModal();
}
$('map-toggle').addEventListener('click',toggleTownMap);
$('close-map').addEventListener('click',toggleTownMap);
window.addEventListener('keydown', e => {
  if ($('guide').open) return;
  if($('town-map').open) {
    if(e.code==='KeyM' && !e.repeat) {e.preventDefault();toggleTownMap();}
    return;
  }
  if(e.code==='KeyM' && mode==='playing' && !e.repeat) {e.preventDefault();toggleTownMap();return;}
  if (e.code === 'Escape' && !e.repeat && (mode === 'playing' || mode === 'paused')) {
    setMode(mode === 'playing' ? 'paused' : 'playing'); return;
  }
  if (mode !== 'playing') return;
  if(ridingVehicleId!==null)return;
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (!e.repeat) {
    if (/^Digit[1-9]$/.test(e.code)) selectItem(Number(e.code.slice(-1))-1);
    if (e.code==='Digit0') selectItem(9);
    if (e.code === 'KeyR' && selected===1 && game.action('reload')) notice('Đang nạp năng lượng');
    if(e.code==='KeyR' && selected===5) notice(game.action('sawReload')?'Đang châm nhiên liệu':'Không thể châm nhiên liệu');
    if(e.code==='KeyR' && selected===6) notice(game.action('shotgunReload')?'Đang nạp shotgun':'Không thể nạp shotgun');
    if(e.code==='KeyR' && selected===8) notice(game.action('akReload')?'Đang nạp AK':'Không thể nạp AK');
    if(e.code==='KeyR' && selected===9) notice(game.action('sniperReload')?'Đang nạp súng tỉa':'Không thể nạp súng tỉa');
    if(e.code==='KeyR' && selected===3) {
      input();firing=false;
      notice(game.action('craftBag')?'Đang làm bao cát':!game.clothBags || !game.sand ? 'Cần túi vải và cát' : 'Không thể làm bao lúc này');
    }
    if(e.code==='KeyR' && selected===7) createCampfireAhead();
    if (e.code === 'KeyH') useMedkit();
    if(e.code==='KeyZ') consumeSupply('eat');
    if(e.code==='KeyX') consumeSupply('drink');
    if(e.code==='KeyC') cookMeat();
    if(e.code==='KeyV') consumeSupply('eatMeat');
    if(e.code==='KeyQ') {
      firing=false;
      if(!game.action('loot')) notice('Hãy đến gần tủ hàng hoặc xác chưa được lục');
    }
    if(e.code==='KeyE' || e.code==='KeyF') {
      const fuel=e.code==='KeyE';
      if(!fuel && game.cancelRepair()) {notice('Đã hủy sửa xe');return;}
      const ok=game.serviceCar(fuel?'fuel':'repair');
      notice(ok?(fuel?'Đã tiếp nhiên liệu':'Đang sửa xe · F để hủy'):(fuel?'Không thể tiếp nhiên liệu':'Không thể sửa xe'));
    }
    if (e.code === 'Space' && !game.driving) { input(); game.action('dash'); }
  }
});
function useMedkit() {
  if(mode!=='playing') return;
  const cancelling=!!game.healing,ok=game.action('heal');
  notice(ok?(cancelling?'Đã hủy băng bó':'Đang băng bó · đứng yên 3,2 giây'):
    player.medkits<=0?'Hết túi cứu thương':'Không thể băng bó lúc này');
}
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); firing = false; if (mode === 'playing') setMode('paused'); });
$('help').addEventListener('click', () => {
  if (mode === 'playing') setMode('paused');
  $('guide').showModal();
});
$('close-guide').addEventListener('click', () => $('guide').close());

function renderTownMap(canvas,overview) {
  if(!game || !player) return;
  drawTownMap(canvas.getContext('2d'),{
    width:canvas.width,height:canvas.height,
    center:overview?{x:0,z:0}:player,scale:overview?(canvas.width-16)/240:canvas.width/76,
    shapes:[...(houses?.mapShapes||[]),...(storeBuilding?.mapShapes||[]),...(townProps?.mapShapes||[]),...(banditBases?.mapShapes||[])],
    roads:TOWN_ROADS,cars:game.cars,enemies:game.enemies,
    player:{id:multiplayerId,x:player.x,z:player.z,aimYaw:game.driving?game.car.yaw:
      Math.hypot(walkX,walkZ)>.1?Math.atan2(walkX,walkZ):(hero?.rotation.y??Math.atan2(player.aimX,player.aimZ))},
    players:[...remotePlayers.values()].map(remote=>({id:remote.id,x:remote.targetX??remote.x,z:remote.targetZ??remote.z,
      yaw:remote.moving&&Math.hypot(remote.moveX||0,remote.moveZ||0)>.1?Math.atan2(remote.moveX,remote.moveZ):remote.targetYaw??remote.yaw,
      dead:remote.dead})),
    delta:OutpostGame.delta,overview
  });
}
function updateHud() {
  const owned={axe:game.hasAxe,shovel:game.hasShovel,ak:game.hasAk,sniper:game.hasSniper};
  document.querySelectorAll('[data-slot]').forEach((button,i)=>{
    const tool=ITEMS[i],max=OutpostGame.TOOL_DURABILITY[tool];
    if(!max) return;
    const available=owned[tool]??true,percent=Math.round(100*game.toolDurability[tool]/max);
    button.style.setProperty('--condition',percent+'%');
    button.classList.toggle('has-condition',available);
    button.classList.toggle('locked',!available || percent<=0);
    button.setAttribute('aria-disabled',String(!available || percent<=0));
    const label=button.querySelector('span:not(.slot-count)').textContent;
    button.title=available?label+' · Độ bền '+percent+'%':label+' · Chưa có';
  });
  $('craft-materials').textContent='Túi vải '+game.clothBags+' / 12 · Cát '+game.sand+' / 12';
  $('craft-status').hidden=false;
  const activity=game.digging || game.crafting;
  $('craft-progress').hidden=!activity;
  if(activity) {
    $('craft-action').textContent=game.digging?'Đang đào cát':'Đang làm bao cát';
    $('craft-bar').style.width=100*activity.elapsed/activity.duration+'%';
  } else $('craft-action').textContent=game.carriedBag?'Đang vác vật':selected===3?'Chuột phải · Đào / R · Làm bao':game.hasShovel?'Chọn xẻng để đào':'Tìm xẻng trong xác zombie';
  const bag=game.nearestBag(player);
  $('bag-status').hidden=!game.carriedBag && !bag;
  $('bag-status').textContent=game.carriedBag?'Chuột trái · Đặt '+(game.carriedBag.streetProp?'vật':'bao cát'):bag?'Chuột phải · Vác '+(bag.streetProp?'vật ven đường':'bao cát')+' · '+Math.ceil(bag.hp/bag.maxHp*100)+'%':'';
  const clock=OutpostGame.worldClock(game.elapsed);
  $('day-status').textContent=(clock.night?'Ban đêm':'Ban ngày')+' · '+
    (clock.night?'Bình minh sau ':'Trời tối sau ')+Math.ceil(clock.remaining)+'s';
  $('day-status').classList.toggle('night',clock.night);
  const door=game.nearestDoor(player,2);
  $('door-status').hidden=!door || game.driving;
  if(door) $('door-status').textContent='Chuột phải · '+(door.open?'Đóng cửa':'Mở cửa')+' · '+Math.ceil(door.hp)+'%';
  $('hotbar').hidden=mode!=='playing'||game.driving||ridingVehicleId!==null;
  const ridingCar=ridingVehicleId===null?null:game.cars.find(car=>car.id===ridingVehicleId);
  const nearCar=game.nearestCar(player),statusCar=game.driving?game.car:ridingCar||nearCar||game.car;
  $('vehicle-prompt').hidden=!game.driving&&ridingVehicleId===null&&!nearCar;
  $('vehicle-prompt').textContent=ridingVehicleId!==null
    ? (matchMedia('(pointer:coarse)').matches?'Xuống xe':'Chuột phải · Xuống xe · Ghế phụ')
    : game.driving
    ? (matchMedia('(pointer:coarse)').matches?'Xuống xe':'Chuột phải · Xuống xe   |   '+Math.round(Math.abs(carSpeed)*3.6)+' km/h')
    : (matchMedia('(pointer:coarse)').matches?'Vào xe':'Chuột phải · Vào xe');
  $('car-status').hidden=!game.driving&&ridingVehicleId===null&&!nearCar;
  $('repair-prompt').hidden=!game.repairing;
  $('repair-bar').style.width=(game.repairing?100*game.repairing.elapsed/game.repairing.duration:0)+'%';
  $('heal-prompt').hidden=!game.healing;
  if(game.healing) {
    const progress=THREE.MathUtils.clamp(game.healing.elapsed/game.healing.duration,0,1);
    $('heal-prompt').querySelector('strong').textContent='Đang băng bó · '+Math.max(0,game.healing.duration-game.healing.elapsed).toFixed(1)+'s';
    $('heal-bar').style.width=(progress*100)+'%';
  }
  const loot=game.looting,lootTarget=game.lootTarget();
  $('loot-prompt').hidden=!loot&&!game.cooking&&!lootTarget&&selected!==7;
  const touchLoot=matchMedia('(pointer:coarse)').matches;
  $('loot-label').textContent=game.cooking?(touchLoot?'Chạm · Hủy nướng':'Đang nướng · C để hủy'):
    loot?(touchLoot?'Chạm · Dừng lục':'Đang lục · Q để hủy'):
    lootTarget?.carcass?(touchLoot?'Chạm · Lấy thịt hươu':'Q · Lấy thịt hươu'):
    lootTarget?.container?(touchLoot?'Chạm · Lục tủ hàng':'Q · Lục tủ hàng'):
    lootTarget?.lootId?(touchLoot?'Chạm · Lục túi cướp':'Q · Lục túi cướp'):
    lootTarget?(touchLoot?'Chạm · Lục túi zombie':'Q · Lục túi zombie'):`Rìu · Gỗ ${game.wood} · Trái chặt / Phải đốt lửa`;
  $('loot-label').disabled=!game.cooking&&!loot&&!lootTarget;
  const lootActivity=game.cooking||loot;
  $('loot-progress').hidden=!lootActivity;
  $('loot-bar').style.width=(lootActivity?100*lootActivity.elapsed/lootActivity.duration:0)+'%';
  $('car-hp').textContent=Math.ceil(statusCar.hp)+'%';
  $('car-fuel').textContent=Math.ceil(statusCar.fuel)+'%';
  $('car-hp-bar').style.width=statusCar.hp+'%';
  $('car-fuel-bar').style.width=statusCar.fuel+'%';
  $('car-supplies').textContent='E · Xăng ('+game.car.fuelCans+')  /  F · Sửa ('+game.car.repairKits+')';
  $('wave').textContent=String(game.wave).padStart(2,'0');
  $('survived').textContent=Math.floor(game.elapsed/60)+':'+String(Math.floor(game.elapsed%60)).padStart(2,'0');
  $('score').textContent=String(game.score).padStart(5,'0');
  const health=THREE.MathUtils.clamp(player.hp,0,100);
  $('hp-bar').style.width=health+'%';
  $('health-meter').setAttribute('aria-valuenow',String(Math.round(health)));
  for(const [value,bar,meter] of [[player.stamina,'stamina-bar','stamina-meter'],[player.hunger,'hunger-bar','hunger-meter'],[player.hydration,'water-bar','water-meter']]) {
    $(bar).style.width=value+'%';$(meter).setAttribute('aria-valuenow',String(Math.round(value)));
  }
  $('food-count').textContent=player.rations;$('water-count').textContent=player.waterBottles;
  $('eat-food').disabled=player.rations<=0 || player.hunger>=100;
  $('drink-water').disabled=player.waterBottles<=0 || player.hydration>=100;
  $('meat-status').hidden=!player.rawMeat && !player.cookedMeat && !game.nearCampfire();
  $('meat-count').textContent='THỊT SỐNG '+player.rawMeat+' · CHÍN '+player.cookedMeat;
  $('cook-meat').disabled=!game.cooking && (!player.rawMeat || !game.nearCampfire() || player.cookedMeat>=8);
  $('eat-meat').disabled=!player.cookedMeat || player.hunger>=100;
  $('ammo').textContent=game.reload>0?'Đang nạp':player.ammo+' / '+player.reserveAmmo;
  $('gun-slot-count').textContent=game.reload>0?'Đang nạp':player.ammo+' / '+player.reserveAmmo;
  $('saw-status').hidden=selected!==5;
  $('saw-fuel').textContent=game.sawReload>0?'Đang châm':game.sawFuel.toFixed(1)+' / '+OutpostGame.SAW_TANK+' s';
  $('saw-fuel-bar').style.width=100*game.sawFuel/OutpostGame.SAW_TANK+'%';
  $('saw-cans').textContent='Can dự trữ '+game.sawCans+' / '+OutpostGame.SAW_CAN_LIMIT;
  $('shotgun-status').hidden=selected!==6;
  $('shotgun-ammo').textContent=game.shotgunReload>0?'Đang nạp':game.shotgunAmmo+' / '+game.shotgunReserve;
  $('shotgun-slot-count').textContent=game.shotgunReload>0?'Đang nạp':game.shotgunAmmo+' / '+game.shotgunReserve;
  $('ak-slot-count').textContent=game.akReload>0?'Đang nạp':game.akAmmo+' / '+game.akReserve;
  $('sniper-slot-count').textContent=game.sniperReload>0?'Đang nạp':game.sniperAmmo+' / '+game.sniperReserve;
  const skyChange=Math.ceil(clock.remaining);
  $('mobile-survived').textContent=Math.floor(skyChange/60)+':'+String(Math.floor(skyChange%60)).padStart(2,'0');
  $('medkits').textContent=player.medkits;
  $('medkit-button-count').textContent=player.medkits;
  $('use-medkit').disabled=player.medkits<=0&&!game.healing;
  $('shovel-slot-count').textContent='Cát '+game.sand;
  $('shovel-slot-count').title='Cát '+game.sand+' / 12 · Túi vải '+game.clothBags+' / 12';
  $('countdown').textContent=!clock.night && !game.enemies.length ? 'Chờ trời tối' : game.phase==='waiting'
    ? 'Đợt '+(game.wave+1)+' sau '+Math.ceil(game.timer)+'s'
    : 'Đợt '+game.wave+' · '+(game.enemies.length+game.remaining)+' zombie';
}
function step(dt) {
  input();
  drive(dt);
  const previousHp=player.hp;
  game.tick(dt);
  if(multiplayerSocket && multiplayerSocket.readyState===WebSocket.OPEN) {
    networkProjectileQueue.push(...game.projectileEvents);
    if(multiplayerId!==roomHostId) {
      networkEnemyHitQueue.push(...game.enemyDamageEvents);
      networkNpcDamageQueue.push(...game.npcDamageEvents);
    }
    if(multiplayerId===roomHostId)networkPlayerHitQueue.push(...game.playerDamageEvents);
    if(pvpEnabled)networkMeleeQueue.push(...game.playerMeleeEvents);
  }
  updateAudio(dt);
  if(game.healComplete!==lastHealComplete){lastHealComplete=game.healComplete;notice('Băng bó xong · +45 sức khỏe');}
  if(game.healInterrupted!==lastHealInterrupted){lastHealInterrupted=game.healInterrupted;notice('Băng bó bị gián đoạn');}
  if(game.repairComplete!==lastRepair) {lastRepair=game.repairComplete;notice('Đã sửa xe · +35 độ bền');}
  if(game.lootResult && game.lootResult.id!==lastLoot) {
    lastLoot=game.lootResult.id;
    const labels={ammo:'Đạn dự trữ',akAmmo:'Đạn AK',sniperAmmo:'Đạn súng tỉa',shotgunAmmo:'Đạn shotgun',medkit:'Túi cứu thương',fuel:'Can xăng xe',repair:'Bộ sửa xe',sawFuel:'Can nhiên liệu cưa',shovel:'Xẻng',clothBag:'Túi vải',axe:'Rìu',food:'Lương thực',water:'Bình nước',rawMeat:'Thịt hươu sống',weaponPickup:'Súng '+(game.lootResult.tool==='ak'?'AK':'tỉa'),weapon:'Sửa lại '+({gun:'súng',pickaxe:'cuốc chim',light:'đuốc',chainsaw:'cưa máy',shotgun:'shotgun'}[game.lootResult.tool]||'vũ khí')};
    const result=game.lootResult;
    notice(result.kind==='empty'?'Không tìm thấy đồ dùng được':'Nhặt được · '+labels[result.kind]+' ×'+result.amount);
  }
  if(game.driving && game.car.hp<=0) {exitVehicle();notice('Xe đã hỏng · Nhấn F để sửa');}
  if(player.hp<previousHp) {damageFlash=1;playerHitReact=.28;}
  if(game.phase==='ended') beginPlayerDeath();
}
let audioGame=null,audioState=null,zombieSoundWait=0;
function updateAudio(dt) {
  const state={shot:game.lastShot,melee:game.melee,reload:game.reload,shotgunReload:game.shotgunReload,
    sawReload:game.sawReload,loot:game.looting,lootResult:game.lootResult,repair:game.repairing,
    explosion:game.carExplosion,driving:game.driving,hp:player.hp,
    carCollision:game.carCollision?.id||0,
    raiderHealth:game.raiders.reduce((total,raider)=>total+(raider.hp||0),0),
    raiderSpeech:game.raiderSpeech.at(-1)?.until||0,deerHealth:game.deer.map(deer=>deer.hp).join(',')};
  if(audioGame!==game) {audioGame=game;audioState=null;zombieSoundWait=2;}
  const prev=audioState;
  if(prev) {
    if(state.shot!==prev.shot) audio.play(game.lastShot===game.lastShotgun?'shotgun':'gun');
    if(state.melee && state.melee!==prev.melee) audio.play('melee');
    if((state.reload>0 && !prev.reload)||(state.sawReload>0 && !prev.sawReload)) audio.play('reload');
    if(state.shotgunReload>0 && !prev.shotgunReload) audio.play('shotgunReload');
    if(state.lootResult && state.lootResult!==prev.lootResult) audio.play('loot');
    if(state.repair && !prev.repair) audio.play('repair');
    if(state.explosion && state.explosion!==prev.explosion) audio.play('explosion');
    if(state.carCollision!==prev.carCollision) audio.play('carCollision',.85,.38);
    if(state.driving!==prev.driving) {
      if(state.driving) audio.play('vehicleStart',.8,.15,0,2.8);
      else audio.play('vehicleStop',.85,.15,2.2,3.0);
    }
    if(state.hp<prev.hp) audio.play('hurt',.8,.3);
    if(state.raiderHealth<prev.raiderHealth) audio.play('hurt',.65,.18);
    if(state.raiderSpeech!==prev.raiderSpeech) audio.play('raiderShout',.85,.7);
    if(state.deerHealth!==prev.deerHealth) audio.play('animalHurt',.75,.5);
  }
  audioState=state;
  audio.loop('chainsaw',game.sawRunning,.65);
  audio.loop('steps',!game.driving && !game.looting && !game.repairing && Math.hypot(game.input.x,game.input.z)>.1,.4);
  audio.loop('vehicle',game.driving,.35+Math.min(1,Math.abs(carSpeed)/14)*.4);
  audio.loop('ambience',true,.22);
  zombieSoundWait-=dt;
  if(zombieSoundWait<=0) {
    const nearest=game.enemies.reduce((d,e)=>Math.min(d,Math.hypot(OutpostGame.delta(e.x,player.x),OutpostGame.delta(e.z,player.z))),Infinity);
    if(nearest<16) audio.play('zombie',Math.max(.12,1-nearest/18)*.7,2);
    zombieSoundWait=3+Math.random()*4;
  }
}
let hudTime=Infinity,mapTime=Infinity,worldVisualTime=Infinity,daylightTime=Infinity;
function frame(time) {
  const frameSeconds=last?(time-last)/1000:0;
  const dt=Math.min(.05,frameSeconds||0);last=time;
  renderQuality.update(frameSeconds,mode==='playing');
  hudTime+=dt;mapTime+=dt;worldVisualTime+=dt;daylightTime+=dt;
  if(daylightTime>=.1) {updateDaylight(game?.elapsed||0);daylightTime=0;}
  damageFlash=Math.max(0,damageFlash-dt*2.2);
  playerHitReact=Math.max(0,playerHitReact-dt);
  $('damage-overlay').style.opacity=String(damageFlash);
  if(playerDeath && (mode==='dying' || mode==='ended')) {
    playerDeath.age+=dt;
    if(mode==='dying' && playerDeath.age>=.9) setMode('ended');
  }
  if (loaded && game) {
    if (mode === 'playing' && !$('town-map').open) {
      const steps = Math.max(1, Math.ceil(dt / (1/60)));
      for (let i=0;i<steps && mode==='playing';i++) step(dt/steps);
      if(hudTime>=.1) {updateHud();hudTime=0;}
      if(mapTime>=.2) {renderTownMap($('radar'),false);mapTime=0;}
    }
    syncModels(mode === 'paused' || playerDeath || $('town-map').open ? 0 : dt);
    syncRoomState(dt);
    for(const car of game.cars) {
      const visual=vehicleVisuals[car.id],shade=THREE.MathUtils.clamp((55-car.hp)/55,0,1);
      if(shade!==visual.shade) {
        for(const paint of visual.paint) paint.material.color.copy(paint.base).lerp(charColor,shade*.8);
        visual.shade=shade;
      }
      vehicleEffects[car.id].update(['playing','dying','ended'].includes(mode)?dt:0,car,visual.object.position,car.explosion);
    }
  }
  const target = player
    ? new THREE.Vector3(player.x, player.y+1, player.z)
    : new THREE.Vector3(0,1,0);
  if(player) {
    cameraFocus.x+=(target.x-cameraFocus.x)-OutpostGame.delta(target.x,cameraFocus.x);
    cameraFocus.z+=(target.z-cameraFocus.z)-OutpostGame.delta(target.z,cameraFocus.z);
  }
  cameraFocus.lerp(target, Math.min(1, dt*6));
  const offset=game?.driving||ridingVehicleId!==null ? new THREE.Vector3(11,16,11) : cameraOffset;
  camera.position.copy(cameraFocus).add(offset);
  camera.lookAt(cameraFocus);
  if(worldVisualTime>=1/15) {
    const visualDt=Math.min(.1,worldVisualTime);worldVisualTime=0;
    if(player) houses?.update(player,OutpostGame.delta,visualDt,camera.position);
    if(player) storeBuilding?.update(player,OutpostGame.delta,visualDt,camera.position);
    if(player) townProps?.update(player,OutpostGame.delta,game);
    if(game) resources?.update(game,OutpostGame.delta);
    if(game) banditBases?.update(game.elapsed);
  }
  sun.position.set(cameraFocus.x-18,34,cameraFocus.z+12);
  sun.target.position.set(cameraFocus.x,0,cameraFocus.z);
  updateCarSparks();
  renderer.render(scene,camera);
  requestAnimationFrame(frame);
}
function selectItem(index,skip=0) {
  let slot=((index%ITEMS.length)+ITEMS.length)%ITEMS.length;
  const locked=i=>game && ((i===3 && !game.hasShovel) || (i===7 && !game.hasAxe) || (i===8 && !game.hasAk) || (i===9 && !game.hasSniper) ||
    (game.toolDurability[ITEMS[i]]!==undefined && game.toolDurability[ITEMS[i]]<=0));
  if(locked(slot)) {
    if(skip) {do {slot=(slot+skip+ITEMS.length)%ITEMS.length;} while(locked(slot));}
    else {notice(slot===3&&!game.hasShovel?'Hãy tìm xẻng khi lục xác zombie':slot===7&&!game.hasAxe?'Hãy tìm rìu trong tủ cửa hàng':slot===8&&!game.hasAk?'Hãy loot để tìm AK':slot===9&&!game.hasSniper?'Hãy loot để tìm súng tỉa':'Vật phẩm đã hỏng');return;}
  }
  selected=slot;
  if(mode==='playing') audio.play('select',.5);
  if(equipment) equipment.select(ITEMS[selected]);
  for(const button of document.querySelectorAll('[data-slot]')) {
    const active=Number(button.dataset.slot)===selected;
    button.classList.toggle('selected',active);
    button.setAttribute('aria-pressed',String(active));
  }
}
let lastHotbarTap={slot:-1,time:0};
document.querySelectorAll('[data-slot]').forEach(button=>button.addEventListener('click',()=>{
  const slot=Number(button.dataset.slot),now=performance.now();
  selectItem(slot);
  if(slot===lastHotbarTap.slot && now-lastHotbarTap.time<450) {
    lastHotbarTap={slot:-1,time:0};activateHotbarAction(slot);
  } else lastHotbarTap={slot,time:now};
}));
window.addEventListener('wheel',e=>{
  if(mode!=='playing'||game.driving||!e.deltaY) return;
  e.preventDefault();selectItem(selected+Math.sign(e.deltaY),Math.sign(e.deltaY));
},{passive:false});
requestAnimationFrame(frame);
load();
