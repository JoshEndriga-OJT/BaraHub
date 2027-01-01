(function (global) {
  'use strict';

  const C = global.BH.cards;
  const { RANKS, ACE_LOW, deck, shuffle, fail, pickCards, removeCards, seats, groupBy, cardName, note } = C;

  // ---------- 1. UNO ----------
  const UNO_COLORS = ['r', 'y', 'g', 'b'];
  const UNO_COLOR_NAME = { r: 'Red', y: 'Yellow', g: 'Green', b: 'Blue' };
  const UNO_NAME = { freeze: 'Skip', uturn: 'Reverse', ambush: 'Draw 2', prism: 'Wild', storm: 'Wild Draw 4' };
  const unoLabel = (c) => `${UNO_COLOR_NAME[c.suit] || ''} ${UNO_NAME[c.rank] || c.rank}`.trim();

  function unoBuild() {
    const cards = [];
    const add = (suit, rank, n) => {
      for (let i = 0; i < n; i++) cards.push({ id: `${suit}-${rank}-${i}`, suit, rank });
    };
    for (const c of UNO_COLORS) {
      add(c, '0', 1);
      for (let r = 1; r <= 9; r++) add(c, String(r), 2);
      for (const r of ['freeze', 'uturn', 'ambush']) add(c, r, 2);
    }
    add('w', 'prism', 4);
    add('w', 'storm', 4);
    return cards;
  }

  function unoCanPlay(s, seat, c) {
    if (c.rank === 'storm') return !s.hands[seat].some((h) => h.suit === s.color);
    if (c.suit === 'w') return true;
    return c.suit === s.color || c.rank === s.discard[s.discard.length - 1].rank;
  }

  const unoStep = (s, from, n = 1) => (((from + s.dir * n) % s.hands.length) + s.hands.length) % s.hands.length;
  function unoDraw(s, seat, n) {
    const got = [];
    for (let i = 0; i < n; i++) {
      if (!s.draw.length) {
        if (s.discard.length <= 1) break;
        s.draw = shuffle(s.discard.splice(0, s.discard.length - 1));
      }
      const card = s.draw.pop();
      if (!card) break;
      s.hands[seat].push(card);
      got.push(card);
    }
    return got;
  }

  const uno = {
    id: 'uno',
    name: 'Uno',
    basedOn: 'Shedding',
    tagline: 'Match color or number, use action cards, shout UNO!',
    theme: { felt: '#155e3c', feltLight: '#1c7a4e', accent: '#f59e0b', wall: '#1e293b' },
    min: 2,
    max: 4,
    defaultPlayers: 3,
    botDelay: 1050,
    delay: (s) => (s.exposed === null ? 1050 : 2400),
    setup(n) {
      const draw = shuffle(unoBuild());
      const hands = seats(n).map(() => draw.splice(-7));
      const first = draw.findIndex((c) => /^\d$/.test(c.rank));
      const [top] = draw.splice(first, 1);
      return { hands, draw, discard: [top], color: top.suit, turn: 0, dir: 1, drawn: null, exposed: null, stalled: 0, log: ['New round dealt.'] };
    },
    actors: (s) => (s.result ? [] : [s.turn]),
    view(s, seat) {
      const mine = s.turn === seat && !s.result;
      const actions = [];
      if (mine) {
        const hand = s.hands[seat];
        const calls = hand.length === 2 ? [false, true] : [false];
        for (const call of calls) {
          const prefix = call ? 'UNO! + ' : '';
          const value = (color) => (call ? 10 : 0) + color;
          actions.push({ label: `${prefix}Play`, action: { type: 'play', value: value(0) }, cards: 'one', primary: !call });
          if (hand.some((c) => c.suit === 'w')) {
            UNO_COLORS.forEach((c, i) => actions.push({ label: `${prefix}Wild → ${UNO_COLOR_NAME[c]}`, action: { type: 'play', value: value(i + 1) }, cards: 'one' }));
          }
        }
        actions.push(s.drawn ? { label: 'Pass', action: { type: 'pass' } } : { label: 'Draw', action: { type: 'draw' } });
      }
      if (s.exposed !== null && s.exposed !== seat && !s.result) {
        actions.push({ label: 'Catch! (+2)', action: { type: 'catch' }, primary: true });
      }
      return {
        players: s.hands.map((h, i) => ({ count: h.length, info: s.exposed === i ? 'Forgot UNO!' : '' })),
        hand: [...s.hands[seat]].sort((a, b) => a.suit.localeCompare(b.suit) || a.rank.localeCompare(b.rank)),
        piles: [{ label: `Active: ${UNO_COLOR_NAME[s.color]}`, cards: s.discard.slice(-1), hidden: s.draw.length }],
        status: mine ? (s.drawn ? 'Play the drawn card, or Pass.' : `Your turn · ${UNO_COLOR_NAME[s.color]}`) : `@${s.turn} is thinking…`,
        actions,
        activeColor: s.color,
        dir: s.dir,
      };
    },
    apply(s, seat, a) {
      if (s.result) fail('The round is over.');
      if (a.type === 'catch') {
        if (s.exposed === null || s.exposed === seat) fail('Nobody to catch.');
        const target = s.exposed;
        unoDraw(s, target, 2);
        s.exposed = null;
        note(s, `@${seat} caught @${target} — draw 2.`);
        return 'boom';
      }
      if (s.turn !== seat) fail('Not your turn.');
      s.exposed = null;
      const hand = s.hands[seat];
      if (a.type === 'draw') {
        if (s.drawn) fail('You already drew.');
        const [card] = unoDraw(s, seat, 1);
        note(s, `@${seat} drew a card.`);
        if (card && unoCanPlay(s, seat, card)) s.drawn = card.id;
        else {
          s.turn = unoStep(s, seat);
          if (!card && ++s.stalled > s.hands.length) {
            const low = Math.min(...s.hands.map((h) => h.length));
            s.result = { winners: seats(s.hands.length).filter((i) => s.hands[i].length === low), text: 'No moves left: fewest cards wins.' };
          }
        }
        return 'draw';
      }
      if (a.type === 'pass') {
        if (!s.drawn) fail('Draw first.');
        s.drawn = null;
        s.turn = unoStep(s, seat);
        return 'pass';
      }
      if (a.type !== 'play') fail('Unknown move.');
      const [card] = pickCards(hand, a.cards);
      if (a.cards.length !== 1) fail('Play one card at a time.');
      if (s.drawn && card.id !== s.drawn) fail('Play only the card you drew.');
      if (!unoCanPlay(s, seat, card)) fail(card.rank === 'storm' ? 'Wild Draw 4 is only allowed when you have no card of the current color.' : 'Match the color or symbol.');
      const value = a.value || 0;
      const chosen = UNO_COLORS[(value % 10) - 1];
      if (card.suit === 'w' && !chosen) fail('Choose a "Wild → Color" button.');
      removeCards(hand, [card]);
      s.discard.push(card);
      s.color = card.suit === 'w' ? chosen : card.suit;
      s.drawn = null;
      s.stalled = 0;
      note(s, `@${seat} played ${unoLabel(card)}${card.suit === 'w' ? ` → ${UNO_COLOR_NAME[s.color]}` : ''}.`);
      if (!hand.length) { s.result = { winners: [seat], text: `@${seat} emptied their hand!` }; return 'play'; }
      if (hand.length === 1) {
        if (value >= 10) note(s, `@${seat}: "UNO!"`);
        else s.exposed = seat;
      }
      let skip = 1;
      if (card.rank === 'uturn') { s.dir = s.dir === 1 ? -1 : 1; if (s.hands.length === 2) skip = 2; }
      if (card.rank === 'freeze') skip = 2;
      if (card.rank === 'ambush' || card.rank === 'storm') {
        unoDraw(s, unoStep(s, seat), card.rank === 'ambush' ? 2 : 4);
        skip = 2;
      }
      s.turn = unoStep(s, seat, skip);
      return card.rank === 'ambush' || card.rank === 'storm' ? 'boom' : 'play';
    },
    bot(s, seat) {
      if (s.turn !== seat) return s.exposed !== null && s.exposed !== seat && Math.random() < 0.5 ? { type: 'catch' } : null;
      const hand = s.hands[seat];
      const options = hand.filter((c) => unoCanPlay(s, seat, c) && (!s.drawn || c.id === s.drawn));
      if (!options.length) return { type: s.drawn ? 'pass' : 'draw' };
      const card = options.find((c) => c.suit !== 'w') || options[0];
      const cnt = (c) => hand.filter((h) => h.suit === c).length;
      const color = card.suit === 'w' ? 1 + UNO_COLORS.indexOf([...UNO_COLORS].sort((a, b) => cnt(b) - cnt(a))[0]) : 0;
      const call = hand.length === 2 && Math.random() < 0.85 ? 10 : 0;
      return { type: 'play', cards: [card.id], value: call + color };
    },
    help: [
      { title: 'Goal', lines: ['Be the first player to get rid of all your cards. Everyone starts with 7 cards.'] },
      { title: 'Your turn', lines: ['Play a card matching the color or number/symbol on top of the discard pile.', 'No match? Draw 1 card. If it matches, you can play it right away or Pass.'] },
      { title: 'Action cards', lines: ['Skip: next player loses their turn.', 'Reverse: flips turn direction (acts as Skip with 2 players).', 'Draw 2: next player draws 2 cards and is skipped.', 'Wild: choose the next color.', 'Wild Draw 4: choose the color and the next player draws 4 (only playable if you have none of the current color).'] },
      { title: 'Saying UNO', lines: ['When playing down to 1 card, click "UNO! + Play". If you forget, anyone can click Catch! to make you draw 2 cards.'] },
    ],
  };

  // ---------- 2. GO FISH ----------
  function gfCollect(s, seat) {
    for (const [rank, g] of groupBy(s.hands[seat], (c) => c.rank)) {
      if (g.length < 4) continue;
      s.hands[seat] = s.hands[seat].filter((c) => c.rank !== rank);
      s.books[seat].push(rank);
      s.known = s.known.map((k) => k.filter((r) => r !== rank));
      note(s, `@${seat} completed a book of ${rank}s!`);
    }
  }
  function gfReady(s) {
    if (s.books.flat().length === RANKS.length) {
      const best = Math.max(...s.books.map((b) => b.length));
      s.result = { winners: seats(s.hands.length).filter((i) => s.books[i].length === best), text: `All books collected! Best: ${best}.` };
      return;
    }
    for (let tries = 0; tries <= s.hands.length; tries++) {
      const hand = s.hands[s.turn];
      if (!hand.length && s.pool.length) hand.push(s.pool.pop());
      if (hand.length && s.hands.some((h, i) => i !== s.turn && h.length)) return;
      if (hand.length && s.pool.length) {
        hand.push(s.pool.pop());
        gfCollect(s, s.turn);
        return gfReady(s);
      }
      s.turn = (s.turn + 1) % s.hands.length;
    }
  }
  const gfSort = (h) => [...h].sort((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank));

  const goFish = {
    id: 'go-fish',
    name: 'Go Fish',
    basedOn: 'Matching',
    tagline: 'Ask opponents for ranks and collect the most books.',
    theme: { felt: '#124e5f', feltLight: '#196b80', accent: '#38bdf8', wall: '#0f1f30' },
    min: 2,
    max: 5,
    defaultPlayers: 3,
    botDelay: 1200,
    setup(n) {
      const pool = shuffle(deck());
      const hands = seats(n).map(() => pool.splice(-(n >= 4 ? 5 : 7)));
      const s = { hands, pool, books: seats(n).map(() => []), known: seats(n).map(() => []), turn: 0, log: ['Game started.'] };
      seats(n).forEach((i) => gfCollect(s, i));
      gfReady(s);
      return s;
    },
    actors: (s) => (s.result ? [] : [s.turn]),
    view(s, seat) {
      const mine = s.turn === seat && !s.result;
      return {
        players: s.hands.map((h, i) => ({ count: h.length, info: `Books: ${s.books[i].length}` })),
        hand: gfSort(s.hands[seat]),
        piles: [{ label: 'Deck', cards: [], hidden: s.pool.length }],
        status: mine ? 'Select a card, then ask a player for that rank.' : `@${s.turn} is thinking…`,
        actions: mine
          ? seats(s.hands.length).filter((i) => i !== seat && s.hands[i].length)
              .map((i) => ({ label: `Ask @${i}`, action: { type: 'ask', target: i }, cards: 'one', primary: true }))
          : [],
      };
    },
    apply(s, seat, a) {
      if (s.result) fail('The round is over.');
      if (s.turn !== seat) fail('Not your turn.');
      const target = a.target ?? -1;
      if (a.type !== 'ask' || target === seat || !s.hands[target]?.length) fail('Choose a player with cards.');
      const [card] = pickCards(s.hands[seat], a.cards);
      const { rank } = card;
      if (!s.known[seat].includes(rank)) s.known[seat].push(rank);
      s.known[target] = s.known[target].filter((r) => r !== rank);
      const got = s.hands[target].filter((c) => c.rank === rank);
      let again = got.length > 0;
      if (again) {
        s.hands[target] = s.hands[target].filter((c) => c.rank !== rank);
        s.hands[seat].push(...got);
        note(s, `@${seat} got ${got.length}× ${rank} from @${target}!`);
      } else {
        const fish = s.pool.pop();
        if (fish) s.hands[seat].push(fish);
        again = fish?.rank === rank;
        note(s, `@${seat} asked @${target} for ${rank}s: Go Fish!${again ? ` Drew a ${rank}!` : ''}`);
      }
      gfCollect(s, seat);
      if (!again) s.turn = (seat + 1) % s.hands.length;
      gfReady(s);
      return again ? 'play' : 'draw';
    },
    bot(s, seat) {
      if (s.turn !== seat) return null;
      const hand = s.hands[seat];
      const others = seats(s.hands.length).filter((i) => i !== seat && s.hands[i].length);
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
      const sure = others.flatMap((i) => hand.filter((c) => s.known[i].includes(c.rank)).map((c) => ({ i, c })));
      const move = sure.length && Math.random() < 0.8 ? pick(sure) : { i: pick(others), c: pick(hand) };
      return { type: 'ask', target: move.i, cards: [move.c.id] };
    },
    help: [
      { title: 'Goal', lines: ['Collect the most books (all 4 cards of the same rank).'] },
      { title: 'Your turn', lines: ['Select a card in your hand and ask an opponent for that rank.', 'If they have any, you take them all and go again.', 'Otherwise Go Fish (draw from the deck). If you draw the rank you asked for, you go again.'] },
    ],
  };

  // ---------- 3. OLD MAID ----------
  function hpDropPairs(hand) {
    const out = [];
    for (const c of hand) {
      const i = out.findIndex((o) => o.rank === c.rank);
      if (i >= 0) out.splice(i, 1);
      else out.push(c);
    }
    return out;
  }
  function hpNext(s, from) {
    for (let i = 1; i <= s.hands.length; i++) {
      const seat = (from + i) % s.hands.length;
      if (s.hands[seat].length) return seat;
    }
    return from;
  }
  function hpFinish(s) {
    const holding = seats(s.hands.length).filter((i) => s.hands[i].length);
    if (holding.length === 1) {
      s.result = { winners: seats(s.hands.length).filter((i) => i !== holding[0]), text: `@${holding[0]} is stuck with the Old Maid!` };
    }
  }

  const oldMaid = {
    id: 'old-maid',
    name: 'Old Maid',
    basedOn: 'Pairs',
    tagline: "Don't get stuck holding the unmatched Queen.",
    theme: { felt: '#69232d', feltLight: '#872f3c', accent: '#fb923c', wall: '#24141b' },
    min: 2,
    max: 6,
    defaultPlayers: 4,
    botDelay: 950,
    setup(n) {
      const cards = shuffle(deck().filter((c) => c.id !== 'QC'));
      const hands = seats(n).map((i) => hpDropPairs(cards.filter((_, j) => j % n === i)));
      const s = { hands, turn: 0, log: ['Pairs discarded. One Queen has no match.'] };
      if (!s.hands[0].length) s.turn = hpNext(s, 0);
      hpFinish(s);
      return s;
    },
    actors: (s) => (s.result ? [] : [s.turn]),
    view(s, seat) {
      const mine = s.turn === seat && !s.result;
      const from = hpNext(s, s.turn);
      return {
        players: s.hands.map((h) => ({ count: h.length, info: h.length ? '' : 'Safe' })),
        hand: s.hands[seat],
        piles: [],
        status: mine ? `Pick a face-down card from @${from}.` : `@${s.turn} is picking from @${from}…`,
        actions: [],
        pick: mine ? { seat: from, count: s.hands[from].length } : undefined,
      };
    },
    apply(s, seat, a) {
      if (s.result) fail('The round is over.');
      if (s.turn !== seat) fail('Not your turn.');
      const from = hpNext(s, seat);
      const i = a.value ?? -1;
      if (a.type !== 'take' || !Number.isInteger(i) || i < 0 || i >= s.hands[from].length) fail('Pick a face-down card.');
      const [card] = s.hands[from].splice(i, 1);
      const before = s.hands[seat].length;
      s.hands[seat] = shuffle(hpDropPairs([...s.hands[seat], card]));
      note(s, `@${seat} picked from @${from}${s.hands[seat].length < before ? ` & paired ${card.rank}s!` : '.'}`);
      hpFinish(s);
      if (!s.result) s.turn = hpNext(s, seat);
      return s.hands[seat].length < before ? 'shout' : 'draw';
    },
    bot(s, seat) {
      if (s.turn !== seat) return null;
      return { type: 'take', value: Math.floor(Math.random() * s.hands[hpNext(s, seat)].length) };
    },
    help: [
      { title: 'Goal', lines: ['Discard all your cards by making pairs. One Queen was removed from the deck.'] },
      { title: 'Your turn', lines: ['Click one of the face-down cards in the center to draw from the next player.', 'Matching pairs are discarded automatically. The last player holding the Queen loses.'] },
    ],
  };

  // ---------- 4. SPEED ----------
  const adj = (a, b) => {
    const d = Math.abs(ACE_LOW.indexOf(a.rank) - ACE_LOW.indexOf(b.rank));
    return d === 1 || d === 12;
  };
  const spTop = (p) => p[p.length - 1];
  const spFits = (s, c) => [0, 1].filter((i) => adj(c, spTop(s.centers[i])));
  const spLeft = (s, i) => s.hands[i].length + s.draws[i].length;
  function spUnstick(s) {
    for (let tries = 0; tries < 20 && s.hands.every((h) => h.every((c) => !spFits(s, c).length)) && !s.result; tries++) {
      if (s.sides.some((p) => !p.length)) {
        const rest = shuffle([...s.sides.flat(), ...s.centers.flatMap((p) => p.splice(0, p.length - 1))]);
        s.sides = [rest.filter((_, i) => i % 2 === 0), rest.filter((_, i) => i % 2 === 1)];
      }
      if (s.sides.some((p) => !p.length)) break;
      s.centers.forEach((p, i) => p.push(s.sides[i].pop()));
      note(s, 'Stuck — new center cards flipped.');
    }
    if (s.hands.every((h) => h.every((c) => !spFits(s, c).length)) && !s.result) {
      const low = Math.min(spLeft(s, 0), spLeft(s, 1));
      s.result = { winners: [0, 1].filter((i) => spLeft(s, i) === low), text: 'Deadlock: fewest cards wins.' };
    }
  }

  const speed = {
    id: 'speed',
    name: 'Speed',
    basedOn: 'Real-time',
    tagline: 'No turns — play one rank up or down as fast as you can.',
    theme: { felt: '#1d3b6e', feltLight: '#285296', accent: '#60a5fa', wall: '#0f172a' },
    min: 2,
    max: 2,
    defaultPlayers: 2,
    botDelay: 2000,
    realtime: true,
    setup() {
      const cards = shuffle(deck());
      const take = (n) => cards.splice(-n);
      const s = { hands: [take(5), take(5)], draws: [take(15), take(15)], sides: [take(5), take(5)], centers: [take(1), take(1)], log: ['Go! No turns.'] };
      spUnstick(s);
      return s;
    },
    actors: (s) => (s.result ? [] : [0, 1].filter((i) => s.hands[i].some((c) => spFits(s, c).length))),
    view(s, seat) {
      return {
        players: [0, 1].map((i) => ({ count: spLeft(s, i), info: `${s.draws[i].length} in deck` })),
        hand: s.hands[seat],
        piles: [
          { label: 'Left Pile', cards: [spTop(s.centers[0])] },
          { label: 'Right Pile', cards: [spTop(s.centers[1])] },
        ],
        status: s.result ? 'Done.' : 'No turns! Play 1 rank up or down.',
        actions: s.result
          ? []
          : ['Left', 'Right'].map((name, i) => ({ label: `Play ${name}`, action: { type: 'play', target: i }, cards: 'one', primary: true })),
      };
    },
    apply(s, seat, a) {
      if (s.result) fail('The round is over.');
      const pile = a.type === 'play' ? s.centers[a.target ?? -1] : null;
      if (!pile) fail('Choose Left or Right.');
      const [card] = pickCards(s.hands[seat], a.cards);
      if (a.cards.length !== 1 || !adj(card, spTop(pile))) fail('Must be 1 rank up or down (A and K wrap).');
      removeCards(s.hands[seat], [card]);
      pile.push(card);
      const refill = s.draws[seat].pop();
      if (refill) s.hands[seat].push(refill);
      note(s, `@${seat} played ${cardName(card)}.`);
      if (!spLeft(s, seat)) s.result = { winners: [seat], text: `@${seat} finished first!` };
      else spUnstick(s);
      return 'play';
    },
    bot(s, seat) {
      for (const c of s.hands[seat]) {
        const [pile] = spFits(s, c);
        if (pile !== undefined) return { type: 'play', target: pile, cards: [c.id] };
      }
      return null;
    },
    help: [
      { title: 'Goal', lines: ['Be the first to play all 20 of your cards. There are no turns.'] },
      { title: 'Playing', lines: ['Select a card and click Play Left or Play Right.', 'The card must be 1 rank higher or lower than the pile. Ace and King connect.'] },
    ],
  };

  global.BH = global.BH || {};
  global.BH.games = Object.assign(global.BH.games || {}, {
    uno,
    'go-fish': goFish,
    'old-maid': oldMaid,
    speed,
  });
})(window);
