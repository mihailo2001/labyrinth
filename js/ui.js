// ─── DOM construction ────────────────────────────────────────────────────────
// Builds a 10×10 CSS-grid wrapper:
//   cell(0,0)       = spare tile + rotate button
//   cells(0, 1-8)   = top push arrows  (col index 0-7, dir=DOWN)
//   cell(0,9)       = empty corner
//   cells(1-8, 0)   = left push arrows (row index 0-7, dir=RIGHT)
//   cells(1-8, 1-8) = board tiles
//   cells(1-8, 9)   = right push arrows (row index 0-7, dir=LEFT)
//   cell(9,0)       = empty corner
//   cells(9, 1-8)   = bottom push arrows (col index 0-7, dir=UP)
//   cell(9,9)       = empty corner

function buildBoardDOM() {
  const $wrap = $('#board-wrapper').empty();

  // ── Row 0 ───────────────────────────────────────────────────────────────
  $wrap.append('<div class="arrow-gap">'); // top-left corner
  // Top arrows
  for (let c = 0; c < BOARD_SIZE; c++) {
    $wrap.append(makeArrow(PUSHABLE_COLS.includes(c), 'col', c, PUSH_DIR.DOWN, '▼'));
  }
  $wrap.append('<div class="arrow-gap">'); // top-right corner

  // ── Rows 1-8 ────────────────────────────────────────────────────────────
  for (let r = 0; r < BOARD_SIZE; r++) {
    // Left arrow
    $wrap.append(makeArrow(PUSHABLE_ROWS.includes(r), 'row', r, PUSH_DIR.RIGHT, '▶'));

    // Board tiles
    for (let c = 0; c < BOARD_SIZE; c++) {
      $wrap.append($('<div class="tile">').attr({ 'data-row': r, 'data-col': c }));
    }

    // Right arrow
    $wrap.append(makeArrow(PUSHABLE_ROWS.includes(r), 'row', r, PUSH_DIR.LEFT, '◀'));
  }

  // ── Row 9 ───────────────────────────────────────────────────────────────
  $wrap.append('<div class="arrow-gap">'); // bottom-left corner
  for (let c = 0; c < BOARD_SIZE; c++) {
    $wrap.append(makeArrow(PUSHABLE_COLS.includes(c), 'col', c, PUSH_DIR.UP, '▲'));
  }
  $wrap.append('<div class="arrow-gap">'); // bottom-right corner
}

function makeArrow(active, type, index, dir, symbol) {
  if (!active) return $('<div class="arrow-gap">');
  return $('<div class="push-arrow">')
    .html(symbol)
    .attr({ 'data-type': type, 'data-index': index, 'data-dir': dir });
}

// ─── Tile rendering ───────────────────────────────────────────────────────────

function renderBoard() {
  const [medR, medC] = isMedusaActive() ? getMedusaPos() : [-1, -1];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const $el = $(`[data-row=${r}][data-col=${c}]`);
      applyTileToEl($el, getTile(r, c));
      if (r === medR && c === medC) $el.removeClass('wall-n wall-e wall-s wall-w');
    }
  }
}

// Mirror SVG for CORNER (L-shaped) tiles.
// Even rotations (0,2) → \ diagonal; odd rotations (1,3) → / diagonal.
// Derived from gaze-bounce direction: rot0=\, rot1=/, rot2=\, rot3=/
function makeMirrorSVG(rotation) {
  const slash = rotation % 2 === 1;
  const [x1, y1, x2, y2] = slash ? [12, 88, 88, 12] : [12, 12, 88, 88];
  return `<svg class="tile-mirror" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">` +
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(40,80,170,0.28)" stroke-width="8" stroke-linecap="round"/>` +
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(200,225,255,0.92)" stroke-width="3" stroke-linecap="round"/>` +
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(255,255,255,0.55)" stroke-width="1" stroke-linecap="round"/>` +
    `</svg>`;
}

// Stamps a tile's visual state onto a DOM element.
// Walls = sides that are NOT open; we add a class for each closed side.
function applyTileToEl($el, tile) {
  $el.removeClass('wall-n wall-e wall-s wall-w reachable selected');
  if (!(tile.openSides & DIR.N)) $el.addClass('wall-n');
  if (!(tile.openSides & DIR.E)) $el.addClass('wall-e');
  if (!(tile.openSides & DIR.S)) $el.addClass('wall-s');
  if (!(tile.openSides & DIR.W)) $el.addClass('wall-w');

  // Mirror on L-shaped tiles
  $el.find('.tile-mirror').remove();
  if (tile.shape === 'CORNER') {
    $el.append(makeMirrorSVG(tile.rotation));
  }

  // Redraw item
  $el.find('.tile-item').remove();
  if (tile.item) {
    $el.append(
      $('<div class="tile-item">')
        .addClass(`item-${tile.item.type}`)
        .addClass(`color-${tile.item.color}`)
    );
  }
}

// ─── Player tokens ────────────────────────────────────────────────────────────

const PLAYER_COLORS = {
  red: '#d42020', blue: '#1a5fc8', green: '#1a8020', yellow: '#c8a000'
};

const CORNER_CSS = {
  red:    { top: '3px',    left:  '3px'  },
  blue:   { top: '3px',    right: '3px'  },
  green:  { bottom: '3px', left:  '3px'  },
  yellow: { bottom: '3px', right: '3px'  },
};

const USER_ICON_PATH = 'M320 312C386.3 312 440 258.3 440 192C440 125.7 386.3 72 320 72C253.7 72 200 125.7 200 192C200 258.3 253.7 312 320 312zM290.3 368C191.8 368 112 447.8 112 546.3C112 562.7 125.3 576 141.7 576L498.3 576C514.7 576 528 562.7 528 546.3C528 447.8 448.2 368 349.7 368L290.3 368z';

function makePlayerSVG(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" width="100%" height="100%"><path fill="${color}" d="${USER_ICON_PATH}"/></svg>`;
}

function renderPlayers() {
  $('.player-token:not(.token-minotaur):not(.token-harpy):not(.token-medusa):not(.token-lamia)').remove();
  const positions = getAllPlayerPositions();

  // Count players per cell to decide centred vs corner layout
  const cellPlayers = {};
  for (const [id, pos] of Object.entries(positions)) {
    const key = `${pos[0]},${pos[1]}`;
    if (!cellPlayers[key]) cellPlayers[key] = [];
    cellPlayers[key].push(id);
  }

  for (const [id, [r, c]] of Object.entries(positions)) {
    const key = `${r},${c}`;
    const tile = getTile(r, c);
    const playersHere = cellPlayers[key];

    // Foreign coin = apple belonging to a player NOT standing on this tile
    const hasForeignCoin = tile.item
      && tile.item.type === 'apple'
      && !playersHere.includes(tile.item.color);

    const useCorner = playersHere.length > 1 || hasForeignCoin;

    const $token = $('<div class="player-token">').addClass(`token-${id}`)
      .html(makePlayerSVG(PLAYER_COLORS[id]))
      .toggleClass('petrified', isPetrified(id));

    if (useCorner) {
      $token.css(CORNER_CSS[id]);
    } else {
      $token.css({ top: '50%', left: '50%', transform: 'translate(-50%, -50%)' });
    }

    $(`[data-row=${r}][data-col=${c}]`).append($token);
  }
}

// ─── Highlighting ─────────────────────────────────────────────────────────────

function highlightReachable(positions) {
  clearHighlights();
  for (const [r, c] of positions) {
    $(`[data-row=${r}][data-col=${c}]`).addClass('reachable');
  }
}

function clearHighlights() {
  $('.tile').removeClass('reachable selected gaze-beam');
}

// ─── Arrow state ──────────────────────────────────────────────────────────────

// Dims arrows that can't be used this turn; brightens the legal ones.
function markLegalArrows(legalPushes) {
  const legalSet = new Set(legalPushes.map(p => `${p.type}-${p.index}-${p.dir}`));
  $('.push-arrow').each(function () {
    const $a = $(this);
    const key = `${$a.data('type')}-${$a.data('index')}-${$a.data('dir')}`;
    $a.toggleClass('arrow-legal',   legalSet.has(key));
    $a.toggleClass('arrow-illegal', !legalSet.has(key));
  });
}

function clearArrowState() {
  $('.push-arrow').removeClass('arrow-legal arrow-illegal');
}

// ─── Info panel ───────────────────────────────────────────────────────────────

function renderInfo(currentPlayerId, phase) {
  $('#current-player-name')
    .text(currentPlayerId.charAt(0).toUpperCase() + currentPlayerId.slice(1))
    .attr('class', `player-name color-${currentPlayerId}`);

  $('#phase-label').text(phase === 'push' ? 'Push a row or column' : 'Move your piece');

  for (const p of PLAYER_DEFS) {
    const count    = getCollectedCount(p.id);
    const petrified = isAlive(p.id) && isPetrified(p.id);
    $(`#score-${p.id}`).text(`${count} / ${APPLES_TO_WIN}`);
    $(`#score-row-${p.id}`).toggleClass('score-petrified', petrified);
  }
}

// ─── Enemy tokens ─────────────────────────────────────────────────────────────

const MINOTAUR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  <path d="M30 44 C22 30 15 10 26 3 C32 18 35 32 40 43" fill="#3d1500"/>
  <path d="M70 44 C78 30 85 10 74 3 C68 18 65 32 60 43" fill="#3d1500"/>
  <ellipse cx="22" cy="56" rx="8" ry="6" fill="#4a1800"/>
  <ellipse cx="78" cy="56" rx="8" ry="6" fill="#4a1800"/>
  <ellipse cx="22" cy="56" rx="5" ry="4" fill="#7a2800"/>
  <ellipse cx="78" cy="56" rx="5" ry="4" fill="#7a2800"/>
  <ellipse cx="50" cy="63" rx="30" ry="28" fill="#4a1800"/>
  <ellipse cx="50" cy="80" rx="18" ry="11" fill="#6a2800"/>
  <ellipse cx="44" cy="81" rx="4" ry="3.5" fill="#1a0500"/>
  <ellipse cx="56" cy="81" rx="4" ry="3.5" fill="#1a0500"/>
  <circle cx="38" cy="60" r="6" fill="#cc2200"/>
  <circle cx="62" cy="60" r="6" fill="#cc2200"/>
  <circle cx="38" cy="61" r="2.5" fill="#0a0000"/>
  <circle cx="62" cy="61" r="2.5" fill="#0a0000"/>
</svg>`;

function renderMinotaur() {
  $('.token-minotaur').remove();
  const [r, c] = getMinotaurPos();
  $(`[data-row=${r}][data-col=${c}]`).append(
    $('<div class="player-token token-minotaur">').html(MINOTAUR_SVG)
  );
}

const HARPY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  <path d="M46 50 C36 40 14 28 0 32 C4 44 24 48 42 55" fill="#7030b8"/>
  <path d="M43 57 C28 55 10 52 2 62 C12 68 32 62 43 62" fill="#5018a0"/>
  <path d="M54 50 C64 40 86 28 100 32 C96 44 76 48 58 55" fill="#7030b8"/>
  <path d="M57 57 C72 55 90 52 98 62 C88 68 68 62 57 62" fill="#5018a0"/>
  <ellipse cx="50" cy="74" rx="12" ry="13" fill="#6020a8"/>
  <ellipse cx="50" cy="40" rx="18" ry="19" fill="#8038c8"/>
  <path d="M41 24 L37 11 L45 22" fill="#a848e8"/>
  <path d="M50 22 L50 9 L54 21" fill="#a848e8"/>
  <path d="M59 24 L63 11 L55 22" fill="#a848e8"/>
  <circle cx="41" cy="37" r="7" fill="#ff7700"/>
  <circle cx="59" cy="37" r="7" fill="#ff7700"/>
  <circle cx="41" cy="37" r="3.2" fill="#0a0000"/>
  <circle cx="59" cy="37" r="3.2" fill="#0a0000"/>
  <circle cx="42.5" cy="35.5" r="1.5" fill="#fff"/>
  <circle cx="60.5" cy="35.5" r="1.5" fill="#fff"/>
  <path d="M43 43 Q50 33 57 43 L55 46 Q50 38 45 46 Z" fill="#e0a800"/>
  <path d="M55 46 Q61 51 57 54 L54 50 Q57 49 54 46 Z" fill="#c09000"/>
  <path d="M45 46 Q50 55 55 46 L53 49 Q50 57 47 49 Z" fill="#b08800"/>
  <path d="M42 84 L37 95 M42 84 L42 95 M42 84 L47 94" stroke="#4a0880" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M58 84 L53 95 M58 84 L58 95 M58 84 L63 94" stroke="#4a0880" stroke-width="2.5" fill="none" stroke-linecap="round"/>
</svg>`;

function renderHarpy() {
  $('.token-harpy').remove();
  const [r, c] = getHarpyPos();
  $(`[data-row=${r}][data-col=${c}]`).append(
    $('<div class="player-token token-harpy">').html(HARPY_SVG)
  );
}

const MEDUSA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  <path d="M33 33 C21 23 10 27 13 38" stroke="#229932" stroke-width="4" fill="none" stroke-linecap="round"/>
  <ellipse cx="12" cy="39" rx="4" ry="3" fill="#229932" transform="rotate(-30,12,39)"/>
  <path d="M27 26 C15 13 7 19 11 30" stroke="#33bb44" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <ellipse cx="10" cy="31" rx="3.5" ry="2.5" fill="#33bb44" transform="rotate(-50,10,31)"/>
  <path d="M67 33 C79 23 90 27 87 38" stroke="#229932" stroke-width="4" fill="none" stroke-linecap="round"/>
  <ellipse cx="88" cy="39" rx="4" ry="3" fill="#229932" transform="rotate(30,88,39)"/>
  <path d="M73 26 C85 13 93 19 89 30" stroke="#33bb44" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <ellipse cx="90" cy="31" rx="3.5" ry="2.5" fill="#33bb44" transform="rotate(50,90,31)"/>
  <path d="M50 22 C45 9 37 9 36 20" stroke="#44cc55" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <ellipse cx="35" cy="21" rx="3.5" ry="2.5" fill="#44cc55"/>
  <path d="M50 22 C55 9 63 9 64 20" stroke="#44cc55" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <ellipse cx="65" cy="21" rx="3.5" ry="2.5" fill="#44cc55"/>
  <ellipse cx="50" cy="62" rx="27" ry="30" fill="#3a7a5a"/>
  <path d="M35 56 Q50 53 65 56" stroke="#2a6a4a" stroke-width="0.8" fill="none"/>
  <path d="M33 64 Q50 61 67 64" stroke="#2a6a4a" stroke-width="0.8" fill="none"/>
  <path d="M35 72 Q50 69 65 72" stroke="#2a6a4a" stroke-width="0.8" fill="none"/>
  <circle cx="40" cy="57" r="8" fill="#d8f070"/>
  <circle cx="60" cy="57" r="8" fill="#d8f070"/>
  <circle cx="40" cy="57" r="5.5" fill="#98d010"/>
  <circle cx="60" cy="57" r="5.5" fill="#98d010"/>
  <ellipse cx="40" cy="57" rx="2" ry="4.5" fill="#111100"/>
  <ellipse cx="60" cy="57" rx="2" ry="4.5" fill="#111100"/>
  <path d="M39 77 Q50 84 61 77" stroke="#1a5a3a" stroke-width="2" fill="none" stroke-linecap="round"/>
  <polygon points="44,78 42,86 46,78" fill="#c0ddc0"/>
  <polygon points="56,78 54,86 58,78" fill="#c0ddc0"/>
</svg>`;

const LAMIA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  <path d="M15 90 Q22 72 42 74 Q64 76 70 60 Q74 50 60 44"
        stroke="#0d3a4e" stroke-width="15" stroke-linecap="round" fill="none"/>
  <path d="M15 90 Q22 72 42 74 Q64 76 70 60 Q74 50 60 44"
        stroke="#1a5a70" stroke-width="10" stroke-linecap="round" fill="none"
        stroke-dasharray="5 9"/>
  <ellipse cx="50" cy="36" rx="26" ry="24" fill="#1a5a70"/>
  <path d="M29 33 Q50 27 71 33" stroke="#2a8898" stroke-width="1" fill="none"/>
  <path d="M27 41 Q50 35 73 41" stroke="#2a8898" stroke-width="1" fill="none"/>
  <ellipse cx="37" cy="31" rx="9" ry="9" fill="#c8a000"/>
  <ellipse cx="63" cy="31" rx="9" ry="9" fill="#c8a000"/>
  <ellipse cx="37" cy="31" rx="3" ry="7.5" fill="#050300"/>
  <ellipse cx="63" cy="31" rx="3" ry="7.5" fill="#050300"/>
  <circle cx="35" cy="29" r="1.5" fill="rgba(255,240,150,0.45)"/>
  <circle cx="61" cy="29" r="1.5" fill="rgba(255,240,150,0.45)"/>
  <polygon points="37,14 32,2 42,13" fill="#2a8898"/>
  <polygon points="50,12 50,0 54,12" fill="#2a8898"/>
  <polygon points="63,14 68,2 58,13" fill="#2a8898"/>
  <path d="M50 57 L50 72 M50 72 L43 83 M50 72 L57 83"
        stroke="#cc1010" stroke-width="2.5" fill="none" stroke-linecap="round"/>
</svg>`;

function renderLamia() {
  $('.token-lamia').remove();
  const [r, c] = getLamiaPos();
  $(`[data-row=${r}][data-col=${c}]`).append(
    $('<div class="player-token token-lamia">').html(LAMIA_SVG)
  );
}

function renderMedusa() {
  $('.token-medusa').remove();
  const [r, c] = getMedusaPos();
  $(`[data-row=${r}][data-col=${c}]`).append(
    $('<div class="player-token token-medusa">').html(MEDUSA_SVG)
  );
}

function renderGaze() {
  $('.tile').removeClass('gaze-beam');
  if (!isMedusaActive()) return;
  for (const [r, c] of getGazeTiles()) {
    $(`[data-row=${r}][data-col=${c}]`).addClass('gaze-beam');
  }
}

// ─── Enemy legend panel ───────────────────────────────────────────────────────

function initEnemyPanel() {
  $('#enemy-icon-minotaur').html(MINOTAUR_SVG);
  $('#enemy-icon-harpy').html(HARPY_SVG);
  $('#enemy-icon-medusa').html(MEDUSA_SVG);
  $('#enemy-icon-lamia').html(LAMIA_SVG);
  renderEnemyPanel();
}

function renderEnemyPanel() {
  const minotaurOn = isMinotaurActive();
  const harpyOn    = isHarpyActive();
  const medusaOn   = isMedusaActive();

  $('#btn-toggle-minotaur')
    .text(minotaurOn ? 'Remove' : 'Add')
    .toggleClass('enemy-btn-add', !minotaurOn);
  $('#enemy-row-minotaur').toggleClass('enemy-inactive', !minotaurOn);

  $('#btn-toggle-harpy')
    .text(harpyOn ? 'Remove' : 'Add')
    .toggleClass('enemy-btn-add', !harpyOn);
  $('#enemy-row-harpy').toggleClass('enemy-inactive', !harpyOn);

  $('#btn-toggle-medusa')
    .text(medusaOn ? 'Remove' : 'Add')
    .toggleClass('enemy-btn-add', !medusaOn);
  $('#enemy-row-medusa').toggleClass('enemy-inactive', !medusaOn);

  const lamiaOn = isLamiaActive();
  $('#btn-toggle-lamia')
    .text(lamiaOn ? 'Remove' : 'Add')
    .toggleClass('enemy-btn-add', !lamiaOn);
  $('#enemy-row-lamia').toggleClass('enemy-inactive', !lamiaOn);
}

// ─── Full redraw ──────────────────────────────────────────────────────────────

function fullRender(currentPlayerId, phase) {
  renderBoard();
  renderGaze();
  renderPlayers();
  if (isMinotaurActive()) renderMinotaur(); else $('.token-minotaur').remove();
  if (isHarpyActive())    renderHarpy();    else $('.token-harpy').remove();
  if (isMedusaActive())   renderMedusa();   else $('.token-medusa').remove();
  if (isLamiaActive())    renderLamia();    else $('.token-lamia').remove();
  renderInfo(currentPlayerId, phase);
}
