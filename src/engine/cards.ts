import { Card, Rng, fail } from './types';

export const SUITS = ['C', 'S', 'H', 'D'];
export const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
export const ACE_LOW = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export const deck = (): Card[] =>
  SUITS.flatMap((suit) => RANKS.map((rank) => ({ id: rank + suit, suit, rank })));

export function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/** Returns the named cards without removing them. Rejects duplicates and strangers. */
export function pickCards(hand: Card[], ids: string[] | undefined): Card[] {
  if (!ids?.length) return fail('Select a card first.');
  if (new Set(ids).size !== ids.length) return fail('Duplicate card.');
  return ids.map((id) => hand.find((c) => c.id === id) ?? fail('That card is not in your hand.'));
}

export function removeCards(hand: Card[], cards: Card[]): void {
  for (const card of cards) hand.splice(hand.findIndex((c) => c.id === card.id), 1);
}

export const seats = (n: number) => Array.from({ length: n }, (_, i) => i);

export function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) map.set(key(item), [...(map.get(key(item)) ?? []), item]);
  return map;
}

const SYMBOL: Record<string, string> = { C: '♣', S: '♠', H: '♥', D: '♦' };
export const cardName = (c: Card) => c.rank + (SYMBOL[c.suit] ?? '');
export const note = (s: { log: string[] }, line: string) => {
  s.log.push(line);
  if (s.log.length > 30) s.log.shift();
};
