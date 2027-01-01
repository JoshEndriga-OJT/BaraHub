'use client';
import Link from 'next/link';
import PartySocket from 'partysocket';
import { useEffect, useRef, useState } from 'react';
import { getGame } from '@/engine';
import type { ClientMessage, ServerMessage } from '@/protocol';
import { HelpButton } from './Help';
import { Table } from './Table';

const HOST = process.env.NEXT_PUBLIC_PARTY_HOST ?? (process.env.NODE_ENV === 'development' ? 'localhost:8787' : '');

/** Per-tab identity so a refresh rejoins the same seat, and two tabs are two players. */
function seatToken(): string {
  try {
    const saved = sessionStorage.getItem('barahub-token');
    if (saved) return saved;
    const token = crypto.randomUUID();
    sessionStorage.setItem('barahub-token', token);
    return token;
  } catch {
    return crypto.randomUUID();
  }
}

export function OnlineRoom({ code, create }: { code: string; create?: string }) {
  const [name, setName] = useState('');
  const [joined, setJoined] = useState('');
  const [room, setRoom] = useState<Extract<ServerMessage, { type: 'lobby' | 'table' }> | null>(null);
  const [error, setError] = useState('');
  const [fatal, setFatal] = useState(false);
  const [online, setOnline] = useState(false);
  const [size, setSize] = useState(0);
  const socket = useRef<PartySocket | null>(null);

  useEffect(() => {
    try {
      setName(localStorage.getItem('barahub-name') ?? '');
    } catch {}
  }, []);

  useEffect(() => {
    if (!joined || !HOST) return;
    const ws = new PartySocket({ host: HOST, party: 'room', room: code });
    const token = seatToken();
    socket.current = ws;
    ws.addEventListener('open', () => {
      setOnline(true);
      ws.send(JSON.stringify({ type: 'join', name: joined, token, create } satisfies ClientMessage));
    });
    ws.addEventListener('close', () => setOnline(false));
    ws.addEventListener('message', (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data);
      } catch (e) {
        console.error('bad server message', e);
        return;
      }
      if (message.type === 'error') {
        setError(message.message);
        if (message.fatal) {
          setFatal(true);
          ws.close();
        }
      } else {
        setError('');
        setRoom(message);
      }
    });
    return () => ws.close();
  }, [joined, code, create]);

  const send = (message: ClientMessage) => {
    if (!online) return setError('Reconnecting… try again in a moment.');
    socket.current?.send(JSON.stringify(message));
  };
  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    try {
      localStorage.setItem('barahub-name', clean);
    } catch {}
    setJoined(clean);
  };

  const game = getGame(room?.gameId ?? create ?? '');
  const seats = game && room?.type === 'lobby' ? Math.min(game.max, Math.max(size, room.names.length, game.min)) : 0;

  return (
    <main className={`play theme-${game?.id ?? 'default'}`}>
      <nav>
        <Link href="/">← BaraHub</Link>
        <h1>{game?.name ?? 'Room'} <small>code {code}</small></h1>
        {game && <HelpButton game={game} />}
      </nav>

      {!HOST ? (
        <section className="panel"><p>Online rooms are not set up on this site yet. Solo games still work.</p></section>
      ) : fatal ? (
        <section className="panel"><p role="alert">{error}</p><Link href="/">Back to the lobby</Link></section>
      ) : !joined ? (
        <form className="panel" onSubmit={join}>
          <label>Nickname <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} autoFocus required /></label>
          <button className="primary">{create ? 'Open room' : 'Join room'}</button>
        </form>
      ) : !room || !game ? (
        <section className="panel"><p role="status">Connecting…</p></section>
      ) : (
        <>
          {!online && <p className="error" role="alert">Connection lost. Reconnecting…</p>}
          {room.type === 'lobby' ? (
            <section className="panel">
              <p>Share this code: <strong className="code">{code}</strong></p>
              <ul>{room.names.map((n, i) => <li key={i}>{n}{i === 0 ? ' (host)' : ''}{i === room.you ? ' · you' : ''}</li>)}</ul>
              {room.you === 0 ? (
                <>
                  <label>
                    Table size (bots fill empty seats){' '}
                    <select value={seats} onChange={(e) => setSize(Number(e.target.value))}>
                      {Array.from({ length: game.max - game.min + 1 }, (_, i) => game.min + i)
                        .filter((n) => n >= room.names.length)
                        .map((n) => <option key={n}>{n}</option>)}
                    </select>
                  </label>
                  <button type="button" className="primary" onClick={() => send({ type: 'start', seats })}>Start game</button>
                </>
              ) : (
                <p>Waiting for the host to start…</p>
              )}
            </section>
          ) : (
            <>
              <Table game={game} view={room.view} you={room.you} names={room.names} away={room.away} onAction={(action) => send({ type: 'action', action })} />
              {room.view.result && (
                <div className="actions">
                  {room.you === 0 ? <button type="button" className="primary" onClick={() => send({ type: 'rematch' })}>Play again</button> : <p>Waiting for the host…</p>}
                </div>
              )}
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </>
      )}
    </main>
  );
}
