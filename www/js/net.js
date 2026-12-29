import { SUPABASE_URL, SUPABASE_KEY, DEFAULT_RELAY_URL } from './netConfig.js';

function supabaseWsEndpoint() {
  const host = SUPABASE_URL.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return `wss://${host}/realtime/v1/websocket?apikey=${encodeURIComponent(SUPABASE_KEY)}&vsn=2.0.0`;
}

export function normalizeRelayUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^wss?:\/\//i.test(s)) return s.replace(/\/+$/, '');
  if (/^https:\/\//i.test(s)) return 'wss://' + s.slice(8).replace(/\/+$/, '');
  if (/^http:\/\//i.test(s)) return 'ws://' + s.slice(7).replace(/\/+$/, '');
  return '';
}

export class OnlineRoom {
  constructor() {
    this.ws = null;
    this.code = null;
    this.role = null; // 'red' (host) | 'blue' (guest)
    this.name = '玩家';
    this.peerName = null;
    this.peerConnected = false;
    this.status = 'idle'; // idle | connecting | joined | error | closed
    this.relayUrl = '';
    this.isCustomRelay = false;
    this.transport = 'supabase'; // 'supabase' | 'direct'
    this.topic = null;
    this.joinRef = '1';
    this.refSeq = 1;
    this.hbTimer = null;
    this.pingTimer = null;
    this.rttMs = null;
    this.listeners = new Set();
    this.uiCallbacks = {};
    this.clientId = null;
    this.intentionalClose = false;
    this.peerKeys = new Set();
  }

  setUICallbacks(cbs = {}) {
    this.uiCallbacks = { ...this.uiCallbacks, ...cbs };
  }

  onMessage(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  nextRef() {
    this.refSeq += 1;
    return String(this.refSeq);
  }

  isJoined() {
    return this.status === 'joined' && this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  join({ code, role, name, relayUrl = '' }) {
    this.leave(true);
    this.intentionalClose = false;
    this.code = String(code).trim();
    this.role = role === 'red' ? 'red' : 'blue';
    this.name = String(name || (this.role === 'red' ? '红方' : '蓝方')).trim().slice(0, 8);
    this.peerName = null;
    this.peerConnected = false;
    this.peerKeys.clear();
    this.rttMs = null;
    this.topic = `realtime:twop-${this.code}`;
    this.joinRef = '1';
    this.refSeq = 1;
    this.clientId = `${this.role}-${Math.random().toString(36).slice(2, 8)}`;

    const custom = normalizeRelayUrl(relayUrl);
    const effective = custom || normalizeRelayUrl(DEFAULT_RELAY_URL);
    if (effective) {
      this.relayUrl = custom;
      this.isCustomRelay = !!custom;
      this.transport = 'direct';
      this._joinDirect(effective);
      return;
    }

    this.relayUrl = '';
    this.isCustomRelay = false;
    this.transport = 'supabase';
    this._joinSupabase();
  }

  _joinDirect(wsBase) {
    this._setStatus('connecting');
    const url = `${wsBase}/room/${encodeURIComponent(this.code)}?role=${encodeURIComponent(this.role)}&name=${encodeURIComponent(this.name)}`;
    let ws;
    try {
      ws = new WebSocket(url);
    } catch {
      this._setStatus('error', '无法连接自定义中转地址');
      return;
    }
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this._setStatus('joined');
      this.send('hello', { role: this.role, name: this.name });
      this._startTimers();
    });

    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws || typeof ev.data !== 'string') return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (!msg || typeof msg.t !== 'string') return;

      const type = msg.t;
      const data = msg.d;

      if (type === 'joined') {
        if (data && data.peer) {
          this.peerName = data.peer.name || (this.role === 'red' ? '蓝方' : '红方');
          this.peerConnected = true;
          this._notifyPeer();
        }
        return;
      }
      if (type === 'peer_join') {
        if (data && data.name) this.peerName = data.name;
        this.peerConnected = true;
        this._notifyPeer();
        this.send('welcome', { role: this.role, name: this.name });
        return;
      }
      if (type === 'peer_leave') {
        this.peerConnected = false;
        this._notifyPeer();
        return;
      }
      if (msg.from === this.role) return;

      this._handlePeerMessage(type, data, msg.from);
    });

    ws.addEventListener('error', () => {
      if (this.ws !== ws) return;
      this._setStatus('error', '自定义中转连接失败，请检查地址与隧道');
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this._stopTimers();
      if (!this.intentionalClose) {
        this._setStatus('closed', '已断开联机');
      }
    });
  }

  _joinSupabase() {
    this._setStatus('connecting');

    let ws;
    try {
      ws = new WebSocket(supabaseWsEndpoint());
    } catch {
      this._setStatus('error', '无法创建联机连接');
      return;
    }
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this._rawSend([this.joinRef, '1', this.topic, 'phx_join', {
        config: {
          broadcast: { ack: false, self: false },
          presence: { enabled: true, key: this.clientId },
          private: false
        }
      }]);
    });

    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws || typeof ev.data !== 'string') return;
      let frame;
      try { frame = JSON.parse(ev.data); } catch { return; }
      if (!Array.isArray(frame) || frame.length < 5) return;
      const [, ref, , event, payload] = frame;

      if (event === 'phx_reply' && ref === '1') {
        if (payload && payload.status === 'ok') {
          this._setStatus('joined');
          this._rawSend([this.joinRef, this.nextRef(), this.topic, 'presence', {
            type: 'presence',
            event: 'track',
            payload: { role: this.role, name: this.name }
          }]);
          this.send('hello', { role: this.role, name: this.name });
          this._startTimers();
        } else {
          this._setStatus('error', '加入房间失败，请重试');
        }
        return;
      }

      if (event === 'presence_state' && payload && typeof payload === 'object') {
        this.peerKeys.clear();
        for (const [k, v] of Object.entries(payload)) {
          if (k === this.clientId) continue;
          const meta = v && v.metas && v.metas[0];
          if (meta && meta.role !== this.role) {
            this.peerKeys.add(k);
            if (meta.name) this.peerName = meta.name;
          }
        }
        this._updatePeer();
        return;
      }

      if (event === 'presence_diff' && payload && typeof payload === 'object') {
        if (payload.joins) {
          for (const [k, v] of Object.entries(payload.joins)) {
            if (k === this.clientId) continue;
            const meta = v && v.metas && v.metas[0];
            if (!meta || meta.role !== this.role) {
              this.peerKeys.add(k);
              if (meta && meta.name) this.peerName = meta.name;
            }
          }
        }
        if (payload.leaves) {
          for (const k of Object.keys(payload.leaves)) {
            this.peerKeys.delete(k);
          }
        }
        this._updatePeer();
        return;
      }

      if (event === 'broadcast' && payload && payload.payload) {
        const msg = payload.payload;
        if (msg.from === this.role) return;
        this._handlePeerMessage(msg.t, msg.d, msg.from);
      }
    });

    ws.addEventListener('error', () => {
      if (this.ws !== ws) return;
      this._setStatus('error', '网络波动，连接中断');
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this._stopTimers();
      if (!this.intentionalClose) {
        this._setStatus('closed', '已断开联机');
      }
    });
  }

  _handlePeerMessage(type, data, from) {
    if (type === 'hello') {
      if (data && data.name) this.peerName = data.name;
      this.peerConnected = true;
      this._notifyPeer();
      this.send('welcome', { role: this.role, name: this.name });
      return;
    }
    if (type === 'welcome') {
      if (data && data.name) this.peerName = data.name;
      this.peerConnected = true;
      this._notifyPeer();
      return;
    }
    if (type === 'ping') {
      this.send('pong', data);
      return;
    }
    if (type === 'pong' && data && typeof data.ts === 'number') {
      const rtt = Math.max(1, Math.round(performance.now() - data.ts));
      this.rttMs = rtt;
      if (this.uiCallbacks.onPing) this.uiCallbacks.onPing(rtt);
      return;
    }
    if (type === 'bye') {
      this.peerKeys.clear();
      this.peerConnected = false;
      this._notifyPeer();
      return;
    }

    for (const fn of [...this.listeners]) {
      try { fn(type, data, from); } catch { /* ignore */ }
    }
    if (this.uiCallbacks.onMessage) this.uiCallbacks.onMessage(type, data, from);
  }

  send(type, data = {}) {
    if (!this.isJoined()) return false;
    if (this.transport === 'direct') {
      try {
        this.ws.send(JSON.stringify({ t: type, d: data, from: this.role }));
        return true;
      } catch {
        return false;
      }
    }
    return this._rawSend([this.joinRef, this.nextRef(), this.topic, 'broadcast', {
      event: 'm',
      type: 'broadcast',
      payload: { t: type, d: data, from: this.role }
    }]);
  }

  _rawSend(arr) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(arr));
      return true;
    } catch {
      return false;
    }
  }

  _startTimers() {
    this._stopTimers();
    if (this.transport === 'direct') {
      this.hbTimer = setInterval(() => {
        if (this.isJoined()) {
          try { this.ws.send(JSON.stringify({ t: 'keepalive' })); } catch { /* ignore */ }
        }
      }, 20000);
      this.pingTimer = setInterval(() => {
        if (this.peerConnected) {
          this.send('ping', { ts: performance.now() });
        }
      }, 2000);
      return;
    }
    this.hbTimer = setInterval(() => {
      this._rawSend([null, this.nextRef(), 'phoenix', 'heartbeat', {}]);
    }, 20000);
    this.pingTimer = setInterval(() => {
      if (this.peerConnected) {
        this.send('ping', { ts: performance.now() });
      }
    }, 3000);
  }

  _stopTimers() {
    if (this.hbTimer) { clearInterval(this.hbTimer); this.hbTimer = null; }
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
  }

  _updatePeer() {
    const connected = this.peerKeys.size > 0;
    this.peerConnected = connected;
    this._notifyPeer();
  }

  _notifyPeer() {
    if (this.uiCallbacks.onPeerChange) {
      this.uiCallbacks.onPeerChange({
        connected: this.peerConnected,
        peerName: this.peerName || (this.role === 'red' ? '蓝方' : '红方'),
        peerRole: this.role === 'red' ? 'blue' : 'red'
      });
    }
  }

  _setStatus(status, message = '') {
    this.status = status;
    if (this.uiCallbacks.onStatus) this.uiCallbacks.onStatus(status, message);
  }

  leave(silent = false) {
    this.intentionalClose = true;
    this._stopTimers();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (this.status === 'joined') {
        try {
          this.send('bye', {});
          if (this.transport === 'supabase') {
            this._rawSend([this.joinRef, this.nextRef(), this.topic, 'phx_leave', {}]);
          }
        } catch { /* ignore */ }
      }
      try { this.ws.close(); } catch { /* ignore */ }
    }
    this.ws = null;
    this.peerConnected = false;
    this.peerKeys.clear();
    this.rttMs = null;
    if (!silent) {
      this.code = null;
      this.role = null;
      this.peerName = null;
      this._setStatus('idle');
    }
  }
}

export function generateRoomCode() {
  return String(100000 + Math.floor(Math.random() * 900000));
}
