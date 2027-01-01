import { describe, expect, it } from 'vitest';
import { GAMES, botMove, play, viewFor } from '../src/engine';
import { classify, beats } from '../src/engine/games/douDizhu';
import { rate } from '../src/engine/games/pusoyDos';
import { deadwood, isMeld } from '../src/engine/games/tongits';
import { total } from '../src/engine/games/blackjack';
import { seats } from '../src/engine/cards';
import { best, handName, payouts } from '../src/engine/games/poker';

const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe.each(GAMES)('$name: bot-only matches', (game) => {
  it.each(seats(game.max - game.min + 1).map((i) => game.min + i))('finishes with %i players', (n) => {
    for (let seed = 1; seed <= 150; seed++) {
      const rng = seeded(seed * 31 + n);
      let state = game.setup(n, rng);
      let steps = 0;
      while (!state.result) {
        const move = botMove(game, state, seats(n), rng);
        if (move) state = play(game, state, move.seat, move.action, rng);
        else state = play(game, state, 0, { type: 'next' }, rng); // between rounds or hands
        if (++steps > 3000) throw new Error(`seed ${seed} did not finish`);
      }
      expect(state.result.winners.length).toBeGreaterThan(0);
      for (const seat of seats(n)) JSON.stringify(viewFor(game, state, seat));
    }
  });
});

const c = (...ids: string[]) =>
  ids.map((id) => (id === 'BJ' || id === 'RJ' ? { id, suit: 'J', rank: id } : { id, suit: id.slice(-1), rank: id.slice(0, -1) }));

describe('rules', () => {
  it('rejects illegal and forged moves without changing state', () => {
    for (const game of GAMES) {
      const state = game.setup(game.min, seeded(7));
      const before = JSON.stringify(state);
      for (const seat of seats(game.min)) {
        for (const action of [{ type: 'hack' }, { type: 'play', cards: ['nope'] }, { type: 'take', value: 999 }]) {
          expect(() => play(game, state, seat, action)).toThrow();
        }
      }
      expect(JSON.stringify(state)).toBe(before);
    }
  });
  it('Dou Dizhu combos', () => {
    expect(classify(c('3C', '4C', '5C', '6C', '7C'))[0].type).toBe('straight');
    expect(classify(c('JC', 'QC', 'KC', 'AC', '2C'))).toEqual([]);
    expect(classify(c('3C', '3S', '3H', '4C', '4S', '4H', '8C', '9C'))[0].type).toBe('airplane+1');
    expect(beats(classify(c('BJ', 'RJ'))[0], classify(c('2C', '2S', '2H', '2D'))[0])).toBe(true);
  });
  it('Pusoy Dos five-card ranking', () => {
    expect(rate(c('3C', '4S', '5H', '6D', '7C'))![0]).toBe(1);
    expect(rate(c('3C', '5C', '7C', '9C', 'JC'))![0]).toBe(2);
    expect(rate(c('3C', '4S'))).toBeNull();
  });
  it('Tongits melds and points', () => {
    expect(isMeld(c('AH', '2H', '3H'))).toBe(true);
    expect(isMeld(c('QH', 'KH', 'AH'))).toBe(false);
    expect(deadwood(c('5H', '6H', '7H', 'KC', '2D'))).toBe(12);
  });
  it('Blackjack aces', () => {
    expect(total(c('AH', 'AS', '9C'))).toBe(21);
    expect(total(c('AH', 'KS', '5C'))).toBe(16);
  });
});
