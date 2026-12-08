// ─── Online rooms ─────────────────────────────────────────────────────────────
// Peer-to-peer over WebRTC (PeerJS). No game server: the host's browser keeps
// the room. Everyone runs the same game from the same seed; the host puts the
// actions in order, checks them, and sends them to all players, who play them
// in that order. Someone who (re)joins mid-game gets the seed and the action
// list and fast-forwards through it.
//
// Messages (all { k: kind, … }):
//   guest → host  hello {v, cid, name} · sit {color} · act {a} · peek {p} · resync
//   host → guest  room {room} · start {config, room} · act {n, a} · peek {p}
//                 sync {room, config, actions} · error {msg}

const NET_VERSION  = 1;
const ROOM_PREFIX  = 'labyrinth-mj-room-';
const CODE_CHARS   = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SEAT_COLORS  = ['red', 'blue', 'green', 'yellow'];
const DEFAULT_ENEMIES = { minotaur: true, harpy: true, medusa: false, lamia: false };

// Swappable for tests
let makePeer = id => (id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 }));

function randomCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

// Who this tab is, kept across reloads so a player can rejoin their seat.
// Per tab (sessionStorage): two tabs of one browser are two players.
function clientId() {
  let id = null;
  try { id = sessionStorage.getItem('labyrinth-cid'); } catch (e) { /* private mode */ }
  if (!id) {
    id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    try { sessionStorage.setItem('labyrinth-cid', id); } catch (e) { /* private mode */ }
  }
  return id;
}

const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 16);

const Net = {
  mode: 'local',        // 'local' | 'host' | 'guest'
  cid: null,
  name: '',
  code: null,
  peer: null,
  hostConn: null,       // guest: link to the host
  conns: new Map(),     // host: cid → DataConnection
  room: null,           // { seats: {color: {cid, name, online} | null}, enemies, started }
  config: null,         // the running game's config
  actions: [],          // host: every action of the running game, in order
  nextN: 0,             // guest: index of the next action expected from the host
  queue: [],            // actions waiting to be played here
  running: false,
  fastLeft: 0,          // actions still to fast-forward after a sync

  // ── Queries used by the game ──
  isOnline()  { return this.mode !== 'local'; },
  isHost()    { return this.mode === 'host'; },
  seat(color) { return this.room && this.room.seats[color]; },
  ownsSeat(color) {
    const s = this.seat(color);
    return !!s && s.cid === this.cid;
  },
  isConnected(color) {
    const s = this.seat(color);
    return !!s && s.online;
  },
  // May this device play `color`'s turn? The host also stands in for absent players.
  controls(color) {
    if (this.mode === 'local') return true;
    return this.cidControls(this.cid, color);
  },
  cidControls(cid, color) {
    const s = this.seat(color);
    if (!s) return false;
    if (s.cid === cid) return true;
    return cid === this.hostCid() && !s.online;
  },
  hostCid() { return this.mode === 'host' ? this.cid : (this.room && this.room.hostCid); },
  canRestart() { return this.mode !== 'guest'; },

  // ── Game hooks ──
  submit(a) {
    if (this.mode === 'local') this.enqueue({ a });
    else if (this.mode === 'host') this.enqueue({ a, from: this.cid });
    else this.send({ k: 'act', a });
  },
  peek(p) {
    if (this.mode === 'host') this.broadcast({ k: 'peek', p });
    else if (this.mode === 'guest') this.send({ k: 'peek', p });
  },
  onTurn() { renderScoreRows(); },

  // ── Action queue: plays actions one at a time, never overlapping ──
  enqueue(item) {
    this.queue.push(item);
    this.pump();
  },
  async pump() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) {
        const { a, from } = this.queue.shift();
        if (this.mode === 'host') {
          // The host is the referee: only legal moves by the player whose turn it is
          if (!isValidAction(a) || !this.cidControls(from, currentPlayer())) continue;
          this.actions.push(a);
          this.broadcast({ k: 'act', n: this.actions.length - 1, a });
        }
        setInstantMode(this.fastLeft > 0);
        const ok = await applyAction(a);
        if (this.fastLeft > 0) this.fastLeft--;
        if (!ok && this.mode === 'guest') { this.send({ k: 'resync' }); break; }
      }
    } finally {
      this.running = false;
      if (this.pendingSync) {
        const msg = this.pendingSync;
        this.pendingSync = null;
        this.applySync(msg);
        return;
      }
      if (this.fastLeft === 0 && instantMode) {
        setInstantMode(false);
        fullRender(currentPlayer(), currentPhase, { instant: true });
        refreshTurnView();
      }
    }
  },

  // ── Host ──
  createRoom(name) {
    this.reset();
    this.mode = 'host';
    this.name = cleanName(name) || 'Host';
    this.cid  = clientId();
    this.room = {
      hostCid: this.cid,
      seats: { red: { cid: this.cid, name: this.name, online: true }, blue: null, green: null, yellow: null },
      enemies: { ...DEFAULT_ENEMIES },
      started: false,
    };
    this.openHostPeer(5);
  },

  openHostPeer(triesLeft) {
    this.code = randomCode();
    const peer = this.peer = makePeer(ROOM_PREFIX + this.code);
    Lobby.status('Opening the room…');
    peer.on('open', () => { Lobby.status(''); Lobby.showRoom(); });
    peer.on('connection', conn => this.hostAccept(conn));
    peer.on('disconnected', () => { if (this.peer === peer && !peer.destroyed) peer.reconnect(); });
    peer.on('error', err => {
      if (this.peer !== peer) return;
      if (err.type === 'unavailable-id' && triesLeft > 0) { peer.destroy(); this.openHostPeer(triesLeft - 1); return; }
      if (err.type === 'peer-unavailable') return; // a guest vanished mid-handshake
      Lobby.status(`Could not open a room (${err.type || err}). Check your connection and try again.`, true);
    });
  },

  hostAccept(conn) {
    conn.on('data', msg => this.hostHandle(conn, msg));
    conn.on('close', () => this.hostDrop(conn));
    conn.on('error', () => this.hostDrop(conn));
  },

  hostHandle(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.k === 'hello') {
      if (msg.v !== NET_VERSION) { conn.send({ k: 'error', msg: 'Different game version: reload the page.' }); return; }
      const cid  = typeof msg.cid === 'string' ? msg.cid.slice(0, 40) : '';
      const name = cleanName(msg.name) || 'Player';
      if (!cid || cid === this.cid) return;
      const old = this.conns.get(cid);
      if (old && old !== conn) old.close();
      conn.cid = cid;
      this.conns.set(cid, conn);

      let seated = SEAT_COLORS.find(c => this.room.seats[c] && this.room.seats[c].cid === cid);
      if (!seated && !this.room.started) {
        seated = SEAT_COLORS.find(c => !this.room.seats[c]);
        if (seated) this.room.seats[seated] = { cid, name, online: true };
      }
      if (seated) Object.assign(this.room.seats[seated], { online: true, ...(this.room.started ? {} : { name }) });

      if (this.room.started) conn.send({ k: 'sync', room: this.room, config: this.config, actions: this.actions });
      this.roomChanged();
      if (seated && this.room.started) addLog(`${nameTag(seated)} is back`, 'log-muted');
      return;
    }
    const cid = conn.cid;
    if (!cid || this.conns.get(cid) !== conn) return; // must say hello first

    if (msg.k === 'sit' && !this.room.started && SEAT_COLORS.includes(msg.color) && !this.room.seats[msg.color]) {
      const from = SEAT_COLORS.find(c => this.room.seats[c] && this.room.seats[c].cid === cid);
      if (!from) return;
      this.room.seats[msg.color] = this.room.seats[from];
      this.room.seats[from] = null;
      this.roomChanged();
    } else if (msg.k === 'act' && this.room.started) {
      this.enqueue({ a: msg.a, from: cid });
    } else if (msg.k === 'peek' && this.room.started && !this.running && this.cidControls(cid, currentPlayer())) {
      for (const [other, c] of this.conns) if (other !== cid) c.send({ k: 'peek', p: msg.p });
      applyPeek(msg.p);
    } else if (msg.k === 'resync' && this.room.started) {
      conn.send({ k: 'sync', room: this.room, config: this.config, actions: this.actions });
    }
  },

  hostDrop(conn) {
    if (!conn.cid || this.conns.get(conn.cid) !== conn) return;
    this.conns.delete(conn.cid);
    const color = SEAT_COLORS.find(c => this.room.seats[c] && this.room.seats[c].cid === conn.cid);
    if (color) {
      if (this.room.started) {
        this.room.seats[color].online = false;
        addLog(`${nameTag(color)} lost connection — the host can play for them`, 'log-warn');
      } else {
        this.room.seats[color] = null; // left the lobby: free the seat
      }
    }
    this.roomChanged();
  },

  // Seats or enemies changed: tell everyone, redraw
  roomChanged() {
    this.broadcast({ k: 'room', room: this.room });
    this.onRoom();
  },

  hostSit(color) {
    if (this.room.started || this.room.seats[color]) return;
    const from = SEAT_COLORS.find(c => this.room.seats[c] && this.room.seats[c].cid === this.cid);
    this.room.seats[color] = from ? this.room.seats[from] : { cid: this.cid, name: this.name, online: true };
    if (from) this.room.seats[from] = null;
    this.roomChanged();
  },

  toggleEnemy(id) {
    if (this.mode !== 'host' || this.room.started) return;
    this.room.enemies[id] = !this.room.enemies[id];
    this.roomChanged();
  },

  seatedColors() { return SEAT_COLORS.filter(c => this.room.seats[c]); },

  startOnline() {
    if (this.mode !== 'host' || this.seatedColors().length < 2) return;
    const players = this.seatedColors();
    this.config = {
      seed: newSeed(),
      players,
      enemies: { ...this.room.enemies },
      names: Object.fromEntries(players.map(c => [c, this.room.seats[c].name])),
    };
    this.room.started = true;
    this.actions = [];
    this.queue = [];
    this.broadcast({ k: 'start', config: this.config, room: this.room });
    Lobby.hide();
    startGame(this.config);
  },

  backToLobby() {
    if (this.mode !== 'host') return;
    this.room.started = false;
    for (const c of SEAT_COLORS) {
      const s = this.room.seats[c];
      if (s && !s.online) this.room.seats[c] = null; // absent players give up their seat
    }
    this.roomChanged();
    Lobby.showRoom();
  },

  broadcast(msg) {
    for (const c of this.conns.values()) if (c.open) c.send(msg);
  },

  // ── Guest ──
  joinRoom(code, name) {
    this.reset();
    this.mode = 'guest';
    this.name = cleanName(name) || 'Player';
    this.cid  = clientId();
    this.code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    Lobby.status(`Joining room ${this.code}…`);

    const peer = this.peer = makePeer(null);
    peer.on('open', () => {
      const conn = this.hostConn = peer.connect(ROOM_PREFIX + this.code, { reliable: true, serialization: 'json' });
      conn.on('open', () => { Lobby.status(''); conn.send({ k: 'hello', v: NET_VERSION, cid: this.cid, name: this.name }); });
      conn.on('data', msg => this.guestHandle(msg));
      conn.on('close', () => this.lostHost());
      conn.on('error', () => this.lostHost());
    });
    peer.on('disconnected', () => { if (this.peer === peer && !peer.destroyed) peer.reconnect(); });
    peer.on('error', err => {
      if (this.peer !== peer) return;
      if (err.type === 'peer-unavailable') Lobby.status(`Room ${this.code} was not found. Check the code; the host must keep their page open.`, true);
      else Lobby.status(`Could not connect (${err.type || err}).`, true);
    });
  },

  guestHandle(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.k === 'room') {
      this.room = msg.room;
      this.onRoom();
    } else if (msg.k === 'start') {
      this.room = msg.room;
      this.config = msg.config;
      this.queue = [];
      this.nextN = 0;
      this.fastLeft = 0;
      Lobby.hide();
      startGame(this.config);
    } else if (msg.k === 'sync') {
      if (this.running) { this.pendingSync = msg; this.queue = []; return; } // after the current animation
      this.applySync(msg);
    } else if (msg.k === 'act') {
      if (msg.n !== this.nextN) { if (msg.n > this.nextN) this.send({ k: 'resync' }); return; }
      this.nextN++;
      this.enqueue({ a: msg.a });
    } else if (msg.k === 'peek') {
      if (!this.running && this.queue.length === 0) applyPeek(msg.p);
    } else if (msg.k === 'error') {
      Lobby.status(String(msg.msg), true);
    }
  },

  // Start the game over from its seed and fast-forward through every action so far
  applySync(msg) {
    this.room = msg.room;
    this.config = msg.config;
    this.queue = msg.actions.map(a => ({ a }));
    this.nextN = msg.actions.length;
    this.fastLeft = msg.actions.length;
    Lobby.hide();
    setInstantMode(this.fastLeft > 0);
    startGame(this.config);
    this.pump();
  },

  lostHost() {
    if (this.mode !== 'guest' || !this.hostConn) return;
    this.hostConn = null;
    Lobby.showMessage('Connection to the host was lost.', 'The host may have closed the page. You can try to rejoin.', true);
  },

  send(msg) {
    if (this.hostConn && this.hostConn.open) this.hostConn.send(msg);
  },

  guestSit(color) { this.send({ k: 'sit', color }); },

  // Lobby/scoreboard redraw after a room update
  onRoom() {
    if (!this.room) return;
    if (this.room.started) {
      renderScoreRows();
      refreshTurnView(); // the host may now stand in for someone who dropped
    } else {
      Lobby.showRoom();
    }
  },

  // ── Leaving ──
  reset() {
    if (this.peer) { try { this.peer.destroy(); } catch (e) { /* already gone */ } }
    this.peer = null;
    this.hostConn = null;
    this.conns = new Map();
    this.room = null;
    this.config = null;
    this.actions = [];
    this.queue = [];
    this.nextN = 0;
    this.fastLeft = 0;
    this.pendingSync = null;
    this.mode = 'local';
    setInstantMode(false);
  },

  leave() {
    this.reset();
  },
};
