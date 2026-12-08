$(function () {
  bindEvents();
  initEnemyPanel();
  // A board to look at behind the start screen
  startGame({ seed: newSeed(), players: ['red', 'blue', 'green', 'yellow'], enemies: { ...DEFAULT_ENEMIES }, names: {} });
  Lobby.init();
});
