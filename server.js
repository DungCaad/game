const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/icon.svg', ['icon.svg', 'image/svg+xml']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/game3d.js', ['game3d.js', 'text/javascript; charset=utf-8']],
  ['/survivor-model.mjs', ['survivor-model.mjs', 'text/javascript; charset=utf-8']],
  ['/directional-steps.mjs', ['directional-steps.mjs', 'text/javascript; charset=utf-8']],
  ['/sandbags.mjs', ['sandbags.mjs', 'text/javascript; charset=utf-8']],
  ['/equipment.mjs', ['equipment.mjs', 'text/javascript; charset=utf-8']],
  ['/zombie-rig.mjs', ['zombie-rig.mjs', 'text/javascript; charset=utf-8']],
  ['/ground-texture.mjs', ['ground-texture.mjs', 'text/javascript; charset=utf-8']],
  ['/vehicle-effects.mjs', ['vehicle-effects.mjs', 'text/javascript; charset=utf-8']],
  ['/houses.mjs', ['houses.mjs', 'text/javascript; charset=utf-8']],
  ['/town.mjs', ['town.mjs', 'text/javascript; charset=utf-8']],
  ['/town-map.mjs', ['town-map.mjs', 'text/javascript; charset=utf-8']],
  ['/roads.mjs', ['roads.mjs', 'text/javascript; charset=utf-8']],
  ['/deer-visuals.mjs', ['deer-visuals.mjs', 'text/javascript; charset=utf-8']],
  ['/rob-visuals.mjs', ['rob-visuals.mjs', 'text/javascript; charset=utf-8']],
  ['/raider-camps.mjs', ['raider-camps.mjs', 'text/javascript; charset=utf-8']],
  ['/flame-asset.mjs', ['flame-asset.mjs', 'text/javascript; charset=utf-8']],
  ['/wildlife.js', ['wildlife.js', 'text/javascript; charset=utf-8']],
  ['/assets/hotbar/torch.svg', ['assets/hotbar/torch.svg', 'image/svg+xml']],
  ['/survival-resources.mjs', ['survival-resources.mjs', 'text/javascript; charset=utf-8']],
  ['/chainsaw.mjs', ['chainsaw.mjs', 'text/javascript; charset=utf-8']],
  ['/game-audio.mjs', ['game-audio.mjs', 'text/javascript; charset=utf-8']],
  ['/simulation.js', ['simulation.js', 'text/javascript; charset=utf-8']],
  ['/navigation.js', ['navigation.js', 'text/javascript; charset=utf-8']],
  ['/vendor/three.module.js', ['node_modules/three/build/three.module.js', 'text/javascript']],
  ['/vendor/addons/loaders/GLTFLoader.js', ['node_modules/three/examples/jsm/loaders/GLTFLoader.js', 'text/javascript']],
  ['/vendor/addons/utils/BufferGeometryUtils.js', ['node_modules/three/examples/jsm/utils/BufferGeometryUtils.js', 'text/javascript']],
  ['/vendor/addons/utils/SkeletonUtils.js', ['node_modules/three/examples/jsm/utils/SkeletonUtils.js', 'text/javascript']]
]);
for(let i=1;i<=11;i++) {
  const file='rob/individual/character-'+String(i).padStart(2,'0')+'.glb';
  files.set('/'+file,[file,'model/gltf-binary']);
}
files.set('/rob/robs.glb',['rob/robs.glb','model/gltf-binary']);
files.set('/rob/rob.glb',['rob/rob.glb','model/gltf-binary']);
const soundFiles={
  gun:['shot','gun'],shotgun:['shotgun','shot'],reload:['piston_reload','reload'],shotgunReload:['shotgun_reload'],
  melee:['melee'],chainsaw:['chainsaw'],steps:['steps'],zombie:['zombie'],hurt:['hurt'],animalHurt:['animal_hurt'],
  loot:['loot'],repair:['repair'],vehicle:['vehicle'],vehicleStart:['vehicle_start'],vehicleStop:['vehicle_stop'],
  raiderShout:['rob'],carCollision:['car-crash'],explosion:['explosion'],select:['select'],ambience:['ambience']
};
for(const name of ['hands','gun','pickaxe','shovel','light','chainsaw','shotgun','axe']) {
  const file='assets/hotbar/'+name+'.png';
  files.set('/'+file,[file,'image/png']);
}
for(const name of ['ak','sniper']) files.set('/assets/hotbar/'+name+'.svg',['assets/hotbar/'+name+'.svg','image/svg+xml']);
const soundTypes={'.ogg':'audio/ogg','.mp3':'audio/mpeg','.wav':'audio/wav'};
function refreshSoundManifest() {
  const manifest={};
  for(const [name,bases] of Object.entries(soundFiles)) {
    for(const base of bases) {
      let found=false;
      for(const [ext,type] of Object.entries(soundTypes)) {
        const file='audio/'+base+ext;
        if(fs.existsSync(path.join(root,file))) {files.set('/'+file,[file,type]);manifest[name]='/'+file;found=true;break;}
      }
      if(found) break;
    }
  }
  return manifest;
}
for (const file of ['main/main.glb', 'zombie/zombie_1.glb', 'zombie/zombie_2.glb', 'car/old_rusty_car.glb', 'car/explosion.glb', 'weapons/weapons.glb','map/home_1.glb','map/sandbag.glb','weapons/simple_old_shotgun.glb',
  'map/store_shop.glb','map/fence.glb','map/electrical__box.glb','map/security_room__parking.glb','map/source_engine_street_objects.glb',
  'map/tree.glb','map/camp_fire.glb','map/tent.glb','map/chest.glb','map/lighthouse.glb','map/barrier.glb',
  'npc/deer.glb','weapons/flame.glb','weapons/ak-47.glb','weapons/sniper.glb']) {
  files.set('/' + file, [file, 'model/gltf-binary']);
}
const server = http.createServer((req, res) => {
  if(req.method==='GET' && new URL(req.url,'http://localhost').pathname==='/audio/manifest.json') {
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-cache'});res.end(JSON.stringify(refreshSoundManifest()));return;
  }
  const entry = files.get(new URL(req.url, 'http://localhost').pathname);
  if (req.method !== 'GET' || !entry) { res.writeHead(404); res.end('Not found'); return; }
  const file = path.join(root, entry[0]);
  const stream = fs.createReadStream(file);
  stream.on('open', () => {
    res.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': entry[1] === 'model/gltf-binary' ? 'public, max-age=3600' : 'no-cache' });
    stream.pipe(res);
  });
  stream.on('error', () => { if (!res.headersSent) res.writeHead(404); res.end('File not found'); });
});
const port = Number(process.env.PORT) || 3000;
const ports = process.env.PORT ? [port] : [port, 4317, 0];
let attempt = 0;
function listen() { server.listen(ports[attempt], process.env.HOST || '127.0.0.1'); }
server.on('listening', () => console.log('Outpost 09: http://localhost:' + server.address().port));
server.on('error', error => {
  if (['EACCES', 'EADDRINUSE', 'EADDRNOTAVAIL'].includes(error.code) && attempt + 1 < ports.length) {
    console.log('Không mở được cổng ' + ports[attempt] + ', đang thử cổng khác…');
    attempt++; listen();
  } else { console.error('Không thể khởi động:', error.message); process.exitCode = 1; }
});
listen();
