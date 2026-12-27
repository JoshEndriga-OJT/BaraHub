import { Card, Game, Rng, BaseState, fail } from '../types';
import { RANKS, deck, groupBy, note, pickCards, seats, shuffle } from '../cards';

type S = BaseState & {
  hands: Card[][];
  pool: Card[];
  books: string[][];
  turn: number;
  /** Public knowledge: ranks each seat has shown it holds. */
  known: string[][];
};

function collect(s: S, seat: number) {
  for (const [rank, g] of groupBy(s.hands[seat], (c) => c.rank)) {
    if (g.length < 4) continue;
    s.hands[seat] = s.hands[seat].filter((c) => c.rank !== rank);
    s.books[seat].push(rank);
    s.known.forEach((k, i) => (s.known[i] = k.filter((r) => r !== rank)));
    note(s, `@${seat} completed a school of ${rank}s!`);
  }
}

/** Ensures the player to move can ask; ends the game when all schools are out. */
function ready(s: S) {
  const done = s.books.flat().length === RANKS.length;
  if (done) {
    const best = Math.max(...s.books.map((b) => b.length));
    s.result = { winners: seats(s.hands.length).filter((i) => s.books[i].length === best), text: `All schools caught. Best: ${best}.` };
    return;
  }
  for (let tries = 0; tries <= s.hands.length; tries++) {
    const hand = s.hands[s.turn];
    if (!hand.length && s.pool.length) hand.push(s.pool.pop()!);
    if (hand.length && s.hands.some((h, i) => i !== s.turn && h.length)) return;
    if (hand.length && s.pool.length) {
      // Nobody else holds cards: fish alone.
      hand.push(s.pool.pop()!);
      collect(s, s.turn);
      return ready(s);
    }
    s.turn = (s.turn + 1) % s.hands.length;
  }
}

const sortHand = (h: Card[]) => [...h].sort((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank));

export const goFish: Game<S> = {
  id: 'go-fish',
  name: 'Deep Sea',
  basedOn: 'Go Fish',
  tagline: 'Ask, remember, and net the most schools.',
  min: 2,
  max: 5,
  botDelay: 1300,

  setup(n, rng: Rng) {
    const pool = shuffle(deck(), rng);
    const hands = seats(n).map(() => pool.splice(-(n >= 4 ? 5 : 7)));
    const s: S = { hands, pool, books: seats(n).map(() => []), known: seats(n).map(() => []), turn: 0, log: ['Cast your lines.'] };
    seats(n).forEach((i) => collect(s, i));
    ready(s);
    return s;
  },

  actors(s) {
    return s.result ? [] : [s.turn];
  },

  view(s, seat) {
    const mine = s.turn === seat && !s.result;
    return {
      players: s.hands.map((h, i) => ({ count: h.length, info: `Schools: ${s.books[i].join(' ') || '0'}` })),
      hand: sortHand(s.hands[seat]),
      piles: [{ label: 'Sea', cards: [], hidden: s.pool.length }],
      status: mine ? 'Select a card, then ask someone for that rank.' : `@${s.turn} is thinking…`,
      actions: mine
        ? seats(s.hands.length)
            .filter((i) => i !== seat && s.hands[i].length)
            .map((i) => ({ label: `Ask @${i}`, action: { type: 'ask', target: i }, cards: 'one' as const, primary: true }))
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
      note(s, `@${seat} netted ${got.length} × ${rank} from @${target}.`);
    } else {
      const fish = s.pool.pop();
      if (fish) s.hands[seat].push(fish);
      again = fish?.rank === rank;
      note(s, `@${seat} asked @${target} for ${rank}s: dive!${again ? ` Lucky, fished a ${rank}.` : ''}`);
    }
    collect(s, seat);
    if (!again) s.turn = (seat + 1) % s.hands.length;
    ready(s);
  },

  bot(s, seat, rng) {
    if (s.turn !== seat) return null;
    const hand = s.hands[seat];
    const others = seats(s.hands.length).filter((i) => i !== seat && s.hands[i].length);
    const pick = <T>(list: T[]) => list[Math.floor(rng() * list.length)];
    const sure = others.flatMap((i) => hand.filter((c) => s.known[i].includes(c.rank)).map((c) => ({ i, c })));
    const move = sure.length && rng() < 0.8 ? pick(sure) : { i: pick(others), c: pick(hand) };
    return { type: 'ask', target: move.i, cards: [move.c.id] };
  },

  help: [
    { title: 'Goal', lines: ['Catch the most schools (all 4 cards of a rank).'] },
    { title: 'Your turn', lines: ['Select a card, then ask a player for that rank.', 'If they have any, you take them all and go again.', 'If not, you dive into the Sea and draw. Draw the rank you asked for and you go again.'] },
    { title: 'Tips', lines: ['Everyone hears every request. Remember who asked for what.'] },
    { title: 'Example', lines: ['You hold one 8 and ask Bot 1. Bot 1 has two 8s: you now have three.'] },
  ],
};
