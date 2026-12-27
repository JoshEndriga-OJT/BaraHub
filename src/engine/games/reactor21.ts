import { Card, Game, Rng, BaseState, fail } from '../types';
import { cardName, deck, note, seats, shuffle } from '../cards';

type P = { cells: number; bet: number; hand: Card[]; done: boolean };
type S = BaseState & { p: P[]; shoe: Card[]; core: Card[]; phase: 'bet' | 'play' | 'end'; turn: number; round: number };

const ROUNDS = 10;
const BETS = [5, 10, 25];

export function total(hand: Card[]): number {
  let sum = 0;
  let aces = 0;
  for (const c of hand) {
    if (c.rank === 'A') aces++;
    sum += c.rank === 'A' ? 11 : ['J', 'Q', 'K'].includes(c.rank) ? 10 : Number(c.rank);
  }
  while (sum > 21 && aces--) sum -= 10;
  return sum;
}
const natural = (h: Card[]) => h.length === 2 && total(h) === 21;

function card(s: S, rng: Rng): Card {
  if (!s.shoe.length) s.shoe = shuffle(deck(), rng);
  return s.shoe.pop()!;
}

/** Moves the turn forward, then lets the Core play and settles. */
function advance(s: S, rng: Rng) {
  const next = s.p.findIndex((p) => p.bet > 0 && !p.done);
  if (next >= 0) {
    s.turn = next;
    return;
  }
  const alive = s.p.some((p) => p.bet && total(p.hand) <= 21);
  while (alive && total(s.core) < 17) s.core.push(card(s, rng));
  const core = total(s.core);
  s.p.forEach((p, i) => {
    if (!p.bet) return;
    const mine = total(p.hand);
    let pay = 0; // returned to the player, stake already taken
    if (mine > 21) pay = 0;
    else if (natural(p.hand)) pay = natural(s.core) ? p.bet : Math.floor(p.bet * 2.5);
    else if (natural(s.core)) pay = 0;
    else if (core > 21 || mine > core) pay = p.bet * 2;
    else if (mine === core) pay = p.bet;
    p.cells += pay;
    const diff = pay - p.bet;
    note(s, `@${i} ${diff > 0 ? `won ${diff}` : diff < 0 ? `lost ${-diff}` : 'pushed'} (${mine > 21 ? 'Meltdown' : mine}).`);
  });
  s.phase = 'end';
  if (s.round >= ROUNDS || s.p.every((p) => p.cells < BETS[0])) {
    const best = Math.max(...s.p.map((p) => p.cells));
    s.result = { winners: seats(s.p.length).filter((i) => s.p[i].cells === best), text: `Shift over. Top score: ${best} Cells.` };
  }
}

function startBetting(s: S) {
  s.round++;
  s.phase = 'bet';
  s.core = [];
  for (const p of s.p) Object.assign(p, { bet: 0, hand: [], done: p.cells < BETS[0] });
  s.turn = s.p.findIndex((p) => !p.done);
}

export const reactor21: Game<S> = {
  id: 'reactor-21',
  name: 'Reactor 21',
  basedOn: 'Blackjack',
  tagline: 'Charge to 21 without a meltdown.',
  min: 1,
  max: 5,
  botDelay: 900,

  setup(n, rng) {
    const s: S = { p: seats(n).map(() => ({ cells: 100, bet: 0, hand: [], done: false })), shoe: shuffle(deck(), rng), core: [], phase: 'bet', turn: 0, round: 0, log: ['Place your Cells.'] };
    startBetting(s);
    return s;
  },

  actors(s) {
    return s.result || s.phase === 'end' ? [] : [s.turn];
  },

  view(s, seat) {
    const me = s.p[seat];
    const mine = s.turn === seat && !s.result;
    const actions: ReturnType<Game['view']>['actions'] = [];
    if (s.phase === 'bet' && mine) {
      for (const b of BETS) if (b <= me.cells) actions.push({ label: `Stake ${b}`, action: { type: 'bet', value: b }, primary: b === 10 });
    } else if (s.phase === 'play' && mine) {
      actions.push({ label: 'Charge', action: { type: 'charge' }, primary: true }, { label: 'Lock', action: { type: 'lock' } });
      if (me.hand.length === 2 && me.cells >= me.bet) actions.push({ label: 'Overdrive (double)', action: { type: 'double' } });
    } else if (s.phase === 'end' && !s.result) {
      actions.push({ label: 'Next round', action: { type: 'next' }, primary: true });
    }
    const hidden = s.phase === 'play';
    return {
      players: s.p.map((p) => ({
        count: p.hand.length,
        cards: p.hand,
        info: `${p.cells} Cells${p.bet ? ` · stake ${p.bet} · ${total(p.hand) > 21 ? 'Meltdown' : total(p.hand) || ''}` : ''}`,
      })),
      hand: me.hand,
      piles: [{ label: s.core.length ? `Core: ${hidden ? '?' : total(s.core)}` : 'Core', cards: hidden ? s.core.slice(0, 1) : s.core, hidden: hidden ? 1 : 0 }],
      status: `Round ${s.round}/${ROUNDS}. ` + (s.phase === 'end' ? 'Round complete.' : mine ? (s.phase === 'bet' ? 'Choose your stake.' : `You have ${total(me.hand)}.`) : `Waiting for @${s.turn}.`),
      actions,
    };
  },

  apply(s, seat, a, rng) {
    if (s.result) fail('The match is over.');
    if (a.type === 'next') {
      if (s.phase !== 'end') fail('The round is still running.');
      startBetting(s);
      return;
    }
    if (s.turn !== seat || s.phase === 'end') fail('Not your turn.');
    const p = s.p[seat];
    if (s.phase === 'bet') {
      if (a.type !== 'bet' || !BETS.includes(a.value!) || a.value! > p.cells) fail('Invalid stake.');
      p.bet = a.value!;
      p.cells -= p.bet;
      const next = s.p.findIndex((q, i) => i > seat && !q.done);
      if (next >= 0) s.turn = next;
      else {
        s.phase = 'play';
        for (const q of s.p) {
          if (!q.bet) continue;
          q.hand = [card(s, rng), card(s, rng)];
          q.done = natural(q.hand);
        }
        s.core = [card(s, rng), card(s, rng)];
        note(s, `Core shows ${cardName(s.core[0])}.`);
        if (natural(s.core)) s.p.forEach((q) => (q.done = true));
        advance(s, rng);
      }
      return;
    }
    if (a.type === 'charge') {
      p.hand.push(card(s, rng));
      if (total(p.hand) >= 21) p.done = true;
    } else if (a.type === 'lock') {
      p.done = true;
    } else if (a.type === 'double') {
      if (p.hand.length !== 2 || p.cells < p.bet) fail('You cannot Overdrive now.');
      p.cells -= p.bet;
      p.bet *= 2;
      p.hand.push(card(s, rng));
      p.done = true;
    } else fail('Unknown move.');
    advance(s, rng);
  },

  bot(s, seat) {
    if (s.turn !== seat) return null;
    const p = s.p[seat];
    if (s.phase === 'bet') return { type: 'bet', value: p.cells >= 60 ? 10 : 5 };
    const mine = total(p.hand);
    const up = total(s.core.slice(0, 1));
    if (p.hand.length === 2 && p.cells >= p.bet && (mine === 10 || mine === 11) && up < mine) return { type: 'double' };
    return { type: mine < 12 || (mine < 17 && up >= 7) ? 'charge' : 'lock' };
  },

  help: [
    { title: 'Goal', lines: ['Beat the Core by getting closer to 21 without going over.', '10 rounds. Most Cells wins. Cells are play points only.'] },
    { title: 'Card values', lines: ['2–10 count as shown. J, Q, K count 10.', 'Ace counts 11, or 1 if 11 would take you over.'] },
    { title: 'Moves', lines: ['Charge: take a card.', 'Lock: stop.', 'Overdrive: double your stake, take exactly one card.', 'Over 21 is a Meltdown: you lose the stake.'] },
    { title: 'Payouts', lines: ['Win pays 1:1. A two-card 21 pays 3:2. A tie returns your stake.', 'The Core always charges to 17, then locks. No split or insurance.'] },
    { title: 'Example', lines: ['You hold K + 6 (16) and the Core shows 10. Charging is risky, but locking on 16 usually loses.'] },
  ],
};
