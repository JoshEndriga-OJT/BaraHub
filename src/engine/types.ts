export type Card = { id: string; suit: string; rank: string };
export type Action = { type: string; cards?: string[]; target?: number; value?: number };
export type Rng = () => number;

export type ActionButton = {
  label: string;
  action: Action;
  /** Selected cards are attached to the action. */
  cards?: 'one' | 'some';
  primary?: boolean;
};

export type PlayerView = { count: number; info?: string; cards?: Card[] };
export type Pile = { label: string; cards: Card[]; hidden?: number };
export type Result = { winners: number[]; text: string };

/** Everything one seat is allowed to see. "@0" in text means "name of seat 0". */
export type View = {
  players: PlayerView[];
  hand: Card[];
  piles: Pile[];
  turn: number[];
  status: string;
  log: string[];
  actions: ActionButton[];
  pick?: { seat: number; count: number };
  result?: Result;
};

export type BaseState = { log: string[]; result?: Result };

export type Game<S extends BaseState = any> = {
  id: string;
  name: string;
  basedOn: string;
  tagline: string;
  min: number;
  max: number;
  botDelay: number;
  /** Real-time games have no turn timer. */
  realtime?: boolean;
  /** Overrides botDelay for some positions. */
  delay?(s: S): number;
  setup(players: number, rng: Rng): S;
  /** Seats that currently have a move to make. */
  actors(s: S): number[];
  view(s: S, seat: number): Omit<View, 'turn' | 'log' | 'result'>;
  /** Validates and mutates. Throws RuleError on an illegal move. */
  apply(s: S, seat: number, a: Action, rng: Rng): void;
  /** Must only read what `seat` can legitimately know. */
  bot(s: S, seat: number, rng: Rng): Action | null;
  help: HelpPage[];
};

export type HelpPage = { title: string; lines: string[] };

export class RuleError extends Error {}
export const fail = (msg: string): never => {
  throw new RuleError(msg);
};
