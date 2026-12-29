import { DurableObject } from 'cloudflare:workers';

const MAX_MESSAGE_BYTES = 256 * 1024;
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*'
};

function parseRoomCode(url) {
  const pathMatch = url.pathname.match(/^\/room\/([A-Za-z0-9_-]{4,16})\/?$/);
  return (pathMatch ? pathMatch[1] : (url.searchParams.get('room') || '')).trim();
}

export class RoomDO extends DurableObject {
  async fetch(request) {
    const upgradeHdr = String(request.headers.get('Upgrade') || '').toLowerCase();
    if (upgradeHdr !== 'websocket') {
      return new Response('Expected Upgrade: websocket', { status: 426, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const code = parseRoomCode(url);
    const role = url.searchParams.get('role') === 'blue' ? 'blue' : 'red';
    const peerRole = role === 'red' ? 'blue' : 'red';
    const defaultName = role === 'red' ? '红方' : '蓝方';
    const name = String(url.searchParams.get('name') || defaultName).trim().slice(0, 8) || defaultName;

    // Close any stale socket holding the same role tag
    for (const old of this.ctx.getWebSockets(role)) {
      try { old.close(1000, 'replaced'); } catch { /* ignore */ }
    }

    // Look up existing peer before accepting the new socket
    let peerMeta = null;
    const peerSockets = this.ctx.getWebSockets(peerRole);
    if (peerSockets.length > 0) {
      try {
        peerMeta = peerSockets[0].deserializeAttachment() || { role: peerRole, name: peerRole === 'red' ? '红方' : '蓝方' };
      } catch {
        peerMeta = { role: peerRole, name: peerRole === 'red' ? '红方' : '蓝方' };
      }
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ role, name, code });

    try {
      server.send(JSON.stringify({
        t: 'joined',
        d: {
          code,
          role,
          peer: peerMeta ? { role: peerRole, name: peerMeta.name } : null
        }
      }));
    } catch { /* ignore */ }

    if (peerSockets.length > 0) {
      const joinMsg = JSON.stringify({ t: 'peer_join', d: { role, name } });
      for (const ps of peerSockets) {
        try { ps.send(joinMsg); } catch { /* ignore */ }
      }
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_MESSAGE_BYTES) return;
    let msg;
    try { msg = JSON.parse(message); } catch { return; }
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'keepalive') return;

    let meta;
    try { meta = ws.deserializeAttachment(); } catch { return; }
    if (!meta || !meta.role) return;

    const peerRole = meta.role === 'red' ? 'blue' : 'red';
    const out = JSON.stringify({ t: msg.t, d: msg.d ?? {}, from: meta.role });
    for (const ps of this.ctx.getWebSockets(peerRole)) {
      try { ps.send(out); } catch { /* ignore */ }
    }

    if (msg.t === 'bye') {
      try { ws.close(1000, 'bye'); } catch { /* ignore */ }
    }
  }

  _handleDisconnect(ws, code, reason) {
    let meta = null;
    try { meta = ws.deserializeAttachment(); } catch { /* ignore */ }
    if (meta && meta.role) {
      const sameRole = this.ctx.getWebSockets(meta.role);
      const isActiveOwner = sameRole.every((s) => s === ws);
      if (isActiveOwner) {
        const peerRole = meta.role === 'red' ? 'blue' : 'red';
        const leaveMsg = JSON.stringify({ t: 'peer_leave', d: { role: meta.role } });
        for (const ps of this.ctx.getWebSockets(peerRole)) {
          try { ps.send(leaveMsg); } catch { /* ignore */ }
        }
      }
    }
    try {
      if (typeof code === 'number' && code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
        ws.close(code, reason || '');
      } else {
        ws.close();
      }
    } catch { /* ignore */ }
  }

  async webSocketClose(ws, code, reason) {
    this._handleDisconnect(ws, code, reason);
  }

  async webSocketError(ws, error) {
    console.error(JSON.stringify({ event: 'ws_error', error: String(error) }));
    this._handleDisconnect(ws, 1011, 'error');
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response(JSON.stringify({
        ok: true,
        service: 'twop-duel-cf-relay',
        colo: (request.cf && request.cf.colo) || 'unknown'
      }), {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      });
    }

    const code = parseRoomCode(url);
    if (!code) {
      return new Response(JSON.stringify({ ok: false, error: 'Room code required' }), {
        status: 404,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }
      });
    }

    const upgradeHdr = String(request.headers.get('Upgrade') || '').toLowerCase();
    if (upgradeHdr !== 'websocket') {
      return new Response('Expected Upgrade: websocket', { status: 426, headers: CORS_HEADERS });
    }

    const id = env.ROOMS.idFromName(code);
    const stub = env.ROOMS.get(id);
    return stub.fetch(request);
  }
};
