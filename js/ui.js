// ─── Rendering & animation ────────────────────────────────────────────────────
// The board is an 11×11 CSS grid: the 9×9 tiles surrounded by a ring of push
// arrows (only on pushable rows/cols 1, 3, 5, 7) and four empty corners.
// Every piece (players and enemies) lives in #token-layer, an absolutely
// positioned overlay, so pieces can glide between tiles with CSS transitions.

// Base durations (ms) at Normal speed; "Fast" halves them, and any click during
// an animation hurries the rest of it (see hurryUp).
const PUSH_MS      = 260;  // tile slide during a push
const WALK_STEP_MS = 100;  // player walking one tile
const SLIDE_STEP_MS = 55;  // Minotaur charging one tile
const FLY_STEP_MS  = 150;  // Harpy flying one tile
const LAMIA_STEP_MS = 200; // Lamia slithering one tile
const DEATH_MS     = 380;

const PLAYER_COLORS = {
  red: '#d23c3c', blue: '#2f6fd0', green: '#2f9a3c', yellow: '#d9a400'
};

const ENEMY_NAMES = { minotaur: 'Minotaur', harpy: 'Harpy', medusa: 'Medusa', lamia: 'Lamia' };

let tileEls = [];          // tileEls[r][c] = DOM element of that board tile

// ─── Settings & pacing ────────────────────────────────────────────────────────

const settings = { view: 'tilt', hints: true, speed: 'normal' };

function loadSettings() {
  try { Object.assign(settings, JSON.parse(localStorage.getItem('labyrinth-settings') || '{}')); } catch (e) { /* ignore */ }
}
function saveSettings() {
  try { localStorage.setItem('labyrinth-settings', JSON.stringify(settings)); } catch (e) { /* private mode */ }
}

const speedFactor = () => (settings.speed === 'fast' ? 0.5 : 1);
const dur = ms => (hurrying || instantMode ? 0 : Math.round(ms * speedFactor()));

// Fast-forward (catching up with an online game): no animations at all
let instantMode = false;
function setInstantMode(v) {
  instantMode = v;
  document.body.classList.toggle('instant', v);
}

// Every animation pause goes through wait(), so a click can cut them all short.
let hurrying = false;
const pendingWaits = new Set();

function wait(ms) {
  const t = dur(ms);
  if (t <= 0) return Promise.resolve();
  return new Promise(res => {
    const entry = { done: () => { clearTimeout(entry.timer); pendingWaits.delete(entry); res(); } };
    entry.timer = setTimeout(entry.done, t);
    pendingWaits.add(entry);
  });
}

function hurryUp() {
  if (hurrying) return;
  hurrying = true;
  document.body.classList.add('hurry');
  for (const e of [...pendingWaits]) e.done();
}

function endHurry() {
  hurrying = false;
  document.body.classList.remove('hurry');
}

function applySpeedVars() {
  document.body.style.setProperty('--push-ms', `${Math.round(PUSH_MS * speedFactor())}ms`);
}
const cap  = s  => s.charAt(0).toUpperCase() + s.slice(1);

// ─── DOM construction ────────────────────────────────────────────────────────

function buildBoardDOM() {
  const $wrap = $('#board-wrapper').empty();
  tileEls = [];

  $wrap.append('<div class="arrow-gap">');
  for (let c = 0; c < BOARD_SIZE; c++) {
    $wrap.append(makeArrow(PUSHABLE_COLS.includes(c), 'col', c, PUSH_DIR.DOWN, '▼'));
  }
  $wrap.append('<div class="arrow-gap">');

  for (let r = 0; r < BOARD_SIZE; r++) {
    tileEls[r] = [];
    $wrap.append(makeArrow(PUSHABLE_ROWS.includes(r), 'row', r, PUSH_DIR.RIGHT, '▶'));
    for (let c = 0; c < BOARD_SIZE; c++) {
      const $t = $('<div class="tile">').attr({ 'data-row': r, 'data-col': c });
      tileEls[r][c] = $t[0];
      $wrap.append($t);
    }
    $wrap.append(makeArrow(PUSHABLE_ROWS.includes(r), 'row', r, PUSH_DIR.LEFT, '◀'));
  }

  $wrap.append('<div class="arrow-gap">');
  for (let c = 0; c < BOARD_SIZE; c++) {
    $wrap.append(makeArrow(PUSHABLE_COLS.includes(c), 'col', c, PUSH_DIR.UP, '▲'));
  }
  $wrap.append('<div class="arrow-gap">');

  $wrap.append('<div id="token-layer">');
}

// Small apple used for hints; takes the current player's colour via CSS
const MINI_APPLE = `<svg viewBox="0 0 24 24"><path d="M12 7c-2-1.6-6-1-6 3.6C6 15 8.6 19 12 18.4 15.4 19 18 15 18 10.6 18 6 14 5.4 12 7z" fill="currentColor" stroke="#1c0d04" stroke-width="1.4"/><path d="M12 7c0-2 .6-3 1.6-4" stroke="#4a2a0a" stroke-width="1.4" fill="none"/><path d="M12.6 5.4c1.6-1.4 3.6-1.2 4.2-.4-1.2 1.2-2.8 1.4-4.2.4z" fill="#5ab33a"/></svg>`;

function makeArrow(active, type, index, dir, symbol) {
  if (!active) return $('<div class="arrow-gap">');
  return $('<div class="push-arrow">')
    .attr({ 'data-type': type, 'data-index': index, 'data-dir': dir, title: 'Insert the spare tile here' })
    .append($('<span class="arrow-glyph">').text(symbol))
    .append('<div class="arrow-preview">')
    .append(`<div class="arrow-hint">${MINI_APPLE}</div>`);
}

// ─── Tile artwork ─────────────────────────────────────────────────────────────
// Each tile is drawn as raised sandstone walls around a carved marble corridor.
// The corridor arms run past the tile edge so the inset shadow doesn't draw a
// seam where two open sides meet.

function corridorPath(open) {
  const a = 30, b = 70, far = 125, near = -25;
  let d = `M${a} ${a}H${b}V${b}H${a}Z`;
  if (open & DIR.N) d += `M${a} ${near}H${b}V${a + 1}H${a}Z`;
  if (open & DIR.S) d += `M${a} ${b - 1}H${b}V${far}H${a}Z`;
  if (open & DIR.W) d += `M${near} ${a}H${a + 1}V${b}H${near}Z`;
  if (open & DIR.E) d += `M${b - 1} ${a}H${far}V${b}H${b - 1}Z`;
  return d;
}

function appleSVG(color) {
  const fill = PLAYER_COLORS[color];
  return `<g class="art-apple apple-${color}">
    <path d="M50 36 C47 30 46 27 47 24" stroke="#5a3a1a" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <path d="M50 33 C55 26 62 26 64 29 C60 33 55 34 50 33Z" fill="#4c9a32"/>
    <path d="M50 37 C42 31 33 35 33 46 C33 57 41 65 50 63 C59 65 67 57 67 46 C67 35 58 31 50 37Z"
          fill="${fill}" stroke="rgba(0,0,0,.45)" stroke-width="1.8"/>
    <ellipse cx="42" cy="44" rx="3.5" ry="5.5" fill="rgba(255,255,255,.45)" transform="rotate(-25 42 44)"/>
  </g>`;
}

function homeSVG(color) {
  const fill = PLAYER_COLORS[color];
  return `<g class="art-home">
    <circle cx="50" cy="50" r="16" fill="${fill}" fill-opacity=".22" stroke="${fill}" stroke-width="3.5"/>
    <circle cx="50" cy="50" r="9" fill="none" stroke="${fill}" stroke-width="1.5" stroke-dasharray="3 3"/>
  </g>`;
}

function mirrorSVG(rotation) {
  // Even rotations → "\" mirror, odd → "/" (matches the gaze bounce in medusa.js)
  const [x1, y1, x2, y2] = rotation % 2 === 1 ? [33, 67, 67, 33] : [33, 33, 67, 67];
  const line = (stroke, w) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"/>`;
  return `<g class="art-mirror">${line('rgba(40,80,170,.30)', 7)}${line('rgba(200,225,255,.95)', 3)}${line('#fff', 1)}</g>`;
}

function tileSVG(tile) {
  const stone = tile.fixed ? 'url(#lab-stone-fixed)' : 'url(#lab-stone)';
  const studs = tile.fixed
    ? [[15, 15], [85, 15], [15, 85], [85, 85]]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="url(#lab-bronze)" stroke="#4a2e10" stroke-width=".8"/>`).join('')
    : '';
  const path = corridorPath(tile.openSides);

  let item = '';
  if (tile.item && tile.item.type === 'home')  item = homeSVG(tile.item.color);
  if (tile.item && tile.item.type === 'apple') item = appleSVG(tile.item.color);

  const mirror = (tile.shape === 'CORNER' && isMedusaActive()) ? mirrorSVG(tile.rotation) : '';

  return `<svg class="tile-art" viewBox="0 0 100 100" preserveAspectRatio="none">
    <rect width="100" height="100" fill="${stone}"/>
    <rect x="1" y="1" width="98" height="98" fill="none" stroke="rgba(255,235,200,.18)" stroke-width="2"/>
    ${studs}
    <path class="floor" d="${path}" fill="url(#lab-marble)" filter="url(#lab-inset)"/>
    ${mirror}${item}
  </svg>`;
}

// ─── Board rendering ──────────────────────────────────────────────────────────

function renderBoard() {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const el = tileEls[r][c];
      el.innerHTML = tileSVG(getTile(r, c));
      el.classList.toggle('fixed', !!getTile(r, c).fixed);
    }
  }
  renderSpare();
}

function renderSpare() {
  const svg = tileSVG(getSpareTile());
  $('#spare-preview').html(svg);
  $('.arrow-preview').html(svg);
  if (pushPreview) pushPreview.ghost.innerHTML = svg;
}

function renderGaze() {
  $('.tile').removeClass('gaze-beam');
  if (!isMedusaActive()) return;
  for (const [r, c] of getGazeTiles()) tileEls[r][c].classList.add('gaze-beam');
}

// ─── Highlighting ─────────────────────────────────────────────────────────────

const BADGE_ICONS = {
  caught: `<svg viewBox="0 0 24 24"><path d="M12 3C7.3 3 4 6.2 4 10.3c0 2.6 1.3 4.5 3.2 5.6V19h2.1v-1.6h1.6V19h2.2v-1.6h1.6V19h2.1v-3.1c1.9-1.1 3.2-3 3.2-5.6C20 6.2 16.7 3 12 3z" fill="#fbf2dc" stroke="#2a0a0a" stroke-width="1.1"/><circle cx="9" cy="10.6" r="2.1" fill="#2a0a0a"/><circle cx="15" cy="10.6" r="2.1" fill="#2a0a0a"/><path d="M11 14.4h2l-1-1.9z" fill="#2a0a0a"/></svg>`,
  stone:  `<svg viewBox="0 0 24 24"><path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" fill="#e8f0d8" stroke="#1e2a14" stroke-width="1.2"/><ellipse cx="12" cy="12" rx="1.6" ry="3.6" fill="#1e2a14"/></svg>`,
  robbed: `<svg viewBox="0 0 24 24"><text x="12" y="16.5" text-anchor="middle" font-size="13" font-weight="700" fill="#fff" font-family="Georgia,serif">−1</text></svg>`,
  win:    `<svg viewBox="0 0 24 24"><path d="M3 18l1.5-10 4.5 4 3-7 3 7 4.5-4L21 18z" fill="#ffe27a" stroke="#6a4208" stroke-width="1.2" stroke-linejoin="round"/></svg>`,
  slay:   `<svg viewBox="0 0 24 24"><path d="M5 19L17 7l1-3-3 1L3 17zM15 15l4 4M17 13l2 2" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`,
};

function outcomeBadge(o) {
  if (!o) return null;
  if (o.wins)        return { kind: 'win',    tip: 'Your fourth apple: you win here!' };
  if (o.caughtBy)    return { kind: 'caught', tip: `${ENEMY_NAMES[o.caughtBy]} would catch you here` };
  if (o.slaysMedusa) return { kind: 'slay',   tip: 'Strike Medusa from behind!' };
  if (o.petrified)   return { kind: 'stone',  tip: "Medusa's gaze would turn you to stone" };
  if (o.robbed)      return { kind: 'robbed', tip: 'Lamia would steal an apple from you' };
  return null;
}

// Highlight where the player can go; `outcomes` (from computeOutcomes) adds a
// badge to every tile where the move would end badly — or brilliantly.
function highlightReachable(positions, outcomes = null) {
  clearHighlights();
  $('#board-wrapper').addClass('choosing-move');
  for (const [r, c] of positions) {
    const el = tileEls[r][c];
    el.classList.add('reachable');
    const badge = outcomeBadge(outcomes && outcomes.get(`${r},${c}`));
    if (!badge) continue;
    el.classList.add(`outcome-${badge.kind}`);
    el.title = badge.tip;
    el.insertAdjacentHTML('beforeend',
      `<div class="tile-badge badge-${badge.kind}">${BADGE_ICONS[badge.kind]}</div>`);
  }
}

function clearHighlights() {
  $('.tile').removeClass('reachable outcome-win outcome-caught outcome-slay outcome-stone outcome-robbed')
    .removeAttr('title');
  $('.tile-badge').remove();
  $('#board-wrapper').removeClass('choosing-move');
  clearPathPreview();
}

// ─── Path preview (hovering a reachable tile) ─────────────────────────────────

function showPathPreview(path, start) {
  clearPathPreview();
  if (!path || path.length === 0) return;
  const pts = [start, ...path].map(([r, c]) => {
    const { x, y } = tileCenter(r, c);
    return `${x},${y}`;
  }).join(' ');
  const [er, ec] = path[path.length - 1];
  const end = tileCenter(er, ec);
  const wrap = document.getElementById('board-wrapper');
  document.getElementById('token-layer').insertAdjacentHTML('afterbegin',
    `<svg id="path-preview" width="${wrap.clientWidth}" height="${wrap.clientHeight}">
       <polyline points="${pts}" class="path-under"/>
       <polyline points="${pts}" class="path-line"/>
       <circle cx="${end.x}" cy="${end.y}" r="${tileEls[0][0].offsetWidth * 0.12}" class="path-end"/>
     </svg>`);
}

function clearPathPreview() {
  $('#path-preview').remove();
}

// `analysis` (one rotation's Map from analyzeAllPushes) marks arrows whose push
// lets you reach one of your apples safely (or only riskily).
function markLegalArrows(legalPushes, analysis = null) {
  const legalSet = new Set(legalPushes.map(p => `${p.type}-${p.index}-${p.dir}`));
  $('.push-arrow').each(function () {
    const $a = $(this);
    const key = `${$a.data('type')}-${$a.data('index')}-${$a.data('dir')}`;
    const a = analysis && analysis.get(key);
    $a.toggleClass('arrow-legal',   legalSet.has(key));
    $a.toggleClass('arrow-illegal', !legalSet.has(key));
    $a.toggleClass('hint-apple', !!(a && a.safeApples.length));
    $a.toggleClass('hint-risky', !!(a && !a.safeApples.length && a.apples.length));
    $a.toggleClass('hint-stone', !!(a && a.petrified));
    $a.attr('title',
      !a                   ? 'Insert the spare tile here'
      : a.petrified        ? "This push leaves you in Medusa's gaze"
      : a.safeApples.length ? 'Opens a safe path to one of your apples'
      : a.apples.length    ? 'Opens a path to your apple, but an enemy would catch you there'
      :                      'Insert the spare tile here');
  });
}

function clearArrowState() {
  $('.push-arrow').removeClass('arrow-legal arrow-illegal hint-apple hint-risky hint-stone');
}

// Four dots under the spare: lit = that rotation opens a safe apple somewhere.
function renderRotationHints(goodRotations) {
  const $box = $('#rot-hints').empty();
  if (!goodRotations) return;
  const cur = getSpareTile().rotation;
  goodRotations.forEach((good, rot) => {
    $('<button class="rot-dot">')
      .toggleClass('good', good)
      .toggleClass('current', rot === cur)
      .attr('title', good ? 'This rotation opens a safe path to your apple' : 'Rotation ' + (rot + 1))
      .data('rot', rot)
      .appendTo($box);
  });
}

// ─── Piece artwork ────────────────────────────────────────────────────────────

const PAWN_PATH = 'M320 312C386.3 312 440 258.3 440 192C440 125.7 386.3 72 320 72C253.7 72 200 125.7 200 192C200 258.3 253.7 312 320 312zM290.3 368C191.8 368 112 447.8 112 546.3C112 562.7 125.3 576 141.7 576L498.3 576C514.7 576 528 562.7 528 546.3C528 447.8 448.2 368 349.7 368L290.3 368z';

function makePlayerSVG(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="40 20 560 620" width="100%" height="100%">
    <path d="${PAWN_PATH}" fill="${color}" stroke="#fff8e8" stroke-width="34" paint-order="stroke" stroke-linejoin="round"/>
  </svg>`;
}

// Enemy portraits share the apples' style: dark outline, gradient body, soft
// highlight. Classes on inner groups drive the idle animations in style.css.
const OUTLINE = 'stroke="#1e1008" stroke-width="2.2" stroke-linejoin="round"';

const MINOTAUR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  <g class="mino-head">
    <path d="M31 41 C17 39 8 26 13 8 C19 21 26 27 37 31 Z" fill="url(#en-horn)" ${OUTLINE}/>
    <path d="M69 41 C83 39 92 26 87 8 C81 21 74 27 63 31 Z" fill="url(#en-horn)" ${OUTLINE}/>
    <ellipse cx="19" cy="48" rx="10" ry="5.5" transform="rotate(-22 19 48)" fill="#7a4220" ${OUTLINE}/>
    <ellipse cx="81" cy="48" rx="10" ry="5.5" transform="rotate(22 81 48)" fill="#7a4220" ${OUTLINE}/>
    <ellipse cx="20" cy="48" rx="5.5" ry="2.5" transform="rotate(-22 20 48)" fill="#d08a62"/>
    <ellipse cx="80" cy="48" rx="5.5" ry="2.5" transform="rotate(22 80 48)" fill="#d08a62"/>
    <path d="M50 25 C67 25 75 36 73 52 C72 62 67 69 65 77 L35 77 C33 69 28 62 27 52 C25 36 33 25 50 25 Z" fill="url(#en-bull)" ${OUTLINE}/>
    <path d="M40 31 Q44 21 49 30 Q51 20 55 30 Q59 22 61 32 Q50 37 40 31 Z" fill="#3a1d0a"/>
    <ellipse cx="41" cy="36" rx="7" ry="3" fill="rgba(255,235,200,.28)" transform="rotate(-20 41 36)"/>
    <path d="M33 45 L46 50" stroke="#1e1008" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M67 45 L54 50" stroke="#1e1008" stroke-width="3.2" stroke-linecap="round"/>
    <circle class="mino-eye" cx="40" cy="53" r="4.3" fill="#ff3a14"/>
    <circle class="mino-eye" cx="60" cy="53" r="4.3" fill="#ff3a14"/>
    <circle cx="40.6" cy="53.4" r="1.7" fill="#2a0000"/>
    <circle cx="59.4" cy="53.4" r="1.7" fill="#2a0000"/>
    <ellipse cx="50" cy="75" rx="17" ry="12" fill="url(#en-snout)" ${OUTLINE}/>
    <ellipse cx="44" cy="75" rx="3" ry="4.2" fill="#3a1608"/>
    <ellipse cx="56" cy="75" rx="3" ry="4.2" fill="#3a1608"/>
    <path d="M44.5 83 Q50 94 55.5 83" fill="none" stroke="#5a3a08" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M44.5 83 Q50 94 55.5 83" fill="none" stroke="url(#en-gold)" stroke-width="2.6" stroke-linecap="round"/>
  </g>
  <circle class="puff puff-l" cx="40" cy="88" r="3.5" fill="#fff"/>
  <circle class="puff puff-r" cx="60" cy="88" r="3.5" fill="#fff"/>
</svg>`;

const HARPY_WING = `
  <g class="harpy-wing">
    <path d="M44 50 C34 34 15 28 3 34 C8 40 9 45 6 51 C13 49 17 53 15 60 C23 57 29 60 33 65 C38 60 42 56 44 50 Z" fill="url(#en-wing)" stroke="#1c0838" stroke-width="2" stroke-linejoin="round"/>
    <path d="M12 39 L31 50 M10 49 L30 55 M18 57 L33 59" stroke="rgba(255,255,255,.3)" stroke-width="1.4" stroke-linecap="round"/>
  </g>`;

const HARPY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  ${HARPY_WING}
  <g transform="translate(100 0) scale(-1 1)">${HARPY_WING}</g>
  <path d="M43 84 L39 95 M45 84 L45 96 M47 84 L50 94" stroke="#7a4a08" stroke-width="3.6" stroke-linecap="round"/>
  <path d="M57 84 L61 95 M55 84 L55 96 M53 84 L50 94" stroke="#7a4a08" stroke-width="3.6" stroke-linecap="round"/>
  <path d="M43 84 L39 95 M45 84 L45 96 M47 84 L50 94" stroke="url(#en-gold)" stroke-width="2" stroke-linecap="round"/>
  <path d="M57 84 L61 95 M55 84 L55 96 M53 84 L50 94" stroke="url(#en-gold)" stroke-width="2" stroke-linecap="round"/>
  <ellipse cx="50" cy="68" rx="12" ry="17" fill="url(#en-wing)" stroke="#1c0838" stroke-width="2"/>
  <path d="M43 64 Q46 68 50 64 Q54 68 57 64 M42 71 Q46 75 50 71 Q54 75 58 71 M44 78 Q47 81 50 78 Q53 81 56 78" fill="none" stroke="rgba(255,230,255,.45)" stroke-width="1.4"/>
  <path d="M38 24 L34 9 L44 21 Z M50 21 L50 5 L55 20 Z M62 24 L66 9 L56 21 Z" fill="#c290f8" stroke="#1c0838" stroke-width="1.6" stroke-linejoin="round"/>
  <circle cx="50" cy="39" r="17" fill="#5a2696" stroke="#1c0838" stroke-width="2"/>
  <ellipse cx="50" cy="41" rx="11.5" ry="12.5" fill="url(#en-harpy-face)" stroke="#1c0838" stroke-width="1.6"/>
  <path d="M40 34 L47 37 M60 34 L53 37" stroke="#1c0838" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="45" cy="40" r="3.6" fill="#ffaa10"/>
  <circle cx="55" cy="40" r="3.6" fill="#ffaa10"/>
  <circle cx="45" cy="40.3" r="1.6" fill="#1a0500"/>
  <circle cx="55" cy="40.3" r="1.6" fill="#1a0500"/>
  <circle cx="44" cy="39" r=".8" fill="#fff"/>
  <circle cx="54" cy="39" r=".8" fill="#fff"/>
  <path d="M46 45.5 L54 45.5 L50 53 Z" fill="url(#en-gold)" stroke="#5a3a08" stroke-width="1.2" stroke-linejoin="round"/>
  <ellipse cx="43" cy="31" rx="5" ry="2.2" fill="rgba(255,255,255,.3)" transform="rotate(-25 43 31)"/>
</svg>`;

// Each snake curls out from a root on Medusa's head; the root is its pivot.
const MEDUSA_SNAKES = [
  [32, 48, 'M32 48 C20 44 22 30 12 28', 12, 28],
  [38, 38, 'M38 38 C32 26 21 23 24 10', 24, 10],
  [50, 35, 'M50 35 C45 24 56 16 50 5',  50, 5],
  [62, 38, 'M62 38 C68 26 79 23 76 10', 76, 10],
  [68, 48, 'M68 48 C80 44 78 30 88 28', 88, 28],
  [31, 62, 'M31 62 C19 63 17 74 9 71',  9, 71],
  [69, 62, 'M69 62 C81 63 83 74 91 71', 91, 71],
].map(([rx, ry, d, hx, hy], i) => `
  <g class="snake" style="transform-origin:${rx}px ${ry}px;animation-delay:${-i * 0.37}s">
    <path d="${d}" fill="none" stroke="#10331a" stroke-width="7" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="#3caa48" stroke-width="4.6" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="#b8ec7a" stroke-width="1.5" stroke-dasharray="2 4" stroke-linecap="round"/>
    <circle cx="${hx}" cy="${hy}" r="4.3" fill="#3caa48" stroke="#10331a" stroke-width="1.6"/>
    <circle cx="${hx - 1.3}" cy="${hy - 1}" r=".9" fill="#ff3020"/>
    <circle cx="${hx + 1.3}" cy="${hy - 1}" r=".9" fill="#ff3020"/>
  </g>`).join('');

const MEDUSA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  ${MEDUSA_SNAKES}
  <ellipse cx="50" cy="59" rx="20" ry="24" fill="url(#en-medusa-skin)" stroke="#10331a" stroke-width="2.2"/>
  <path d="M31 46 Q50 34 69 46" fill="none" stroke="#5a3a08" stroke-width="5" stroke-linecap="round"/>
  <path d="M31 46 Q50 34 69 46" fill="none" stroke="url(#en-gold)" stroke-width="3.2" stroke-linecap="round"/>
  <circle cx="50" cy="40.5" r="3.4" fill="#d02040" stroke="#5a0a18" stroke-width="1.2"/>
  <path d="M37 52 L46 54 M63 52 L54 54" stroke="#10331a" stroke-width="2.4" stroke-linecap="round"/>
  <ellipse class="medusa-eye" cx="42" cy="58" rx="5.2" ry="3.8" fill="#fff27a"/>
  <ellipse class="medusa-eye" cx="58" cy="58" rx="5.2" ry="3.8" fill="#fff27a"/>
  <ellipse cx="42" cy="58" rx="1.1" ry="3.3" fill="#141400"/>
  <ellipse cx="58" cy="58" rx="1.1" ry="3.3" fill="#141400"/>
  <path d="M50 61 L48 67 L51 67" fill="none" stroke="#2d7342" stroke-width="1.4" stroke-linecap="round"/>
  <path d="M42 72 Q50 77 58 72 Q50 74.5 42 72 Z" fill="#1d5530" stroke="#10331a" stroke-width="1.2"/>
  <path d="M45.5 73.5 L46.5 78 L47.5 73.8 M54.5 73.5 L53.5 78 L52.5 73.8" fill="#fff" stroke="#10331a" stroke-width=".6"/>
  <ellipse cx="40" cy="50" rx="6" ry="2.4" fill="rgba(255,255,255,.3)" transform="rotate(-20 40 50)"/>
</svg>`;

const LAMIA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  <path d="M22 87 C8 80 16 66 34 68 C54 70 72 70 80 81 C86 91 70 96 55 91 C46 88 38 92 30 95"
        fill="none" stroke="#0a3038" stroke-width="13" stroke-linecap="round"/>
  <path d="M22 87 C8 80 16 66 34 68 C54 70 72 70 80 81 C86 91 70 96 55 91 C46 88 38 92 30 95"
        fill="none" stroke="url(#en-scale)" stroke-width="9.5" stroke-linecap="round"/>
  <path d="M22 87 C8 80 16 66 34 68 C54 70 72 70 80 81 C86 91 70 96 55 91 C46 88 38 92 30 95"
        fill="none" stroke="#b6fff4" stroke-width="2.6" stroke-dasharray="3 6" stroke-linecap="round" opacity=".7"/>
  <g class="lamia-body">
    <path d="M37 73 C35 62 37 53 50 51 C63 53 65 62 63 73 Z" fill="url(#en-scale)" stroke="#0a3038" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M42 60 Q46 63 50 60 Q54 63 58 60 M40 67 Q45 70 50 67 Q55 70 60 67" fill="none" stroke="rgba(220,255,250,.5)" stroke-width="1.3"/>
    <path d="M35 38 C32 19 68 19 65 38 C66 46 64 51 61 53 L39 53 C36 51 34 46 35 38 Z" fill="#1c1236" stroke="#0a0614" stroke-width="2" stroke-linejoin="round"/>
    <ellipse cx="50" cy="39" rx="10.5" ry="12.5" fill="url(#en-lamia-skin)" stroke="#0a3038" stroke-width="1.8"/>
    <path d="M39 30 Q50 22 61 30 Q55 27 50 29 Q45 27 39 30 Z" fill="#1c1236"/>
    <path d="M40.5 27 L43.5 21 L46.5 26 L50 19 L53.5 26 L56.5 21 L59.5 27" fill="none" stroke="#5a3a08" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M40.5 27 L43.5 21 L46.5 26 L50 19 L53.5 26 L56.5 21 L59.5 27" fill="none" stroke="url(#en-gold)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <ellipse cx="45.5" cy="38.5" rx="3.2" ry="2.6" fill="#ffd030"/>
    <ellipse cx="54.5" cy="38.5" rx="3.2" ry="2.6" fill="#ffd030"/>
    <ellipse cx="45.5" cy="38.5" rx=".9" ry="2.3" fill="#140a00"/>
    <ellipse cx="54.5" cy="38.5" rx=".9" ry="2.3" fill="#140a00"/>
    <path d="M47 45 Q50 46.5 53 45" fill="none" stroke="#a02040" stroke-width="1.6" stroke-linecap="round"/>
    <path class="lamia-tongue" d="M50 46.5 L50 51 M50 51 L48 53.5 M50 51 L52 53.5" stroke="#e02030" stroke-width="1.2" stroke-linecap="round"/>
    <circle cx="38.5" cy="45" r="1.8" fill="url(#en-gold)"/>
    <circle cx="61.5" cy="45" r="1.8" fill="url(#en-gold)"/>
    <ellipse cx="45" cy="32.5" rx="4.5" ry="1.8" fill="rgba(255,255,255,.4)" transform="rotate(-15 45 32.5)"/>
  </g>
</svg>`;

const ENEMY_SVGS = { minotaur: MINOTAUR_SVG, harpy: HARPY_SVG, medusa: MEDUSA_SVG, lamia: LAMIA_SVG };

// ─── Token layer ──────────────────────────────────────────────────────────────

// Where several pieces share a tile, players step aside into the tile corners.
const CORNER_OFFSET = {
  red: [-0.24, -0.24], blue: [0.24, -0.24], green: [-0.24, 0.24], yellow: [0.24, 0.24],
};

const FACING_DEG = { N: 0, E: 90, S: 180, W: 270 };

function tokenEl(id) {
  return document.querySelector(`#token-layer [data-token="${id}"]`);
}

// Pixel centre of a tile within the board wrapper, plus a fractional offset.
function tileCenter(r, c, off = [0, 0]) {
  const el = tileEls[r][c];
  return {
    x: el.offsetLeft + el.offsetWidth  * (0.5 + off[0]),
    y: el.offsetTop  + el.offsetHeight * (0.5 + off[1]),
  };
}

function placeToken(el, r, c, off) {
  const { x, y } = tileCenter(r, c, off);
  el.style.left = `${x}px`;
  el.style.top  = `${y}px`;
  el.dataset.r = r;
  el.dataset.c = c;
}

// The pieces that should be on the board right now: [{ id, kind, pos }]
function currentPieces() {
  const pieces = [];
  for (const id of getPlayerIds()) pieces.push({ id, kind: 'player', pos: getPlayerPos(id) });
  if (isMinotaurActive()) pieces.push({ id: 'minotaur', kind: 'enemy', pos: getMinotaurPos() });
  if (isHarpyActive())    pieces.push({ id: 'harpy',    kind: 'enemy', pos: getHarpyPos() });
  if (isMedusaActive())   pieces.push({ id: 'medusa',   kind: 'enemy', pos: getMedusaPos() });
  if (isLamiaActive())    pieces.push({ id: 'lamia',    kind: 'enemy', pos: getLamiaPos() });
  return pieces;
}

// Sync the overlay with the game state. Pieces glide to new spots unless instant.
function renderTokens({ instant = false, activePlayer = null } = {}) {
  const layer = document.getElementById('token-layer');
  if (!layer) return;
  if (instant) layer.classList.add('no-anim');

  const pieces = currentPieces();
  const keep   = new Set(pieces.map(p => p.id));
  layer.querySelectorAll('[data-token]').forEach(el => {
    if (!keep.has(el.dataset.token) && !el.classList.contains('dying')) el.remove();
  });

  // Count what shares each tile, to decide centred vs corner placement
  const byCell = {};
  for (const p of pieces) (byCell[p.pos.join(',')] ||= []).push(p);

  for (const p of pieces) {
    let el = tokenEl(p.id);
    if (!el) {
      el = document.createElement('div');
      el.dataset.token = p.id;
      el.className = `token token-${p.kind} token-${p.id}`;
      el.innerHTML = p.kind === 'player' ? makePlayerSVG(PLAYER_COLORS[p.id]) : ENEMY_SVGS[p.id];
      if (p.id === 'medusa') el.insertAdjacentHTML('afterbegin', '<div class="facing"></div>');
      layer.appendChild(el);
      placeToken(el, p.pos[0], p.pos[1]);
      el.classList.add('spawn');
      setTimeout(() => el.classList.remove('spawn'), 400);
    }

    let off = [0, 0];
    if (p.kind === 'player') {
      const shared = byCell[p.pos.join(',')];
      const item   = getTile(p.pos[0], p.pos[1]).item;
      const foreignApple = item && item.type === 'apple' && item.color !== p.id;
      if (shared.length > 1 || foreignApple) off = CORNER_OFFSET[p.id];
      el.classList.toggle('petrified', isPetrified(p.id));
      el.classList.toggle('active-player', p.id === activePlayer);
    }
    if (p.id === 'lamia') el.classList.toggle('resting', isLamiaResting());
    if (p.id === 'medusa') el.style.setProperty('--facing', `${FACING_DEG[getMedusaFacing()]}deg`);
    placeToken(el, p.pos[0], p.pos[1], off);
  }

  if (instant) {
    void layer.offsetWidth; // commit positions before transitions return
    layer.classList.remove('no-anim');
  }
}

// ─── Animations ───────────────────────────────────────────────────────────────

// Glide a piece through each cell of `path` in turn.
async function animateTokenPath(id, path, stepMs) {
  const el = tokenEl(id);
  if (!el || path.length === 0) return;
  el.style.transitionDuration = `${dur(stepMs)}ms`;
  el.classList.add('moving');
  for (const [r, c] of path) {
    placeToken(el, r, c);
    await wait(stepMs);
  }
  el.classList.remove('moving');
  el.style.transitionDuration = '';
}

// One continuous glide to the last cell of a straight path (Minotaur charge).
async function animateTokenCharge(id, path, stepMs) {
  const el = tokenEl(id);
  if (!el || path.length === 0) return;
  const ms = stepMs * path.length;
  el.style.transitionDuration = `${dur(ms)}ms`;
  el.classList.add('moving', 'charging');
  const [r, c] = path[path.length - 1];
  placeToken(el, r, c);
  await wait(ms);
  el.classList.remove('moving', 'charging');
  el.style.transitionDuration = '';
}

async function animateDeath(id) {
  const el = tokenEl(id);
  if (!el) return;
  el.classList.add('dying');
  await wait(DEATH_MS);
  el.remove();
}

// A caught player spins away; renderTokens() then re-creates them at home.
async function animateCaught(id, r, c) {
  floatText(r, c, '−1', 'float-loss');
  await animateDeath(id);
}

// A short label that floats up from a tile ("+1", "−1", ...)
function floatText(r, c, text, cls) {
  const layer = document.getElementById('token-layer');
  const { x, y } = tileCenter(r, c);
  const el = document.createElement('div');
  el.className = `float-text ${cls || ''}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top  = `${y}px`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

// ─── Push preview & animation ─────────────────────────────────────────────────
// Hovering an arrow nudges its line part-way and peeks the spare in; clicking
// carries the same elements through the full slide.

let pushPreview = null; // { key, els, tokens, ghost, exit, dx, dy }

function linePieces(type, index, dir) {
  const els = [];
  for (let k = 0; k < BOARD_SIZE; k++) els.push(type === 'row' ? tileEls[index][k] : tileEls[k][index]);
  const sign = (dir === PUSH_DIR.RIGHT || dir === PUSH_DIR.DOWN) ? 1 : -1;
  const dx = type === 'row' ? sign * (els[1].offsetLeft - els[0].offsetLeft) : 0;
  const dy = type === 'col' ? sign * (els[1].offsetTop  - els[0].offsetTop)  : 0;

  const [er, ec] = getEntryPos(type, index, dir);
  const [xr, xc] = getExitPos(type, index, dir);
  const entryEl  = tileEls[er][ec];

  const ghost = document.createElement('div');
  ghost.className = 'tile ghost-tile';
  ghost.innerHTML = tileSVG(getSpareTile());
  Object.assign(ghost.style, {
    left:   `${entryEl.offsetLeft - dx}px`,
    top:    `${entryEl.offsetTop  - dy}px`,
    width:  `${entryEl.offsetWidth}px`,
    height: `${entryEl.offsetHeight}px`,
  });
  document.getElementById('board-wrapper').appendChild(ghost);

  const tokens = [...document.querySelectorAll('#token-layer [data-token]')].filter(el =>
    type === 'row' ? +el.dataset.r === index : +el.dataset.c === index);

  return { key: `${type}-${index}-${dir}`, els, tokens, ghost, exit: tileEls[xr][xc], xr, xc, dx, dy };
}

// Move a line's pieces `frac` of the way through a push.
function shiftLine(p, frac) {
  const tx = p.dx * frac, ty = p.dy * frac;
  for (const el of [...p.els, p.ghost]) el.style.transform = `translate(${tx}px, ${ty}px)`;
  for (const el of p.tokens) {
    el.style.setProperty('--sx', `${tx}px`);
    el.style.setProperty('--sy', `${ty}px`);
  }
}

// Hovering an arrow shows the board as it would be after the push. With hints
// on, `analysis` also outlines where you could walk and which apples you'd reach.
function previewPush(type, index, dir, analysis = null) {
  clearPushPreview();
  const p = linePieces(type, index, dir);
  p.ghost.classList.add('preview');
  for (const el of [...p.els, ...p.tokens]) el.classList.add('line-preview');
  p.exit.classList.add('exit-preview');
  void p.ghost.offsetWidth;
  for (const el of [...p.els, p.ghost, ...p.tokens]) el.classList.add('sliding');
  shiftLine(p, 1);
  p.full = true;
  pushPreview = p;
  $('#board-wrapper').addClass('previewing');
  if (analysis) showReachPreview(analysis);
}

function showReachPreview(a) {
  const layer  = document.getElementById('token-layer');
  const apples = new Set(a.apples.map(x => x.join(',')));
  const safe   = new Set(a.safeApples.map(x => x.join(',')));
  const html = a.reach.map(([r, c]) => {
    const el  = tileEls[r][c]; // offsetLeft/Top ignore transforms: the cell itself
    const key = `${r},${c}`;
    const cls = safe.has(key) ? 'apple-safe' : apples.has(key) ? 'apple-risky' : '';
    return `<div class="reach-cell ${cls}" style="left:${el.offsetLeft}px;top:${el.offsetTop}px;width:${el.offsetWidth}px;height:${el.offsetHeight}px"></div>`;
  }).join('');
  layer.insertAdjacentHTML('afterbegin', `<div id="reach-preview">${html}</div>`);
}

function clearPushPreview() {
  const p = pushPreview;
  if (!p) return;
  pushPreview = null;
  $('#board-wrapper').removeClass('previewing');
  $('#reach-preview').remove();
  shiftLine(p, 0);
  p.exit.classList.remove('exit-preview');
  for (const el of [...p.els, ...p.tokens]) el.classList.remove('line-preview');
  p.ghost.classList.add('fading');
  setTimeout(() => {
    p.ghost.remove();
    for (const el of [...p.els, ...p.tokens]) el.classList.remove('sliding');
  }, 200);
}

// Slide a row/column one tile, with the spare sliding in from the arrow side.
// Resolves with a cleanup function: call it right after doPush(), then render,
// all in the same tick so the reset is never painted.
async function animatePush(type, index, dir) {
  let p;
  if (pushPreview && pushPreview.key === `${type}-${index}-${dir}`) {
    p = pushPreview;           // carry on from the hover preview
    pushPreview = null;
    $('#board-wrapper').removeClass('previewing');
    $('#reach-preview').remove();
  } else {
    clearPushPreview();
    p = linePieces(type, index, dir);
    void p.ghost.offsetWidth;  // start transitions from the untransformed state
  }
  for (const el of [...p.els, ...p.tokens]) el.classList.remove('line-preview');
  p.exit.classList.remove('exit-preview');
  for (const el of [...p.els, p.ghost, ...p.tokens]) el.classList.add('sliding');
  p.exit.classList.add('pushed-out');
  for (const el of p.tokens) {
    if (+el.dataset.r === p.xr && +el.dataset.c === p.xc) el.classList.add('pushed-out');
  }
  const alreadyThere = !!p.full;
  shiftLine(p, 1);

  await wait(alreadyThere ? 60 : PUSH_MS);

  return () => {
    document.getElementById('token-layer').classList.add('no-anim');
    for (const el of [...p.els, p.ghost, ...p.tokens]) el.classList.remove('sliding', 'pushed-out');
    shiftLine(p, 0);
    p.ghost.remove();
  };
}

// ─── Info panel ───────────────────────────────────────────────────────────────

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// A player's display name: their chosen name online, else the colour
function playerLabel(id) {
  const n = typeof gameConfig !== 'undefined' && gameConfig && gameConfig.names && gameConfig.names[id];
  return n ? String(n) : cap(id);
}

function renderInfo(currentPlayerId, phase) {
  const mine = isMyTurn();
  $('#current-player-name')
    .text(playerLabel(currentPlayerId) +
      (!Net.isOnline() || !mine ? '' : Net.ownsSeat(currentPlayerId) ? ' (you)' : ' (away · you play)'))
    .attr('class', `player-name text-${currentPlayerId}`);
  document.body.dataset.turn = currentPlayerId; // tints the frame, lights your apples
  document.body.classList.toggle('not-my-turn', !mine && !gameOver);

  $('#phase-label').text(
    gameOver                 ? 'Victory! Start a new game to play again'
    : !mine                  ? (phase === 'push' ? 'is choosing where to push…' : 'is choosing where to go…')
    : phase === 'push'       ? 'Rotate the spare, then push it in'
    :                          'Move your piece (or click it to stay)'
  );

  for (const p of PLAYER_DEFS) {
    if (!getPlayerIds().includes(p.id)) continue;
    const count = getCollectedCount(p.id);
    $(`#score-${p.id}`).html(
      Array.from({ length: APPLES_TO_WIN }, (_, i) =>
        `<span class="pip ${i < count ? 'pip-full' : ''}"></span>`).join('')
    );
    $(`#score-row-${p.id}`)
      .toggleClass('score-petrified', isPetrified(p.id))
      .toggleClass('score-current', p.id === currentPlayerId);
  }

  const canRotate = phase === 'push' && !isBusy() && !gameOver && mine;
  $('#btn-rot-left, #btn-rot-right').prop('disabled', !canRotate);
}

// ─── Event log ────────────────────────────────────────────────────────────────

function nameTag(id) {
  const label = ENEMY_NAMES[id] || escapeHtml(playerLabel(id));
  return `<span class="log-name text-${id}">${label}</span>`;
}

// Scoreboard rows: only the colours in play, with names and (online) who is connected
function renderScoreRows() {
  const online = Net.isOnline();
  for (const p of PLAYER_DEFS) {
    const inGame = getPlayerIds().includes(p.id);
    $(`#score-row-${p.id}`)
      .toggle(inGame)
      .toggleClass('score-offline', inGame && online && !Net.isConnected(p.id))
      .toggleClass('score-me', inGame && online && Net.ownsSeat(p.id));
    $(`#score-row-${p.id} .score-name`).text(playerLabel(p.id));
  }
}

function addLog(html, kind = '') {
  const $li = $('<li>').addClass(kind).html(html);
  $('#log-list').prepend($li);
  $('#log-list li').slice(40).remove();
}

function clearLog() { $('#log-list').empty(); }

// ─── Enemy legend panel ───────────────────────────────────────────────────────

function initEnemyPanel() {
  for (const id of Object.keys(ENEMY_SVGS)) $(`#enemy-icon-${id}`).html(ENEMY_SVGS[id]);
  renderEnemyPanel();
}

function renderEnemyPanel() {
  const state = {
    minotaur: isMinotaurActive(), harpy: isHarpyActive(),
    medusa: isMedusaActive(),     lamia: isLamiaActive(),
  };
  for (const [id, on] of Object.entries(state)) {
    $(`#btn-toggle-${id}`).text(on ? 'Remove' : 'Add').toggleClass('enemy-btn-add', !on);
    $(`#enemy-row-${id}`).toggleClass('enemy-inactive', !on);
  }
  $('.btn-enemy-toggle')
    .prop('disabled', enemiesLocked)
    .attr('title', enemiesLocked ? 'Start a new game to change enemies' : '');
  // During play the legend shrinks to icons; descriptions live in tooltips
  $('#enemy-panel').toggleClass('compact', enemiesLocked);
}

// ─── View mode ────────────────────────────────────────────────────────────────

function applyViewMode(mode) {
  settings.view = mode === 'flat' ? 'flat' : 'tilt';
  $('#board-stage').toggleClass('tilt', settings.view === 'tilt');
  saveSettings();
  renderSettings();
}

function renderSettings() {
  $('#set-view').text(settings.view === 'tilt' ? '2.5D' : 'Flat');
  $('#set-hints').text(settings.hints ? 'On' : 'Off').toggleClass('off', !settings.hints);
  $('#set-speed').text(settings.speed === 'fast' ? 'Fast' : 'Normal');
  $('body').toggleClass('no-hints', !settings.hints);
  applySpeedVars();
}

// ─── Winner overlay ───────────────────────────────────────────────────────────

function showWinner(winnerId) {
  $('#winner-title').text(`${playerLabel(winnerId)} wins!`).attr('class', `text-${winnerId}`);
  const canRestart = Net.canRestart();
  $('#btn-restart-overlay').prop('disabled', !canRestart).text(canRestart ? 'Play again' : 'Waiting for the host…');
  $('#winner-overlay').addClass('show');
}

function hideWinner() { $('#winner-overlay').removeClass('show'); }

// ─── Full redraw ──────────────────────────────────────────────────────────────

function fullRender(currentPlayerId, phase, { instant = false } = {}) {
  renderBoard();
  renderGaze();
  renderTokens({ instant, activePlayer: currentPlayerId });
  renderInfo(currentPlayerId, phase);
}
