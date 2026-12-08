// ─── Turn state ───────────────────────────────────────────────────────────────
// Phases per turn:
//   'push'  — player may rotate the spare tile, then clicks an arrow to insert it
//   'move'  — player clicks a reachable tile to walk there
// While an animation plays the game is `busy`: input is ignored, but a click
// hurries the animation along.
//
// Turns are driven by actions: { t:'push', type, index, dir, rot } and
// { t:'move', r, c }. Clicks turn into actions and go through Net.submit():
// on one device they run straight away; online the host orders them and every
// player runs the same list, from the same seed, so all boards stay identical.

let PLAYER_ORDER = ['red', 'blue', 'green', 'yellow'];

let currentPlayerIdx = 0;
let currentPhase     = 'push'; // 'push' | 'move'
let winner           = null;
let gameOver         = false;
let enemiesLocked    = true;   // enemies are picked in the lobby
let busy             = false;
let pushHints        = null;   // analyzeAllPushes() for the current push phase
let hoveredArrow     = null;   // { type, index, dir } under the mouse, if any
let gameConfig       = null;   // { seed, players, enemies, names }

function currentPlayer() { return PLAYER_ORDER[currentPlayerIdx]; }
function isBusy()        { return busy; }
function isMyTurn()      { return !!gameConfig && !gameOver && Net.controls(currentPlayer()); }

function setBusy(v) {
  busy = v;
  if (!v) endHurry();
}

// ─── Actions ──────────────────────────────────────────────────────────────────

const PUSH_KEYS = new Set(['row', 'col'].flatMap(t => [1, 3, 5, 7].flatMap(i =>
  ['left', 'right', 'up', 'down'].map(d => `${t}-${i}-${d}`))));

// Is `a` a well-formed action the current player may take right now?
function isValidAction(a) {
  if (!a || typeof a !== 'object' || gameOver || busy || !gameConfig) return false;
  const id = currentPlayer();
  if (a.t === 'push') {
    if (currentPhase !== 'push' || ![0, 1, 2, 3].includes(a.rot)) return false;
    if (!PUSH_KEYS.has(`${a.type}-${a.index}-${a.dir}`)) return false;
    return getLegalPushes(id).some(p => p.type === a.type && p.index === a.index && p.dir === a.dir);
  }
  if (a.t === 'move') {
    if (currentPhase !== 'move' || !Number.isInteger(a.r) || !Number.isInteger(a.c)) return false;
    return isInBounds(a.r, a.c) && getPath(id, a.r, a.c) !== null;
  }
  return false;
}

async function applyAction(a) {
  if (!isValidAction(a)) return false;
  if (a.t === 'push') {
    setSpareRotation(a.rot);
    renderSpare();
    await handleArrowClick(a.type, a.index, a.dir);
  } else {
    await handleTileClick(a.r, a.c);
  }
  return true;
}

// A click from this device
function userAct(a) {
  if (!isMyTurn() || busy) return;
  if (!isValidAction(a)) return;
  Net.submit(a);
}

function setSpareRotation(rot) {
  rotateSpare(rot - getSpareTile().rotation);
}

// ─── Phase: push ──────────────────────────────────────────────────────────────

function startPushPhase() {
  currentPhase = 'push';
  fullRender(currentPlayer(), currentPhase);
  pushHints = settings.hints && isMyTurn() ? analyzeAllPushes(currentPlayer()) : null;
  showPushOptions();
}

// Arrows (with hints for the spare's current rotation) and the rotation dots.
function showPushOptions() {
  if (!isMyTurn()) {
    clearArrowState();
    renderRotationHints(null);
    return;
  }
  const id  = currentPlayer();
  const rot = getSpareTile().rotation;
  markLegalArrows(getLegalPushes(id), pushHints ? pushHints.byRotation[rot] : null);
  renderRotationHints(pushHints ? pushHints.goodRotations : null);
  if (hoveredArrow) previewHovered();
}

function previewHovered() {
  const { type, index, dir } = hoveredArrow;
  if (!canPush(type, index, dir, currentPlayer())) return;
  const a = pushHints ? pushHints.byRotation[getSpareTile().rotation].get(`${type}-${index}-${dir}`) : null;
  previewPush(type, index, dir, a);
  Net.peek({ t: 'hover', type, index, dir, rot: getSpareTile().rotation });
}

function handleRotate(times) {
  if (busy || !isMyTurn() || currentPhase !== 'push') return;
  rotateSpare(times);
  renderSpare();
  showPushOptions();
  Net.peek({ t: 'rot', rot: getSpareTile().rotation });
}

function handleSetRotation(rot) {
  handleRotate(rot - getSpareTile().rotation);
}

// What other players see while someone else decides: the spare turning and
// the push they are hovering. Purely cosmetic; the push action carries the rotation.
function applyPeek(p) {
  if (!p || busy || gameOver || isMyTurn() || currentPhase !== 'push') return;
  if (p.t === 'rot' || p.t === 'hover') {
    if ([0, 1, 2, 3].includes(p.rot) && p.rot !== getSpareTile().rotation) {
      setSpareRotation(p.rot);
      renderSpare();
    }
  }
  if (p.t === 'hover') {
    if (PUSH_KEYS.has(`${p.type}-${p.index}-${p.dir}`) && canPush(p.type, p.index, p.dir, currentPlayer())) {
      previewPush(p.type, p.index, p.dir, null);
    }
  }
  if (p.t === 'unhover') clearPushPreview();
}

async function handleArrowClick(type, index, dir) {
  if (busy || gameOver || currentPhase !== 'push') return;
  const id = currentPlayer();
  if (!canPush(type, index, dir, id)) return;

  setBusy(true);
  hoveredArrow = null;
  clearArrowState();
  renderRotationHints(null);
  clearPathPreview();

  const finish = await animatePush(type, index, dir);
  doPush(type, index, dir, id);
  finish();

  const petrifiedBefore = getPetrifiedPlayers();
  if (isMedusaActive()) updateMedusa(); // gaze path may change after board shift
  fullRender(id, currentPhase, { instant: true });
  logNewlyPetrified(petrifiedBefore);
  setBusy(false);

  if (isPetrified(id)) { await advanceTurn(); return; }

  currentPhase = 'move';
  fullRender(id, currentPhase);

  // Nowhere to go? Don't make the player click their own tile.
  const reachable = getReachable(id);
  if (reachable.length === 1) {
    addLog(`${nameTag(id)} is walled in and stays put`, 'log-muted');
    await wait(350);
    const [r, c] = getPlayerPos(id);
    await handleTileClick(r, c);
    return;
  }
  showMoveOptions(reachable);
}

// Light up reachable tiles; with hints on, tag each with what the enemies would do next.
function showMoveOptions(reachable = getReachable(currentPlayer())) {
  if (!isMyTurn()) return;
  const id = currentPlayer();
  highlightReachable(reachable, settings.hints ? computeOutcomes(id, reachable) : null);
}

// ─── Phase: move ──────────────────────────────────────────────────────────────

async function handleTileClick(row, col) {
  if (busy || gameOver || currentPhase !== 'move') return;
  const id   = currentPlayer();
  const path = getPath(id, row, col);
  if (path === null) return;

  setBusy(true);
  clearHighlights();
  clearPushPreview();

  const prevPos = [...getPlayerPos(id)];
  await animateTokenPath(id, path, WALK_STEP_MS);
  movePlayer(id, row, col);

  if (collectApple(id)) {
    renderBoard();
    floatText(row, col, '+1', 'float-gain');
    addLog(`${nameTag(id)} picked up an apple (${getCollectedCount(id)}/${APPLES_TO_WIN})`, 'log-good');
  }

  if (hasWon(id)) { setBusy(false); endGame(id); return; }

  // Medusa: stepping onto her tile kills her from behind, or gets you caught
  if (isMedusaActive()) {
    const result = checkMedusaCollision(id, prevPos, [row, col]);
    if (result === 'killed_medusa') {
      addLog(`${nameTag(id)} slew ${nameTag('medusa')} from behind!`, 'log-good');
      await animateDeath('medusa');
      setMedusaActive(false);
      clearPetrified();
      renderEnemyPanel();
      fullRender(id, currentPhase);
    } else if (result === 'caught') {
      catchPlayer(id, 'medusa', `${nameTag(id)} met ${nameTag('medusa')}'s gaze face to face`);
      await animateCaught(id, row, col);
      renderBoard();
      renderTokens({ activePlayer: id }); // respawn at home
    }
  }

  await runEnemies(row, col);

  setBusy(false);
  await advanceTurn();
}

// ─── Enemy phase ──────────────────────────────────────────────────────────────
// The rules resolve enemies one after another (Medusa, Minotaur, Harpy, Lamia),
// and a caught player is back home before the next enemy picks a target. The
// animations, though, all play at once so the wait between turns stays short.

async function runEnemies(movedRow, movedCol) {
  const id = currentPlayer();

  if (isMedusaActive()) {
    const before = getPetrifiedPlayers();
    updateMedusa();
    renderGaze();
    renderTokens({ activePlayer: id });
    logNewlyPetrified(before);
  }

  const shows = [];
  let anyCaught = false;

  // Victims' positions are captured before they respawn, so the fall plays where they stood.
  const catchAll = (ids, by) => ids.map(pid => {
    const at = [...getPlayerPos(pid)];
    catchPlayer(pid, by);
    anyCaught = true;
    return () => animateCaught(pid, at[0], at[1]);
  });

  if (isMinotaurActive()) {
    const res = moveMinotaur();
    if (res) {
      const falls = catchAll(res.caught, 'minotaur');
      shows.push(async () => {
        await animateTokenCharge('minotaur', res.path, SLIDE_STEP_MS);
        await Promise.all(falls.map(f => f()));
      });
    }
  }

  if (isHarpyActive() && isAdjacentToHarpy(movedRow, movedCol)) {
    const res = moveHarpy();
    if (res) {
      addLog(`${nameTag('harpy')} swoops down!`, 'log-warn');
      const falls = catchAll(res.caught, 'harpy');
      shows.push(async () => {
        await animateTokenPath('harpy', res.path, FLY_STEP_MS);
        await Promise.all(falls.map(f => f()));
      });
    }
  }

  if (isLamiaActive()) {
    const res = moveLamia();
    if (res) {
      if (res.victim) addLog(`${nameTag('lamia')} stole an apple from ${nameTag(res.victim)} and hid it`, 'log-bad');
      shows.push(async () => {
        await animateTokenPath('lamia', res.path, LAMIA_STEP_MS);
        if (res.victim) {
          const [vr, vc] = getLamiaPos();
          floatText(vr, vc, '−1', 'float-loss');
        }
      });
    }
  }

  await Promise.all(shows.map(f => f()));
  renderBoard();
  renderTokens({ activePlayer: id }); // caught players reappear at home
  if (anyCaught) await wait(300);
  fullRender(id, currentPhase);
}

// Apply the catch (apple dropped, respawn at home) and log it. The fall itself
// is animated by the caller.
function catchPlayer(pid, by, message) {
  const lost = knockOut(pid);
  addLog(
    (message || `${nameTag(by)} caught ${nameTag(pid)}`) + (lost ? ' — an apple is lost in the maze' : ''),
    'log-bad'
  );
}

function logNewlyPetrified(before) {
  const was = new Set(before);
  for (const pid of getPetrifiedPlayers()) {
    if (!was.has(pid)) addLog(`${nameTag(pid)} is turned to stone by ${nameTag('medusa')}`, 'log-warn');
  }
}

// ─── Turn cycling ─────────────────────────────────────────────────────────────

async function advanceTurn() {
  // Skip players who are petrified
  let attempts = 0;
  do {
    currentPlayerIdx = (currentPlayerIdx + 1) % PLAYER_ORDER.length;
    attempts++;
    const pid = PLAYER_ORDER[currentPlayerIdx];
    if (isPetrified(pid) && attempts < PLAYER_ORDER.length) {
      addLog(`${nameTag(pid)} is stone and skips a turn`, 'log-muted');
    }
  } while (
    isPetrified(PLAYER_ORDER[currentPlayerIdx]) && attempts < PLAYER_ORDER.length
  );

  // Emergency unlock: every player is petrified
  if (isPetrified(currentPlayer())) clearPetrified();

  startPushPhase();
  Net.onTurn();
}

// ─── Win / restart ────────────────────────────────────────────────────────────

function endGame(winnerId) {
  gameOver = true;
  winner   = winnerId;
  clearHighlights();
  clearArrowState();
  clearPushPreview();
  renderRotationHints(null);
  fullRender(winnerId, currentPhase);
  showWinner(winnerId);
  addLog(`${nameTag(winnerId)} gathered all ${APPLES_TO_WIN} apples and wins!`, 'log-good');
}

// config: { seed, players: ['red', …], enemies: { minotaur, harpy, medusa, lamia }, names: { red: 'Ana', … } }
function startGame(config) {
  gameConfig       = config;
  winner           = null;
  gameOver         = false;
  currentPlayerIdx = 0;
  currentPhase     = 'push';
  hoveredArrow     = null;
  setBusy(false);

  PLAYER_ORDER = PLAYER_DEFS.map(p => p.id).filter(id => config.players.includes(id));
  setActivePlayers(PLAYER_ORDER);
  seedRng(config.seed);
  setMinotaurActive(!!config.enemies.minotaur);
  setHarpyActive(!!config.enemies.harpy);
  setMedusaActive(!!config.enemies.medusa);
  setLamiaActive(!!config.enemies.lamia);

  resetLastPush();
  initBoard();
  initHarpy();
  initMedusa();
  initLamia();
  initPlayers();
  clearPetrified();
  if (isMedusaActive()) updateMedusa();
  buildBoardDOM();
  $('#token-layer').empty();
  clearHighlights();
  renderSpare();
  fullRender(currentPlayer(), 'push', { instant: true });
  renderEnemyPanel();
  renderScoreRows();

  hideWinner();
  clearLog();
  addLog(`A new game begins. Collect ${APPLES_TO_WIN} apples of your colour.`, 'log-muted');

  startPushPhase();
  Net.onTurn();
}

// ─── Input ────────────────────────────────────────────────────────────────────

// Redraw the current phase's highlights: hints switched on/off, or who may
// play this turn changed (an online player dropped or came back).
function refreshTurnView() {
  if (gameOver || busy || !gameConfig || instantMode) return;
  fullRender(currentPlayer(), currentPhase);
  if (currentPhase === 'push') {
    pushHints = settings.hints && isMyTurn() ? analyzeAllPushes(currentPlayer()) : null;
    showPushOptions();
  } else {
    clearHighlights();
    showMoveOptions();
  }
}

function bindEvents() {
  loadSettings();
  applyViewMode(settings.view);

  $('#board-wrapper')
    .on('click', '.push-arrow', function () {
      const $a = $(this);
      userAct({ t: 'push', type: $a.data('type'), index: +$a.data('index'), dir: $a.data('dir'), rot: getSpareTile().rotation });
    })
    .on('click', '.tile', function () {
      const $t = $(this);
      if ($t.hasClass('ghost-tile')) return;
      userAct({ t: 'move', r: +$t.data('row'), c: +$t.data('col') });
    });

  // Any click or key while an animation plays hurries it along
  document.addEventListener('click',   () => { if (busy) hurryUp(); }, true);
  document.addEventListener('keydown', () => { if (busy) hurryUp(); }, true);

  $('#btn-restart').on('click', () => { if (!busy) Lobby.newGame(); });
  $('#btn-restart-overlay').on('click', () => { if (!busy) Lobby.playAgain(); });

  // Hover previews: the board after a push, and the path a move takes
  $('#board-wrapper')
    .on('mouseenter', '.push-arrow.arrow-legal', function () {
      if (busy || !isMyTurn() || currentPhase !== 'push') return;
      const $a = $(this);
      hoveredArrow = { type: $a.data('type'), index: +$a.data('index'), dir: $a.data('dir') };
      previewHovered();
    })
    .on('mouseleave', '.push-arrow', () => {
      const was = hoveredArrow;
      hoveredArrow = null;
      if (!busy) {
        clearPushPreview();
        if (was && isMyTurn()) Net.peek({ t: 'unhover' });
      }
    })
    .on('mouseenter', '.tile.reachable', function () {
      if (busy || !isMyTurn() || currentPhase !== 'move') return;
      const r = +$(this).data('row'), c = +$(this).data('col');
      showPathPreview(getPath(currentPlayer(), r, c), getPlayerPos(currentPlayer()));
    })
    .on('mouseleave', '.tile', () => clearPathPreview());

  $('#btn-rot-left').on('click',  () => handleRotate(-1));
  $('#btn-rot-right').on('click', () => handleRotate(1));
  $('#rot-hints').on('click', '.rot-dot', function () { handleSetRotation(+$(this).data('rot')); });

  $(document).on('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'q') handleRotate(-1);
    if (k === 'e' || k === 'r') handleRotate(1);
  });

  // Settings
  $('#set-view').on('click', () => {
    applyViewMode(settings.view === 'tilt' ? 'flat' : 'tilt');
    setTimeout(() => renderTokens({ instant: true, activePlayer: currentPlayer() }), 650);
  });
  $('#set-hints').on('click', () => {
    settings.hints = !settings.hints;
    saveSettings();
    renderSettings();
    refreshTurnView();
  });
  $('#set-speed').on('click', () => {
    settings.speed = settings.speed === 'fast' ? 'normal' : 'fast';
    saveSettings();
    renderSettings();
  });

  // Keep pieces glued to their tiles when the board is resized
  let resizeTimer = null;
  $(window).on('resize', () => {
    clearTimeout(resizeTimer);
    clearPathPreview(); // drawn in pixels; stale after a resize
    resizeTimer = setTimeout(() => renderTokens({ instant: true, activePlayer: currentPlayer() }), 60);
  });
}
