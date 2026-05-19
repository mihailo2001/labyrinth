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
// Rule: another player standing on the exit tile makes the push illegal.
// The current player standing on the exit tile is allowed — they wrap to entry.
function canPush(type, index, dir, currentPlayerId) {
  if (type === 'row' && !PUSHABLE_ROWS.includes(index)) return false;
  if (type === 'col' && !PUSHABLE_COLS.includes(index)) return false;
  if (isReversePush(type, index, dir)) return false;

  const [er, ec] = getExitPos(type, index, dir);
  for (const [id, pos] of Object.entries(getAllPlayerPositions())) {
    if (id !== currentPlayerId && pos[0] === er && pos[1] === ec) return false;
  }
  return true;
}

// ─── Execution ────────────────────────────────────────────────────────────────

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

  // Ejected tile wraps to the other side (circular rotation — no spare)
  board[entryR][entryC] = exitingTile;

  // Move players that were on the pushed row/col
  for (const [id, pos] of Object.entries(getAllPlayerPositions())) {
    let [r, c] = pos;
    let moved = false;

    if (type === 'row' && r === index) {
      c    += (dir === PUSH_DIR.LEFT ? -1 : 1);
      moved = true;
    } else if (type === 'col' && c === index) {
      r    += (dir === PUSH_DIR.UP ? -1 : 1);
      moved = true;
    }

    if (moved) {
      // Wrap-around (only reachable for the current player — others were blocked)
      if (c < 0)            c = BOARD_SIZE - 1;
      if (c >= BOARD_SIZE)  c = 0;
      if (r < 0)            r = BOARD_SIZE - 1;
      if (r >= BOARD_SIZE)  r = 0;
      setPlayerPos(id, [r, c]);
    }
  }

  // Move Minotaur if it was on the pushed row/col (same wrap logic as players)
  let [mr, mc] = getMinotaurPos();
  let minotaurMoved = false;
  if (type === 'row' && mr === index) {
    mc += (dir === PUSH_DIR.LEFT ? -1 : 1);
    minotaurMoved = true;
  } else if (type === 'col' && mc === index) {
    mr += (dir === PUSH_DIR.UP ? -1 : 1);
    minotaurMoved = true;
  }
  if (minotaurMoved) {
    if (mc < 0)           mc = BOARD_SIZE - 1;
    if (mc >= BOARD_SIZE) mc = 0;
    if (mr < 0)           mr = BOARD_SIZE - 1;
    if (mr >= BOARD_SIZE) mr = 0;
    setMinotaurPos([mr, mc]);
  }

  // Move Harpy if it was on the pushed row/col
  let [hr, hc] = getHarpyPos();
  let harpyMoved = false;
  if (type === 'row' && hr === index) {
    hc += (dir === PUSH_DIR.LEFT ? -1 : 1);
    harpyMoved = true;
  } else if (type === 'col' && hc === index) {
    hr += (dir === PUSH_DIR.UP ? -1 : 1);
    harpyMoved = true;
  }
  if (harpyMoved) {
    if (hc < 0)           hc = BOARD_SIZE - 1;
    if (hc >= BOARD_SIZE) hc = 0;
    if (hr < 0)           hr = BOARD_SIZE - 1;
    if (hr >= BOARD_SIZE) hr = 0;
    setHarpyPos([hr, hc]);
  }

  // Move Medusa if it was on the pushed row/col
  if (isMedusaActive()) {
    let [medr, medc] = getMedusaPos();
    let medMoved = false;
    if (type === 'row' && medr === index) {
      medc += (dir === PUSH_DIR.LEFT ? -1 : 1);
      medMoved = true;
    } else if (type === 'col' && medc === index) {
      medr += (dir === PUSH_DIR.UP ? -1 : 1);
      medMoved = true;
    }
    if (medMoved) {
      if (medc < 0)           medc = BOARD_SIZE - 1;
      if (medc >= BOARD_SIZE) medc = 0;
      if (medr < 0)           medr = BOARD_SIZE - 1;
      if (medr >= BOARD_SIZE) medr = 0;
      setMedusaPos([medr, medc]);
    }
  }

  // Move Lamia if it was on the pushed row/col
  if (isLamiaActive()) {
    let [lar, lac] = getLamiaPos();
    let lamiaMoved = false;
    if (type === 'row' && lar === index) {
      lac += (dir === PUSH_DIR.LEFT ? -1 : 1);
      lamiaMoved = true;
    } else if (type === 'col' && lac === index) {
      lar += (dir === PUSH_DIR.UP ? -1 : 1);
      lamiaMoved = true;
    }
    if (lamiaMoved) {
      if (lac < 0)           lac = BOARD_SIZE - 1;
      if (lac >= BOARD_SIZE) lac = 0;
      if (lar < 0)           lar = BOARD_SIZE - 1;
      if (lar >= BOARD_SIZE) lar = 0;
      setLamiaPos([lar, lac]);
    }
  }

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
