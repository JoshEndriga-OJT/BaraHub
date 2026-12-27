import type { Action, View } from './engine';

export type ClientMessage =
  | { type: 'join'; name: string; token: string; create?: string }
  | { type: 'start'; seats: number }
  | { type: 'action'; action: Action }
  | { type: 'rematch' };

export type ServerMessage =
  | { type: 'lobby'; gameId: string; names: string[]; you: number }
  | { type: 'table'; gameId: string; names: string[]; you: number; view: View; away: number[] }
  | { type: 'error'; message: string; fatal?: boolean };
