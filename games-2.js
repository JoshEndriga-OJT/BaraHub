(function (global) {
  'use strict';

  const C = global.BH.cards;
  const { RANKS, SUITS, ACE_LOW, deck, shuffle, fail, pickCards, removeCards, seats, groupBy, cardName, note } = C;

  // ---------- 5. BLACKJACK ----------
  const BJ_ROUNDS = 10;
  const BJ_BETS = [5, 10, 25];
  function bjTotal(hand) {
    let sum = 0, aces = 0;
    for (const c of hand) {
      if (c.rank === 'A') aces++;
      sum += c.rank === 'A' ? 11 : ['J', 'Q', 'K'].includes(c.rank) ? 10 : Number(c.rank);
    }
    while (sum > 21 && aces--) sum -= 10;
    return sum;
  }
  const bjNat = (h) => h.length === 2 && bjTotal(h) === 21;
  const bjDraw = (s) => { if (!s.shoe.length) s.shoe = shuffle(deck()); return s.shoe.pop(); };
  function bjStartBet(s) {
    s.round++;
    s.phase = 'bet';
    s.dealer = [];
    for (const p of s.p) Object.assign(p, { bet: 0, hand: [], done: p.chips < BJ_BETS[0] });
    s.turn = s.p.findIndex((p) => !p.done);
  }
  function bjAdvance(s) {
    const next = s.p.findIndex((p) => p.bet > 0 && !p.done);
    if (next >= 0) { s.turn = next; return; }
    const alive = s.p.some((p) => p.bet && bjTotal(p.hand) <= 21);
    while (alive && bjTotal(s.dealer) < 17) s.dealer.push(bjDraw(s));
    const dealer = bjTotal(s.dealer);
    s.p.forEach((p, i) => {
      if (!p.bet) return;
      const mine = bjTotal(p.hand);
      let pay = 0;
      if (mine > 21) pay = 0;
      else if (bjNat(p.hand)) pay = bjNat(s.dealer) ? p.bet : Math.floor(p.bet * 2.5);
      else if (bjNat(s.dealer)) pay = 0;
      else if (dealer > 21 || mine > dealer) pay = p.bet * 2;
      else if (mine === dealer) pay = p.bet;
      p.chips += pay;
      const diff = pay - p.bet;
      note(s, `@${i} ${diff > 0 ? `won ${diff}` : diff < 0 ? `lost ${-diff}` : 'pushed'} (${mine > 21 ? 'Bust' : mine}).`);
    });
    s.phase = 'end';
    if (s.round >= BJ_ROUNDS || s.p.every((p) => p.chips < BJ_BETS[0])) {
      const best = Math.max(...s.p.map((p) => p.chips));
      s.result = { winners: seats(s.p.length).filter((i) => s.p[i].chips === best), text: `Game over! Top score: ${best} chips.` };
    }
  }

  const blackjack = {
    id: 'blackjack',
    name: 'Blackjack',
    basedOn: '21',
    tagline: 'Get closer to 21 than the Dealer without busting.',
    theme: { felt: '#163f4a', feltLight: '#1f5968', accent: '#22d3ee', wall: '#0f172a' },
    min: 1,
    max: 5,
    defaultPlayers: 3,
    botDelay: 850,
    setup(n) {
      const s = { p: seats(n).map(() => ({ chips: 100, bet: 0, hand: [], done: false })), shoe: shuffle(deck()), dealer: [], phase: 'bet', turn: 0, round: 0, log: ['Place your bets.'] };
      bjStartBet(s);
      return s;
    },
    actors: (s) => (s.result || s.phase === 'end' ? [] : [s.turn]),
    view(s, seat) {
      const me = s.p[seat];
      const mine = s.turn === seat && !s.result;
      const actions = [];
      if (s.phase === 'bet' && mine) {
        for (const b of BJ_BETS) if (b <= me.chips) actions.push({ label: `Bet ${b}`, action: { type: 'bet', value: b }, primary: b === 10 });
      } else if (s.phase === 'play' && mine) {
        actions.push({ label: 'Hit', action: { type: 'hit' }, primary: true }, { label: 'Stand', action: { type: 'stand' } });
        if (me.hand.length === 2 && me.chips >= me.bet) actions.push({ label: 'Double Down', action: { type: 'double' } });
      } else if (s.phase === 'end' && !s.result) {
        actions.push({ label: 'Next Round', action: { type: 'next' }, primary: true });
      }
      const hidden = s.phase === 'play';
      return {
        players: s.p.map((p) => ({
          count: p.hand.length,
          cards: p.hand,
          info: `${p.chips} chips${p.bet ? ` · bet ${p.bet} · ${bjTotal(p.hand) > 21 ? 'Bust' : bjTotal(p.hand) || ''}` : ''}`,
        })),
        hand: me.hand,
        piles: [{ label: s.dealer.length ? `Dealer: ${hidden ? '?' : bjTotal(s.dealer)}` : 'Dealer', cards: hidden ? s.dealer.slice(0, 1) : s.dealer, hidden: hidden ? 1 : 0 }],
        status: `Round ${s.round}/${BJ_ROUNDS} · ` + (s.phase === 'end' ? 'Round complete.' : mine ? (s.phase === 'bet' ? 'Place your bet.' : `Your hand: ${bjTotal(me.hand)}`) : `Waiting for @${s.turn}…`),
        actions,
      };
    },
    apply(s, seat, a) {
      if (s.result) fail('Match over.');
      if (a.type === 'next') { if (s.phase !== 'end') fail('Round still running.'); bjStartBet(s); return 'play'; }
      if (s.turn !== seat || s.phase === 'end') fail('Not your turn.');
      const p = s.p[seat];
      if (s.phase === 'bet') {
        if (a.type !== 'bet' || !BJ_BETS.includes(a.value) || a.value > p.chips) fail('Invalid bet.');
        p.bet = a.value;
        p.chips -= p.bet;
        const next = s.p.findIndex((q, i) => i > seat && !q.done);
        if (next >= 0) s.turn = next;
        else {
          s.phase = 'play';
          for (const q of s.p) { if (!q.bet) continue; q.hand = [bjDraw(s), bjDraw(s)]; q.done = bjNat(q.hand); }
          s.dealer = [bjDraw(s), bjDraw(s)];
          note(s, `Dealer shows ${cardName(s.dealer[0])}.`);
          if (bjNat(s.dealer)) s.p.forEach((q) => (q.done = true));
          bjAdvance(s);
        }
        return 'draw';
      }
      if (a.type === 'hit') { p.hand.push(bjDraw(s)); if (bjTotal(p.hand) >= 21) p.done = true; }
      else if (a.type === 'stand') { p.done = true; }
      else if (a.type === 'double') {
        if (p.hand.length !== 2 || p.chips < p.bet) fail('Cannot Double Down now.');
        p.chips -= p.bet; p.bet *= 2; p.hand.push(bjDraw(s)); p.done = true;
      } else fail('Unknown move.');
      bjAdvance(s);
      return bjTotal(p.hand) > 21 ? 'boom' : 'play';
    },
    bot(s, seat) {
      if (s.turn !== seat || s.phase === 'end' || s.result) return null;
      const p = s.p[seat];
      if (s.phase === 'bet') return { type: 'bet', value: p.chips >= 60 ? 10 : 5 };
      const mine = bjTotal(p.hand);
      const up = bjTotal(s.dealer.slice(0, 1));
      if (p.hand.length === 2 && p.chips >= p.bet && (mine === 10 || mine === 11) && up < mine) return { type: 'double' };
      return { type: mine < 12 || (mine < 17 && up >= 7) ? 'hit' : 'stand' };
    },
    help: [
      { title: 'Goal', lines: ['Beat the Dealer by getting closer to 21 without going over (Bust).', '10 rounds. Most chips wins.'] },
      { title: 'Moves', lines: ['Hit: draw another card.', 'Stand: keep your total.', 'Double Down: double your bet and draw exactly 1 card.'] },
      { title: 'Payouts', lines: ['Win pays 1:1. Natural Blackjack (two-card 21) pays 3:2. Tie returns your bet.', 'Dealer hits until 17 or higher.'] },
    ],
  };

  // ---------- 6. PUSOY DOS ----------
  const pdPower = (c) => RANKS.indexOf(c.rank) * 4 + SUITS.indexOf(c.suit);
  const pdSort = (h) => [...h].sort((a, b) => pdPower(a) - pdPower(b));
  function pdRate(cards) {
    const n = cards.length;
    const sorted = pdSort(cards);
    const high = pdPower(sorted[n - 1]);
    if (n >= 1 && n <= 3) return sorted.every((c) => c.rank === sorted[0].rank) ? [0, high] : null;
    if (n !== 5) return null;
    const groups = [...groupBy(sorted, (c) => c.rank).values()].sort((a, b) => b.length - a.length);
    const flush = sorted.every((c) => c.suit === sorted[0].suit);
    const straight = sorted.every((c, i) => i === 0 || RANKS.indexOf(c.rank) === RANKS.indexOf(sorted[i - 1].rank) + 1);
    if (straight && flush) return [5, high];
    if (groups[0].length === 4) return [4, RANKS.indexOf(groups[0][0].rank)];
    if (groups[0].length === 3 && groups[1].length === 2) return [3, RANKS.indexOf(groups[0][0].rank)];
    if (flush) return [2, high];
    if (straight) return [1, high];
    return null;
  }
  const pdBeats = (a, b) => {
    const x = pdRate(a), y = pdRate(b);
    return !!x && !!y && a.length === b.length && (x[0] > y[0] || (x[0] === y[0] && x[1] > y[1]));
  };
  function pdCandidates(hand) {
    const h = pdSort(hand);
    const out = h.map((c) => [c]);
    const groups = [...groupBy(h, (c) => c.rank).values()];
    for (const g of groups) {
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
        out.push([g[i], g[j]]);
        for (let k = j + 1; k < g.length; k++) out.push([g[i], g[j], g[k]]);
      }
    }
    for (let st = 0; st + 5 <= RANKS.length; st++) {
      const win = RANKS.slice(st, st + 5).map((r) => h.filter((c) => c.rank === r));
      if (win.every((w) => w.length)) out.push(win.map((w) => w[w.length - 1]), win.map((w) => w[0]));
      for (const suit of SUITS) {
        const run = win.map((w) => w.find((c) => c.suit === suit));
        if (run.every(Boolean)) out.push(run);
      }
    }
    for (const suit of SUITS) {
      const f = h.filter((c) => c.suit === suit);
      if (f.length >= 5) out.push(f.slice(0, 5), f.slice(-5));
    }
    for (const g of groups) {
      const rest = h.filter((c) => c.rank !== g[0].rank);
      if (g.length === 4 && rest.length) out.push([...g, rest[0]]);
      if (g.length >= 3) {
        const pair = groups.find((p) => p !== g && p.length >= 2);
        if (pair) out.push([...g.slice(0, 3), ...pair.slice(0, 2)]);
      }
    }
    return out.filter((c) => pdRate(c));
  }
  function pdNext(s, from) { let seat = from; do seat = (seat + 1) % s.hands.length; while (s.passed.includes(seat)); return seat; }

  const pusoyDos = {
    id: 'pusoy-dos',
    name: 'Pusoy Dos',
    basedOn: 'Climbing',
    tagline: 'Play higher combos to empty all 13 cards first.',
    theme: { felt: '#1f4d36', feltLight: '#2b6b4b', accent: '#a3e635', wall: '#182420' },
    min: 2,
    max: 4,
    defaultPlayers: 4,
    botDelay: 1050,
    setup(n) {
      const cards = shuffle(deck());
      const hands = seats(n).map(() => cards.splice(-13));
      const lowest = pdSort(hands.flat())[0];
      return { hands, turn: hands.findIndex((h) => h.some((c) => c.id === lowest.id)), last: null, passed: [], opener: lowest.id, log: [`${cardName(lowest)} leads first.`] };
    },
    actors: (s) => (s.result ? [] : [s.turn]),
    view(s, seat) {
      const mine = s.turn === seat && !s.result;
      return {
        players: s.hands.map((h, i) => ({ count: h.length, info: s.passed.includes(i) ? 'Passed' : '' })),
        hand: pdSort(s.hands[seat]),
        piles: [{ label: s.last ? `Last: @${s.last.seat}` : 'Table', cards: s.last ? s.last.cards : [] }],
        status: !mine ? `@${s.turn} is thinking…` : s.opener ? `First play must include ${cardName(pdSort(s.hands[seat])[0])}.` : s.last ? 'Beat the last play or Pass.' : 'You lead — play any valid combo.',
        actions: mine
          ? [{ label: 'Play', action: { type: 'play' }, cards: 'some', primary: true }, ...(s.last ? [{ label: 'Pass', action: { type: 'pass' } }] : [])]
          : [],
      };
    },
    apply(s, seat, a) {
      if (s.result) fail('The round is over.');
      if (s.turn !== seat) fail('Not your turn.');
      if (a.type === 'pass') {
        if (!s.last) fail('You must lead.');
        s.passed.push(seat);
        note(s, `@${seat} passed.`);
        s.turn = pdNext(s, seat);
        if (s.turn === s.last.seat) { s.last = null; s.passed = []; }
        return 'pass';
      }
      if (a.type !== 'play') fail('Unknown move.');
      const cards = pickCards(s.hands[seat], a.cards);
      if (!pdRate(cards)) fail('Invalid hand (1, 2, 3, or 5-card combo).');
      if (s.opener && !cards.some((c) => c.id === s.opener)) fail('Your first play must include your lowest card.');
      if (s.last && !pdBeats(cards, s.last.cards)) fail('Must be higher with the same number of cards.');
      removeCards(s.hands[seat], cards);
      s.opener = null;
      s.last = { seat, cards: pdSort(cards) };
      note(s, `@${seat} played ${s.last.cards.map(cardName).join(' ')}.`);
      if (!s.hands[seat].length) { s.result = { winners: [seat], text: `@${seat} emptied their hand first!` }; return 'shout'; }
      s.turn = pdNext(s, seat);
      return 'play';
    },
    bot(s, seat) {
      if (s.turn !== seat || s.phase === 'end' || s.result) return null;
      const all = pdCandidates(s.hands[seat]);
      const ids = (c) => ({ type: 'play', cards: c.map((x) => x.id) });
      if (!s.last) {
        const low = pdSort(s.hands[seat])[0];
        const lead = all.filter((c) => c.some((x) => x.id === low.id)).sort((a, b) => b.length - a.length)[0];
        return ids(lead);
      }
      const win = all.filter((c) => pdBeats(c, s.last.cards)).sort((a, b) => pdRate(a)[0] - pdRate(b)[0] || pdRate(a)[1] - pdRate(b)[1])[0];
      return win ? ids(win) : { type: 'pass' };
    },
    help: [
      { title: 'Goal', lines: ['Be the first player to play all 13 cards.'] },
      { title: 'Ranking', lines: ['Ranks low to high: 3 4 5 6 7 8 9 10 J Q K A 2.', 'Suits low to high: ♣ ♠ ♥ ♦.'] },
      { title: 'Hands', lines: ['Single, pair, triple.', '5-card hands: Straight, Flush, Full House, Four of a Kind + 1, Straight Flush.'] },
    ],
  };

  // ---------- 7. TONGITS ----------
  const tgPts = (c) => Math.min(ACE_LOW.indexOf(c.rank) + 1, 10);
  const tgPos = (c) => ACE_LOW.indexOf(c.rank);
  const tgSort = (h) => [...h].sort((a, b) => a.suit.localeCompare(b.suit) || tgPos(a) - tgPos(b));
  function tgIsMeld(cards) {
    if (cards.length < 3) return false;
    if (cards.every((c) => c.rank === cards[0].rank)) return cards.length <= 4;
    const p = cards.map(tgPos).sort((a, b) => a - b);
    return cards.every((c) => c.suit === cards[0].suit) && p.every((x, i) => i === 0 || x === p[i - 1] + 1);
  }
  function tgMeldsIn(hand) {
    const out = [];
    for (const g of groupBy(hand, (c) => c.rank).values()) {
      if (g.length >= 3) out.push(g);
      if (g.length === 4) for (let i = 0; i < 4; i++) out.push(g.filter((_, j) => j !== i));
    }
    for (const g of groupBy(tgSort(hand), (c) => c.suit).values()) {
      for (let i = 0; i < g.length; i++) for (let j = i + 3; j <= g.length; j++) {
        if (tgIsMeld(g.slice(i, j))) out.push(g.slice(i, j));
      }
    }
    return out;
  }
  function tgDeadwood(hand) {
    let best = hand.reduce((t, c) => t + tgPts(c), 0);
    for (const m of tgMeldsIn(hand)) best = Math.min(best, tgDeadwood(hand.filter((c) => !m.includes(c))));
    return best;
  }
  const tgHasMeld = (s, seat) => s.melds.some((m) => m.owner === seat);
  const tgCanFight = (s, seat) => s.phase === 'draw' && s.turn === seat && tgHasMeld(s, seat) && !s.blocked.includes(seat);
  function tgSettle(s, order, reason) {
    const scores = order.map((seat) => [seat, tgDeadwood(s.hands[seat])]);
    const low = Math.min(...scores.map(([, p]) => p));
    const winner = scores.filter(([, p]) => p === low).pop()[0];
    s.result = { winners: [winner], text: `${reason} @${winner} wins with ${low} points.` };
    for (const i of seats(3)) note(s, `@${i}: ${tgDeadwood(s.hands[i])} pts`);
  }

  const tongits = {
    id: 'tongits',
    name: 'Tongits',
    basedOn: 'Rummy',
    tagline: 'Form melds, sapaw opponents, and call Draw/Fight.',
    theme: { felt: '#5e431c', feltLight: '#7a5926', accent: '#facc15', wall: '#261c12' },
    min: 3,
    max: 3,
    defaultPlayers: 3,
    botDelay: 950,
    setup() {
      const cards = shuffle(deck());
      const hands = seats(3).map((i) => cards.splice(-(i === 0 ? 13 : 12)));
      return { hands, stock: cards, discard: [], melds: [], turn: 0, phase: 'act', blocked: [], caller: -1, challengers: [], log: ['First turn: @0.'] };
    },
    actors: (s) => (s.result ? [] : [s.turn]),
    view(s, seat) {
      const mine = s.turn === seat && !s.result;
      const actions = [];
      if (mine && s.phase === 'draw') {
        actions.push({ label: 'Draw', action: { type: 'draw' }, primary: true });
        if (s.discard.length) actions.push({ label: 'Take Top + Meld', action: { type: 'take' }, cards: 'some' });
        if (tgCanFight(s, seat)) actions.push({ label: 'Call Draw (Fight)', action: { type: 'close' } });
      } else if (mine && s.phase === 'act') {
        actions.push({ label: 'Discard 1', action: { type: 'discard' }, cards: 'one', primary: true });
        actions.push({ label: 'Open Meld', action: { type: 'expose' }, cards: 'some' });
        for (const m of s.melds) actions.push({ label: `Sapaw → @${m.owner} (${m.cards.map((c) => c.rank).join(',')})`, action: { type: 'add', target: m.id }, cards: 'some' });
      } else if (mine) {
        if (tgHasMeld(s, seat)) actions.push({ label: 'Challenge', action: { type: 'challenge' }, primary: true });
        actions.push({ label: 'Fold', action: { type: 'fold' } });
      }
      return {
        players: s.hands.map((h) => ({ count: h.length, cards: s.result ? tgSort(h) : undefined, info: s.result ? `${tgDeadwood(h)} pts` : '' })),
        hand: tgSort(s.hands[seat]),
        piles: [
          { label: 'Discard / Deck', cards: s.discard.slice(-1), hidden: s.stock.length },
          ...s.melds.map((m) => ({ label: `@${m.owner}'s meld`, cards: m.cards })),
        ],
        status: (mine ? (s.phase === 'draw' ? 'Draw from deck, or take top card to meld.' : s.phase === 'act' ? 'Open melds, sapaw, then discard 1.' : `@${s.caller} called Draw/Fight!`) : `@${s.turn} is thinking…`) + ` · Points: ${tgDeadwood(s.hands[seat])}`,
        actions,
      };
    },
    apply(s, seat, a) {
      if (s.result) fail('The round is over.');
      if (s.turn !== seat) fail('Not your turn.');
      const hand = s.hands[seat];
      const checkWin = () => { if (!hand.length) s.result = { winners: [seat], text: `Tongits! @${seat} wins!` }; };
      const open = (cards) => { s.melds.push({ id: s.melds.length, owner: seat, cards: tgSort(cards) }); note(s, `@${seat} melded ${cards.map(cardName).join(' ')}.`); };
      if (s.phase === 'showdown') {
        if (a.type === 'challenge') { if (!tgHasMeld(s, seat)) fail('Need an open meld to challenge.'); s.challengers.push(seat); }
        else if (a.type !== 'fold') fail('Challenge or fold.');
        note(s, `@${seat} ${a.type === 'fold' ? 'folded' : 'challenged'}.`);
        s.turn = (seat + 1) % 3;
        if (s.turn === s.caller) tgSettle(s, [s.caller, ...s.challengers], `@${s.caller} called Draw.`);
        return 'play';
      }
      if (s.phase === 'draw') {
        if (a.type === 'close') {
          if (!tgCanFight(s, seat)) fail('Need an untouched open meld.');
          s.caller = seat; s.phase = 'showdown'; s.turn = (seat + 1) % 3;
          note(s, `@${seat} called Draw/Fight!`);
          return 'shout';
        }
        if (a.type === 'draw') { hand.push(s.stock.pop()); note(s, `@${seat} drew a card.`); }
        else if (a.type === 'take') {
          const top = s.discard[s.discard.length - 1];
          if (!top) fail('Nothing to take.');
          const cards = [...pickCards(hand, a.cards), top];
          if (!tgIsMeld(cards)) fail('Selected cards must form a meld with the top discard.');
          s.discard.pop(); removeCards(hand, cards.slice(0, -1)); open(cards);
        } else fail('Draw first.');
        s.phase = 'act'; s.blocked = s.blocked.filter((i) => i !== seat); checkWin();
        return 'draw';
      }
      if (a.type === 'expose') {
        const cards = pickCards(hand, a.cards);
        if (!tgIsMeld(cards)) fail('A meld is 3–4 of a rank, or 3+ consecutive same suit.');
        removeCards(hand, cards); open(cards); checkWin();
        return 'shout';
      }
      if (a.type === 'add') {
        const m = s.melds.find((x) => x.id === a.target);
        if (!m) fail('No such meld.');
        const cards = pickCards(hand, a.cards);
        if (!tgIsMeld([...m.cards, ...cards])) fail('Those cards do not fit that meld.');
        removeCards(hand, cards); m.cards = tgSort([...m.cards, ...cards]);
        if (m.owner !== seat && !s.blocked.includes(m.owner)) s.blocked.push(m.owner);
        note(s, `@${seat} sapawed @${m.owner}'s meld.`); checkWin();
        return 'play';
      }
      if (a.type === 'discard') {
        const [card] = pickCards(hand, a.cards);
        if (a.cards.length !== 1) fail('Discard exactly 1 card.');
        removeCards(hand, [card]); s.discard.push(card);
        note(s, `@${seat} discarded ${cardName(card)}.`); checkWin();
        if (s.result) return 'play';
        if (!s.stock.length) { tgSettle(s, [1, 2, 0].map((i) => (seat + i) % 3), 'Deck ran out.'); return 'shout'; }
        s.turn = (seat + 1) % 3; s.phase = 'draw';
        return 'play';
      }
      fail('Unknown move.');
    },
    bot(s, seat) {
      if (s.turn !== seat || s.phase === 'end' || s.result) return null;
      const hand = s.hands[seat];
      const ids = (c) => c.map((x) => x.id);
      if (s.phase === 'showdown') return { type: tgHasMeld(s, seat) && tgDeadwood(hand) <= 10 ? 'challenge' : 'fold' };
      if (s.phase === 'draw') {
        if (tgCanFight(s, seat) && tgDeadwood(hand) <= 8) return { type: 'close' };
        const top = s.discard[s.discard.length - 1];
        const m = top && tgMeldsIn([...hand, top]).find((x) => x.includes(top));
        return m ? { type: 'take', cards: ids(m.filter((c) => c !== top)) } : { type: 'draw' };
      }
      const m = tgMeldsIn(hand)[0];
      if (m) return { type: 'expose', cards: ids(m) };
      for (const meld of s.melds) {
        const card = hand.find((c) => tgIsMeld([...meld.cards, c]));
        if (card) return { type: 'add', target: meld.id, cards: [card.id] };
      }
      const sell = [...hand].sort((a, b) => tgDeadwood(hand.filter((c) => c !== a)) - tgDeadwood(hand.filter((c) => c !== b)) || tgPts(b) - tgPts(a))[0];
      return { type: 'discard', cards: [sell.id] };
    },
    help: [
      { title: 'Goal', lines: ['Empty your hand (Tongits) or hold the lowest deadwood points (Ace=1, 2–10 face value, J/Q/K=10).'] },
      { title: 'Melds & Sapaw', lines: ['A meld is 3–4 cards of the same rank, or 3+ consecutive cards of the same suit.', 'You can also Sapaw (add matching cards) to any open meld.'] },
      { title: 'Call Draw / Fight', lines: ['Before drawing, call Draw if you have an open meld nobody sapawed since your last turn.'] },
    ],
  };

  // ---------- 8. DOU DIZHU ----------
  const DZ_ORDER = [...RANKS, 'BJ', 'RJ'];
  const dzVal = (c) => DZ_ORDER.indexOf(c.rank);
  const dzSort = (h) => [...h].sort((a, b) => dzVal(a) - dzVal(b));
  const DZ_TWO = DZ_ORDER.indexOf('2');
  const dzCons = (v) => v.every((x, i) => x < DZ_TWO && (i === 0 || x === v[i - 1] + 1));
  function dzClassify(cards) {
    const n = cards.length;
    const counts = new Map();
    for (const c of cards) counts.set(dzVal(c), (counts.get(dzVal(c)) || 0) + 1);
    const vals = [...counts.keys()].sort((a, b) => a - b);
    const sizes = [...counts.values()].sort((a, b) => b - a);
    const out = [];
    const add = (type, len, key) => out.push({ type, len, key });
    const of = (k) => vals.filter((v) => counts.get(v) === k);
    if (n === 2 && cards.every((c) => c.suit === 'J')) add('rocket', 1, 99);
    if (n === 1) add('single', 1, vals[0]);
    if (n === 2 && sizes[0] === 2) add('pair', 1, vals[0]);
    if (n === 3 && sizes[0] === 3) add('triple', 1, vals[0]);
    if (n === 4 && sizes[0] === 4) add('bomb', 1, vals[0]);
    if (n === 4 && sizes[0] === 3) add('triple+1', 1, of(3)[0]);
    if (n === 5 && sizes[0] === 3 && sizes[1] === 2) add('triple+pair', 1, of(3)[0]);
    if (n >= 5 && sizes[0] === 1 && dzCons(vals)) add('straight', n, vals[0]);
    if (n >= 6 && sizes.every((s) => s === 2) && dzCons(vals)) add('pairs', n / 2, vals[0]);
    if (n === 6 && sizes[0] === 4) add('four+2', 1, of(4)[0]);
    if (n === 8 && sizes[0] === 4 && sizes.slice(1).every((s) => s % 2 === 0)) for (const q of of(4)) add('four+pairs', 1, q);
    const triples = vals.filter((v) => counts.get(v) >= 3 && v < DZ_TWO);
    for (let size = triples.length; size >= 2; size--) {
      for (let i = 0; i + size <= triples.length; i++) {
        const run = triples.slice(i, i + size);
        if (!dzCons(run)) continue;
        const rest = vals.map((v) => counts.get(v) - (run.includes(v) ? 3 : 0)).filter((c) => c > 0);
        const extra = n - size * 3;
        if (extra === 0) add('airplane', size, run[0]);
        else if (extra === size) add('airplane+1', size, run[0]);
        else if (extra === size * 2 && rest.every((c) => c % 2 === 0)) add('airplane+pairs', size, run[0]);
      }
    }
    return out;
  }
  const dzBeats = (a, b) => a.type === 'rocket' ? true : b.type === 'rocket' ? false : a.type === 'bomb' ? (b.type !== 'bomb' || a.key > b.key) : (a.type === b.type && a.len === b.len && a.key > b.key);
  function dzDeal(s) {
    const cards = shuffle([...deck(), { id: 'BJ', suit: 'J', rank: 'BJ' }, { id: 'RJ', suit: 'J', rank: 'RJ' }]);
    s.hands = seats(3).map(() => cards.splice(-17));
    s.kitty = cards;
    s.turn = Math.floor(Math.random() * 3);
    s.bid = 0; s.bids = 0; s.landlord = -1;
  }

  const douDizhu = {
    id: 'dou-dizhu',
    name: 'Dou Dizhu',
    basedOn: '3-Player',
    tagline: 'Two Farmers team up against the Landlord.',
    theme: { felt: '#3c2154', feltLight: '#502d70', accent: '#f472b6', wall: '#1e1326' },
    min: 3,
    max: 3,
    defaultPlayers: 3,
    botDelay: 1050,
    setup() {
      const s = { phase: 'bid', last: null, passes: 0, boom: 0, log: ['Bid to become the Landlord.'] };
      dzDeal(s);
      return s;
    },
    actors: (s) => (s.result ? [] : [s.turn]),
    view(s, seat) {
      const mine = s.turn === seat && !s.result;
      const actions = [];
      if (mine && s.phase === 'bid') {
        actions.push({ label: 'Pass', action: { type: 'bid', value: 0 } });
        for (let b = s.bid + 1; b <= 3; b++) actions.push({ label: `Bid ${b}`, action: { type: 'bid', value: b }, primary: b === 3 });
      } else if (mine) {
        actions.push({ label: 'Play', action: { type: 'play' }, cards: 'some', primary: true });
        if (s.last) actions.push({ label: 'Pass', action: { type: 'pass' } });
      }
      return {
        players: s.hands.map((h, i) => ({ count: h.length, info: s.landlord < 0 ? '' : (i === s.landlord ? 'Landlord' : 'Farmer') })),
        hand: dzSort(s.hands[seat]),
        piles: [
          { label: s.landlord < 0 ? 'Bonus (3)' : 'Bonus', cards: s.landlord < 0 ? [] : s.kitty, hidden: s.landlord < 0 ? 3 : 0 },
          { label: s.last ? `@${s.last.seat}` : 'Table', cards: s.last ? s.last.cards : [] },
        ],
        status: !mine ? `@${s.turn} is thinking…` : s.phase === 'bid' ? 'Place your bid (1–3) or Pass.' : s.last ? 'Beat it or Pass.' : 'You lead — play any combo.',
        actions,
      };
    },
    apply(s, seat, a) {
      if (s.result) fail('The round is over.');
      if (s.turn !== seat) fail('Not your turn.');
      if (s.phase === 'bid') {
        const b = a.value;
        if (a.type !== 'bid' || !(b === 0 || (b > s.bid && b <= 3))) fail('Invalid bid.');
        s.bids++;
        if (b) { s.bid = b; s.landlord = seat; }
        note(s, `@${seat} ${b ? `bid ${b}` : 'passed'}.`);
        if (b === 3 || (s.bids === 3 && s.bid)) {
          s.phase = 'play'; s.turn = s.landlord; s.hands[s.landlord].push(...s.kitty);
          note(s, `@${s.landlord} is the Landlord!`);
        } else if (s.bids === 3) { note(s, 'All passed — redealing.'); dzDeal(s); }
        else s.turn = (seat + 1) % 3;
        return 'play';
      }
      if (a.type === 'pass') {
        if (!s.last) fail('You must lead.');
        note(s, `@${seat} passed.`);
        s.turn = (seat + 1) % 3;
        if (++s.passes === 2) { s.last = null; s.passes = 0; }
        return 'pass';
      }
      if (a.type !== 'play') fail('Unknown move.');
      const cards = pickCards(s.hands[seat], a.cards);
      const readings = dzClassify(cards);
      if (!readings.length) fail('Not a valid combo.');
      const prev = s.last ? dzClassify(s.last.cards) : null;
      if (prev && !readings.some((r) => prev.some((p) => dzBeats(r, p)))) fail('Does not beat the table.');
      removeCards(s.hands[seat], cards);
      s.last = { seat, cards: dzSort(cards) };
      s.passes = 0;
      const spec = readings.find((r) => r.type === 'bomb' || r.type === 'rocket');
      if (spec) s.boom++;
      note(s, `@${seat}${spec ? (spec.type === 'rocket' ? ' ROCKET!' : ' BOMB!') : ''}: ${s.last.cards.map(cardName).join(' ')}`);
      if (!s.hands[seat].length) {
        const winners = seats(3).filter((i) => (seat === s.landlord ? i === seat : i !== s.landlord));
        s.result = { winners, text: `${seat === s.landlord ? 'Landlord wins!' : 'Farmers win!'} Multiplier ×${s.bid * 2 ** s.boom}.` };
        return 'shout';
      }
      s.turn = (seat + 1) % 3;
      return spec ? 'boom' : 'play';
    },
    bot(s, seat) {
      if (s.turn !== seat || s.phase === 'end' || s.result) return null;
      const hand = s.hands[seat];
      if (s.phase === 'bid') {
        const pwr = hand.reduce((t, c) => t + (c.suit === 'J' ? 3 : c.rank === '2' ? 2 : c.rank === 'A' ? 1 : 0), 0);
        const want = pwr >= 9 ? 3 : pwr >= 7 ? 2 : pwr >= 5 ? 1 : 0;
        return { type: 'bid', value: want > s.bid ? want : 0 };
      }
      const groups = [...groupBy(dzSort(hand), (c) => c.rank).values()];
      const cands = [];
      for (const g of groups) for (let k = 1; k <= Math.min(g.length, 4); k++) cands.push(g.slice(0, k));
      const jokers = hand.filter((c) => c.suit === 'J');
      if (jokers.length === 2) cands.push(jokers);
      const all = cands.map((cards) => ({ cards, combo: dzClassify(cards)[0] })).filter((m) => m.combo);
      if (!s.last) {
        const low = dzSort(hand)[0];
        return { type: 'play', cards: [low.id] };
      }
      if (seat !== s.landlord && s.last.seat !== s.landlord) return { type: 'pass' };
      const prev = dzClassify(s.last.cards);
      const win = all.filter((m) => prev.some((p) => dzBeats(m.combo, p))).sort((a, b) => a.combo.key - b.combo.key)[0];
      return win ? { type: 'play', cards: win.cards.map((c) => c.id) } : { type: 'pass' };
    },
    help: [
      { title: 'Goal', lines: ['One Landlord plays against two Farmers. Empty your hand first.'] },
      { title: 'Bidding', lines: ['Highest bidder (1–3) becomes Landlord, receives the 3 bonus cards, and leads.'] },
      { title: 'Combos', lines: ['Single, pair, triple, triple+1/pair, straights, pair runs, airplanes.', 'Bomb (4 of a kind) beats anything except a higher Bomb or Rocket (both Jokers).'] },
    ],
  };

  global.BH = global.BH || {};
  global.BH.games = Object.assign(global.BH.games || {}, {
    blackjack,
    'pusoy-dos': pusoyDos,
    tongits,
    'dou-dizhu': douDizhu,
  });
})(window);
