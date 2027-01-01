import { Card, Game, Rng, BaseState, fail } from '../types';
import { cardName, deck, note, seats, shuffle } from '../cards';

const HANDS = 10;
const STACK = 1000;
const SMALL = 10;
const BIG = 20;

type S = BaseState & {
  chips: number[];
  hole: Card[][];
  board: Card[];
  deck: Card[];
  /** Chips put in this betting round / this whole hand. */
  bet: number[];
  put: number[];
  folded: boolean[];
  /** Has acted since the last full raise. */
  acted: boolean[];
  toMatch: number;
  minRaise: number;
  dealer: number;
  turn: number;
  phase: 'betting' | 'end';
  showdown: boolean;
  hand: number;
};

const ORDER = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const rank = (c: Card) => ORDER.indexOf(c.rank) + 2;
export const HAND_NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
const BASE = 15 ** 5;

function score5(cards: Card[]): number {
  const counts = new Map<number, number>();
  for (const c of cards) counts.set(rank(c), (counts.get(rank(c)) ?? 0) + 1);
  // Most copies first, then highest rank: this is also the tie-break order.
  const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  let kickers = groups.map(([r]) => r);
  const flush = cards.length === 5 && cards.every((c) => c.suit === cards[0].suit);
  let straight = false;
  if (kickers.length === 5) {
    if (kickers[0] - kickers[4] === 4) straight = true;
    else if (kickers[0] === 14 && kickers[1] === 5) {
      straight = true;
      kickers = [5, 4, 3, 2, 1];
    }
  }
  const [first, second = 0] = groups.map(([, n]) => n);
  const category = straight && flush ? 8 : first === 4 ? 7 : first === 3 && second === 2 ? 6 : flush ? 5 : straight ? 4 : first === 3 ? 3 : first === 2 && second === 2 ? 2 : first === 2 ? 1 : 0;
  return category * BASE + Array.from({ length: 5 }, (_, i) => kickers[i] ?? 0).reduce((t, r) => t * 15 + r, 0);
}

/** Best five-card score from up to seven cards. */
export function best(cards: Card[]): number {
  if (cards.length <= 5) return score5(cards);
  let top = 0;
  for (let i = 0; i < cards.length; i++) top = Math.max(top, best(cards.filter((_, j) => j !== i)));
  return top;
}
export const handName = (score: number) => HAND_NAMES[Math.floor(score / BASE)];

const n = (s: S) => s.chips.length;
const live = (s: S) => seats(n(s)).filter((i) => s.hole[i].length && !s.folded[i]);
const canAct = (s: S, i: number) => s.hole[i].length > 0 && !s.folded[i] && s.chips[i] > 0;
const pot = (s: S) => s.put.reduce((a, b) => a + b, 0);
/** Seats in playing order, starting left of `from`. */
const after = (s: S, from: number) => seats(n(s)).map((i) => (from + 1 + i) % n(s));

function commit(s: S, seat: number, amount: number) {
  const paid = Math.min(amount, s.chips[seat]);
  s.chips[seat] -= paid;
  s.bet[seat] += paid;
  s.put[seat] += paid;
}

/** Splits the pot, including side pots created by all-in players. */
export function payouts(put: number[], scores: (number | null)[], order: number[]): number[] {
  const won = put.map(() => 0);
  const levels = [...new Set(put.filter((p) => p > 0))].sort((a, b) => a - b);
  let floor = 0;
  let carried = 0;
  for (const level of levels) {
    const amount = carried + put.reduce((t, p) => t + Math.max(0, Math.min(p, level) - floor), 0);
    floor = level;
    const eligible = order.filter((i) => scores[i] !== null && put[i] >= level);
    if (!eligible.length) {
      carried = amount;
      continue;
    }
    carried = 0;
    const high = Math.max(...eligible.map((i) => scores[i]!));
    const winners = eligible.filter((i) => scores[i] === high);
    winners.forEach((i, k) => (won[i] += Math.floor(amount / winners.length) + (k < amount % winners.length ? 1 : 0)));
  }
  return won;
}

function finishHand(s: S) {
  const players = live(s);
  s.showdown = players.length > 1;
  const scores = seats(n(s)).map((i) => (players.includes(i) ? (s.showdown ? best([...s.hole[i], ...s.board]) : 0) : null));
  const won = payouts(s.put, scores, after(s, s.dealer));
  won.forEach((amount, i) => {
    if (!amount) return;
    s.chips[i] += amount;
    // An unmatched bet coming back is not a win.
    const others = Math.max(...s.put.filter((_, j) => j !== i));
    if (s.showdown && amount <= s.put[i] - others) note(s, `@${i} got ${amount} chips back.`);
    else note(s, `@${i} won ${amount}${s.showdown ? ` with ${handName(scores[i]!)}` : ''}.`);
  });
  s.phase = 'end';
  const funded = seats(n(s)).filter((i) => s.chips[i] > 0);
  if (s.hand >= HANDS || funded.length < 2) {
    const top = Math.max(...s.chips);
    s.result = { winners: seats(n(s)).filter((i) => s.chips[i] === top), text: `Game over. Top stack: ${top} chips.` };
  }
}

/** Passes the turn, deals the next street, or ends the hand. */
function advance(s: S, from: number) {
  if (live(s).length < 2) return finishHand(s);
  const waiting = after(s, from).find((i) => canAct(s, i) && (s.bet[i] < s.toMatch || !s.acted[i]));
  // A lone player with chips has nobody left to bet against.
  const alone = seats(n(s)).filter((i) => canAct(s, i)).length < 2;
  if (waiting !== undefined && !(alone && s.bet[waiting] >= s.toMatch)) {
    s.turn = waiting;
    return;
  }
  if (s.board.length === 5) return finishHand(s);
  for (let i = s.board.length ? 1 : 3; i > 0; i--) s.board.push(s.deck.pop()!);
  note(s, `Table: ${s.board.map(cardName).join(' ')}`);
  s.bet = s.bet.map(() => 0);
  s.acted = s.acted.map(() => false);
  s.toMatch = 0;
  s.minRaise = BIG;
  advance(s, s.dealer);
}

function deal(s: S, rng: Rng) {
  const playing = seats(n(s)).filter((i) => s.chips[i] > 0);
  const next = (from: number) => after(s, from).find((i) => playing.includes(i))!;
  s.hand++;
  s.dealer = next(s.dealer);
  s.deck = shuffle(deck(), rng);
  s.board = [];
  s.hole = seats(n(s)).map((i) => (playing.includes(i) ? [s.deck.pop()!, s.deck.pop()!] : []));
  s.bet = s.chips.map(() => 0);
  s.put = s.chips.map(() => 0);
  s.folded = s.chips.map(() => false);
  s.acted = s.chips.map(() => false);
  s.showdown = false;
  s.phase = 'betting';
  // Heads-up, the dealer posts the small blind.
  const small = playing.length === 2 ? s.dealer : next(s.dealer);
  const big = next(small);
  commit(s, small, SMALL);
  commit(s, big, BIG);
  s.toMatch = BIG;
  s.minRaise = BIG;
  note(s, `Hand ${s.hand}: blinds ${SMALL}/${BIG}.`);
  advance(s, big);
}

/** Totals a player may raise to right now. */
function raiseOptions(s: S, seat: number): { label: string; to: number }[] {
  const allIn = s.bet[seat] + s.chips[seat];
  if (s.acted[seat] || allIn <= s.toMatch) return [];
  const toCall = s.toMatch - s.bet[seat];
  const min = s.toMatch + s.minRaise;
  const sizes = [min, s.toMatch + pot(s) + toCall].filter((to, i, list) => to < allIn && list.indexOf(to) === i);
  return [...sizes.map((to) => ({ label: `Raise to ${to}`, to })), { label: `All in (${allIn})`, to: allIn }];
}

export const poker: Game<S> = {
  id: 'poker',
  name: 'Poker',
  kind: "Texas Hold'em",
  tagline: 'Best five cards wins, or bluff them out.',
  min: 2,
  max: 6,
  botDelay: 1200,

  setup(players, rng) {
    const empty = seats(players).map(() => 0);
    const s: S = {
      chips: seats(players).map(() => STACK),
      hole: [], board: [], deck: [], bet: empty, put: empty, folded: [], acted: [],
      toMatch: 0, minRaise: BIG, dealer: Math.floor(rng() * players), turn: 0, phase: 'betting', showdown: false, hand: 0, log: [],
    };
    deal(s, rng);
    return s;
  },

  actors(s) {
    return s.result || s.phase === 'end' ? [] : [s.turn];
  },

  view(s, seat) {
    const mine = s.phase === 'betting' && s.turn === seat && !s.result;
    const actions: ReturnType<Game['view']>['actions'] = [];
    const toCall = s.toMatch - s.bet[seat];
    if (mine) {
      actions.push(toCall > 0
        ? { label: `Call ${Math.min(toCall, s.chips[seat])}`, action: { type: 'call' }, primary: true }
        : { label: 'Check', action: { type: 'check' }, primary: true });
      for (const r of raiseOptions(s, seat)) actions.push({ label: r.label, action: { type: 'raise', value: r.to } });
      if (toCall > 0) actions.push({ label: 'Fold', action: { type: 'fold' } });
    } else if (s.phase === 'end' && !s.result) {
      actions.push({ label: 'Next hand', action: { type: 'next' }, primary: true });
    }
    const info = (i: number) =>
      [
        `${s.chips[i]} chips`,
        i === s.dealer && 'Dealer',
        s.folded[i] && 'Folded',
        s.phase === 'betting' && s.bet[i] > 0 && `bet ${s.bet[i]}`,
        s.phase === 'betting' && s.hole[i].length > 0 && !s.folded[i] && !s.chips[i] && 'All in',
        s.showdown && s.hole[i].length > 0 && !s.folded[i] && handName(best([...s.hole[i], ...s.board])),
      ].filter(Boolean).join(' · ');
    const mineCards = s.folded[seat] ? [] : s.hole[seat];
    const holding = mineCards.length && s.board.length ? ` You have: ${handName(best([...mineCards, ...s.board]))}.` : '';
    return {
      players: s.chips.map((_, i) => ({
        count: s.folded[i] ? 0 : s.hole[i].length,
        // Cards are only revealed to others at a real showdown.
        cards: s.showdown && !s.folded[i] ? s.hole[i] : undefined,
        info: info(i),
      })),
      hand: mineCards,
      piles: [{ label: `Pot: ${pot(s)}`, cards: s.board }],
      status: `Hand ${s.hand}/${HANDS}. ` + (s.phase === 'end' ? 'Hand over.' : mine ? (toCall > 0 ? `${toCall} to call.` : 'Your turn.') : `@${s.turn} is thinking…`) + holding,
      actions,
    };
  },

  apply(s, seat, a, rng) {
    if (s.result) fail('The game is over.');
    if (a.type === 'next') {
      if (s.phase !== 'end') fail('The hand is still running.');
      deal(s, rng);
      return;
    }
    if (s.phase !== 'betting' || s.turn !== seat) fail('Not your turn.');
    const toCall = s.toMatch - s.bet[seat];
    if (a.type === 'fold') {
      s.folded[seat] = true;
      note(s, `@${seat} folded.`);
    } else if (a.type === 'check') {
      if (toCall > 0) fail('You cannot check: call or fold.');
      note(s, `@${seat} checked.`);
    } else if (a.type === 'call') {
      if (toCall <= 0) fail('Nothing to call.');
      commit(s, seat, toCall);
      note(s, `@${seat} called.`);
    } else if (a.type === 'raise') {
      const to = a.value ?? 0;
      const allIn = s.bet[seat] + s.chips[seat];
      if (s.acted[seat] || !Number.isInteger(to) || to <= s.toMatch || to > allIn || (to < s.toMatch + s.minRaise && to !== allIn)) fail('Invalid raise.');
      const size = to - s.toMatch;
      commit(s, seat, to - s.bet[seat]);
      // Only a full raise lets earlier players raise again.
      if (size >= s.minRaise) {
        s.minRaise = size;
        s.acted = s.acted.map(() => false);
      }
      s.toMatch = to;
      note(s, `@${seat} ${to === allIn ? 'went all in' : 'raised'} to ${to}.`);
    } else fail('Unknown move.');
    s.acted[seat] = true;
    advance(s, seat);
  },

  bot(s, seat, rng) {
    if (s.phase !== 'betting' || s.turn !== seat) return null;
    const [a, b] = s.hole[seat];
    const toCall = s.toMatch - s.bet[seat];
    let strength: number;
    if (!s.board.length) {
      const high = Math.max(rank(a), rank(b));
      const low = Math.min(rank(a), rank(b));
      strength = a.rank === b.rank ? 0.5 + high / 28 : (high + low) / 44 + (a.suit === b.suit ? 0.06 : 0) + (high - low === 1 ? 0.05 : 0);
    } else {
      const category = Math.floor(best([a, b, ...s.board]) / BASE);
      // A hand the board already makes is shared by everyone.
      const shared = Math.floor(best(s.board) / BASE);
      strength = category > shared ? [0.15, 0.5, 0.7, 0.8, 0.86, 0.9, 0.95, 0.98, 1][category] : 0.2 + Math.max(rank(a), rank(b)) / 70;
    }
    strength += (rng() - 0.5) * 0.15;
    const raises = raiseOptions(s, seat);
    if (raises.length && strength > 0.78 && rng() < 0.7) return { type: 'raise', value: raises[strength > 0.92 && rng() < 0.4 ? raises.length - 1 : 0].to };
    if (toCall <= 0) return { type: 'check' };
    const price = toCall / (pot(s) + toCall);
    return { type: strength > price + 0.12 || (toCall <= BIG && strength > 0.3) ? 'call' : 'fold' };
  },

  help: [
    { title: 'Goal', lines: ['Win chips by having the best hand, or by making everyone else fold.', 'Everyone starts with 1000. Most chips after 10 hands wins. Play money only.'] },
    { title: 'A hand', lines: ['You get 2 private cards.', '5 shared cards appear: 3 (flop), then 1 (turn), then 1 (river).', 'Make your best 5 cards from those 7.'] },
    { title: 'Your moves', lines: ['Check: pass when nobody has bet.', 'Call: match the current bet.', 'Raise: bet more. All in: bet everything.', 'Fold: give up this hand.'] },
    { title: 'Blinds', lines: ['Two players must bet first: 10 and 20 chips. The Dealer position moves each hand.'] },
    { title: 'Hands, best first', lines: ['Straight flush, Four of a kind, Full house', 'Flush, Straight, Three of a kind', 'Two pair, Pair, High card'] },
    { title: 'Example', lines: ['You hold A♠ A♦ and the table shows A♥ 7♣ 7♦. You have a Full house.'] },
  ],
};
