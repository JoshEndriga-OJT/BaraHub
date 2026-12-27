import { notFound } from 'next/navigation';
import { SoloGame } from '@/components/SoloGame';
import { GAMES, getGame } from '@/engine';

export const generateStaticParams = () => GAMES.map((g) => ({ game: g.id }));

export default async function Page({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!getGame(game)) notFound();
  return <SoloGame key={game} gameId={game} />;
}
