// ─── Player state ─────────────────────────────────────────────────────────────
// Positions live in board.js (playerPositions). Here we track score and alive status.
let collectedApples = { red: 0, blue: 0, green: 0, yellow: 0 };
let alivePlayers    = new Set();

const APPLES_TO_WIN = 4;

// BFS neighbour table — direction string maps to row/col deltas
const MOVE_DIRS = [
  { dir: 'N', dr: -1, dc:  0 },
  { dir: 'E', dr:  0, dc:  1 },
  { dir: 'S', dr:  1, dc:  0 },
  { dir: 'W', dr:  0, dc: -1 },
];

// ─── Reachability ─────────────────────────────────────────────────────────────

// BFS from the player's current position.
// Returns an array of [row, col] pairs for every cell the player can reach
// this turn (including the starting cell itself).
function getReachable(playerId) {
  const [startR, startC] = getPlayerPos(playerId);
  const visited = new Set();
  const queue   = [[startR, startC]];
  visited.add(`${startR},${startC}`);

  while (queue.length > 0) {
    const [r, c] = queue.shift();
    const current = getTile(r, c);

    for (const { dir, dr, dc } of MOVE_DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (!isInBounds(nr, nc)) continue;
      const key = `${nr},${nc}`;
      if (visited.has(key)) continue;
      if (passable(current, getTile(nr, nc), dir)) {
        visited.add(key);
        queue.push([nr, nc]);
      }
    }
  }

  return [...visited].map(k => k.split(',').map(Number));
}

// Quick check — is [targetRow, targetCol] reachable for this player?
function isReachable(playerId, targetRow, targetCol) {
  return getReachable(playerId).some(([r, c]) => r === targetRow && c === targetCol);
}

// ─── Movement & collection ────────────────────────────────────────────────────

// Move a player to [targetRow, targetCol] if reachable.
// Collects a matching apple automatically.
// Returns true on success, false if the target is unreachable.
function movePlayer(playerId, targetRow, targetCol) {
  if (!isReachable(playerId, targetRow, targetCol)) return false;

  setPlayerPos(playerId, [targetRow, targetCol]);

  const tile = getTile(targetRow, targetCol);
  if (tile.item && tile.item.type === 'apple' && tile.item.color === playerId) {
    collectedApples[playerId]++;
    tile.item = null;
  }

  return true;
}

// ─── Scoring & win condition ──────────────────────────────────────────────────

function getCollectedCount(playerId) {
  return collectedApples[playerId];
}

function decrementCollected(playerId) {
  if (collectedApples[playerId] > 0) collectedApples[playerId]--;
}

function hasWon(playerId) {
  return collectedApples[playerId] >= APPLES_TO_WIN;
}

// ─── Init ─────────────────────────────────────────────────────────────────────

// ─── Alive tracking ───────────────────────────────────────────────────────────

function eliminatePlayer(id) {
  alivePlayers.delete(id);
  removePlayerPos(id);
  setPetrified(id, false);
}

function isAlive(id)        { return alivePlayers.has(id); }
function getAlivePlayers()  { return [...alivePlayers]; }

// Nearest alive player from an arbitrary board position (used by enemy AIs)
function findNearestPlayerFrom(row, col) {
  let nearestId = null;
  let minDist   = Infinity;
  for (const id of getAlivePlayers()) {
    const pos = getPlayerPos(id);
    if (!pos) continue;
    const dist = Math.abs(pos[0] - row) + Math.abs(pos[1] - col);
    if (dist < minDist) { minDist = dist; nearestId = id; }
  }
  return nearestId;
}

// ─── Init ─────────────────────────────────────────────────────────────────────

function initPlayers() {
  collectedApples = { red: 0, blue: 0, green: 0, yellow: 0 };
  alivePlayers    = new Set(PLAYER_DEFS.map(p => p.id));
}
