import { Card, Game, BaseState, fail } from '../types';
import { RANKS, SUITS, cardName, deck, groupBy, note, pickCards, removeCards, seats, shuffle } from '../cards';

type S = BaseState & { hands: Card[][]; turn: number; last: { seat: number; cards: Card[] } | null; passed: number[]; opener: string | null };

export const power = (c: Card) => RANKS.indexOf(c.rank) * 4 + SUITS.indexOf(c.suit);
const sortHand = (h: Card[]) => [...h].sort((a, b) => power(a) - power(b));

/** Returns [category, strength] or null. Only equal card counts compare. */
export function rate(cards: Card[]): [number, number] | null {
  const n = cards.length;
  const sorted = sortHand(cards);
  const high = power(sorted[n - 1]);
  const same = sorted.every((c) => c.rank === sorted[0].rank);
  if (n >= 1 && n <= 3) return same ? [0, high] : null;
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

export function beats(a: Card[], b: Card[]): boolean {
  const x = rate(a);
  const y = rate(b);
  return !!x && !!y && a.length === b.length && (x[0] > y[0] || (x[0] === y[0] && x[1] > y[1]));
}

export function candidates(hand: Card[]): Card[][] {
  const h = sortHand(hand);
  const out: Card[][] = h.map((c) => [c]);
  const groups = [...groupBy(h, (c) => c.rank).values()];
  for (const g of groups) {
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) {
        out.push([g[i], g[j]]);
        for (let k = j + 1; k < g.length; k++) out.push([g[i], g[j], g[k]]);
      }
    }
  }
  // Straights (highest suit on top) and straight flushes.
  for (let start = 0; start + 5 <= RANKS.length; start++) {
    const window = RANKS.slice(start, start + 5).map((r) => h.filter((c) => c.rank === r));
    if (window.every((w) => w.length)) out.push(window.map((w) => w[w.length - 1]), window.map((w) => w[0]));
    for (const suit of SUITS) {
      const run = window.map((w) => w.find((c) => c.suit === suit));
      if (run.every(Boolean)) out.push(run as Card[]);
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
  return out.filter((c) => rate(c));
}

function nextSeat(s: S, from: number): number {
  let seat = from;
  do seat = (seat + 1) % s.hands.length;
  while (s.passed.includes(seat));
  return seat;
}

export const pusoyDos: Game<S> = {
  id: 'pusoy-dos',
  name: 'Pusoy Dos',
  kind: 'Shedding',
  tagline: 'Beat the last play and empty your hand.',
  min: 2,
  max: 4,
  botDelay: 1100,

  setup(n, rng) {
    const cards = shuffle(deck(), rng);
    const hands = seats(n).map(() => cards.splice(-13));
    const lowest = sortHand(hands.flat())[0];
    return { hands, turn: hands.findIndex((h) => h.some((c) => c.id === lowest.id)), last: null, passed: [], opener: lowest.id, log: [`The holder of ${cardName(lowest)} starts.`] };
  },

  actors(s) {
    return s.result ? [] : [s.turn];
  },

  view(s, seat) {
    const mine = s.turn === seat && !s.result;
    return {
      players: s.hands.map((h, i) => ({ count: h.length, info: s.passed.includes(i) ? 'Passed' : undefined })),
      hand: sortHand(s.hands[seat]),
      piles: [{ label: s.last ? `Last play: @${s.last.seat}` : 'New round', cards: s.last?.cards ?? [] }],
      status: !mine ? `@${s.turn} is thinking…` : s.opener ? `Start with a play that includes ${cardName(sortHand(s.hands[seat])[0])}.` : s.last ? 'Play higher or pass.' : 'You start the round.',
      actions: mine
        ? [{ label: 'Play', action: { type: 'play' }, cards: 'some' as const, primary: true }, ...(s.last ? [{ label: 'Pass', action: { type: 'pass' } }] : [])]
        : [],
    };
  },

  apply(s, seat, a) {
    if (s.result) fail('The round is over.');
    if (s.turn !== seat) fail('Not your turn.');
    if (a.type === 'pass') {
      if (!s.last) fail('You must start the round.');
      s.passed.push(seat);
      note(s, `@${seat} passed.`);
      s.turn = nextSeat(s, seat);
      if (s.turn === s.last!.seat) {
        s.last = null;
        s.passed = [];
      }
      return;
    }
    if (a.type !== 'play') fail('Unknown move.');
    const cards = pickCards(s.hands[seat], a.cards);
    if (!rate(cards)) fail('That is not a valid play. Tap ? to see them.');
    if (s.opener && !cards.some((c) => c.id === s.opener)) fail('Your first play must include your lowest card.');
    if (s.last && !beats(cards, s.last.cards)) fail('Not high enough (card count must match).');
    removeCards(s.hands[seat], cards);
    s.opener = null;
    s.last = { seat, cards: sortHand(cards) };
    note(s, `@${seat} played ${s.last.cards.map(cardName).join(' ')}.`);
    if (!s.hands[seat].length) {
      s.result = { winners: [seat], text: `@${seat} played all their cards!` };
      return;
    }
    s.turn = nextSeat(s, seat);
  },

  bot(s, seat) {
    if (s.turn !== seat) return null;
    const all = candidates(s.hands[seat]);
    const ids = (c: Card[]) => ({ type: 'play', cards: c.map((x) => x.id) });
    if (!s.last) {
      const low = sortHand(s.hands[seat])[0];
      const lead = all.filter((c) => c.some((x) => x.id === low.id)).sort((a, b) => b.length - a.length)[0];
      return ids(lead);
    }
    const win = all
      .filter((c) => beats(c, s.last!.cards))
      .sort((a, b) => rate(a)![0] - rate(b)![0] || rate(a)![1] - rate(b)![1])[0];
    return win ? ids(win) : { type: 'pass' };
  },

  help: [
    { title: 'Goal', lines: ['Be first to play all 13 cards.'] },
    { title: 'Turns', lines: ['The holder of the lowest card starts and must include it.', 'Beat the last play with the same number of cards, or pass.', 'Once you pass, you wait until a new round starts.'] },
    { title: 'Ranking', lines: ['Ranks low to high: 3 4 5 6 7 8 9 10 J Q K A 2.', 'Suits low to high: ♣ ♠ ♥ ♦.'] },
    { title: 'Plays', lines: ['Single, pair, triple.', 'Five cards, low to high: Straight, Flush, Full House, Four of a Kind + 1, Straight Flush.', 'Straights do not wrap: A-2-3-4-5 is not one.'] },
    { title: 'Example', lines: ['The last play is 9♥. You can play 9♦ or 10♣, but not a pair.'] },
  ],
};
