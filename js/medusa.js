// ─── Medusa AI ─────────────────────────────────────────────────────────────────
// Medusa is stationary. After every player move she:
//   1. Rotates to face the nearest alive player (BFS first-step direction)
//   2. Fires her gaze in that direction — it bounces 90° off CORNER (L-shaped)
//      tiles; STRAIGHT and T tiles are passed through straight.
//   3. Every player in the gaze path is petrified and skips their next turn.
// Killing Medusa: a player must move to her tile from the tile directly behind her
//   (the tile one step opposite to her facing direction).

// BFS from Medusa — returns the first-step direction toward the nearest alive player.
function computeMedusaFacing() {
  const [mr, mc] = getMedusaPos();

  // Can the gaze travel at least one step in this direction from Medusa's position?
  function canGaze(dir) {
    const { dr, dc } = MOVE_DIRS.find(d => d.dir === dir);
    const nr = mr + dr, nc = mc + dc;
    return isInBounds(nr, nc) && !!(getTile(nr, nc).openSides & DIR[DIR_OPPOSITE[dir]]);
  }

  const playerCells = new Set();
  for (const id of getAlivePlayers()) {
    const pos = getPlayerPos(id);
    if (pos) playerCells.add(`${pos[0]},${pos[1]}`);
  }

  if (playerCells.size > 0) {
    const visited = new Set();
    visited.add(`${mr},${mc}`);
    const queue = [{ r: mr, c: mc, firstDir: null }];

    while (queue.length > 0) {
      const { r, c, firstDir } = queue.shift();

      if (firstDir !== null && playerCells.has(`${r},${c}`)) {
        return firstDir; // BFS guarantees this direction is passable
      }

      for (const { dir, dr, dc } of MOVE_DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        if (!isInBounds(nr, nc)) continue;
        const key = `${nr},${nc}`;
        if (visited.has(key)) continue;
        const fromSides = (r === mr && c === mc) ? 15 : getTile(r, c).openSides;
        if ((fromSides & DIR[dir]) && (getTile(nr, nc).openSides & DIR[DIR_OPPOSITE[dir]])) {
          visited.add(key);
          queue.push({ r: nr, c: nc, firstDir: firstDir || dir });
        }
      }
    }
  }

  // No reachable player — keep current facing if open, else cycle to first open direction.
  // If all 4 sides blocked, keep current (gaze will be empty this round).
  if (canGaze(getMedusaFacing())) return getMedusaFacing();
  for (const { dir } of MOVE_DIRS) {
    if (canGaze(dir)) return dir;
  }
  return getMedusaFacing();
}

// Trace the gaze beam from Medusa's position in her facing direction.
// Bounces 90° when entering a CORNER tile (uses the other open side as exit).
// Returns [[r,c], ...] of every tile the beam passes through.
function computeGaze() {
  const [mr, mc] = getMedusaPos();
  let r = mr;
  let c = mc;
  let dir = getMedusaFacing();
  const gazeTiles = [];
  const visited = new Set();
  visited.add(`${r},${c}`);

  while (true) {
    const { dr, dc } = MOVE_DIRS.find(d => d.dir === dir);
    const nr = r + dr;
    const nc = c + dc;

    if (!isInBounds(nr, nc)) break;
    const key = `${nr},${nc}`;
    if (visited.has(key)) break; // loop guard against closed mirror rings

    const fromSidesG = (r === mr && c === mc) ? 15 : getTile(r, c).openSides;
    if (!(fromSidesG & DIR[dir]) || !(getTile(nr, nc).openSides & DIR[DIR_OPPOSITE[dir]])) break;

    r = nr; c = nc;
    visited.add(key);
    gazeTiles.push([r, c]);

    const tile = getTile(r, c);
    if (tile.shape === 'CORNER') {
      // Entry side of this CORNER tile = opposite of travel direction
      const entryBit = DIR[DIR_OPPOSITE[dir]];
      // The other open side is the exit
      const exitBits = tile.openSides & ~entryBit;
      let newDir = null;
      for (const [name, bit] of Object.entries(DIR)) {
        if (exitBits & bit) { newDir = name; break; }
      }
      if (!newDir) break; // shouldn't happen on a valid CORNER
      dir = newDir;
    }
    // STRAIGHT and T tiles: gaze continues in the same direction;
    // the next passable() check handles any wall on the far side.
  }

  return gazeTiles;
}

// Reorient Medusa and refresh the petrified-player set.
// Call after every player move (and after board pushes).
function updateMedusa() {
  if (!isMedusaActive()) return;

  setMedusaFacing(computeMedusaFacing());

  const gazeSet = new Set(computeGaze().map(([r, c]) => `${r},${c}`));

  for (const id of getAlivePlayers()) {
    const pos = getPlayerPos(id);
    setPetrified(id, pos ? gazeSet.has(`${pos[0]},${pos[1]}`) : false);
  }
}

// Returns the current gaze tiles for rendering (state must already be updated).
function getGazeTiles() {
  if (!isMedusaActive()) return [];
  return computeGaze();
}

// Call after a player moves onto Medusa's tile.
// prevPos: [r,c] where the player started this turn.
// Returns 'killed_medusa' | 'eliminated' | null (didn't land on Medusa).
function checkMedusaCollision(playerId, prevPos, newPos) {
  if (!isMedusaActive()) return null;
  const [mr, mc] = getMedusaPos();
  if (newPos[0] !== mr || newPos[1] !== mc) return null;

  // The tile directly behind Medusa (one step in the direction opposite her gaze)
  const { dr, dc } = MOVE_DIRS.find(d => d.dir === getMedusaFacing());
  const behindR = mr - dr;
  const behindC = mc - dc;

  if (prevPos[0] === behindR && prevPos[1] === behindC) {
    return 'killed_medusa'; // player crept up from blind spot
  }
  return 'eliminated'; // walked into her gaze at point-blank
}

// Place Medusa as far from player homes, Minotaur, and Harpy as possible.
function initMedusa() {
  const [minR, minC] = getMinotaurPos();
  const [hiR,  hiC ] = getHarpyPos();
  let bestPos   = [4, 4];
  let bestScore = -1;

  for (let r = 3; r <= 5; r++) {
    for (let c = 3; c <= 5; c++) {
      if (PLAYER_DEFS.some(p => p.homePos[0] === r && p.homePos[1] === c)) continue;
      if (r === minR && c === minC) continue;
      if (r === hiR  && c === hiC)  continue;
      if (getTile(r, c).item) continue;

      let minDist = Math.min(
        Math.abs(r - minR) + Math.abs(c - minC),
        Math.abs(r - hiR)  + Math.abs(c - hiC)
      );
      for (const p of PLAYER_DEFS) {
        minDist = Math.min(minDist,
          Math.abs(r - p.homePos[0]) + Math.abs(c - p.homePos[1]));
      }

      if (minDist > bestScore) { bestScore = minDist; bestPos = [r, c]; }
    }
  }

  setMedusaPos(bestPos);
  setMedusaFacing('S');
  clearPetrified();
}
