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

    this.state.acceptWebSocket(server);
    const player = { id, name, x: 0, z: 0, yaw: 0, moving: false, dead: false, item: 0, shot: 0, aimX: 0, aimZ: 1, firing: false, updated: Date.now() };
    server.serializeAttachment(player);
    this.players.set(server, player);
    server.send(JSON.stringify({ type: 'welcome', id, hostId, pvp, code: url.pathname.split('/').pop(), players: this.snapshot(server) }));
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
    if (!packet || packet.type !== 'state' || typeof packet.player !== 'object') return;
    if (!prev) return;
    const player = {
      id: prev.id,
      name: prev.name,
      x: safeNumber(packet.player.x, prev.x),
      z: safeNumber(packet.player.z, prev.z),
      yaw: safeNumber(packet.player.yaw, prev.yaw),
      moving: packet.player.moving === true,
      dead: packet.player.dead === true,
      item: Math.max(0, Math.min(7, Math.round(safeNumber(packet.player.item, prev.item)))),
      shot: Math.max(0, Math.round(safeNumber(packet.player.shot,prev.shot))),
      aimX: safeNumber(packet.player.aimX,prev.aimX),
      aimZ: safeNumber(packet.player.aimZ,prev.aimZ),
      firing: packet.player.firing===true,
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
