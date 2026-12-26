import { sanitizeAvatarPose } from '../avatar-pose.mjs';

const MAX_PLAYERS = 8;
const WORLD_LIMIT = 10000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/room\/([A-Z0-9]{4,6})$/i);
    if (!match) return new Response('Outpost 09 multiplayer room service', { status: 200 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('WebSocket required', { status: 426 });
    }
    const code = match[1].toUpperCase();
    const id = env.ROOMS.idFromName(code);
    return env.ROOMS.get(id).fetch(request);
  }
};

export class GameRoom {
  constructor(state) {
    this.state = state;
    this.players = new Map();
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const url = new URL(request.url);
    const id = (url.searchParams.get('id') || crypto.randomUUID()).slice(0, 48);
    const name = cleanName(url.searchParams.get('name'));
    const connected = [...this.state.getWebSockets()].length;
    if (connected >= MAX_PLAYERS) return new Response('Room full', { status: 409 });

    let hostId=await this.state.storage.get('hostId');
    const active=[...this.state.getWebSockets()].map(ws=>ws.deserializeAttachment()).filter(Boolean);
    if(!hostId || !active.some(player=>player.id===hostId)) hostId=active[0]?.id||id;
    await this.state.storage.put('hostId',hostId);
    const pvp=!!(await this.state.storage.get('pvp'));

    const usedSeats=new Set(active.map(player=>player.seat).filter(seat=>Number.isInteger(seat)&&seat>=0&&seat<MAX_PLAYERS));
    let seat=0;while(usedSeats.has(seat)&&seat<MAX_PLAYERS)seat++;
    const angle=(seat%MAX_PLAYERS)*Math.PI*2/MAX_PLAYERS;
    // Late joiners must arrive beside the host's current position, not at the
    // original map center, so everyone can see each other after roaming away.
    const host=active.find(player=>player.id===hostId);
    const baseX=host?.x||0,baseZ=host?.z||0,radius=2.8,wrap=n=>((n+120)%240+240)%240-120;
    const spawn={x:wrap(baseX+Math.cos(angle)*radius),z:wrap(baseZ+Math.sin(angle)*radius)};

    this.state.acceptWebSocket(server);
    const player = { id, name, x: spawn.x, z: spawn.z, seat, yaw: 0, moving: false, dead: false, item: 0, shot: 0, aimX: 0, aimZ: 1, firing: false, updated: Date.now() };
    server.serializeAttachment(player);
    this.players.set(server, player);
    server.send(JSON.stringify({ type: 'welcome', id, hostId, pvp, spawn, code: url.pathname.split('/').pop(), players: this.snapshot(server) }));
    this.broadcast({ type: 'joined', player }, server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, message) {
    let packet;
    try { packet = JSON.parse(message); } catch { return; }
    const prev = socket.deserializeAttachment() || this.players.get(socket);
    if(packet?.type==='room-settings' && prev) {
      const hostId=await this.state.storage.get('hostId');
      if(prev.id!==hostId) return;
      const pvp=packet.pvp===true;
      await this.state.storage.put('pvp',pvp);
      this.broadcast({type:'room-settings',hostId,pvp});
      return;
    }
    if(packet?.type==='restart' && prev) {
      this.broadcast({type:'restart',fromId:prev.id});
      return;
    }
    if(packet?.type==='world' && prev) {
      const hostId=await this.state.storage.get('hostId');
      if(prev.id!==hostId)return;
      const world=sanitizeWorld(packet.world);
      this.broadcast({type:'world',hostId,world},socket);
      return;
    }
    if(packet?.type==='enemy-damage' && prev) {
      const hostId=await this.state.storage.get('hostId');
      const enemyId=Math.max(0,Math.round(safeNumber(packet.enemyId,0)));
      const amount=Math.max(0,Math.min(250,safeNumber(packet.amount,0)));
      if(!hostId || !enemyId || !amount)return;
      const host=[...this.state.getWebSockets()].find(ws=>ws!==socket&&ws.deserializeAttachment()?.id===hostId);
      if(host) host.send(JSON.stringify({type:'enemy-damage',fromId:prev.id,enemyId,amount}));
      return;
    }
    if(packet?.type==='npc-damage' && prev) {
      const hostId=await this.state.storage.get('hostId');
      const kind=packet.kind==='raider'?'raider':packet.kind==='deer'?'deer':'';
      const npcId=Math.max(0,Math.round(safeNumber(packet.npcId,0)));
      const amount=Math.max(0,Math.min(250,safeNumber(packet.amount,0)));
      if(!hostId||!kind||!npcId||!amount)return;
      const host=[...this.state.getWebSockets()].find(ws=>ws!==socket&&ws.deserializeAttachment()?.id===hostId);
      if(host)host.send(JSON.stringify({type:'npc-damage',fromId:prev.id,kind,npcId,amount,
        dx:safeNumber(packet.dx,0),dz:safeNumber(packet.dz,0)}));
      return;
    }
    if(packet?.type==='enemy-hit' && prev) {
      const hostId=await this.state.storage.get('hostId');if(prev.id!==hostId)return;
      const enemyId=Math.max(0,Math.round(safeNumber(packet.enemyId,0))),amount=Math.max(0,Math.min(250,safeNumber(packet.amount,0)));
      if(enemyId&&amount)this.broadcast({type:'enemy-hit',enemyId,amount,fromId:String(packet.fromId||prev.id).slice(0,48)},socket);
      return;
    }
    if(packet?.type==='projectile' && prev) {
      const item=Math.max(0,Math.min(9,Math.round(safeNumber(packet.item,0))));
      const projectile={type:'projectile',ownerId:prev.id,item,id:Math.max(0,Math.round(safeNumber(packet.id,0))),
        x:safeNumber(packet.x,0),y:safeNumber(packet.y,1),z:safeNumber(packet.z,0),dx:safeNumber(packet.dx,0),
        dz:safeNumber(packet.dz,0),life:Math.max(0,Math.min(3,safeNumber(packet.life,0))),damage:Math.max(0,Math.min(100,safeNumber(packet.damage,12)))};
      if(projectile.id&&projectile.life>0&&Math.hypot(projectile.dx,projectile.dz)>0)this.broadcast(projectile,socket);
      return;
    }
    if(packet?.type==='enemy-hit' && prev) {
      const hostId=await this.state.storage.get('hostId');if(prev.id!==hostId)return;
      const enemyId=Math.max(0,Math.round(safeNumber(packet.enemyId,0))),amount=Math.max(0,Math.min(250,safeNumber(packet.amount,0)));
      if(enemyId&&amount)this.broadcast({type:'enemy-hit',enemyId,amount,fromId:String(packet.fromId||prev.id).slice(0,48)},socket);
      return;
    }
    if(packet?.type==='projectile' && prev) {
      const item=Math.max(0,Math.min(9,Math.round(safeNumber(packet.item,0))));
      const projectile={type:'projectile',ownerId:prev.id,item,id:Math.max(0,Math.round(safeNumber(packet.id,0))),
        x:safeNumber(packet.x,0),y:safeNumber(packet.y,1),z:safeNumber(packet.z,0),dx:safeNumber(packet.dx,0),
        dz:safeNumber(packet.dz,0),life:Math.max(0,Math.min(3,safeNumber(packet.life,0))),damage:Math.max(0,Math.min(100,safeNumber(packet.damage,12)))};
      if(projectile.id&&projectile.life>0&&Math.hypot(projectile.dx,projectile.dz)>0)this.broadcast(projectile,socket);
      return;
    }
    if(packet?.type==='melee-hit' && prev) {
      const hostId=await this.state.storage.get('hostId');
      if(!(await this.state.storage.get('pvp')))return;
      const rules={hands:[1.35,15],axe:[2.2,32],pickaxe:[1.9,38],shovel:[1.9,30],light:[1.45,22],chainsaw:[1.9,14]};
      const rule=rules[packet.item];if(!hostId||!rule)return;
      const host=[...this.state.getWebSockets()].find(ws=>ws.deserializeAttachment()?.id===hostId);
      if(host)host.send(JSON.stringify({type:'melee-hit',fromId:prev.id,item:packet.item,range:rule[0],damage:rule[1],
        aimX:safeNumber(packet.aimX,0),aimZ:safeNumber(packet.aimZ,0)}));
      return;
    }
    if(packet?.type==='player-damage' && prev) {
      const hostId=await this.state.storage.get('hostId');
      if(prev.id!==hostId)return;
      const targetId=String(packet.targetId||'').slice(0,48);
      const amount=Math.max(0,Math.min(50,safeNumber(packet.amount,0)));
      const target=[...this.state.getWebSockets()].find(ws=>ws!==socket&&ws.deserializeAttachment()?.id===targetId);
      if(target && amount) target.send(JSON.stringify({type:'player-damage',targetId,amount}));
      return;
    }
    if (!packet || packet.type !== 'state' || typeof packet.player !== 'object') return;
    if (!prev) return;
    const requestedVehicleId=packet.player.vehicle&&typeof packet.player.vehicle==='object'
      ? Math.max(0,Math.min(32,Math.round(safeNumber(packet.player.vehicle.id,0)))):null;
    let driving=packet.player.driving===true;
    let ridingVehicleId=Number.isInteger(packet.player.ridingVehicleId)
      ? Math.max(0,Math.min(32,packet.player.ridingVehicleId)):null;
    if(driving && requestedVehicleId!==null) {
      const occupied=[...this.state.getWebSockets()].some(ws=>{
        if(ws===socket)return false;
        const other=ws.deserializeAttachment();
        return other?.driving===true&&other.vehicle?.id===requestedVehicleId;
      });
      if(occupied) {
        driving=false;ridingVehicleId=requestedVehicleId;
        socket.send(JSON.stringify({type:'vehicle-role',ridingVehicleId}));
      } else ridingVehicleId=null;
    }
    const player = {
      id: prev.id,
      name: prev.name,
      x: safeNumber(packet.player.x, prev.x),
      z: safeNumber(packet.player.z, prev.z),
      seat: prev.seat,
      yaw: safeNumber(packet.player.yaw, prev.yaw),
      moving: packet.player.moving === true,
      moveX:safeNumber(packet.player.moveX,0),moveZ:safeNumber(packet.player.moveZ,0),
      avatarPose:sanitizeAvatarPose(packet.player.avatarPose),
      clipPhase:Math.max(0,Math.min(1,safeNumber(packet.player.clipPhase,0))),
      clipRate:Math.max(-2,Math.min(2,safeNumber(packet.player.clipRate,1))),
      bodyY:Math.max(-1,Math.min(1,safeNumber(packet.player.bodyY,0))),
      bodyPitch:Math.max(-.5,Math.min(.5,safeNumber(packet.player.bodyPitch,0))),
      backpedalling:packet.player.backpedalling===true,
      flash:Math.max(0,Math.min(.12,safeNumber(packet.player.flash,0))),
      dead: packet.player.dead === true,
      item: Math.max(0, Math.min(9, Math.round(safeNumber(packet.player.item, prev.item)))),
      shot: Math.max(0, Math.round(safeNumber(packet.player.shot,prev.shot))),
      aimX: safeNumber(packet.player.aimX,prev.aimX),
      aimZ: safeNumber(packet.player.aimZ,prev.aimZ),
      firing: packet.player.firing===true,
      vehicle:packet.player.vehicle&&typeof packet.player.vehicle==='object'?{
        id:Math.max(0,Math.min(32,Math.round(safeNumber(packet.player.vehicle.id,0)))),
        x:safeNumber(packet.player.vehicle.x,0),z:safeNumber(packet.player.vehicle.z,0),
        yaw:safeNumber(packet.player.vehicle.yaw,0),hp:Math.max(0,Math.min(100,safeNumber(packet.player.vehicle.hp,100))),
        fuel:Math.max(0,Math.min(100,safeNumber(packet.player.vehicle.fuel,100))),exploded:packet.player.vehicle.exploded===true
      }:null,
      melee:packet.player.melee&&['hands','pickaxe','shovel','light','axe'].includes(packet.player.melee.item)?{
        item:packet.player.melee.item,age:Math.max(0,Math.min(1,safeNumber(packet.player.melee.age,0))),
        duration:Math.max(.1,Math.min(1,safeNumber(packet.player.melee.duration,.5))),
        side:safeNumber(packet.player.melee.side,1)<0?-1:1,aimX:safeNumber(packet.player.melee.aimX,0),
        aimZ:safeNumber(packet.player.melee.aimZ,1),hit:packet.player.melee.hit===true}:null,
      animation:packet.player.animation&&['heal','cook','craft','dig','repair','loot','carry','reload','saw','aim'].includes(packet.player.animation.kind)?{
        kind:packet.player.animation.kind,elapsed:Math.max(0,Math.min(10,safeNumber(packet.player.animation.elapsed,0))),
        duration:Math.max(.1,Math.min(10,safeNumber(packet.player.animation.duration,1))),
        progress:Math.max(0,Math.min(1,safeNumber(packet.player.animation.progress,0))),
        reach:Math.max(0,Math.min(3,safeNumber(packet.player.animation.reach,.85))),
        aimX:safeNumber(packet.player.animation.aimX,0),aimZ:safeNumber(packet.player.animation.aimZ,1)}:null,
      hp: Math.max(0,Math.min(100,safeNumber(packet.player.hp,prev.hp??100))),
      driving,
      ridingVehicleId,
      consume:packet.player.consume&&['eat','drink'].includes(packet.player.consume.kind)?{
        kind:packet.player.consume.kind,elapsed:Math.max(0,Math.min(2,safeNumber(packet.player.consume.elapsed,0))),
        duration:Math.max(.1,Math.min(2,safeNumber(packet.player.consume.duration,1)))}:null,
      updated: Date.now()
    };
    socket.serializeAttachment(player);
    this.players.set(socket, player);
    this.broadcast({ type: 'state', player });
  }

  async webSocketClose(socket) { await this.remove(socket); }
  async webSocketError(socket) { await this.remove(socket); }

  snapshot(except) {
    return [...this.state.getWebSockets()].filter(ws => ws !== except)
      .map(ws => ws.deserializeAttachment()).filter(Boolean);
  }

  broadcast(packet, except) {
    const data = JSON.stringify(packet);
    for (const ws of this.state.getWebSockets()) {
      if (ws === except) continue;
      try { ws.send(data); } catch { this.remove(ws); }
    }
  }

  async remove(socket) {
    const player = socket.deserializeAttachment() || this.players.get(socket);
    this.players.delete(socket);
    if (player) {
      this.broadcast({ type: 'left', id: player.id });
      const hostId=await this.state.storage.get('hostId');
      if(player.id===hostId) {
        const next=[...this.state.getWebSockets()].filter(ws=>ws!==socket).map(ws=>ws.deserializeAttachment()).find(Boolean);
        const nextHost=next?.id||null;
        await this.state.storage.put('hostId',nextHost);
        if(nextHost) this.broadcast({type:'room-settings',hostId:nextHost,pvp:!!(await this.state.storage.get('pvp'))});
        else await this.state.storage.put('pvp',false);
      }
    }
  }
}

function safeNumber(value, fallback) {
  return Number.isFinite(value) ? Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, value)) : fallback;
}

function cleanName(value) {
  const name = String(value || 'Người chơi').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 18);
  return name || 'Người chơi';
}

function sanitizeWorld(world) {
  if(!world || typeof world!=='object')return {};
  const num=(value,fallback=0)=>safeNumber(value,fallback);
  const enemies=Array.isArray(world.enemies)?world.enemies.slice(0,40).map(e=>({
    id:Math.max(0,Math.round(num(e.id))),x:num(e.x),y:num(e.y),z:num(e.z),hp:Math.max(0,num(e.hp)),maxHp:Math.max(1,num(e.maxHp,50)),
    heavy:!!e.heavy,speed:num(e.speed),bite:num(e.bite),turn:num(e.turn),phase:num(e.phase),faceX:num(e.faceX),faceZ:num(e.faceZ),
    carHit:num(e.carHit),fallLeft:num(e.fallLeft),pushX:num(e.pushX),pushZ:num(e.pushZ),
    attack:e.attack?{age:num(e.attack.age),hit:!!e.attack.hit,side:num(e.attack.side),doorId:e.attack.doorId===undefined?undefined:num(e.attack.doorId)}:null
  })).filter(e=>e.id>0):[];
  const corpses=Array.isArray(world.corpses)?world.corpses.slice(-100).map(c=>({id:Math.max(0,Math.round(num(c.id))),x:num(c.x),y:num(c.y),z:num(c.z),
    heavy:!!c.heavy,yaw:num(c.yaw),age:num(c.age),vx:num(c.vx),vz:num(c.vz)})).filter(c=>c.id>0):[];
  const stains=Array.isArray(world.stains)?world.stains.slice(-100).map(s=>({id:Math.max(0,Math.round(num(s.id))),x:num(s.x),y:num(s.y),z:num(s.z),yaw:num(s.yaw),age:num(s.age)})).filter(s=>s.id>0):[];
  const raiders=Array.isArray(world.raiders)?world.raiders.slice(0,64).map(r=>({
    id:Math.max(0,Math.round(num(r.id))),groupId:Math.max(0,Math.round(num(r.groupId))),x:num(r.x),y:num(r.y),z:num(r.z),yaw:num(r.yaw),
    variant:Math.max(0,Math.min(10,Math.round(num(r.variant)))),hp:Math.max(0,num(r.hp)),maxHp:Math.max(1,num(r.maxHp,70)),speed:num(r.speed),
    alertedUntil:num(r.alertedUntil),weapon:['pistol','rifle','shotgun','axe','bat','knife'].includes(r.weapon)?r.weapon:'pistol',
    cooldown:Math.max(0,num(r.cooldown)),attack:r.attack?{age:num(r.attack.age),hit:!!r.attack.hit,side:num(r.attack.side),
      doorId:r.attack.doorId===undefined?undefined:num(r.attack.doorId)}:null,phase:num(r.phase),speechUntil:num(r.speechUntil),alive:!!r.alive,
    dodgeCooldown:Math.max(0,num(r.dodgeCooldown)),dodgeUntil:num(r.dodgeUntil),dodgeX:num(r.dodgeX),dodgeZ:num(r.dodgeZ),
    baseX:num(r.baseX),baseZ:num(r.baseZ),patrolTarget:r.patrolTarget?{x:num(r.patrolTarget.x),z:num(r.patrolTarget.z)}:null,
    patrolBlocked:Math.max(0,num(r.patrolBlocked)),lastKnown:r.lastKnown?{x:num(r.lastKnown.x),z:num(r.lastKnown.z)}:null,
    retaliateUntil:num(r.retaliateUntil),drivingCarId:r.drivingCarId==null?null:Math.max(0,Math.round(num(r.drivingCarId))),
    boardingCarId:r.boardingCarId==null?null:Math.max(0,Math.round(num(r.boardingCarId))),
    boardingPhase:['approach','enter'].includes(r.boardingPhase)?r.boardingPhase:null,boardingProgress:num(r.boardingProgress),
    boardingElapsed:num(r.boardingElapsed),boardingSide:num(r.boardingSide),diedAt:num(r.diedAt),pushX:num(r.pushX),pushZ:num(r.pushZ),
    lootId:typeof r.lootId==='string'?r.lootId.slice(0,48):undefined,looted:!!r.looted,muzzleFlashUntil:num(r.muzzleFlashUntil)
  })).filter(r=>r.id>0):[];
  const deer=Array.isArray(world.deer)?world.deer.slice(0,32).map(d=>({id:Math.max(0,Math.round(num(d.id))),x:num(d.x),y:num(d.y),z:num(d.z),
    yaw:num(d.yaw),speed:Math.max(0,num(d.speed)),phase:num(d.phase),scale:Math.max(.5,Math.min(1.5,num(d.scale,1))),hp:Math.max(0,num(d.hp,100)),
    antlers:!!d.antlers,wander:num(d.wander),wanderTime:Math.max(0,num(d.wanderTime)),flee:Math.max(0,num(d.flee)),diedAt:num(d.diedAt)})):[];
  const deerCarcasses=Array.isArray(world.deerCarcasses)?world.deerCarcasses.slice(-32).map(c=>({
    id:typeof c.id==='string'?c.id.slice(0,48):'',carcass:true,deerId:Math.max(0,Math.round(num(c.deerId))),x:num(c.x),z:num(c.z),y:num(c.y),
    yaw:num(c.yaw),age:Math.max(0,num(c.age)),looted:!!c.looted
  })).filter(c=>c.id):[];
  const cars=Array.isArray(world.cars)?world.cars.slice(0,16).map(c=>({id:Math.max(0,Math.round(num(c.id))),x:num(c.x),z:num(c.z),yaw:num(c.yaw),
    hp:Math.max(0,Math.min(100,num(c.hp,100))),fuel:Math.max(0,Math.min(100,num(c.fuel,100))),exploded:!!c.exploded,
    raiderDriver:c.raiderDriver==null?null:Math.max(0,Math.round(num(c.raiderDriver))),
    raiderBoarder:c.raiderBoarder==null?null:Math.max(0,Math.round(num(c.raiderBoarder))),raiderSpeed:Math.max(0,num(c.raiderSpeed)),
    explosion:c.explosion?{id:Math.max(0,Math.round(num(c.explosion.id))),x:num(c.explosion.x),z:num(c.explosion.z),age:Math.max(0,num(c.explosion.age))}:null
  })):[];
  return {elapsed:Math.max(0,num(world.elapsed)),phase:['waiting','attack','ended'].includes(world.phase)?world.phase:'waiting',
    wave:Math.max(0,Math.round(num(world.wave))),timer:Math.max(0,num(world.timer)),remaining:Math.max(0,Math.round(num(world.remaining))),
    spawnClock:Math.max(0,num(world.spawnClock)),score:Math.max(0,Math.round(num(world.score))),enemies,corpses,stains,raiders,deer,deerCarcasses,cars};
}
