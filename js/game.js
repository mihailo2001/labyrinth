// ─── Turn state ───────────────────────────────────────────────────────────────
// Phases per turn:
//   'push'  — player must click an arrow to slide a row/col
//   'move'  — player must click a reachable tile to move their piece

const PLAYER_ORDER = ['red', 'blue', 'green', 'yellow'];

let currentPlayerIdx = 0;
let currentPhase     = 'push'; // 'push' | 'move'
let winner           = null;

function currentPlayer() {
  return PLAYER_ORDER[currentPlayerIdx];
}

// ─── Phase: push ──────────────────────────────────────────────────────────────

function handleArrowClick(type, index, dir) {
  if (currentPhase !== 'push') return;

  const ok = doPush(type, index, dir, currentPlayer());
  if (!ok) return;

  if (isMedusaActive()) updateMedusa(); // gaze path may change after board shift

  if (!isAlive(currentPlayer()) || isPetrified(currentPlayer())) { advanceTurn(); return; }

  currentPhase = 'move';
  fullRender(currentPlayer(), currentPhase);
  highlightReachable(getReachable(currentPlayer()));
  clearArrowState();
}

// ─── Phase: move ──────────────────────────────────────────────────────────────

function handleTileClick(row, col) {
  if (currentPhase !== 'move') return;

  const prevPos = [...getPlayerPos(currentPlayer())]; // snapshot before move
  const ok = movePlayer(currentPlayer(), row, col);
  if (!ok) return;

  const id = currentPlayer();

  if (hasWon(id)) {
    winner = id;
    endGame(id);
    return;
  }

  // Medusa collision check
  if (isMedusaActive()) {
    const result = checkMedusaCollision(id, prevPos, [row, col]);
    if (result === 'killed_medusa') {
      setMedusaActive(false);
      clearPetrified();
      renderEnemyPanel();
    } else if (result === 'eliminated') {
      eliminatePlayer(id);
    }
  }

  if (isMedusaActive()) updateMedusa();
  if (isMinotaurActive()) moveMinotaur();
  if (isHarpyActive() && isAdjacentToHarpy(row, col)) moveHarpy();
  if (isLamiaActive()) moveLamia();

  fullRender(currentPlayer(), currentPhase);

  if (getAlivePlayers().length === 0) { endGame(null); return; }

  advanceTurn();
}

// ─── Turn cycling ─────────────────────────────────────────────────────────────

function advanceTurn() {
  if (getAlivePlayers().length === 0) { endGame(null); return; }

  // Skip only alive players who are petrified; eliminated players still get a push turn
  let attempts = 0;
  do {
    currentPlayerIdx = (currentPlayerIdx + 1) % PLAYER_ORDER.length;
    attempts++;
  } while (
    (isAlive(PLAYER_ORDER[currentPlayerIdx]) && isPetrified(PLAYER_ORDER[currentPlayerIdx]))
    && attempts < PLAYER_ORDER.length
  );

  // Emergency unlock: all alive players are petrified
  if (isAlive(currentPlayer()) && isPetrified(currentPlayer())) clearPetrified();

  currentPhase = 'push';
  fullRender(currentPlayer(), currentPhase);
  markLegalArrows(getLegalPushes(currentPlayer()));
}

// ─── Win / restart ────────────────────────────────────────────────────────────

function endGame(winnerId) {
  clearHighlights();
  clearArrowState();
  if (winnerId) {
    const name = winnerId.charAt(0).toUpperCase() + winnerId.slice(1);
    $('#winner-banner').text(`${name} wins!`).addClass(`color-${winnerId}`).show();
  } else {
    $('#winner-banner').text('The Minotaur wins! All players eliminated.').addClass('color-minotaur').show();
  }
  $('#btn-restart').show();
}

// ─── Init ─────────────────────────────────────────────────────────────────────

function startGame() {
  winner           = null;
  currentPlayerIdx = 0;
  currentPhase     = 'push';

  resetLastPush();
  initBoard();
  initHarpy();
  initMedusa();
  initLamia();
  initPlayers();
  if (isMedusaActive()) updateMedusa();
  buildBoardDOM();
  fullRender(currentPlayer(), currentPhase);
  markLegalArrows(getLegalPushes(currentPlayer()));
  renderEnemyPanel();

  $('#winner-banner').hide().text('').attr('class', '');
  $('#btn-restart').hide();

  bindEvents();
  if (isPetrified(currentPlayer())) advanceTurn();
}

function bindEvents() {
  // Remove previous listeners to avoid duplicates on restart
  $('#board-wrapper').off('click');
  $('#btn-restart').off('click');
  $('#btn-toggle-minotaur').off('click');
  $('#btn-toggle-harpy').off('click');
  $('#btn-toggle-medusa').off('click');
  $('#btn-toggle-lamia').off('click');

  $('#board-wrapper').on('click', '.push-arrow', function () {
    const $a = $(this);
    handleArrowClick($a.data('type'), +$a.data('index'), $a.data('dir'));
  });

  $('#board-wrapper').on('click', '.tile', function () {
    const $t = $(this);
    handleTileClick(+$t.data('row'), +$t.data('col'));
  });

  $('#btn-restart').on('click', startGame);

  $('#btn-toggle-minotaur').on('click', function () {
    setMinotaurActive(!isMinotaurActive());
    if (isMinotaurActive()) renderMinotaur(); else $('.token-minotaur').remove();
    renderEnemyPanel();
  });

  $('#btn-toggle-harpy').on('click', function () {
    setHarpyActive(!isHarpyActive());
    if (isHarpyActive()) renderHarpy(); else $('.token-harpy').remove();
    renderEnemyPanel();
  });

  $('#btn-toggle-medusa').on('click', function () {
    setMedusaActive(!isMedusaActive());
    if (isMedusaActive()) {
      updateMedusa();
    } else {
      clearPetrified();
    }
    fullRender(currentPlayer(), currentPhase);
    renderEnemyPanel();
  });

  $('#btn-toggle-lamia').on('click', function () {
    setLamiaActive(!isLamiaActive());
    if (isLamiaActive()) renderLamia(); else $('.token-lamia').remove();
    renderEnemyPanel();
  });
}
