import http from 'node:http';
import crypto from 'node:crypto';

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 8787;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME_BYTES = 256 * 1024;

// roomCode -> { red: Client | null, blue: Client | null }
const rooms = new Map();

function countClients() {
  let total = 0;
  for (const r of rooms.values()) {
    if (r.red) total += 1;
    if (r.blue) total += 1;
  }
  return total;
}

function encodeFrame(opcode, payloadBuf = Buffer.alloc(0)) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function sendJson(socket, obj) {
  if (!socket || socket.destroyed || !socket.writable) return false;
  try {
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    socket.write(encodeFrame(0x1, payload));
    return true;
  } catch {
    return false;
  }
}

function sendClose(socket, code = 1000) {
  if (!socket || socket.destroyed || !socket.writable) return;
  try {
    const payload = Buffer.alloc(2);
    payload.writeUInt16BE(code, 0);
    socket.write(encodeFrame(0x8, payload));
  } catch { /* ignore */ }
  try { socket.end(); } catch { /* ignore */ }
}

function sendPong(socket, payload = Buffer.alloc(0)) {
  if (!socket || socket.destroyed || !socket.writable) return;
  try {
    socket.write(encodeFrame(0xa, payload));
  } catch { /* ignore */ }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': '*'
    });
    res.end();
    return;
  }
  if (url.pathname === '/' || url.pathname === '/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify({
      ok: true,
      service: 'twop-duel-relay',
      rooms: rooms.size,
      clients: countClients()
    }));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ ok: false, error: 'Not Found' }));
});

server.on('upgrade', (req, socket) => {
  const wsKey = req.headers['sec-websocket-key'];
  const upgradeHdr = String(req.headers.upgrade || '').toLowerCase();
  if (!wsKey || upgradeHdr !== 'websocket') {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }

  let url;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  } catch {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }

  const pathMatch = url.pathname.match(/^\/room\/([A-Za-z0-9_-]{4,16})\/?$/);
  const code = (pathMatch ? pathMatch[1] : (url.searchParams.get('room') || '')).trim();
  const role = url.searchParams.get('role') === 'blue' ? 'blue' : 'red';
  const peerRole = role === 'red' ? 'blue' : 'red';
  const defaultName = role === 'red' ? '红方' : '蓝方';
  const name = String(url.searchParams.get('name') || defaultName).trim().slice(0, 8) || defaultName;

  if (!code) {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }

  const accept = crypto
    .createHash('sha1')
    .update(String(wsKey).trim() + WS_GUID)
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  socket.setNoDelay(true);

  let room = rooms.get(code);
  if (!room) {
    room = { red: null, blue: null };
    rooms.set(code, room);
  }

  const client = { socket, role, name, code, closed: false };

  // If the same role reconnects, close the stale socket cleanly
  if (room[role] && room[role].socket !== socket) {
    const prev = room[role];
    prev.closed = true;
    sendClose(prev.socket, 1000);
  }
  room[role] = client;

  const peer = room[peerRole];
  sendJson(socket, {
    t: 'joined',
    d: {
      code,
      role,
      peer: peer ? { role: peerRole, name: peer.name } : null
    }
  });
  if (peer) {
    sendJson(peer.socket, {
      t: 'peer_join',
      d: { role, name }
    });
  }

  function cleanup(notifyPeer = true) {
    if (client.closed) return;
    client.closed = true;
    const curRoom = rooms.get(code);
    if (!curRoom) return;
    if (curRoom[role] === client) {
      curRoom[role] = null;
      const other = curRoom[peerRole];
      if (notifyPeer && other) {
        sendJson(other.socket, { t: 'peer_leave', d: { role } });
      }
      if (!curRoom.red && !curRoom.blue) {
        rooms.delete(code);
      }
    }
  }

  function handleTextMessage(text) {
    let msg;
    try { msg = JSON.parse(text); } catch { return; }
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'keepalive') return;

    const curRoom = rooms.get(code);
    const other = curRoom && curRoom[peerRole];
    if (other) {
      sendJson(other.socket, { t: msg.t, d: msg.d ?? {}, from: role });
    }
    if (msg.t === 'bye') {
      cleanup(false);
      sendClose(socket, 1000);
    }
  }

  // RFC 6455 frame parser with fragmentation support
  let buffer = Buffer.alloc(0);
  let fragOpcode = 0;
  let fragChunks = [];
  let fragTotal = 0;

  socket.on('data', (chunk) => {
    if (client.closed) return;
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;

    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (!masked) {
        sendClose(socket, 1002);
        cleanup(true);
        return;
      }

      if (payloadLen === 126) {
        if (buffer.length < offset + 2) return;
        payloadLen = buffer.readUInt16BE(offset);
        offset += 2;
      } else if (payloadLen === 127) {
        if (buffer.length < offset + 8) return;
        const bigLen = buffer.readBigUInt64BE(offset);
        if (bigLen > BigInt(MAX_FRAME_BYTES)) {
          sendClose(socket, 1009);
          cleanup(true);
          return;
        }
        payloadLen = Number(bigLen);
        offset += 8;
      }

      if (payloadLen > MAX_FRAME_BYTES) {
        sendClose(socket, 1009);
        cleanup(true);
        return;
      }

      const maskEnd = offset + 4;
      const frameEnd = maskEnd + payloadLen;
      if (buffer.length < frameEnd) return;

      const mask = buffer.subarray(offset, maskEnd);
      const rawPayload = buffer.subarray(maskEnd, frameEnd);
      const payload = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = rawPayload[i] ^ mask[i & 3];
      }
      buffer = buffer.subarray(frameEnd);

      // Control frames (may arrive between fragments)
      if (opcode === 0x8) {
        sendClose(socket, 1000);
        cleanup(true);
        return;
      }
      if (opcode === 0x9) {
        sendPong(socket, payload);
        continue;
      }
      if (opcode === 0xa) {
        continue;
      }

      if (opcode === 0x0) {
        // Continuation frame
        if (!fragOpcode) {
          sendClose(socket, 1002);
          cleanup(true);
          return;
        }
        fragTotal += payload.length;
        if (fragTotal > MAX_FRAME_BYTES) {
          sendClose(socket, 1009);
          cleanup(true);
          return;
        }
        fragChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(fragChunks);
          const op = fragOpcode;
          fragOpcode = 0;
          fragChunks = [];
          fragTotal = 0;
          if (op === 0x1) handleTextMessage(full.toString('utf8'));
        }
      } else if (opcode === 0x1 || opcode === 0x2) {
        if (!fin) {
          fragOpcode = opcode;
          fragChunks = [payload];
          fragTotal = payload.length;
        } else if (opcode === 0x1) {
          handleTextMessage(payload.toString('utf8'));
        }
      } else {
        sendClose(socket, 1003);
        cleanup(true);
        return;
      }
    }
  });

  socket.on('close', () => cleanup(true));
  socket.on('end', () => cleanup(true));
  socket.on('error', () => {
    cleanup(true);
    try { socket.destroy(); } catch { /* ignore */ }
  });
});

server.listen(PORT, HOST, () => {
  console.log('==============================================');
  console.log('  双人对战 · 纪念版  本机 WebSocket 联机中转服务');
  console.log(`  监听地址: http://${HOST}:${PORT}`);
  console.log(`  健康检查: http://${HOST}:${PORT}/health`);
  console.log('----------------------------------------------');
  console.log('  内网穿透示例 (Cloudflare Tunnel):');
  console.log(`    cloudflared tunnel --url http://${HOST}:${PORT}`);
  console.log('  将生成的 https://xxxx.trycloudflare.com 填入 App');
  console.log('  「中转服务器设置」即可，邀请链接会自动带给朋友！');
  console.log('==============================================');
});

function shutdown() {
  for (const r of rooms.values()) {
    if (r.red) sendClose(r.red.socket, 1001);
    if (r.blue) sendClose(r.blue.socket, 1001);
  }
  rooms.clear();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
