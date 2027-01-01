import type { Card } from '@/engine';

const SYMBOL: Record<string, string> = { C: '♣', S: '♠', H: '♥', D: '♦', J: '★' };
const RIOT: Record<string, string> = { freeze: '⊘', uturn: '⇄', ambush: '+2', prism: '◆', storm: '+4' };
const RIOT_NAME: Record<string, string> = { r: 'Red', y: 'Yellow', g: 'Green', b: 'Blue', w: 'Wild' };
const RIOT_RANK: Record<string, string> = { freeze: 'Freeze', uturn: 'U-Turn', ambush: 'Ambush +2', prism: 'Prism', storm: 'Prism Storm +4' };

export function PlayingCard({ card, selected, onClick }: { card?: Card; selected?: boolean; onClick?: () => void }) {
  if (!card) {
    return onClick ? <button type="button" className="card back" onClick={onClick} aria-label="Face-down card" /> : <span className="card back" />;
  }
  const riot = card.suit in RIOT_NAME;
  const joker = card.rank === 'BJ' || card.rank === 'RJ';
  const face = riot ? (RIOT[card.rank] ?? card.rank) : joker ? 'JKR' : card.rank;
  const tone = riot ? `riot riot-${card.suit}` : card.suit === 'H' || card.suit === 'D' || card.rank === 'RJ' ? 'red' : 'black';
  const label = riot ? `${RIOT_NAME[card.suit]} ${RIOT_RANK[card.rank] ?? card.rank}` : `${joker ? 'Joker' : card.rank} ${SYMBOL[card.suit]}`;
  const body = (
    <>
      <span className="corner">
        {face}
        {/* The color initial keeps Color Riot readable for color-blind players. */}
        <i>{riot ? RIOT_NAME[card.suit][0] : SYMBOL[card.suit]}</i>
      </span>
      <span className="pip">{riot ? face : SYMBOL[card.suit]}</span>
    </>
  );
  const className = `card ${tone}${selected ? ' selected' : ''}`;
  return onClick ? (
    <button type="button" data-card={card.id} className={className} onClick={onClick} aria-pressed={selected} aria-label={label}>{body}</button>
  ) : (
    <span data-card={card.id} className={className} title={label}>{body}</span>
  );
}
