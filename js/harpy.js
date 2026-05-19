// ─── Harpy init ──────────────────────────────────────────────────────────────
// Pick the board cell that maximises min-Manhattan-distance to all player homes
// and to the Minotaur, so the Harpy never spawns near a player.
function initHarpy() {
  const [mr, mc] = getMinotaurPos();
  let bestPos   = [7, 7];
  let bestScore = -1;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (PLAYER_DEFS.some(p => p.homePos[0] === r && p.homePos[1] === c)) continue;
      if (r === mr && c === mc) continue;
      if (getTile(r, c).item) continue;

      let minDist = Math.abs(r - mr) + Math.abs(c - mc); // distance to minotaur
      for (const p of PLAYER_DEFS) {
        minDist = Math.min(minDist, Math.abs(r - p.homePos[0]) + Math.abs(c - p.homePos[1]));
      }

      if (minDist > bestScore) { bestScore = minDist; bestPos = [r, c]; }
    }
  }

  setHarpyPos(bestPos);
}

// Returns true if [r, c] is orthogonally adjacent to the Harpy's current tile.
// Used by game.js to decide whether to trigger the Harpy this turn.
function isAdjacentToHarpy(r, c) {
  const [hr, hc] = getHarpyPos();
  return MOVE_DIRS.some(({ dr, dc }) => hr + dr === r && hc + dc === c);
}

// ─── Harpy AI ────────────────────────────────────────────────────────────────
// After every player turn the Harpy:
//   1. Finds the nearest alive player (Manhattan distance, via players.js)
//   2. Takes up to 2 steps toward that player
//   3. Each step: moves to the adjacent cell (N/E/S/W) that minimises distance
//      — walls are IGNORED; the Harpy flies freely
//   4. Eliminates any player on a tile it enters (start tile excluded)

// One greedy step ignoring walls: returns the adjacent [row,col] that brings
// the Harpy closest to [targetR, targetC], or null if already at target.
function harpyStep(r, c, targetR, targetC) {
  // Prefer the axis with the larger gap (cleaner diagonal approach)
  const dRow = targetR - r;
  const dCol = targetC - c;

  // Build a priority-ordered list of candidate directions
  const preferred = [];
  if (Math.abs(dRow) >= Math.abs(dCol)) {
    if (dRow > 0) preferred.push('S'); else if (dRow < 0) preferred.push('N');
    if (dCol > 0) preferred.push('E'); else if (dCol < 0) preferred.push('W');
  } else {
    if (dCol > 0) preferred.push('E'); else if (dCol < 0) preferred.push('W');
    if (dRow > 0) preferred.push('S'); else if (dRow < 0) preferred.push('N');
  }

  for (const dir of preferred) {
    const { dr, dc } = MOVE_DIRS.find(d => d.dir === dir);
    const nr = r + dr;
    const nc = c + dc;
    if (isInBounds(nr, nc)) return [nr, nc];
  }
  return null; // already on target or completely at board edge (not possible for 8x8 interior)
}

function moveHarpy() {
  if (getAlivePlayers().length === 0) return;

  const [hr0, hc0] = getHarpyPos();
  const targetId   = findNearestPlayerFrom(hr0, hc0);
  if (!targetId) return;

  const targetPos = getPlayerPos(targetId);
  if (!targetPos) return;

  const [tr, tc] = targetPos;
  const visited  = [];
  let [hr, hc]   = [hr0, hc0];

  for (let step = 0; step < 2; step++) {
    if (hr === tr && hc === tc) break; // already on target
    const next = harpyStep(hr, hc, tr, tc);
    if (!next) break;
    [hr, hc] = next;
    visited.push([hr, hc]);
  }

  setHarpyPos([hr, hc]);

  const toEliminate = [];
  for (const [r, c] of visited) {
    for (const id of getAlivePlayers()) {
      const pos = getPlayerPos(id);
      if (pos && pos[0] === r && pos[1] === c) toEliminate.push(id);
    }
  }
  for (const id of toEliminate) eliminatePlayer(id);
}
