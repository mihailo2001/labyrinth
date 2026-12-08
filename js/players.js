// ─── Player state ─────────────────────────────────────────────────────────────
// Positions live in board.js (playerPositions). Here we track the score.
let collectedApples = { red: 0, blue: 0, green: 0, yellow: 0 };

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
// Tiles occupied by the Minotaur or the Harpy block movement: a player can
// neither stop on them nor walk through them.
function getBlockedByEnemies() {
  const blocked = new Set();
  if (isMinotaurActive()) blocked.add(getMinotaurPos().join(','));
  if (isHarpyActive())    blocked.add(getHarpyPos().join(','));
  return blocked;
}

function getReachable(playerId) {
  const [startR, startC] = getPlayerPos(playerId);
  const blocked = getBlockedByEnemies();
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
      if (visited.has(key) || blocked.has(key)) continue;
      if (passable(current, getTile(nr, nc), dir)) {
        visited.add(key);
        queue.push([nr, nc]);
      }
    }
  }

  return [...visited].map(k => k.split(',').map(Number));
}

// Shortest walkable path from the player to [targetRow, targetCol], same rules
// as getReachable. Returns the cells entered (start excluded; [] if the target
// is the start) or null if unreachable. Used to animate the walk.
function getPath(playerId, targetRow, targetCol) {
  const [startR, startC] = getPlayerPos(playerId);
  if (startR === targetRow && startC === targetCol) return [];
  const blocked = getBlockedByEnemies();
  const parent  = new Map([[`${startR},${startC}`, null]]);
  const queue   = [[startR, startC]];

  while (queue.length > 0) {
    const [r, c] = queue.shift();
    for (const { dir, dr, dc } of MOVE_DIRS) {
      const nr = r + dr, nc = c + dc;
      if (!isInBounds(nr, nc)) continue;
      const key = `${nr},${nc}`;
      if (parent.has(key) || blocked.has(key)) continue;
      if (!passable(getTile(r, c), getTile(nr, nc), dir)) continue;
      parent.set(key, `${r},${c}`);
      if (nr === targetRow && nc === targetCol) {
        const path = [];
        for (let k = key; k !== `${startR},${startC}`; k = parent.get(k)) {
          path.unshift(k.split(',').map(Number));
        }
        return path;
      }
      queue.push([nr, nc]);
    }
  }
  return null;
}

// Quick check — is [targetRow, targetCol] reachable for this player?
function isReachable(playerId, targetRow, targetCol) {
  return getReachable(playerId).some(([r, c]) => r === targetRow && c === targetCol);
}

// ─── Movement & collection ────────────────────────────────────────────────────

// Move a player to [targetRow, targetCol] if reachable.
// Returns true on success, false if the target is unreachable.
function movePlayer(playerId, targetRow, targetCol) {
  if (!isReachable(playerId, targetRow, targetCol)) return false;

  setPlayerPos(playerId, [targetRow, targetCol]);
  return true;
}

// Pick up the player's own apple on their current tile. Returns true if collected.
function collectApple(playerId) {
  const [r, c] = getPlayerPos(playerId);
  const tile = getTile(r, c);
  if (tile.item && tile.item.type === 'apple' && tile.item.color === playerId) {
    collectedApples[playerId]++;
    tile.item = null;
    return true;
  }
  return false;
}

// ─── Scoring & win condition ──────────────────────────────────────────────────

function getCollectedCount(playerId) {
  return collectedApples[playerId];
}

function getCollectedSnapshot()  { return { ...collectedApples }; }
function restoreCollected(snap)  { collectedApples = { ...snap }; }

function hasWon(playerId) {
  return collectedApples[playerId] >= APPLES_TO_WIN;
}

// Take one collected apple from a player and drop it on a random empty movable
// tile, where it can be picked up again. Returns the drop [r, c], or null if
// the player had no apples.
function dropApple(playerId) {
  if (collectedApples[playerId] <= 0) return null;
  collectedApples[playerId]--;

  const candidates = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!isFixed(r, c) && getTile(r, c).item === null) candidates.push([r, c]);
    }
  }
  // 56 movable tiles, at most 16 apples: there is always room
  const [r, c] = candidates[Math.floor(Math.random() * candidates.length)];
  getTile(r, c).item = { type: 'apple', color: playerId };
  return [r, c];
}

// ─── Getting caught ───────────────────────────────────────────────────────────
// A caught player is not eliminated: they drop one collected apple (scattered
// back onto the board) and respawn on their home tile, un-petrified.
// Returns the drop position of the lost apple, or null if they had none.

function knockOut(playerId) {
  const dropped = dropApple(playerId);
  const home = PLAYER_DEFS.find(p => p.id === playerId).homePos;
  setPlayerPos(playerId, [...home]);
  setPetrified(playerId, false);
  return dropped;
}

function getPlayerIds() { return PLAYER_DEFS.map(p => p.id); }

// Nearest player from an arbitrary board position (used by enemy AIs)
function findNearestPlayerFrom(row, col) {
  let nearestId = null;
  let minDist   = Infinity;
  for (const id of getPlayerIds()) {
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
}
