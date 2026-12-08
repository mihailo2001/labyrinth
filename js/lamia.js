// ─── Lamia AI ──────────────────────────────────────────────────────────────────
// Lamia targets the nearest player among those with the most collected apples.
// On reaching the target it steals 1 apple and scatters it to a random empty tile.
// If all alive players have 0 apples, Lamia sleeps for the turn.

function findLamiaTarget() {
  const alive = getPlayerIds();
  if (alive.length === 0) return null;

  let maxScore = 0;
  for (const id of alive) {
    const s = getCollectedCount(id);
    if (s > maxScore) maxScore = s;
  }
  if (maxScore === 0) return null; // everyone at 0 — sleep

  const targets = alive.filter(id => getCollectedCount(id) === maxScore);

  const [lr, lc] = getLamiaPos();
  let nearestId = null;
  let minDist   = Infinity;
  for (const id of targets) {
    const pos = getPlayerPos(id);
    if (!pos) continue;
    const dist = Math.abs(pos[0] - lr) + Math.abs(pos[1] - lc);
    if (dist < minDist) { minDist = dist; nearestId = id; }
  }
  return nearestId;
}

// BFS one step from Lamia toward [targetR, targetC] following wall rules.
// Returns [nextR, nextC] or null if unreachable.
function lamiaNextStep(targetR, targetC) {
  const [lr, lc] = getLamiaPos();
  if (lr === targetR && lc === targetC) return null;

  const visited = new Set();
  visited.add(`${lr},${lc}`);
  const queue = [{ r: lr, c: lc, firstStep: null }];

  while (queue.length > 0) {
    const { r, c, firstStep } = queue.shift();
    for (const { dir, dr, dc } of MOVE_DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (!enemyCanEnter(nr, nc)) continue;
      const key = `${nr},${nc}`;
      if (visited.has(key)) continue;
      if (!passable(getTile(r, c), getTile(nr, nc), dir)) continue;
      visited.add(key);
      const step = firstStep || [nr, nc];
      if (nr === targetR && nc === targetC) return step;
      queue.push({ r: nr, c: nc, firstStep: step });
    }
  }
  return null;
}

// After a theft Lamia rests for one full round, so she can't drain the same
// player every turn while sharing their tile.
let lamiaRestTurns = 0;

// Returns the [r, c] where the stolen apple landed (or null if none was taken).
function stealFromPlayer(playerId) {
  const dropped = dropApple(playerId);
  if (dropped) lamiaRestTurns = PLAYER_ORDER.length;
  return dropped;
}

// Returns { path, victim, droppedAt } describing the turn, or null if she idled.
function moveLamia() {
  if (!isLamiaActive()) return null;
  if (lamiaRestTurns > 0) { lamiaRestTurns--; return null; }

  const targetId = findLamiaTarget();
  if (!targetId) return null; // sleeping — all players at 0

  const targetPos = getPlayerPos(targetId);
  if (!targetPos) return null;
  const [tr, tc] = targetPos;

  const [lr, lc] = getLamiaPos();
  const path = [];
  if (lr !== tr || lc !== tc) {
    const step = lamiaNextStep(tr, tc);
    if (!step) return null;
    setLamiaPos(step);
    path.push(step);
  }

  const [nr, nc] = getLamiaPos();
  if (nr === tr && nc === tc) {
    const droppedAt = stealFromPlayer(targetId);
    if (droppedAt) return { path, victim: targetId, droppedAt };
  }
  return { path, victim: null, droppedAt: null };
}

// Place Lamia on the movable tile that maximises min-Manhattan-distance
// from all player homes, Minotaur, Harpy, and Medusa. Never on a coin.
function initLamia() {
  const [minR, minC] = getMinotaurPos();
  const [hiR,  hiC]  = getHarpyPos();
  const [medR, medC] = getMedusaPos();
  let bestPos   = [1, 7];
  let bestScore = -1;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (isFixed(r, c)) continue;
      if (PLAYER_DEFS.some(p => p.homePos[0] === r && p.homePos[1] === c)) continue;
      if (r === minR && c === minC) continue;
      if (r === hiR  && c === hiC)  continue;
      if (r === medR && c === medC) continue;
      if (getTile(r, c).item) continue;

      let minDist = Math.min(
        Math.abs(r - minR) + Math.abs(c - minC),
        Math.abs(r - hiR)  + Math.abs(c - hiC)
      );
      for (const p of PLAYER_DEFS) {
        minDist = Math.min(minDist, Math.abs(r - p.homePos[0]) + Math.abs(c - p.homePos[1]));
      }

      if (minDist > bestScore) { bestScore = minDist; bestPos = [r, c]; }
    }
  }

  setLamiaPos(bestPos);
  lamiaRestTurns = 0;
}

function isLamiaResting() { return lamiaRestTurns > 0; }
function getLamiaRest()   { return lamiaRestTurns; }
function setLamiaRest(n)  { lamiaRestTurns = n; }
