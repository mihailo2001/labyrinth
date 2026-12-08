// ─── Seeded randomness ────────────────────────────────────────────────────────
// Every random choice the rules make (tile shuffle, apple spots, where a dropped
// apple lands) comes from this generator. In an online game all players start
// from the same seed and replay the same actions, so their boards stay identical.

let rngState = (Math.random() * 4294967296) >>> 0;

function seedRng(seed) { rngState = seed >>> 0; }
function getRngState() { return rngState; }
function setRngState(s) { rngState = s; }
function newSeed()     { return (Math.random() * 4294967296) >>> 0; }

// mulberry32
function rng() {
  rngState = (rngState + 0x6D2B79F5) >>> 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
