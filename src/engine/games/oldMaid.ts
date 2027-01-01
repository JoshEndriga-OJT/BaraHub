import { Card, Game, BaseState, fail } from '../types';
import { cardName, deck, note, seats, shuffle } from '../cards';

type S = BaseState & { hands: Card[][]; turn: number };

/** Drops pairs by rank, keeping the odd card. */
export function dropPairs(hand: Card[]): Card[] {
  const out: Card[] = [];
  for (const c of hand) {
    const i = out.findIndex((o) => o.rank === c.rank);
    if (i >= 0) out.splice(i, 1);
    else out.push(c);
  }
  return out;
}

const nextWithCards = (s: S, from: number) => {
  for (let i = 1; i <= s.hands.length; i++) {
    const seat = (from + i) % s.hands.length;
    if (s.hands[seat].length) return seat;
  }
  return from;
};

function finishCheck(s: S) {
  const holding = seats(s.hands.length).filter((i) => s.hands[i].length);
  if (holding.length === 1) {
    s.result = { winners: seats(s.hands.length).filter((i) => i !== holding[0]), text: `@${holding[0]} is stuck with the Old Maid!` };
  }
}

export const oldMaid: Game<S> = {
  id: 'old-maid',
  name: 'Old Maid',
  kind: 'Pairs',
  tagline: "Don't be left holding the lone Queen.",
  min: 2,
  max: 6,
  botDelay: 1000,

  setup(n, rng) {
    const cards = shuffle(deck().filter((c) => c.id !== 'QC'), rng);
    const hands = seats(n).map((i) => cards.filter((_, j) => j % n === i));
    const s: S = { hands: hands.map(dropPairs), turn: 0, log: ['Pairs tossed. One Queen has no partner…'] };
    if (!s.hands[0].length) s.turn = nextWithCards(s, 0);
    finishCheck(s);
    return s;
  },

  actors(s) {
    return s.result ? [] : [s.turn];
  },

  view(s, seat) {
    const mine = s.turn === seat && !s.result;
    const from = nextWithCards(s, s.turn);
    return {
      players: s.hands.map((h) => ({ count: h.length, info: h.length ? undefined : 'Safe' })),
      hand: s.hands[seat],
      piles: [],
      status: mine ? `Grab a card from @${from}.` : `@${s.turn} is grabbing from @${from}…`,
      actions: [],
      pick: mine ? { seat: from, count: s.hands[from].length } : undefined,
    };
  },

  apply(s, seat, a, rng) {
    if (s.result) fail('The round is over.');
    if (s.turn !== seat) fail('Not your turn.');
    const from = nextWithCards(s, seat);
    const i = a.value ?? -1;
    if (a.type !== 'take' || !Number.isInteger(i) || i < 0 || i >= s.hands[from].length) fail('Pick one of the face-down cards.');
    const [card] = s.hands[from].splice(i, 1);
    const before = s.hands[seat].length;
    s.hands[seat] = shuffle(dropPairs([...s.hands[seat], card]), rng);
    note(s, `@${seat} grabbed from @${from}${s.hands[seat].length < before ? ` and tossed a pair of ${card.rank}s` : ''}.`);
    finishCheck(s);
    if (!s.result) s.turn = nextWithCards(s, seat);
  },

  bot(s, seat, rng) {
    if (s.turn !== seat) return null;
    return { type: 'take', value: Math.floor(rng() * s.hands[nextWithCards(s, seat)].length) };
  },

  help: [
    { title: 'Goal', lines: ['Get rid of all your cards. One Queen was removed, so one Queen never finds a pair.'] },
    { title: 'Your turn', lines: ['Tap one face-down card from the next player.', 'Matching ranks are tossed automatically.'] },
    { title: 'Ending', lines: ['Empty hand means you are safe.', 'The last one holding the lone Queen (the Old Maid) loses.'] },
    { title: 'Example', lines: ['You hold a 4 and grab another 4: both are gone.'] },
  ],
};
