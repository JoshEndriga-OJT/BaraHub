'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Action, RuleError, botMove, getGame, play, viewFor } from '@/engine';
import { HelpButton } from './Help';
import { Table } from './Table';

export function SoloGame({ gameId }: { gameId: string }) {
  const game = getGame(gameId)!;
  const [count, setCount] = useState(game.min);
  const [state, setState] = useState<any>(null);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const due = useRef<number | null>(null);

  const apply = useCallback((seat: number, action: Action) => {
    setState((current: any) => {
      try {
        const next = play(game, current, seat, action);
        setError('');
        return next;
      } catch (e) {
        if (!(e instanceof RuleError)) console.error(e);
        setError(e instanceof RuleError ? e.message : 'Something went wrong. Try a new game.');
        return current;
      }
    });
  }, [game]);

  // Bots keep their due time across your moves, so quick taps cannot stall them.
  useEffect(() => {
    if (!state || state.result || paused) {
      due.current = null;
      return;
    }
    const bots = Array.from({ length: count - 1 }, (_, i) => i + 1);
    const waiting = game.actors(state).some((s) => bots.includes(s)) || (game.id === 'color-riot' && state.exposed !== null);
    if (!waiting) {
      due.current = null;
      return;
    }
    due.current ??= Date.now() + (game.delay?.(state) ?? game.botDelay);
    const timer = setTimeout(() => {
      due.current = null;
      const move = botMove(game, state, bots);
      if (move) apply(move.seat, move.action);
    }, Math.max(0, due.current - Date.now()));
    return () => clearTimeout(timer);
  }, [state, paused, count, game, apply]);

  const names = ['You', ...Array.from({ length: count - 1 }, (_, i) => `Bot ${i + 1}`)];
  const start = () => {
    setError('');
    setState(game.setup(count, Math.random));
  };

  return (
    <main className={`play theme-${game.id}`}>
      <nav>
        <Link href="/">← BaraHub</Link>
        <h1>{game.name}</h1>
        <HelpButton game={game} onToggle={setPaused} />
      </nav>
      {!state ? (
        <section className="panel">
          <p>{game.tagline}</p>
          {game.max > game.min && (
            <label>
              Players at the table{' '}
              <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {Array.from({ length: game.max - game.min + 1 }, (_, i) => game.min + i).map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
          )}
          <button type="button" className="primary" onClick={start}>Deal me in</button>
        </section>
      ) : (
        <>
          <Table game={game} view={viewFor(game, state, 0)} you={0} names={names} onAction={(a) => apply(0, a)} />
          {error && <p className="error" role="alert">{error}</p>}
          {state.result && (
            <div className="actions">
              <button type="button" className="primary" onClick={start}>Play again</button>
              <button type="button" onClick={() => setState(null)}>Change table</button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
