// ─── Lobby ────────────────────────────────────────────────────────────────────
// The start screen: play on this device (2–4 players at one screen), or open /
// join an online room. The room screen shows the seats, the enemies and the
// invite link; the host starts the game.

const ENEMY_IDS = ['minotaur', 'harpy', 'medusa', 'lamia'];

const Lobby = {
  screen: null,
  local: { players: ['red', 'blue', 'green', 'yellow'], enemies: { ...DEFAULT_ENEMIES } },

  init() {
    try {
      const saved = JSON.parse(localStorage.getItem('labyrinth-local') || 'null');
      if (saved && Array.isArray(saved.players) && saved.players.length >= 2) this.local = saved;
    } catch (e) { /* ignore */ }
    $('#lobby-name').val(this.savedName());

    $('#lb-local').on('click', () => { Net.leave(); this.showSetup(); });
    $('#lb-create').on('click', () => {
      const name = this.takeName();
      if (name) Net.createRoom(name);
    });
    $('#lb-join').on('click', () => this.join());
    $('#lobby-code').on('keydown', e => { if (e.key === 'Enter') this.join(); })
                    .on('input', function () { this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    $('#lobby-name').on('keydown', e => { if (e.key === 'Enter' && $('#lobby-code').val()) this.join(); });

    $('#seat-grid').on('click', '.seat', e => this.clickSeat($(e.currentTarget).data('color')));
    $('#enemy-picks').on('click', '.enemy-pick', e => this.clickEnemy($(e.currentTarget).data('id')));
    $('#lb-start').on('click', () => (Net.isOnline() ? Net.startOnline() : this.startLocal()));
    $('#lb-back').on('click', () => {
      if (Net.isHost() && Net.conns.size > 0 && !confirm('Close the room? Everyone in it will be disconnected.')) return;
      Net.leave();
      this.showHome();
    });
    $('#lb-copy').on('click', () => this.copyLink());
    $('#lb-msg-home').on('click', () => { Net.leave(); this.showHome(); });
    $('#lb-rejoin').on('click', () => Net.joinRoom(Net.code, Net.name));

    // Invite link: …#room=CODE
    const m = location.hash.match(/room=([A-Za-z0-9]{5})/);
    if (m) {
      $('#lobby-code').val(m[1].toUpperCase());
      history.replaceState(null, '', location.pathname + location.search);
      if (this.savedName()) { this.join(); return; }
      this.status('Enter your name, then press Join.');
    }
    this.showHome();
  },

  // ── Name ──
  savedName() {
    try { return localStorage.getItem('labyrinth-name') || ''; } catch (e) { return ''; }
  },
  takeName() {
    const name = cleanName($('#lobby-name').val());
    if (!name) {
      this.status('Enter your name first.', true);
      $('#lobby-name').trigger('focus');
      return null;
    }
    try { localStorage.setItem('labyrinth-name', name); } catch (e) { /* private mode */ }
    return name;
  },
  join() {
    const code = String($('#lobby-code').val() || '').toUpperCase();
    if (code.length !== 5) { this.status('Room codes have 5 characters.', true); $('#lobby-code').trigger('focus'); return; }
    const name = this.takeName();
    if (name) Net.joinRoom(code, name);
  },

  // ── Screens ──
  visible() { return $('#lobby').hasClass('show'); },
  show(screen) {
    this.screen = screen;
    $('#lobby').addClass('show');
    $('#lobby [data-screen]').each(function () { $(this).toggle($(this).data('screen') === screen); });
    this.updateGameButtons();
  },
  hide() {
    $('#lobby').removeClass('show');
    this.status('');
    this.updateGameButtons();
  },
  showHome()  { this.show('home'); },
  showSetup() { this.renderSetup(); this.show('setup'); },
  showRoom()  { this.renderSetup(); if (this.screen !== 'setup' || !this.visible()) this.show('setup'); },
  showMessage(title, text, canRejoin) {
    $('#msg-title').text(title);
    $('#msg-text').text(text);
    $('#lb-rejoin').toggle(!!canRejoin);
    this.show('message');
  },
  status(text, isError = false) {
    $('#lobby-status').text(text || '').toggleClass('error', !!isError).toggle(!!text);
  },

  // ── Seats & enemies (one screen for local and online setup) ──
  renderSetup() {
    const online = Net.isOnline();
    const room   = Net.room;
    const host   = Net.isHost();

    $('#room-head').toggle(online);
    if (online) $('#room-code').text(Net.code || '');
    $('#setup-title').text(online ? 'Room' : 'Players at this screen');

    const $grid = $('#seat-grid').empty();
    for (const color of SEAT_COLORS) {
      const $s = $('<button class="seat">').addClass(`seat-${color}`).data('color', color);
      const $name = $('<span class="seat-name">');
      const $note = $('<span class="seat-note">');
      if (online) {
        const s = room && room.seats[color];
        if (s) {
          $s.addClass('taken');
          $name.text(s.name);
          const notes = [];
          if (s.cid === Net.cid) notes.push('you');
          if (room && s.cid === room.hostCid) notes.push('host');
          if (!s.online) notes.push('away');
          $note.text(notes.join(' · '));
          if (s.cid === Net.cid) $s.addClass('mine');
        } else {
          $name.text('Free seat');
          $note.text(room && room.started ? '' : 'click to sit here');
          $s.addClass('free');
        }
      } else {
        const on = this.local.players.includes(color);
        $s.toggleClass('taken', on).toggleClass('free', !on);
        $name.text(on ? cap(color) : 'No player');
        $note.text(on ? 'click to remove' : 'click to add');
      }
      $s.append(`<span class="seat-dot bg-${color}"></span>`, $('<span class="seat-text">').append($name, $note));
      $grid.append($s);
    }

    const enemies = online ? (room ? room.enemies : DEFAULT_ENEMIES) : this.local.enemies;
    const canEdit = !online || host;
    const $picks = $('#enemy-picks').empty();
    for (const id of ENEMY_IDS) {
      $('<button class="enemy-pick">')
        .data('id', id)
        .toggleClass('on', !!enemies[id])
        .prop('disabled', !canEdit)
        .attr('title', $(`#enemy-row-${id}`).attr('title') || '')
        .append(`<span class="enemy-pick-icon">${ENEMY_SVGS[id]}</span>`, $('<span>').text(ENEMY_NAMES[id]))
        .appendTo($picks);
    }

    const count = online ? (room ? SEAT_COLORS.filter(c => room.seats[c]).length : 0) : this.local.players.length;
    const mySeat = online && room && SEAT_COLORS.some(c => room.seats[c] && room.seats[c].cid === Net.cid);
    $('#lb-start').toggle(!online || host).prop('disabled', count < 2);
    $('#lb-back').text(online ? 'Leave room' : 'Back');
    $('#lobby-hint').text(
      !online  ? 'Players take turns at this screen. Pick 2–4 colours.'
      : host   ? (count < 2 ? 'Send the code or the link to your friends. The game needs at least 2 players.'
                            : `${count} players ready. Start when everyone is in.`)
      : !mySeat ? 'All seats are taken: you can watch the game.'
      :          'Waiting for the host to start the game…'
    );
  },

  clickSeat(color) {
    if (Net.isOnline()) {
      if (!Net.room || Net.room.started || Net.room.seats[color]) return;
      if (Net.isHost()) Net.hostSit(color); else Net.guestSit(color);
      return;
    }
    const ps = this.local.players;
    if (ps.includes(color)) { if (ps.length > 2) ps.splice(ps.indexOf(color), 1); }
    else ps.push(color);
    this.saveLocal();
    this.renderSetup();
  },

  clickEnemy(id) {
    if (Net.isOnline()) { Net.toggleEnemy(id); return; }
    this.local.enemies[id] = !this.local.enemies[id];
    this.saveLocal();
    this.renderSetup();
  },

  saveLocal() {
    try { localStorage.setItem('labyrinth-local', JSON.stringify(this.local)); } catch (e) { /* private mode */ }
  },

  copyLink() {
    const url = `${location.origin}${location.pathname}#room=${Net.code}`;
    const done = () => { $('#lb-copy').text('Link copied!'); setTimeout(() => $('#lb-copy').text('Copy invite link'), 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => prompt('Invite link:', url));
    else prompt('Invite link:', url);
  },

  // ── Starting ──
  startLocal() {
    this.hide();
    startGame({ seed: newSeed(), players: [...this.local.players], enemies: { ...this.local.enemies }, names: {} });
  },

  // "New game" in the side panel
  newGame() {
    if (Net.mode === 'host') Net.backToLobby();
    else if (Net.mode === 'guest') {
      if (!confirm('Leave this room?')) return;
      Net.leave();
      this.showHome();
    } else this.showSetup();
  },

  // "Play again" on the victory card
  playAgain() {
    if (Net.mode === 'host') Net.startOnline();
    else if (Net.mode === 'local') this.startLocal();
  },

  updateGameButtons() {
    $('#btn-restart').text(Net.mode === 'host' ? 'Back to the room' : Net.mode === 'guest' ? 'Leave room' : 'New game');
    $('#room-tag').text(Net.isOnline() && Net.code ? `· Room ${Net.code}` : '');
  },
};
