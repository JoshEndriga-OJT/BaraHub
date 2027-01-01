(function (global) {
  'use strict';

  const SUITS = ['C', 'S', 'H', 'D'];
  const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
  const ACE_LOW = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const SYMBOL = { C: '♣', S: '♠', H: '♥', D: '♦' };

  function deck() {
    const out = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        out.push({ id: rank + suit, suit, rank });
      }
    }
    return out;
  }

  function shuffle(items) {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function fail(msg) {
    const err = new Error(msg);
    err.isRule = true;
    throw err;
  }

  function pickCards(hand, ids) {
    if (!ids || !ids.length) fail('Select a card first.');
    if (new Set(ids).size !== ids.length) fail('Duplicate card.');
    return ids.map((id) => {
      const c = hand.find((x) => x.id === id);
      if (!c) fail('That card is not in your hand.');
      return c;
    });
  }

  function removeCards(hand, cards) {
    for (const card of cards) {
      const idx = hand.findIndex((c) => c.id === card.id);
      if (idx >= 0) hand.splice(idx, 1);
    }
  }

  const seats = (n) => Array.from({ length: n }, (_, i) => i);

  function groupBy(items, keyFn) {
    const map = new Map();
    for (const item of items) {
      const k = keyFn(item);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(item);
    }
    return map;
  }

  function cardName(c) {
    if (c.rank === 'BJ') return 'Blk Joker';
    if (c.rank === 'RJ') return 'Red Joker';
    return c.rank + (SYMBOL[c.suit] || '');
  }

  function note(s, line) {
    s.log.push(line);
    if (s.log.length > 30) s.log.shift();
  }

  global.BH = global.BH || {};
  global.BH.cards = {
    SUITS,
    RANKS,
    ACE_LOW,
    SYMBOL,
    deck,
    shuffle,
    fail,
    pickCards,
    removeCards,
    seats,
    groupBy,
    cardName,
    note,
  };
})(window);
