(function () {
  'use strict';

  const GAMES = window.BH.games;
  const GAME_ORDER = ['uno', 'go-fish', 'old-maid', 'tongits', 'dou-dizhu', 'blackjack', 'speed', 'pusoy-dos'];
  const A = window.BH.audio;
  const renderer = window.BH.renderer.createRenderer(document.getElementById('scene'));
  const $ = (id) => document.getElementById(id);

  let currentGame = null;
  let state = null;
  let playerCount = 3;
  let selectedIds = new Set();
  let hoveredIdx = -1;
  let hoverPick = -1;
  let botTimer = 0;
  let helpIdx = 0;
  let time = 0;
  let lastNow = performance.now();

  const fmt = (txt) => (txt || '').replace(/@(\d+)/g, (_, i) => (Number(i) === 0 ? 'You' : `BOT ${i}`));

  function buildLobby() {
    const grid = $('lobby-grid');
    grid.innerHTML = GAME_ORDER.map((id) => {
      const g = GAMES[id];
      return `<button type="button" class="game-card" data-game="${id}">
        <div class="gc-bar" style="background:${g.theme.feltLight};border-color:${g.theme.accent}"></div>
        <b>${g.name}</b>
        <small>${g.basedOn} · ${g.min}${g.min === g.max ? '' : `–${g.max}`}p</small>
        <p>${g.tagline}</p>
      </button>`;
    }).join('');
    grid.querySelectorAll('.game-card').forEach((btn) => {
      btn.addEventListener('click', () => openSetup(btn.dataset.game));
    });
  }

  function openSetup(gameId) {
    currentGame = GAMES[gameId];
    playerCount = currentGame.defaultPlayers;
    $('lobby-screen').hidden = true;
    $('setup-screen').hidden = false;
    $('setup-title').textContent = currentGame.name;
    $('setup-tag').textContent = `${currentGame.basedOn} — ${currentGame.tagline}`;
    const seg = $('setup-players');
    seg.innerHTML = '';
    for (let p = currentGame.min; p <= currentGame.max; p++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn' + (p === playerCount ? ' on' : '');
      b.textContent = String(p);
      b.addEventListener('click', () => {
        playerCount = p;
        seg.querySelectorAll('.seg-btn').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        A.play('select');
      });
      seg.appendChild(b);
    }
    A.play('select');
  }

  function startRound() {
    if (!currentGame) return;
    state = currentGame.setup(playerCount);
    selectedIds.clear();
    hoveredIdx = -1;
    hoverPick = -1;
    botTimer = currentGame.botDelay / 1000;
    renderer.clearParticles();
    $('setup-screen').hidden = true;
    $('result-modal').hidden = true;
    $('menu-modal').hidden = true;
    $('hud').hidden = false;
    $('game-badge').textContent = currentGame.name;
    A.play('play');
    renderer.addPopup('DEALT!', 240, 126, currentGame.theme.accent);
    syncHud();
  }

  function currentView() {
    if (!currentGame || !state) return null;
    const v = currentGame.view(state, 0);
    return Object.assign({}, v, {
      turn: currentGame.actors(state),
      log: state.log || [],
      result: state.result,
    });
  }

  function syncHud() {
    const view = currentView();
    if (!view) return;
    $('status-text').textContent = fmt(view.status);
    $('log-feed').innerHTML = view.log.slice(-3).map((l) => `<div>${fmt(l)}</div>`).join('');

    const bar = $('action-bar');
    bar.innerHTML = '';
    for (const act of view.actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + (act.primary ? 'primary' : 'ghost');
      b.textContent = fmt(act.label);
      b.addEventListener('click', () => runPlayerAction(act));
      bar.appendChild(b);
    }

    if (view.result && $('result-modal').hidden) {
      const won = view.result.winners.includes(0);
      $('result-title').textContent = won ? 'YOU WIN!' : 'ROUND OVER';
      $('result-title').style.color = won ? '#ffd95c' : '#ff6b7b';
      $('result-text').textContent = fmt(view.result.text);
      $('result-modal').hidden = false;
      if (won) { A.play('win'); renderer.burstConfetti(); }
      else A.play('lose');
    }
  }

  function runPlayerAction(btnDef) {
    if (!currentGame || !state || state.result) return;
    const action = Object.assign({}, btnDef.action);
    if (btnDef.cards) {
      const ids = [...selectedIds];
      if (!ids.length) {
        A.play('error');
        renderer.addPopup('SELECT CARD(S)', 240, 200, '#ff6b7b');
        return;
      }
      if (btnDef.cards === 'one' && ids.length > 1) action.cards = [ids[ids.length - 1]];
      else action.cards = ids;
    }
    try {
      const totalPlayers = currentGame.view(state, 0).players.length;
      const playedCard = action.cards && action.cards[0]
        ? (currentGame.view(state, 0).hand || []).find((c) => c.id === action.cards[0])
        : null;
      const sfx = currentGame.apply(state, 0, action);
      if (action.type === 'play' || action.type === 'discard' || action.type === 'expose' || action.type === 'add') {
        const pileIdx = currentGame.id === 'speed' ? (action.target ?? 0) : currentGame.id === 'dou-dizhu' ? 1 : 0;
        renderer.animatePlay(totalPlayers, 0, playedCard, pileIdx);
      } else if (action.type === 'draw' || action.type === 'hit' || action.type === 'double' || action.type === 'take') {
        renderer.animateDraw(totalPlayers, 0, false);
      }
      selectedIds.clear();
      A.play(sfx || 'play');
      if (sfx === 'boom') renderer.addShake(8);
      if (!currentGame.realtime) {
        botTimer = Math.max(1.45, ((currentGame.delay ? currentGame.delay(state) : currentGame.botDelay) * 1.45) / 1000);
      }
      syncHud();
    } catch (err) {
      A.play('error');
      renderer.addPopup(err.message || 'Invalid move', 240, 200, '#ff6b7b');
    }
  }

  function stepBots() {
    if (!currentGame || !state || state.result) return;
    if (!$('menu-modal').hidden || !$('help-modal').hidden) return;
    const total = currentGame.view(state, 0).players.length;
    for (let seat = 1; seat < total; seat++) {
      const move = currentGame.bot(state, seat);
      if (move) {
        try {
          const botHand = state.hands ? state.hands[seat] : null;
          const playedCard = move.cards && move.cards[0] && botHand
            ? botHand.find((c) => c.id === move.cards[0])
            : null;
          const sfx = currentGame.apply(state, seat, move);
          if (move.type === 'play' || move.type === 'discard' || move.type === 'expose' || move.type === 'add') {
            const pileIdx = currentGame.id === 'speed' ? (move.target ?? 0) : currentGame.id === 'dou-dizhu' ? 1 : 0;
            renderer.animatePlay(total, seat, playedCard, pileIdx);
            renderer.addPopup(`Bot ${seat} played`, 240, 118, '#fde68a');
          } else if (move.type === 'draw' || move.type === 'hit' || move.type === 'double' || move.type === 'take') {
            renderer.animateDraw(total, seat, true);
            renderer.addPopup(`Bot ${seat} drew`, 240, 118, '#cbd5e1');
          } else if (move.type === 'pass' || move.type === 'stand' || move.type === 'fold') {
            renderer.addPopup(`Bot ${seat} passed`, 240, 118, '#94a3b8');
          } else if (move.type === 'ask') {
            renderer.addPopup(`Bot ${seat} asks!`, 240, 118, '#38bdf8');
          } else if (move.type === 'catch') {
            renderer.addPopup(`Bot ${seat} CATCH!`, 240, 112, '#fb7185');
          }
          A.play(sfx || 'play');
          if (sfx === 'boom') renderer.addShake(7);
          syncHud();
        } catch (e) {
          console.error('Bot error', e);
        }
        botTimer = Math.max(1.65, ((currentGame.delay ? currentGame.delay(state) : currentGame.botDelay) * 1.55) / 1000);
        return;
      }
    }
  }

  // Help modal
  function openHelp(show) {
    $('help-modal').hidden = !show;
    if (show && currentGame) {
      helpIdx = 0;
      renderHelp();
    }
  }
  function renderHelp() {
    if (!currentGame) return;
    const p = currentGame.help[helpIdx];
    $('help-title').textContent = `${currentGame.name}: ${p.title}`;
    $('help-lines').innerHTML = p.lines.map((l) => `<li>${l}</li>`).join('');
    $('help-page').textContent = `${helpIdx + 1} / ${currentGame.help.length}`;
    $('help-prev').disabled = helpIdx === 0;
    $('help-next').disabled = helpIdx === currentGame.help.length - 1;
  }

  // Wiring
  $('setup-start').addEventListener('click', startRound);
  $('setup-back').addEventListener('click', () => { $('setup-screen').hidden = true; $('lobby-screen').hidden = false; A.play('select'); });
  $('setup-help').addEventListener('click', () => openHelp(true));

  $('btn-menu').addEventListener('click', () => { $('menu-modal').hidden = false; A.play('select'); });
  $('btn-help').addEventListener('click', () => openHelp(true));
  $('btn-mute').addEventListener('click', () => { $('btn-mute').textContent = A.toggleMute() ? '🔇' : '🔊'; });
  $('help-close').addEventListener('click', () => openHelp(false));
  $('help-prev').addEventListener('click', () => { if (helpIdx > 0) { helpIdx--; renderHelp(); A.play('select'); } });
  $('help-next').addEventListener('click', () => { if (helpIdx < currentGame.help.length - 1) { helpIdx++; renderHelp(); A.play('select'); } });

  $('menu-resume').addEventListener('click', () => { $('menu-modal').hidden = true; A.play('select'); });
  $('menu-restart').addEventListener('click', startRound);
  $('menu-lobby').addEventListener('click', () => {
    $('menu-modal').hidden = true;
    $('hud').hidden = true;
    $('lobby-screen').hidden = false;
    state = null;
    currentGame = null;
    renderer.clearParticles();
  });

  $('result-again').addEventListener('click', startRound);
  $('result-lobby').addEventListener('click', () => {
    $('result-modal').hidden = true;
    $('hud').hidden = true;
    $('lobby-screen').hidden = false;
    state = null;
    currentGame = null;
    renderer.clearParticles();
  });

  const canvas = $('scene');
  canvas.addEventListener('pointermove', (e) => {
    const view = currentView();
    if (!view || !$('menu-modal').hidden || !$('help-modal').hidden) { hoveredIdx = -1; hoverPick = -1; return; }
    const pt = renderer.toVirtual(e.clientX, e.clientY);
    if (view.pick) {
      hoverPick = renderer.hitPick(pt.x, pt.y);
      hoveredIdx = -1;
    } else {
      const hit = renderer.hitCard(pt.x, pt.y);
      hoveredIdx = hit ? hit.index : -1;
      hoverPick = -1;
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    const view = currentView();
    if (!view || !$('menu-modal').hidden || !$('help-modal').hidden) return;
    const pt = renderer.toVirtual(e.clientX, e.clientY);
    if (view.pick) {
      const idx = renderer.hitPick(pt.x, pt.y);
      if (idx >= 0) {
        try {
          const totalPlayers = currentGame.view(state, 0).players.length;
          const sfx = currentGame.apply(state, 0, { type: 'take', value: idx });
          renderer.animateDraw(totalPlayers, 0, false);
          A.play(sfx || 'draw');
          botTimer = Math.max(1.45, (currentGame.botDelay * 1.45) / 1000);
          syncHud();
        } catch (err) {
          A.play('error');
        }
      }
      return;
    }
    const hit = renderer.hitCard(pt.x, pt.y);
    if (!hit) return;
    if (selectedIds.has(hit.card.id)) selectedIds.delete(hit.card.id);
    else selectedIds.add(hit.card.id);
    A.play('select');
  });

  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    time += dt;
    renderer.update(dt);

    if (currentGame && state && !state.result && $('menu-modal').hidden && $('help-modal').hidden) {
      botTimer -= dt;
      if (botTimer <= 0) stepBots();
    }

    renderer.render(currentGame, currentView(), time, { selectedIds, hoveredIdx, hoverPick });
    requestAnimationFrame(frame);
  }

  buildLobby();
  requestAnimationFrame(frame);
})();
