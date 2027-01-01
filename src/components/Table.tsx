'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Action, ActionButton, Card, Game, View } from '@/engine';
import { Avatar } from './Avatar';
import { PlayingCard } from './PlayingCard';
import { loadMuted, playSound, toggleMuted } from './sound';
import { useCardMotion } from './useCardMotion';

type Props = {
  game: Game;
  view: View;
  you: number;
  names: string[];
  away?: number[];
  onAction: (action: Action) => void;
};

/** Splits big hands so every card stays readable and tappable. */
function rows(hand: Card[], perRow: number): Card[][] {
  const count = Math.max(1, Math.ceil(hand.length / perRow));
  const size = Math.ceil(hand.length / count);
  return Array.from({ length: count }, (_, i) => hand.slice(i * size, (i + 1) * size));
}

function usePerRow() {
  const [perRow, setPerRow] = useState(10);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 700px)');
    const update = () => setPerRow(query.matches ? 20 : 10);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return perRow;
}

export function Table({ game, view, you, names, away = [], onAction }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [muted, setMuted] = useState(false);
  const [bubble, setBubble] = useState<{ seat: number; text: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const perRow = usePerRow();
  const named = (text: string) =>
    text
      // Keep grammar right when the sentence is about the viewer.
      .replaceAll(`@${you}'s`, 'Your')
      .replaceAll(`@${you} is`, 'You are')
      .replaceAll(`@${you} wins`, 'You win')
      .replace(/@(\d)/g, (_, i) => (Number(i) === you ? 'You' : (names[Number(i)] ?? '?')));

  const moveSound = useCallback(() => playSound('play'), []);
  useCardMotion(root, view, you, moveSound);
  useEffect(() => setMuted(loadMuted()), []);

  // Forget selections for cards that have left the hand.
  useEffect(() => {
    setSelected((s) => s.filter((id) => view.hand.some((c) => c.id === id)));
  }, [view.hand]);

  // Opponents "say" what they just did.
  const last = view.log[view.log.length - 1] ?? '';
  const beat = `${view.log.length}|${last}`;
  useEffect(() => {
    if (/Uprising|Coup/.test(last)) playSound('boom');
    else if (last.includes('Last one!')) playSound('shout');
    const match = last.match(/^@(\d)(?::)? (.+)$/);
    if (!match || Number(match[1]) === you) return;
    setBubble({ seat: Number(match[1]), text: match[2] });
    const timer = setTimeout(() => setBubble(null), 1800);
    return () => clearTimeout(timer);
  }, [beat]); // eslint-disable-line react-hooks/exhaustive-deps

  const outcome = view.result ? (view.result.winners.includes(you) ? 'win' : 'lose') : null;
  useEffect(() => {
    if (outcome) playSound(outcome);
  }, [outcome]);

  const toggle = (id: string) => {
    playSound('select');
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };
  const usable = (b: ActionButton) => !b.cards || (b.cards === 'one' ? selected.length === 1 : selected.length > 0);
  const act = (b: ActionButton) => {
    onAction(b.cards ? { ...b.action, cards: selected } : b.action);
    if (b.cards) setSelected([]);
  };
  // Color choices only appear once a Prism card is picked up.
  const holdingWild = view.hand.some((c) => c.suit === 'w' && selected.includes(c.id));
  const actions = view.actions.filter((b) => holdingWild || !b.label.includes('Prism →'));
  const others = view.players.map((_, i) => (you + i) % view.players.length).slice(1);

  return (
    <div className="table" ref={root}>
      <div className="stage">
        <ul className="opponents">
          {others.map((i, n) => {
            const p = view.players[i];
            const active = view.turn.includes(i) && !view.result;
            // Seats at the edges sit lower, like chairs around a table.
            const edge = others.length > 1 ? Math.abs(n - (others.length - 1) / 2) / ((others.length - 1) / 2) : 0;
            return (
              <li key={i} data-seat={i} className={active ? 'seat active' : 'seat'} style={{ '--edge': edge } as React.CSSProperties}>
                {bubble?.seat === i && <span className="bubble">{named(bubble.text)}</span>}
                <strong>{names[i]} · {p.count}</strong>
                <small>{[away.includes(i) ? 'Away: bot playing' : '', p.info].filter(Boolean).join(' · ') || (active ? 'Thinking…' : '\u00a0')}</small>
                <Avatar seat={i} />
                <div className="mini">
                  {p.cards
                    ? p.cards.map((c) => <PlayingCard key={c.id} card={c} />)
                    : Array.from({ length: Math.min(p.count, 7) }, (_, k) => <PlayingCard key={k} />)}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="felt">
          {view.piles.map((pile, i) => (
            <div className="pile" key={i}>
              <small>{named(pile.label)}</small>
              <div className="row">
                {!!pile.hidden && <span className="stack" data-deck><PlayingCard /><b>{pile.hidden}</b></span>}
                {pile.cards.map((c) => <PlayingCard key={c.id} card={c} />)}
                {!pile.hidden && !pile.cards.length && <span className="card empty" />}
              </div>
            </div>
          ))}
          {view.pick && (
            <div className="pile">
              <small>{names[view.pick.seat]}&apos;s cards</small>
              <div className="row pick">
                {Array.from({ length: view.pick.count }, (_, i) => <PlayingCard key={i} onClick={() => onAction({ type: 'take', value: i })} />)}
              </div>
            </div>
          )}
        </div>
      </div>

      <p className={outcome ? `status ${outcome}` : 'status'} role="status">{named(view.result?.text ?? view.status)}</p>

      <section className={view.turn.includes(you) && !view.result ? 'me active' : 'me'}>
        {view.players[you].info && <small>{view.players[you].info}</small>}
        <div className="actions">
          {actions.map((b) => (
            <button key={b.label} type="button" className={b.primary ? 'primary' : ''} disabled={!usable(b)} onClick={() => act(b)}>{named(b.label)}</button>
          ))}
        </div>
        <div className="hand">
          {rows(view.hand, perRow).map((row, r) => (
            <div className="fan" key={r} style={{ '--n': row.length } as React.CSSProperties}>
              {row.map((c, i) => (
                <span
                  key={c.id}
                  className={selected.includes(c.id) ? 'slot up' : 'slot'}
                  style={{ '--tilt': row.length > 1 ? (i - (row.length - 1) / 2) / ((row.length - 1) / 2) : 0 } as React.CSSProperties}
                >
                  <PlayingCard card={c} selected={selected.includes(c.id)} onClick={() => toggle(c.id)} />
                </span>
              ))}
            </div>
          ))}
        </div>
      </section>

      <ol className="log" aria-label="Game log">
        {view.log.slice(-3).reverse().map((line, i) => <li key={`${view.log.length}-${i}`}>{named(line)}</li>)}
      </ol>
      <button type="button" className="mute" aria-pressed={muted} onClick={() => setMuted(toggleMuted())}>
        {muted ? '🔇 Sound off' : '🔊 Sound on'}
      </button>
      <span className="sr-only">{game.name} table</span>
    </div>
  );
}
