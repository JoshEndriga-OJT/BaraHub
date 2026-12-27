import type { Card } from '@/engine';

const SYMBOL: Record<string, string> = { C: '♣', S: '♠', H: '♥', D: '♦', J: '★' };
const RIOT: Record<string, string> = { freeze: '❄', uturn: '↺', ambush: '+2', prism: '◆', storm: '+4' };
const RIOT_NAME: Record<string, string> = { r: 'Red', y: 'Yellow', g: 'Green', b: 'Blue', w: 'Wild' };

export function PlayingCard({ card, selected, onClick }: { card?: Card; selected?: boolean; onClick?: () => void }) {
  if (!card) {
    return onClick ? <button type="button" className="card back" onClick={onClick} aria-label="Face-down card" /> : <span className="card back" />;
  }
  const riot = card.suit in RIOT_NAME;
  const face = riot ? (RIOT[card.rank] ?? card.rank) : card.rank === 'BJ' || card.rank === 'RJ' ? 'JK' : card.rank;
  const tone = riot ? `riot riot-${card.suit}` : card.suit === 'H' || card.suit === 'D' || card.rank === 'RJ' ? 'red' : 'black';
  const label = riot ? `${RIOT_NAME[card.suit]} ${card.rank}` : `${card.rank} ${SYMBOL[card.suit]}`;
  const body = (
    <>
      <span className="rank">{face}</span>
      {/* Initial keeps colors readable for color-blind players. */}
      <span className="suit">{riot ? RIOT_NAME[card.suit][0] : SYMBOL[card.suit]}</span>
    </>
  );
  const className = `card ${tone}${selected ? ' selected' : ''}`;
  return onClick ? (
    <button type="button" className={className} onClick={onClick} aria-pressed={selected} aria-label={label}>{body}</button>
  ) : (
    <span className={className} title={label}>{body}</span>
  );
}
