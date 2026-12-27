'use client';
import { useEffect, useRef, useState } from 'react';
import type { Game } from '@/engine';

export function HelpButton({ game, onToggle }: { game: Game; onToggle?: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef(0);
  const last = game.help.length - 1;
  const go = (step: number) => setPage((p) => Math.min(last, Math.max(0, p + step)));

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
    onToggle?.(open);
  }, [open, onToggle]);

  return (
    <>
      <button type="button" className="help-button" aria-label={`How to play ${game.name}`} onClick={() => { setPage(0); setOpen(true); }}>?</button>
      <dialog
        ref={dialog}
        className="help"
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === dialog.current && setOpen(false)}
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          const moved = e.changedTouches[0].clientX - touch.current;
          if (Math.abs(moved) > 50) go(moved < 0 ? 1 : -1);
        }}
      >
        <div className="help-body">
          <header>
            <h2>{game.name}: {game.help[page].title}</h2>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)}>✕</button>
          </header>
          <ul>{game.help[page].lines.map((line) => <li key={line}>{line}</li>)}</ul>
          <footer>
            <button type="button" disabled={page === 0} onClick={() => go(-1)}>Back</button>
            <span>{page + 1} / {last + 1}</span>
            <button type="button" disabled={page === last} onClick={() => go(1)}>Next</button>
          </footer>
        </div>
      </dialog>
    </>
  );
}
