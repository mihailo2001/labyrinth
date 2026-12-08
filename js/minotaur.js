// ─── Minotaur AI ──────────────────────────────────────────────────────────────
// After every player turn the Minotaur:
//   1. Finds the nearest alive player (Manhattan distance)
//   2. Tries all 4 directions; picks the one whose slide endpoint is closest to target
//   3. Slides in that direction until hitting a wall (same wall rules as player BFS)
//   4. Catches every player on the tiles it passes through (start tile excluded)

// Simulate a straight slide from (r,c) in dir; returns final [row, col]
function simulateSlide(r, c, dir) {
  const { dr, dc } = MOVE_DIRS.find(d => d.dir === dir);
  let cr = r, cc = c;
  while (true) {
    const nr = cr + dr;
    const nc = cc + dc;
    if (!enemyCanEnter(nr, nc)) break;
    if (!passable(getTile(cr, cc), getTile(nr, nc), dir)) break;
    cr = nr; cc = nc;
  }
  return [cr, cc];
}

// Returns all tiles entered during the slide (start tile NOT included)
function slidePath(r, c, dir) {
  const { dr, dc } = MOVE_DIRS.find(d => d.dir === dir);
  const path = [];
  let cr = r, cc = c;
  while (true) {
    const nr = cr + dr;
    const nc = cc + dc;
    if (!enemyCanEnter(nr, nc)) break;
    if (!passable(getTile(cr, cc), getTile(nr, nc), dir)) break;
    cr = nr; cc = nc;
    path.push([cr, cc]);
  }
  return path;
}

// Pick the direction whose slide endpoint minimises Manhattan distance to target.
// Directions that don't move (wall immediately adjacent) are skipped.
function chooseMoveDir(targetRow, targetCol) {
  const [mr, mc] = getMinotaurPos();
  let bestDir  = null;
  let bestDist = Infinity;

  for (const { dir } of MOVE_DIRS) {
    const [fr, fc] = simulateSlide(mr, mc, dir);
    if (fr === mr && fc === mc) continue;           // can't move this way
    const dist = Math.abs(fr - targetRow) + Math.abs(fc - targetCol);
    if (dist < bestDist) { bestDist = dist; bestDir = dir; }
  }
  return bestDir; // null = completely walled in
}

// Main entry point — called by game.js after every player move
// Returns { path, caught } describing the move, or null if it stayed put.
function moveMinotaur() {
  const [mr, mc] = getMinotaurPos();
  const targetId = findNearestPlayerFrom(mr, mc);
  if (!targetId) return null;

  const targetPos = getPlayerPos(targetId);
  if (!targetPos) return null;

  const dir = chooseMoveDir(targetPos[0], targetPos[1]);
  if (!dir) return null;

  const path = slidePath(mr, mc, dir);
  if (path.length === 0) return null;

  setMinotaurPos(path[path.length - 1]);

  const caught = [];
  for (const [r, c] of path) {
    for (const id of getPlayerIds()) {
      const pos = getPlayerPos(id);
      if (pos && pos[0] === r && pos[1] === c) caught.push(id);
    }
  }
  return { path, caught };
}
