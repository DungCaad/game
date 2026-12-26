import {copyFile, mkdir, readdir, rm, writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const output=path.join(root,'dist');
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});

async function copy(relative,target=relative) {
  const destination=path.join(output,target);
  await mkdir(path.dirname(destination),{recursive:true});
  await copyFile(path.join(root,relative),destination);
}

for(const file of [
  'index.html','style.css','icon.svg','manifest.webmanifest','game3d.js','simulation.js','navigation.js','wildlife.js',
  'avatar-pose.mjs','chainsaw.mjs','deer-visuals.mjs','directional-steps.mjs','equipment.mjs','flame-asset.mjs',
  'game-audio.mjs','ground-texture.mjs','houses.mjs','raider-camps.mjs','roads.mjs',
  'muzzle-flash.mjs','render-quality.mjs','rob-visuals.mjs','sandbags.mjs','survivor-model.mjs','survival-resources.mjs',
  'town-map.mjs','town.mjs','vehicle-effects.mjs','zombie-rig.mjs'
]) await copy(file);

for(const file of [
  'main/main.glb','zombie/zombie_1.glb','zombie/zombie_2.glb',
  'car/old_rusty_car.glb','car/explosion.glb',
  'weapons/weapons.glb','weapons/simple_old_shotgun.glb','weapons/flame.glb','weapons/ak-47.glb','weapons/sniper.glb',
  'map/home_1.glb','map/sandbag.glb','map/store_shop.glb','map/fence.glb',
  'map/electrical__box.glb','map/security_room__parking.glb',
  'map/source_engine_street_objects.glb','map/tree.glb','map/camp_fire.glb',
  'map/tent.glb','map/chest.glb','map/lighthouse.glb','map/barrier.glb',
  'npc/deer.glb','rob/rob.glb'
]) await copy(file);

const optimizeResult=spawnSync('python',['scripts/optimize-glb-textures.py',output],{stdio:'inherit'});
if(optimizeResult.error) throw optimizeResult.error;
if(optimizeResult.status!==0) throw new Error('GLB texture optimization failed');

for(const entry of await readdir(path.join(root,'assets/hotbar'),{withFileTypes:true}))
  if(entry.isFile() && /\.(png|svg)$/i.test(entry.name)) await copy(`assets/hotbar/${entry.name}`);

const audioDir=path.join(root,'audio');
const audioNames=(await readdir(audioDir)).filter(name=>/\.(mp3|ogg|wav)$/i.test(name));
for(const name of audioNames) await copy(`audio/${name}`);
const aliases={
  gun:['shot','gun'],shotgun:['shotgun','shot'],reload:['piston_reload','reload'],
  shotgunReload:['shotgun_reload'],melee:['melee'],chainsaw:['chainsaw'],steps:['steps'],
  zombie:['zombie'],hurt:['hurt'],animalHurt:['animal_hurt'],loot:['loot'],repair:['repair'],
  vehicle:['vehicle'],vehicleStart:['vehicle_start'],vehicleStop:['vehicle_stop'],
  raiderShout:['rob'],carCollision:['car-crash'],explosion:['explosion'],
  select:['select'],ambience:['ambience']
};
const manifest={};
for(const [name,bases] of Object.entries(aliases)) {
  const file=audioNames.find(candidate=>bases.includes(path.parse(candidate).name));
  if(file) manifest[name]=`./${file}`;
}
await writeFile(path.join(output,'audio/manifest.json'),JSON.stringify(manifest,null,2)+'\n');

for(const [source,target] of [
  ['node_modules/three/build/three.module.js','vendor/three.module.js'],
  ['node_modules/three/examples/jsm/loaders/GLTFLoader.js','vendor/addons/loaders/GLTFLoader.js'],
  ['node_modules/three/examples/jsm/utils/BufferGeometryUtils.js','vendor/addons/utils/BufferGeometryUtils.js'],
  ['node_modules/three/examples/jsm/utils/SkeletonUtils.js','vendor/addons/utils/SkeletonUtils.js']
]) await copy(source,target);

console.log(`GitHub Pages bundle ready: ${output}`);
