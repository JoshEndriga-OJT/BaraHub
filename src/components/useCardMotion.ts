import { RefObject, useLayoutEffect, useRef } from 'react';
import type { View } from '@/engine';

type Spot = { x: number; y: number; w: number; h: number; html: string; mine: boolean };
type Memory = { key: string; counts: number[]; cards: Map<string, Spot>; over: boolean };

const EASE = 'cubic-bezier(.22,.9,.24,1)';
const MS = 460;

const spot = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height };
};

/** Arc from `from` to where the element already sits. */
function fly(el: HTMLElement, from: { x: number; y: number; w: number; h: number }, delay = 0) {
  const to = spot(el);
  const dx = from.x + from.w / 2 - (to.x + to.w / 2);
  const dy = from.y + from.h / 2 - (to.y + to.h / 2);
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return false;
  const lift = Math.min(70, Math.hypot(dx, dy) / 4);
  el.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${Math.min(from.w / to.w || 1, 1.35)})` },
      { transform: `translate(${dx / 2}px, ${dy / 2 - lift}px) scale(1.08)`, offset: 0.5 },
      { transform: 'none' },
    ],
    { duration: MS, delay, easing: EASE, fill: 'backwards' },
  );
  return true;
}

/** A throwaway card that travels between two places and disappears. */
function ghost(html: string, from: { x: number; y: number; w: number; h: number }, to: { x: number; y: number; w: number; h: number }, delay = 0) {
  const box = document.createElement('div');
  box.className = 'ghost';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = html;
  const node = box.firstElementChild;
  if (!node) return;
  node.removeAttribute('data-card');
  document.body.appendChild(box);
  // Centre on the start point: `from` can be as wide as the whole table.
  Object.assign(box.style, { left: `${from.x + from.w / 2 - box.offsetWidth / 2}px`, top: `${from.y + from.h / 2 - box.offsetHeight / 2}px` });
  const dx = to.x + to.w / 2 - (from.x + from.w / 2);
  const dy = to.y + to.h / 2 - (from.y + from.h / 2);
  const run = box.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx / 2}px, ${dy / 2 - 40}px) rotate(8deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(.7)`, opacity: 0 },
    ],
    { duration: MS + 80, delay, easing: EASE, fill: 'both' },
  );
  run.onfinish = run.oncancel = () => box.remove();
}

const BACK = '<span class="card back"></span>';

/**
 * Animates card movement by comparing what this player saw before and after.
 * It only reads the rendered page, so it can never reveal a hidden card.
 */
export function useCardMotion(root: RefObject<HTMLElement | null>, view: View, you: number, onMove: () => void) {
  const memory = useRef<Memory | null>(null);

  useLayoutEffect(() => {
    const table = root.current;
    if (!table) return;
    const nodes = [...table.querySelectorAll<HTMLElement>('[data-card]')];
    const counts = view.players.map((p) => p.count);
    const key = `${counts}|${nodes.map((n) => n.dataset.card)}`;
    const before = memory.current;
    const dealing = !before || (before.over && !view.result);
    const changed = dealing || before.key !== key;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (changed && !still) {
      const find = (selector: string) => table.querySelector<HTMLElement>(selector);
      const centre = find('[data-deck]') ?? find('.felt') ?? table;
      const seatOf = (i: number) => find(`[data-seat="${i}"]`) ?? centre;
      const gave = dealing ? -1 : counts.findIndex((c, i) => i !== you && c < before.counts[i]);
      let dealt = 0;
      let moved = false;
      let shown = false;

      for (const node of nodes) {
        node.getAnimations().forEach((a) => a.cancel());
        const old = dealing ? undefined : before.cards.get(node.dataset.card!);
        if (old) moved = fly(node, old) || moved;
        else {
          moved = fly(node, spot(gave >= 0 ? seatOf(gave) : centre), dealt++ * (dealing ? 55 : 80)) || moved;
          if (node.closest('.felt')) shown = true;
        }
      }
      if (!dealing) {
        const ids = new Set(nodes.map((n) => n.dataset.card));
        // Cards that left your hand for nowhere visible (pairs, sets).
        for (const [id, old] of before.cards) if (old.mine && !ids.has(id)) ghost(old.html, old, spot(centre));
        counts.forEach((count, i) => {
          if (i === you) return;
          const diff = count - before.counts[i];
          if (diff > 0) for (let n = 0; n < Math.min(diff, 4); n++) ghost(BACK, spot(centre), spot(seatOf(i)), n * 90);
          else if (diff < 0 && !shown) ghost(BACK, spot(seatOf(i)), spot(centre));
        });
      }
      if (moved) onMove();
    }

    // Remember resting positions only: a card in flight would record a false one.
    const cards = new Map<string, Spot>();
    for (const node of nodes) {
      const id = node.dataset.card!;
      const old = before?.cards.get(id);
      cards.set(id, old && node.getAnimations().length ? old : { ...spot(node), html: node.outerHTML, mine: !!node.closest('.hand') });
    }
    // Cards animating in have no resting spot yet, so use their layout position.
    if (changed) {
      for (const node of nodes) {
        const running = node.getAnimations();
        if (!running.length) continue;
        const times = running.map((a) => a.currentTime);
        running.forEach((a) => a.finish());
        cards.set(node.dataset.card!, { ...spot(node), html: node.outerHTML, mine: !!node.closest('.hand') });
        running.forEach((a, i) => {
          a.currentTime = times[i];
          a.play();
        });
      }
    }
    memory.current = { key, counts, cards, over: !!view.result };
  });
}
