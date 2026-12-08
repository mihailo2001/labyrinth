// Plays many random local games and checks the rules hold:
//   node tests/simulate.js [games]
// Checks: tile/apple invariants every action; every game ends; the push hints
// and the danger marks predict exactly what then happens.
const { loadGame, randomAction } = require('./harness');

const GAMES = +process.argv[2] || 40;
const g = loadGame();
const tick = () => new Promise(r => setImmediate(r));

(async () => {
  let wins = 0, pushChecks = 0, moveChecks = 0;
  const fail = msg => { console.error('FAIL:', msg); process.exit(1); };

  for (let n = 0; n < GAMES; n++) {
    const players = ['red', 'blue', 'green', 'yellow'].slice(0, 2 + (n % 3));
    g.startGame({
      seed: g.newSeed(), players, names: {},
      enemies: { minotaur: n % 4 !== 3, harpy: n % 5 !== 4, medusa: n % 2 === 0, lamia: n % 3 === 0 },
    });
    let steps = 0;
    while (!g.gameOver) {
      if (++steps > 20000) fail('game did not end');
      g.checkInvariants();
      const id = g.currentPlayer();
      const a = randomAction(g);

      if (a.t === 'push') {
        const all = g.analyzeAllPushes(id);
        const predicted = all.byRotation[a.rot].get(`${a.type}-${a.index}-${a.dir}`);
        const before = g.logs.length;
        const posBefore = Object.fromEntries(g.getPlayerIds().map(p => [p, [...g.getPlayerPos(p)]]));
        g.userAct(a);
        while (g.busy || g.Net.running) await tick();
        pushChecks++;
        if (g.currentPlayer() === id && g.currentPhase === 'move') {
          // Only the push happened: nobody may have jumped across the board
          for (const p of g.getPlayerIds()) {
            const [r0, c0] = posBefore[p], [r1, c1] = g.getPlayerPos(p);
            if (Math.abs(r1 - r0) + Math.abs(c1 - c0) > 1) fail(`push moved ${p} from ${r0},${c0} to ${r1},${c1}`);
          }
        }
        if (g.gameOver) continue;
        const walled = g.logs.slice(before).some(l => l.includes('walled in'));
        if (predicted.petrified || walled) continue; // turn already moved on
        if (g.currentPlayer() !== id || g.currentPhase !== 'move') fail('push: unexpected phase');
        const key = x => x.map(p => p.join(',')).sort().join(';');
        if (key(g.getReachable(id)) !== key(predicted.reach)) fail('push hint: reach differs');
      } else {
        const outcome = g.computeOutcomes(id, [[a.r, a.c]]).get(`${a.r},${a.c}`);
        const held = g.getCollectedCount(id);
        const before = g.logs.length;
        g.userAct(a);
        while (g.busy || g.Net.running) await tick();
        moveChecks++;
        const caught = g.logs.slice(before).some(l => l.includes('caught ' + id) || l.startsWith(id + ' met'));
        if (!outcome.wins && !!outcome.caughtBy !== caught) fail(`move hint: predicted ${outcome.caughtBy}, caught=${caught}`);
        if (outcome.wins && !g.gameOver) fail('move hint: predicted a win');
        void held;
      }
    }
    wins++;
  }
  console.log(`ok: ${wins} games, ${pushChecks} pushes and ${moveChecks} moves checked against the hints`);
})().catch(e => { console.error(e); process.exit(1); });
