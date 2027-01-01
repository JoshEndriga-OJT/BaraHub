'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { GAMES } from '@/engine';
import { HelpButton } from './Help';

// No 0/O or 1/I, so codes are easy to read aloud.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => LETTERS[n % LETTERS.length]).join('');

export function Lobby() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const valid = code.length === 6;

  return (
    <main className="lobby">
      <header>
        <span className="badge">2.5D player view</span>
        <h1>Bara<span>Hub</span></h1>
        <p>Eight card games. Play the bots, or share a room code with friends.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) router.push(`/room/${code}`);
          }}
        >
          <input aria-label="Room code" placeholder="ROOM CODE" value={code} maxLength={6} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
          <button className="primary" disabled={!valid}>Join</button>
        </form>
      </header>
      <ul className="games">
        {GAMES.map((g) => (
          <li key={g.id} className={`theme-${g.id}`}>
            <HelpButton game={g} />
            <h2>{g.name}</h2>
            <small>{g.basedOn} · {g.min === g.max ? g.min : `${g.min}–${g.max}`} players</small>
            <p>{g.tagline}</p>
            <div className="actions">
              <Link className="button primary" href={`/play/${g.id}`}>Play bots</Link>
              <button type="button" onClick={() => router.push(`/room/${newCode()}?create=${g.id}`)}>Create room</button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
