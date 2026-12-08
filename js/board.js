// ─── Board layout ────────────────────────────────────────────────────────────
// 9x9 grid. Fixed tiles sit at every (even-row, even-col) intersection —
// their row AND column are never pushed, so they can never leave the board.
// Pushable rows: 1, 3, 5, 7  |  Pushable cols: 1, 3, 5, 7
// Movable tiles: 81 − 25 fixed = 56 on the board + 1 spare = 57.
// A push inserts the spare at one end; the tile pushed out becomes the new spare.
// ─────────────────────────────────────────────────────────────────────────────

const BOARD_SIZE    = 9;
const PUSHABLE_ROWS = [1, 3, 5, 7];
const PUSHABLE_COLS = [1, 3, 5, 7];

function isFixed(row, col) {
  return row % 2 === 0 && col % 2 === 0;
}

// ─── Fixed tile definitions ───────────────────────────────────────────────────
// [shape, rotation, item]
// Rotations (clockwise from N): 0=N+E open, 1=E+S open, 2=S+W open, 3=W+N open
// T rotations:                  0=N+E+S, 1=E+S+W, 2=S+W+N, 3=W+N+E
const FIXED_DEFS = {
  // Player homes — true board corners
  '0,0': ['CORNER', 1, { type: 'home', color: 'red'    }],  // open E,S
  '0,8': ['CORNER', 2, { type: 'home', color: 'blue'   }],  // open S,W
  '8,0': ['CORNER', 0, { type: 'home', color: 'green'  }],  // open N,E
  '8,8': ['CORNER', 3, { type: 'home', color: 'yellow' }],  // open W,N

  // Top-edge T-tiles (row 0, open toward interior)
  '0,2': ['T', 1, null], '0,4': ['T', 1, null], '0,6': ['T', 1, null],

  // Bottom-edge T-tiles (row 8)
  '8,2': ['T', 3, null], '8,4': ['T', 3, null], '8,6': ['T', 3, null],

  // Left-edge T-tiles (col 0)
  '2,0': ['T', 0, null], '4,0': ['T', 0, null], '6,0': ['T', 0, null],

  // Right-edge T-tiles (col 8)
  '2,8': ['T', 2, null], '4,8': ['T', 2, null], '6,8': ['T', 2, null],

  // Interior T-tiles (varied rotations for visual interest)
  '2,2': ['T', 3, null], '2,4': ['T', 1, null], '2,6': ['T', 0, null],
  '4,2': ['T', 2, null], '4,4': ['T', 0, null], '4,6': ['T', 2, null],
  '6,2': ['T', 1, null], '6,4': ['T', 3, null], '6,6': ['T', 1, null],
};

// ─── Player definitions ───────────────────────────────────────────────────────
const PLAYER_DEFS = [
  { id: 'red',    homePos: [0, 0] },
  { id: 'blue',   homePos: [0, 8] },
  { id: 'green',  homePos: [8, 0] },
  { id: 'yellow', homePos: [8, 8] },
];

// ─── Board state ──────────────────────────────────────────────────────────────
// Colours taking part in this game (2–4); the others' homes stay empty
let activePlayerIds = PLAYER_DEFS.map(p => p.id);
function setActivePlayers(ids) {
  activePlayerIds = PLAYER_DEFS.map(p => p.id).filter(id => ids.includes(id));
}

let board           = [];   // board[row][col] = tile object
let playerPositions = {};   // { red:[r,c], blue:[r,c], green:[r,c], yellow:[r,c] }
let minotaurPos      = [3, 3];
let harpyPos         = [5, 5];
let medusaPos        = [4, 4];
let medusaFacing     = 'S';
let lamiaPos         = [1, 7];
let minotaurActive   = true;
let harpyActive      = true;
let medusaActive     = false;
let lamiaActive      = false;
let petrifiedPlayers = new Set();
let spareTile        = null; // the tile held off-board, inserted by the next push

// ─── Initialisation ───────────────────────────────────────────────────────────
function initBoard() {
  // Build pool of 57 movable tiles: 56 for the board + 1 spare
  const pool = [];
  const movableComposition = { STRAIGHT: 20, CORNER: 25, T: 12 };
  for (const [shape, count] of Object.entries(movableComposition)) {
    for (let i = 0; i < count; i++) {
      pool.push(createTile(shape, Math.floor(rng() * 4)));
    }
  }
  shuffleArray(pool);

  let poolIdx = 0;
  board = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    board[r] = [];
    for (let c = 0; c < BOARD_SIZE; c++) {
      const key = `${r},${c}`;
      if (isFixed(r, c)) {
        const [shape, rotation, item] = FIXED_DEFS[key];
        board[r][c] = createTile(shape, rotation, item);
        board[r][c].fixed = true;
      } else {
        const t = pool[poolIdx++];
        t.fixed = false;
        board[r][c] = t;
      }
    }
  }

  spareTile = pool[poolIdx++];
  spareTile.fixed = false;

  // Fix positions before apple placement so they're excluded from candidates
  minotaurPos = [Math.floor(BOARD_SIZE / 2) - 1, Math.floor(BOARD_SIZE / 2) - 1]; // [3,3]
  harpyPos    = [Math.floor(BOARD_SIZE / 2) + 1, Math.floor(BOARD_SIZE / 2) + 1]; // [5,5] placeholder

  placeApples();

  // Place players on their home tiles
  playerPositions = {};
  for (const p of PLAYER_DEFS) {
    if (!activePlayerIds.includes(p.id)) continue;
    playerPositions[p.id] = [...p.homePos];
  }
}

// Distribute 4 apples per player on random non-home positions
function placeApples() {
  // Only place apples on movable (non-fixed) tiles so they travel with the tile when pushed.
  // Fixed tiles (even row AND even col) never move, so coins on them would appear to jump.
  const minotaurKey = `${minotaurPos[0]},${minotaurPos[1]}`;

  const candidates = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (isFixed(r, c)) continue;
      if (`${r},${c}` === minotaurKey) continue;
      if (board[r][c].item !== null) continue;
      candidates.push([r, c]);
    }
  }
  shuffleArray(candidates);

  let idx = 0;
  for (const color of activePlayerIds) {
    for (let i = 0; i < 4; i++) {
      const [r, c] = candidates[idx++];
      board[r][c].item = { type: 'apple', color };
    }
  }
}

// ─── Accessors ────────────────────────────────────────────────────────────────
function getTile(row, col)        { return board[row][col]; }
function isInBounds(row, col)     { return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE; }
// Home tiles are sanctuaries: no enemy may enter one, so a caught player can
// always respawn there safely. (Homes sit in corners, which pushes never move.)
function isHomeTile(row, col)     { return PLAYER_DEFS.some(p => p.homePos[0] === row && p.homePos[1] === col); }
function enemyCanEnter(row, col)  { return isInBounds(row, col) && !isHomeTile(row, col); }
function getPlayerPos(id)         { return playerPositions[id]; }
function setPlayerPos(id, pos)    { playerPositions[id] = pos; }
function getAllPlayerPositions()   { return playerPositions; }
function getMinotaurPos()         { return minotaurPos; }
function setMinotaurPos(pos)      { minotaurPos = pos; }
function getHarpyPos()            { return harpyPos; }
function setHarpyPos(pos)         { harpyPos = pos; }
function isMinotaurActive()        { return minotaurActive; }
function setMinotaurActive(v)      { minotaurActive = v; }
function isHarpyActive()           { return harpyActive; }
function setHarpyActive(v)         { harpyActive = v; }
function getMedusaPos()            { return medusaPos; }
function setMedusaPos(pos)         { medusaPos = pos; }
function getMedusaFacing()         { return medusaFacing; }
function setMedusaFacing(dir)      { medusaFacing = dir; }
function isMedusaActive()          { return medusaActive; }
function setMedusaActive(v)        { medusaActive = v; }
function getLamiaPos()             { return lamiaPos; }
function setLamiaPos(pos)          { lamiaPos = pos; }
function isLamiaActive()           { return lamiaActive; }
function setLamiaActive(v)         { lamiaActive = v; }
function isPetrified(id)           { return petrifiedPlayers.has(id); }
function setPetrified(id, v)       { v ? petrifiedPlayers.add(id) : petrifiedPlayers.delete(id); }
function clearPetrified()          { petrifiedPlayers.clear(); }
function getPetrifiedPlayers()     { return [...petrifiedPlayers]; }
function getSpareTile()            { return spareTile; }
function allTiles()                { return [...board.flat(), spareTile]; }
function setSpareTile(t)           { spareTile = t; }

// Rotate the spare tile 90° (times = +1 clockwise, -1 counter-clockwise)
function rotateSpare(times) {
  spareTile.rotation  = (((spareTile.rotation + times) % 4) + 4) % 4;
  spareTile.openSides = rotateMask(TILE_BASE[spareTile.shape], spareTile.rotation);
}
