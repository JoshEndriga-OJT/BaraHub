import { Card, Game, Rng, BaseState, fail } from '../types';
import { ACE_LOW, cardName, deck, note, pickCards, removeCards, shuffle } from '../cards';

type S = BaseState & { hands: Card[][]; draws: Card[][]; sides: Card[][]; centers: Card[][] };

export const adjacent = (a: Card, b: Card) => {
  const d = Math.abs(ACE_LOW.indexOf(a.rank) - ACE_LOW.indexOf(b.rank));
  return d === 1 || d === 12;
};
const top = (pile: Card[]) => pile[pile.length - 1];
const fits = (s: S, c: Card) => [0, 1].filter((i) => adjacent(c, top(s.centers[i])));
const stuck = (s: S) => s.hands.every((h) => h.every((c) => !fits(s, c).length));
const left = (s: S, i: number) => s.hands[i].length + s.draws[i].length;

/** Flips new center cards until someone can play. */
function unstick(s: S, rng: Rng) {
  for (let tries = 0; tries < 20 && stuck(s) && !s.result; tries++) {
    if (s.sides.some((p) => !p.length)) {
      const rest = shuffle([...s.sides.flat(), ...s.centers.flatMap((p) => p.splice(0, p.length - 1))], rng);
      s.sides = [rest.filter((_, i) => i % 2 === 0), rest.filter((_, i) => i % 2 === 1)];
    }
    if (s.sides.some((p) => !p.length)) break;
    s.centers.forEach((p, i) => p.push(s.sides[i].pop()!));
    note(s, 'No moves: new cards flipped.');
  }
  if (stuck(s) && !s.result) {
    const low = Math.min(left(s, 0), left(s, 1));
    s.result = { winners: [0, 1].filter((i) => left(s, i) === low), text: 'Deadlock: fewest cards wins.' };
  }
}

export const speed: Game<S> = {
  id: 'speed',
  name: 'Blitz',
  basedOn: 'Speed',
  tagline: 'No turns. Fastest hands win.',
  min: 2,
  max: 2,
  botDelay: 2200,
  realtime: true,

  setup(_n, rng) {
    const cards = shuffle(deck(), rng);
    const take = (n: number) => cards.splice(-n);
    const s: S = {
      hands: [take(5), take(5)],
      draws: [take(15), take(15)],
      sides: [take(5), take(5)],
      centers: [take(1), take(1)],
      log: ['Go! No turns.'],
    };
    unstick(s, rng);
    return s;
  },

  actors(s) {
    return s.result ? [] : [0, 1].filter((i) => s.hands[i].some((c) => fits(s, c).length));
  },

  view(s, seat) {
    return {
      players: [0, 1].map((i) => ({ count: left(s, i) })),
      hand: s.hands[seat],
      piles: [
        { label: 'Left', cards: [top(s.centers[0])] },
        { label: 'Right', cards: [top(s.centers[1])] },
      ],
      status: s.result ? 'Done.' : 'Play one rank up or down. Go!',
      actions: s.result
        ? []
        : ['Left', 'Right'].map((name, i) => ({ label: `Play ${name}`, action: { type: 'play', target: i }, cards: 'one' as const, primary: true })),
    };
  },

  apply(s, seat, a, rng) {
    if (s.result) fail('The round is over.');
    const pile = a.type === 'play' ? s.centers[a.target ?? -1] : undefined;
    if (!pile) fail('Choose a pile.');
    const [card] = pickCards(s.hands[seat], a.cards);
    if (a.cards!.length !== 1 || !adjacent(card, top(pile!))) fail('Too slow or not next in rank!');
    removeCards(s.hands[seat], [card]);
    pile!.push(card);
    const refill = s.draws[seat].pop();
    if (refill) s.hands[seat].push(refill);
    note(s, `@${seat} played ${cardName(card)}.`);
    if (!left(s, seat)) s.result = { winners: [seat], text: `@${seat} is fastest!` };
    else unstick(s, rng);
  },

  bot(s, seat) {
    for (const c of s.hands[seat]) {
      const [pile] = fits(s, c);
      if (pile !== undefined) return { type: 'play', target: pile, cards: [c.id] };
    }
    return null;
  },

  help: [
    { title: 'Goal', lines: ['Be first to get rid of all 20 cards. There are no turns.'] },
    { title: 'Playing', lines: ['Select a card, then Play Left or Play Right.', 'It must be one rank above or below that pile. K and A connect.', 'Your hand refills to 5 automatically.'] },
    { title: 'Stuck?', lines: ['If neither player can move, new cards flip automatically.'] },
    { title: 'Example', lines: ['The pile shows 8. You can play a 7 or a 9 of any suit.'] },
  ],
};
