// Wall bitmask — a "1" bit means that side is OPEN (passable)
// N=1, E=2, S=4, W=8
const DIR = { N: 1, E: 2, S: 4, W: 8 };

const DIR_OPPOSITE = { N: 'S', E: 'W', S: 'N', W: 'E' };

// Base open-sides masks at rotation=0 for each shape
const TILE_BASE = {
  STRAIGHT: DIR.N | DIR.S,        // 0101 = 5
  CORNER:   DIR.N | DIR.E,        // 0011 = 3
  T:        DIR.N | DIR.E | DIR.S // 0111 = 7
};

// Rotate open-sides mask 90° clockwise once: N→E, E→S, S→W, W→N
function rotateMask90(mask) {
  let result = 0;
  if (mask & DIR.N) result |= DIR.E;
  if (mask & DIR.E) result |= DIR.S;
  if (mask & DIR.S) result |= DIR.W;
  if (mask & DIR.W) result |= DIR.N;
  return result;
}

function rotateMask(mask, times) {
  let m = mask;
  const n = ((times % 4) + 4) % 4;
  for (let i = 0; i < n; i++) m = rotateMask90(m);
  return m;
}

// Create a tile object
// item: null | { type: 'apple' | 'home', color: 'red'|'blue'|'green'|'yellow' }
function createTile(shape, rotation, item = null) {
  return {
    shape,
    rotation,
    openSides: rotateMask(TILE_BASE[shape], rotation),
    item
  };
}

// Rotate an existing tile 90° clockwise
function rotateTile(tile) {
  const newRot = (tile.rotation + 1) % 4;
  return createTile(tile.shape, newRot, tile.item);
}

// Can you pass from tileA into tileB in `dir` direction?
// dir: 'N' | 'E' | 'S' | 'W'
function passable(tileA, tileB, dir) {
  return !!(tileA.openSides & DIR[dir]) && !!(tileB.openSides & DIR[DIR_OPPOSITE[dir]]);
}

// Fisher-Yates shuffle
function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
