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
  /** Seats whose meld got a sapaw since their last turn: they cannot call Draw. */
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

export const tongits: Game<S> = {
  id: 'tongits',
  name: 'Tongits',
  kind: 'Filipino rummy',
  tagline: 'Make melds and call Draw at the right time.',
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
      actions.push({ label: 'Draw', action: { type: 'draw' }, primary: true });
      if (s.discard.length) actions.push({ label: 'Take discard + meld', action: { type: 'take' }, cards: 'some' });
      if (canClose(s, seat)) actions.push({ label: 'Call Draw', action: { type: 'close' } });
    } else if (mine && s.phase === 'act') {
      actions.push({ label: 'Discard', action: { type: 'discard' }, cards: 'one', primary: true });
      actions.push({ label: 'Meld', action: { type: 'expose' }, cards: 'some' });
      for (const m of s.melds) {
        actions.push({ label: `Sapaw @${m.owner}: ${m.cards.map(cardName).join(' ')}`, action: { type: 'add', target: m.id }, cards: 'some' });
      }
    } else if (mine) {
      if (hasMeld(s, seat)) actions.push({ label: 'Fight', action: { type: 'challenge' }, primary: true });
      actions.push({ label: 'Fold', action: { type: 'fold' } });
    }
    return {
      players: s.hands.map((h, i) => ({ count: h.length, cards: s.result ? sortHand(h) : undefined, info: s.result ? `${deadwood(h)} pts` : undefined })),
      hand: sortHand(s.hands[seat]),
      piles: [
        { label: 'Deck / discard', cards: s.discard.slice(-1), hidden: s.stock.length },
        ...s.melds.map((m) => ({ label: `@${m.owner}'s meld`, cards: m.cards })),
      ],
      status: (mine ? (s.phase === 'draw' ? 'Draw, or take the discard.' : s.phase === 'act' ? 'Meld if you can, then discard one card.' : `@${s.caller} called Draw.`) : `@${s.turn} is thinking…`) + ` Your points: ${deadwood(s.hands[seat])}.`,
      actions,
    };
  },

  apply(s, seat, a) {
    if (s.result) fail('The round is over.');
    if (s.turn !== seat) fail('Not your turn.');
    const hand = s.hands[seat];
    const checkTongits = () => {
      if (!hand.length) s.result = { winners: [seat], text: `Tongits! @${seat} wins.` };
    };
    const open = (cards: Card[]) => {
      s.melds.push({ id: s.melds.length, owner: seat, cards: sortHand(cards) });
      note(s, `@${seat} melded ${cards.map(cardName).join(' ')}.`);
    };

    if (s.phase === 'showdown') {
      if (a.type === 'challenge') {
        if (!hasMeld(s, seat)) fail('You need a meld to fight.');
        s.challengers.push(seat);
      } else if (a.type !== 'fold') fail('Fight or fold.');
      note(s, `@${seat} ${a.type === 'fold' ? 'folded' : 'chose to fight'}.`);
      s.turn = (seat + 1) % 3;
      if (s.turn === s.caller) settle(s, [s.caller, ...s.challengers], `@${s.caller} called Draw.`);
      return;
    }

    if (s.phase === 'draw') {
      if (a.type === 'close') {
        if (!canClose(s, seat)) fail('To call Draw you need a meld nobody added to since your last turn.');
        s.caller = seat;
        s.phase = 'showdown';
        s.turn = (seat + 1) % 3;
        note(s, `@${seat} called Draw!`);
        return;
      }
      if (a.type === 'draw') {
        hand.push(s.stock.pop()!);
        note(s, `@${seat} drew a card.`);
      } else if (a.type === 'take') {
        const top = s.discard[s.discard.length - 1] ?? fail('Nothing to take.');
        const cards = [...pickCards(hand, a.cards), top];
        if (!isMeld(cards)) fail('Select the cards that form a meld with the discard.');
        s.discard.pop();
        removeCards(hand, cards.slice(0, -1));
        open(cards);
      } else fail('Draw first.');
      s.phase = 'act';
      s.blocked = s.blocked.filter((i) => i !== seat);
      checkTongits();
      return;
    }

    if (a.type === 'expose') {
      const cards = pickCards(hand, a.cards);
      if (!isMeld(cards)) fail('A meld is 3–4 of a rank, or 3+ in a row of one suit.');
      removeCards(hand, cards);
      open(cards);
      checkTongits();
    } else if (a.type === 'add') {
      const meld = s.melds.find((m) => m.id === a.target) ?? fail('No such meld.');
      const cards = pickCards(hand, a.cards);
      if (!isMeld([...meld.cards, ...cards])) fail('Those cards do not fit that meld.');
      removeCards(hand, cards);
      meld.cards = sortHand([...meld.cards, ...cards]);
      if (meld.owner !== seat && !s.blocked.includes(meld.owner)) s.blocked.push(meld.owner);
      note(s, `@${seat} did sapaw on @${meld.owner}'s meld.`);
      checkTongits();
    } else if (a.type === 'discard') {
      const [card] = pickCards(hand, a.cards);
      if (a.cards!.length !== 1) fail('Discard one card.');
      removeCards(hand, [card]);
      s.discard.push(card);
      note(s, `@${seat} discarded ${cardName(card)}.`);
      checkTongits();
      if (s.result) return;
      if (!s.stock.length) {
        // The player who drew last is listed last, so they take ties.
        settle(s, [1, 2, 0].map((i) => (seat + i) % 3), 'The deck ran out.');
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
    { title: 'Melds', lines: ['3–4 cards of one rank, or 3+ in a row of one suit (Ace is low).', 'Points: Ace 1, 2–10 as shown, J Q K 10. Melds still in your hand count 0.'] },
    { title: 'Your turn', lines: ['Draw from the deck, or take the top discard if you can meld it.', 'You may meld, or add cards to any meld (sapaw).', 'Discard one card to end your turn.'] },
    { title: 'Call Draw', lines: ['Before drawing, if you have a meld nobody added to since your last turn.', 'Others fold or fight (needs a meld). Lowest points wins; fighters win ties.'] },
    { title: 'Ending', lines: ['Empty your hand to win at once (Tongits!).', 'If the deck runs out, lowest points wins.'] },
    { title: 'Example', lines: ['You hold 5♥ 6♥ and the top discard is 7♥. Select 5♥ 6♥ and press Take.'] },
  ],
};
