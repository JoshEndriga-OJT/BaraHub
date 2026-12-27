'use client';
import { useEffect, useState } from 'react';
import type { Action, ActionButton, Game, View } from '@/engine';
import { PlayingCard } from './PlayingCard';

type Props = {
  game: Game;
  view: View;
  you: number;
  names: string[];
  away?: number[];
  onAction: (action: Action) => void;
};

export function Table({ game, view, you, names, away = [], onAction }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const named = (text: string) =>
    text
      // Keep grammar right when the sentence is about the viewer.
      .replaceAll(`@${you}'s`, 'Your')
      .replaceAll(`@${you} is`, 'You are')
      .replaceAll(`@${you} wins`, 'You win')
      .replace(/@(\d)/g, (_, i) => (Number(i) === you ? 'You' : (names[Number(i)] ?? '?')));

  // Forget selections for cards that have left the hand.
  useEffect(() => {
    setSelected((s) => s.filter((id) => view.hand.some((c) => c.id === id)));
  }, [view.hand]);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const usable = (b: ActionButton) => !b.cards || (b.cards === 'one' ? selected.length === 1 : selected.length > 0);
  const act = (b: ActionButton) => {
    onAction(b.cards ? { ...b.action, cards: selected } : b.action);
    if (b.cards) setSelected([]);
  };
  const others = view.players.map((_, i) => (you + i) % view.players.length).slice(1);

  return (
    <div className="table">
      <ul className="opponents">
        {others.map((i) => (
          <li key={i} className={view.turn.includes(i) && !view.result ? 'active' : ''}>
            <strong>{names[i]}{away.includes(i) ? ' (away, bot playing)' : ''}</strong>
            <small>{view.players[i].count} cards{view.players[i].info ? ` · ${view.players[i].info}` : ''}</small>
            {view.players[i].cards && <div className="mini">{view.players[i].cards!.map((c) => <PlayingCard key={c.id} card={c} />)}</div>}
          </li>
        ))}
      </ul>

      <div className="felt">
        {view.piles.map((pile, i) => (
          <div className="pile" key={i}>
            <small>{named(pile.label)}</small>
            <div className="row">
              {!!pile.hidden && <span className="stack"><PlayingCard /><b>{pile.hidden}</b></span>}
              {pile.cards.map((c) => <PlayingCard key={c.id} card={c} />)}
              {!pile.hidden && !pile.cards.length && <span className="card empty" />}
            </div>
          </div>
        ))}
        {view.pick && (
          <div className="pile">
            <small>{names[view.pick.seat]}&apos;s cards</small>
            <div className="row wrap">
              {Array.from({ length: view.pick.count }, (_, i) => <PlayingCard key={i} onClick={() => onAction({ type: 'take', value: i })} />)}
            </div>
          </div>
        )}
      </div>

      <p className="status" role="status">{named(view.result?.text ?? view.status)}</p>

      <section className={view.turn.includes(you) && !view.result ? 'me active' : 'me'}>
        {view.players[you].info && <small>{view.players[you].info}</small>}
        <div className="hand">
          {view.hand.map((c) => <PlayingCard key={c.id} card={c} selected={selected.includes(c.id)} onClick={() => toggle(c.id)} />)}
          {!view.hand.length && <small>No cards in hand.</small>}
        </div>
        <div className="actions">
          {view.actions.map((b) => (
            <button key={b.label} type="button" className={b.primary ? 'primary' : ''} disabled={!usable(b)} onClick={() => act(b)}>{named(b.label)}</button>
          ))}
        </div>
      </section>

      <ol className="log" aria-label="Game log">
        {view.log.slice(-5).reverse().map((line, i) => <li key={`${view.log.length}-${i}`}>{named(line)}</li>)}
      </ol>
      <span className="sr-only">{game.name} table</span>
    </div>
  );
}
