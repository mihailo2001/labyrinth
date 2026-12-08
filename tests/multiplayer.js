// Plays online games between a host and two guests over an in-memory stand-in
// for PeerJS, and checks every player ends up with the very same game:
//   node tests/multiplayer.js [games]
// Also covers: a guest dropping mid-game (the host plays for them) and
// rejoining (fast-forward from the action list), and cheating guests (moves
// out of turn, illegal moves) being ignored by the host.
const { loadGame, randomAction } = require('./harness');

const GAMES = +process.argv[2] || 4;
const tick = () => new Promise(r => setTimeout(r, 0));

// ── Fake PeerJS: peers on one in-memory bus; messages arrive async and in order ──
class Emitter {
  constructor() { this.handlers = {}; }
  on(ev, f) { (this.handlers[ev] ||= []).push(f); return this; }
  emit(ev, ...args) { for (const f of this.handlers[ev] || []) f(...args); }
}
const bus = new Map();
let peerSeq = 0;
class FakeConn extends Emitter {
  constructor() { super(); this.open = false; this.other = null; }
  send(msg) {
    if (!this.open) return;
    const data = JSON.parse(JSON.stringify(msg)); // like the wire
    const other = this.other;
    setTimeout(() => { if (other.open) other.emit('data', data); }, 0);
  }
  close() {
    if (!this.open) return;
    this.open = this.other.open = false;
    setTimeout(() => { this.emit('close'); this.other.emit('close'); }, 0);
  }
}
class FakePeer extends Emitter {
  constructor(id) {
    super();
    this.id = id || 'peer-' + (++peerSeq);
    this.conns = [];
    this.destroyed = false;
    setTimeout(() => {
      if (bus.has(this.id)) { this.emit('error', { type: 'unavailable-id' }); return; }
      bus.set(this.id, this);
      this.emit('open', this.id);
    }, 0);
  }
  connect(target) {
    const a = new FakeConn(), b = new FakeConn();
    a.other = b; b.other = a;
    this.conns.push(a);
    setTimeout(() => {
      const host = bus.get(target);
      if (!host) { this.emit('error', { type: 'peer-unavailable' }); return; }
      host.conns.push(b);
      a.open = b.open = true;
      host.emit('connection', b);
      a.emit('open'); b.emit('open');
    }, 0);
    return a;
  }
  reconnect() {}
  destroy() {
    this.destroyed = true;
    bus.delete(this.id);
    for (const c of this.conns) c.close();
  }
}

const fail = msg => { console.error('FAIL:', msg); process.exit(1); };
async function until(cond, what, limit = 20000) {
  for (let i = 0; i < limit; i++) { if (cond()) return; await tick(); }
  fail('timed out waiting for ' + what);
}
const settled = cs => cs.every(c => !c.busy && !c.Net.running && c.Net.queue.length === 0);

(async () => {
  const host = loadGame(), g1 = loadGame(), g2 = loadGame();
  const all = [host, g1, g2];
  for (const c of all) { c.setMakePeer(id => new FakePeer(id)); c.setHints(false); } // hints: see simulate.js

  host.Net.createRoom('Ana');
  await until(() => host.Net.code && bus.has('labyrinth-mj-room-' + host.Net.code), 'room to open');
  const code = host.Net.code;
  g1.Net.joinRoom(code, 'Bojan');
  g2.Net.joinRoom(code, '<b>Ceca</b>');
  await until(() => host.Net.seatedColors().length === 3 && g2.Net.room && g2.Net.room.seats.green, 'guests to sit');
  if (g1.Net.room.seats.blue.name !== 'Bojan') fail('guest name not in seat');

  // Joining a missing room reports it
  const lost = loadGame();
  lost.setMakePeer(id => new FakePeer(id));
  lost.Net.joinRoom('ZZZZZ', 'X');
  await until(() => !lost.Net.hostConn || !lost.Net.hostConn.open, 'missing room');

  let drops = 0, cheats = 0, actions = 0;
  for (let n = 0; n < GAMES; n++) {
    host.Net.room.enemies = { minotaur: true, harpy: n % 2 === 0, medusa: n % 2 === 1, lamia: n % 3 !== 2 };
    host.Net.startOnline();
    await until(() => all.every(c => c.Net.config && c.Net.config.seed === host.Net.config.seed && settled([c])), 'start');
    if (new Set(all.map(c => c.state)).size !== 1) fail('boards differ at start');

    let dropped = false, steps = 0;
    while (!host.gameOver) {
      if (++steps > 40000) fail('game did not end');
      const live = dropped ? [host, g1] : all;
      await until(() => settled(live) && live.every(c => c === host || c.Net.nextN === host.Net.actions.length), 'actions to settle');
      if (host.gameOver) break;

      // Everyone must agree after every action
      const states = live.map(c => c.state);
      if (new Set(states).size !== 1) {
        const parsed = states.map(x => JSON.parse(x));
        for (const k of Object.keys(parsed[0])) {
          const v = parsed.map(p => JSON.stringify(p[k]));
          if (new Set(v).size > 1) console.error(k, v.map(x => x.slice(0, 300)));
        }
        fail(`desync after ${actions} actions in game ${n}`);
      }
      host.checkInvariants();

      // Midway through, the green guest drops; later they rejoin
      if (n === 1 && steps === 60 && !dropped) {
        g2.Net.peer.destroy();
        g2.Net.hostConn = null;
        await until(() => host.Net.room.seats.green && !host.Net.room.seats.green.online, 'drop noticed');
        dropped = true; drops++;
        continue;
      }
      if (dropped && steps === 140) {
        g2.Net.joinRoom(code, '<b>Ceca</b>');
        await until(() => host.Net.room.seats.green.online && settled(all) && g2.state === host.state, 'rejoin and catch up');
        dropped = false;
        continue;
      }

      const players = dropped ? [host, g1] : all;
      const actor = players.find(c => c.isMyTurn());
      if (!actor) fail('nobody may play ' + host.currentPlayer());

      // Now and then a guest who is not on turn tries to sneak a move in
      const other = [g1, g2].find(c => c !== actor && !(dropped && c === g2));
      if (steps % 7 === 0 && other) {
        other.Net.send({ k: 'act', a: randomAction(host) });
        other.Net.send({ k: 'act', a: { t: 'move', r: 99, c: 0 } });
        cheats++;
      }
      const a = randomAction(actor);
      if (steps % 5 === 0 && a.t === 'push') actor.Net.peek({ t: 'hover', type: a.type, index: a.index, dir: a.dir, rot: a.rot });
      const before = host.Net.actions.length;
      actor.userAct(a);
      // Wait for the host to take it (the guest's click travels there first)
      for (let i = 0; i < 50 && host.Net.actions.length === before; i++) await tick();
      if (host.Net.actions.length === before) {
        console.error({ game: n, steps, dropped, actorIsHost: actor === host, actorValid: actor.isValidAction(a), hostValid: host.isValidAction(a),
          hostCur: host.currentPlayer(), actorCur: actor.currentPlayer(), open: actor.Net.hostConn && actor.Net.hostConn.open,
          seats: JSON.stringify(host.Net.room.seats), hostBusy: host.busy, running: host.Net.running });
        fail('host did not accept ' + JSON.stringify(a));
      }
      actions++;
    }
    if (dropped) { // the game ended while green was away: they come back to the result
      g2.Net.joinRoom(code, '<b>Ceca</b>');
      await until(() => host.Net.room.seats.green.online, 'late rejoin');
      dropped = false;
    }
    await until(() => settled(all) && all.every(c => c.gameOver && (c === host || c.Net.nextN === host.Net.actions.length)), 'game over everywhere');
    if (new Set(all.map(c => c.state)).size !== 1) fail('final boards differ');
  }

  // Names are shown via escaping, but must arrive unchanged
  if (host.Net.room.seats.green.name !== '<b>Ceca</b>') fail('name mangled');
  console.log(`ok: ${GAMES} online games, ${actions} actions, all 3 players in sync; ${drops} drop/rejoin, ${cheats} cheat attempts ignored`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
