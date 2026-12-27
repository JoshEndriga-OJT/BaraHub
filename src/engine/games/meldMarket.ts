import { Card, Game, Rng, BaseState, fail } from '../types';
import { ACE_LOW, cardName, deck, groupBy, note, pickCards, removeCards, seats, shuffle } from '../cards';

type Meld = { id: number; owner: number; cards: Card[] };
type S = BaseState & {
  hands: Card[][];
  stock: Card[];
  discard: Card[];
  melds: Meld[];
  turn: number;
  phase: 'draw' | 'act' | 'showdown';
  /** Seats whose stall was extended since their last turn: they cannot close. */
  blocked: number[];
  caller: number;
  challengers: number[];
};

const points = (c: Card) => Math.min(ACE_LOW.indexOf(c.rank) + 1, 10);
const pos = (c: Card) => ACE_LOW.indexOf(c.rank);
const sortHand = (h: Card[]) => [...h].sort((a, b) => a.suit.localeCompare(b.suit) || pos(a) - pos(b));

export function isMeld(cards: Card[]): boolean {
  if (cards.length < 3) return false;
  if (cards.every((c) => c.rank === cards[0].rank)) return cards.length <= 4;
  const p = cards.map(pos).sort((a, b) => a - b);
  return cards.every((c) => c.suit === cards[0].suit) && p.every((x, i) => i === 0 || x === p[i - 1] + 1);
}

function meldsIn(hand: Card[]): Card[][] {
  const out: Card[][] = [];
  for (const g of groupBy(hand, (c) => c.rank).values()) {
    if (g.length >= 3) out.push(g);
    if (g.length === 4) for (let i = 0; i < 4; i++) out.push(g.filter((_, j) => j !== i));
  }
  for (const g of groupBy(sortHand(hand), (c) => c.suit).values()) {
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 3; j <= g.length; j++) {
        if (isMeld(g.slice(i, j))) out.push(g.slice(i, j));
      }
    }
  }
  return out;
}

/** Points left after the best set of non-overlapping hidden melds. */
export function deadwood(hand: Card[]): number {
  let best = hand.reduce((t, c) => t + points(c), 0);
  for (const m of meldsIn(hand)) {
    best = Math.min(best, deadwood(hand.filter((c) => !m.includes(c))));
  }
  return best;
}

const hasMeld = (s: S, seat: number) => s.melds.some((m) => m.owner === seat);
const canClose = (s: S, seat: number) => s.phase === 'draw' && s.turn === seat && hasMeld(s, seat) && !s.blocked.includes(seat);

/** Lowest points wins. Ties go to the latest seat in `order`. */
function settle(s: S, order: number[], reason: string) {
  const scores = order.map((seat) => [seat, deadwood(s.hands[seat])]);
  const low = Math.min(...scores.map(([, p]) => p));
  const winner = scores.filter(([, p]) => p === low).pop()![0];
  s.result = { winners: [winner], text: `${reason} @${winner} wins with ${low} points.` };
  for (const i of seats(3)) note(s, `@${i}: ${deadwood(s.hands[i])} points.`);
}

/** Returns a meld that uses `top` together with cards from the hand. */
const meldWith = (hand: Card[], top: Card) => meldsIn([...hand, top]).find((m) => m.includes(top));

export const meldMarket: Game<S> = {
  id: 'meld-market',
  name: 'Meld Market',
  basedOn: 'Tongits',
  tagline: 'Stock your stalls, close shop at the right time.',
  min: 3,
  max: 3,
  botDelay: 1000,

  setup(_n, rng: Rng) {
    const cards = shuffle(deck(), rng);
    const hands = seats(3).map((i) => cards.splice(-(i === 0 ? 13 : 12)));
    return { hands, stock: cards, discard: [], melds: [], turn: 0, phase: 'act', blocked: [], caller: -1, challengers: [], log: ['First turn: @0.'] };
  },

  actors(s) {
    return s.result ? [] : [s.turn];
  },

  view(s, seat) {
    const mine = s.turn === seat && !s.result;
    const actions: ReturnType<Game['view']>['actions'] = [];
    if (mine && s.phase === 'draw') {
      actions.push({ label: 'Restock (draw)', action: { type: 'draw' }, primary: true });
      if (s.discard.length) actions.push({ label: 'Take top + open stall', action: { type: 'take' }, cards: 'some' });
      if (canClose(s, seat)) actions.push({ label: 'Close shop', action: { type: 'close' } });
    } else if (mine && s.phase === 'act') {
      actions.push({ label: 'Sell off (discard)', action: { type: 'discard' }, cards: 'one', primary: true });
      actions.push({ label: 'Open stall', action: { type: 'expose' }, cards: 'some' });
      for (const m of s.melds) {
        actions.push({ label: `Add to @${m.owner}: ${m.cards.map(cardName).join(' ')}`, action: { type: 'add', target: m.id }, cards: 'some' });
      }
    } else if (mine) {
      if (hasMeld(s, seat)) actions.push({ label: 'Challenge', action: { type: 'challenge' }, primary: true });
      actions.push({ label: 'Fold', action: { type: 'fold' } });
    }
    return {
      players: s.hands.map((h, i) => ({ count: h.length, cards: s.result ? sortHand(h) : undefined, info: s.result ? `${deadwood(h)} pts` : undefined })),
      hand: sortHand(s.hands[seat]),
      piles: [
        { label: 'Stock / sold', cards: s.discard.slice(-1), hidden: s.stock.length },
        ...s.melds.map((m) => ({ label: `@${m.owner}'s stall`, cards: m.cards })),
      ],
      status: (mine ? (s.phase === 'draw' ? 'Restock, or take the top card.' : s.phase === 'act' ? 'Open stalls, then sell one card.' : `@${s.caller} is closing shop.`) : `@${s.turn} is thinking…`) + ` Your points: ${deadwood(s.hands[seat])}.`,
      actions,
    };
  },

  apply(s, seat, a) {
    if (s.result) fail('The round is over.');
    if (s.turn !== seat) fail('Not your turn.');
    const hand = s.hands[seat];
    const tongits = () => {
      if (!hand.length) s.result = { winners: [seat], text: `Sold out! @${seat} wins.` };
    };
    const open = (cards: Card[]) => {
      s.melds.push({ id: s.melds.length, owner: seat, cards: sortHand(cards) });
      note(s, `@${seat} opened a stall: ${cards.map(cardName).join(' ')}.`);
    };

    if (s.phase === 'showdown') {
      if (a.type === 'challenge') {
        if (!hasMeld(s, seat)) fail('You need an open stall to challenge.');
        s.challengers.push(seat);
      } else if (a.type !== 'fold') fail('Challenge or fold.');
      note(s, `@${seat} ${a.type === 'fold' ? 'folded' : 'challenged'}.`);
      s.turn = (seat + 1) % 3;
      if (s.turn === s.caller) settle(s, [s.caller, ...s.challengers], `@${s.caller} closed shop.`);
      return;
    }

    if (s.phase === 'draw') {
      if (a.type === 'close') {
        if (!canClose(s, seat)) fail('You need an untouched open stall to close shop.');
        s.caller = seat;
        s.phase = 'showdown';
        s.turn = (seat + 1) % 3;
        note(s, `@${seat} is closing shop!`);
        return;
      }
      if (a.type === 'draw') {
        hand.push(s.stock.pop()!);
        note(s, `@${seat} restocked.`);
      } else if (a.type === 'take') {
        const top = s.discard[s.discard.length - 1] ?? fail('Nothing to take.');
        const cards = [...pickCards(hand, a.cards), top];
        if (!isMeld(cards)) fail('Select the cards that form a stall with the top card.');
        s.discard.pop();
        removeCards(hand, cards.slice(0, -1));
        open(cards);
      } else fail('Restock first.');
      s.phase = 'act';
      s.blocked = s.blocked.filter((i) => i !== seat);
      tongits();
      return;
    }

    if (a.type === 'expose') {
      const cards = pickCards(hand, a.cards);
      if (!isMeld(cards)) fail('A stall is 3–4 of a rank, or 3+ in a row of one suit.');
      removeCards(hand, cards);
      open(cards);
      tongits();
    } else if (a.type === 'add') {
      const meld = s.melds.find((m) => m.id === a.target) ?? fail('No such stall.');
      const cards = pickCards(hand, a.cards);
      if (!isMeld([...meld.cards, ...cards])) fail('Those cards do not fit that stall.');
      removeCards(hand, cards);
      meld.cards = sortHand([...meld.cards, ...cards]);
      if (meld.owner !== seat && !s.blocked.includes(meld.owner)) s.blocked.push(meld.owner);
      note(s, `@${seat} added to @${meld.owner}'s stall.`);
      tongits();
    } else if (a.type === 'discard') {
      const [card] = pickCards(hand, a.cards);
      if (a.cards!.length !== 1) fail('Sell one card.');
      removeCards(hand, [card]);
      s.discard.push(card);
      note(s, `@${seat} sold ${cardName(card)}.`);
      tongits();
      if (s.result) return;
      if (!s.stock.length) {
        // The player who drew last is listed last, so they take ties.
        settle(s, [1, 2, 0].map((i) => (seat + i) % 3), 'Stock ran out.');
        return;
      }
      s.turn = (seat + 1) % 3;
      s.phase = 'draw';
    } else fail('Unknown move.');
  },

  bot(s, seat) {
    if (s.turn !== seat) return null;
    const hand = s.hands[seat];
    const ids = (c: Card[]) => c.map((x) => x.id);
    if (s.phase === 'showdown') return { type: hasMeld(s, seat) && deadwood(hand) <= 10 ? 'challenge' : 'fold' };
    if (s.phase === 'draw') {
      if (canClose(s, seat) && deadwood(hand) <= 8) return { type: 'close' };
      const top = s.discard[s.discard.length - 1];
      const meld = top && meldWith(hand, top);
      return meld ? { type: 'take', cards: ids(meld.filter((c) => c !== top)) } : { type: 'draw' };
    }
    const meld = meldsIn(hand)[0];
    if (meld) return { type: 'expose', cards: ids(meld) };
    for (const m of s.melds) {
      const card = hand.find((c) => isMeld([...m.cards, c]));
      if (card) return { type: 'add', target: m.id, cards: [card.id] };
    }
    // Sell the card whose removal leaves the fewest points.
    const sell = [...hand].sort((a, b) => deadwood(hand.filter((c) => c !== a)) - deadwood(hand.filter((c) => c !== b)) || points(b) - points(a))[0];
    return { type: 'discard', cards: [sell.id] };
  },

  help: [
    { title: 'Goal', lines: ['Empty your hand, or hold the fewest points when the round ends.'] },
    { title: 'Stalls', lines: ['3–4 cards of one rank, or 3+ in a row of one suit (Ace is low).', 'Points: Ace 1, 2–10 as shown, J Q K 10. Unopened stalls in your hand score 0.'] },
    { title: 'Your turn', lines: ['Restock from the deck, or take the top sold card if you open a stall with it.', 'Optionally open stalls or add to any open stall.', 'Sell off one card to finish.'] },
    { title: 'Close shop', lines: ['Before restocking, if you have an open stall nobody added to since your last turn.', 'Others fold or challenge (needs an open stall). Lowest points wins; challengers win ties.'] },
    { title: 'Ending', lines: ['Empty hand wins at once.', 'If the stock runs out, lowest points wins.'] },
    { title: 'Example', lines: ['You hold 5♥ 6♥ and the top sold card is 7♥. Select 5♥ 6♥ and press Take.'] },
  ],
};
