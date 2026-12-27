import { Action, Game, Rng, View } from './types';
import { colorRiot } from './games/colorRiot';
import { reactor21 } from './games/reactor21';
import { overthrow } from './games/overthrow';
import { meldMarket } from './games/meldMarket';
import { summit } from './games/summit';
import { hotPotato } from './games/hotPotato';
import { goFish } from './games/goFish';
import { speed } from './games/speed';

export const GAMES: Game[] = [colorRiot, reactor21, overthrow, meldMarket, summit, hotPotato, goFish, speed];
export const getGame = (id: string): Game | undefined => GAMES.find((g) => g.id === id);

export function viewFor(game: Game, state: any, seat: number): View {
  return { ...game.view(state, seat), turn: game.actors(state), log: state.log, result: state.result };
}

/** Applies to a copy, so a rejected move never leaves half-changed state. */
export function play<S>(game: Game, state: S, seat: number, action: Action, rng: Rng = Math.random): S {
  const next = structuredClone(state);
  game.apply(next, seat, action, rng);
  return next;
}

export function botMove(game: Game, state: any, botSeats: number[], rng: Rng = Math.random) {
  // Random start so one bot does not always win races.
  const order = game.actors(state).filter((s) => botSeats.includes(s));
  if (game.id === 'color-riot' && state.exposed !== null) {
    for (const s of botSeats) if (s !== state.exposed && !order.includes(s)) order.push(s);
  }
  const offset = Math.floor(rng() * order.length);
  for (let i = 0; i < order.length; i++) {
    const seat = order[(i + offset) % order.length];
    const action = game.bot(state, seat, rng);
    if (action) return { seat, action };
  }
  return null;
}

export * from './types';
