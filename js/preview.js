// ─── Move preview ─────────────────────────────────────────────────────────────
// Before the player commits to a move we dry-run the rest of the turn for each
// reachable tile: snapshot the state, play the move and the enemy phase the way
// game.js does, note what happens to the player, then restore everything.
// The result drives the danger badges shown on reachable tiles.

function snapshotState() {
  return {
    players:   Object.fromEntries(Object.entries(getAllPlayerPositions()).map(([id, p]) => [id, [...p]])),
    minotaur:  [...getMinotaurPos()],
    harpy:     [...getHarpyPos()],
    medusa:    [...getMedusaPos()],
    facing:    getMedusaFacing(),
    medusaOn:  isMedusaActive(),
    petrified: getPetrifiedPlayers(),
    lamia:     [...getLamiaPos()],
    lamiaRest: getLamiaRest(),
    apples:    getCollectedSnapshot(),
    tiles:     allTiles().map(t => [t, t.item]),
    rng:       getRngState(), // a simulated catch drops an apple at a random spot
  };
}

function restoreState(s) {
  for (const [id, pos] of Object.entries(s.players)) setPlayerPos(id, pos);
  setMinotaurPos(s.minotaur);
  setHarpyPos(s.harpy);
  setMedusaPos(s.medusa);
  setMedusaFacing(s.facing);
  setMedusaActive(s.medusaOn);
  clearPetrified();
  for (const id of s.petrified) setPetrified(id, true);
  setLamiaPos(s.lamia);
  setLamiaRest(s.lamiaRest);
  restoreCollected(s.apples);
  for (const [tile, item] of s.tiles) tile.item = item;
  setRngState(s.rng);
}

// What would happen to `id` if they walked to [r, c] now?
// → { wins, caughtBy: 'minotaur'|'harpy'|'medusa'|null, petrified, robbed, slaysMedusa }
function simulateOutcome(id, r, c) {
  const snap = snapshotState();
  const out  = { wins: false, caughtBy: null, petrified: false, robbed: false, slaysMedusa: false };
  try {
    const prev = [...getPlayerPos(id)];
    setPlayerPos(id, [r, c]);
    collectApple(id);
    if (hasWon(id)) { out.wins = true; return out; }

    if (isMedusaActive()) {
      const res = checkMedusaCollision(id, prev, [r, c]);
      if (res === 'killed_medusa') { out.slaysMedusa = true; setMedusaActive(false); clearPetrified(); }
      if (res === 'caught')        { out.caughtBy = 'medusa'; return out; }
    }
    if (isMedusaActive()) {
      updateMedusa();
      out.petrified = isPetrified(id);
    }
    if (isMinotaurActive()) {
      const res = moveMinotaur();
      if (res && res.caught.includes(id)) { out.caughtBy = 'minotaur'; return out; }
      if (res) res.caught.forEach(knockOut); // others respawn, as in the real turn
    }
    if (isHarpyActive() && isAdjacentToHarpy(r, c)) {
      const res = moveHarpy();
      if (res && res.caught.includes(id)) { out.caughtBy = 'harpy'; return out; }
    }
    if (isLamiaActive()) {
      const res = moveLamia();
      out.robbed = !!(res && res.victim === id);
    }
    return out;
  } finally {
    restoreState(snap);
  }
}

// Outcomes for every cell in `cells`, keyed "r,c".
function computeOutcomes(id, cells) {
  const map = new Map();
  for (const [r, c] of cells) map.set(`${r},${c}`, simulateOutcome(id, r, c));
  return map;
}

// ─── Push preview ─────────────────────────────────────────────────────────────
// The same dry-run idea one step earlier: what would each push (with the spare
// in a given rotation) open up for the current player?

function snapshotBoard() {
  return { rows: board.map(row => [...row]), spare: getSpareTile(), lastPush: getLastPush() };
}

function restoreBoard(s) {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) board[r][c] = s.rows[r][c];
  }
  setSpareTile(s.spare);
  setLastPush(s.lastPush);
}

function isOwnApple(id, r, c) {
  const item = getTile(r, c).item;
  return !!(item && item.type === 'apple' && item.color === id);
}

// → { reach, apples, safeApples, petrified } as they would be right after the push
function analyzePush(id, type, index, dir) {
  const snapB = snapshotBoard();
  const snap  = snapshotState();
  try {
    if (!doPush(type, index, dir, id)) return null;
    if (isMedusaActive()) updateMedusa();
    const petrified = isPetrified(id);
    const reach  = petrified ? [] : getReachable(id);
    const apples = reach.filter(([r, c]) => isOwnApple(id, r, c));
    const safeApples = apples.filter(([r, c]) => {
      const o = simulateOutcome(id, r, c);
      return !o.caughtBy && !o.petrified;
    });
    return { reach, apples, safeApples, petrified };
  } finally {
    restoreState(snap);
    restoreBoard(snapB);
  }
}

// Every legal push, for every rotation of the spare.
// → { byRotation: [Map(key → analysis) × 4], goodRotations: [bool × 4] }
function analyzeAllPushes(id) {
  const spare   = getSpareTile();
  const origRot = spare.rotation;
  const byRotation = [];
  for (let rot = 0; rot < 4; rot++) {
    rotateSpare(rot - spare.rotation);
    const map = new Map();
    for (const p of getLegalPushes(id)) {
      map.set(`${p.type}-${p.index}-${p.dir}`, analyzePush(id, p.type, p.index, p.dir));
    }
    byRotation.push(map);
  }
  rotateSpare(origRot - spare.rotation);
  return {
    byRotation,
    goodRotations: byRotation.map(m => [...m.values()].some(a => a && a.safeApples.length > 0)),
  };
}
