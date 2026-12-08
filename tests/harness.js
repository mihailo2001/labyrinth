// Loads the game's rule files into an isolated VM context, with the drawing
// functions stubbed out, so games can be played headlessly in Node.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RULE_FILES = ['rng', 'tiles', 'board', 'push', 'players', 'minotaur', 'harpy',
                    'medusa', 'lamia', 'preview', 'game', 'net'];

const UI_STUBS = `
const PUSH_MS = 0, WALK_STEP_MS = 0, SLIDE_STEP_MS = 0, FLY_STEP_MS = 0, LAMIA_STEP_MS = 0;
const ENEMY_NAMES = { minotaur: 'Minotaur', harpy: 'Harpy', medusa: 'Medusa', lamia: 'Lamia' };
const ENEMY_SVGS = {};
const settings = { view: 'flat', hints: true, speed: 'normal' };
const cap = s => s[0].toUpperCase() + s.slice(1);
let logs = [];
let instantMode = false;
function setInstantMode(v) { instantMode = v; }
function wait() { return Promise.resolve(); }
function endHurry() {} function hurryUp() {}
function renderBoard() {} function renderSpare() {} function renderGaze() {} function renderTokens() {}
function highlightReachable() {} function clearHighlights() {} function markLegalArrows() {}
function clearArrowState() {} function renderRotationHints() {} function renderInfo() {}
function renderEnemyPanel() {} function renderScoreRows() {} function fullRender() {} function buildBoardDOM() {}
function clearLog() { logs = []; } function addLog(h) { logs.push(h); } function nameTag(id) { return id; }
function floatText() {}
async function animateTokenPath() {} async function animateTokenCharge() {}
async function animateDeath() {} async function animateCaught() {}
async function animatePush() { return () => {}; }
function clearPushPreview() {} function clearPathPreview() {} function previewPush() {} function showPathPreview() {}
function showWinner() {} function hideWinner() {}
const Lobby = { status() {}, showRoom() {}, hide() {}, showMessage(t) { lobbyMessage = t; }, visible() { return false; } };
let lobbyMessage = null;
`;

function loadGame(extra = {}) {
  const store = new Map();
  const ctx = {
    console, Math, Set, Map, Object, Array, JSON, Promise, Number, String, Date, setTimeout, clearTimeout,
    $: new Proxy(function () {}, { get: (t, k) => (k === 'length' ? 0 : ctx.$), apply: () => ctx.$ }),
    localStorage:   { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    sessionStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    ...extra,
  };
  vm.createContext(ctx);
  let src = '';
  for (const f of RULE_FILES) {
    src += fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8') + '\n';
    if (f === 'preview') src += UI_STUBS; // after the rules, before game/net use them
  }
  // Expose the script-scoped bindings the tests need
  src += `
    this.api = {
      get state() { return snapshotForCompare(); },
      get currentPhase() { return currentPhase; }, get gameOver() { return gameOver; }, get busy() { return busy; },
      get logs() { return logs; }, get lobbyMessage() { return lobbyMessage; },
      currentPlayer, isMyTurn, userAct, getLegalPushes, getReachable, getPath, startGame, isValidAction,
      analyzeAllPushes, computeOutcomes, getSpareTile, getPlayerPos, getPlayerIds, getCollectedCount,
      checkInvariants, newSeed, hasOwnApple: isOwnApple, setHints: v => { settings.hints = v; }, Net, setMakePeer: f => { makePeer = f; },
    };
    function snapshotForCompare() {
      return JSON.stringify({
        board: board.map(row => row.map(t => [t.shape, t.rotation, t.item])),
        spare: [spareTile.shape, spareTile.rotation],
        players: playerPositions, apples: collectedApples, current: currentPlayer(), phase: currentPhase,
        enemies: [minotaurPos, harpyPos, medusaPos, medusaFacing, lamiaPos, getLamiaRest(),
                  minotaurActive, harpyActive, medusaActive, lamiaActive, [...petrifiedPlayers].sort()],
        rng: getRngState(), gameOver, winner,
      });
    }
    function checkInvariants() {
      const seen = new Set(allTiles());
      if (seen.size !== 82) throw new Error('tile count ' + seen.size);
      let apples = 0;
      for (const t of seen) if (t.item && t.item.type === 'apple') apples++;
      let held = 0;
      for (const id of getPlayerIds()) held += getCollectedCount(id);
      if (apples + held !== 4 * getPlayerIds().length) throw new Error('apples ' + apples + '+' + held);
      const blocked = getBlockedByEnemies();
      for (const id of getPlayerIds()) if (blocked.has(getPlayerPos(id).join(','))) throw new Error('player on enemy: ' + id);
    }
  `;
  vm.runInContext(src, ctx);
  return ctx.api;
}

// Pick a random legal action for whoever is to move
function randomAction(g, rnd = Math.random) {
  const id = g.currentPlayer();
  if (g.currentPhase === 'push') {
    const L = g.getLegalPushes(id);
    const p = L[Math.floor(rnd() * L.length)];
    return { t: 'push', type: p.type, index: p.index, dir: p.dir, rot: Math.floor(rnd() * 4) };
  }
  const R = g.getReachable(id);
  const mine = R.filter(([r, c]) => g.hasOwnApple(id, r, c));
  const pool = mine.length && rnd() < 0.85 ? mine : R; // usually grab an apple in reach
  const [r, c] = pool[Math.floor(rnd() * pool.length)];
  return { t: 'move', r, c };
}

module.exports = { loadGame, randomAction };
