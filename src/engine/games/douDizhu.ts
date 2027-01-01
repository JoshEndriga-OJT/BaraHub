import { Card, Game, Rng, BaseState, fail } from '../types';
import { RANKS, cardName, deck, groupBy, note, pickCards, removeCards, seats, shuffle } from '../cards';

export type Combo = { type: string; len: number; key: number };
type S = BaseState & {
  hands: Card[][];
  kitty: Card[];
  phase: 'bid' | 'play';
  turn: number;
  bid: number;
  landlord: number;
  bids: number;
  last: { seat: number; cards: Card[] } | null;
  passes: number;
  boom: number;
};

const ORDER = [...RANKS, 'BJ', 'RJ'];
export const value = (c: Card) => ORDER.indexOf(c.rank);
const sortHand = (h: Card[]) => [...h].sort((a, b) => value(a) - value(b));
const TWO = ORDER.indexOf('2');

const consecutive = (v: number[]) => v.every((x, i) => x < TWO && (i === 0 || x === v[i - 1] + 1));

/** Every legal reading of a set of cards (some airplanes are ambiguous). */
export function classify(cards: Card[]): Combo[] {
  const n = cards.length;
  const counts = new Map<number, number>();
  for (const c of cards) counts.set(value(c), (counts.get(value(c)) ?? 0) + 1);
  const vals = [...counts.keys()].sort((a, b) => a - b);
  const sizes = [...counts.values()].sort((a, b) => b - a);
  const out: Combo[] = [];
  const add = (type: string, len: number, key: number) => out.push({ type, len, key });
  const of = (k: number) => vals.filter((v) => counts.get(v) === k);

  if (n === 2 && cards.every((c) => c.suit === 'J')) add('rocket', 1, 99);
  if (n === 1) add('single', 1, vals[0]);
  if (n === 2 && sizes[0] === 2) add('pair', 1, vals[0]);
  if (n === 3 && sizes[0] === 3) add('triple', 1, vals[0]);
  if (n === 4 && sizes[0] === 4) add('bomb', 1, vals[0]);
  if (n === 4 && sizes[0] === 3) add('triple+1', 1, of(3)[0]);
  if (n === 5 && sizes[0] === 3 && sizes[1] === 2) add('triple+pair', 1, of(3)[0]);
  if (n >= 5 && sizes[0] === 1 && consecutive(vals)) add('straight', n, vals[0]);
  if (n >= 6 && sizes.every((s) => s === 2) && consecutive(vals)) add('pairs', n / 2, vals[0]);
  if (n === 6 && sizes[0] === 4) add('four+2', 1, of(4)[0]);
  if (n === 8 && sizes[0] === 4 && sizes.slice(1).every((s) => s % 2 === 0)) {
    for (const quad of of(4)) add('four+pairs', 1, quad);
  }
  // Airplanes: a run of triples, bare or with one kicker (card or pair) per triple.
  const triples = vals.filter((v) => counts.get(v)! >= 3 && v < TWO);
  for (let size = triples.length; size >= 2; size--) {
    for (let i = 0; i + size <= triples.length; i++) {
      const run = triples.slice(i, i + size);
      if (!consecutive(run)) continue;
      const rest = vals.map((v) => counts.get(v)! - (run.includes(v) ? 3 : 0)).filter((c) => c > 0);
      const extra = n - size * 3;
      if (extra === 0) add('airplane', size, run[0]);
      else if (extra === size) add('airplane+1', size, run[0]);
      else if (extra === size * 2 && rest.every((c) => c % 2 === 0)) add('airplane+pairs', size, run[0]);
    }
  }
  return out;
}

export function beats(a: Combo, b: Combo): boolean {
  if (a.type === 'rocket') return true;
  if (b.type === 'rocket') return false;
  if (a.type === 'bomb') return b.type !== 'bomb' || a.key > b.key;
  return a.type === b.type && a.len === b.len && a.key > b.key;
}

/** Candidate plays from a hand, cheapest first. Used by bots. */
export function candidates(hand: Card[]): Card[][] {
  const groups = [...groupBy(sortHand(hand), (c) => c.rank).values()];
  const out: Card[][] = [];
  const kickers = (used: Card[], size: number, count: number): Card[] | null => {
    const pool = groups
      .filter((g) => !used.some((u) => u.rank === g[0].rank) && g.length >= size && g.length < 4)
      .sort((a, b) => a.length - b.length || value(a[0]) - value(b[0]));
    return pool.length >= count ? pool.slice(0, count).flatMap((g) => g.slice(0, size)) : null;
  };
  const withKickers = (base: Card[], count: number) => {
    for (const size of [1, 2]) {
      const k = kickers(base, size, count);
      if (k) out.push([...base, ...k]);
    }
  };
  for (const g of groups) {
    for (let k = 1; k <= Math.min(g.length, 4); k++) out.push(g.slice(0, k));
    if (g.length === 3) withKickers(g, 1);
    if (g.length === 4) {
      for (const size of [1, 2]) {
        const k = kickers(g, size, 2);
        if (k) out.push([...g, ...k]);
      }
    }
  }
  for (const [copies, min] of [[1, 5], [2, 3], [3, 2]]) {
    const ok = groups.filter((g) => g.length >= copies && value(g[0]) < TWO);
    for (let i = 0; i < ok.length; i++) {
      for (let j = i + 1; j <= ok.length; j++) {
        const run = ok.slice(i, j);
        if (!consecutive(run.map((g) => value(g[0])))) break;
        if (run.length < min) continue;
        const base = run.flatMap((g) => g.slice(0, copies));
        out.push(base);
        if (copies === 3) withKickers(base, run.length);
      }
    }
  }
  const jokers = hand.filter((c) => c.suit === 'J');
  if (jokers.length === 2) out.push(jokers);
  return out;
}

function deal(s: S, rng: Rng) {
  const cards = shuffle([...deck(), { id: 'BJ', suit: 'J', rank: 'BJ' }, { id: 'RJ', suit: 'J', rank: 'RJ' }], rng);
  s.hands = seats(3).map(() => cards.splice(-17));
  s.kitty = cards;
  s.turn = Math.floor(rng() * 3);
  s.bid = 0;
  s.bids = 0;
  s.landlord = -1;
}

const side = (s: S, seat: number) => (seat === s.landlord ? 'Landlord' : 'Farmer');

export const douDizhu: Game<S> = {
  id: 'dou-dizhu',
  name: 'Dou Dizhu',
  kind: 'Landlord',
  tagline: 'Two Farmers team up against one Landlord.',
  min: 3,
  max: 3,
  botDelay: 1100,

  setup(_n, rng) {
    const s = { phase: 'bid', last: null, passes: 0, boom: 0, log: ['Bid to become the Landlord.'] } as unknown as S;
    deal(s, rng);
    return s;
  },

  actors(s) {
    return s.result ? [] : [s.turn];
  },

  view(s, seat) {
    const mine = s.turn === seat && !s.result;
    const actions: ReturnType<Game['view']>['actions'] = [];
    if (mine && s.phase === 'bid') {
      actions.push({ label: 'Pass', action: { type: 'bid', value: 0 } });
      for (let b = s.bid + 1; b <= 3; b++) actions.push({ label: `Bid ${b}`, action: { type: 'bid', value: b }, primary: b === 3 });
    } else if (mine) {
      actions.push({ label: 'Play', action: { type: 'play' }, cards: 'some', primary: true });
      if (s.last) actions.push({ label: 'Pass', action: { type: 'pass' } });
    }
    return {
      players: s.hands.map((h, i) => ({ count: h.length, info: s.phase === 'bid' ? undefined : side(s, i) })),
      hand: sortHand(s.hands[seat]),
      piles: [
        { label: s.phase === 'bid' ? 'Landlord cards' : 'Bonus cards', cards: s.phase === 'bid' ? [] : s.kitty, hidden: s.phase === 'bid' ? 3 : 0 },
        { label: s.last ? `@${s.last.seat} played` : 'Table', cards: s.last?.cards ?? [] },
      ],
      status: !mine ? `@${s.turn} is thinking…` : s.phase === 'bid' ? 'Your bid.' : s.last ? 'Beat it or pass.' : 'You lead. Play any combo.',
      actions,
    };
  },

  apply(s, seat, a, rng) {
    if (s.result) fail('The round is over.');
    if (s.turn !== seat) fail('Not your turn.');
    if (s.phase === 'bid') {
      const b = a.value;
      if (a.type !== 'bid' || !(b === 0 || (b! > s.bid && b! <= 3))) fail('Invalid bid.');
      s.bids++;
      if (b) {
        s.bid = b;
        s.landlord = seat;
      }
      note(s, `@${seat} ${b ? `bid ${b}` : 'passed'}.`);
      if (b === 3 || (s.bids === 3 && s.bid)) {
        s.phase = 'play';
        s.turn = s.landlord;
        s.hands[s.landlord].push(...s.kitty);
        note(s, `@${s.landlord} is the Landlord.`);
      } else if (s.bids === 3) {
        note(s, 'Everyone passed. Redealing.');
        deal(s, rng);
      } else s.turn = (seat + 1) % 3;
      return;
    }
    if (a.type === 'pass') {
      if (!s.last) fail('You must lead.');
      note(s, `@${seat} passed.`);
      s.turn = (seat + 1) % 3;
      if (++s.passes === 2) {
        s.last = null;
        s.passes = 0;
      }
      return;
    }
    if (a.type !== 'play') fail('Unknown move.');
    const cards = pickCards(s.hands[seat], a.cards);
    const readings = classify(cards);
    if (!readings.length) fail('Those cards do not make a combo. Tap ? to see them.');
    const prev = s.last ? classify(s.last.cards) : null;
    if (prev && !readings.some((r) => prev.some((p) => beats(r, p)))) fail('That does not beat the table.');
    removeCards(s.hands[seat], cards);
    s.last = { seat, cards: sortHand(cards) };
    s.passes = 0;
    const special = readings.find((r) => r.type === 'bomb' || r.type === 'rocket');
    if (special) s.boom++;
    note(s, `@${seat}${special ? (special.type === 'rocket' ? ' played a Rocket:' : ' played a Bomb:') : ' played'} ${s.last.cards.map(cardName).join(' ')}.`);
    if (!s.hands[seat].length) {
      const winners = seats(3).filter((i) => (seat === s.landlord ? i === seat : i !== s.landlord));
      const stakes = s.bid * 2 ** s.boom;
      s.result = { winners, text: `${seat === s.landlord ? 'The Landlord wins' : 'The Farmers win'}! Stakes ×${stakes}.` };
      return;
    }
    s.turn = (seat + 1) % 3;
  },

  bot(s, seat) {
    if (s.turn !== seat) return null;
    const hand = s.hands[seat];
    if (s.phase === 'bid') {
      const power = hand.reduce((t, c) => t + (c.suit === 'J' ? 3 : c.rank === '2' ? 2 : c.rank === 'A' ? 1 : 0), 0);
      const want = power >= 9 ? 3 : power >= 7 ? 2 : power >= 5 ? 1 : 0;
      return { type: 'bid', value: want > s.bid ? want : 0 };
    }
    const ids = (cards: Card[]) => ({ type: 'play', cards: cards.map((c) => c.id) });
    const all = candidates(hand).map((cards) => ({ cards, combo: classify(cards)[0] })).filter((m) => m.combo);
    const finisher = all.find((m) => m.cards.length === hand.length && (!s.last || classify(s.last.cards).some((p) => beats(m.combo, p))));
    if (finisher) return ids(finisher.cards);
    const bomb = (t: string) => t === 'bomb' || t === 'rocket';
    if (!s.last) {
      // Lead the longest combo that sheds the lowest card without wasting high ones.
      const low = sortHand(hand)[0];
      const lead = all
        .filter((m) => !bomb(m.combo.type) && m.cards.some((c) => c.id === low.id) && !m.combo.type.startsWith('four'))
        .sort((a, b) => b.cards.length - a.cards.length)[0];
      return ids(lead?.cards ?? [low]);
    }
    const partner = seat !== s.landlord && s.last.seat !== s.landlord;
    if (partner) return { type: 'pass' };
    const prev = classify(s.last.cards);
    const winning = all.filter((m) => prev.some((p) => beats(m.combo, p)) && !m.combo.type.startsWith('four'));
    const normal = winning.filter((m) => !bomb(m.combo.type)).sort((a, b) => a.combo.key - b.combo.key)[0];
    if (normal) return ids(normal.cards);
    const threatened = s.hands[s.last.seat].length <= 5;
    const boom = winning.find((m) => bomb(m.combo.type));
    return boom && threatened ? ids(boom.cards) : { type: 'pass' };
  },

  help: [
    { title: 'Goal', lines: ['One Landlord plays against two Farmers. Be first to empty your hand.', 'If either Farmer runs out, both Farmers win.'] },
    { title: 'Bidding', lines: ['Bid 1–3 or pass. The highest bidder is the Landlord, gets 3 bonus cards and leads.'] },
    { title: 'Turns', lines: ['Beat the last play with the same kind and length, or pass.', 'After two passes, the last player leads anything.'] },
    { title: 'Ranking', lines: ['Low to high: 3 4 5 6 7 8 9 10 J Q K A 2, black Joker, red Joker. Suits do not matter.'] },
    { title: 'Combos', lines: ['Single, pair, triple, triple + 1 card or + pair.', 'Straight: 5+ in a row. Pair run: 3+ pairs in a row.', 'Airplane: 2+ triples in a row, alone or with one card or pair each.', 'Four + 2 cards or + 2 pairs.', 'No 2s or Jokers in runs.'] },
    { title: 'Specials', lines: ['Bomb (four of a kind) beats anything except a higher Bomb or a Rocket.', 'Rocket (both Jokers) beats everything.', 'Each one doubles the stakes.'] },
    { title: 'Example', lines: ['Table shows 7 7. You may answer with 9 9, a Bomb or a Rocket, but not a single card.'] },
  ],
};
