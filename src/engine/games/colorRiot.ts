import { Card, Game, Rng, BaseState, fail } from '../types';
import { note, pickCards, removeCards, seats, shuffle } from '../cards';

type S = BaseState & {
  hands: Card[][];
  draw: Card[];
  discard: Card[];
  color: string;
  turn: number;
  dir: 1 | -1;
  drawn: string | null;
  exposed: number | null;
  stalled: number;
};

const COLORS = ['r', 'y', 'g', 'b'];
const COLOR_NAME: Record<string, string> = { r: 'Red', y: 'Yellow', g: 'Green', b: 'Blue' };
const NAME: Record<string, string> = { freeze: 'Freeze', uturn: 'U-Turn', ambush: 'Ambush +2', prism: 'Prism', storm: 'Prism Storm +4' };
const label = (c: Card) => `${COLOR_NAME[c.suit] ?? ''} ${NAME[c.rank] ?? c.rank}`.trim();

function build(): Card[] {
  const cards: Card[] = [];
  const add = (suit: string, rank: string, n: number) => {
    for (let i = 0; i < n; i++) cards.push({ id: `${suit}-${rank}-${i}`, suit, rank });
  };
  for (const c of COLORS) {
    add(c, '0', 1);
    for (let r = 1; r <= 9; r++) add(c, String(r), 2);
    for (const r of ['freeze', 'uturn', 'ambush']) add(c, r, 2);
  }
  add('w', 'prism', 4);
  add('w', 'storm', 4);
  return cards;
}

function canPlay(s: S, seat: number, c: Card): boolean {
  if (c.rank === 'storm') return !s.hands[seat].some((h) => h.suit === s.color);
  if (c.suit === 'w') return true;
  return c.suit === s.color || c.rank === s.discard[s.discard.length - 1].rank;
}

const step = (s: S, from: number, n = 1) => (((from + s.dir * n) % s.hands.length) + s.hands.length) % s.hands.length;

function drawCards(s: S, seat: number, n: number, rng: Rng): Card[] {
  const got: Card[] = [];
  for (let i = 0; i < n; i++) {
    if (!s.draw.length) s.draw = shuffle(s.discard.splice(0, s.discard.length - 1), rng);
    const card = s.draw.pop();
    if (!card) break;
    s.hands[seat].push(card);
    got.push(card);
  }
  return got;
}

export const colorRiot: Game<S> = {
  id: 'color-riot',
  name: 'Color Riot',
  basedOn: 'Uno-style',
  tagline: 'Match colors, spring ambushes, shout first.',
  min: 2,
  max: 4,
  botDelay: 1100,
  // Leave people time to press Catch!
  delay: (s) => (s.exposed === null ? 1100 : 2500),

  setup(n, rng) {
    const draw = shuffle(build(), rng);
    const hands = seats(n).map(() => draw.splice(-7));
    const first = draw.findIndex((c) => /^\d$/.test(c.rank));
    const [top] = draw.splice(first, 1);
    return { hands, draw, discard: [top], color: top.suit, turn: 0, dir: 1, drawn: null, exposed: null, stalled: 0, log: ['New round.'] };
  },

  actors(s) {
    return s.result ? [] : [s.turn];
  },

  view(s, seat) {
    const mine = s.turn === seat && !s.result;
    const actions: ReturnType<Game['view']>['actions'] = [];
    if (mine) {
      const hand = s.hands[seat];
      const calls = hand.length === 2 ? [false, true] : [false];
      for (const call of calls) {
        const prefix = call ? 'Shout "Last one!" + ' : '';
        const value = (color: number) => (call ? 10 : 0) + color;
        actions.push({ label: `${prefix}Play`, action: { type: 'play', value: value(0) }, cards: 'one', primary: true });
        if (hand.some((c) => c.suit === 'w')) {
          COLORS.forEach((c, i) =>
            actions.push({ label: `${prefix}Prism → ${COLOR_NAME[c]}`, action: { type: 'play', value: value(i + 1) }, cards: 'one' }),
          );
        }
      }
      actions.push(s.drawn ? { label: 'Pass', action: { type: 'pass' } } : { label: 'Draw', action: { type: 'draw' } });
    }
    if (s.exposed !== null && s.exposed !== seat && !s.result) {
      actions.push({ label: 'Catch! (no "Last one!")', action: { type: 'catch' }, primary: true });
    }
    return {
      players: s.hands.map((h) => ({ count: h.length })),
      hand: [...s.hands[seat]].sort((a, b) => a.suit.localeCompare(b.suit) || a.rank.localeCompare(b.rank)),
      piles: [{ label: `Color: ${COLOR_NAME[s.color]}`, cards: s.discard.slice(-1), hidden: s.draw.length }],
      status: mine ? (s.drawn ? 'Play the card you drew, or pass.' : 'Your turn.') : `@${s.turn} is thinking…`,
      actions,
    };
  },

  apply(s, seat, a, rng) {
    if (s.result) fail('The round is over.');
    if (a.type === 'catch') {
      if (s.exposed === null || s.exposed === seat) fail('Nobody to catch.');
      const target = s.exposed!;
      drawCards(s, target, 2, rng);
      s.exposed = null;
      note(s, `@${seat} caught @${target}: draw 2.`);
      return;
    }
    if (s.turn !== seat) fail('Not your turn.');
    s.exposed = null;
    const hand = s.hands[seat];

    if (a.type === 'draw') {
      if (s.drawn) fail('You already drew.');
      const [card] = drawCards(s, seat, 1, rng);
      note(s, `@${seat} drew a card.`);
      if (card && canPlay(s, seat, card)) s.drawn = card.id;
      else {
        s.turn = step(s, seat);
        // Guards against a table where nobody can ever play again.
        if (!card && ++s.stalled > s.hands.length) {
          const low = Math.min(...s.hands.map((h) => h.length));
          s.result = { winners: seats(s.hands.length).filter((i) => s.hands[i].length === low), text: 'No moves left: fewest cards wins.' };
        }
      }
      return;
    }
    if (a.type === 'pass') {
      if (!s.drawn) fail('Draw first.');
      s.drawn = null;
      s.turn = step(s, seat);
      return;
    }
    if (a.type !== 'play') fail('Unknown move.');

    const [card] = pickCards(hand, a.cards);
    if (a.cards!.length !== 1) fail('Play one card at a time.');
    if (s.drawn && card.id !== s.drawn) fail('You may only play the card you just drew.');
    if (!canPlay(s, seat, card)) {
      fail(card.rank === 'storm' ? 'Prism Storm is only allowed when you have no card of the current color.' : 'Match the color or symbol.');
    }
    const value = a.value ?? 0;
    const chosen = COLORS[(value % 10) - 1];
    if (card.suit === 'w' && !chosen) fail('Use a "Prism →" button to choose a color.');
    removeCards(hand, [card]);
    s.discard.push(card);
    s.color = card.suit === 'w' ? chosen : card.suit;
    s.drawn = null;
    s.stalled = 0;
    note(s, `@${seat} played ${label(card)}${card.suit === 'w' ? ` → ${COLOR_NAME[s.color]}` : ''}.`);
    if (!hand.length) {
      s.result = { winners: [seat], text: `@${seat} emptied their hand!` };
      return;
    }
    if (hand.length === 1) {
      if (value >= 10) note(s, `@${seat}: "Last one!"`);
      else s.exposed = seat;
    }
    let skip = 1;
    if (card.rank === 'uturn') {
      s.dir = s.dir === 1 ? -1 : 1;
      if (s.hands.length === 2) skip = 2;
    }
    if (card.rank === 'freeze') skip = 2;
    if (card.rank === 'ambush' || card.rank === 'storm') {
      drawCards(s, step(s, seat), card.rank === 'ambush' ? 2 : 4, rng);
      skip = 2;
    }
    s.turn = step(s, seat, skip);
  },

  bot(s, seat, rng) {
    if (s.turn !== seat) return s.exposed !== null && s.exposed !== seat && rng() < 0.5 ? { type: 'catch' } : null;
    const hand = s.hands[seat];
    const options = hand.filter((c) => canPlay(s, seat, c) && (!s.drawn || c.id === s.drawn));
    if (!options.length) return { type: s.drawn ? 'pass' : 'draw' };
    // Hold wild cards for when nothing else fits.
    const card = options.find((c) => c.suit !== 'w') ?? options[0];
    const count = (c: string) => hand.filter((h) => h.suit === c).length;
    const color = card.suit === 'w' ? 1 + COLORS.indexOf([...COLORS].sort((a, b) => count(b) - count(a))[0]) : 0;
    const call = hand.length === 2 && rng() < 0.85 ? 10 : 0;
    return { type: 'play', cards: [card.id], value: call + color };
  },

  help: [
    { title: 'Goal', lines: ['Be the first to empty your hand. Everyone starts with 7 cards.'] },
    { title: 'Your turn', lines: ['Play a card matching the color or symbol on top.', 'No match, or saving cards? Draw one. You may play it right away or pass.'] },
    { title: 'Power cards', lines: ['Freeze: next player is skipped.', 'U-Turn: direction flips (acts as Freeze with 2 players).', 'Ambush: next player draws 2 and is skipped.', 'Prism: choose the color.', 'Prism Storm: choose the color, next draws 4. Only if you hold none of the current color.'] },
    { title: '"Last one!"', lines: ['Going down to one card? Use a Shout button.', 'Forget, and anyone can press Catch! before the next move. You draw 2.'] },
    { title: 'Example', lines: ['Top card is Red 7. You may play any Red card, any 7, or a Prism.'] },
  ],
};
