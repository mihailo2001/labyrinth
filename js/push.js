// ─── Push directions ──────────────────────────────────────────────────────────
const PUSH_DIR = { LEFT: 'left', RIGHT: 'right', UP: 'up', DOWN: 'down' };

const PUSH_OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };

// Last executed push — used to block immediate reversal
let lastPush = null; // { type: 'row'|'col', index, dir }

// ─── Position helpers ─────────────────────────────────────────────────────────

// The tile that would fall off the board for a given push
function getExitPos(type, index, dir) {
  if (type === 'row' && dir === PUSH_DIR.LEFT)  return [index, 0];
  if (type === 'row' && dir === PUSH_DIR.RIGHT) return [index, BOARD_SIZE - 1];
  if (type === 'col' && dir === PUSH_DIR.UP)    return [0, index];
  /* col DOWN */                                return [BOARD_SIZE - 1, index];
}

// The position where the spare tile enters the board
function getEntryPos(type, index, dir) {
  if (type === 'row' && dir === PUSH_DIR.LEFT)  return [index, BOARD_SIZE - 1];
  if (type === 'row' && dir === PUSH_DIR.RIGHT) return [index, 0];
  if (type === 'col' && dir === PUSH_DIR.UP)    return [BOARD_SIZE - 1, index];
  /* col DOWN */                                return [0, index];
}

// ─── Validation ───────────────────────────────────────────────────────────────

function isReversePush(type, index, dir) {
  return lastPush !== null &&
         lastPush.type  === type  &&
         lastPush.index === index &&
         lastPush.dir   === PUSH_OPPOSITE[dir];
}

// Returns true if this push is legal for currentPlayerId.
// Rule: nobody may be pushed off the board, so a push is illegal while any
// player (the one pushing included) stands on the tile that would fall off.
// Players never wrap to the far side; with at most 4 players and 16 arrows
// there is always a legal push left.
function canPush(type, index, dir, currentPlayerId) {
  if (type === 'row' && !PUSHABLE_ROWS.includes(index)) return false;
  if (type === 'col' && !PUSHABLE_COLS.includes(index)) return false;
  if (isReversePush(type, index, dir)) return false;

  const [er, ec] = getExitPos(type, index, dir);
  for (const pos of Object.values(getAllPlayerPositions())) {
    if (pos[0] === er && pos[1] === ec) return false;
  }
  return true;
}

// ─── Execution ────────────────────────────────────────────────────────────────

// New position of a piece at `pos` after the given push. Pieces off the pushed
// line stay put; a piece on the exit tile wraps around to the entry tile
// (only enemies can be there: canPush keeps players off it).
function shiftWithPush(pos, type, index, dir) {
  let [r, c] = pos;
  if (type === 'row' && r === index) {
    c = (c + (dir === PUSH_DIR.LEFT ? -1 : 1) + BOARD_SIZE) % BOARD_SIZE;
  } else if (type === 'col' && c === index) {
    r = (r + (dir === PUSH_DIR.UP ? -1 : 1) + BOARD_SIZE) % BOARD_SIZE;
  }
  return [r, c];
}

// Execute a push. Mutates board and player positions.
// Returns true on success, false if the move is illegal.
function doPush(type, index, dir, currentPlayerId) {
  if (!canPush(type, index, dir, currentPlayerId)) return false;

  const [exitR, exitC]   = getExitPos(type, index, dir);
  const [entryR, entryC] = getEntryPos(type, index, dir);

  const exitingTile = board[exitR][exitC];

  // Slide all tiles in the row/col one step
  if (type === 'row') {
    if (dir === PUSH_DIR.LEFT) {
      for (let c = 0; c < BOARD_SIZE - 1; c++) board[index][c] = board[index][c + 1];
    } else {
      for (let c = BOARD_SIZE - 1; c > 0; c--) board[index][c] = board[index][c - 1];
    }
  } else {
    if (dir === PUSH_DIR.UP) {
      for (let r = 0; r < BOARD_SIZE - 1; r++) board[r][index] = board[r + 1][index];
    } else {
      for (let r = BOARD_SIZE - 1; r > 0; r--) board[r][index] = board[r - 1][index];
    }
  }

  // The spare enters at the free end; the ejected tile becomes the new spare.
  // A piece standing on the ejected tile wraps onto the freshly inserted one.
  board[entryR][entryC] = getSpareTile();
  setSpareTile(exitingTile);

  // Everything standing on the pushed row/col rides along with its tile
  for (const [id, pos] of Object.entries(getAllPlayerPositions())) {
    setPlayerPos(id, shiftWithPush(pos, type, index, dir));
  }
  setMinotaurPos(shiftWithPush(getMinotaurPos(), type, index, dir));
  setHarpyPos(shiftWithPush(getHarpyPos(), type, index, dir));
  setMedusaPos(shiftWithPush(getMedusaPos(), type, index, dir));
  setLamiaPos(shiftWithPush(getLamiaPos(), type, index, dir));

  lastPush = { type, index, dir };
  return true;
}

// ─── Queries ─────────────────────────────────────────────────────────────────

// All pushes currently legal for currentPlayerId (used by UI to highlight arrows)
function getLegalPushes(currentPlayerId) {
  const legal = [];
  for (const idx of PUSHABLE_ROWS) {
    for (const dir of [PUSH_DIR.LEFT, PUSH_DIR.RIGHT]) {
      if (canPush('row', idx, dir, currentPlayerId)) legal.push({ type: 'row', index: idx, dir });
    }
  }
  for (const idx of PUSHABLE_COLS) {
    for (const dir of [PUSH_DIR.UP, PUSH_DIR.DOWN]) {
      if (canPush('col', idx, dir, currentPlayerId)) legal.push({ type: 'col', index: idx, dir });
    }
  }
  return legal;
}

function resetLastPush() { lastPush = null; }
function getLastPush()   { return lastPush; }
function setLastPush(p)  { lastPush = p; }
